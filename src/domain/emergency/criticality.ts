/**
 * MediBridge — Phase 2H: Emergency Prioritisation Engine
 * Module 3: Configurable medicine criticality classification.
 *
 * Maps canonical Prisma `Criticality` values (`CRITICAL`, `HIGH`, `NORMAL`, `LOW`)
 * to normalized [0, 1] scores. NEVER infers clinical criticality using an LLM.
 * When criticality is missing, applies a deterministic conservative fallback
 * (never silently 0) and flags mandatory manual configuration.
 */

import { buildReasonCode, clampUnitScore } from "./reason-codes";
import type {
  CriticalityClassificationResult,
  EmergencyPrioritisationConfig,
  MedicineCriticalityConfig,
} from "./types";

export function evaluateMedicineCriticality(
  criticalityConfig: MedicineCriticalityConfig | null | undefined,
  config: EmergencyPrioritisationConfig,
): CriticalityClassificationResult {
  if (!criticalityConfig) {
    const fallbackScore = clampUnitScore(
      config.missingCriticalityFallbackScore,
    );
    return {
      criticality: "UNCONFIGURED",
      isConfigured: false,
      score: fallbackScore,
      requiresManualConfiguration: true,
      reasons: [
        buildReasonCode(
          "CRITICALITY_MISSING_CONSERVATIVE_FALLBACK",
          "CRITICALITY",
          "HIGH",
          `Medicine criticality is not configured. Applied deterministic conservative fallback score (${fallbackScore}) rather than zero; manual formulary configuration is required.`,
          {
            criticality: "UNCONFIGURED",
            fallbackScore,
            requiresManualConfiguration: true,
          },
        ),
      ],
    };
  }

  const configuredScore = clampUnitScore(
    config.criticalityScores[criticalityConfig.criticality],
  );

  return {
    criticality: criticalityConfig.criticality,
    isConfigured: true,
    score: configuredScore,
    requiresManualConfiguration: false,
    reasons: [
      buildReasonCode(
        "CRITICALITY_EXPLICITLY_CONFIGURED",
        "CRITICALITY",
        criticalityConfig.criticality === "CRITICAL"
          ? "CRITICAL"
          : criticalityConfig.criticality === "HIGH"
            ? "HIGH"
            : criticalityConfig.criticality === "NORMAL"
              ? "MEDIUM"
              : "LOW",
        `Medicine criticality is explicitly configured as ${criticalityConfig.criticality} (score ${configuredScore}, provenance: ${criticalityConfig.provenance}).`,
        {
          criticality: criticalityConfig.criticality,
          score: configuredScore,
          isFacilityOverride: Boolean(criticalityConfig.isFacilityOverride),
          provenance: criticalityConfig.provenance,
          configuredBy: criticalityConfig.configuredBy ?? null,
        },
      ),
    ],
  };
}
