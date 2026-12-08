/**
 * MediBridge — Phase 3C: Transportation Cost Intelligence
 * Deterministic cost-data quality indicator and provenance classification.
 */

import type { CostEstimateDTO } from "@/contracts/dto";
import { roundDecimal } from "./money";
import type {
  CostDataQualityIndicator,
  CostQualityLevel,
  CostQualitySource,
  TransportCostInput,
  TransportCostReasonCode,
  TransportCostValidationIssue,
} from "./types";

const MISSING_FIELD_ERROR_CODES: ReadonlySet<TransportCostReasonCode> = new Set(
  [
    "MISSING_PRICING_PROFILE",
    "MISSING_CURRENCY",
    "MISSING_ROAD_DISTANCE",
    "MISSING_FIXED_VEHICLE_RATE",
    "MISSING_RATE_PER_KM",
    "MISSING_HANDLING_RATE",
    "MISSING_SPECIAL_HANDLING_RATE",
    "MISSING_COLD_CHAIN_RATE",
  ],
);

/**
 * 9. Cost-data quality indicator.
 * Distinguishes INVALID (ineligible / negative / currency mismatch / malformed)
 * from INCOMPLETE (missing required inputs or rates) and scores complete estimates
 * across HIGH (verified quotes), MEDIUM (complete synthetic/configured profiles),
 * and LOW (degraded synthetic/estimated inputs).
 */
export function evaluateCostDataQuality(params: {
  input: TransportCostInput;
  eligible: boolean;
  totalEstimatedCostMinor: number | null;
  unitCostComputed: boolean;
  missingFields: readonly string[];
  validationIssues: readonly TransportCostValidationIssue[];
  reasonCodes: readonly TransportCostReasonCode[];
}): CostDataQualityIndicator {
  const {
    input,
    eligible,
    totalEstimatedCostMinor,
    unitCostComputed,
    missingFields,
    validationIssues,
    reasonCodes,
  } = params;

  const profile = input.pricingProfile ?? null;
  const isSyntheticPricing = Boolean(
    profile?.isSynthetic ||
    profile?.source === "CONFIGURED_SIMULATION" ||
    input.rateOverrides?.provenance === "CONFIGURED_SIMULATION" ||
    input.additionalCharges?.some(
      (charge) => charge.provenance === "CONFIGURED_SIMULATION",
    ),
  );

  const warnings = validationIssues
    .filter((issue) => issue.severity === "WARNING")
    .map((issue) => issue.message);

  const errorIssues = validationIssues.filter(
    (issue) => issue.severity === "ERROR",
  );
  const hasNonMissingErrors = errorIssues.some(
    (issue) => !MISSING_FIELD_ERROR_CODES.has(issue.code),
  );

  // Case 1: Ineligible transport or structural/domain validation errors -> INVALID
  if (!eligible || hasNonMissingErrors) {
    return {
      level: "INVALID",
      score: 0,
      source: "INCOMPLETE",
      dtoSource: "INCOMPLETE",
      isSyntheticPricing,
      isComplete: false,
      missingFields,
      warnings,
      reasonCodes,
    };
  }

  // Case 2: Missing required rates/inputs -> INCOMPLETE (never silently 0)
  if (totalEstimatedCostMinor === null || errorIssues.length > 0) {
    const completenessScore = Math.max(
      0.1,
      roundDecimal(0.4 - missingFields.length * 0.08, 2),
    );
    return {
      level: "INCOMPLETE",
      score: completenessScore,
      source: "INCOMPLETE",
      dtoSource: "INCOMPLETE",
      isSyntheticPricing,
      isComplete: false,
      missingFields,
      warnings,
      reasonCodes,
    };
  }

  // Case 3: Complete computable estimate
  const hasVerifiedQuote =
    profile !== null &&
    !isSyntheticPricing &&
    profile.source === "VERIFIED_QUOTE";
  const hasManualOverride =
    input.rateOverrides !== undefined ||
    Boolean(
      input.additionalCharges?.some(
        (charge) =>
          charge.provenance !== undefined &&
          charge.provenance !== "VERIFIED_QUOTE",
      ),
    );
  const hasEstimatedDistance =
    input.roadDistanceProvenance !== "VERIFIED_QUOTE";

  let source: CostQualitySource;
  if (hasVerifiedQuote && !hasManualOverride && !hasEstimatedDistance) {
    source = "VERIFIED_QUOTE";
  } else if (hasVerifiedQuote && (hasManualOverride || hasEstimatedDistance)) {
    source = "HYBRID";
  } else {
    source = "CONFIGURED_SIMULATION";
  }

  let score =
    source === "VERIFIED_QUOTE" ? 1.0 : source === "HYBRID" ? 0.8 : 0.7;

  if (hasEstimatedDistance) {
    score -= 0.15;
  }
  if (!unitCostComputed) {
    score -= 0.15;
  }
  if (reasonCodes.includes("CAPPED_BY_VEHICLE_CAPACITY")) {
    score -= 0.05;
  }
  if (
    hasManualOverride &&
    input.rateOverrides?.provenance !== "VERIFIED_QUOTE"
  ) {
    score -= 0.05;
  }

  const clampedScore = roundDecimal(Math.max(0.1, Math.min(1.0, score)), 2);

  let level: CostQualityLevel;
  if (clampedScore >= 0.85) {
    level = "HIGH";
  } else if (clampedScore >= 0.55) {
    level = "MEDIUM";
  } else {
    level = "LOW";
  }

  const dtoSource: CostEstimateDTO["source"] =
    source === "VERIFIED_QUOTE" ? "QUOTE" : "CONFIGURED_SIMULATION";

  return {
    level,
    score: clampedScore,
    source,
    dtoSource,
    isSyntheticPricing,
    isComplete: true,
    missingFields,
    warnings,
    reasonCodes,
  };
}
