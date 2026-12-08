/**
 * MediBridge — Phase 2H / 2K: Emergency Prioritisation Engine
 * Module 2: Deterministic demand surge detection.
 *
 * Uses configurable ratio thresholds (recent / baseline) and optional
 * deterministic z-score elevation. Returns normalized [0, 1] score.
 */

import { buildReasonCode, clampUnitScore, roundMetric } from "./reason-codes";
import type {
  DemandSurgeInput,
  DemandSurgeLevel,
  DemandSurgeResult,
  EmergencyPrioritisationConfig,
  StructuredReasonCode,
} from "./types";

export function evaluateDemandSurge(
  input: DemandSurgeInput,
  config: EmergencyPrioritisationConfig,
): DemandSurgeResult {
  const {
    baselineDailyUsage,
    recentDailyUsage,
    baselineStdDev,
    consecutiveElevatedDays,
  } = input;

  const { moderateRatio, highRatio, extremeRatio, highZScore, extremeZScore } =
    config.demandSurgeThresholds;

  const dailyDelta = roundMetric(recentDailyUsage - baselineDailyUsage, 3);

  if (baselineDailyUsage <= 0) {
    // Phase 2K H-07: Emit a MEDIUM uncertainty reason code even when both baseline and recent are 0
    // so missing/zero historical demand is never silently treated as verified zero surge.
    const score = recentDailyUsage > 0 ? 0.5 : 0;
    const reason = buildReasonCode(
      "SURGE_INSUFFICIENT_BASELINE",
      "DEMAND_SURGE",
      "MEDIUM",
      recentDailyUsage > 0
        ? `Recent consumption is ${recentDailyUsage}/day with no positive historical baseline; flagged as emerging demand with uncertain surge ratio.`
        : "No positive historical baseline or recent consumption recorded; demand surge ratio is uncertain.",
      {
        baselineDailyUsage,
        recentDailyUsage,
        dailyDelta,
      },
    );

    return {
      level: "INSUFFICIENT_BASELINE",
      surgeRatio: null,
      dailyDelta,
      zScore: null,
      score,
      reasons: [reason],
    };
  }

  const surgeRatio = roundMetric(recentDailyUsage / baselineDailyUsage, 3);
  const zScore =
    baselineStdDev !== undefined && baselineStdDev > 0
      ? roundMetric((recentDailyUsage - baselineDailyUsage) / baselineStdDev, 2)
      : null;

  let level: DemandSurgeLevel = "NONE";
  if (
    surgeRatio >= extremeRatio ||
    (zScore !== null && zScore >= extremeZScore && surgeRatio >= highRatio)
  ) {
    level = "EXTREME_SURGE";
  } else if (
    surgeRatio >= highRatio ||
    (zScore !== null && zScore >= highZScore && surgeRatio >= moderateRatio)
  ) {
    level = "HIGH_SURGE";
  } else if (surgeRatio >= moderateRatio) {
    level = "MODERATE_SURGE";
  }

  let score = 0;
  if (level === "EXTREME_SURGE") {
    // Phase 2K H-04: Clamp excess >= 0 so z-score-promoted EXTREME_SURGE stays in [0.85, 1.00].
    const excess = Math.max(
      0,
      Math.min(1, (surgeRatio - extremeRatio) / extremeRatio),
    );
    score = clampUnitScore(0.85 + excess * 0.15);
  } else if (level === "HIGH_SURGE") {
    const span = extremeRatio - highRatio;
    const progress = Math.max(0, Math.min(1, (surgeRatio - highRatio) / span));
    score = clampUnitScore(0.6 + progress * 0.24);
  } else if (level === "MODERATE_SURGE") {
    const span = highRatio - moderateRatio;
    const progress = Math.max(
      0,
      Math.min(1, (surgeRatio - moderateRatio) / span),
    );
    score = clampUnitScore(0.3 + progress * 0.29);
  } else if (surgeRatio > 1.0) {
    const span = moderateRatio - 1.0;
    const progress = Math.max(0, Math.min(1, (surgeRatio - 1.0) / span));
    score = clampUnitScore(progress * 0.2);
  }

  if (
    level !== "NONE" &&
    consecutiveElevatedDays !== undefined &&
    consecutiveElevatedDays >= 3
  ) {
    score = clampUnitScore(score + 0.05);
  }

  const reasons: StructuredReasonCode[] = [];
  if (level === "EXTREME_SURGE") {
    reasons.push(
      buildReasonCode(
        "SURGE_EXTREME",
        "DEMAND_SURGE",
        "CRITICAL",
        `Extreme demand surge detected: recent usage (${recentDailyUsage}/day) is ${surgeRatio}x baseline (${baselineDailyUsage}/day).`,
        {
          baselineDailyUsage,
          recentDailyUsage,
          surgeRatio,
          zScore,
          consecutiveElevatedDays: consecutiveElevatedDays ?? null,
        },
      ),
    );
  } else if (level === "HIGH_SURGE") {
    reasons.push(
      buildReasonCode(
        "SURGE_HIGH",
        "DEMAND_SURGE",
        "HIGH",
        `High demand surge detected: recent usage (${recentDailyUsage}/day) is ${surgeRatio}x baseline (${baselineDailyUsage}/day).`,
        {
          baselineDailyUsage,
          recentDailyUsage,
          surgeRatio,
          zScore,
          consecutiveElevatedDays: consecutiveElevatedDays ?? null,
        },
      ),
    );
  } else if (level === "MODERATE_SURGE") {
    reasons.push(
      buildReasonCode(
        "SURGE_MODERATE",
        "DEMAND_SURGE",
        "MEDIUM",
        `Moderate demand increase detected: recent usage (${recentDailyUsage}/day) is ${surgeRatio}x baseline (${baselineDailyUsage}/day).`,
        {
          baselineDailyUsage,
          recentDailyUsage,
          surgeRatio,
          zScore,
          consecutiveElevatedDays: consecutiveElevatedDays ?? null,
        },
      ),
    );
  } else {
    reasons.push(
      buildReasonCode(
        "SURGE_NONE",
        "DEMAND_SURGE",
        "INFO",
        `Demand is within normal range (${surgeRatio}x baseline; ${recentDailyUsage}/day vs ${baselineDailyUsage}/day).`,
        {
          baselineDailyUsage,
          recentDailyUsage,
          surgeRatio,
          zScore,
        },
      ),
    );
  }

  return {
    level,
    surgeRatio,
    dailyDelta,
    zScore,
    score,
    reasons,
  };
}
