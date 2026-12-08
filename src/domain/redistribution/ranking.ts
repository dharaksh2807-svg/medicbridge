/**
 * MediBridge — Phase 3D: Transparent Multi-Factor Donor Ranking Engine
 *
 * Guarantees:
 * - Only feasible candidates (having passed ALL hard constraints) are ranked.
 * - No opaque AI score: every factor exposes rawValue, normalizedScore, configuredWeight,
 *   effectiveWeight, weightedContribution, availability, and human-readable rationale.
 * - Missing criteria are never coerced to 0; candidates are flagged INCOMPLETE with
 *   RANKING_INCOMPLETE_MISSING_CRITERIA and available weights are re-normalized.
 * - In ALREADY_STOCKED_OUT rescue mode, feasible donors are sorted primarily by minimum ETA.
 */

import { RANKING_FACTOR_KEYS } from "./config";
import type {
  DonorEvaluationResult,
  RankingCompleteness,
  RankingFactorBreakdown,
  RankingFactorKey,
  RankingWeights,
  StructuredExplanation,
} from "./types";

function round4(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

interface FactorMeta {
  readonly higherIsBetter: boolean;
  readonly unit: string;
  readonly extract: (candidate: DonorEvaluationResult) => number | null;
  readonly describe: (raw: number | null) => string;
}

function computeWeightedAvgRemainingShelfLife(
  candidate: DonorEvaluationResult,
): number | null {
  if (candidate.batchAllocations.length === 0 || candidate.transferQuantity <= 0) {
    return null;
  }
  let weightedSum = 0;
  let totalQty = 0;
  for (const alloc of candidate.batchAllocations) {
    weightedSum += alloc.remainingShelfLifeAtArrivalDays * alloc.allocatedQuantity;
    totalQty += alloc.allocatedQuantity;
  }
  return totalQty > 0 ? round4(weightedSum / totalQty) : null;
}

const FACTOR_SPECS: Readonly<Record<RankingFactorKey, FactorMeta>> = {
  deadlineMargin: {
    higherIsBetter: true,
    unit: "minutes",
    extract: (c) => c.transport.deadlineMarginMinutes,
    describe: (raw) =>
      raw !== null
        ? `Delivery margin of ${raw} minutes before deadline (higher is safer).`
        : "No explicit deadline margin available.",
  },
  eta: {
    higherIsBetter: false,
    unit: "minutes",
    extract: (c) => c.transport.totalEtaMinutes,
    describe: (raw) =>
      raw !== null
        ? `Total estimated arrival time of ${raw} minutes (lower is faster).`
        : "Total ETA unavailable.",
  },
  costPerUnit: {
    higherIsBetter: false,
    unit: "minor_units_per_unit",
    extract: (c) => c.cost.costPerUnitMinor,
    describe: (raw) =>
      raw !== null
        ? `Estimated transport cost of ${raw} minor units per unit delivered (lower is more economical).`
        : "Transport cost per unit unavailable (cost estimate incomplete).",
  },
  roadDistance: {
    higherIsBetter: false,
    unit: "km",
    extract: (c) => c.route.roadDistanceKm,
    describe: (raw) =>
      raw !== null
        ? `Road distance of ${raw} km (shorter distance reduces transit risk).`
        : "Road distance unavailable.",
  },
  donorResidualStockSafety: {
    higherIsBetter: true,
    unit: "ratio",
    extract: (c) =>
      c.donorInventory ? round4(c.donorInventory.postTransferSafetyBufferRatio) : null,
    describe: (raw) =>
      raw !== null
        ? `Donor post-transfer safety buffer ratio of ${raw}x safety stock (higher protects donor resilience).`
        : "Donor residual safety buffer unavailable.",
  },
  expirySuitability: {
    higherIsBetter: false,
    unit: "days",
    extract: (c) => computeWeightedAvgRemainingShelfLife(c),
    describe: (raw) =>
      raw !== null
        ? `Weighted average post-arrival shelf life of ${raw} days (shorter compliant shelf life prioritized to reduce network expiry waste).`
        : "Allocated batch shelf-life profile unavailable.",
  },
};

function normalizeValue(
  value: number,
  min: number,
  max: number,
  higherIsBetter: boolean,
): number {
  if (Math.abs(max - min) <= 1e-9) {
    return 1;
  }
  const ratio = higherIsBetter
    ? (value - min) / (max - min)
    : (max - value) / (max - min);
  return round4(Math.min(1, Math.max(0, ratio)));
}

/**
 * Responsibility 13: Rank feasible donor candidates using transparent, weighted criteria.
 */
export function rankEligibleDonors(params: {
  readonly eligibleCandidates: readonly DonorEvaluationResult[];
  readonly weights: RankingWeights;
  readonly stockoutRescueMode: boolean;
}): readonly DonorEvaluationResult[] {
  const { eligibleCandidates, weights, stockoutRescueMode } = params;
  if (eligibleCandidates.length === 0) {
    return [];
  }

  // Precompute min/max across feasible candidates for each factor.
  const bounds: Record<RankingFactorKey, { min: number; max: number } | null> = {
    deadlineMargin: null,
    eta: null,
    costPerUnit: null,
    roadDistance: null,
    donorResidualStockSafety: null,
    expirySuitability: null,
  };

  for (const key of RANKING_FACTOR_KEYS) {
    const values = eligibleCandidates
      .map((c) => FACTOR_SPECS[key].extract(c))
      .filter((v): v is number => v !== null && Number.isFinite(v));

    if (values.length > 0) {
      bounds[key] = {
        min: Math.min(...values),
        max: Math.max(...values),
      };
    }
  }

  const scored = eligibleCandidates.map((candidate) => {
    const rawValues: Record<RankingFactorKey, number | null> = {
      deadlineMargin: FACTOR_SPECS.deadlineMargin.extract(candidate),
      eta: FACTOR_SPECS.eta.extract(candidate),
      costPerUnit: FACTOR_SPECS.costPerUnit.extract(candidate),
      roadDistance: FACTOR_SPECS.roadDistance.extract(candidate),
      donorResidualStockSafety:
        FACTOR_SPECS.donorResidualStockSafety.extract(candidate),
      expirySuitability: FACTOR_SPECS.expirySuitability.extract(candidate),
    };

    const missingKeys: RankingFactorKey[] = [];
    let availableWeightSum = 0;

    for (const key of RANKING_FACTOR_KEYS) {
      if (rawValues[key] !== null && bounds[key] !== null) {
        availableWeightSum += weights[key];
      } else if (weights[key] > 0) {
        missingKeys.push(key);
      }
    }

    const rankingCompleteness: RankingCompleteness =
      missingKeys.length === 0 ? "COMPLETE" : "INCOMPLETE";

    const rankingFactors: RankingFactorBreakdown[] = [];
    let compositeScore = 0;

    for (const key of RANKING_FACTOR_KEYS) {
      const spec = FACTOR_SPECS[key];
      const rawValue = rawValues[key];
      const factorBounds = bounds[key];
      const configuredWeight = weights[key];

      if (rawValue !== null && factorBounds !== null) {
        const normalizedScore = normalizeValue(
          rawValue,
          factorBounds.min,
          factorBounds.max,
          spec.higherIsBetter,
        );
        const effectiveWeight =
          availableWeightSum > 0
            ? round4(configuredWeight / availableWeightSum)
            : 0;
        const weightedContribution = round4(normalizedScore * effectiveWeight);
        compositeScore += weightedContribution;

        rankingFactors.push({
          factor: key,
          available: true,
          rawValue,
          unit: spec.unit,
          normalizedScore,
          configuredWeight,
          effectiveWeight,
          weightedContribution,
          rationale: spec.describe(rawValue),
        });
      } else {
        rankingFactors.push({
          factor: key,
          available: false,
          rawValue: null,
          unit: spec.unit,
          normalizedScore: null,
          configuredWeight,
          effectiveWeight: 0,
          weightedContribution: 0,
          rationale: spec.describe(null),
        });
      }
    }

    const clampedScore = round4(Math.min(1, Math.max(0, compositeScore)));
    const extraExplanations: StructuredExplanation[] = [];

    if (rankingCompleteness === "INCOMPLETE") {
      extraExplanations.push({
        code: "RANKING_INCOMPLETE_MISSING_CRITERIA",
        category: "RANKING",
        severity: "MEDIUM",
        message: `Candidate ${candidate.donorFacilityCode} ranking is incomplete due to missing criteria: ${missingKeys.join(", ")}. Available factor weights were re-normalized.`,
        metrics: {
          missingCriteria: missingKeys.join(","),
          missingCount: missingKeys.length,
        },
      });
    }

    const mergedExplanations = [...candidate.explanations, ...extraExplanations];
    const mergedCodes = Array.from(
      new Set(mergedExplanations.map((e) => e.code)),
    );

    return {
      ...candidate,
      rankScore: clampedScore,
      rankingCompleteness,
      rankingFactors,
      explanations: mergedExplanations,
      explanationCodes: mergedCodes,
    };
  });

  // Deterministic ordering:
  // - In ALREADY_STOCKED_OUT rescue mode: minimum ETA first, then rankScore DESC.
  // - In standard mode: rankScore DESC, then minimum ETA ASC.
  scored.sort((a, b) => {
    const etaA = a.transport.totalEtaMinutes ?? Number.POSITIVE_INFINITY;
    const etaB = b.transport.totalEtaMinutes ?? Number.POSITIVE_INFINITY;
    const scoreA = a.rankScore ?? -1;
    const scoreB = b.rankScore ?? -1;

    if (stockoutRescueMode) {
      if (etaA !== etaB) return etaA - etaB;
      if (scoreA !== scoreB) return scoreB - scoreA;
    } else {
      if (scoreA !== scoreB) return scoreB - scoreA;
      if (etaA !== etaB) return etaA - etaB;
    }

    const costA = a.cost.costPerUnitMinor ?? Number.POSITIVE_INFINITY;
    const costB = b.cost.costPerUnitMinor ?? Number.POSITIVE_INFINITY;
    if (costA !== costB) return costA - costB;

    return a.donorFacilityId.localeCompare(b.donorFacilityId);
  });

  return scored.map((candidate, idx) => ({
    ...candidate,
    rankPosition: idx + 1,
  }));
}
