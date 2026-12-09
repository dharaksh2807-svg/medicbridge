/**
 * MediBridge — Chronological Forecast Backtesting Engine (Pure / Deterministic).
 *
 * Evaluates the production demand forecasters (`ROLLING_AVERAGE`,
 * `EXPONENTIAL_SMOOTHING`) against simple baselines (`NAIVE_LAST_VALUE`,
 * `EXPANDING_MEAN`) using strict chronological walk-forward splits with zero
 * lookahead leakage and explicit handling of missing days (no missing->0 coercion).
 *
 * Does NOT mutate inventory, recommendations, or database state.
 */

import { addDaysIsoDate } from "./date-utils";
import {
  assertPositiveInteger,
  calculateMean,
  roundTo,
} from "./math-utils";
import type {
  DailyConsumptionObservation,
  DataProvenance,
  ForecastMethod,
  ISODate,
} from "./types";
import {
  DEFAULT_ROLLING_WINDOW_DAYS,
  DEFAULT_SMOOTHING_ALPHA,
  DEFAULT_SMOOTHING_INIT_WINDOW,
  calculateExponentialSmoothing,
  calculateRollingAverage,
  normalizeConsumptionHistory,
} from "./usage-metrics";

export type BacktestModelId =
  | ForecastMethod
  | "NAIVE_LAST_VALUE"
  | "EXPANDING_MEAN";

export const ALL_BACKTEST_MODELS: readonly BacktestModelId[] = [
  "ROLLING_AVERAGE",
  "EXPONENTIAL_SMOOTHING",
  "NAIVE_LAST_VALUE",
  "EXPANDING_MEAN",
];

export type BacktestSeriesInput = {
  seriesId: string;
  label?: string;
  history: readonly DailyConsumptionObservation[];
};

export type BacktestConfig = {
  /** Number of trailing calendar days reserved for chronological holdout. Default: 14. */
  holdoutDays?: number;
  /** Minimum valid training observations required at an origin before scoring. Default: 7. */
  minTrainObservations?: number;
  /** Forward evaluation window at each walk-forward origin in days. Default: 1 (daily step) or multi-day horizon. */
  evaluationHorizonDays?: number;
  /** Calendar stride between walk-forward origins in days. Default: 1. */
  stepDays?: number;
  /** Rolling average lookback window (days). Default: 7. */
  rollingWindowDays?: number;
  /** Single exponential smoothing alpha in [0, 1]. Default: 0.3. */
  smoothingAlpha?: number;
  /** Initial window size for SES seed. Default: 3. */
  smoothingInitWindow?: number;
  /** Optional explicit upper date cutoff (YYYY-MM-DD). */
  asOfDate?: ISODate;
};

export type BacktestPointError = {
  seriesId: string;
  originDate: ISODate;
  targetDate: ISODate;
  actual: number;
  predicted: number;
};

export type BacktestHorizonError = {
  seriesId: string;
  originDate: ISODate;
  windowEndDate: ISODate;
  observedDays: number;
  actualTotal: number;
  predictedTotal: number;
};

export type BacktestErrorMetrics = {
  sampleCount: number;
  mae: number | null;
  rmse: number | null;
  /** Weighted absolute percentage error in [0, inf), null when total actual is 0. */
  wmapePct: number | null;
  /** Symmetric mean absolute percentage error in [0, 200]. */
  smapePct: number | null;
  /** Signed mean error (predicted - actual): positive = over-forecast bias. */
  bias: number | null;
};

export type ModelBacktestSummary = {
  model: BacktestModelId;
  dailyMetrics: BacktestErrorMetrics;
  horizonMetrics: BacktestErrorMetrics;
  /** Relative MAE reduction vs NAIVE_LAST_VALUE in %, positive = better than baseline. */
  maeSkillVsNaivePct: number | null;
  /** Relative MAE reduction vs EXPANDING_MEAN in %, positive = better than baseline. */
  maeSkillVsExpandingMeanPct: number | null;
  /** Relative WMAPE-equivalent / horizon MAE reduction vs NAIVE_LAST_VALUE in %. */
  horizonMaeSkillVsNaivePct: number | null;
};

