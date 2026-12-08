/**
 * MediBridge — Phase 3B: Transportation Time Intelligence
 * Pure deterministic timestamp validation and minute arithmetic utilities.
 *
 * Never calls `Date.now()` or `new Date()` without an explicit injected value.
 */

import type { ISODateTime } from "@/contracts/dto";
import type { TransportClock } from "./types";

export const MS_PER_MINUTE = 60_000;

/**
 * Strict ISO-8601 UTC / offset datetime pattern:
 * YYYY-MM-DDTHH:mm(:ss(.sss)?)?(Z|±HH:MM)
 */
const STRICT_ISO_DATETIME_REGEX =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(Z|[+-]\d{2}:\d{2})$/;

export interface ParsedTimestamp {
  readonly valid: true;
  readonly epochMs: number;
  readonly iso: ISODateTime;
}

export interface InvalidTimestamp {
  readonly valid: false;
  readonly raw: unknown;
  readonly reason: string;
}

export type TimestampParseResult = ParsedTimestamp | InvalidTimestamp;

/**
 * Deterministically rounds a numeric value to a fixed number of decimal places
 * to avoid IEEE-754 floating-point drift (e.g. 0.1 + 0.2 = 0.30000000000000004).
 */
export function roundTo(value: number, decimals = 2): number {
  const factor = 10 ** decimals;
  const rounded = Math.round((value + Number.EPSILON) * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Parses and strictly validates an ISO-8601 timestamp string or Date instance.
 * Rejects:
 * - Missing timezone designators (prevents host-local timezone drift)
 * - Impossible calendar dates (e.g. 2026-02-30) that JS `Date` silently rolls over
 * - Invalid hours/minutes/seconds or offset bounds
 * - `Invalid Date` instances or non-string/non-Date values
 */
export function parseStrictTimestamp(value: unknown): TimestampParseResult {
  if (value instanceof Date) {
    const ms = value.getTime();
    if (!Number.isFinite(ms)) {
      return {
        valid: false,
        raw: value,
        reason: "Date object has an invalid (NaN) time value.",
      };
    }
    return {
      valid: true,
      epochMs: ms,
      iso: new Date(ms).toISOString(),
    };
  }

  if (typeof value !== "string") {
    return {
      valid: false,
      raw: value,
      reason: "Timestamp must be an ISO-8601 string or valid Date instance.",
    };
  }

  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return {
      valid: false,
      raw: value,
      reason: "Timestamp string is empty.",
    };
  }

  const match = STRICT_ISO_DATETIME_REGEX.exec(trimmed);
  if (!match) {
    return {
      valid: false,
      raw: value,
      reason:
        "Timestamp must be a valid ISO-8601 datetime with explicit timezone (e.g. 2026-12-06T08:00:00.000Z).",
    };
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = match[6] !== undefined ? Number(match[6]) : 0;
  const tz = match[8];

  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    return {
      valid: false,
      raw: value,
      reason: "Timestamp contains out-of-range calendar or clock fields.",
    };
  }

  // Catch silent calendar rollover (e.g. Feb 30 -> Mar 2, Apr 31 -> May 1)
  const calendarCheck = new Date(Date.UTC(year, month - 1, day));
  if (
    calendarCheck.getUTCFullYear() !== year ||
    calendarCheck.getUTCMonth() + 1 !== month ||
    calendarCheck.getUTCDate() !== day
  ) {
    return {
      valid: false,
      raw: value,
      reason: `Calendar date ${match[1]}-${match[2]}-${match[3]} does not exist.`,
    };
  }

  if (tz !== "Z") {
    const offsetHours = Number(tz.slice(1, 3));
    const offsetMinutes = Number(tz.slice(4, 6));
    if (offsetHours > 23 || offsetMinutes > 59) {
      return {
        valid: false,
        raw: value,
        reason: `Timezone offset ${tz} is out of range.`,
      };
    }
  }

  const epochMs = Date.parse(trimmed);
  if (!Number.isFinite(epochMs)) {
    return {
      valid: false,
      raw: value,
      reason: "Timestamp failed ISO-8601 parsing.",
    };
  }

  return {
    valid: true,
    epochMs,
    iso: new Date(epochMs).toISOString(),
  };
}

/**
 * Resolves the injected evaluation clock (`asOf` or `clock.now()`).
 * Never falls back to wall-clock `Date.now()`.
 */
export function resolveInjectedAsOf(
  asOf?: string | Date,
  clock?: TransportClock,
): TimestampParseResult {
  if (asOf !== undefined) {
    return parseStrictTimestamp(asOf);
  }
  if (clock !== undefined) {
    return parseStrictTimestamp(clock.now());
  }
  return {
    valid: false,
    raw: undefined,
    reason:
      "An injected `asOf` timestamp or `clock` is required for deterministic evaluation.",
  };
}

/** Adds signed minutes to an epoch millisecond timestamp and returns ISO-8601 UTC. */
export function addMinutesToEpoch(
  epochMs: number,
  minutes: number,
): ISODateTime | null {
  if (!Number.isFinite(epochMs) || !Number.isFinite(minutes)) {
    return null;
  }
  const targetMs = Math.round(epochMs + minutes * MS_PER_MINUTE);
  if (!Number.isFinite(targetMs)) {
    return null;
  }
  const target = new Date(targetMs);
  return Number.isFinite(target.getTime()) ? target.toISOString() : null;
}

/** Returns `(laterEpochMs - earlierEpochMs)` in minutes, deterministically rounded. */
export function diffMinutes(
  laterEpochMs: number,
  earlierEpochMs: number,
): number {
  return roundTo((laterEpochMs - earlierEpochMs) / MS_PER_MINUTE, 2);
}

/** Validates whether a duration value is a non-negative finite number. */
export function isValidNonNegativeDuration(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}
