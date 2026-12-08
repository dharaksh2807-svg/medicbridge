/**
 * Inventory projection, stockout prediction, safety-stock breach detection, and reorder point
 * (ALGORITHMS.md §3-§4 & IMPLEMENTATION_CONTRACT.md §5-§6):
 * 5. Days of stock remaining (strictly usable on-hand; never counts unreceived inbound)
 * 6. Daily projected inventory (FEFO batch expiry buckets + chronological timestamp inbound bucketing)
 * 7. Predicted stockout date (first end-of-day where closingStock <= 0)
 * 8. Safety-stock breach (first day where stock < safetyStock; strictly separated from stockout)
 * 9. Reorder point (forecastDemandDuringLeadTime + safetyStock)
 */

import type { ISODateTime } from "@/contracts/dto";
import {
  extractFacilityDateFromTimestamp,
  parseIsoDateUtc,
} from "./date-utils";
import {
  assertFiniteNumber,
  assertNonNegative,
  assertPositiveInteger,
  roundTo,
} from "./math-utils";
import type {
  DailyForecastDemandPoint,
  DailyInventoryProjectionResult,
  DailyProjectedInventoryPoint,
  DaysOfStockRemainingResult,
  ForecastBatchBucket,
  IncomingSupplyReceipt,
  ISODate,
  PredictedStockoutResult,
  ReorderPointResult,
  SafetyStockBreachResult,
} from "./types";

export const DEFAULT_LEAD_TIME_DAYS = 5;
export const DEFAULT_SAFETY_STOCK_DAYS = 5;

const MS_PER_DAY = 86_400_000;
/** Tolerance for IEEE-754 fractional accumulation drift (e.g., 10 - 3 * (10/3)). */
const STOCKOUT_EPSILON = 1e-9;

function parseTimestampMs(timestamp: ISODateTime, fieldName: string): number {
  const ms = Date.parse(timestamp);
  if (!Number.isFinite(ms)) {
    throw new Error(`Invalid ISO timestamp for ${fieldName}: "${timestamp}".`);
  }
  return ms;
}

type InternalFefoBucket = {
  expiryDate: ISODate | null;
  receivedAtMs: number;
  sortKey: string;
  remainingQuantity: number;
};

function compareFefoBuckets(
  a: InternalFefoBucket,
  b: InternalFefoBucket,
): number {
  if (a.expiryDate !== b.expiryDate) {
    if (a.expiryDate === null) return 1;
    if (b.expiryDate === null) return -1;
    return a.expiryDate < b.expiryDate ? -1 : 1;
  }
  if (a.receivedAtMs !== b.receivedAtMs) {
    return a.receivedAtMs - b.receivedAtMs;
  }
  return a.sortKey.localeCompare(b.sortKey);
}

/**
 * 5. Days of Stock Remaining
 * daysOfSupply = usableAvailable / ADU.
 * If ADU <= 0, returns null (unknown/not predicted), never Infinity.
 * Strictly excludes unreceived inbound supply.
 */
export function calculateDaysOfStockRemaining(
  usableAvailableQuantity: number,
  forecastDailyDemand: number,
): DaysOfStockRemainingResult {
  assertFiniteNumber(usableAvailableQuantity, "usableAvailableQuantity");
  assertNonNegative(forecastDailyDemand, "forecastDailyDemand");

  const safeUsable = roundTo(usableAvailableQuantity, 2);

  if (safeUsable <= 0) {
    return {
      usableAvailableQuantityUsed: safeUsable,
      forecastDailyDemandUsed: roundTo(forecastDailyDemand, 4),
      daysOfSupply: 0,
      status: "DEPLETED",
      provenance: "ESTIMATED",
    };
  }

  if (forecastDailyDemand <= 0) {
    return {
      usableAvailableQuantityUsed: safeUsable,
      forecastDailyDemandUsed: 0,
      daysOfSupply: null,
      status: "UNKNOWN_ZERO_DEMAND",
      provenance: "ESTIMATED",
    };
  }

  return {
    usableAvailableQuantityUsed: safeUsable,
    forecastDailyDemandUsed: roundTo(forecastDailyDemand, 4),
    daysOfSupply: roundTo(safeUsable / forecastDailyDemand, 2),
    status: "FINITE_COVER",
    provenance: "ESTIMATED",
  };
}

