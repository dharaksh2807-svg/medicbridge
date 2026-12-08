/**
 * MediBridge — Phase 3D: Batch Quality, Expiry, Safety Stock & Surplus Engine
 *
 * Implements binding rules from IMPLEMENTATION_CONTRACT.md (§2, §5, §6) and ALGORITHMS.md (§10, §12):
 * - Disjoint bucket invariant: reserved + quarantined + expired <= physical.
 * - Expired (`expiryDate < asOfFacilityDate`) or non-RELEASED batches have 0 usable quantity.
 * - FEFO ordering: expiryDate ASC, receivedAt ASC, id ASC.
 * - Donor safety stock protected over configurable `donorReviewPeriodDays` (default 7) with
 *   FEFO bucket depletion + expiry; insufficient demand falls back to usable - safetyStock
 *   and emits DONOR_DEMAND_DATA_LIMITED.
 * - Existing committed reservations deducted without oversubscription.
 * - Recipient need evaluated at expected arrival: max(0, targetStock - projectedStockAtArrival).
 * - Per-batch shelf-life cap when recipient ADU > 0: floor(remainingShelfLifeAtArrivalDays * ADU).
 * - Null minRemainingShelfLifeDays emits SHELF_LIFE_POLICY_MISSING and requires human review.
 * - Vehicle capacity caps transfer quantity with CAPPED_BY_VEHICLE_CAPACITY (does not reject).
 */

import type { Quantity, UUID } from "@/contracts/dto";
import {
  extractFacilityDateFromTimestamp,
  parseIsoDateUtc,
} from "../forecasting/date-utils";
import type {
  BatchAllocationPlan,
  CandidateDonorInput,
  DonorBatchInput,
  DonorInventoryEvaluation,
  ExcludedDonorBatch,
  ISODate,
  RecipientNeedEvaluation,
  RecipientRequirementInput,
  RedistributionConfig,
  StructuredExplanation,
  StructuredRejection,
} from "./types";

import { projectDailyInventory } from "../forecasting";

const MS_PER_DAY = 86_400_000;

export function extractUtcIsoDate(isoDateTime: string): ISODate {
  const parsed = Date.parse(isoDateTime);
  if (Number.isNaN(parsed)) {
    throw new Error(`Invalid ISO timestamp: "${isoDateTime}"`);
  }
  return new Date(parsed).toISOString().slice(0, 10);
}

export function parseIsoDateUtcMs(isoDate: ISODate, fieldName: string): number {
  try {
    return parseIsoDateUtc(isoDate);
  } catch {
    throw new Error(`Invalid calendar date for ${fieldName}: "${isoDate}"`);
  }
}

export function daysBetweenIsoDates(
  targetDate: ISODate,
  referenceDate: ISODate,
): number {
  const targetMs = parseIsoDateUtcMs(targetDate, "targetDate");
  const refMs = parseIsoDateUtcMs(referenceDate, "referenceDate");
  return Math.round((targetMs - refMs) / MS_PER_DAY);
}

export function isValidBatchBuckets(batch: DonorBatchInput): boolean {
  const vals = [
    batch.physicalQuantity,
    batch.reservedQuantity,
    batch.quarantinedQuantity,
    batch.expiredQuantity,
  ];
  if (vals.some((v) => !Number.isSafeInteger(v) || v < 0)) {
    return false;
  }
  return (
    batch.reservedQuantity +
      batch.quarantinedQuantity +
      batch.expiredQuantity <=
    batch.physicalQuantity
  );
}

/** Reuses the batch-aware projector for exact arrival and donor-review horizons. */
export function projectRedistributionStock(params: {
  asOf: string;
  until: string;
  timezone: string;
  batches: readonly import("../forecasting").ForecastBatchBucket[];
  dailyUsage: number;
  inbound: readonly import("./types").ConfirmedInboundLine[];
}) {
  const start = Date.parse(params.asOf);
  const end = Date.parse(params.until);
  const days = Math.max(0, Math.ceil((end - start) / MS_PER_DAY));
  const dailyDemand = Array.from({ length: days }, (_, index) => {
    const timestamp = new Date(Math.min(end, start + (index + 1) * MS_PER_DAY)).toISOString();
    const previous = start + index * MS_PER_DAY;
    return {
      dayOffset: index + 1,
      date: extractFacilityDateFromTimestamp(timestamp, params.timezone),
      timestamp,
      expectedDemand: params.dailyUsage * (Date.parse(timestamp) - previous) / MS_PER_DAY,
    };
  });
  return projectDailyInventory({
    asOf: params.asOf,
    facilityTimezone: params.timezone,
    usableAvailableQuantity: 0,
    safetyStockQuantity: 0,
    batches: params.batches,
    dailyDemand,
    incomingSupplies: params.inbound.filter(line => Date.parse(line.expectedArrivalAt) <= end).map(line => ({
      referenceId: line.referenceId,
      sourceType: line.sourceType,
      quantity: line.remainingQuantity,
      expectedArrivalAt: line.expectedArrivalAt,
      expiryDate: line.expiryDate,
      isConfirmed: line.isConfirmed,
      provenance: "SIMULATED",
    })),
  });
}

