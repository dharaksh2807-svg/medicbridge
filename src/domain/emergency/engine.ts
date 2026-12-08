/**
 * MediBridge — Phase 2H / 2K: Emergency Prioritisation Engine
 * Main orchestrator: evaluates individual facility-medicine needs and sorts
 * multi-facility emergency queues deterministically.
 */

import {
  createEmergencyPrioritisationConfig,
  type PartialEmergencyPrioritisationConfig,
} from "./config";
import { evaluateMedicineCriticality } from "./criticality";
import { evaluateDemandSurge } from "./demand-surge";
import { evaluateEligibilityAndSafety } from "./eligibility-constraints";
import { evaluateEscalationFlags } from "./escalation";
import {
  calculateWeightedPriorityScore,
  comparePrioritisationResults,
} from "./priority-scoring";
import { buildReasonCode, parseClockTimestamp } from "./reason-codes";
import { evaluateServiceDisruptionRisk } from "./service-disruption";
import { evaluateStockoutUrgency } from "./stockout-urgency";
import type {
  DataProvenance,
  DataProvenanceSummary,
  EmergencyPrioritisationConfig,
  EmergencyPrioritisationInput,
  EmergencyPrioritisationResult,
  ForecastDataQualityTag,
  StructuredReasonCode,
} from "./types";

function summarizeDataProvenance(
  input: EmergencyPrioritisationInput,
): DataProvenanceSummary {
  const inputProvenances: Record<string, DataProvenance> = {
    stockoutPrediction: input.stockoutPredictionProvenance,
    demandSurge: input.demandSurge.provenance,
    facilityServiceDependency: input.facilityServiceDependency.provenance,
    projectedAvailableStock: input.stockProvenance,
    requiredDeliveryDeadline: input.deadlineProvenance,
  };

  if (input.criticalityConfig) {
    inputProvenances.criticalityConfig = input.criticalityConfig.provenance;
  }

  for (const shipment of input.expectedReplenishment) {
    inputProvenances[`replenishment:${shipment.referenceId}`] =
      shipment.provenance;
  }

  const values = Object.values(inputProvenances);
  const hasSimulatedData = values.includes("SIMULATED");
  const hasEstimatedData = values.includes("ESTIMATED");
  const allInputsVerified = !hasSimulatedData && !hasEstimatedData;

  return {
    hasSimulatedData,
    hasEstimatedData,
    allInputsVerified,
    inputProvenances,
  };
}

function resolveConfig(
  configOrOverrides?:
    | EmergencyPrioritisationConfig
    | PartialEmergencyPrioritisationConfig,
): EmergencyPrioritisationConfig {
  if (!configOrOverrides) {
    return createEmergencyPrioritisationConfig();
  }
  return createEmergencyPrioritisationConfig(configOrOverrides);
}

/**
 * Evaluates a single facility-medicine need deterministically using an injected clock.
 */