export type DailyProjectionOptions = {
  asOf: ISODateTime;
  usableAvailableQuantity: number;
  dailyDemand: readonly DailyForecastDemandPoint[];
  safetyStockQuantity: number;
  incomingSupplies?: readonly IncomingSupplyReceipt[];
  /** Optional FEFO batch buckets for mid-horizon expiry projection (Phase 2K C-01). */
  batches?: readonly ForecastBatchBucket[];
  facilityTimezone?: string;
};

/**
 * 6. Daily Projected Inventory
 * projectedStock[d] = previousProjectedStock - expiredOnDay[d] + confirmedReceiptsArrivingInWindow[d] - forecastDemand[d].
 *
 * Phase 2K remediation guarantees:
 * - C-01: When `batches` are supplied, depletes FEFO-sorted quantity/expiry buckets and
 *   expires any remaining bucket when `expiryDay < projectionDay` (IMPLEMENTATION_CONTRACT.md §6).
 * - H-01: Accumulates stock in full floating-point precision (no per-day 2-decimal rounding drift).
 * - H-02: Credits confirmed receipts using exact 24h timestamp intervals `(asOf + (d-1)*24h, asOf + d*24h]`,
 *   so same-day future arrivals are credited on Day 1 and late arrivals are never credited early.
 */
