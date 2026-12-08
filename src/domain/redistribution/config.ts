/**
 * MediBridge — Phase 3D: Redistribution Engine Configuration
 * Transparent, validated defaults and weight configuration.
 */

import type {
  RankingFactorKey,
  RankingWeights,
  RedistributionConfig,
} from "./types";

const WEIGHT_SUM_TOLERANCE = 1e-6;

export const RANKING_FACTOR_KEYS: readonly RankingFactorKey[] = [
  "deadlineMargin",
  "eta",
  "costPerUnit",
  "roadDistance",
  "donorResidualStockSafety",
  "expirySuitability",
] as const;

/**
 * Default transparent weights summing to 1.00.
 * Hard constraints (eligibility, safety stock, cold-chain, deadline) are ALWAYS
 * enforced before these weights are evaluated.
 */
export const DEFAULT_RANKING_WEIGHTS: RankingWeights = {
  deadlineMargin: 0.25,
  eta: 0.25,
  costPerUnit: 0.15,
  roadDistance: 0.1,
  donorResidualStockSafety: 0.15,
  expirySuitability: 0.1,
};

export const DEFAULT_REDISTRIBUTION_CONFIG: RedistributionConfig = {
  weights: DEFAULT_RANKING_WEIGHTS,
  defaultDonorReviewPeriodDays: 7,
  defaultDispatchPreparationMinutes: 30,
  defaultLoadingHandlingMinutes: 20,
  defaultReceivingHandlingMinutes: 20,
  minTransferQuantity: 1,
  deductPendingApprovalReservations: false,
};

export class RedistributionConfigValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RedistributionConfigValidationError";
  }
}

export type PartialRedistributionConfig = {
  readonly weights?: Partial<RankingWeights>;
  readonly defaultDonorReviewPeriodDays?: number;
  readonly defaultDispatchPreparationMinutes?: number;
  readonly defaultLoadingHandlingMinutes?: number;
  readonly defaultReceivingHandlingMinutes?: number;
  readonly minTransferQuantity?: number;
  readonly deductPendingApprovalReservations?: boolean;
};

export function createRedistributionConfig(
  overrides?: PartialRedistributionConfig,
): RedistributionConfig {
  const weights: RankingWeights = {
    ...DEFAULT_RANKING_WEIGHTS,
    ...(overrides?.weights ?? {}),
  };

  let weightSum = 0;
  for (const key of RANKING_FACTOR_KEYS) {
    const value = weights[key];
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
      throw new RedistributionConfigValidationError(
        `Ranking weight "${key}" must be a finite non-negative number (received ${String(value)}).`,
      );
    }
    weightSum += value;
  }

  if (Math.abs(weightSum - 1) > WEIGHT_SUM_TOLERANCE) {
    throw new RedistributionConfigValidationError(
      `Ranking weights must sum to 1.0 (received ${weightSum.toFixed(6)}).`,
    );
  }

  const defaultDonorReviewPeriodDays =
    overrides?.defaultDonorReviewPeriodDays ??
    DEFAULT_REDISTRIBUTION_CONFIG.defaultDonorReviewPeriodDays;
  if (
    !Number.isInteger(defaultDonorReviewPeriodDays) ||
    defaultDonorReviewPeriodDays < 0
  ) {
    throw new RedistributionConfigValidationError(
      `defaultDonorReviewPeriodDays must be a non-negative integer.`,
    );
  }

  const defaultDispatchPreparationMinutes =
    overrides?.defaultDispatchPreparationMinutes ??
    DEFAULT_REDISTRIBUTION_CONFIG.defaultDispatchPreparationMinutes;
  const defaultLoadingHandlingMinutes =
    overrides?.defaultLoadingHandlingMinutes ??
    DEFAULT_REDISTRIBUTION_CONFIG.defaultLoadingHandlingMinutes;
  const defaultReceivingHandlingMinutes =
    overrides?.defaultReceivingHandlingMinutes ??
    DEFAULT_REDISTRIBUTION_CONFIG.defaultReceivingHandlingMinutes;

  for (const [label, val] of [
    ["defaultDispatchPreparationMinutes", defaultDispatchPreparationMinutes],
    ["defaultLoadingHandlingMinutes", defaultLoadingHandlingMinutes],
    ["defaultReceivingHandlingMinutes", defaultReceivingHandlingMinutes],
  ] as const) {
    if (typeof val !== "number" || !Number.isFinite(val) || val < 0) {
      throw new RedistributionConfigValidationError(
        `${label} must be a finite non-negative number.`,
      );
    }
  }

  const minTransferQuantity =
    overrides?.minTransferQuantity ??
    DEFAULT_REDISTRIBUTION_CONFIG.minTransferQuantity;
  if (!Number.isInteger(minTransferQuantity) || minTransferQuantity < 1) {
    throw new RedistributionConfigValidationError(
      `minTransferQuantity must be a positive integer.`,
    );
  }

  return {
    weights,
    defaultDonorReviewPeriodDays,
    defaultDispatchPreparationMinutes,
    defaultLoadingHandlingMinutes,
    defaultReceivingHandlingMinutes,
    minTransferQuantity,
    deductPendingApprovalReservations:
      overrides?.deductPendingApprovalReservations ??
      DEFAULT_REDISTRIBUTION_CONFIG.deductPendingApprovalReservations,
  };
}
