/**
 * Demand forecasting and forecast uncertainty / data-quality indicator (ALGORITHMS.md §2):
 * 4. Forecast demand
 * 10. Forecast uncertainty, data quality, trend, surge ratio, and seasonality sufficiency
 */

import type { ISODateTime } from "@/contracts/dto";
import {
  addDaysIsoTimestamp,
  extractFacilityDateFromTimestamp,
  parseIsoDateUtc,
} from "./date-utils";
import {
  assertPositiveInteger,
  calculateMean,
  calculateMedian,
  calculateSampleStdDev,
  roundTo,
} from "./math-utils";
import {
  calculateExponentialSmoothing,
  calculateRollingAverage,
  DEFAULT_ROLLING_WINDOW_DAYS,
  DEFAULT_SMOOTHING_ALPHA,
  DEFAULT_SMOOTHING_INIT_WINDOW,
  normalizeConsumptionHistory,
} from "./usage-metrics";
import type {
  DailyConsumptionObservation,
  DailyForecastDemandPoint,
  DemandTrendDirection,
  ForecastDataQuality,
  ForecastDataQualityResult,
  ForecastDemandResult,
  ForecastMethod,
  ForecastUncertaintyLevel,
  ISODate,
  SeasonalityStatus,
} from "./types";

export const DEFAULT_FORECAST_METHOD: ForecastMethod = "ROLLING_AVERAGE";
export const DEFAULT_HORIZON_DAYS = 14;
export const DEFAULT_EXPECTED_HISTORY_DAYS = 14;
export const DEFAULT_SUFFICIENT_HISTORY_DAYS = 7;
export const DEFAULT_LIMITED_HISTORY_DAYS = 3;
export const MIN_SEASONALITY_DAYS = 28;
/** Minimum prior baseline observations required before computing a demand surge ratio (Phase 2K H-03). */
export const MIN_SURGE_BASELINE_DAYS = 3;

/** Heuristic dispersion multiplier (~80% band; NOT clinically validated). */
const HEURISTIC_DISPERSION_Z = 1.28;

export type ForecastDemandOptions = {
  asOf: ISODateTime;
  facilityTimezone?: string;
  method?: ForecastMethod;
  horizonDays?: number;
  rollingWindowDays?: number;
  smoothingAlpha?: number;
  smoothingInitWindow?: number;
};

/**
 * 4. Forecast Demand
 * Uses ROLLING_AVERAGE (default per ALGORITHMS.md §2) or EXPONENTIAL_SMOOTHING.
 */
export function calculateForecastDemand(
  history: readonly DailyConsumptionObservation[],
  options: ForecastDemandOptions,
): ForecastDemandResult {
  const method: ForecastMethod = options.method ?? DEFAULT_FORECAST_METHOD;
  const horizonDays = options.horizonDays ?? DEFAULT_HORIZON_DAYS;
  const rollingWindowDays =
    options.rollingWindowDays ?? DEFAULT_ROLLING_WINDOW_DAYS;
  const smoothingAlpha = options.smoothingAlpha ?? DEFAULT_SMOOTHING_ALPHA;
  const smoothingInitWindow =
    options.smoothingInitWindow ?? DEFAULT_SMOOTHING_INIT_WINDOW;

  assertPositiveInteger(horizonDays, "horizonDays");
  const asOfDate = extractFacilityDateFromTimestamp(
    options.asOf,
    options.facilityTimezone,
  );

  let exactForecastDailyDemand = 0;
  if (method === "ROLLING_AVERAGE") {
    exactForecastDailyDemand = calculateRollingAverage(
      history,
      rollingWindowDays,
      asOfDate,
    ).exactRollingAverage;
  } else if (method === "EXPONENTIAL_SMOOTHING") {
    exactForecastDailyDemand = calculateExponentialSmoothing(
      history,
      smoothingAlpha,
      smoothingInitWindow,
      asOfDate,
    ).exactSmoothedDailyDemand;
  } else {
    throw new Error(`Unsupported forecast method: ${String(method)}`);
  }

  exactForecastDailyDemand = Math.max(0, exactForecastDailyDemand);
  const forecastDailyDemand = Math.max(0, roundTo(exactForecastDailyDemand, 4));

  const dailyDemand: DailyForecastDemandPoint[] = [];
  for (let dayOffset = 1; dayOffset <= horizonDays; dayOffset += 1) {
    const timestamp = addDaysIsoTimestamp(options.asOf, dayOffset);
    dailyDemand.push({
      dayOffset,
      date: extractFacilityDateFromTimestamp(
        timestamp,
        options.facilityTimezone,
      ),
      timestamp,
      expectedDemand: forecastDailyDemand,
      exactExpectedDemand: exactForecastDailyDemand,
    });
  }

  return {
    method,
    forecastDailyDemand,
    exactForecastDailyDemand,
    horizonDays,
    totalForecastDemand: roundTo(exactForecastDailyDemand * horizonDays, 2),
    dailyDemand,
    provenance: "ESTIMATED",
    clinicalValidationStatus: "UNVALIDATED_PROTOTYPE_BASELINE",
  };
}