export function projectDailyInventory(
  options: DailyProjectionOptions,
): DailyInventoryProjectionResult {
  if (options.batches !== undefined && options.facilityTimezone === undefined) {
    throw new Error("Batch-aware projection requires the facility timezone.");
  }
  const asOfMs = parseTimestampMs(options.asOf, "asOf");
  const asOfDate = extractFacilityDateFromTimestamp(
    options.asOf,
    options.facilityTimezone,
  );
  assertFiniteNumber(
    options.usableAvailableQuantity,
    "usableAvailableQuantity",
  );
  assertNonNegative(options.safetyStockQuantity, "safetyStockQuantity");

  const incomingSupplies = options.incomingSupplies ?? [];
  const confirmedByDayOffset = new Map<
    number,
    {
      totalQty: number;
      referenceIds: string[];
      receipts: IncomingSupplyReceipt[];
    }
  >();
  const overdueUnreceivedReferenceIds: string[] = [];
  const excludedUnconfirmedReferenceIds: string[] = [];

  for (let i = 0; i < incomingSupplies.length; i += 1) {
    const receipt = incomingSupplies[i];
    assertNonNegative(receipt.quantity, `incomingSupplies[${i}].quantity`);
    const arrivalMs = parseTimestampMs(
      receipt.expectedArrivalAt,
      `incomingSupplies[${i}].expectedArrivalAt`,
    );
    if (receipt.expiryDate !== undefined) {
      parseIsoDateUtc(receipt.expiryDate);
    }

    if (!receipt.isConfirmed) {
      excludedUnconfirmedReferenceIds.push(receipt.referenceId);
      continue;
    }

    // Confirmed receipt with arrival timestamp <= asOf is overdue and still unreceived.
    if (arrivalMs <= asOfMs) {
      overdueUnreceivedReferenceIds.push(receipt.referenceId);
      continue;
    }

    // Half-open 24h window: (asOf + (d - 1) * 24h, asOf + d * 24h] -> dayOffset = ceil((arrivalMs - asOfMs) / 24h)
    const dayOffset = Math.ceil((arrivalMs - asOfMs) / MS_PER_DAY);

    const bucket = confirmedByDayOffset.get(dayOffset);
    if (bucket) {
      bucket.totalQty += receipt.quantity;
      bucket.referenceIds.push(receipt.referenceId);
      bucket.receipts.push(receipt);
    } else {
      confirmedByDayOffset.set(dayOffset, {
        totalQty: receipt.quantity,
        referenceIds: [receipt.referenceId],
        receipts: [receipt],
      });
    }
  }

  const useFefoBuckets = options.batches !== undefined;
  let fefoBuckets: InternalFefoBucket[] = [];
  let openingUsableExact = options.usableAvailableQuantity;

  if (useFefoBuckets && options.batches !== undefined) {
    for (let i = 0; i < options.batches.length; i += 1) {
      const b = options.batches[i];
      assertNonNegative(b.usableQuantity, `batches[${i}].usableQuantity`);
      parseIsoDateUtc(b.expiryDate);

      if (b.qualityStatus !== undefined && b.qualityStatus !== "RELEASED") {
        continue;
      }
      if (b.expiryDate < asOfDate || b.usableQuantity <= 0) {
        continue;
      }

      const receivedAtMs = b.receivedAt
        ? parseTimestampMs(b.receivedAt, `batches[${i}].receivedAt`)
        : Number.MAX_SAFE_INTEGER;

      fefoBuckets.push({
        expiryDate: b.expiryDate,
        receivedAtMs,
        sortKey: b.batchId ?? b.batchNumber ?? String(i),
        remainingQuantity: b.usableQuantity,
      });
    }
    fefoBuckets.sort(compareFefoBuckets);
    openingUsableExact = fefoBuckets.reduce(
      (sum, b) => sum + b.remainingQuantity,
      0,
    );
  }

  const dailyProjections: DailyProjectedInventoryPoint[] = [];
  let runningStockExact = openingUsableExact;
  let cumulativeDeficitExact = runningStockExact < 0 ? -runningStockExact : 0;
  let totalExpiredWithinHorizonExact = 0;

  for (let i = 0; i < options.dailyDemand.length; i += 1) {
    const demandPoint = options.dailyDemand[i];
    const demandExact =
      demandPoint.exactExpectedDemand ?? demandPoint.expectedDemand;
    assertNonNegative(demandExact, `dailyDemand[${i}].expectedDemand`);
    const projectionDate = extractFacilityDateFromTimestamp(
      demandPoint.timestamp,
      options.facilityTimezone,
    );
    const openingStockDisplay =
      Math.abs(runningStockExact) <= STOCKOUT_EPSILON
        ? 0
        : roundTo(runningStockExact, 2);

    const arrival = confirmedByDayOffset.get(demandPoint.dayOffset);
    const confirmedIncomingExact = arrival ? arrival.totalQty : 0;
    const confirmedIncomingReferenceIds = arrival
      ? [...arrival.referenceIds]
      : [];

    let expiredTodayExact = 0;
    let closingStockExact: number;

    if (useFefoBuckets) {
      // 1. Expire any bucket where expiryDate < projectionDay (IMPLEMENTATION_CONTRACT.md §6)
      const activeBuckets: InternalFefoBucket[] = [];
      for (let bIdx = 0; bIdx < fefoBuckets.length; bIdx += 1) {
        const bucket = fefoBuckets[bIdx];
        if (bucket.expiryDate !== null && bucket.expiryDate < projectionDate) {
          expiredTodayExact += bucket.remainingQuantity;
        } else if (bucket.remainingQuantity > STOCKOUT_EPSILON) {
          activeBuckets.push(bucket);
        }
      }
      fefoBuckets = activeBuckets;

      // 2. Credit confirmed incoming receipts arriving in this day's window
      if (arrival && arrival.receipts.length > 0) {
        for (let rIdx = 0; rIdx < arrival.receipts.length; rIdx += 1) {
          const r = arrival.receipts[rIdx];
          if (r.expiryDate !== undefined && r.expiryDate < projectionDate) {
            // An unusable arrival cannot satisfy either backlog or today's demand.
            expiredTodayExact += r.quantity;
            continue;
          }
          let qtyToAdd = r.quantity;
          if (cumulativeDeficitExact > 0) {
            const offset = Math.min(cumulativeDeficitExact, qtyToAdd);
            cumulativeDeficitExact -= offset;
            qtyToAdd -= offset;
          }
          if (qtyToAdd > STOCKOUT_EPSILON) {
            fefoBuckets.push({
              expiryDate: r.expiryDate ?? null,
              receivedAtMs: Date.parse(r.expectedArrivalAt),
              sortKey: r.referenceId,
              remainingQuantity: qtyToAdd,
            });
          }
        }
        fefoBuckets.sort(compareFefoBuckets);
      }

      // Includes arrivals already past expiry in this projection interval.
      totalExpiredWithinHorizonExact += expiredTodayExact;

      // 3. Deplete demand in FEFO order
      let remainingDemand = demandExact;
      for (
        let bIdx = 0;
        bIdx < fefoBuckets.length && remainingDemand > STOCKOUT_EPSILON;
        bIdx += 1
      ) {
        const bucket = fefoBuckets[bIdx];
        const consumed = Math.min(bucket.remainingQuantity, remainingDemand);
        bucket.remainingQuantity -= consumed;
        remainingDemand -= consumed;
      }
      if (remainingDemand > STOCKOUT_EPSILON) {
        cumulativeDeficitExact += remainingDemand;
      }

      const remainingPositive = fefoBuckets.reduce(
        (sum, b) => sum + b.remainingQuantity,
        0,
      );
      closingStockExact = remainingPositive - cumulativeDeficitExact;
    } else {
      closingStockExact =
        runningStockExact + confirmedIncomingExact - demandExact;
    }

    const isStockout = closingStockExact <= STOCKOUT_EPSILON;
    const closingStockDisplay =
      Math.abs(closingStockExact) <= STOCKOUT_EPSILON
        ? 0
        : roundTo(closingStockExact, 2);
    const projectedDeficit =
      closingStockExact < -STOCKOUT_EPSILON
        ? roundTo(Math.abs(closingStockExact), 2)
        : 0;
    const isSafetyStockBreached =
      options.safetyStockQuantity > 0
        ? closingStockExact < options.safetyStockQuantity - STOCKOUT_EPSILON
        : closingStockExact < -STOCKOUT_EPSILON;

    dailyProjections.push({
      dayOffset: demandPoint.dayOffset,
      date: demandPoint.date,
      timestamp: demandPoint.timestamp,
      openingStock: openingStockDisplay,
      expiredQuantity: roundTo(expiredTodayExact, 2),
      confirmedIncomingQuantity: roundTo(confirmedIncomingExact, 2),
      confirmedIncomingReferenceIds,
      forecastDemand: roundTo(demandExact, 4),
      closingStock: closingStockDisplay,
      projectedDeficit,
      isSafetyStockBreached,
      isStockout,
    });

    runningStockExact = closingStockExact;
  }

  return {
    asOf: options.asOf,
    openingUsableStock: roundTo(openingUsableExact, 2),
    horizonDays: options.dailyDemand.length,
    dailyProjections,
    totalExpiredWithinHorizon: roundTo(totalExpiredWithinHorizonExact, 2),
    overdueUnreceivedReferenceIds,
    excludedUnconfirmedReferenceIds,
    provenance: "ESTIMATED",
  };
}

