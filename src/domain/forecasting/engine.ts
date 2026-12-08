/**
 * MediBridge — Phase 2F / 2K: Forecasting and Stockout Engine Orchestrator.
 * Pure, deterministic TypeScript module producing the approved `ForecastDTO`
 * alongside detailed intermediate and projection structures.
 */

import type { ForecastDTO } from "@/contracts/dto";
import {
  extractFacilityDateFromTimestamp,
  resolveAsOfTimestamp,
} from "./date-utils";
import {
  assessForecastDataQuality,
  calculateForecastDemand,
  DEFAULT_EXPECTED_HISTORY_DAYS,
  DEFAULT_FORECAST_METHOD,
  DEFAULT_HORIZON_DAYS,
  DEFAULT_LIMITED_HISTORY_DAYS,
  DEFAULT_SUFFICIENT_HISTORY_DAYS,
} from "./demand-forecast";
import {
  calculateDaysOfStockRemaining,
  calculateReorderPoint,
  DEFAULT_LEAD_TIME_DAYS,
  DEFAULT_SAFETY_STOCK_DAYS,
  detectPredictedStockout,
  detectSafetyStockBreach,
  projectDailyInventory,
} from "./inventory-projection";
import { assertFiniteNumber, assertNonNegative, roundTo } from "./math-utils";
import {
  calculateAverageDailyUsage,
  calculateExponentialSmoothing,
  calculateRollingAverage,
  DEFAULT_ROLLING_WINDOW_DAYS,
  DEFAULT_SMOOTHING_ALPHA,
  DEFAULT_SMOOTHING_INIT_WINDOW,
} from "./usage-metrics";
import type { ForecastEngineInput, ForecastEngineOutput } from "./types";

