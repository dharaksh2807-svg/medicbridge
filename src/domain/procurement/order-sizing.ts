/**
 * MediBridge — Phase 4D: Safety Stock, Target Stock, Delivery Projection,
 * Residual Quantity, Pack-Size/MOQ Constraints, and Purchase Cost Estimation.
 *
 * Implements ALGORITHMS.md §4 and IMPLEMENTATION_CONTRACT.md §7 deterministically.
 */

import type { ISODateTime } from "@/contracts/dto";
import {
  addDaysIsoDate,
  addDaysIsoTimestamp,
  assertFiniteNumber,
  assertNonNegative,
  assertPositiveInteger,
  extractIsoDateFromTimestamp,
  roundTo,
} from "@/domain/forecasting";
import type {
  AccountedSupplyItem,
  DailyDeliveryProjectionPoint,
  DeliveryInventoryProjection,
  OrderSizingResult,
  PurchaseCostEstimate,
  SafetyStockCalculation,
  SupplierMedicineOffer,
  TargetStockCalculation,
} from "./types";

/**
 * Requirement 5: Calculate safety stock.
 * Uses configured `safetyStockQuantity` when provided; otherwise derives
 * `defaultSafetyStockDays * forecastDailyDemand`.
 */
export function calculateSafetyStock(options: {
  configuredSafetyStockQuantity?: number | null;
  forecastDailyDemand: number;
  defaultSafetyStockDays: number;
}): SafetyStockCalculation {
  assertNonNegative(options.forecastDailyDemand, "forecastDailyDemand");
  assertNonNegative(options.defaultSafetyStockDays, "defaultSafetyStockDays");

  if (
    options.configuredSafetyStockQuantity !== undefined &&
    options.configuredSafetyStockQuantity !== null
  ) {
    assertNonNegative(
      options.configuredSafetyStockQuantity,
      "stockPolicy.safetyStockQuantity",
    );
    return {
      safetyStockQuantity: roundTo(options.configuredSafetyStockQuantity, 2),
      source: "CONFIGURED_QUANTITY",
      safetyStockDaysUsed: null,
      provenance: "VERIFIED",
    };
  }

  return {
    safetyStockQuantity: roundTo(
      options.forecastDailyDemand * options.defaultSafetyStockDays,
      2,
    ),
    source: "DERIVED_FROM_DAYS",
    safetyStockDaysUsed: options.defaultSafetyStockDays,
    provenance: "ESTIMATED",
  };
}

/**
 * Requirements 2, 3, 4: Calculate target stock accounting for lead time,
 * review period, and safety stock.
 *
 * Order-up-to target stock = demandDuringLeadTime + demandDuringReviewPeriod + safetyStock.
 * Target stock at delivery = demandDuringReviewPeriod + safetyStock (or override - leadTimeDemand).
 */