/**
 * 7. Predicted Stockout Date
 * First day where projected end-of-day usable stock <= 0 (or `asOf` if already <= 0).
 */
export function detectPredictedStockout(
  projection: DailyInventoryProjectionResult,
): PredictedStockoutResult {
  const isCurrentlyStockedOut = projection.openingUsableStock <= 0;

  let minimumProjectedStock = projection.openingUsableStock;
  let minimumProjectedStockAt: ISODateTime | null = projection.asOf;
  let firstStockout: DailyProjectedInventoryPoint | null = null;

  for (let i = 0; i < projection.dailyProjections.length; i += 1) {
    const point = projection.dailyProjections[i];
    if (point.closingStock < minimumProjectedStock) {
      minimumProjectedStock = point.closingStock;
      minimumProjectedStockAt = point.timestamp;
    }
    if (firstStockout === null && point.isStockout) {
      firstStockout = point;
    }
  }

  const maximumProjectedDeficit =
    minimumProjectedStock < 0 ? roundTo(Math.abs(minimumProjectedStock), 2) : 0;

  if (isCurrentlyStockedOut) {
    return {
      isCurrentlyStockedOut: true,
      willStockoutWithinHorizon: true,
      projectedStockoutAt: projection.asOf,
      daysUntilStockout: 0,
      projectedDeficitAtStockout:
        projection.openingUsableStock < 0
          ? roundTo(Math.abs(projection.openingUsableStock), 2)
          : 0,
      minimumProjectedStock: roundTo(minimumProjectedStock, 2),
      minimumProjectedStockAt,
      maximumProjectedDeficit,
      provenance: "ESTIMATED",
    };
  }

  if (firstStockout === null) {
    return {
      isCurrentlyStockedOut: false,
      willStockoutWithinHorizon: false,
      projectedStockoutAt: null,
      daysUntilStockout: null,
      projectedDeficitAtStockout: 0,
      minimumProjectedStock: roundTo(minimumProjectedStock, 2),
      minimumProjectedStockAt,
      maximumProjectedDeficit,
      provenance: "ESTIMATED",
    };
  }

  return {
    isCurrentlyStockedOut: false,
    willStockoutWithinHorizon: true,
    projectedStockoutAt: firstStockout.timestamp,
    daysUntilStockout: firstStockout.dayOffset,
    projectedDeficitAtStockout: firstStockout.projectedDeficit,
    minimumProjectedStock: roundTo(minimumProjectedStock, 2),
    minimumProjectedStockAt,
    maximumProjectedDeficit,
    provenance: "ESTIMATED",
  };
}

