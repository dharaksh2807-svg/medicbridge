/**
 * MediBridge — Phase 4F: What-If Simulation Engine Orchestrator.
 *
 * Executes isolated, deterministic scenario simulations without ever mutating
 * production inventory or calling operational mutation services.
 */

import { compareSimulationStates } from "./comparison";
import { evaluateSimulationWorld } from "./evaluators";
import { applyScenariosToSnapshot } from "./scenarios";
import {
  cloneSimulationSnapshot,
  deterministicHashHex,
  resolveAsOfFacilityDate,
} from "./state-isolation";
import {
  SIMULATION_RESULT_LABEL,
  type SimulationInputRecord,
  type SimulationMetadata,
  type SimulationResultRecord,
  type SimulationRunRequest,
  type SimulationRunResult,
  type SimulationStore,
} from "./types";

const BASE_SIMULATION_ASSUMPTIONS: readonly string[] = [
  "SIMULATED: All scenario calculations execute on an isolated deep-cloned hypothetical snapshot; production inventory balances and ledgers are never mutated.",
  "Projected stock and stockout risk use MediBridge's deterministic Forecasting & Stockout Engine with fixed injected asOf clock.",
  "Unreceived inbound supply is never counted as on-hand stock and is credited only on confirmed expected arrival dates.",
  "Simulated procurement costs and transport costs use configured synthetic INR rate cards (provenance='SIMULATED') unless a verified quote is explicitly supplied.",
];

/**
 * Runs a deterministic what-if simulation against an isolated clone of
 * `request.baselineSnapshot`.
 *
 * When a `store` is supplied, the simulation inputs (`SimulationInputRecord`)
 * and simulation results (`SimulationResultRecord`) are persisted separately.
 */
export function runWhatIfSimulation(
  request: SimulationRunRequest,
  store?: SimulationStore,
): SimulationRunResult {
  if (!request.name || request.name.trim().length === 0) {
    throw new Error("Simulation request requires a non-empty name.");
  }
  if (!request.scenarios || request.scenarios.length === 0) {
    throw new Error(
      "Simulation request requires at least one what-if scenario.",
    );
  }

  // Validate clock early
  resolveAsOfFacilityDate(
    request.baselineSnapshot.asOf,
    request.baselineSnapshot.asOfFacilityDate,
  );

  // 1. Deep-clone baseline snapshot so caller's production snapshot is untouched
  const isolatedBaselineSnapshot = cloneSimulationSnapshot(
    request.baselineSnapshot,
  );

  // Deterministic runId when omitted
  const scenarioTypes = request.scenarios.map((s) => s.type);
  const runId =
    request.runId ??
    `sim-${deterministicHashHex(
      JSON.stringify({
        name: request.name,
        asOf: isolatedBaselineSnapshot.asOf,
        scenarios: request.scenarios,
      }),
    )}`;

  // 2. Store simulation inputs separately BEFORE running scenario mutations
  if (store) {
    const inputRecord: SimulationInputRecord = {
      runId,
      name: request.name,
      scenarioTypes,
      createdById: request.createdById ?? null,
      createdAt: isolatedBaselineSnapshot.asOf,
      isSimulated: true,
      provenance: "SIMULATED",
      label: SIMULATION_RESULT_LABEL,
      baselineSnapshot: isolatedBaselineSnapshot,
      scenarios: request.scenarios,
    };
    store.saveInput(inputRecord);
  }

  // 3. Evaluate baseline state
  const baselineEvaluation = evaluateSimulationWorld(
    isolatedBaselineSnapshot,
    "BASELINE_SNAPSHOT",
  );

  // 4. Apply hypothetical scenarios to a fresh isolated clone
  const {
    snapshot: hypotheticalSnapshot,
    appliedMutations,
    assumptions: scenarioAssumptions,
  } = applyScenariosToSnapshot(isolatedBaselineSnapshot, request.scenarios);

  // 5. Evaluate hypothetical simulated state
  const simulatedEvaluation = evaluateSimulationWorld(
    hypotheticalSnapshot,
    "SIMULATED",
  );

  // 6. Compare before vs. after
  const comparison = compareSimulationStates(
    baselineEvaluation,
    simulatedEvaluation,
  );

  const metadata: SimulationMetadata = {
    isSimulated: true,
    provenance: "SIMULATED",
    label: SIMULATION_RESULT_LABEL,
    mutatesProductionInventory: false,
    simulatedAt: isolatedBaselineSnapshot.asOf,
    scenarioTypes,
  };

  const result: SimulationRunResult = {
    runId,
    name: request.name,
    status: "COMPLETED",
    metadata,
    scenarios: request.scenarios,
    appliedMutations,
    baseline: baselineEvaluation,
    simulated: simulatedEvaluation,
    comparison,
    assumptions: [...BASE_SIMULATION_ASSUMPTIONS, ...scenarioAssumptions],
  };

  // 7. Store simulation results separately from inputs
  if (store) {
    const resultRecord: SimulationResultRecord = {
      runId,
      name: request.name,
      scenarioTypes,
      status: "COMPLETED",
      createdAt: isolatedBaselineSnapshot.asOf,
      isSimulated: true,
      provenance: "SIMULATED",
      label: SIMULATION_RESULT_LABEL,
      result,
    };
    store.saveResult(resultRecord);
  }

  return result;
}
