/**
 * MediBridge — Phase 4D: Procurement Recommendation Engine Configuration.
 *
 * Centralizes deterministic defaults and strict input validation so all
 * procurement calculations are reproducible and auditable.
 */

import {
  assertPositiveInteger,
  DEFAULT_EXPECTED_HISTORY_DAYS,
  DEFAULT_FORECAST_METHOD,
  DEFAULT_LEAD_TIME_DAYS,
  DEFAULT_LIMITED_HISTORY_DAYS,
  DEFAULT_ROLLING_WINDOW_DAYS,
  DEFAULT_SAFETY_STOCK_DAYS,
  DEFAULT_SMOOTHING_ALPHA,
  DEFAULT_SMOOTHING_INIT_WINDOW,
  DEFAULT_SUFFICIENT_HISTORY_DAYS,
} from "@/domain/forecasting";
import type { ProcurementConfig, ResolvedProcurementConfig } from "./types";

export const DEFAULT_REVIEW_PERIOD_DAYS = 7;

export const DEFAULT_PROCUREMENT_CONFIG: ResolvedProcurementConfig = {
  forecastMethod: DEFAULT_FORECAST_METHOD,
  rollingWindowDays: DEFAULT_ROLLING_WINDOW_DAYS,
  smoothingAlpha: DEFAULT_SMOOTHING_ALPHA,
  smoothingInitWindow: DEFAULT_SMOOTHING_INIT_WINDOW,
  expectedHistoryDays: DEFAULT_EXPECTED_HISTORY_DAYS,
  sufficientHistoryDays: DEFAULT_SUFFICIENT_HISTORY_DAYS,
  limitedHistoryDays: DEFAULT_LIMITED_HISTORY_DAYS,
  fallbackLeadTimeDays: DEFAULT_LEAD_TIME_DAYS,
  defaultReviewPeriodDays: DEFAULT_REVIEW_PERIOD_DAYS,
  defaultSafetyStockDays: DEFAULT_SAFETY_STOCK_DAYS,
  supplierSelectionStrategy: "LOWEST_COST",
  preferredSupplierId: null,
  allowOrderOnZeroDemand: false,
};

function assertNonNegativeInteger(value: number, fieldName: string): void {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(
      `${fieldName} must be a non-negative integer, received ${value}.`,
    );
  }
}

export function resolveProcurementConfig(
  overrides?: ProcurementConfig,
): ResolvedProcurementConfig {
  const merged: ResolvedProcurementConfig = {
    forecastMethod:
      overrides?.forecastMethod ?? DEFAULT_PROCUREMENT_CONFIG.forecastMethod,
    rollingWindowDays:
      overrides?.rollingWindowDays ??
      DEFAULT_PROCUREMENT_CONFIG.rollingWindowDays,
    smoothingAlpha:
      overrides?.smoothingAlpha ?? DEFAULT_PROCUREMENT_CONFIG.smoothingAlpha,
    smoothingInitWindow:
      overrides?.smoothingInitWindow ??
      DEFAULT_PROCUREMENT_CONFIG.smoothingInitWindow,
    expectedHistoryDays:
      overrides?.expectedHistoryDays ??
      DEFAULT_PROCUREMENT_CONFIG.expectedHistoryDays,
    sufficientHistoryDays:
      overrides?.sufficientHistoryDays ??
      DEFAULT_PROCUREMENT_CONFIG.sufficientHistoryDays,
    limitedHistoryDays:
      overrides?.limitedHistoryDays ??
      DEFAULT_PROCUREMENT_CONFIG.limitedHistoryDays,
    fallbackLeadTimeDays:
      overrides?.fallbackLeadTimeDays ??
      DEFAULT_PROCUREMENT_CONFIG.fallbackLeadTimeDays,
    defaultReviewPeriodDays:
      overrides?.defaultReviewPeriodDays ??
      DEFAULT_PROCUREMENT_CONFIG.defaultReviewPeriodDays,
    defaultSafetyStockDays:
      overrides?.defaultSafetyStockDays ??
      DEFAULT_PROCUREMENT_CONFIG.defaultSafetyStockDays,
    supplierSelectionStrategy:
      overrides?.supplierSelectionStrategy ??
      DEFAULT_PROCUREMENT_CONFIG.supplierSelectionStrategy,
    preferredSupplierId:
      overrides?.preferredSupplierId !== undefined
        ? overrides.preferredSupplierId
        : DEFAULT_PROCUREMENT_CONFIG.preferredSupplierId,
    allowOrderOnZeroDemand:
      overrides?.allowOrderOnZeroDemand ??
      DEFAULT_PROCUREMENT_CONFIG.allowOrderOnZeroDemand,
  };

  assertPositiveInteger(merged.rollingWindowDays, "config.rollingWindowDays");
  if (
    typeof merged.smoothingAlpha !== "number" ||
    !Number.isFinite(merged.smoothingAlpha) ||
    merged.smoothingAlpha < 0 ||
    merged.smoothingAlpha > 1
  ) {
    throw new Error(
      `config.smoothingAlpha must be in [0, 1], received ${merged.smoothingAlpha}.`,
    );
  }
  assertPositiveInteger(
    merged.smoothingInitWindow,
    "config.smoothingInitWindow",
  );
  assertPositiveInteger(
    merged.expectedHistoryDays,
    "config.expectedHistoryDays",
  );
  assertPositiveInteger(
    merged.sufficientHistoryDays,
    "config.sufficientHistoryDays",
  );
  assertPositiveInteger(
    merged.limitedHistoryDays,
    "config.limitedHistoryDays",
  );
  if (merged.limitedHistoryDays > merged.sufficientHistoryDays) {
    throw new Error(
      `config.limitedHistoryDays (${merged.limitedHistoryDays}) cannot exceed config.sufficientHistoryDays (${merged.sufficientHistoryDays}).`,
    );
  }
  assertPositiveInteger(
    merged.fallbackLeadTimeDays,
    "config.fallbackLeadTimeDays",
  );
  assertNonNegativeInteger(
    merged.defaultReviewPeriodDays,
    "config.defaultReviewPeriodDays",
  );
  assertNonNegativeInteger(
    merged.defaultSafetyStockDays,
    "config.defaultSafetyStockDays",
  );

  return merged;
}
