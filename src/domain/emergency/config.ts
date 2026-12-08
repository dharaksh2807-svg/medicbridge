/**
 * MediBridge — Phase 2H / 2K: Emergency Prioritisation Engine
 * Explicit synthetic configuration defaults and strict validation.
 *
 * Aligned with IMPLEMENTATION_CONTRACT.md (§5, §6), ALGORITHMS.md (§6, §12 #8),
 * and tests/fixtures/scenario-verifier.ts urgency thresholds.
 */

import type { EmergencyPrioritisationConfig, PriorityWeights } from "./types";

export const DEFAULT_EMERGENCY_PRIORITISATION_CONFIG: EmergencyPrioritisationConfig =
  {
    stockoutThresholds: {
      imminentDays: 2, // <= 48h -> CRITICAL_IMMINENT
      criticalOrSurgeImminentDays: 3, // <= 72h for CRITICAL or >=2.0x surge -> CRITICAL_IMMINENT
      highDays: 5, // <= 120h -> HIGH
      moderateDays: 10, // <= 240h -> MODERATE
      lowDays: 14, // <= 336h -> LOW (beyond -> STABLE)
      defaultDeliverySafetyBufferMinutes: 180, // 3h
      coverageHorizonDays: 7,
      tightDeadlineMarginMinutes: 360, // 6h
    },
    demandSurgeThresholds: {
      moderateRatio: 1.25,
      highRatio: 1.6,
      extremeRatio: 2.0, // aligned with scenario-verifier.ts demandSurgeRatio >= 2.0
      highZScore: 2.0,
      extremeZScore: 3.0,
    },
    criticalityScores: {
      CRITICAL: 1.0,
      HIGH: 0.75,
      NORMAL: 0.45,
      LOW: 0.2,
    },
    // Conservative mid-high fallback so missing criticality is never silently treated as 0.
    missingCriticalityFallbackScore: 0.6,
    // Conservative mid fallback so missing service dependency is never silently treated as 0 (Phase 2K H-07).
    missingServiceDependencyFallbackScore: 0.5,
    serviceUnitWeights: {
      EMERGENCY_DEPARTMENT: 1.0,
      INTENSIVE_CARE: 1.0,
      SURGICAL_THEATRE: 0.9,
      MATERNITY: 0.9,
      DIALYSIS: 0.85,
      COLD_CHAIN_IMMUNIZATION: 0.7,
      INPATIENT_WARD: 0.65,
      OUTPATIENT_CLINIC: 0.35,
    },
    substituteMitigationFactor: 0.7,
    singleSourceBonus: 0.1,
    weights: {
      stockoutUrgency: 0.35,
      medicineCriticality: 0.3,
      demandSurge: 0.15,
      serviceDependency: 0.2,
    },
    // Per IMPLEMENTATION_CONTRACT.md §5
    confirmedTransferStatuses: [
      "RESERVED",
      "DISPATCHED",
      "IN_TRANSIT",
      "PARTIALLY_RECEIVED",
    ],
    confirmedPurchaseOrderStatuses: ["APPROVED", "ORDERED"],
    safetyOverrideImmediateHours: 48,
  };

export class EmergencyConfigValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EmergencyConfigValidationError";
  }
}

export function validatePriorityWeights(weights: PriorityWeights): void {
  const entries = Object.entries(weights) as Array<
    [keyof PriorityWeights, number]
  >;
  let sum = 0;

  for (const [key, value] of entries) {
    if (!Number.isFinite(value) || value < 0 || value > 1) {
      throw new EmergencyConfigValidationError(
        `Invalid weight for "${key}": expected finite number in [0, 1], received ${value}.`,
      );
    }
    sum += value;
  }

  if (Math.abs(sum - 1.0) > 1e-6) {
    throw new EmergencyConfigValidationError(
      `Priority weights must sum to 1.0 (tolerance 1e-6), received ${sum.toFixed(6)}.`,
    );
  }
}

