/**
 * MediBridge — Phase 4F: State Isolation & Authoritative Batch Helpers.
 *
 * Guarantees that simulation runs operate exclusively on deep-cloned
 * hypothetical snapshots and NEVER mutate production inventory or caller inputs.
 */

import type { ISODateTime } from "@/contracts/dto";
import type { ISODate } from "@/domain/forecasting";
import type { SimulationBatch, SimulationWorldSnapshot } from "./types";

const MS_PER_DAY = 86_400_000;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Pure JSON-safe deep clone for serializable simulation data structures.
 * Guarantees complete referential isolation from production state.
 */
export function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * Creates a completely isolated, mutable hypothetical clone of a world snapshot.
 */
export function cloneSimulationSnapshot(
  snapshot: SimulationWorldSnapshot,
): SimulationWorldSnapshot {
  return deepClone(snapshot);
}

/**
 * Recursively freezes an object graph (useful in deterministic immutability tests
 * and for sealing stored input/output snapshots).
 */
export function deepFreeze<T>(value: T): Readonly<T> {
  if (value !== null && typeof value === "object") {
    Object.freeze(value);
    for (const prop of Object.values(value as Record<string, unknown>)) {
      if (prop !== null && typeof prop === "object" && !Object.isFrozen(prop)) {
        deepFreeze(prop);
      }
    }
  }
  return value;
}

/**
 * Extracts and validates the YYYY-MM-DD calendar date from an ISO timestamp or date string.
 */
export function resolveAsOfFacilityDate(
  asOf: ISODateTime,
  explicitDate?: ISODate,
): ISODate {
  if (explicitDate !== undefined) {
    if (!ISO_DATE_RE.test(explicitDate)) {
      throw new Error(
        `Invalid asOfFacilityDate (expected YYYY-MM-DD): "${explicitDate}"`,
      );
    }
    return explicitDate;
  }
  const ms = Date.parse(asOf);
  if (!Number.isFinite(ms)) {
    throw new Error(`Invalid ISO timestamp for asOf: "${asOf}"`);
  }
  return new Date(ms).toISOString().slice(0, 10);
}

/**
 * Adds whole calendar days to an ISO timestamp, preserving UTC time-of-day.
 */
export function addDaysToIsoTimestamp(
  isoTimestamp: ISODateTime,
  days: number,
): ISODateTime {
  const ms = Date.parse(isoTimestamp);
  if (!Number.isFinite(ms)) {
    throw new Error(`Invalid ISO timestamp: "${isoTimestamp}"`);
  }
  if (!Number.isFinite(days)) {
    throw new Error(`Invalid day offset: ${days}`);
  }
  return new Date(ms + days * MS_PER_DAY).toISOString();
}

/**
 * Adds minutes to an ISO timestamp.
 */
export function addMinutesToIsoTimestamp(
  isoTimestamp: ISODateTime,
  minutes: number,
): ISODateTime {
  const ms = Date.parse(isoTimestamp);
  if (!Number.isFinite(ms)) {
    throw new Error(`Invalid ISO timestamp: "${isoTimestamp}"`);
  }
  return new Date(ms + minutes * 60_000).toISOString();
}

/**
 * Computes whole calendar days between two YYYY-MM-DD ISO dates (target - base).
 */
export function diffIsoDatesDays(targetDate: ISODate, baseDate: ISODate): number {
  if (!ISO_DATE_RE.test(targetDate)) {
    throw new Error(`Invalid ISO date (YYYY-MM-DD): "${targetDate}"`);
  }
  if (!ISO_DATE_RE.test(baseDate)) {
    throw new Error(`Invalid ISO date (YYYY-MM-DD): "${baseDate}"`);
  }
  const targetMs = Date.parse(`${targetDate}T00:00:00.000Z`);
  const baseMs = Date.parse(`${baseDate}T00:00:00.000Z`);
  return Math.round((targetMs - baseMs) / MS_PER_DAY);
}

/**
 * Authoritative usable batch quantity matching `src/domain/inventory/quantities.ts`
 * and `docs/ALGORITHMS.md` §1 & Phase 0C.2 amendments:
 * - Expired (`expiryDate < asOfFacilityDate`) or non-RELEASED batches have 0 usable quantity.
 * - Blocked buckets (`reserved`, `quarantined`, `expired`) are disjoint subsets of `physical`.
 */
export function computeBatchUsableQuantity(
  batch: Pick<
    SimulationBatch,
    | "physicalQuantity"
    | "reservedQuantity"
    | "quarantinedQuantity"
    | "expiredQuantity"
    | "expiryDate"
    | "qualityStatus"
  >,
  asOfFacilityDate: ISODate,
): number {
  if (!ISO_DATE_RE.test(batch.expiryDate)) {
    throw new Error(`Invalid batch expiryDate: "${batch.expiryDate}"`);
  }
  if (!ISO_DATE_RE.test(asOfFacilityDate)) {
    throw new Error(`Invalid asOfFacilityDate: "${asOfFacilityDate}"`);
  }
  if (batch.qualityStatus !== "RELEASED" || batch.expiryDate < asOfFacilityDate) {
    return 0;
  }
  const usable =
    batch.physicalQuantity -
    batch.reservedQuantity -
    batch.quarantinedQuantity -
    batch.expiredQuantity;
  return Math.max(0, usable);
}

/**
 * Rounds a number deterministically to `decimals` places (avoiding -0).
 */
export function roundTo(value: number, decimals = 2): number {
  if (!Number.isFinite(value)) return value;
  const factor = 10 ** decimals;
  const rounded = Math.round((value + Number.EPSILON) * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Builds canonical composite key for a facility-medicine pair.
 */
export function makePairKey(facilityId: string, medicineId: string): string {
  return `${facilityId}::${medicineId}`;
}

/**
 * Builds canonical directed route key.
 */
export function makeRouteKey(
  originFacilityId: string,
  destinationFacilityId: string,
): string {
  return `${originFacilityId}->${destinationFacilityId}`;
}

/**
 * Deterministic 32-bit FNV-1a hex hash for generating reproducible run IDs
 * without `Math.random()` or `crypto.randomUUID()`.
 */
export function deterministicHashHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}
