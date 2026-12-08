/**
 * MediBridge — Phase 2H / 2K: Emergency Prioritisation Engine
 * Module 4: Facility service disruption risk indicator.
 *
 * Strictly operational (`scope: "FACILITY_SERVICE_CONTINUITY"`).
 * Never claims to predict individual patient outcomes.
 * Accepts `StockPolicy.serviceDependencyScore` ([0, 1]) directly and/or
 * configured operational `dependentUnits`.
 * When neither is configured, applies a deterministic conservative fallback
 * and emits an uncertainty flag (ALGORITHMS.md §6, Phase 2K H-07).
 */

import { buildReasonCode, clampUnitScore, roundMetric } from "./reason-codes";
import type {
  EmergencyPrioritisationConfig,
  FacilityServiceDependencyInput,
  FacilityServiceUnit,
  ServiceDisruptionRiskLevel,
  ServiceDisruptionRiskResult,
  StockoutUrgencyResult,
  StructuredReasonCode,
} from "./types";

function classifyServiceRiskLevel(score: number): ServiceDisruptionRiskLevel {
  if (score >= 0.8) {
    return "CRITICAL";
  }
  if (score >= 0.6) {
    return "HIGH";
  }
  if (score >= 0.4) {
    return "MODERATE";
  }
  if (score >= 0.2) {
    return "LOW";
  }
  return "MINIMAL";
}

export function evaluateServiceDisruptionRisk(
  dependency: FacilityServiceDependencyInput,
  stockoutUrgency: StockoutUrgencyResult,
  config: EmergencyPrioritisationConfig,
): ServiceDisruptionRiskResult {
  const uniqueUnits = Array.from(new Set(dependency.dependentUnits ?? []));

  let maxUnitWeight = 0;
  let highestImpactUnit: FacilityServiceUnit | null = null;
  for (const unit of uniqueUnits) {
    const weight = config.serviceUnitWeights[unit] ?? 0;
    if (weight > maxUnitWeight) {
      maxUnitWeight = weight;
      highestImpactUnit = unit;
    }
  }

  const breadthBonus = Math.min(
    0.12,
    Math.max(0, uniqueUnits.length - 1) * 0.04,
  );
  const unitBasedExposure = Math.min(1, maxUnitWeight + breadthBonus);

  const policyScore =
    dependency.serviceDependencyScore !== undefined &&
    dependency.serviceDependencyScore !== null &&
    Number.isFinite(dependency.serviceDependencyScore)
      ? clampUnitScore(dependency.serviceDependencyScore)
      : null;

  const isConfigured = policyScore !== null || uniqueUnits.length > 0;
  const requiresManualConfiguration = !isConfigured;

  // Phase 2K H-07: Never silently score missing service dependency as 0.
  let structuralExposure = isConfigured
    ? policyScore !== null
      ? Math.max(policyScore, unitBasedExposure)
      : unitBasedExposure
    : config.missingServiceDependencyFallbackScore;

  if (dependency.isSingleSourceFacility) {
    structuralExposure = Math.min(
      1,
      structuralExposure + config.singleSourceBonus,
    );
  }

  if (dependency.hasTherapeuticSubstitute) {
    structuralExposure = structuralExposure * config.substituteMitigationFactor;
  }

  const urgencyMultiplier =
    stockoutUrgency.effectiveBand === "STABLE"
      ? 0.15
      : 0.4 + 0.6 * stockoutUrgency.score;

  const score = clampUnitScore(structuralExposure * urgencyMultiplier);
  const level = classifyServiceRiskLevel(score);

  const metrics = {
    isConfigured,
    policyServiceDependencyScore: policyScore,
    dependentUnitsCount: uniqueUnits.length,
    highestImpactUnit,
    hasTherapeuticSubstitute: dependency.hasTherapeuticSubstitute,
    isSingleSourceFacility: Boolean(dependency.isSingleSourceFacility),
    structuralExposure: roundMetric(structuralExposure, 4),
    urgencyMultiplier: roundMetric(urgencyMultiplier, 4),
    score,
  };

  const reasons: StructuredReasonCode[] = [];

  if (requiresManualConfiguration) {
    reasons.push(
      buildReasonCode(
        "SERVICE_DEPENDENCY_MISSING_CONSERVATIVE_FALLBACK",
        "SERVICE_RISK",
        "MEDIUM",
        `Facility service dependency is unconfigured (no serviceDependencyScore or dependentUnits); applied conservative fallback (${config.missingServiceDependencyFallbackScore}) instead of silently scoring zero.`,
        metrics,
      ),
    );
  }

  if (level === "CRITICAL" && !dependency.hasTherapeuticSubstitute) {
    reasons.push(
      buildReasonCode(
        "SERVICE_RISK_CRITICAL_NO_SUBSTITUTE",
        "SERVICE_RISK",
        "CRITICAL",
        `Critical facility service continuity risk (${score}): ${highestImpactUnit ?? "configured service dependency"} has no on-site therapeutic substitute.`,
        metrics,
      ),
    );
  } else if (level === "CRITICAL" || level === "HIGH") {
    reasons.push(
      buildReasonCode(
        "SERVICE_RISK_HIGH",
        "SERVICE_RISK",
        "HIGH",
        `High facility service continuity risk (${score})${highestImpactUnit ? ` (highest impact unit: ${highestImpactUnit})` : ""}.`,
        metrics,
      ),
    );
  } else if (level === "MODERATE") {
    reasons.push(
      buildReasonCode(
        "SERVICE_RISK_MODERATE",
        "SERVICE_RISK",
        "MEDIUM",
        `Moderate facility service continuity risk (${score}).`,
        metrics,
      ),
    );
  } else {
    reasons.push(
      buildReasonCode(
        "SERVICE_RISK_LOW_OR_MINIMAL",
        "SERVICE_RISK",
        "LOW",
        `Low/minimal facility service continuity risk (${score}).`,
        metrics,
      ),
    );
  }

  return {
    scope: "FACILITY_SERVICE_CONTINUITY",
    level,
    score,
    isConfigured,
    requiresManualConfiguration,
    highestImpactUnit,
    hasTherapeuticSubstitute: dependency.hasTherapeuticSubstitute,
    reasons,
  };
}