function computeLinearTrend(
  values: readonly number[],
  mean: number,
): { direction: DemandTrendDirection; slopePerDay: number | null } {
  const n = values.length;
  if (n < 7) {
    return { direction: "INSUFFICIENT_DATA", slopePerDay: null };
  }
  const xMean = (n - 1) / 2;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i += 1) {
    const dx = i - xMean;
    num += dx * (values[i] - mean);
    den += dx * dx;
  }
  if (den === 0) {
    return { direction: "STABLE", slopePerDay: 0 };
  }
  const slope = num / den;
  const roundedSlope = roundTo(slope, 4);
  if (mean <= 0) {
    return { direction: "STABLE", slopePerDay: roundedSlope };
  }
  // Window-normalized relative change across the observed span (>= 15% drift)
  const totalRelativeChange = (slope * (n - 1)) / mean;
  if (totalRelativeChange >= 0.15) {
    return { direction: "INCREASING", slopePerDay: roundedSlope };
  }
  if (totalRelativeChange <= -0.15) {
    return { direction: "DECREASING", slopePerDay: roundedSlope };
  }
  return { direction: "STABLE", slopePerDay: roundedSlope };
}

function computeDemandSurgeRatio(
  values: readonly number[],
  rollingWindowDays: number,
): number | null {
  if (values.length < rollingWindowDays + MIN_SURGE_BASELINE_DAYS) {
    return null;
  }
  const splitIdx = values.length - rollingWindowDays;
  const baselineMean = calculateMean(values.slice(0, splitIdx));
  if (baselineMean <= 0) {
    return null;
  }
  const recentMean = calculateMean(values.slice(splitIdx));
  return roundTo(recentMean / baselineMean, 4);
}

function assessWeeklySeasonality(
  validObservations: ReadonlyArray<{ date: ISODate; quantityConsumed: number }>,
  overallMean: number,
): SeasonalityStatus {
  if (validObservations.length < MIN_SEASONALITY_DAYS) {
    return "INSUFFICIENT_DATA";
  }
  if (overallMean <= 0) {
    return "NONE_DETECTED";
  }
  const sums = [0, 0, 0, 0, 0, 0, 0];
  const counts = [0, 0, 0, 0, 0, 0, 0];
  for (let i = 0; i < validObservations.length; i += 1) {
    const dow = new Date(
      parseIsoDateUtc(validObservations[i].date),
    ).getUTCDay();
    sums[dow] += validObservations[i].quantityConsumed;
    counts[dow] += 1;
  }
  const dowMeans: number[] = [];
  for (let d = 0; d < 7; d += 1) {
    if (counts[d] > 0) {
      dowMeans.push(sums[d] / counts[d]);
    }
  }
  if (dowMeans.length < 7) {
    return "INSUFFICIENT_DATA";
  }
  const spread = Math.max(...dowMeans) - Math.min(...dowMeans);
  return spread / overallMean >= 0.25
    ? "WEEKLY_VARIATION_DETECTED"
    : "NONE_DETECTED";
}

export type DataQualityOptions = {
  forecastDailyDemand: number;
  method: ForecastMethod;
  asOf?: ISODateTime;
  facilityTimezone?: string;
  rollingWindowDays?: number;
  smoothingAlpha?: number;
  expectedHistoryDays?: number;
  sufficientHistoryDays?: number;
  limitedHistoryDays?: number;
};

/**
 * 10. Forecast Uncertainty / Data-Quality Indicator
 * Maps coverage, missing days (including trailing stale gaps prior to `asOf`),
 * zero-consumption dominance, volatility, demand spikes, trend, surge ratio,
 * and seasonality sufficiency to approved `ForecastDTO["dataQuality"]`
 * (`SUFFICIENT | LIMITED | INSUFFICIENT`) plus structured uncertainty level and reasonCodes.
 */