export function calculateTargetStock(options: {
  forecastDailyDemand: number;
  leadTimeDays: number;
  reviewPeriodDays: number;
  safetyStockQuantity: number;
  targetStockOverride?: number | null;
}): TargetStockCalculation {
  assertNonNegative(options.forecastDailyDemand, "forecastDailyDemand");
  assertPositiveInteger(options.leadTimeDays, "leadTimeDays");
  if (!Number.isInteger(options.reviewPeriodDays) || options.reviewPeriodDays < 0) {
    throw new Error(
      `reviewPeriodDays must be a non-negative integer, received ${options.reviewPeriodDays}.`,
    );
  }
  assertNonNegative(options.safetyStockQuantity, "safetyStockQuantity");

  const demandDuringLeadTime = roundTo(
    options.forecastDailyDemand * options.leadTimeDays,
    2,
  );
  const demandDuringReviewPeriod = roundTo(
    options.forecastDailyDemand * options.reviewPeriodDays,
    2,
  );
  const safetyStockQuantity = roundTo(options.safetyStockQuantity, 2);
  const reorderPointQuantity = roundTo(
    demandDuringLeadTime + safetyStockQuantity,
    2,
  );

  const isOverridden =
    options.targetStockOverride !== undefined &&
    options.targetStockOverride !== null;

  let targetStockQuantity: number;
  let targetStockAtDelivery: number;

  if (isOverridden) {
    assertNonNegative(
      options.targetStockOverride as number,
      "stockPolicy.targetStockOverride",
    );
    targetStockQuantity = roundTo(options.targetStockOverride as number, 2);
    targetStockAtDelivery = roundTo(
      Math.max(0, targetStockQuantity - demandDuringLeadTime),
      2,
    );
  } else {
    targetStockQuantity = roundTo(
      demandDuringLeadTime + demandDuringReviewPeriod + safetyStockQuantity,
      2,
    );
    targetStockAtDelivery = roundTo(
      demandDuringReviewPeriod + safetyStockQuantity,
      2,
    );
  }

  return {
    leadTimeDays: options.leadTimeDays,
    reviewPeriodDays: options.reviewPeriodDays,
    totalCoverageDays: options.leadTimeDays + options.reviewPeriodDays,
    demandDuringLeadTime,
    demandDuringReviewPeriod,
    safetyStockQuantity,
    reorderPointQuantity,
    targetStockQuantity,
    targetStockAtDelivery,
    isOverridden,
    provenance: "ESTIMATED",
  };
}

/**
 * Requirement 6: Project inventory at delivery time (`asOf + leadTimeDays`).
 *
 * Credits ONLY confirmed inbound supply classified in `BY_DELIVERY` on its exact
 * arrival calendar date. Never adds unreceived inbound to Day 0 on-hand stock.
 */