export function validateEmergencyPrioritisationConfig(
  config: EmergencyPrioritisationConfig,
): void {
  validatePriorityWeights(config.weights);

  const { stockoutThresholds: st, demandSurgeThresholds: dt } = config;

  if (
    !(
      st.imminentDays > 0 &&
      st.imminentDays <= st.criticalOrSurgeImminentDays &&
      st.criticalOrSurgeImminentDays < st.highDays &&
      st.highDays < st.moderateDays &&
      st.moderateDays < st.lowDays
    )
  ) {
    throw new EmergencyConfigValidationError(
      "Stockout day thresholds must be positive and increasing (imminent <= criticalOrSurgeImminent < high < moderate < low).",
    );
  }

  if (
    !Number.isFinite(st.defaultDeliverySafetyBufferMinutes) ||
    !Number.isFinite(st.tightDeadlineMarginMinutes) ||
    !Number.isFinite(st.coverageHorizonDays) ||
    st.defaultDeliverySafetyBufferMinutes < 0 ||
    st.tightDeadlineMarginMinutes < 0 ||
    st.coverageHorizonDays <= 0
  ) {
    throw new EmergencyConfigValidationError(
      "Safety buffer and deadline margins must be non-negative and coverageHorizonDays must be positive.",
    );
  }

  if (
    !(
      Number.isFinite(dt.moderateRatio) &&
      Number.isFinite(dt.highRatio) &&
      Number.isFinite(dt.extremeRatio) &&
      dt.moderateRatio > 1 &&
      dt.moderateRatio < dt.highRatio &&
      dt.highRatio < dt.extremeRatio
    )
  ) {
    throw new EmergencyConfigValidationError(
      "Demand surge ratios must be strictly increasing values > 1 (moderate < high < extreme).",
    );
  }

  if (
    !(
      Number.isFinite(dt.highZScore) &&
      Number.isFinite(dt.extremeZScore) &&
      dt.highZScore > 0 &&
      dt.extremeZScore > dt.highZScore
    )
  ) {
    throw new EmergencyConfigValidationError(
      "Demand surge z-score thresholds must be positive and strictly increasing (0 < highZScore < extremeZScore).",
    );
  }

  // Phase 2K M-03: safetyOverrideImmediateHours must be bounded within CRITICAL_IMMINENT
  // so a safety override can never invert canonical UrgencyTier ordering.
  const maxSafetyOverrideHours = st.criticalOrSurgeImminentDays * 24;
  if (
    !Number.isFinite(config.safetyOverrideImmediateHours) ||
    config.safetyOverrideImmediateHours <= 0 ||
    config.safetyOverrideImmediateHours > maxSafetyOverrideHours
  ) {
    throw new EmergencyConfigValidationError(
      `safetyOverrideImmediateHours must be in (0, ${maxSafetyOverrideHours}] (criticalOrSurgeImminentDays * 24), received ${config.safetyOverrideImmediateHours}.`,
    );
  }

  for (const [tier, score] of Object.entries(config.criticalityScores)) {
    if (!Number.isFinite(score) || score < 0 || score > 1) {
      throw new EmergencyConfigValidationError(
        `criticalityScores.${tier} must be in [0, 1], received ${score}.`,
      );
    }
  }

  for (const [unit, weight] of Object.entries(config.serviceUnitWeights)) {
    if (!Number.isFinite(weight) || weight < 0 || weight > 1) {
      throw new EmergencyConfigValidationError(
        `serviceUnitWeights.${unit} must be in [0, 1], received ${weight}.`,
      );
    }
  }

  if (
    !Number.isFinite(config.missingCriticalityFallbackScore) ||
    config.missingCriticalityFallbackScore < 0 ||
    config.missingCriticalityFallbackScore > 1
  ) {
    throw new EmergencyConfigValidationError(
      "missingCriticalityFallbackScore must be in [0, 1].",
    );
  }

  if (
    !Number.isFinite(config.missingServiceDependencyFallbackScore) ||
    config.missingServiceDependencyFallbackScore < 0 ||
    config.missingServiceDependencyFallbackScore > 1
  ) {
    throw new EmergencyConfigValidationError(
      "missingServiceDependencyFallbackScore must be in [0, 1].",
    );
  }

  if (
    !Number.isFinite(config.singleSourceBonus) ||
    config.singleSourceBonus < 0 ||
    config.singleSourceBonus > 1
  ) {
    throw new EmergencyConfigValidationError(
      "singleSourceBonus must be in [0, 1].",
    );
  }

  if (
    !Number.isFinite(config.substituteMitigationFactor) ||
    config.substituteMitigationFactor <= 0 ||
    config.substituteMitigationFactor > 1
  ) {
    throw new EmergencyConfigValidationError(
      "substituteMitigationFactor must be in (0, 1].",
    );
  }
}

