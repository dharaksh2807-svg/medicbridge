/**
 * MediBridge — Phase 3C: Transportation Cost Intelligence
 * Estimated versus actual transportation cost comparison and variance analysis.
 */

import {
  isFiniteNumber,
  isSafeIntegerMinorUnit,
  isValidCurrencyCode,
  roundDecimal,
  roundToMinorUnit,
} from "./money";
import type {
  ActualTransportCostInput,
  ComponentVarianceItem,
  CostBreakdown,
  CostComponentKey,
  CostVarianceDirection,
  CurrencyCode,
  EstimatedVsActualComparison,
  TransportCostConfig,
  TransportCostReasonCode,
} from "./types";

const COMPONENT_KEYS: readonly CostComponentKey[] = [
  "FIXED_VEHICLE",
  "DISTANCE",
  "HANDLING",
  "SPECIAL_HANDLING",
  "COLD_CHAIN",
  "ADDITIONAL",
];

/**
 * 7. Estimated versus actual cost comparison.
 * Validates actual cost currency consistency and non-negativity, computes
 * absolute and percentage variance, tolerance status, unit-cost variance,
 * and optional component-level variances.
 */
export function compareEstimatedVsActualCost(params: {
  estimatedCurrency: CurrencyCode | null;
  estimatedTotalMinor: number | null;
  estimatedUnitCostMinor: number | null;
  estimatedBreakdown: CostBreakdown;
  deliveredQuantity: number | null | undefined;
  actualCost: ActualTransportCostInput;
  config: TransportCostConfig;
}): EstimatedVsActualComparison {
  const {
    estimatedCurrency,
    estimatedTotalMinor,
    estimatedUnitCostMinor,
    estimatedBreakdown,
    deliveredQuantity,
    actualCost,
    config,
  } = params;

  const reasonCodes: TransportCostReasonCode[] = [];

  // Validate actual currency
  if (!isValidCurrencyCode(actualCost.currency)) {
    reasonCodes.push("INVALID_CURRENCY_FORMAT");
  } else if (estimatedCurrency && actualCost.currency !== estimatedCurrency) {
    reasonCodes.push("ACTUAL_COST_CURRENCY_MISMATCH");
  }

  // Validate actual total
  let validActualTotal: number | null = null;
  if (!isFiniteNumber(actualCost.totalCostMinor)) {
    reasonCodes.push("INVALID_NUMERIC_VALUE");
  } else if (actualCost.totalCostMinor < 0) {
    reasonCodes.push("ACTUAL_COST_NEGATIVE_VALUE");
  } else if (!isSafeIntegerMinorUnit(actualCost.totalCostMinor)) {
    reasonCodes.push("NON_INTEGER_MINOR_UNIT");
  } else {
    validActualTotal = actualCost.totalCostMinor;
  }

  if (estimatedTotalMinor === null) {
    reasonCodes.push("ACTUAL_COST_UNAVAILABLE");
  }

  // Validate optional itemized actuals
  const componentVariances: ComponentVarianceItem[] = [];
  if (actualCost.components) {
    const estimatedByKey = new Map<CostComponentKey, number | null>(
      estimatedBreakdown.items.map((item) => [item.key, item.amountMinor]),
    );

    for (const key of COMPONENT_KEYS) {
      const actualValue = actualCost.components[key];
      if (actualValue === undefined) {
        continue;
      }

      if (!isFiniteNumber(actualValue)) {
        reasonCodes.push("INVALID_NUMERIC_VALUE");
        continue;
      }
      if (actualValue < 0) {
        reasonCodes.push("ACTUAL_COST_NEGATIVE_VALUE");
        continue;
      }
      if (!isSafeIntegerMinorUnit(actualValue)) {
        reasonCodes.push("NON_INTEGER_MINOR_UNIT");
        continue;
      }

      const estimatedValue = estimatedByKey.get(key) ?? null;
      const varianceMinor =
        estimatedValue !== null ? actualValue - estimatedValue : null;
      const variancePercent =
        estimatedValue !== null && estimatedValue > 0 && varianceMinor !== null
          ? roundDecimal((varianceMinor / estimatedValue) * 100, 2)
          : null;

      componentVariances.push({
        key,
        estimatedMinor: estimatedValue,
        actualMinor: actualValue,
        varianceMinor,
        variancePercent,
      });
    }
  }

  const hasBlockingError = reasonCodes.length > 0;
  if (
    hasBlockingError ||
    estimatedTotalMinor === null ||
    validActualTotal === null ||
    !estimatedCurrency
  ) {
    return {
      comparable: false,
      currency: estimatedCurrency,
      estimatedTotalMinor,
      actualTotalMinor: validActualTotal,
      varianceMinor: null,
      variancePercent: null,
      direction: "UNCOMPARABLE",
      withinTolerance: null,
      tolerancePercent: config.varianceTolerancePercent,
      toleranceMinor: config.varianceToleranceMinor,
      actualCostPerUnitMinor: null,
      unitCostVarianceMinor: null,
      componentVariances,
      reasonCodes: Array.from(new Set(reasonCodes)),
    };
  }

  const varianceMinor = validActualTotal - estimatedTotalMinor;
  const variancePercent =
    estimatedTotalMinor > 0
      ? roundDecimal((varianceMinor / estimatedTotalMinor) * 100, 2)
      : varianceMinor === 0
        ? 0
        : null;

  let direction: CostVarianceDirection = "ON_BUDGET";
  if (varianceMinor > 0) {
    direction = "OVER_BUDGET";
  } else if (varianceMinor < 0) {
    direction = "UNDER_BUDGET";
  }

  const absVarianceMinor = Math.abs(varianceMinor);
  const withinMinorTolerance =
    absVarianceMinor <= config.varianceToleranceMinor;
  const withinPercentTolerance =
    variancePercent !== null &&
    Math.abs(variancePercent) <= config.varianceTolerancePercent;
  const withinTolerance = withinMinorTolerance || withinPercentTolerance;

  if (withinTolerance) {
    reasonCodes.push("ACTUAL_COST_WITHIN_TOLERANCE");
  } else if (direction === "OVER_BUDGET") {
    reasonCodes.push("ACTUAL_COST_OVER_BUDGET");
  } else if (direction === "UNDER_BUDGET") {
    reasonCodes.push("ACTUAL_COST_UNDER_BUDGET");
  }

  // Unit cost comparison using actualDeliveredQuantity (if valid > 0) or planned deliveredQuantity
  const effectiveActualQty =
    actualCost.actualDeliveredQuantity !== undefined &&
    actualCost.actualDeliveredQuantity !== null
      ? actualCost.actualDeliveredQuantity
      : deliveredQuantity;

  const actualCostPerUnitMinor =
    isFiniteNumber(effectiveActualQty) &&
    Number.isSafeInteger(effectiveActualQty) &&
    effectiveActualQty > 0
      ? roundToMinorUnit(validActualTotal / effectiveActualQty)
      : null;

  const unitCostVarianceMinor =
    actualCostPerUnitMinor !== null && estimatedUnitCostMinor !== null
      ? actualCostPerUnitMinor - estimatedUnitCostMinor
      : null;

  return {
    comparable: true,
    currency: estimatedCurrency,
    estimatedTotalMinor,
    actualTotalMinor: validActualTotal,
    varianceMinor,
    variancePercent,
    direction,
    withinTolerance,
    tolerancePercent: config.varianceTolerancePercent,
    toleranceMinor: config.varianceToleranceMinor,
    actualCostPerUnitMinor,
    unitCostVarianceMinor,
    componentVariances,
    reasonCodes: Array.from(new Set(reasonCodes)),
  };
}
