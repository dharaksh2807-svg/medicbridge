/**
 * MediBridge — Phase 4F: Isolated Simulation Storage.
 *
 * Stores simulation inputs and simulation results in strictly separate
 * collections, deep-cloned on write and read, completely decoupled from
 * production inventory tables and operational ledgers.
 */

import { deepClone } from "./state-isolation";
import type {
  SimulationInputRecord,
  SimulationResultRecord,
  SimulationRunResult,
  SimulationStore,
} from "./types";

/**
 * Pure in-memory isolated store keeping inputs and results strictly separated.
 */
export class InMemorySimulationStore implements SimulationStore {
  private readonly inputsByRunId = new Map<string, SimulationInputRecord>();
  private readonly resultsByRunId = new Map<string, SimulationResultRecord>();

  saveInput(record: SimulationInputRecord): void {
    this.inputsByRunId.set(record.runId, deepClone(record));
  }

  saveResult(record: SimulationResultRecord): void {
    this.resultsByRunId.set(record.runId, deepClone(record));
  }

  getInput(runId: string): SimulationInputRecord | null {
    const found = this.inputsByRunId.get(runId);
    return found ? deepClone(found) : null;
  }

  getResult(runId: string): SimulationResultRecord | null {
    const found = this.resultsByRunId.get(runId);
    return found ? deepClone(found) : null;
  }

  listRunIds(): string[] {
    const ids = new Set<string>([
      ...this.inputsByRunId.keys(),
      ...this.resultsByRunId.keys(),
    ]);
    return Array.from(ids).sort();
  }

  listInputs(): SimulationInputRecord[] {
    return Array.from(this.inputsByRunId.values())
      .sort((a, b) => (a.runId < b.runId ? -1 : a.runId > b.runId ? 1 : 0))
      .map((r) => deepClone(r));
  }

  listResults(): SimulationResultRecord[] {
    return Array.from(this.resultsByRunId.values())
      .sort((a, b) => (a.runId < b.runId ? -1 : a.runId > b.runId ? 1 : 0))
      .map((r) => deepClone(r));
  }

  clear(): void {
    this.inputsByRunId.clear();
    this.resultsByRunId.clear();
  }
}

/**
 * Serializes separated input and output records into the exact shape expected
 * by Prisma's `SimulationRun` model (`inputSnapshot` and `outputSnapshot` JSON
 * columns kept distinct) without importing Prisma in pure domain code.
 */
export function toSimulationRunPersistencePayload(
  inputRecord: SimulationInputRecord,
  result: SimulationRunResult,
): {
  name: string;
  scenarioType: string;
  inputSnapshot: SimulationInputRecord;
  outputSnapshot: SimulationRunResult;
  status: "COMPLETED";
  createdById: string | null;
} {
  return {
    name: result.name,
    scenarioType: result.metadata.scenarioTypes.join("+"),
    inputSnapshot: deepClone(inputRecord),
    outputSnapshot: deepClone(result),
    status: result.status,
    createdById: inputRecord.createdById,
  };
}