export function computeAuthoritativeUsableQuantity(
  batch: DonorBatchInput,
  asOfFacilityDate: ISODate,
): Quantity {
  if (!isValidBatchBuckets(batch)) {
    return 0;
  }
  if (
    batch.qualityStatus !== "RELEASED" ||
    batch.expiryDate < asOfFacilityDate
  ) {
    return 0;
  }
  return (
    batch.physicalQuantity -
    batch.reservedQuantity -
    batch.quarantinedQuantity -
    batch.expiredQuantity
  );
}

function compareOptionalTimestampAsc(
  a?: string | null,
  b?: string | null,
): number {
  if (a && b) {
    const tsA = Date.parse(a);
    const tsB = Date.parse(b);
    if (!Number.isNaN(tsA) && !Number.isNaN(tsB) && tsA !== tsB) {
      return tsA - tsB;
    }
    const lex = a.localeCompare(b);
    if (lex !== 0) return lex;
  } else if (a && !b) {
    return -1;
  } else if (!a && b) {
    return 1;
  }
  return 0;
}

export interface EligibleBatchCandidate {
  readonly batch: DonorBatchInput;
  readonly usableQuantity: Quantity;
  readonly usableAfterExternalReservations: Quantity;
  readonly daysUntilExpiry: number;
  readonly fefoRank: number;
}

export interface DonorInventoryAssessment {
  readonly inventory: DonorInventoryEvaluation;
  readonly fefoBatches: readonly EligibleBatchCandidate[];
  readonly excludedBatches: readonly ExcludedDonorBatch[];
  readonly rejections: readonly StructuredRejection[];
  readonly explanations: readonly StructuredExplanation[];
}

/**
 * Responsibilities 5, 6, 7, 8:
 * Evaluates batch quality/expiry, donor usable inventory, existing reservations,
 * and projection-based safety stock protection over donorReviewPeriodDays.
 */