export interface PartialEmergencyPrioritisationConfig {
  readonly stockoutThresholds?: Partial<
    EmergencyPrioritisationConfig["stockoutThresholds"]
  >;
  readonly demandSurgeThresholds?: Partial<
    EmergencyPrioritisationConfig["demandSurgeThresholds"]
  >;
  readonly criticalityScores?: Partial<
    EmergencyPrioritisationConfig["criticalityScores"]
  >;
  readonly missingCriticalityFallbackScore?: number;
  readonly missingServiceDependencyFallbackScore?: number;
  readonly serviceUnitWeights?: Partial<
    EmergencyPrioritisationConfig["serviceUnitWeights"]
  >;
  readonly substituteMitigationFactor?: number;
  readonly singleSourceBonus?: number;
  readonly weights?: Partial<PriorityWeights>;
  readonly confirmedTransferStatuses?: EmergencyPrioritisationConfig["confirmedTransferStatuses"];
  readonly confirmedPurchaseOrderStatuses?: EmergencyPrioritisationConfig["confirmedPurchaseOrderStatuses"];
  readonly safetyOverrideImmediateHours?: number;
}

export function createEmergencyPrioritisationConfig(
  overrides?: PartialEmergencyPrioritisationConfig,
): EmergencyPrioritisationConfig {
  if (!overrides) {
    return DEFAULT_EMERGENCY_PRIORITISATION_CONFIG;
  }

  const merged: EmergencyPrioritisationConfig = {
    stockoutThresholds: {
      ...DEFAULT_EMERGENCY_PRIORITISATION_CONFIG.stockoutThresholds,
      ...overrides.stockoutThresholds,
    },
    demandSurgeThresholds: {
      ...DEFAULT_EMERGENCY_PRIORITISATION_CONFIG.demandSurgeThresholds,
      ...overrides.demandSurgeThresholds,
    },
    criticalityScores: {
      ...DEFAULT_EMERGENCY_PRIORITISATION_CONFIG.criticalityScores,
      ...overrides.criticalityScores,
    },
    missingCriticalityFallbackScore:
      overrides.missingCriticalityFallbackScore ??
      DEFAULT_EMERGENCY_PRIORITISATION_CONFIG.missingCriticalityFallbackScore,
    missingServiceDependencyFallbackScore:
      overrides.missingServiceDependencyFallbackScore ??
      DEFAULT_EMERGENCY_PRIORITISATION_CONFIG.missingServiceDependencyFallbackScore,
    serviceUnitWeights: {
      ...DEFAULT_EMERGENCY_PRIORITISATION_CONFIG.serviceUnitWeights,
      ...overrides.serviceUnitWeights,
    },
    substituteMitigationFactor:
      overrides.substituteMitigationFactor ??
      DEFAULT_EMERGENCY_PRIORITISATION_CONFIG.substituteMitigationFactor,
    singleSourceBonus:
      overrides.singleSourceBonus ??
      DEFAULT_EMERGENCY_PRIORITISATION_CONFIG.singleSourceBonus,
    weights: {
      ...DEFAULT_EMERGENCY_PRIORITISATION_CONFIG.weights,
      ...overrides.weights,
    },
    confirmedTransferStatuses:
      overrides.confirmedTransferStatuses ??
      DEFAULT_EMERGENCY_PRIORITISATION_CONFIG.confirmedTransferStatuses,
    confirmedPurchaseOrderStatuses:
      overrides.confirmedPurchaseOrderStatuses ??
      DEFAULT_EMERGENCY_PRIORITISATION_CONFIG.confirmedPurchaseOrderStatuses,
    safetyOverrideImmediateHours:
      overrides.safetyOverrideImmediateHours ??
      DEFAULT_EMERGENCY_PRIORITISATION_CONFIG.safetyOverrideImmediateHours,
  };

  validateEmergencyPrioritisationConfig(merged);
  return merged;
}