export function assessForecastDataQuality(
  history: readonly DailyConsumptionObservation[],
  options: DataQualityOptions,
): ForecastDataQualityResult {
  const expectedHistoryDays =
    options.expectedHistoryDays ?? DEFAULT_EXPECTED_HISTORY_DAYS;
  const sufficientHistoryDays =
    options.sufficientHistoryDays ?? DEFAULT_SUFFICIENT_HISTORY_DAYS;
  const limitedHistoryDays =
    options.limitedHistoryDays ?? DEFAULT_LIMITED_HISTORY_DAYS;
  const rollingWindowDays =
    options.rollingWindowDays ?? DEFAULT_ROLLING_WINDOW_DAYS;

  assertPositiveInteger(expectedHistoryDays, "expectedHistoryDays");
  assertPositiveInteger(sufficientHistoryDays, "sufficientHistoryDays");
  assertPositiveInteger(limitedHistoryDays, "limitedHistoryDays");

  const asOfDate =
    options.asOf !== undefined
      ? extractFacilityDateFromTimestamp(options.asOf, options.facilityTimezone)
      : undefined;

  const normalized = normalizeConsumptionHistory(history, asOfDate);
  const validDaysCount = normalized.validDaysCount;
  const missingDaysCount = normalized.totalMissingDaysCount;
  const zeroConsumptionDaysCount = normalized.zeroConsumptionDaysCount;
  const coverageRatio = roundTo(
    Math.min(1, validDaysCount / expectedHistoryDays),
    4,
  );

  const reasonCodes: string[] = [];
  const assumptions: string[] = [
    "Baseline prototype heuristic; not validated against real clinical demand data.",
    "Missing consumption days are excluded as missing observations rather than silently treated as zero.",
    options.method === "EXPONENTIAL_SMOOTHING"
      ? `Single exponential smoothing baseline with alpha=${options.smoothingAlpha ?? DEFAULT_SMOOTHING_ALPHA}.`
      : `Simple rolling average over last ${rollingWindowDays} valid observations.`,
  ];

  if (normalized.excludedFutureDatesCount > 0) {
    reasonCodes.push("FUTURE_CONSUMPTION_DATES_EXCLUDED");
  }

  if (validDaysCount === 0) {
    reasonCodes.push("NO_CONSUMPTION_HISTORY");
    return {
      dataQuality: "INSUFFICIENT",
      uncertaintyLevel: "INSUFFICIENT_DATA",
      dataQualityScore: 0,
      validDaysCount: 0,
      expectedHistoryDays,
      coverageRatio: 0,
      missingDaysCount,
      zeroConsumptionDaysCount: 0,
      standardDeviation: null,
      coefficientOfVariation: null,
      hasDemandSpike: false,
      spikeDates: [],
      demandTrend: "INSUFFICIENT_DATA",
      trendSlopePerDay: null,
      demandSurgeRatio: null,
      seasonalityStatus: "INSUFFICIENT_DATA",
      heuristicDailyDemandBand: null,
      reasonCodes,
      assumptions,
      clinicalValidationStatus: "UNVALIDATED_PROTOTYPE_BASELINE",
      provenance: "ESTIMATED",
    };
  }

  const values = normalized.validObservations.map((o) => o.quantityConsumed);
  const allZero = values.every((v) => v === 0);
  const mean = calculateMean(values);
  const stdDevRaw = calculateSampleStdDev(values);
  const standardDeviation = stdDevRaw === null ? null : roundTo(stdDevRaw, 4);
  const coefficientOfVariation =
    stdDevRaw !== null && mean > 0 ? roundTo(stdDevRaw / mean, 4) : null;
  const median = calculateMedian(values);

  const trend = computeLinearTrend(values, mean);
  const demandSurgeRatio = computeDemandSurgeRatio(values, rollingWindowDays);
  const seasonalityStatus = assessWeeklySeasonality(
    normalized.validObservations,
    mean,
  );

  const isStaleBeyondExpectedWindow =
    normalized.trailingMissingDaysCount >= expectedHistoryDays;
  const isStaleBeyondRollingWindow =
    normalized.trailingMissingDaysCount >= rollingWindowDays;

  if (validDaysCount < limitedHistoryDays) {
    reasonCodes.push("INSUFFICIENT_HISTORICAL_DATA");
  } else if (validDaysCount < sufficientHistoryDays) {
    reasonCodes.push("LOW_HISTORICAL_SAMPLE_SIZE");
  }
  if (missingDaysCount > 0) {
    reasonCodes.push("MISSING_CONSUMPTION_DAYS");
  }
  if (isStaleBeyondRollingWindow) {
    reasonCodes.push("STALE_CONSUMPTION_HISTORY");
  }
  if (allZero) {
    reasonCodes.push("ZERO_CONSUMPTION_HISTORY");
  }

  const spikeDates: ISODate[] = [];
  if (values.length >= 3 && !allZero) {
    const stdThreshold =
      stdDevRaw !== null && stdDevRaw > 0 ? mean + 2 * stdDevRaw : Infinity;
    const medianThreshold =
      median !== null && median > 0 ? median * 2.5 : Infinity;

    for (let i = 0; i < normalized.validObservations.length; i += 1) {
      const obs = normalized.validObservations[i];
      if (
        obs.quantityConsumed > stdThreshold ||
        obs.quantityConsumed > medianThreshold
      ) {
        spikeDates.push(obs.date);
      }
    }
  }
  const hasDemandSpike = spikeDates.length > 0;
  if (hasDemandSpike) {
    reasonCodes.push("DEMAND_SPIKE_DETECTED");
  }
  if (demandSurgeRatio !== null && demandSurgeRatio >= 1.5) {
    reasonCodes.push("DEMAND_SURGE_DETECTED");
  }
  if (coefficientOfVariation !== null && coefficientOfVariation >= 0.5) {
    reasonCodes.push("HIGH_DEMAND_VOLATILITY");
  }
  if (seasonalityStatus === "WEEKLY_VARIATION_DETECTED") {
    reasonCodes.push("WEEKLY_SEASONALITY_DETECTED");
  }

  let dataQuality: ForecastDataQuality;
  if (validDaysCount < limitedHistoryDays || isStaleBeyondExpectedWindow) {
    dataQuality = "INSUFFICIENT";
  } else if (validDaysCount < sufficientHistoryDays || missingDaysCount > 0) {
    dataQuality = "LIMITED";
  } else {
    dataQuality = "SUFFICIENT";
  }

  let score = 100;
  if (validDaysCount < sufficientHistoryDays) {
    const deficit =
      (sufficientHistoryDays - validDaysCount) / sufficientHistoryDays;
    score -= Math.round(40 * deficit + 15);
  } else if (coverageRatio < 1) {
    score -= Math.round((1 - coverageRatio) * 20);
  }
  if (missingDaysCount > 0) {
    score -= Math.min(20, missingDaysCount * 4);
  }
  if (isStaleBeyondExpectedWindow) {
    score -= 35;
  } else if (isStaleBeyondRollingWindow) {
    score -= 15;
  }
  if (allZero) {
    score -= 35;
  } else if (coefficientOfVariation !== null) {
    if (coefficientOfVariation >= 0.75) score -= 30;
    else if (coefficientOfVariation >= 0.5) score -= 20;
    else if (coefficientOfVariation >= 0.25) score -= 10;
  }
  if (hasDemandSpike) {
    score -= 15;
  }
  const dataQualityScore = Math.max(0, Math.min(100, Math.round(score)));

  let uncertaintyLevel: ForecastUncertaintyLevel;
  if (dataQuality === "INSUFFICIENT") {
    uncertaintyLevel = "INSUFFICIENT_DATA";
  } else if (
    allZero ||
    hasDemandSpike ||
    isStaleBeyondRollingWindow ||
    (coefficientOfVariation !== null && coefficientOfVariation >= 0.5) ||
    dataQualityScore < 55
  ) {
    uncertaintyLevel = "HIGH";
  } else if (
    dataQuality === "LIMITED" ||
    (coefficientOfVariation !== null && coefficientOfVariation >= 0.25) ||
    dataQualityScore < 80
  ) {
    uncertaintyLevel = "MEDIUM";
  } else {
    uncertaintyLevel = "LOW";
  }

  // Phase 2K M-01: never emit a false zero-width band when sample size < 2 (stdDev undefined).
  const heuristicDailyDemandBand =
    stdDevRaw !== null
      ? {
          lower: roundTo(
            Math.max(
              0,
              options.forecastDailyDemand - HEURISTIC_DISPERSION_Z * stdDevRaw,
            ),
            2,
          ),
          upper: roundTo(
            Math.max(
              0,
              options.forecastDailyDemand + HEURISTIC_DISPERSION_Z * stdDevRaw,
            ),
            2,
          ),
        }
      : null;

  return {
    dataQuality,
    uncertaintyLevel,
    dataQualityScore,
    validDaysCount,
    expectedHistoryDays,
    coverageRatio,
    missingDaysCount,
    zeroConsumptionDaysCount,
    standardDeviation,
    coefficientOfVariation,
    hasDemandSpike,
    spikeDates,
    demandTrend: trend.direction,
    trendSlopePerDay: trend.slopePerDay,
    demandSurgeRatio,
    seasonalityStatus,
    heuristicDailyDemandBand,
    reasonCodes,
    assumptions,
    clinicalValidationStatus: "UNVALIDATED_PROTOTYPE_BASELINE",
    provenance: "ESTIMATED",
  };
}
