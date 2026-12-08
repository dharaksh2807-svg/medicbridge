/**
 * MediBridge — Phase 2H / 2K: Emergency Prioritisation Engine
 * Module 6: Deterministic operational escalation flags.
 *
 * Guides human reviewers and downstream transfer workflows without ever
 * automatically approving transfers or claiming individual patient outcomes.
 */

import type {
  CriticalityClassificationResult,
  DataProvenanceSummary,
  DemandSurgeResult,
  EligibilityAndSafetyResult,
  EmergencyPrioritisationConfig,
  EscalationFlag,
  ForecastDataQualityTag,
  ServiceDisruptionRiskResult,
  StockoutUrgencyResult,
} from "./types";

export function evaluateEscalationFlags(
  eligibilityAndSafety: EligibilityAndSafetyResult,
  stockoutUrgency: StockoutUrgencyResult,
  demandSurge: DemandSurgeResult,
  criticality: CriticalityClassificationResult,
  serviceDisruptionRisk: ServiceDisruptionRiskResult,
  provenanceSummary: DataProvenanceSummary,
  config: EmergencyPrioritisationConfig,
  forecastDataQuality: ForecastDataQualityTag = "UNSPECIFIED",
): readonly EscalationFlag[] {
  const flags: EscalationFlag[] = [];

  if (
    eligibilityAndSafety.isEligibleForRedistribution &&
    (eligibilityAndSafety.urgencyTier === "CRITICAL_IMMINENT" ||
      stockoutUrgency.effectiveBand === "ALREADY_STOCKED_OUT" ||
      eligibilityAndSafety.safetyOverride === "SAFETY_OVERRIDE_IMMEDIATE")
  ) {
    flags.push({
      code: "IMMEDIATE_STOCKOUT_EMERGENCY",
      severity: "CRITICAL",
      requiresImmediateAction: true,
      summary: `Immediate uncovered stockout emergency (tier: ${eligibilityAndSafety.urgencyTier}, effective stockout: ${stockoutUrgency.effectiveStockoutHours}h).`,
      recommendedOperationalAction:
        "Trigger immediate donor-recipient redistribution evaluation and alert regional supply coordinator.",
    });
  }

  const tightDeliveryWindow =
    stockoutUrgency.deliveryDeadlineMarginMinutes !== null &&
    stockoutUrgency.deliveryDeadlineMarginMinutes <=
      config.stockoutThresholds.tightDeadlineMarginMinutes;

  if (
    eligibilityAndSafety.isEligibleForRedistribution &&
    (stockoutUrgency.isDeliveryDeadlineBreached || tightDeliveryWindow)
  ) {
    flags.push({
      code: "DELIVERY_WINDOW_CRITICAL",
      severity: stockoutUrgency.isDeliveryDeadlineBreached
        ? "CRITICAL"
        : "HIGH",
      requiresImmediateAction: true,
      summary: stockoutUrgency.isDeliveryDeadlineBreached
        ? `Required delivery deadline (${stockoutUrgency.deliveryDeadlineHours}h) cannot be met before effective stockout (${stockoutUrgency.effectiveStockoutHours}h).`
        : `Delivery deadline margin (${stockoutUrgency.deliveryDeadlineMarginMinutes} min) is within the ${config.stockoutThresholds.tightDeadlineMarginMinutes} min tight-window threshold.`,
      recommendedOperationalAction:
        "Prioritize nearest feasible donor facility or expedited transport profile.",
    });
  }

  if (
    demandSurge.level === "EXTREME_SURGE" ||
    demandSurge.level === "HIGH_SURGE"
  ) {
    flags.push({
      code: "DEMAND_SURGE_ALERT",
      severity: demandSurge.level === "EXTREME_SURGE" ? "CRITICAL" : "HIGH",
      requiresImmediateAction: demandSurge.level === "EXTREME_SURGE",
      summary: `${demandSurge.level} detected (${demandSurge.surgeRatio}x baseline usage).`,
      recommendedOperationalAction:
        "Verify consumption ledger entries, review safety stock policy, and check neighboring facilities for regional demand spikes.",
    });
  }

  if (demandSurge.level === "INSUFFICIENT_BASELINE") {
    flags.push({
      code: "INSUFFICIENT_DEMAND_BASELINE",
      severity: "MEDIUM",
      requiresImmediateAction: false,
      summary:
        "Historical baseline daily usage is zero or missing; demand surge risk cannot be verified reliably.",
      recommendedOperationalAction:
        "Verify consumption ledger completeness before relying on demand surge indicators.",
    });
  }

  if (
    eligibilityAndSafety.isEligibleForRedistribution &&
    (serviceDisruptionRisk.level === "CRITICAL" ||
      (serviceDisruptionRisk.level === "HIGH" &&
        !serviceDisruptionRisk.hasTherapeuticSubstitute))
  ) {
    flags.push({
      code: "CRITICAL_SERVICE_CONTINUITY_RISK",
      severity:
        serviceDisruptionRisk.level === "CRITICAL" ? "CRITICAL" : "HIGH",
      requiresImmediateAction: serviceDisruptionRisk.level === "CRITICAL",
      summary: `Facility service continuity risk is ${serviceDisruptionRisk.level}${serviceDisruptionRisk.highestImpactUnit ? ` (highest impact unit: ${serviceDisruptionRisk.highestImpactUnit})` : ""}.`,
      recommendedOperationalAction:
        "Coordinate with facility pharmacy leadership on contingency redistribution or approved substitute protocols.",
    });
  }

  if (criticality.requiresManualConfiguration) {
    flags.push({
      code: "MISSING_CRITICALITY_CONFIGURATION",
      severity: "HIGH",
      requiresImmediateAction: false,
      summary:
        "Medicine criticality is unconfigured; conservative fallback score applied.",
      recommendedOperationalAction:
        "Have an authorized administrator configure Medicine.configuredCriticality or StockPolicy.criticalityOverride.",
    });
  }

  if (serviceDisruptionRisk.requiresManualConfiguration) {
    flags.push({
      code: "MISSING_SERVICE_DEPENDENCY_CONFIGURATION",
      severity: "MEDIUM",
      requiresImmediateAction: false,
      summary:
        "Facility service dependency is unconfigured; conservative fallback score applied instead of zero.",
      recommendedOperationalAction:
        "Configure StockPolicy.serviceDependencyScore or dependentUnits for this facility-medicine pair.",
    });
  }

  if (
    forecastDataQuality === "LIMITED" ||
    forecastDataQuality === "INSUFFICIENT"
  ) {
    flags.push({
      code: "FORECAST_DATA_QUALITY_LOW",
      severity: forecastDataQuality === "INSUFFICIENT" ? "HIGH" : "MEDIUM",
      requiresImmediateAction: false,
      summary: `Upstream demand forecast dataQuality is ${forecastDataQuality}; predicted stockout timing carries elevated uncertainty.`,
      recommendedOperationalAction:
        "Audit recent consumption records and verify physical batch counts before finalizing redistribution quantities.",
    });
  }

  if (stockoutUrgency.replenishmentCoverage.overdueUnreceivedQuantity > 0) {
    flags.push({
      code: "OVERDUE_REPLENISHMENT_UNRECEIVED",
      severity: "HIGH",
      requiresImmediateAction: eligibilityAndSafety.isEligibleForRedistribution,
      summary: `Confirmed inbound supply (${stockoutUrgency.replenishmentCoverage.overdueUnreceivedQuantity} units) is past its expected arrival timestamp and remains unreceived; excluded from timely coverage.`,
      recommendedOperationalAction:
        "Contact supplier or logistics carrier to verify shipment status and arrange bridge redistribution if needed.",
    });
  }

  if (
    stockoutUrgency.replenishmentCoverage.unconfirmedExcludedQuantity > 0 &&
    eligibilityAndSafety.isEligibleForRedistribution
  ) {
    flags.push({
      code: "UNCONFIRMED_REPLENISHMENT_EXCLUDED",
      severity: "MEDIUM",
      requiresImmediateAction: false,
      summary: `Unconfirmed inbound supply (${stockoutUrgency.replenishmentCoverage.unconfirmedExcludedQuantity} units from draft/submitted POs or proposed/pending transfers) was excluded from mitigation.`,
      recommendedOperationalAction:
        "Approve/confirm pending orders or transfers before deferring redistribution.",
    });
  }

  if (
    stockoutUrgency.replenishmentCoverage.confirmedLateQuantity > 0 &&
    eligibilityAndSafety.isEligibleForRedistribution
  ) {
    flags.push({
      code: "REPLENISHMENT_ARRIVES_TOO_LATE",
      severity: "HIGH",
      requiresImmediateAction: false,
      summary: `Confirmed inbound supply (${stockoutUrgency.replenishmentCoverage.confirmedLateQuantity} units) arrives after the safe stockout cutoff or lacks an ETA.`,
      recommendedOperationalAction:
        "Arrange bridge redistribution from a nearby surplus donor until confirmed replenishment arrives.",
    });
  }

  if (!provenanceSummary.allInputsVerified) {
    flags.push({
      code: "SIMULATED_OR_ESTIMATED_INPUTS",
      severity: "INFO",
      requiresImmediateAction: false,
      summary:
        "One or more inputs are simulated or estimated rather than verified live inventory records.",
      recommendedOperationalAction:
        "Verify physical batch counts and shipment ETAs prior to approving transfer execution.",
    });
  }

  return flags;
}
