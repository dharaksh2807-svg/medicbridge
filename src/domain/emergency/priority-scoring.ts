/**
 * MediBridge — Phase 2H / 2K: Emergency Prioritisation Engine
 * Stage 2: Configurable Clamped [0, 1] Weighted Priority Score & Lexicographic Ordering.
 *
 * Binding contract (IMPLEMENTATION_CONTRACT.md §6, ALGORITHMS.md §12 #8):
 * "Emergency ordering is lexicographic by urgency tier (CRITICAL_IMMINENT, HIGH,
 *  MODERATE, LOW) then clamped weighted score [0,1] as tie-breaker."
 */

import { validatePriorityWeights } from "./config";
import { clampUnitScore, roundMetric } from "./reason-codes";
import type {
  CriticalityClassificationResult,
  DemandSurgeResult,
  EmergencyPrioritisationConfig,
  EmergencyPrioritisationResult,
  ResolvedCriticality,
  ServiceDisruptionRiskResult,
  StockoutUrgencyResult,
  UrgencyTier,
  WeightedPriorityScoreResult,
  WeightedScoreComponent,
} from "./types";

export function calculateWeightedPriorityScore(
  stockoutUrgency: StockoutUrgencyResult,
  criticality: CriticalityClassificationResult,
  demandSurge: DemandSurgeResult,
  serviceDisruptionRisk: ServiceDisruptionRiskResult,
  config: EmergencyPrioritisationConfig,
): WeightedPriorityScoreResult {
  validatePriorityWeights(config.weights);

  const breakdown: WeightedScoreComponent[] = [
    {
      factor: "stockoutUrgency",
      rawScore: stockoutUrgency.score,
      weight: config.weights.stockoutUrgency,
      weightedContribution: roundMetric(
        stockoutUrgency.score * config.weights.stockoutUrgency,
        4,
      ),
    },
    {
      factor: "medicineCriticality",
      rawScore: criticality.score,
      weight: config.weights.medicineCriticality,
      weightedContribution: roundMetric(
        criticality.score * config.weights.medicineCriticality,
        4,
      ),
    },
    {
      factor: "demandSurge",
      rawScore: demandSurge.score,
      weight: config.weights.demandSurge,
      weightedContribution: roundMetric(
        demandSurge.score * config.weights.demandSurge,
        4,
      ),
    },
    {
      factor: "serviceDependency",
      rawScore: serviceDisruptionRisk.score,
      weight: config.weights.serviceDependency,
      weightedContribution: roundMetric(
        serviceDisruptionRisk.score * config.weights.serviceDependency,
        4,
      ),
    },
  ];

  const exactSum =
    stockoutUrgency.score * config.weights.stockoutUrgency +
    criticality.score * config.weights.medicineCriticality +
    demandSurge.score * config.weights.demandSurge +
    serviceDisruptionRisk.score * config.weights.serviceDependency;

  return {
    totalScore: clampUnitScore(exactSum),
    breakdown,
  };
}

const URGENCY_TIER_RANK: Readonly<Record<UrgencyTier, number>> = {
  CRITICAL_IMMINENT: 1,
  HIGH: 2,
  MODERATE: 3,
  LOW: 4,
};

const CRITICALITY_TIEBREAK_RANK: Readonly<Record<ResolvedCriticality, number>> = {
  CRITICAL: 1,
  HIGH: 2,
  UNCONFIGURED: 3,
  NORMAL: 4,
  LOW: 5,
};

/**
 * Deterministic total-order comparator enforcing IMPLEMENTATION_CONTRACT.md §6:
 * 1. Eligible items ahead of ineligible/covered items.
 * 2. Canonical `urgencyTier` lexicographic order: CRITICAL_IMMINENT -> HIGH -> MODERATE -> LOW (Phase 2K M-03 invariant).
 * 3. Hard safety overrides (`SAFETY_OVERRIDE_IMMEDIATE`) first within tier.
 * 4. Clamped weighted priority score [0, 1] descending (tie-breaker within tier).
 * 5. Earlier effective stockout hours ascending.
 * 6. Higher configured criticality rank.
 * 7. Stable lexicographic `itemId` ascending.
 */
export function comparePrioritisationResults(
  a: EmergencyPrioritisationResult,
  b: EmergencyPrioritisationResult,
): number {
  const aEligible = a.eligibilityAndSafety.isEligibleForRedistribution ? 1 : 0;
  const bEligible = b.eligibilityAndSafety.isEligibleForRedistribution ? 1 : 0;
  if (aEligible !== bEligible) {
    return bEligible - aEligible;
  }

  const aTierRank = URGENCY_TIER_RANK[a.eligibilityAndSafety.urgencyTier];
  const bTierRank = URGENCY_TIER_RANK[b.eligibilityAndSafety.urgencyTier];
  if (aTierRank !== bTierRank) {
    return aTierRank - bTierRank;
  }

  const aOverride =
    a.eligibilityAndSafety.safetyOverride === "SAFETY_OVERRIDE_IMMEDIATE" ? 1 : 0;
  const bOverride =
    b.eligibilityAndSafety.safetyOverride === "SAFETY_OVERRIDE_IMMEDIATE" ? 1 : 0;
  if (aOverride !== bOverride) {
    return bOverride - aOverride;
  }

  if (a.priorityScore.totalScore !== b.priorityScore.totalScore) {
    return b.priorityScore.totalScore - a.priorityScore.totalScore;
  }

  const aHours =
    a.stockoutUrgency.effectiveStockoutHours ?? Number.POSITIVE_INFINITY;
  const bHours =
    b.stockoutUrgency.effectiveStockoutHours ?? Number.POSITIVE_INFINITY;
  if (aHours !== bHours) {
    return aHours - bHours;
  }

  const aCritRank = CRITICALITY_TIEBREAK_RANK[a.criticality.criticality];
  const bCritRank = CRITICALITY_TIEBREAK_RANK[b.criticality.criticality];
  if (aCritRank !== bCritRank) {
    return aCritRank - bCritRank;
  }

  return a.itemId.localeCompare(b.itemId);
}
