import {
  extractFacilityDateFromTimestamp,
  runForecastBacktest,
  type BacktestSeriesInput,
  type DailyConsumptionObservation,
} from "../src/domain/forecasting";
import { buildSyntheticDataset } from "./seed/dataset";
import { SCENARIO_AS_OF } from "./seed/ids";

function buildSeriesFromSeed(): BacktestSeriesInput[] {
  const dataset = buildSyntheticDataset({ scenarioAsOf: SCENARIO_AS_OF });
  const facilityById = new Map(dataset.facilities.map((f) => [f.id, f]));
  const medicineById = new Map(dataset.medicines.map((m) => [m.id, m]));

  const grouped = new Map<
    string,
    { label: string; obsMap: Map<string, number> }
  >();

  for (const rec of dataset.consumptionRecords) {
    const facility = facilityById.get(rec.facilityId);
    const medicine = medicineById.get(rec.medicineId);
    if (!facility || !medicine) continue;

    const date = extractFacilityDateFromTimestamp(
      rec.consumedOn.toISOString(),
      facility.timezone,
    );
    const seriesId = `${rec.facilityId}:${rec.medicineId}`;
    let entry = grouped.get(seriesId);
    if (!entry) {
      entry = {
        label: `${facility.code} | ${medicine.canonicalCode} (${medicine.genericName})`,
        obsMap: new Map<string, number>(),
      };
      grouped.set(seriesId, entry);
    }
    entry.obsMap.set(date, (entry.obsMap.get(date) ?? 0) + rec.quantity);
  }

  return Array.from(grouped.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([seriesId, entry]) => {
      const history: DailyConsumptionObservation[] = Array.from(
        entry.obsMap.entries(),
      )
        .sort(([d1], [d2]) => d1.localeCompare(d2))
        .map(([date, quantityConsumed]) => ({
          date,
          quantityConsumed,
          provenance: "SIMULATED" as const,
        }));
      return {
        seriesId,
        label: entry.label,
        history,
      };
    });
}

function classifyRegime(history: readonly DailyConsumptionObservation[]): "SHIFTED_OR_SURGE" | "STATIONARY_OR_PERIODIC" {
  const valid = history
    .filter((o): o is { date: string; quantityConsumed: number } => o.quantityConsumed !== null)
    .map((o) => o.quantityConsumed);
  if (valid.length < 21) return "STATIONARY_OR_PERIODIC";
  const split = Math.floor(valid.length * 0.65);
  const early = valid.slice(0, split);
  const late = valid.slice(split);
  const earlyMean = early.reduce((s, v) => s + v, 0) / early.length;
  const lateMean = late.reduce((s, v) => s + v, 0) / late.length;
  const ratio = earlyMean > 0 ? lateMean / earlyMean : 1;
  return ratio >= 1.35 || ratio <= 0.7 ? "SHIFTED_OR_SURGE" : "STATIONARY_OR_PERIODIC";
}

function main() {
  const asOfDate = SCENARIO_AS_OF.slice(0, 10);
  const allSeries = buildSeriesFromSeed();

  const operational14dHoldout = runForecastBacktest(allSeries, {
    holdoutDays: 14,
    minTrainObservations: 14,
    evaluationHorizonDays: 7,
    stepDays: 1,
    rollingWindowDays: 7,
    smoothingAlpha: 0.3,
    smoothingInitWindow: 3,
    asOfDate,
  });

  const nextDay28dHoldout = runForecastBacktest(allSeries, {
    holdoutDays: 28,
    minTrainObservations: 14,
    evaluationHorizonDays: 1,
    stepDays: 1,
    rollingWindowDays: 7,
    smoothingAlpha: 0.3,
    smoothingInitWindow: 3,
    asOfDate,
  });

  const surgedSeries = allSeries.filter(
    (s) => classifyRegime(s.history) === "SHIFTED_OR_SURGE",
  );
  const stationarySeries = allSeries.filter(
    (s) => classifyRegime(s.history) === "STATIONARY_OR_PERIODIC",
  );

  const surgedHoldout = runForecastBacktest(surgedSeries, {
    holdoutDays: 14,
    minTrainObservations: 14,
    evaluationHorizonDays: 7,
    stepDays: 1,
    rollingWindowDays: 7,
    smoothingAlpha: 0.3,
    asOfDate,
  });

  const stationaryHoldout = runForecastBacktest(stationarySeries, {
    holdoutDays: 14,
    minTrainObservations: 14,
    evaluationHorizonDays: 7,
    stepDays: 1,
    rollingWindowDays: 7,
    smoothingAlpha: 0.3,
    asOfDate,
  });

  const output = {
    datasetProvenance: "SIMULATED",
    scenarioAsOf: SCENARIO_AS_OF,
    totalSyntheticSeries: allSeries.length,
    operationalHoldout14dHorizon7d: {
      ...operational14dHoldout,
      perSeriesCount: operational14dHoldout.perSeries.length,
      perSeries: undefined,
    },
    nextDayStepHoldout28dHorizon1d: {
      ...nextDay28dHoldout,
      perSeries: undefined,
    },
    regimeBreakdown14dHorizon7d: {
      shiftedOrSurge: {
        seriesCount: surgedSeries.length,
        evaluated: surgedHoldout.seriesEvaluatedCount,
        models: surgedHoldout.models,
      },
      stationaryOrPeriodic: {
        seriesCount: stationarySeries.length,
        evaluated: stationaryHoldout.seriesEvaluatedCount,
        models: stationaryHoldout.models,
      },
    },
  };

  console.log(JSON.stringify(output, null, 2));
}

main();