/**
 * 8. Safety-Stock Breach
 * First day where projected usable stock falls strictly below configured safety stock.
 * Explicitly separated from predicted stockout.
 */
export function detectSafetyStockBreach(
  projection: DailyInventoryProjectionResult,
  safetyStockQuantity: number,
  safetyStockSource: "CONFIGURED_QUANTITY" | "DERIVED_FROM_DAYS",
  predictedStockout: PredictedStockoutResult,
): SafetyStockBreachResult {
  assertNonNegative(safetyStockQuantity, "safetyStockQuantity");
  const roundedSafety = roundTo(safetyStockQuantity, 2);

  const isCurrentlyBelowSafetyStock =
    roundedSafety > 0
      ? projection.openingUsableStock < roundedSafety
      : projection.openingUsableStock < 0;

  if (isCurrentlyBelowSafetyStock) {
    return {
      safetyStockQuantity: roundedSafety,
      safetyStockSource,
      isCurrentlyBelowSafetyStock: true,
      willBreachWithinHorizon: true,
      safetyStockBreachAt: projection.asOf,
      daysUntilSafetyStockBreach: 0,
      stockAtBreach: projection.openingUsableStock,
      bufferDaysBeforeStockout:
        predictedStockout.daysUntilStockout !== null
          ? Math.max(0, predictedStockout.daysUntilStockout)
          : null,
      provenance: "ESTIMATED",
    };
  }

  const firstBreach =
    projection.dailyProjections.find((p) => p.isSafetyStockBreached) ?? null;

  if (firstBreach === null) {
    return {
      safetyStockQuantity: roundedSafety,
      safetyStockSource,
      isCurrentlyBelowSafetyStock: false,
      willBreachWithinHorizon: false,
      safetyStockBreachAt: null,
      daysUntilSafetyStockBreach: null,
      stockAtBreach: null,
      bufferDaysBeforeStockout: null,
      provenance: "ESTIMATED",
    };
  }

  return {
    safetyStockQuantity: roundedSafety,
    safetyStockSource,
    isCurrentlyBelowSafetyStock: false,
    willBreachWithinHorizon: true,
    safetyStockBreachAt: firstBreach.timestamp,
    daysUntilSafetyStockBreach: firstBreach.dayOffset,
    stockAtBreach: firstBreach.closingStock,
    bufferDaysBeforeStockout:
      predictedStockout.daysUntilStockout !== null
        ? Math.max(
            0,
            predictedStockout.daysUntilStockout - firstBreach.dayOffset,
          )
        : null,
    provenance: "ESTIMATED",
  };
}

