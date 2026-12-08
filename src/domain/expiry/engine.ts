import { z } from "zod";
import { evaluateBatchEligibility } from "./eligibility";
import { sortEligibleBatchesFEFO } from "./fefo";
import {
  buildIneligibleBatchProjection,
  projectEligibleBatchesFEFO,
} from "./projection";
import {
  DEFAULT_EXPIRY_POLICY,
  type ExpiryEngineInput,
  type ExpiryEngineOutput,
  type ExpiryPolicyConfig,
  type ForecastDataQualityTag,
  type RiskExplanation,
} from "./types";

function round4(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

const DOCUMENTED_ASSUMPTIONS: readonly string[] = [
  "Authoritative usable quantity is computed via src/domain/inventory/quantities.ts (usableQuantity), ensuring physical - reserved - quarantined - expired >= 0 and qualityStatus === 'RELEASED'.",
  "Expiry boundary follows docs/ALGORITHMS.md: a batch is expired when expiryDate < asOfFacilityDate (facility-local YYYY-MM-DD). A batch with expiryDate === asOfFacilityDate remains usable for that day.",
  "FEFO ordering sorts eligible batches deterministically by expiryDate ascending, receivedAt ascending, then stable batch id ascending.",
  "Consumption is projected sequentially in FEFO order at a constant dailyConsumptionRate; earlier-expiring batches deplete before later batches begin consuming.",
  "When recipient minRemainingShelfLifeAtArrivalDays, storage capabilities, or handling capabilities are omitted, the engine fails closed (UNKNOWN + requiresHumanReview) and never recommends an unverified transfer.",
  "Batches expiring prior to expected arrival are unconditionally blocked (UNSUITABLE, EXPIRES_BEFORE_ARRIVAL).",
  "Already-expired physical stock is reported separately in totalAlreadyExpiredQuantity and never conflated with future usable totalPotentiallyUnusedQuantity.",
  "This engine is purely analytical and never mutates input DTOs or persisted database inventory.",
];

export function analyzeExpiryIntelligence(
  input: ExpiryEngineInput,
): ExpiryEngineOutput {
  z.iso.date().parse(input.asOfFacilityDate);

  if (
    input.dailyConsumptionRate < 0 ||
    !Number.isFinite(input.dailyConsumptionRate)
  ) {
    throw new Error(
      `dailyConsumptionRate must be a finite non-negative number, received: ${input.dailyConsumptionRate}`,
    );
  }

  const policy: ExpiryPolicyConfig = {
    ...DEFAULT_EXPIRY_POLICY,
    ...input.policy,
  };
  z.literal("INCLUSIVE").parse(policy.expiryDayCountConvention);

  const eligibilityResults = input.batches.map((batch) =>
    evaluateBatchEligibility(batch, input.asOfFacilityDate),
  );

  const eligibleRaw = eligibilityResults.filter((r) => r.isEligible);
  const expiredRaw = eligibilityResults.filter((r) => r.isExpired);
  const excludedNonExpiredRaw = eligibilityResults.filter(
    (r) => !r.isEligible && !r.isExpired,
  );

  const fefoSorted = sortEligibleBatchesFEFO(eligibleRaw);

  const fefoOrderedEligibleBatches = projectEligibleBatchesFEFO(
    fefoSorted,
    input.dailyConsumptionRate,
    policy,
    input.redistributionContext,
  );

  const expiredBatches = expiredRaw.map(buildIneligibleBatchProjection);
  const excludedBatches = excludedNonExpiredRaw.map(
    buildIneligibleBatchProjection,
  );

  const allBatches = [
    ...fefoOrderedEligibleBatches,
    ...expiredBatches,
    ...excludedBatches,
  ];

  const totalPhysicalQuantity = input.batches.reduce(
    (s, b) => s + b.physicalQuantity,
    0,
  );
  const totalReservedQuantity = input.batches.reduce(
    (s, b) => s + b.reservedQuantity,
    0,
  );
  const totalQuarantinedQuantity = input.batches.reduce(
    (s, b) => s + b.quarantinedQuantity,
    0,
  );
  const totalExpiredBucketQuantity = input.batches.reduce(
    (s, b) => s + b.expiredQuantity,
    0,
  );
  const totalUsableQuantity = fefoOrderedEligibleBatches.reduce(
    (s, b) => s + b.usableQuantity,
    0,
  );
  const totalProjectedConsumedQuantity = round4(
    fefoOrderedEligibleBatches.reduce(
      (s, b) => s + b.projectedConsumedQuantity,
      0,
    ),
  );

  // Phase 2K M-02: Future expiry exposure covers eligible usable stock only.
  const totalPotentiallyUnusedQuantity = round4(
    fefoOrderedEligibleBatches.reduce(
      (s, b) => s + b.potentiallyUnusedQuantity,
      0,
    ),
  );
  const totalAlreadyExpiredQuantity = expiredBatches.reduce(
    (s, b) => s + b.alreadyExpiredQuantity,
    0,
  );

  const valuedEligibleBatches = fefoOrderedEligibleBatches.filter(
    (b) => b.expiryExposureValueMinor !== null,
  );
  const totalExpiryExposureValueMinor =
    valuedEligibleBatches.length > 0
      ? valuedEligibleBatches.reduce(
          (s, b) => s + (b.expiryExposureValueMinor ?? 0),
          0,
        )
      : null;

  const valuedExpiredRaw = expiredRaw.filter(
    (r) => typeof r.batch.unitCostMinor === "number",
  );
  const totalAlreadyExpiredValueMinor =
    valuedExpiredRaw.length > 0
      ? valuedExpiredRaw.reduce(
          (s, r) =>
            s +
            Math.round(
              Math.max(0, r.batch.physicalQuantity) *
                (r.batch.unitCostMinor ?? 0),
            ),
          0,
        )
      : null;

  // Phase 2K M-04: Propagate upstream ForecastDataQuality and uncertainty flags.
  const forecastDataQuality: ForecastDataQualityTag =
    input.forecastDataQuality ?? "UNSPECIFIED";
  const uncertaintyFlags: RiskExplanation[] = [];

  if (forecastDataQuality === "INSUFFICIENT") {
    uncertaintyFlags.push({
      code: "FORECAST_DATA_QUALITY_INSUFFICIENT",
      severity: "CRITICAL",
      message:
        "Upstream demand forecast dataQuality is INSUFFICIENT; expiry consumption projections are highly uncertain and require manual verification.",
      metrics: { forecastDataQuality },
    });
  } else if (forecastDataQuality === "LIMITED") {
    uncertaintyFlags.push({
      code: "FORECAST_DATA_QUALITY_LIMITED",
      severity: "WARNING",
      message:
        "Upstream demand forecast dataQuality is LIMITED; expiry consumption projections carry elevated uncertainty.",
      metrics: { forecastDataQuality },
    });
  } else if (forecastDataQuality === "UNSPECIFIED") {
    uncertaintyFlags.push({
      code: "FORECAST_DATA_QUALITY_UNSPECIFIED",
      severity: "INFO",
      message:
        "Upstream demand forecast dataQuality was not provided; verify consumption rate provenance before acting on expiry projections.",
      metrics: { forecastDataQuality },
    });
  }

  const redistributionCandidateBatchIds = fefoOrderedEligibleBatches
    .filter((b) => b.redistribution?.status === "SUITABLE")
    .map((b) => b.batchId);

  const humanReviewRequiredBatchIds = fefoOrderedEligibleBatches
    .filter((b) => b.redistribution?.requiresHumanReview === true)
    .map((b) => b.batchId);

  const totalRecommendedRedistributionQuantity =
    fefoOrderedEligibleBatches.reduce(
      (s, b) => s + (b.redistribution?.recommendedRedistributionQuantity ?? 0),
      0,
    );

  const assumptions = [
    ...DOCUMENTED_ASSUMPTIONS,
    `Expiry day-count convention: ${policy.expiryDayCountConvention} (shared by donor FEFO projection and recipient post-arrival consumption).`,
    ...(input.forecastAssumptions ?? []),
  ];

  return {
    summary: {
      asOfFacilityDate: input.asOfFacilityDate,
      totalBatchesEvaluated: input.batches.length,
      eligibleBatchCount: fefoOrderedEligibleBatches.length,
      expiredBatchCount: expiredBatches.length,
      excludedNonExpiredBatchCount: excludedBatches.length,
      totalPhysicalQuantity,
      totalReservedQuantity,
      totalQuarantinedQuantity,
      totalExpiredBucketQuantity,
      totalUsableQuantity,
      totalProjectedConsumedQuantity,
      totalPotentiallyUnusedQuantity,
      totalAlreadyExpiredQuantity,
      totalExpiryExposureValueMinor,
      totalAlreadyExpiredValueMinor,
      forecastDataQuality,
      uncertaintyFlags,
      redistributionCandidateBatchIds,
      humanReviewRequiredBatchIds,
      totalRecommendedRedistributionQuantity,
    },
    fefoOrderedEligibleBatches,
    expiredBatches,
    excludedBatches,
    allBatches,
    assumptions,
  };
}