export function runForecastAndStockoutEngine(
  input: ForecastEngineInput,
): ForecastEngineOutput {
  if (input.batches !== undefined && input.facilityTimezone === undefined) {
    throw new Error("Batch-aware forecasting requires the facility timezone.");
  }
  const asOf = resolveAsOfTimestamp(
    input.asOf ?? input.inventoryPosition?.asOf,
    input.clock,
  );
  const asOfDate = extractFacilityDateFromTimestamp(
    asOf,
    input.facilityTimezone,
  );

  // Strictly use usableAvailableQuantity (never add inTransitInboundQuantity to on-hand).
  // When `batches` are provided without a scalar quantity, derive opening stock from eligible non-expired batches.
  let rawUsable: number | undefined;
  if (input.batches !== undefined) {
    rawUsable = input.batches.reduce((sum, b) => {
      if (b.qualityStatus !== undefined && b.qualityStatus !== "RELEASED") {
        return sum;
      }
      if (b.expiryDate < asOfDate || b.usableQuantity <= 0) {
        return sum;
      }
      return sum + b.usableQuantity;
    }, 0);
  } else if (input.inventoryPosition !== undefined) {
    rawUsable = input.inventoryPosition.usableAvailableQuantity;
  } else {
    rawUsable = input.usableAvailableQuantity;
  }

  if (rawUsable === undefined) {
    throw new Error(
      "Either `batches`, `inventoryPosition`, or `usableAvailableQuantity` must be provided.",
    );
  }
  assertFiniteNumber(rawUsable, "usableAvailableQuantity");
  const usableAvailableQuantity = roundTo(rawUsable, 2);

  const config = input.config ?? {};
  const method = config.method ?? DEFAULT_FORECAST_METHOD;
  const rollingWindowDays =
    config.rollingWindowDays ?? DEFAULT_ROLLING_WINDOW_DAYS;
  const smoothingAlpha = config.smoothingAlpha ?? DEFAULT_SMOOTHING_ALPHA;
  const smoothingInitWindow =
    config.smoothingInitWindow ?? DEFAULT_SMOOTHING_INIT_WINDOW;
  const horizonDays = config.horizonDays ?? DEFAULT_HORIZON_DAYS;
  const expectedHistoryDays =
    config.expectedHistoryDays ?? DEFAULT_EXPECTED_HISTORY_DAYS;
  const sufficientHistoryDays =
    config.sufficientHistoryDays ?? DEFAULT_SUFFICIENT_HISTORY_DAYS;
  const limitedHistoryDays =
    config.limitedHistoryDays ?? DEFAULT_LIMITED_HISTORY_DAYS;
  const leadTimeDays = config.leadTimeDays ?? DEFAULT_LEAD_TIME_DAYS;
  const safetyStockDays = config.safetyStockDays ?? DEFAULT_SAFETY_STOCK_DAYS;

  // 1. Average daily usage (anchored to asOfDate)
  const averageDailyUsage = calculateAverageDailyUsage(
    input.consumptionHistory,
    asOfDate,
  );

  // 2. Rolling average (anchored to asOfDate)
  const rollingAverage = calculateRollingAverage(
    input.consumptionHistory,
    rollingWindowDays,
    asOfDate,
  );

  // 3. Exponential smoothing baseline (anchored to asOfDate)
  const exponentialSmoothing = calculateExponentialSmoothing(
    input.consumptionHistory,
    smoothingAlpha,
    smoothingInitWindow,
    asOfDate,
  );

  // 4. Forecast demand
  const forecastDemand = calculateForecastDemand(input.consumptionHistory, {
    asOf,
    facilityTimezone: input.facilityTimezone,
    method,
    horizonDays,
    rollingWindowDays,
    smoothingAlpha,
    smoothingInitWindow,
  });

  // Resolve safety stock threshold
  let safetyStockQuantity: number;
  let safetyStockSource: "CONFIGURED_QUANTITY" | "DERIVED_FROM_DAYS";
  if (config.safetyStockQuantity !== undefined) {
    assertNonNegative(config.safetyStockQuantity, "config.safetyStockQuantity");
    safetyStockQuantity = roundTo(config.safetyStockQuantity, 2);
    safetyStockSource = "CONFIGURED_QUANTITY";
  } else {
    assertNonNegative(safetyStockDays, "config.safetyStockDays");
    safetyStockQuantity = roundTo(
      forecastDemand.exactForecastDailyDemand * safetyStockDays,
      2,
    );
    safetyStockSource = "DERIVED_FROM_DAYS";
  }

  // 5. Days of stock remaining (on-hand only, using exact demand to prevent rounding drift)
  const daysOfStockRemaining = calculateDaysOfStockRemaining(
    usableAvailableQuantity,
    forecastDemand.exactForecastDailyDemand,
  );

  // 6. Daily projected inventory (FEFO batch expiry + exact timestamp inbound bucketing)
  const dailyProjection = projectDailyInventory({
    asOf,
    usableAvailableQuantity,
    dailyDemand: forecastDemand.dailyDemand,
    safetyStockQuantity,
    incomingSupplies: input.incomingSupplies,
    batches: input.batches,
    facilityTimezone: input.facilityTimezone,
  });

  // 7. Predicted stockout date
  const predictedStockout = detectPredictedStockout(dailyProjection);

  // 8. Safety-stock breach (clearly separated from stockout)
  const safetyStockBreach = detectSafetyStockBreach(
    dailyProjection,
    safetyStockQuantity,
    safetyStockSource,
    predictedStockout,
  );

  // 9. Reorder point
  const reorderPoint = calculateReorderPoint({
    asOf,
    usableAvailableQuantity,
    forecastDailyDemand: forecastDemand.exactForecastDailyDemand,
    safetyStockQuantity,
    leadTimeDays,
    incomingSupplies: input.incomingSupplies,
  });

  // 10. Forecast uncertainty / data-quality indicator (anchored to asOf)
  const dataQualityIndicator = assessForecastDataQuality(
    input.consumptionHistory,
    {
      forecastDailyDemand: forecastDemand.forecastDailyDemand,
      method,
      asOf,
      facilityTimezone: input.facilityTimezone,
      rollingWindowDays,
      smoothingAlpha,
      expectedHistoryDays,
      sufficientHistoryDays,
      limitedHistoryDays,
    },
  );

  // Compose structured reasonCodes and assumptions for approved ForecastDTO
  const reasonCodes = [...dataQualityIndicator.reasonCodes];
  if (predictedStockout.isCurrentlyStockedOut) {
    reasonCodes.push("ALREADY_STOCKED_OUT");
  } else if (predictedStockout.willStockoutWithinHorizon) {
    reasonCodes.push("PROJECTED_STOCKOUT_WITHIN_HORIZON");
  }
  if (safetyStockBreach.willBreachWithinHorizon) {
    reasonCodes.push("SAFETY_STOCK_BREACH_PROJECTED");
  }
  if (dailyProjection.totalExpiredWithinHorizon > 0) {
    reasonCodes.push("MID_HORIZON_BATCH_EXPIRY_PROJECTED");
  }
  if (input.batches === undefined) {
    reasonCodes.push("BATCH_EXPIRY_DATA_NOT_SUPPLIED");
  }
  if (dailyProjection.overdueUnreceivedReferenceIds.length > 0) {
    reasonCodes.push("OVERDUE_UNRECEIVED_INBOUND_EXCLUDED");
  }
  if (dailyProjection.excludedUnconfirmedReferenceIds.length > 0) {
    reasonCodes.push("UNCONFIRMED_INBOUND_EXCLUDED");
  }

  const assumptions = [
    ...dataQualityIndicator.assumptions,
    "Unreceived inbound supply is excluded from current on-hand stock and credited only within exact 24-hour arrival intervals after asOf.",
    "End-of-day stockout convention: stockout occurs on the first day closingStock <= 0; safety-stock breach occurs on the first day stock < safetyStockQuantity.",
    ...(input.batches !== undefined
      ? [
          "Daily stock projection depletes FEFO-sorted batch buckets and expires any remaining bucket when expiryDate < projectionDay.",
        ]
      : [
          "Batch inventory was not supplied. Mid-horizon expiry losses are not modeled.",
        ]),
    `Facility calendar timezone: ${input.facilityTimezone ?? "UTC (legacy default)"}.`,
  ];

  const forecast: ForecastDTO = {
    facilityId: input.facilityId,
    medicineId: input.medicineId,
    method: forecastDemand.method,
    averageDailyUsage: forecastDemand.forecastDailyDemand,
    projectedStockoutAt: predictedStockout.projectedStockoutAt,
    daysOfSupply: daysOfStockRemaining.daysOfSupply,
    safetyStockBreachAt: safetyStockBreach.safetyStockBreachAt,
    horizonDays: forecastDemand.horizonDays,
    dataQuality: dataQualityIndicator.dataQuality,
    assumptions,
    reasonCodes,
  };

  return {
    forecast,
    asOf,
    usableAvailableQuantity,
    averageDailyUsage,
    rollingAverage,
    exponentialSmoothing,
    forecastDemand,
    daysOfStockRemaining,
    dailyProjection,
    predictedStockout,
    safetyStockBreach,
    reorderPoint,
    dataQualityIndicator,
  };
}