export function projectInventoryAtDelivery(options: {
  asOf: ISODateTime;
  usableAvailableQuantity: number;
  forecastDailyDemand: number;
  leadTimeDays: number;
  safetyStockQuantity: number;
  accountedItems: readonly AccountedSupplyItem[];
}): DeliveryInventoryProjection {
  const asOfDate = extractIsoDateFromTimestamp(options.asOf);
  assertFiniteNumber(options.usableAvailableQuantity, "usableAvailableQuantity");
  assertNonNegative(options.forecastDailyDemand, "forecastDailyDemand");
  assertPositiveInteger(options.leadTimeDays, "leadTimeDays");
  assertNonNegative(options.safetyStockQuantity, "safetyStockQuantity");

  const expectedDeliveryDate = addDaysIsoDate(asOfDate, options.leadTimeDays);
  const expectedDeliveryAt = addDaysIsoTimestamp(
    options.asOf,
    options.leadTimeDays,
  );

  const inboundByDate = new Map<
    string,
    { quantity: number; referenceIds: string[] }
  >();
  let totalConfirmedInboundByDelivery = 0;

  for (let i = 0; i < options.accountedItems.length; i += 1) {
    const item = options.accountedItems[i];
    if (item.window !== "BY_DELIVERY" || item.arrivalDate === null) continue;
    totalConfirmedInboundByDelivery = roundTo(
      totalConfirmedInboundByDelivery + item.remainingQuantity,
      2,
    );
    const bucket = inboundByDate.get(item.arrivalDate);
    if (bucket) {
      bucket.quantity = roundTo(bucket.quantity + item.remainingQuantity, 2);
      bucket.referenceIds.push(item.referenceId);
    } else {
      inboundByDate.set(item.arrivalDate, {
        quantity: item.remainingQuantity,
        referenceIds: [item.referenceId],
      });
    }
  }

  const openingUsableStock = roundTo(options.usableAvailableQuantity, 2);
  let runningStock = openingUsableStock;
  const dailyProjections: DailyDeliveryProjectionPoint[] = [];

  let firstStockoutDayOffset: number | null =
    openingUsableStock <= 0 ? 0 : null;
  let firstSafetyStockBreachDayOffset: number | null =
    options.safetyStockQuantity > 0
      ? openingUsableStock < options.safetyStockQuantity
        ? 0
        : null
      : openingUsableStock < 0
        ? 0
        : null;

  for (let dayOffset = 1; dayOffset <= options.leadTimeDays; dayOffset += 1) {
    const date = addDaysIsoDate(asOfDate, dayOffset);
    const timestamp = addDaysIsoTimestamp(options.asOf, dayOffset);
    const arrival = inboundByDate.get(date);
    const confirmedIncomingQuantity = arrival ? arrival.quantity : 0;
    const confirmedIncomingReferenceIds = arrival
      ? [...arrival.referenceIds]
      : [];

    const openingStock = runningStock;
    const closingStock = roundTo(
      openingStock + confirmedIncomingQuantity - options.forecastDailyDemand,
      2,
    );
    const isStockout = closingStock <= 0;
    const isSafetyStockBreached =
      options.safetyStockQuantity > 0
        ? closingStock < options.safetyStockQuantity
        : closingStock < 0;

    if (firstStockoutDayOffset === null && isStockout) {
      firstStockoutDayOffset = dayOffset;
    }
    if (firstSafetyStockBreachDayOffset === null && isSafetyStockBreached) {
      firstSafetyStockBreachDayOffset = dayOffset;
    }

    dailyProjections.push({
      dayOffset,
      date,
      timestamp,
      openingStock,
      confirmedIncomingQuantity,
      confirmedIncomingReferenceIds,
      forecastDemand: roundTo(options.forecastDailyDemand, 4),
      closingStock,
      isSafetyStockBreached,
      isStockout,
    });

    runningStock = closingStock;
  }

  const projectedDemandDuringLeadTime = roundTo(
    options.forecastDailyDemand * options.leadTimeDays,
    2,
  );
  const projectedStockAtDelivery = roundTo(
    openingUsableStock +
      totalConfirmedInboundByDelivery -
      projectedDemandDuringLeadTime,
    2,
  );
  const projectedDeficitAtDelivery =
    projectedStockAtDelivery < 0
      ? roundTo(Math.abs(projectedStockAtDelivery), 2)
      : 0;

  return {
    asOf: options.asOf,
    expectedDeliveryAt,
    expectedDeliveryDate,
    leadTimeDays: options.leadTimeDays,
    openingUsableStock,
    confirmedInboundByDelivery: totalConfirmedInboundByDelivery,
    projectedDemandDuringLeadTime,
    projectedStockAtDelivery,
    projectedDeficitAtDelivery,
    willStockoutBeforeDelivery: firstStockoutDayOffset !== null,
    firstStockoutDayOffset,
    willBreachSafetyStockBeforeDelivery: firstSafetyStockBreachDayOffset !== null,
    firstSafetyStockBreachDayOffset,
    dailyProjections,
    provenance: "ESTIMATED",
  };
}

/**
 * Requirements 9 & 10: Calculate residual purchase quantity and apply
 * minimum order quantity (MOQ) and pack-size constraints.
 *
 * Per ALGORITHMS.md §4:
 * - netNeed = max(0, ceil(targetStockAtDelivery - projectedStockAtDelivery - confirmedInboundDuringReviewPeriod))
 *   (equivalently: targetStock - (usableAvailable + confirmedInboundByDelivery + confirmedInboundDuringReviewPeriod)).
 * - Apply MOQ and pack-size ONLY when an order is actually needed (netNeed > 0).
 * - Guarantees suggestedOrderQuantity >= MOQ and suggestedOrderQuantity % packSize === 0 whenever > 0.
 */
