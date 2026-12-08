/**
 * MediBridge — Phase 2H: Emergency Prioritisation Engine
 * Public barrel exports.
 */

export * from "./types";
export {
  DEFAULT_EMERGENCY_PRIORITISATION_CONFIG,
  EmergencyConfigValidationError,
  createEmergencyPrioritisationConfig,
  validateEmergencyPrioritisationConfig,
  validatePriorityWeights,
  type PartialEmergencyPrioritisationConfig,
} from "./config";
export { evaluateStockoutUrgency } from "./stockout-urgency";
export { evaluateDemandSurge } from "./demand-surge";
export { evaluateMedicineCriticality } from "./criticality";
export { evaluateServiceDisruptionRisk } from "./service-disruption";
export {
  classifyCanonicalUrgencyTier,
  evaluateEligibilityAndSafety,
} from "./eligibility-constraints";
export {
  calculateWeightedPriorityScore,
  comparePrioritisationResults,
} from "./priority-scoring";
export { evaluateEscalationFlags } from "./escalation";
export {
  buildReasonCode,
  clampUnitScore,
  diffHours,
  parseClockTimestamp,
  roundMetric,
} from "./reason-codes";
export {
  evaluateEmergencyPriority,
  prioritiseEmergencyQueue,
  type PrioritisedQueueResult,
} from "./engine";
