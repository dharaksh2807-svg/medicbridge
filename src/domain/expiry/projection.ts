import { evaluateRedistributionSuitability } from "./redistribution";
import type {
  BatchEligibilityResult,
  BatchExpiryProjection,
  ExpiryPolicyConfig,
  ExpiryRiskLevel,
  RedistributionContext,
  RiskExplanation,
} from "./types";

function round4(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

function classifyEligibleRiskLevel(
  daysUntilExpiry: number,
  potentiallyUnusedQuantity: number,
  usableQuantity: number,
  policy: ExpiryPolicyConfig,
): ExpiryRiskLevel {
  const unusedRatio =
    usableQuantity > 0 ? potentiallyUnusedQuantity / usableQuantity : 0;

  if (daysUntilExpiry <= policy.criticalShelfLifeDays || unusedRatio >= 0.5) {
    return "CRITICAL";
  }
  if (
    daysUntilExpiry <= policy.highRiskShelfLifeDays ||
    potentiallyUnusedQuantity > 0
  ) {
    return "HIGH";
  }
  if (daysUntilExpiry <= policy.mediumRiskShelfLifeDays) {
    return "MEDIUM";
  }
  return "LOW";
}

export function projectEligibleBatchesFEFO(
  fefoOrderedEligible: readonly BatchEligibilityResult[],
  dailyConsumptionRate: number,
  policy: ExpiryPolicyConfig,
  redistributionContext?: RedistributionContext,
): readonly BatchExpiryProjection[] {
  const safeRate = Math.max(0, dailyConsumptionRate);
  let elapsedConsumptionDays = 0;

  return fefoOrderedEligible.map((item, index) => {
    const { batch, daysUntilExpiry, authoritativeUsableQuantity } = item;
    const explanations: RiskExplanation[] = [];

    if (batch.quarantinedQuantity > 0) {
      explanations.push({
        code: "BATCH_QUARANTINED_STOCK_EXCLUDED",
        severity: "INFO",
        message: `${batch.quarantinedQuantity} quarantined unit(s) excluded from usable FEFO quantity.`,
        metrics: { quarantinedQuantity: batch.quarantinedQuantity },
      });
    }

    if (batch.reservedQuantity > 0) {
      explanations.push({
        code: "BATCH_RESERVED_STOCK_EXCLUDED",
        severity: "INFO",
        message: `${batch.reservedQuantity} reserved unit(s) excluded from usable FEFO quantity.`,
        metrics: { reservedQuantity: batch.reservedQuantity },
      });
    }

    const totalUsableWindowDays = daysUntilExpiry + 1;
    const effectiveConsumptionWindowDays = Math.max(
      0,
      totalUsableWindowDays - elapsedConsumptionDays,
    );

    const maxConsumableInWindow = round4(
      effectiveConsumptionWindowDays * safeRate,
    );
    const projectedConsumedQuantity = round4(
      Math.min(authoritativeUsableQuantity, maxConsumableInWindow),
    );
    const potentiallyUnusedQuantity = round4(
      Math.max(0, authoritativeUsableQuantity - projectedConsumedQuantity),
    );

    if (safeRate > 0 && projectedConsumedQuantity > 0) {
      elapsedConsumptionDays = round4(
        elapsedConsumptionDays + projectedConsumedQuantity / safeRate,
      );
    }

    const expiryExposureRatio =
      authoritativeUsableQuantity > 0
        ? round4(potentiallyUnusedQuantity / authoritativeUsableQuantity)
        : 0;

    const expiryExposureValueMinor =
      typeof batch.unitCostMinor === "number"
        ? Math.round(potentiallyUnusedQuantity * batch.unitCostMinor)
        : null;

    if (safeRate === 0) {
      explanations.push({
        code: "ZERO_CONSUMPTION_RATE",
        severity: "WARNING",
        message:
          "Facility daily consumption rate is 0; entire usable batch quantity is exposed to expiry unless redistributed.",
        metrics: {
          usableQuantity: authoritativeUsableQuantity,
          daysUntilExpiry,
        },
      });
    }

    if (index > 0 && elapsedConsumptionDays > 0 && potentiallyUnusedQuantity > 0) {
      explanations.push({
        code: "FEFO_QUEUE_DELAY_EXPOSURE",
        severity: "WARNING",
        message: `Earlier FEFO batches delay depletion of this batch, leaving ${round4(effectiveConsumptionWindowDays)}d before expiry.`,
        metrics: {
          fefoRank: index + 1,
          effectiveConsumptionWindowDays: round4(effectiveConsumptionWindowDays),
          potentiallyUnusedQuantity,
        },
      });
    }

    if (potentiallyUnusedQuantity > 0) {
      explanations.push({
        code: "PROJECTED_UNUSED_BEFORE_EXPIRY",
        severity: expiryExposureRatio >= 0.5 ? "CRITICAL" : "WARNING",
        message: `Estimated ${potentiallyUnusedQuantity} of ${authoritativeUsableQuantity} usable units (${round4(expiryExposureRatio * 100)}%) may remain unused before expiry.`,
        metrics: {
          potentiallyUnusedQuantity,
          projectedConsumedQuantity,
          expiryExposureRatio,
        },
      });
    } else {
      explanations.push({
        code: "FULLY_CONSUMED_BEFORE_EXPIRY",
        severity: "INFO",
        message: `All ${authoritativeUsableQuantity} usable units are projected to be consumed before expiry at ${safeRate} units/day.`,
        metrics: { projectedConsumedQuantity, daysUntilExpiry },
      });
    }

    if (daysUntilExpiry <= policy.highRiskShelfLifeDays) {
      explanations.push({
        code: "SHORT_REMAINING_SHELF_LIFE",
        severity:
          daysUntilExpiry <= policy.criticalShelfLifeDays
            ? "CRITICAL"
            : "WARNING",
        message: `Batch has ${daysUntilExpiry} day(s) remaining until expiry.`,
        metrics: { daysUntilExpiry },
      });
    }

    const redistribution =
      redistributionContext && potentiallyUnusedQuantity > 0
        ? evaluateRedistributionSuitability(
            batch,
            daysUntilExpiry,
            potentiallyUnusedQuantity,
            redistributionContext,
            policy,
          )
        : null;

    if (redistribution) {
      explanations.push(...redistribution.blockers, ...redistribution.notes);
    }

    const riskLevel = classifyEligibleRiskLevel(
      daysUntilExpiry,
      potentiallyUnusedQuantity,
      authoritativeUsableQuantity,
      policy,
    );

    return {
      batchId: batch.id,
      batchNumber: batch.batchNumber,
      medicineId: batch.medicineId,
      facilityId: batch.facilityId,
      expiryDate: batch.expiryDate,
      qualityStatus: batch.qualityStatus,
      physicalQuantity: batch.physicalQuantity,
      reservedQuantity: batch.reservedQuantity,
      quarantinedQuantity: batch.quarantinedQuantity,
      expiredQuantity: batch.expiredQuantity,
      usableQuantity: authoritativeUsableQuantity,
      daysUntilExpiry,
      isEligible: true,
      isExpired: false,
      fefoRank: index + 1,
      exclusionReasons: [],
      projectedConsumedQuantity,
      potentiallyUnusedQuantity,
      alreadyExpiredQuantity: 0,
      expiryExposureRatio,
      expiryExposureValueMinor,
      riskLevel,
      redistribution,
      explanations,
    };
  });
}

export function buildIneligibleBatchProjection(
  item: BatchEligibilityResult,
): BatchExpiryProjection {
  const { batch, isExpired, daysUntilExpiry, exclusionReasons } = item;
  const explanations: RiskExplanation[] = [];

  for (const reason of exclusionReasons) {
    switch (reason) {
      case "EXPIRED":
        explanations.push({
          code: "BATCH_EXPIRED",
          severity: "CRITICAL",
          message: `Batch expired (${Math.abs(daysUntilExpiry)}d past expiryDate ${batch.expiryDate}). Zero usable quantity.`,
          metrics: { daysUntilExpiry },
        });
        break;
      case "NOT_QUALITY_RELEASED":
        explanations.push({
          code: "BATCH_NOT_RELEASED",
          severity: "WARNING",
          message: `Batch qualityStatus is "${batch.qualityStatus}" (must be "RELEASED"). Excluded from FEFO.`,
        });
        break;
      case "FULLY_QUARANTINED":
        explanations.push({
          code: "BATCH_QUARANTINED_STOCK_EXCLUDED",
          severity: "CRITICAL",
          message: "All physical stock in this batch is quarantined.",
        });
        break;
      case "FULLY_RESERVED":
        explanations.push({
          code: "BATCH_RESERVED_STOCK_EXCLUDED",
          severity: "INFO",
          message: "All physical stock in this batch is reserved.",
        });
        break;
      case "ZERO_USABLE_QUANTITY":
      case "INVALID_BUCKETS":
        explanations.push({
          code: "BATCH_ZERO_USABLE_QUANTITY",
          severity: "WARNING",
          message:
            reason === "INVALID_BUCKETS"
              ? "Batch inventory buckets failed validation; excluded for safety."
              : "Batch has zero usable available quantity.",
        });
        break;
    }
  }

  // Phase 2K M-02: Report already-expired physical stock in `alreadyExpiredQuantity`
  // rather than conflating it with future usable `potentiallyUnusedQuantity`.
  const alreadyExpiredQuantity = isExpired
    ? Math.max(0, batch.physicalQuantity)
    : 0;

  return {
    batchId: batch.id,
    batchNumber: batch.batchNumber,
    medicineId: batch.medicineId,
    facilityId: batch.facilityId,
    expiryDate: batch.expiryDate,
    qualityStatus: batch.qualityStatus,
    physicalQuantity: batch.physicalQuantity,
    reservedQuantity: batch.reservedQuantity,
    quarantinedQuantity: batch.quarantinedQuantity,
    expiredQuantity: batch.expiredQuantity,
    usableQuantity: 0,
    daysUntilExpiry,
    isEligible: false,
    isExpired,
    fefoRank: null,
    exclusionReasons,
    projectedConsumedQuantity: 0,
    potentiallyUnusedQuantity: 0,
    alreadyExpiredQuantity,
    expiryExposureRatio: 0,
    expiryExposureValueMinor: null,
    riskLevel: isExpired ? "EXPIRED" : "EXCLUDED",
    redistribution: null,
    explanations,
  };
}