export function evaluateEmergencyPriority(
  input: EmergencyPrioritisationInput,
  configOrOverrides?:
    | EmergencyPrioritisationConfig
    | PartialEmergencyPrioritisationConfig,
): EmergencyPrioritisationResult {
  const config = resolveConfig(configOrOverrides);
  const asOfIso = parseClockTimestamp(input.asOf, "asOf").toISOString();
  const forecastDataQuality: ForecastDataQualityTag =
    input.forecastDataQuality ?? "UNSPECIFIED";

  const stockoutUrgency = evaluateStockoutUrgency(input, config);
  const demandSurge = evaluateDemandSurge(input.demandSurge, config);
  const criticality = evaluateMedicineCriticality(
    input.criticalityConfig,
    config,
  );
  const serviceDisruptionRisk = evaluateServiceDisruptionRisk(
    input.facilityServiceDependency,
    stockoutUrgency,
    config,
  );

  const eligibilityAndSafety = evaluateEligibilityAndSafety(
    stockoutUrgency,
    criticality,
    demandSurge,
    config,
  );

  const priorityScore = calculateWeightedPriorityScore(
    stockoutUrgency,
    criticality,
    demandSurge,
    serviceDisruptionRisk,
    config,
  );

  const provenanceSummary = summarizeDataProvenance(input);

  const escalationFlags = evaluateEscalationFlags(
    eligibilityAndSafety,
    stockoutUrgency,
    demandSurge,
    criticality,
    serviceDisruptionRisk,
    provenanceSummary,
    config,
    forecastDataQuality,
  );

  const reasonCodes: StructuredReasonCode[] = [
    ...eligibilityAndSafety.reasons,
    ...stockoutUrgency.reasons,
    ...criticality.reasons,
    ...serviceDisruptionRisk.reasons,
    ...demandSurge.reasons,
  ];

  if (
    forecastDataQuality === "LIMITED" ||
    forecastDataQuality === "INSUFFICIENT"
  ) {
    reasonCodes.push(
      buildReasonCode(
        "FORECAST_DATA_QUALITY_DEGRADED",
        "DATA_PROVENANCE",
        forecastDataQuality === "INSUFFICIENT" ? "HIGH" : "MEDIUM",
        `Upstream forecast dataQuality is ${forecastDataQuality}; stockout predictions carry elevated uncertainty.`,
        { forecastDataQuality },
      ),
    );
  }

  if (!provenanceSummary.allInputsVerified) {
    reasonCodes.push(
      buildReasonCode(
        "PROVENANCE_CONTAINS_SIMULATED_OR_ESTIMATED_DATA",
        "DATA_PROVENANCE",
        "INFO",
        `Evaluation includes ${
          provenanceSummary.hasSimulatedData &&
          provenanceSummary.hasEstimatedData
            ? "simulated and estimated"
            : provenanceSummary.hasSimulatedData
              ? "simulated"
              : "estimated"
        } inputs.`,
        {
          hasSimulatedData: provenanceSummary.hasSimulatedData,
          hasEstimatedData: provenanceSummary.hasEstimatedData,
        },
      ),
    );
  }

  return {
    itemId: input.itemId,
    facilityId: input.facilityId,
    medicineId: input.medicineId,
    asOfIso,
    forecastDataQuality,
    eligibilityAndSafety,
    priorityScore,
    stockoutUrgency,
    demandSurge,
    criticality,
    serviceDisruptionRisk,
    escalationFlags,
    reasonCodes,
    provenanceSummary,
  };
}

export interface PrioritisedQueueResult {
  readonly rankedQueue: readonly EmergencyPrioritisationResult[];
  readonly safetyOverrides: readonly EmergencyPrioritisationResult[];
  readonly eligibleItems: readonly EmergencyPrioritisationResult[];
  readonly ineligibleItems: readonly EmergencyPrioritisationResult[];
}

/**
 * Evaluates and deterministically orders a batch of facility-medicine items
 * using canonical lexicographic UrgencyTier ordering and [0, 1] tie-break scores.
 */
export function prioritiseEmergencyQueue(
  inputs: readonly EmergencyPrioritisationInput[],
  configOrOverrides?:
    | EmergencyPrioritisationConfig
    | PartialEmergencyPrioritisationConfig,
): PrioritisedQueueResult {
  const config = resolveConfig(configOrOverrides);
  const evaluated = inputs.map((item) => evaluateEmergencyPriority(item, config));
  const rankedQueue = [...evaluated].sort(comparePrioritisationResults);

  const safetyOverrides = rankedQueue.filter(
    (r) => r.eligibilityAndSafety.safetyOverride === "SAFETY_OVERRIDE_IMMEDIATE",
  );
  const eligibleItems = rankedQueue.filter(
    (r) => r.eligibilityAndSafety.isEligibleForRedistribution,
  );
  const ineligibleItems = rankedQueue.filter(
    (r) => !r.eligibilityAndSafety.isEligibleForRedistribution,
  );

  return {
    rankedQueue,
    safetyOverrides,
    eligibleItems,
    ineligibleItems,
  };
}