export type SeriesBacktestSummary = {
  seriesId: string;
  label?: string;
  totalValidObservations: number;
  missingDaysCount: number;
  holdoutWindowStart: ISODate | null;
  holdoutWindowEnd: ISODate | null;
  includedInEvaluation: boolean;
  exclusionReason: string | null;
  evaluatedOriginsCount: number;
  modelDailyMae: Partial<Record<BacktestModelId, number | null>>;
};

export type ForecastBacktestReport = {
  provenance: DataProvenance;
  config: Required<Omit<BacktestConfig, "asOfDate">> & {
    asOfDate: ISODate | null;
  };
  seriesTotalCount: number;
  seriesEvaluatedCount: number;
  seriesExcludedCount: number;
  excludedReasons: Record<string, number>;
  models: Record<BacktestModelId, ModelBacktestSummary>;
  bestDailyMaeModel: BacktestModelId | null;
  bestHorizonMaeModel: BacktestModelId | null;
  perSeries: SeriesBacktestSummary[];
};

function computeErrorMetrics(
  pairs: readonly { actual: number; predicted: number }[],
): BacktestErrorMetrics {
  if (pairs.length === 0) {
    return {
      sampleCount: 0,
      mae: null,
      rmse: null,
      wmapePct: null,
      smapePct: null,
      bias: null,
    };
  }

  let absSum = 0;
  let sqSum = 0;
  let errSum = 0;
  let actualSum = 0;
  let smapeSum = 0;

  for (const p of pairs) {
    const err = p.predicted - p.actual;
    const absErr = Math.abs(err);
    absSum += absErr;
    sqSum += err * err;
    errSum += err;
    actualSum += Math.abs(p.actual);

    const denom = Math.abs(p.actual) + Math.abs(p.predicted);
    smapeSum += denom === 0 ? 0 : (2 * absErr) / denom;
  }

  const n = pairs.length;
  return {
    sampleCount: n,
    mae: roundTo(absSum / n, 4),
    rmse: roundTo(Math.sqrt(sqSum / n), 4),
    wmapePct: actualSum > 0 ? roundTo((absSum / actualSum) * 100, 2) : null,
    smapePct: roundTo((smapeSum / n) * 100, 2),
    bias: roundTo(errSum / n, 4),
  };
}

function predictDailyRateForOrigin(
  model: BacktestModelId,
  trainHistory: readonly DailyConsumptionObservation[],
  predictionAsOfDate: ISODate,
  rollingWindowDays: number,
  smoothingAlpha: number,
  smoothingInitWindow: number,
): number {
  switch (model) {
    case "ROLLING_AVERAGE":
      return calculateRollingAverage(
        trainHistory,
        rollingWindowDays,
        predictionAsOfDate,
      ).exactRollingAverage;
    case "EXPONENTIAL_SMOOTHING":
      return calculateExponentialSmoothing(
        trainHistory,
        smoothingAlpha,
        smoothingInitWindow,
        predictionAsOfDate,
      ).smoothedDailyDemand;
    case "NAIVE_LAST_VALUE": {
      const normalized = normalizeConsumptionHistory(
        trainHistory,
        predictionAsOfDate,
      );
      const obs = normalized.validObservations;
      return obs.length > 0 ? obs[obs.length - 1]!.quantityConsumed : 0;
    }
    case "EXPANDING_MEAN": {
      const normalized = normalizeConsumptionHistory(
        trainHistory,
        predictionAsOfDate,
      );
      return calculateMean(
        normalized.validObservations.map((o) => o.quantityConsumed),
      );
    }
  }
}

function skillPct(
  candidate: number | null,
  baseline: number | null,
): number | null {
  if (candidate === null || baseline === null || baseline <= 0) {
    return null;
  }
  return roundTo((1 - candidate / baseline) * 100, 2);
}

/**
 * Run chronological walk-forward holdout backtesting across one or more
 * synthetic or historical consumption series.
 */