export function calculateOrderSizing(options: {
  targetStockAtDelivery: number;
  projectedStockAtDelivery: number;
  confirmedInboundDuringReviewPeriod: number;
  minimumOrderQuantity: number;
  packSize: number;
  suppressOrder: boolean;
}): OrderSizingResult {
  assertNonNegative(options.targetStockAtDelivery, "targetStockAtDelivery");
  assertFiniteNumber(options.projectedStockAtDelivery, "projectedStockAtDelivery");
  assertNonNegative(
    options.confirmedInboundDuringReviewPeriod,
    "confirmedInboundDuringReviewPeriod",
  );
  assertPositiveInteger(options.minimumOrderQuantity, "minimumOrderQuantity");
  assertPositiveInteger(options.packSize, "packSize");

  const rawResidualNeed = roundTo(
    options.targetStockAtDelivery -
      options.projectedStockAtDelivery -
      options.confirmedInboundDuringReviewPeriod,
    4,
  );

  const residualPurchaseQuantity =
    rawResidualNeed > 0 ? Math.ceil(rawResidualNeed) : 0;

  if (options.suppressOrder || residualPurchaseQuantity === 0) {
    return {
      rawResidualNeed,
      residualPurchaseQuantity,
      suggestedOrderQuantity: 0,
      minimumOrderQuantityApplied: false,
      packSizeRoundingApplied: false,
      minimumOrderQuantity: options.minimumOrderQuantity,
      packSize: options.packSize,
      packCount: 0,
      constraintExcessQuantity: 0,
      orderSuppressed: options.suppressOrder && residualPurchaseQuantity > 0,
    };
  }

  const minimumOrderQuantityApplied =
    options.minimumOrderQuantity > residualPurchaseQuantity;
  const afterMoq = Math.max(
    options.minimumOrderQuantity,
    residualPurchaseQuantity,
  );
  const packCount = Math.ceil(afterMoq / options.packSize);
  const suggestedOrderQuantity = packCount * options.packSize;
  const packSizeRoundingApplied = suggestedOrderQuantity > afterMoq;
  const constraintExcessQuantity =
    suggestedOrderQuantity - residualPurchaseQuantity;

  return {
    rawResidualNeed,
    residualPurchaseQuantity,
    suggestedOrderQuantity,
    minimumOrderQuantityApplied,
    packSizeRoundingApplied,
    minimumOrderQuantity: options.minimumOrderQuantity,
    packSize: options.packSize,
    packCount,
    constraintExcessQuantity,
    orderSuppressed: false,
  };
}

/**
 * Requirement 11: Estimate purchase cost in integer minor units.
 * Per IMPLEMENTATION_CONTRACT.md §7:
 * - Integer minor units + 3-letter ISO currency (INR for demo).
 * - Never fabricates a price when supplier or pricing is missing (returns INCOMPLETE + null).
 */
export function estimatePurchaseCost(options: {
  suggestedOrderQuantity: number;
  selectedOffer: SupplierMedicineOffer | null;
  effectivePackSize: number;
}): PurchaseCostEstimate {
  if (!Number.isInteger(options.suggestedOrderQuantity) || options.suggestedOrderQuantity < 0) {
    throw new Error(
      `suggestedOrderQuantity must be a non-negative integer, received ${options.suggestedOrderQuantity}.`,
    );
  }
  assertPositiveInteger(options.effectivePackSize, "effectivePackSize");

  const offer = options.selectedOffer;
  if (
    !offer ||
    offer.unitCostMinor === null ||
    !Number.isInteger(offer.unitCostMinor) ||
    offer.unitCostMinor < 0 ||
    !offer.currency ||
    offer.currency.trim().length !== 3
  ) {
    return {
      unitCostMinor: null,
      packCostMinor: null,
      estimatedCostMinor: null,
      currency: null,
      provenance: "INCOMPLETE",
    };
  }

  const currency = offer.currency.trim().toUpperCase();
  const unitCostMinor = offer.unitCostMinor;
  const packCostMinor = unitCostMinor * options.effectivePackSize;
  const estimatedCostMinor = options.suggestedOrderQuantity * unitCostMinor;

  return {
    unitCostMinor,
    packCostMinor,
    estimatedCostMinor,
    currency,
    provenance: offer.costProvenance ?? "SIMULATED",
  };
}