export type ReorderPointOptions = {
  asOf: ISODateTime;
  usableAvailableQuantity: number;
  forecastDailyDemand: number;
  safetyStockQuantity: number;
  leadTimeDays?: number;
  incomingSupplies?: readonly IncomingSupplyReceipt[];
};

/**
 * 9. Reorder Point (ALGORITHMS.md §4)
 * ROP = forecastDemandDuringLeadTime + safetyStock.
 * Reports usable on-hand stock separately from confirmed inbound arriving within lead time
 * using exact timestamp comparison `(asOf, asOf + leadTimeDays * 24h]` (Phase 2K H-02).
 */
export function calculateReorderPoint(
  options: ReorderPointOptions,
): ReorderPointResult {
  const asOfMs = parseTimestampMs(options.asOf, "asOf");
  assertFiniteNumber(
    options.usableAvailableQuantity,
    "usableAvailableQuantity",
  );
  assertNonNegative(options.forecastDailyDemand, "forecastDailyDemand");
  assertNonNegative(options.safetyStockQuantity, "safetyStockQuantity");

  const leadTimeDays = options.leadTimeDays ?? DEFAULT_LEAD_TIME_DAYS;
  assertPositiveInteger(leadTimeDays, "leadTimeDays");

  const forecastDemandDuringLeadTime = roundTo(
    options.forecastDailyDemand * leadTimeDays,
    2,
  );
  const reorderPointQuantity = roundTo(
    forecastDemandDuringLeadTime + options.safetyStockQuantity,
    2,
  );

  const leadTimeCutoffMs = asOfMs + leadTimeDays * MS_PER_DAY;
  const incomingSupplies = options.incomingSupplies ?? [];

  let confirmedInboundWithinLeadTime = 0;
  for (let i = 0; i < incomingSupplies.length; i += 1) {
    const r = incomingSupplies[i];
    assertNonNegative(r.quantity, `incomingSupplies[${i}].quantity`);
    const arrivalMs = parseTimestampMs(
      r.expectedArrivalAt,
      `incomingSupplies[${i}].expectedArrivalAt`,
    );
    if (!r.isConfirmed) continue;
    if (arrivalMs > asOfMs && arrivalMs <= leadTimeCutoffMs) {
      confirmedInboundWithinLeadTime += r.quantity;
    }
  }

  confirmedInboundWithinLeadTime = roundTo(confirmedInboundWithinLeadTime, 2);
  const safeUsable = roundTo(options.usableAvailableQuantity, 2);
  const effectiveInventoryPosition = roundTo(
    safeUsable + confirmedInboundWithinLeadTime,
    2,
  );

  const shouldReorderOnHandOnly = safeUsable <= reorderPointQuantity;
  const shouldReorderWithConfirmedInbound =
    effectiveInventoryPosition <= reorderPointQuantity;
  const netReorderGap = shouldReorderWithConfirmedInbound
    ? roundTo(Math.max(0, reorderPointQuantity - effectiveInventoryPosition), 2)
    : 0;

  return {
    reorderPointQuantity,
    leadTimeDays,
    forecastDemandDuringLeadTime,
    safetyStockQuantity: roundTo(options.safetyStockQuantity, 2),
    usableAvailableQuantity: safeUsable,
    confirmedInboundWithinLeadTime,
    effectiveInventoryPosition,
    shouldReorderOnHandOnly,
    shouldReorderWithConfirmedInbound,
    netReorderGap,
    provenance: "ESTIMATED",
  };
}
