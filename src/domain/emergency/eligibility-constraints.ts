/**
 * MediBridge — Phase 2H / 2K: Emergency Prioritisation Engine
 * Stage 1: Hard Eligibility, Canonical UrgencyTier, and Safety Constraints.
 *
 * Strictly separated from Stage 2 weighted ranking.
 * UrgencyTier classification aligns with IMPLEMENTATION_CONTRACT.md §6
 * and tests/fixtures/scenario-verifier.ts (`CRITICAL_IMMINENT`, `HIGH`, `MODERATE`, `LOW`).
 */

import { buildReasonCode } from "./reason-codes";
import type {
  CriticalityClassificationResult,
  DemandSurgeResult,
  EligibilityAndSafetyResult,
  EligibilityStatus,
  EmergencyPrioritisationConfig,
  ReasonCodeId,
  SafetyOverrideLevel,
  StockoutUrgencyResult,
  StructuredReasonCode,
  UrgencyTier,
} from "./types";

export function classifyCanonicalUrgencyTier(
  stockoutUrgency: StockoutUrgencyResult,
  criticality: CriticalityClassificationResult,
  demandSurge: DemandSurgeResult,
  config: EmergencyPrioritisationConfig,
): UrgencyTier {
  const days = stockoutUrgency.effectiveDaysOfSupply;
  if (days === null || stockoutUrgency.effectiveBand === "STABLE") {
    return "LOW";
  }

  const { imminentDays, criticalOrSurgeImminentDays, highDays, moderateDays } =
    config.stockoutThresholds;

  // Phase 2K H-04: Honor z-score-promoted EXTREME_SURGE consistently with demandSurge.level.
  const isExtremeSurge =
    demandSurge.level === "EXTREME_SURGE" ||
    (demandSurge.surgeRatio !== null &&
      demandSurge.surgeRatio >= config.demandSurgeThresholds.extremeRatio);

  if (
    days <= imminentDays ||
    (criticality.criticality === "CRITICAL" &&
      days <= criticalOrSurgeImminentDays) ||
    (isExtremeSurge && days <= criticalOrSurgeImminentDays)
  ) {
    return "CRITICAL_IMMINENT";
  }

  if (days <= highDays) {
    return "HIGH";
  }

  if (days <= moderateDays) {
    return "MODERATE";
  }

  return "LOW";
}

