/**
 * MediBridge — Phase 4F: What-If Simulation Engine public exports.
 */

export * from "./types";
export {
  addDaysToIsoTimestamp,
  addMinutesToIsoTimestamp,
  cloneSimulationSnapshot,
  computeBatchUsableQuantity,
  deepClone,
  deepFreeze,
  deterministicHashHex,
  diffIsoDatesDays,
  makePairKey,
  makeRouteKey,
  resolveAsOfFacilityDate,
  roundTo,
} from "./state-isolation";
export {
  applyScenariosToSnapshot,
  type ScenarioApplicationResult,
} from "./scenarios";
export { evaluateSimulationWorld } from "./evaluators";
export { compareSimulationStates } from "./comparison";
export {
  InMemorySimulationStore,
  toSimulationRunPersistencePayload,
} from "./store";
export { runWhatIfSimulation } from "./engine";
