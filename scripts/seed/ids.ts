import { createHash } from "node:crypto";

export const SEED_VERSION = "medibridge-synthetic-engine-v1";
export const FOUNDATION_SEED_VERSION = "medibridge-foundation-v1";
export const ADDITIVE_SEED_VERSION = "medibridge-synthetic-additive-v1";
export const SCENARIO_AS_OF = "2026-12-06T00:00:00.000Z";
export const DEMO_CURRENCY = "INR";
export const DEMO_TIMEZONE = "Asia/Kolkata";
export const SYNTHETIC_LABEL = "SYNTHETIC_DEMO_DATA";

/**
 * Generates a deterministic RFC-4122 UUIDv4-shaped identifier from a stable label.
 * Identical inputs always yield the exact same UUID across resets and test runs.
 */
export function seedUuid(label: string): string {
  const hex = createHash("sha256")
    .update(`${SEED_VERSION}:${label}`)
    .digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/**
 * Returns a UTC Date at `offsetDays` relative to `asOf`, normalized to UTC midnight
 * when `dateOnly` is true (matching PostgreSQL `@db.Date` semantics).
 */
export function utcDay(
  asOf: Date,
  offsetDays: number,
  dateOnly = false,
): Date {
  const ms = asOf.getTime() + offsetDays * 86_400_000;
  const d = new Date(ms);
  if (dateOnly) {
    return new Date(
      Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()),
    );
  }
  return d;
}

/**
 * Formats a UTC Date as `YYYY-MM-DD`.
 */
export function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Adds minutes to a Date and returns a new UTC Date instance.
 */
export function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60_000);
}