export function evaluateDonorInventoryAndSurplus(
  donor: CandidateDonorInput,
  asOf: string,
  config: RedistributionConfig,
): DonorInventoryAssessment {
  const asOfMs = Date.parse(asOf);
  if (Number.isNaN(asOfMs)) {
    throw new Error(`Invalid asOf timestamp: "${asOf}"`);
  }
  const asOfDate = extractFacilityDateFromTimestamp(
    asOf,
    donor.facility.timezone,
  );
  const reviewPeriodDays =
    donor.donorReviewPeriodDays ?? config.defaultDonorReviewPeriodDays;

  if (!Number.isSafeInteger(reviewPeriodDays) || reviewPeriodDays < 0)
    throw new Error("Invalid donor review period.");

  const excludedBatches: ExcludedDonorBatch[] = [];
  const explanations: StructuredExplanation[] = [];
  const rejections: StructuredRejection[] = [];

  let totalPhysicalQuantity = 0;
  let totalReservedQuantity = 0;
  let totalQuarantinedQuantity = 0;
  let totalExpiredQuantity = 0;
  let totalUsableAvailable = 0;

  let expiredCount = 0;
  let unreleasedOrQuarantinedCount = 0;

  const rawEligible: Array<{
    batch: DonorBatchInput;
    usableQuantity: Quantity;
    daysUntilExpiry: number;
  }> = [];

  for (const batch of donor.batches) {
    if (
      batch.facilityId !== donor.facility.id ||
      batch.medicineId !== donor.medicine.id ||
      (batch.medicineSpec &&
        (batch.medicineSpec.id !== donor.medicine.id ||
          batch.medicineSpec.strength !== donor.medicine.strength ||
          batch.medicineSpec.dosageForm !== donor.medicine.dosageForm))
    ) {
      excludedBatches.push({
        batchId: batch.id,
        batchNumber: batch.batchNumber,
        expiryDate: batch.expiryDate,
        reasonCode: "MEDICINE_IDENTITY_MISMATCH",
        message: "Batch identity does not match the donor inventory.",
      });
      continue;
    }
    if (!isValidBatchBuckets(batch)) {
      excludedBatches.push({
        batchId: batch.id,
        batchNumber: batch.batchNumber,
        expiryDate: batch.expiryDate,
        reasonCode: "BATCH_INVALID_BUCKETS_EXCLUDED",
        message: `Batch ${batch.batchNumber} violates disjoint non-negative inventory bucket invariants.`,
      });
      explanations.push({
        code: "BATCH_INVALID_BUCKETS_EXCLUDED",
        category: "BATCH_QUALITY_EXPIRY",
        severity: "HIGH",
        message: `Excluded batch ${batch.batchNumber} due to invalid quantity buckets.`,
        metrics: { batchId: batch.id },
      });
      continue;
    }

    totalPhysicalQuantity += batch.physicalQuantity;
    totalReservedQuantity += batch.reservedQuantity;
    totalQuarantinedQuantity += batch.quarantinedQuantity;
    totalExpiredQuantity += batch.expiredQuantity;

    const daysUntilExpiry = daysBetweenIsoDates(batch.expiryDate, asOfDate);
    const isExpired = batch.expiryDate < asOfDate;

    if (isExpired) {
      expiredCount += 1;
      excludedBatches.push({
        batchId: batch.id,
        batchNumber: batch.batchNumber,
        expiryDate: batch.expiryDate,
        reasonCode: "BATCH_EXPIRED_EXCLUDED",
        message: `Batch ${batch.batchNumber} expired on ${batch.expiryDate} (asOf ${asOfDate}).`,
      });
      explanations.push({
        code: "BATCH_EXPIRED_EXCLUDED",
        category: "BATCH_QUALITY_EXPIRY",
        severity: "MEDIUM",
        message: `Excluded expired batch ${batch.batchNumber} (expiry ${batch.expiryDate}).`,
        metrics: { batchId: batch.id, daysUntilExpiry },
      });
      continue;
    }

    if (batch.qualityStatus !== "RELEASED") {
      unreleasedOrQuarantinedCount += 1;
      excludedBatches.push({
        batchId: batch.id,
        batchNumber: batch.batchNumber,
        expiryDate: batch.expiryDate,
        reasonCode: "BATCH_NOT_QUALITY_RELEASED_EXCLUDED",
        message: `Batch ${batch.batchNumber} has qualityStatus "${batch.qualityStatus}" (must be RELEASED).`,
      });
      explanations.push({
        code: "BATCH_NOT_QUALITY_RELEASED_EXCLUDED",
        category: "BATCH_QUALITY_EXPIRY",
        severity: "MEDIUM",
        message: `Excluded non-released batch ${batch.batchNumber} (${batch.qualityStatus}).`,
        metrics: { batchId: batch.id, qualityStatus: batch.qualityStatus },
      });
      continue;
    }

    const usable = computeAuthoritativeUsableQuantity(batch, asOfDate);
    if (usable <= 0) {
      if (
        batch.quarantinedQuantity > 0 &&
        batch.quarantinedQuantity >= batch.physicalQuantity
      ) {
        unreleasedOrQuarantinedCount += 1;
      }
      excludedBatches.push({
        batchId: batch.id,
        batchNumber: batch.batchNumber,
        expiryDate: batch.expiryDate,
        reasonCode: "INSUFFICIENT_DONOR_USABLE_INVENTORY",
        message: `Batch ${batch.batchNumber} has 0 usable available quantity after reservations and quarantine.`,
      });
      continue;
    }

    totalUsableAvailable += usable;
    rawEligible.push({ batch, usableQuantity: usable, daysUntilExpiry });
  }

  // Sort eligible batches strictly FEFO: expiry ASC, receivedAt ASC, id ASC.
  rawEligible.sort((a, b) => {
    const expiryDiff = a.batch.expiryDate.localeCompare(b.batch.expiryDate);
    if (expiryDiff !== 0) return expiryDiff;
    const receivedDiff = compareOptionalTimestampAsc(
      a.batch.receivedAt,
      b.batch.receivedAt,
    );
    if (receivedDiff !== 0) return receivedDiff;
    return a.batch.id.localeCompare(b.batch.id);
  });

  // Responsibility 8: Account for existing external reservations (non-expired committed reservations).
  const activeExternalReservations = (donor.existingReservations ?? []).filter(
    (res) => {
      if (res.donorFacilityId !== donor.facility.id) return false;
      if (res.medicineId !== donor.medicine.id) return false;
      if (res.reservedQuantity <= 0) return false;
      if (res.expiresAt) {
        const expMs = Date.parse(res.expiresAt);
        if (!Number.isNaN(expMs) && expMs <= asOfMs) {
          return false;
        }
      }
      if (res.status === "RESERVED") return true;
      if (
        res.status === "PENDING_APPROVAL" &&
        config.deductPendingApprovalReservations
      ) {
        return true;
      }
      return false;
    },
  );

  const batchLevelReserved = new Map<UUID, number>();
  let facilityLevelReserved = 0;
  let externalCommittedReservations = 0;

  for (const res of activeExternalReservations) {
    externalCommittedReservations += res.reservedQuantity;
    if (res.donorBatchId) {
      batchLevelReserved.set(
        res.donorBatchId,
        (batchLevelReserved.get(res.donorBatchId) ?? 0) + res.reservedQuantity,
      );
    } else {
      facilityLevelReserved += res.reservedQuantity;
    }
  }

  if (externalCommittedReservations > 0) {
    explanations.push({
      code: "ACCOUNTED_FOR_EXISTING_RESERVATIONS",
      category: "RESERVATION",
      severity: "INFO",
      message: `Deducted ${externalCommittedReservations} units of existing committed outbound reservations from donor ${donor.facility.code}.`,
      metrics: {
        externalCommittedReservations,
        reservationCount: activeExternalReservations.length,
      },
    });
  }

  // Apply batch-specific reservations first, then facility-level reservations in FEFO order.
  let remainingFacilityReserved = facilityLevelReserved;
  let oversubscribed = false;
  const fefoBatches: EligibleBatchCandidate[] = [];

  for (let i = 0; i < rawEligible.length; i += 1) {
    const entry = rawEligible[i];
    const specificRes = batchLevelReserved.get(entry.batch.id) ?? 0;
    if (specificRes > entry.usableQuantity) {
      oversubscribed = true;
    }
    let afterRes = Math.max(0, entry.usableQuantity - specificRes);
    if (remainingFacilityReserved > 0 && afterRes > 0) {
      const deduct = Math.min(afterRes, remainingFacilityReserved);
      afterRes -= deduct;
      remainingFacilityReserved -= deduct;
    }
    fefoBatches.push({
      batch: entry.batch,
      usableQuantity: entry.usableQuantity,
      usableAfterExternalReservations: afterRes,
      daysUntilExpiry: entry.daysUntilExpiry,
      fefoRank: i + 1,
    });
  }

  if (remainingFacilityReserved > 0) {
    oversubscribed = true;
  }

  const effectiveUsableAfterExternalReservations = fefoBatches.reduce(
    (sum, b) => sum + b.usableAfterExternalReservations,
    0,
  );

  if (oversubscribed) {
    rejections.push({
      code: "CONFLICTING_RESERVATION_OVERSUBSCRIPTION",
      category: "RESERVATION",
      message: `Existing reservations (${externalCommittedReservations} units) exceed donor ${donor.facility.code} usable inventory (${totalUsableAvailable} units).`,
      metrics: {
        externalCommittedReservations,
        totalUsableAvailable,
      },
    });
  }

  // Check if any eligible batches exist at all.
  if (rawEligible.length === 0) {
    if (donor.batches.length > 0 && expiredCount === donor.batches.length) {
      rejections.push({
        code: "ALL_BATCHES_EXPIRED",
        category: "BATCH_QUALITY_EXPIRY",
        message: `All ${donor.batches.length} batch(es) at donor ${donor.facility.code} are expired as of ${asOfDate}.`,
        metrics: { totalBatches: donor.batches.length, expiredCount },
      });
    } else if (
      donor.batches.length > 0 &&
      unreleasedOrQuarantinedCount === donor.batches.length
    ) {
      rejections.push({
        code: "ALL_BATCHES_UNRELEASED_OR_QUARANTINED",
        category: "BATCH_QUALITY_EXPIRY",
        message: `All ${donor.batches.length} batch(es) at donor ${donor.facility.code} are unreleased or fully quarantined.`,
        metrics: {
          totalBatches: donor.batches.length,
          unreleasedOrQuarantinedCount,
        },
      });
    } else {
      rejections.push({
        code: "NO_ELIGIBLE_BATCHES",
        category: "BATCH_QUALITY_EXPIRY",
        message: `Donor ${donor.facility.code} has no eligible released non-expired batches with usable inventory.`,
        metrics: { totalBatches: donor.batches.length },
      });
    }
  } else if (effectiveUsableAfterExternalReservations <= 0 && !oversubscribed) {
    rejections.push({
      code: "INSUFFICIENT_DONOR_USABLE_INVENTORY",
      category: "INVENTORY_SAFETY_STOCK",
      message: `Donor ${donor.facility.code} has 0 usable units remaining after existing reservations.`,
      metrics: {
        totalUsableAvailable,
        externalCommittedReservations,
      },
    });
  }

  // Responsibility 7: Protect donor safety stock over donorReviewPeriodDays.
  const hasSufficientDemand =
    donor.demandDataQuality !== "INSUFFICIENT" &&
    donor.averageDailyUsage !== null &&
    Number.isFinite(donor.averageDailyUsage) &&
    donor.averageDailyUsage >= 0;

  let minProjectedDonorStockOverHorizon: Quantity =
    effectiveUsableAfterExternalReservations;
  let usedInsufficientDemandFallback = false;

  // Track confirmed inbound vs unconfirmed inbound at donor.
  const donorConfirmedInboundByDay = new Map<number, number>();
  let excludedUnconfirmedDonorInbound = 0;

  for (const inbound of donor.confirmedInbound ?? []) {
    if (!inbound.isConfirmed) {
      excludedUnconfirmedDonorInbound += Math.max(0, inbound.remainingQuantity);
      continue;
    }
    if (inbound.remainingQuantity <= 0) continue;
    const arrMs = Date.parse(inbound.expectedArrivalAt);
    if (Number.isNaN(arrMs) || arrMs < asOfMs) {
      explanations.push({
        code: "OVERDUE_INBOUND_EXCLUDED",
        category: "INVENTORY_SAFETY_STOCK",
        severity: "HIGH",
        message:
          "Overdue or invalid unreceived donor inbound supply was excluded.",
      });
      continue;
    }
    const dayOffset = Math.max(0, Math.ceil((arrMs - asOfMs) / MS_PER_DAY));
    if (dayOffset <= reviewPeriodDays) {
      donorConfirmedInboundByDay.set(
        dayOffset,
        (donorConfirmedInboundByDay.get(dayOffset) ?? 0) +
          inbound.remainingQuantity,
      );
    }
  }

  if (excludedUnconfirmedDonorInbound > 0) {
    explanations.push({
      code: "UNCONFIRMED_INBOUND_EXCLUDED",
      category: "INVENTORY_SAFETY_STOCK",
      severity: "INFO",
      message: `Excluded ${excludedUnconfirmedDonorInbound} units of unconfirmed donor inbound supply from safety-stock projection.`,
      metrics: { excludedUnconfirmedDonorInbound },
    });
  }

  if (!hasSufficientDemand) {
    usedInsufficientDemandFallback = true;
    minProjectedDonorStockOverHorizon =
      effectiveUsableAfterExternalReservations;
    explanations.push({
      code: "DONOR_DEMAND_DATA_LIMITED",
      category: "INVENTORY_SAFETY_STOCK",
      severity: "MEDIUM",
      message: `Donor ${donor.facility.code} demand data is INSUFFICIENT; falling back to current usable stock (${effectiveUsableAfterExternalReservations}) minus safety stock (${donor.safetyStockQuantity}).`,
      metrics: {
        effectiveUsableAfterExternalReservations,
        donorSafetyStock: donor.safetyStockQuantity,
      },
    });
  } else {
    const projection = projectRedistributionStock({
      asOf,
      until: new Date(asOfMs + reviewPeriodDays * MS_PER_DAY).toISOString(),
      timezone: donor.facility.timezone,
      dailyUsage: donor.averageDailyUsage!,
      batches: fefoBatches.map(entry => ({
        batchId: entry.batch.id,
        expiryDate: entry.batch.expiryDate,
        receivedAt: entry.batch.receivedAt ?? undefined,
        qualityStatus: entry.batch.qualityStatus,
        usableQuantity: entry.usableAfterExternalReservations,
      })),
      inbound: donor.confirmedInbound ?? [],
    });
    minProjectedDonorStockOverHorizon = Math.max(0, Math.floor(Math.min(
      projection.openingUsableStock,
      ...projection.dailyProjections.map(point => point.closingStock),
    )));
  }

  const donorSurplusQuantity = Math.max(
    0,
    minProjectedDonorStockOverHorizon - donor.safetyStockQuantity,
  );

  if (
    donorSurplusQuantity <= 0 &&
    rawEligible.length > 0 &&
    effectiveUsableAfterExternalReservations > 0
  ) {
    rejections.push({
      code: "DONOR_SAFETY_STOCK_BREACH",
      category: "INVENTORY_SAFETY_STOCK",
      message: `Transferring from donor ${donor.facility.code} would breach safety stock (min projected stock over ${reviewPeriodDays}d: ${minProjectedDonorStockOverHorizon}, safety stock: ${donor.safetyStockQuantity}).`,
      metrics: {
        minProjectedDonorStockOverHorizon,
        donorSafetyStock: donor.safetyStockQuantity,
        reviewPeriodDays,
        effectiveUsableAfterExternalReservations,
      },
    });
  } else if (
    !usedInsufficientDemandFallback &&
    minProjectedDonorStockOverHorizon < effectiveUsableAfterExternalReservations
  ) {
    explanations.push({
      code: "CAPPED_BY_DONOR_PROJECTED_SAFETY_STOCK",
      category: "INVENTORY_SAFETY_STOCK",
      severity: "INFO",
      message: `Donor ${donor.facility.code} surplus (${donorSurplusQuantity} units) bounded by ${reviewPeriodDays}-day projected minimum stock (${minProjectedDonorStockOverHorizon}) above safety stock (${donor.safetyStockQuantity}).`,
      metrics: {
        donorSurplusQuantity,
        minProjectedDonorStockOverHorizon,
        donorSafetyStock: donor.safetyStockQuantity,
        reviewPeriodDays,
      },
    });
  }

  const inventory: DonorInventoryEvaluation = {
    totalPhysicalQuantity,
    totalReservedQuantity,
    totalQuarantinedQuantity,
    totalExpiredQuantity,
    totalUsableAvailable,
    externalCommittedReservations,
    effectiveUsableAfterExternalReservations,
    donorSafetyStock: donor.safetyStockQuantity,
    donorReviewPeriodDays: reviewPeriodDays,
    minProjectedDonorStockOverHorizon,
    usedInsufficientDemandFallback,
    donorSurplusQuantity,
    postTransferMinProjectedStock: minProjectedDonorStockOverHorizon,
    postTransferSafetyBufferRatio:
      donor.safetyStockQuantity > 0
        ? minProjectedDonorStockOverHorizon / donor.safetyStockQuantity
        : minProjectedDonorStockOverHorizon > 0
          ? 2
          : 0,
  };

  return {
    inventory,
    fefoBatches,
    excludedBatches,
    rejections,
    explanations,
  };
}