export function evaluateEligibilityAndSafety(
  stockoutUrgency: StockoutUrgencyResult,
  criticality: CriticalityClassificationResult,
  demandSurge: DemandSurgeResult,
  config: EmergencyPrioritisationConfig,
): EligibilityAndSafetyResult {
  const reasons: StructuredReasonCode[] = [];
  const hardConstraintsTriggered: ReasonCodeId[] = [];

  // 1. Hard eligibility gate
  let eligibilityStatus: EligibilityStatus;
  let isEligibleForRedistribution: boolean;

  if (stockoutUrgency.replenishmentCoverage.coversHorizonDeficit) {
    eligibilityStatus = "INELIGIBLE_COVERED_BY_CONFIRMED_SUPPLY";
    isEligibleForRedistribution = false;
    hardConstraintsTriggered.push("INELIGIBLE_COVERED_BY_CONFIRMED_SUPPLY");
    reasons.push(
      buildReasonCode(
        "INELIGIBLE_COVERED_BY_CONFIRMED_SUPPLY",
        "ELIGIBILITY",
        "INFO",
        "Ineligible for emergency redistribution: confirmed inbound replenishment arrives in time and covers the planning horizon deficit.",
        {
          confirmedTimelyQuantity:
            stockoutUrgency.replenishmentCoverage.confirmedTimelyQuantity,
          effectiveStockoutHours: stockoutUrgency.effectiveStockoutHours,
        },
      ),
    );
  } else if (stockoutUrgency.effectiveBand === "STABLE") {
    eligibilityStatus = "INELIGIBLE_NO_SHORTAGE";
    isEligibleForRedistribution = false;
    hardConstraintsTriggered.push("INELIGIBLE_STABLE_INVENTORY");
    reasons.push(
      buildReasonCode(
        "INELIGIBLE_STABLE_INVENTORY",
        "ELIGIBILITY",
        "INFO",
        "Ineligible for emergency redistribution: projected inventory is stable beyond the shortage window.",
        {
          effectiveDaysOfSupply: stockoutUrgency.effectiveDaysOfSupply,
          lowDaysThreshold: config.stockoutThresholds.lowDays,
        },
      ),
    );
  } else if (criticality.requiresManualConfiguration) {
    eligibilityStatus = "ELIGIBLE_REQUIRES_MANUAL_REVIEW";
    isEligibleForRedistribution = true;
    reasons.push(
      buildReasonCode(
        "ELIGIBLE_SHORTAGE_DETECTED",
        "ELIGIBILITY",
        "HIGH",
        "Eligible for redistribution due to projected shortage, but requires manual review because medicine criticality is unconfigured.",
        {
          effectiveDaysOfSupply: stockoutUrgency.effectiveDaysOfSupply,
          effectiveBand: stockoutUrgency.effectiveBand,
        },
      ),
    );
  } else {
    eligibilityStatus = "ELIGIBLE";
    isEligibleForRedistribution = true;
    reasons.push(
      buildReasonCode(
        "ELIGIBLE_SHORTAGE_DETECTED",
        "ELIGIBILITY",
        stockoutUrgency.effectiveBand === "ALREADY_STOCKED_OUT" ||
          stockoutUrgency.effectiveBand === "IMMINENT"
          ? "CRITICAL"
          : "MEDIUM",
        `Eligible for redistribution: effective stockout urgency band is ${stockoutUrgency.effectiveBand}.`,
        {
          effectiveDaysOfSupply: stockoutUrgency.effectiveDaysOfSupply,
          effectiveBand: stockoutUrgency.effectiveBand,
        },
      ),
    );
  }

  // 2. Canonical UrgencyTier (forced to LOW when ineligible/covered)
  const urgencyTier: UrgencyTier = isEligibleForRedistribution
    ? classifyCanonicalUrgencyTier(
        stockoutUrgency,
        criticality,
        demandSurge,
        config,
      )
    : "LOW";

  // 3. Hard safety constraints (non-compensable, independent of weighted score)
  let safetyOverride: SafetyOverrideLevel = "NONE";
  let requiresManualReview = false;

  if (
    isEligibleForRedistribution &&
    criticality.criticality === "CRITICAL" &&
    stockoutUrgency.effectiveStockoutHours !== null &&
    stockoutUrgency.effectiveStockoutHours <= config.safetyOverrideImmediateHours
  ) {
    safetyOverride = "SAFETY_OVERRIDE_IMMEDIATE";
    hardConstraintsTriggered.push("SAFETY_OVERRIDE_IMMEDIATE_CRITICAL_STOCKOUT");
    reasons.push(
      buildReasonCode(
        "SAFETY_OVERRIDE_IMMEDIATE_CRITICAL_STOCKOUT",
        "SAFETY_CONSTRAINT",
        "CRITICAL",
        `Hard safety override activated: CRITICAL medicine faces effective stockout in ${stockoutUrgency.effectiveStockoutHours}h (<= ${config.safetyOverrideImmediateHours}h override threshold).`,
        {
          criticality: criticality.criticality,
          effectiveStockoutHours: stockoutUrgency.effectiveStockoutHours,
          safetyOverrideImmediateHours: config.safetyOverrideImmediateHours,
        },
      ),
    );
  }

  if (criticality.requiresManualConfiguration) {
    requiresManualReview = true;
    hardConstraintsTriggered.push("SAFETY_MANUAL_REVIEW_MISSING_CRITICALITY");
    reasons.push(
      buildReasonCode(
        "SAFETY_MANUAL_REVIEW_MISSING_CRITICALITY",
        "SAFETY_CONSTRAINT",
        "HIGH",
        "Safety constraint: medicine lacks explicit criticality configuration and must be reviewed by an authorized operator rather than inferred by AI.",
        {
          criticality: criticality.criticality,
        },
      ),
    );
  }

  if (isEligibleForRedistribution && stockoutUrgency.isDeliveryDeadlineBreached) {
    hardConstraintsTriggered.push("SAFETY_DEADLINE_BREACHED");
    reasons.push(
      buildReasonCode(
        "SAFETY_DEADLINE_BREACHED",
        "SAFETY_CONSTRAINT",
        "CRITICAL",
        `Safety constraint: effective stockout (${stockoutUrgency.effectiveStockoutHours}h) occurs before the required delivery deadline (${stockoutUrgency.deliveryDeadlineHours}h).`,
        {
          effectiveStockoutHours: stockoutUrgency.effectiveStockoutHours,
          deliveryDeadlineHours: stockoutUrgency.deliveryDeadlineHours,
          deliveryDeadlineMarginMinutes:
            stockoutUrgency.deliveryDeadlineMarginMinutes,
        },
      ),
    );
  }

  return {
    eligibilityStatus,
    isEligibleForRedistribution,
    urgencyTier,
    safetyOverride,
    requiresManualReview,
    hardConstraintsTriggered,
    reasons,
  };
}
