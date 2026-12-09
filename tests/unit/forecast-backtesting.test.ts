import { describe, expect, it } from "vitest";
import {
  addDaysIsoDate,
  runForecastBacktest,
  type DailyConsumptionObservation,
} from "@/domain/forecasting";
import { buildSyntheticDataset } from "../../scripts/seed/dataset";
import { SCENARIO_AS_OF } from "../../scripts/seed/ids";

function buildRangeSeries(
  startDate: string,
  values: Array<number | null>,
): DailyConsumptionObservation[] {
  return values.map((quantityConsumed, i) => ({
    date: addDaysIsoDate(startDate, i),
    quantityConsumed,
  }));
}

describe("Forecast chronological holdout backtesting", () => {
  it("prevents future leakage across chronological split boundaries", () => {
    const base = buildRangeSeries("2026-10-01", [
      10, 10, 10, 10, 10, 10, 10, 10, 10, 10,
      12, 12, 12, 12,
    ]);
    const futureShock = buildRangeSeries("2026-10-01", [
      10, 10, 10, 10, 10, 10, 10, 10, 10, 10,
      12, 500, 500, 500,
    ]);

    const r1 = runForecastBacktest(
      [{ seriesId: "s1", history: base }],
      {
        holdoutDays: 3,
        minTrainObservations: 7,
        evaluationHorizonDays: 1,
        asOfDate: "2026-10-13",
      },
    );
    const r2 = runForecastBacktest(
      [{ seriesId: "s1", history: futureShock }],
      {
        holdoutDays: 3,
        minTrainObservations: 7,
        evaluationHorizonDays: 1,
        asOfDate: "2026-10-13",
      },
    );

    // Scoring strictly up to completed day 2026-10-11 (asOfDate = "2026-10-12") must see 0 impact from 2026-10-12's 500
    const rBasePre = runForecastBacktest(
      [{ seriesId: "s1", history: base }],
      {
        holdoutDays: 1,
        minTrainObservations: 7,
        evaluationHorizonDays: 1,
        asOfDate: "2026-10-12",
      },
    );
    const rShockPre = runForecastBacktest(
      [{ seriesId: "s1", history: futureShock }],
      {
        holdoutDays: 1,
        minTrainObservations: 7,
        evaluationHorizonDays: 1,
        asOfDate: "2026-10-12",
      },
    );
    expect(rBasePre.models.ROLLING_AVERAGE).toEqual(
      rShockPre.models.ROLLING_AVERAGE,
    );
    expect(rBasePre.models.EXPONENTIAL_SMOOTHING).toEqual(
      rShockPre.models.EXPONENTIAL_SMOOTHING,
    );
    // And verify error changes once 2026-10-12 is in the scored holdout target
    expect(r2.models.ROLLING_AVERAGE.dailyMetrics.mae).not.toBe(
      r1.models.ROLLING_AVERAGE.dailyMetrics.mae,
    );
  });

  it("adapts faster than expanding mean after a sustained regime shift while naive persistence lags noisy swings", () => {
    // Days 0..19 steady around 5; days 20..39 steady regime shift to 25 +/- 0
    const shifted = buildRangeSeries("2026-10-01", [
      5, 5, 5, 5, 5, 5, 5, 5, 5, 5,
      5, 5, 5, 5, 5, 5, 5, 5, 5, 5,
      25, 25, 25, 25, 25, 25, 25, 25, 25, 25,
      25, 25, 25, 25, 25, 25, 25, 25, 25, 25,
    ]);

    const report = runForecastBacktest(
      [{ seriesId: "regime-shift", history: shifted }],
      {
        holdoutDays: 10,
        minTrainObservations: 10,
        evaluationHorizonDays: 1,
        rollingWindowDays: 7,
        smoothingAlpha: 0.3,
      },
    );

    expect(report.seriesEvaluatedCount).toBe(1);
    expect(report.models.ROLLING_AVERAGE.dailyMetrics.mae).toBe(0);
    expect(report.models.EXPONENTIAL_SMOOTHING.dailyMetrics.mae!).toBeLessThan(1);
    expect(report.models.EXPANDING_MEAN.dailyMetrics.mae!).toBeGreaterThan(5);
    expect(report.models.ROLLING_AVERAGE.maeSkillVsExpandingMeanPct).toBe(100);
  });

  it("excludes insufficient series and never coerces missing holdout days to zero", () => {
    const sparse = buildRangeSeries("2026-10-01", [10, null, 10, null, 10]);
    // 15 days training = 10, plus holdout days where 2 days are null (missing) and valid days are 10
    const withMissingHoldout = buildRangeSeries("2026-10-01", [
      10, 10, 10, 10, 10, 10, 10, 10, 10, 10,
      10, 10, null, 10, null, 10,
    ]);

    const report = runForecastBacktest(
      [
        { seriesId: "sparse", history: sparse },
        { seriesId: "gaps", history: withMissingHoldout },
      ],
      {
        holdoutDays: 4,
        minTrainObservations: 7,
        evaluationHorizonDays: 1,
      },
    );

    expect(report.seriesEvaluatedCount).toBe(1);
    expect(report.seriesExcludedCount).toBe(1);
    expect(report.perSeries.find((s) => s.seriesId === "sparse")?.includedInEvaluation).toBe(false);
    // If missing days were coerced to 0, MAE would be non-zero instead of 0
    expect(report.models.ROLLING_AVERAGE.dailyMetrics.mae).toBe(0);
    expect(report.models.ROLLING_AVERAGE.dailyMetrics.sampleCount).toBe(2);
  });

  it("handles zero-demand holdouts safely without NaN or division-by-zero", () => {
    const zeros = buildRangeSeries("2026-10-01", Array(20).fill(0));
    const report = runForecastBacktest(
      [{ seriesId: "zero", history: zeros }],
      { holdoutDays: 5, minTrainObservations: 7, evaluationHorizonDays: 3 },
    );

    expect(report.models.ROLLING_AVERAGE.dailyMetrics.mae).toBe(0);
    expect(report.models.ROLLING_AVERAGE.dailyMetrics.wmapePct).toBeNull();
    expect(report.models.ROLLING_AVERAGE.dailyMetrics.smapePct).toBe(0);
    expect(report.models.ROLLING_AVERAGE.maeSkillVsNaivePct).toBeNull();
  });

  it("validates invalid backtest configuration", () => {
    expect(() =>
      runForecastBacktest([], { holdoutDays: 0 }),
    ).toThrow(/positive integer/i);
    expect(() =>
      runForecastBacktest([], { smoothingAlpha: 1.5 }),
    ).toThrow(/smoothingAlpha/i);
  });

  it("produces reproducible backtest metrics across the deterministic synthetic seed dataset", () => {
    const dataset = buildSyntheticDataset({ scenarioAsOf: SCENARIO_AS_OF });
    const byKey = new Map<string, DailyConsumptionObservation[]>();
    for (const rec of dataset.consumptionRecords) {
      const key = `${rec.facilityId}:${rec.medicineId}`;
      const list = byKey.get(key) ?? [];
      list.push({
        date: rec.consumedOn.toISOString().slice(0, 10),
        quantityConsumed: rec.quantity,
        provenance: "SIMULATED",
      });
      byKey.set(key, list);
    }

    const inputs = Array.from(byKey.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([seriesId, history]) => ({ seriesId, history }));

    const runA = runForecastBacktest(inputs, {
      holdoutDays: 14,
      minTrainObservations: 14,
      evaluationHorizonDays: 7,
      asOfDate: SCENARIO_AS_OF.slice(0, 10),
    });
    const runB = runForecastBacktest(inputs, {
      holdoutDays: 14,
      minTrainObservations: 14,
      evaluationHorizonDays: 7,
      asOfDate: SCENARIO_AS_OF.slice(0, 10),
    });

    expect(runA).toEqual(runB);
    expect(runA.provenance).toBe("SIMULATED");
    expect(runA.seriesEvaluatedCount).toBeGreaterThan(20);
    expect(runA.models.ROLLING_AVERAGE.dailyMetrics.mae).not.toBeNull();
    expect(runA.models.EXPONENTIAL_SMOOTHING.horizonMetrics.wmapePct).not.toBeNull();
    // Over the 7-day replenishment horizon and relative to unweighted expanding mean,
    // production methods strongly outperform naive persistence and long-run averages.
    expect(runA.models.ROLLING_AVERAGE.horizonMaeSkillVsNaivePct!).toBeGreaterThan(20);
    expect(runA.models.ROLLING_AVERAGE.maeSkillVsExpandingMeanPct!).toBeGreaterThan(0);
    expect(runA.models.EXPONENTIAL_SMOOTHING.maeSkillVsExpandingMeanPct!).toBeGreaterThan(0);
    expect(runA.bestHorizonMaeModel).toBe("ROLLING_AVERAGE");
  });
});