/**
 * Responsibility 10: Evaluate recipient transfer need at expected arrival.
 */
export function evaluateRecipientNeedAtArrival(
  recipient: RecipientRequirementInput,
  asOf: string,
  expectedArrivalAt: string | null,
): {
  readonly need: RecipientNeedEvaluation;
  readonly explanations: readonly StructuredExplanation[];
} {
  const explanations: StructuredExplanation[] = [];
  const asOfMs = Date.parse(asOf);
  const arrivalMs = expectedArrivalAt ? Date.parse(expectedArrivalAt) : asOfMs;
  const arrivalDaysFromAsOf =
    !Number.isNaN(asOfMs) && !Number.isNaN(arrivalMs)
      ? Math.max(0, (arrivalMs - asOfMs) / MS_PER_DAY)
      : 0;

  const alreadyStockedOut = recipient.currentUsableStock <= 0;
  if (alreadyStockedOut) {
    explanations.push({
      code: "ALREADY_STOCKED_OUT",
      category: "RECIPIENT_NEED",
      severity: "CRITICAL",
      message: `Recipient ${recipient.facility.code} is already stocked out (usable stock: ${recipient.currentUsableStock}).`,
      metrics: { currentUsableStock: recipient.currentUsableStock },
    });
  }

  let excludedUnconfirmedInbound = 0;
  for (const inbound of recipient.confirmedInbound ?? []) {
    if (!inbound.isConfirmed) {
      excludedUnconfirmedInbound += Math.max(0, inbound.remainingQuantity);
      continue;
    }
    if (inbound.remainingQuantity <= 0) continue;
    const inbMs = Date.parse(inbound.expectedArrivalAt);
    if (!Number.isFinite(inbMs) || inbMs < asOfMs) {
      explanations.push({
        code: "OVERDUE_INBOUND_EXCLUDED",
        category: "RECIPIENT_NEED",
        severity: "HIGH",
        message:
          "Overdue or invalid unreceived recipient inbound supply was excluded.",
      });
    }
  }

  if (excludedUnconfirmedInbound > 0) {
    explanations.push({
      code: "UNCONFIRMED_INBOUND_EXCLUDED",
      category: "RECIPIENT_NEED",
      severity: "INFO",
      message: `Excluded ${excludedUnconfirmedInbound} units of unconfirmed recipient inbound supply from arrival need projection.`,
      metrics: { excludedUnconfirmedInbound },
    });
  }

  const recipientAdu =
    recipient.averageDailyUsage !== null &&
    Number.isFinite(recipient.averageDailyUsage) &&
    recipient.averageDailyUsage > 0
      ? recipient.averageDailyUsage
      : 0;

  let stock = recipient.currentUsableStock;
  let cursorMs = asOfMs;
  const arrivals = (recipient.confirmedInbound ?? [])
    .filter(
      (inbound) =>
        inbound.isConfirmed &&
        Number.isFinite(inbound.remainingQuantity) &&
        inbound.remainingQuantity > 0 &&
        Date.parse(inbound.expectedArrivalAt) >= asOfMs &&
        Date.parse(inbound.expectedArrivalAt) <= arrivalMs,
    )
    .sort(
      (a, b) =>
        Date.parse(a.expectedArrivalAt) - Date.parse(b.expectedArrivalAt),
    );
  for (const inbound of arrivals) {
    const inboundMs = Date.parse(inbound.expectedArrivalAt);
    stock =
      Math.max(
        0,
        stock - (recipientAdu * (inboundMs - cursorMs)) / MS_PER_DAY,
      ) + inbound.remainingQuantity;
    cursorMs = inboundMs;
  }
  let projectedStockAtArrival = Math.max(
    0,
    Math.floor(stock - (recipientAdu * (arrivalMs - cursorMs)) / MS_PER_DAY),
  );

  if (recipient.batches) {
    const projection = projectRedistributionStock({
      asOf,
      until: expectedArrivalAt ?? asOf,
      timezone: recipient.facility.timezone,
      batches: recipient.batches,
      dailyUsage: recipientAdu,
      inbound: recipient.confirmedInbound ?? [],
    });
    projectedStockAtArrival = Math.max(0, Math.floor(
      projection.dailyProjections.at(-1)?.closingStock ?? projection.openingUsableStock,
    ));
  }

  const recipientNeedQuantity = Math.max(
    0,
    Math.ceil(recipient.targetStockQuantity - projectedStockAtArrival),
  );

  return {
    need: {
      currentUsableStock: recipient.currentUsableStock,
      targetStockQuantity: recipient.targetStockQuantity,
      projectedStockAtArrival,
      recipientNeedQuantity,
      alreadyStockedOut,
      openProposedQuantity: recipient.openProposedQuantity ?? 0,
      arrivalDaysFromAsOf: Math.round(arrivalDaysFromAsOf * 10_000) / 10_000,
    },
    explanations,
  };
}