export function runForecastBacktest(
  seriesList: readonly BacktestSeriesInput[],
  config: BacktestConfig = {},
): ForecastBacktestReport {
  const holdoutDays = config.holdoutDays ?? 14;
  const minTrainObservations = config.minTrainObservations ?? 7;
  const evaluationHorizonDays = config.evaluationHorizonDays ?? 7;
  const stepDays = config.stepDays ?? 1;
  const rollingWindowDays = config.rollingWindowDays ?? DEFAULT_ROLLING_WINDOW_DAYS;
  const smoothingAlpha = config.smoothingAlpha ?? DEFAULT_SMOOTHING_ALPHA;
  const smoothingInitWindow =
    config.smoothingInitWindow ?? DEFAULT_SMOOTHING_INIT_WINDOW;

  assertPositiveInteger(holdoutDays, "holdoutDays");
  assertPositiveInteger(minTrainObservations, "minTrainObservations");
  assertPositiveInteger(evaluationHorizonDays, "evaluationHorizonDays");
  assertPositiveInteger(stepDays, "stepDays");
  assertPositiveInteger(rollingWindowDays, "rollingWindowDays");
  assertPositiveInteger(smoothingInitWindow, "smoothingInitWindow");
  if (
    typeof smoothingAlpha !== "number" ||
    !Number.isFinite(smoothingAlpha) ||
    smoothingAlpha < 0 ||
    smoothingAlpha > 1
  ) {
    throw new Error(
      `smoothingAlpha must be in [0, 1], received ${smoothingAlpha}.`,
    );
  }

  const dailyErrorsByModel: Record<
    BacktestModelId,
    Array<{ actual: number; predicted: number }>
  > = {
    ROLLING_AVERAGE: [],
    EXPONENTIAL_SMOOTHING: [],
    NAIVE_LAST_VALUE: [],
    EXPANDING_MEAN: [],
  };

  const horizonErrorsByModel: Record<
    BacktestModelId,
    Array<{ actual: number; predicted: number }>
  > = {
    ROLLING_AVERAGE: [],
    EXPONENTIAL_SMOOTHING: [],
    NAIVE_LAST_VALUE: [],
    EXPANDING_MEAN: [],
  };

  const perSeries: SeriesBacktestSummary[] = [];
  const excludedReasons: Record<string, number> = {};

  for (const series of seriesList) {
    const normalized = normalizeConsumptionHistory(series.history, config.asOfDate);
    const valid = normalized.validObservations;

    if (valid.length === 0) {
      const reason = "No non-null consumption observations";
      excludedReasons[reason] = (excludedReasons[reason] ?? 0) + 1;
      perSeries.push({
        seriesId: series.seriesId,
        label: series.label,
        totalValidObservations: 0,
        missingDaysCount: normalized.totalMissingDaysCount,
        holdoutWindowStart: null,
        holdoutWindowEnd: null,
        includedInEvaluation: false,
        exclusionReason: reason,
        evaluatedOriginsCount: 0,
        modelDailyMae: {},
      });
      continue;
    }

    const latestDate = config.asOfDate
      ? addDaysIsoDate(config.asOfDate, -1)
      : valid[valid.length - 1]!.date;
    // Last `holdoutDays` completed calendar dates ending at latestDate: [holdoutStart, latestDate]
    const holdoutStart = addDaysIsoDate(latestDate, -(holdoutDays - 1));
    const initialTrain = valid.filter((o) => o.date < holdoutStart);
    const holdoutObs = valid.filter(
      (o) => o.date >= holdoutStart && o.date <= latestDate,
    );

    if (initialTrain.length < minTrainObservations) {
      const reason = `Insufficient pre-holdout observations (< ${minTrainObservations})`;
      excludedReasons[reason] = (excludedReasons[reason] ?? 0) + 1;
      perSeries.push({
        seriesId: series.seriesId,
        label: series.label,
        totalValidObservations: valid.length,
        missingDaysCount: normalized.totalMissingDaysCount,
        holdoutWindowStart: holdoutStart,
        holdoutWindowEnd: latestDate,
        includedInEvaluation: false,
        exclusionReason: reason,
        evaluatedOriginsCount: 0,
        modelDailyMae: {},
      });
      continue;
    }

    if (holdoutObs.length === 0) {
      const reason = "No non-null observations in holdout window";
      excludedReasons[reason] = (excludedReasons[reason] ?? 0) + 1;
      perSeries.push({
        seriesId: series.seriesId,
        label: series.label,
        totalValidObservations: valid.length,
        missingDaysCount: normalized.totalMissingDaysCount,
        holdoutWindowStart: holdoutStart,
        holdoutWindowEnd: latestDate,
        includedInEvaluation: false,
        exclusionReason: reason,
        evaluatedOriginsCount: 0,
        modelDailyMae: {},
      });
      continue;
    }

    const seriesDailyErrors: Record<
      BacktestModelId,
      Array<{ actual: number; predicted: number }>
    > = {
      ROLLING_AVERAGE: [],
      EXPONENTIAL_SMOOTHING: [],
      NAIVE_LAST_VALUE: [],
      EXPANDING_MEAN: [],
    };

    let originsEvaluated = 0;
    // Prediction origin `targetStart` mirrors normalizeConsumptionHistory(history, asOfDate = targetStart),
    // which strictly uses completed observations `< targetStart` to predict `[targetStart .. targetStart + H - 1]`.
    for (
      let targetStart = holdoutStart;
      targetStart <= latestDate;
      targetStart = addDaysIsoDate(targetStart, stepDays)
    ) {
      const windowEndDate = addDaysIsoDate(
        targetStart,
        evaluationHorizonDays - 1,
      );
      const boundedEnd = windowEndDate <= latestDate ? windowEndDate : latestDate;

      const trainSlice = valid.filter((o) => o.date < targetStart);
      if (trainSlice.length < minTrainObservations) {
        continue;
      }

      const futureSlice = holdoutObs.filter(
        (o) => o.date >= targetStart && o.date <= boundedEnd,
      );
      if (futureSlice.length === 0) {
        continue;
      }

      originsEvaluated += 1;
      const actualWindowTotal = futureSlice.reduce(
        (acc, o) => acc + o.quantityConsumed,
        0,
      );

      for (const model of ALL_BACKTEST_MODELS) {
        const dailyPred = predictDailyRateForOrigin(
          model,
          trainSlice,
          targetStart,
          rollingWindowDays,
          smoothingAlpha,
          smoothingInitWindow,
        );

        // Next-day step error on first day if observed, plus all observed days in forward horizon
        for (const futurePoint of futureSlice) {
          const pair = {
            actual: futurePoint.quantityConsumed,
            predicted: dailyPred,
          };
          seriesDailyErrors[model].push(pair);
          dailyErrorsByModel[model].push(pair);
        }

        // Cumulative demand over observed days in the forward horizon window
        horizonErrorsByModel[model].push({
          actual: actualWindowTotal,
          predicted: dailyPred * futureSlice.length,
        });
      }
    }

    if (originsEvaluated === 0) {
      const reason = "No valid walk-forward origins in holdout window";
      excludedReasons[reason] = (excludedReasons[reason] ?? 0) + 1;
      perSeries.push({
        seriesId: series.seriesId,
        label: series.label,
        totalValidObservations: valid.length,
        missingDaysCount: normalized.totalMissingDaysCount,
        holdoutWindowStart: holdoutStart,
        holdoutWindowEnd: latestDate,
        includedInEvaluation: false,
        exclusionReason: reason,
        evaluatedOriginsCount: 0,
        modelDailyMae: {},
      });
      continue;
    }

    const modelDailyMae: Partial<Record<BacktestModelId, number | null>> = {};
    for (const model of ALL_BACKTEST_MODELS) {
      modelDailyMae[model] = computeErrorMetrics(seriesDailyErrors[model]).mae;
    }

    perSeries.push({
      seriesId: series.seriesId,
      label: series.label,
      totalValidObservations: valid.length,
      missingDaysCount: normalized.totalMissingDaysCount,
      holdoutWindowStart: holdoutStart,
      holdoutWindowEnd: latestDate,
      includedInEvaluation: true,
      exclusionReason: null,
      evaluatedOriginsCount: originsEvaluated,
      modelDailyMae,
    });
  }

  const rawMetrics: Record<
    BacktestModelId,
    { daily: BacktestErrorMetrics; horizon: BacktestErrorMetrics }
  > = {
    ROLLING_AVERAGE: {
      daily: computeErrorMetrics(dailyErrorsByModel.ROLLING_AVERAGE),
      horizon: computeErrorMetrics(horizonErrorsByModel.ROLLING_AVERAGE),
    },
    EXPONENTIAL_SMOOTHING: {
      daily: computeErrorMetrics(dailyErrorsByModel.EXPONENTIAL_SMOOTHING),
      horizon: computeErrorMetrics(horizonErrorsByModel.EXPONENTIAL_SMOOTHING),
    },
    NAIVE_LAST_VALUE: {
      daily: computeErrorMetrics(dailyErrorsByModel.NAIVE_LAST_VALUE),
      horizon: computeErrorMetrics(horizonErrorsByModel.NAIVE_LAST_VALUE),
    },
    EXPANDING_MEAN: {
      daily: computeErrorMetrics(dailyErrorsByModel.EXPANDING_MEAN),
      horizon: computeErrorMetrics(horizonErrorsByModel.EXPANDING_MEAN),
    },
  };

  const naiveDailyMae = rawMetrics.NAIVE_LAST_VALUE.daily.mae;
  const expandingMeanDailyMae = rawMetrics.EXPANDING_MEAN.daily.mae;
  const naiveHorizonMae = rawMetrics.NAIVE_LAST_VALUE.horizon.mae;

  const models = {} as Record<BacktestModelId, ModelBacktestSummary>;
  for (const model of ALL_BACKTEST_MODELS) {
    models[model] = {
      model,
      dailyMetrics: rawMetrics[model].daily,
      horizonMetrics: rawMetrics[model].horizon,
      maeSkillVsNaivePct: skillPct(rawMetrics[model].daily.mae, naiveDailyMae),
      maeSkillVsExpandingMeanPct: skillPct(
        rawMetrics[model].daily.mae,
        expandingMeanDailyMae,
      ),
      horizonMaeSkillVsNaivePct: skillPct(
        rawMetrics[model].horizon.mae,
        naiveHorizonMae,
      ),
    };
  }

  let bestDailyMaeModel: BacktestModelId | null = null;
  let bestDailyMae = Number.POSITIVE_INFINITY;
  let bestHorizonMaeModel: BacktestModelId | null = null;
  let bestHorizonMae = Number.POSITIVE_INFINITY;

  for (const model of ALL_BACKTEST_MODELS) {
    const dMae = models[model].dailyMetrics.mae;
    if (dMae !== null && dMae < bestDailyMae) {
      bestDailyMae = dMae;
      bestDailyMaeModel = model;
    }
    const hMae = models[model].horizonMetrics.mae;
    if (hMae !== null && hMae < bestHorizonMae) {
      bestHorizonMae = hMae;
      bestHorizonMaeModel = model;
    }
  }

  const seriesEvaluatedCount = perSeries.filter((s) => s.includedInEvaluation).length;

  return {
    provenance: "SIMULATED",
    config: {
      holdoutDays,
      minTrainObservations,
      evaluationHorizonDays,
      stepDays,
      rollingWindowDays,
      smoothingAlpha,
      smoothingInitWindow,
      asOfDate: config.asOfDate ?? null,
    },
    seriesTotalCount: seriesList.length,
    seriesEvaluatedCount,
    seriesExcludedCount: seriesList.length - seriesEvaluatedCount,
    excludedReasons,
    models,
    bestDailyMaeModel,
    bestHorizonMaeModel,
    perSeries,
  };
}