export interface BatchAllocationOutcome {
  readonly transferQuantity: Quantity;
  readonly cappedByVehicleCapacity: boolean;
  readonly requiresHumanReview: boolean;
  readonly batchAllocations: readonly BatchAllocationPlan[];
  readonly shelfLifeExcludedBatches: readonly ExcludedDonorBatch[];
  readonly rejections: readonly StructuredRejection[];
  readonly explanations: readonly StructuredExplanation[];
}

/**
 * Responsibility 9: Calculate transferable quantity and allocate batches FEFO
 * while honoring shelf-life policy, recipient ADU cap, donor safety stock, and vehicle capacity.
 */
export function allocateTransferableBatchesFEFO(params: {
  readonly fefoBatches: readonly EligibleBatchCandidate[];
  readonly donorSurplusQuantity: Quantity;
  readonly recipientNeedQuantity: Quantity;
  readonly arrivalDaysFromAsOf: number;
  readonly expectedArrivalAt?: string;
  readonly recipient: RecipientRequirementInput;
  readonly maxUnitsPerTrip: number | null;
  readonly minTransferQuantity: number;
}): BatchAllocationOutcome {
  const {
    fefoBatches,
    donorSurplusQuantity,
    recipientNeedQuantity,
    arrivalDaysFromAsOf,
    expectedArrivalAt,
    recipient,
    maxUnitsPerTrip,
    minTransferQuantity,
  } = params;

  const batchAllocations: BatchAllocationPlan[] = [];
  const shelfLifeExcludedBatches: ExcludedDonorBatch[] = [];
  const rejections: StructuredRejection[] = [];
  const explanations: StructuredExplanation[] = [];

  if (
    maxUnitsPerTrip !== null &&
    (!Number.isInteger(maxUnitsPerTrip) || maxUnitsPerTrip <= 0)
  ) {
    rejections.push({
      code: "INVALID_VEHICLE_CAPACITY",
      category: "TRANSPORT_COLD_CHAIN",
      message: `Transport profile has invalid maxUnitsPerTrip (${maxUnitsPerTrip}).`,
      metrics: { maxUnitsPerTrip },
    });
    return {
      transferQuantity: 0,
      cappedByVehicleCapacity: false,
      requiresHumanReview: false,
      batchAllocations,
      shelfLifeExcludedBatches,
      rejections,
      explanations,
    };
  }

  let requiresHumanReview = false;
  if (
    recipient.minRemainingShelfLifeDays === null ||
    recipient.minRemainingShelfLifeDays === undefined
  ) {
    requiresHumanReview = true;
    explanations.push({
      code: "SHELF_LIFE_POLICY_MISSING",
      category: "BATCH_QUALITY_EXPIRY",
      severity: "HIGH",
      message: `Recipient ${recipient.facility.code} has no configured minRemainingShelfLifeDays policy; human review required before transfer.`,
      metrics: { recipientFacilityId: recipient.facility.id },
    });
  }

  const recipientAdu =
    recipient.averageDailyUsage !== null &&
    Number.isFinite(recipient.averageDailyUsage) &&
    recipient.averageDailyUsage > 0
      ? recipient.averageDailyUsage
      : null;

  if (recipientAdu === null) {
    explanations.push({
      code: "RECIPIENT_DEMAND_UNKNOWN",
      category: "RECIPIENT_NEED",
      severity: "MEDIUM",
      message: `Recipient ${recipient.facility.code} average daily usage is unknown or <= 0; demand-based batch shelf-life cap skipped.`,
    });
  }

  const uncappedTarget = Math.min(donorSurplusQuantity, recipientNeedQuantity);
  const cappedByVehicleCapacity =
    maxUnitsPerTrip !== null && uncappedTarget > maxUnitsPerTrip;
  const maxTransferBudget =
    maxUnitsPerTrip !== null
      ? Math.min(uncappedTarget, maxUnitsPerTrip)
      : uncappedTarget;

  if (cappedByVehicleCapacity && maxUnitsPerTrip !== null) {
    explanations.push({
      code: "CAPPED_BY_VEHICLE_CAPACITY",
      category: "TRANSPORT_COLD_CHAIN",
      severity: "MEDIUM",
      message: `Transfer quantity capped from ${uncappedTarget} to ${maxUnitsPerTrip} units by vehicle trip capacity.`,
      metrics: { uncappedTarget, maxUnitsPerTrip },
    });
  }

  let remainingToAllocate = maxTransferBudget;
  let shelfLifeRejectedCount = 0;

  for (const candidate of fefoBatches) {
    if (candidate.usableAfterExternalReservations <= 0) continue;

    const remainingShelfLifeAtArrivalDays = Math.max(
      0,
      (expectedArrivalAt !== undefined
        ? daysBetweenIsoDates(
            candidate.batch.expiryDate,
            extractFacilityDateFromTimestamp(
              expectedArrivalAt,
              recipient.facility.timezone,
            ),
          )
        : candidate.daysUntilExpiry - Math.floor(arrivalDaysFromAsOf)) + 1,
    );

    if (remainingShelfLifeAtArrivalDays <= 0) {
      shelfLifeRejectedCount += 1;
      shelfLifeExcludedBatches.push({
        batchId: candidate.batch.id,
        batchNumber: candidate.batch.batchNumber,
        expiryDate: candidate.batch.expiryDate,
        reasonCode: "BATCH_INSUFFICIENT_SHELF_LIFE_EXCLUDED",
        message: `Batch ${candidate.batch.batchNumber} would expire before arrival (${remainingShelfLifeAtArrivalDays}d remaining).`,
      });
      continue;
    }

    if (
      recipient.minRemainingShelfLifeDays !== null &&
      recipient.minRemainingShelfLifeDays !== undefined &&
      remainingShelfLifeAtArrivalDays < recipient.minRemainingShelfLifeDays
    ) {
      shelfLifeRejectedCount += 1;
      shelfLifeExcludedBatches.push({
        batchId: candidate.batch.id,
        batchNumber: candidate.batch.batchNumber,
        expiryDate: candidate.batch.expiryDate,
        reasonCode: "BATCH_INSUFFICIENT_SHELF_LIFE_EXCLUDED",
        message: `Batch ${candidate.batch.batchNumber} has ${remainingShelfLifeAtArrivalDays}d remaining at arrival, below recipient minimum (${recipient.minRemainingShelfLifeDays}d).`,
      });
      continue;
    }

    if (remainingToAllocate <= 0) break;

    let batchCap = candidate.usableAfterExternalReservations;
    let cappedByRecipientConsumption = false;

    if (recipientAdu !== null) {
      const alreadyAllocated = batchAllocations.reduce(
        (sum, allocation) => sum + allocation.allocatedQuantity,
        0,
      );
      const consumableBeforeExpiry = Math.max(
        0,
        Math.floor(remainingShelfLifeAtArrivalDays * recipientAdu) -
          alreadyAllocated,
      );
      if (consumableBeforeExpiry < batchCap) {
        batchCap = consumableBeforeExpiry;
        cappedByRecipientConsumption = true;
      }
    }

    const allocated = Math.min(remainingToAllocate, batchCap);
    if (allocated <= 0) {
      if (cappedByRecipientConsumption) {
        shelfLifeRejectedCount += 1;
        shelfLifeExcludedBatches.push({
          batchId: candidate.batch.id,
          batchNumber: candidate.batch.batchNumber,
          expiryDate: candidate.batch.expiryDate,
          reasonCode: "BATCH_INSUFFICIENT_SHELF_LIFE_EXCLUDED",
          message: `Recipient cannot consume batch ${candidate.batch.batchNumber} before expiry at ADU ${recipientAdu}.`,
        });
      }
      continue;
    }

    if (cappedByRecipientConsumption) {
      explanations.push({
        code: "CAPPED_BY_RECIPIENT_SHELF_LIFE_CONSUMPTION",
        category: "BATCH_QUALITY_EXPIRY",
        severity: "INFO",
        message: `Batch ${candidate.batch.batchNumber} capped to ${batchCap} units based on recipient consumption before expiry.`,
        metrics: {
          batchId: candidate.batch.id,
          remainingShelfLifeAtArrivalDays,
          recipientAdu,
          batchCap,
        },
      });
    }

    batchAllocations.push({
      batchId: candidate.batch.id,
      batchNumber: candidate.batch.batchNumber,
      expiryDate: candidate.batch.expiryDate,
      fefoRank: candidate.fefoRank,
      usableBeforeAllocation: candidate.usableAfterExternalReservations,
      allocatedQuantity: allocated,
      remainingShelfLifeAtArrivalDays,
      cappedByRecipientConsumption,
    });

    remainingToAllocate -= allocated;
  }

  const transferQuantity = batchAllocations.reduce(
    (sum, line) => sum + line.allocatedQuantity,
    0,
  );

  if (transferQuantity < minTransferQuantity) {
    if (
      shelfLifeRejectedCount > 0 &&
      donorSurplusQuantity > 0 &&
      recipientNeedQuantity > 0
    ) {
      rejections.push({
        code: "INSUFFICIENT_POST_DELIVERY_SHELF_LIFE",
        category: "BATCH_QUALITY_EXPIRY",
        message: `No donor batches satisfy recipient post-delivery shelf-life requirement (${recipient.minRemainingShelfLifeDays ?? "unconfigured"}d).`,
        metrics: {
          shelfLifeRejectedCount,
          minRemainingShelfLifeDays:
            recipient.minRemainingShelfLifeDays ?? null,
        },
      });
    } else if (recipientNeedQuantity <= 0) {
      rejections.push({
        code: "RECIPIENT_NO_TRANSFER_NEED",
        category: "RECIPIENT_NEED",
        message: `Recipient ${recipient.facility.code} has no projected deficit at expected arrival.`,
        metrics: { recipientNeedQuantity },
      });
    } else if (donorSurplusQuantity > 0) {
      rejections.push({
        code: "ZERO_TRANSFERABLE_QUANTITY",
        category: "INVENTORY_SAFETY_STOCK",
        message: `Transferable quantity (${transferQuantity}) is below minimum transfer threshold (${minTransferQuantity}).`,
        metrics: { transferQuantity, minTransferQuantity },
      });
    }
  } else if (transferQuantity >= recipientNeedQuantity) {
    explanations.push({
      code: "FULL_NEED_COVERAGE",
      category: "RECIPIENT_NEED",
      severity: "INFO",
      message: `Transfer of ${transferQuantity} units fully covers recipient projected need (${recipientNeedQuantity} units).`,
      metrics: { transferQuantity, recipientNeedQuantity },
    });
  } else {
    explanations.push({
      code: "PARTIAL_NEED_COVERAGE",
      category: "RECIPIENT_NEED",
      severity: "INFO",
      message: `Transfer of ${transferQuantity} units partially covers recipient projected need (${recipientNeedQuantity} units).`,
      metrics: {
        transferQuantity,
        recipientNeedQuantity,
        shortfallQuantity: recipientNeedQuantity - transferQuantity,
      },
    });
  }

  return {
    transferQuantity,
    cappedByVehicleCapacity,
    requiresHumanReview,
    batchAllocations,
    shelfLifeExcludedBatches,
    rejections,
    explanations,
  };
}
