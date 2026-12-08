/**
 * Pure UTC ISO date & timestamp helpers for deterministic forecasting.
 * Never reads wall-clock `new Date()` implicitly; always operates on explicit inputs.
 */

import type { ISODateTime } from "@/contracts/dto";
import type { ForecastingClock, ISODate } from "./types";

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const MS_PER_DAY = 86_400_000;
// Cache formatting machinery only. Inventory and projection results are always fresh.
const facilityDateFormatters = new Map<string, Intl.DateTimeFormat>();

export function parseIsoDateUtc(dateStr: ISODate): number {
  if (!ISO_DATE_REGEX.test(dateStr)) {
    throw new Error(`Invalid ISO date "${dateStr}". Expected YYYY-MM-DD.`);
  }
  const [yStr, mStr, dStr] = dateStr.split("-");
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);
  const utcMs = Date.UTC(year, month - 1, day);
  const check = new Date(utcMs);

  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() + 1 !== month ||
    check.getUTCDate() !== day
  ) {
    throw new Error(`Calendar date "${dateStr}" does not exist.`);
  }
  return utcMs;
}

export function formatUtcMsToIsoDate(utcMs: number): ISODate {
  const d = new Date(utcMs);
  const y = String(d.getUTCFullYear()).padStart(4, "0");
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function isoDateToUtcStartOfDay(dateStr: ISODate): ISODateTime {
  const utcMs = parseIsoDateUtc(dateStr);
  return new Date(utcMs).toISOString();
}

export function extractIsoDateFromTimestamp(timestamp: ISODateTime): ISODate {
  const parsed = Date.parse(timestamp);
  if (!Number.isFinite(parsed)) {
    throw new Error(`Invalid ISO timestamp "${timestamp}".`);
  }
  return formatUtcMsToIsoDate(parsed);
}

/** Calendar date for batch DATE comparisons in the facility's configured timezone. */
export function extractFacilityDateFromTimestamp(
  timestamp: ISODateTime,
  timezone: string = "UTC",
): ISODate {
  extractIsoDateFromTimestamp(timestamp);
  let formatter = facilityDateFormatters.get(timezone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    if (facilityDateFormatters.size >= 32)
      facilityDateFormatters.delete(
        facilityDateFormatters.keys().next().value!,
      );
    facilityDateFormatters.set(timezone, formatter);
  }
  return formatter.format(new Date(timestamp));
}

export function resolveAsOfTimestamp(
  asOf?: ISODateTime,
  clock?: ForecastingClock,
): ISODateTime {
  if (asOf !== undefined) {
    const ms = Date.parse(asOf);
    if (!Number.isFinite(ms)) {
      throw new Error(`Invalid asOf timestamp "${asOf}".`);
    }
    return new Date(ms).toISOString();
  }
  if (clock !== undefined) {
    const ms = clock.now().getTime();
    if (!Number.isFinite(ms)) {
      throw new Error("Injected clock returned an invalid Date.");
    }
    return new Date(ms).toISOString();
  }
  throw new Error(
    "Deterministic forecasting requires an explicit `asOf` timestamp or injected `clock`.",
  );
}

export function addDaysIsoDate(dateStr: ISODate, days: number): ISODate {
  if (!Number.isInteger(days)) {
    throw new Error(`days must be an integer, received ${days}.`);
  }
  return formatUtcMsToIsoDate(parseIsoDateUtc(dateStr) + days * MS_PER_DAY);
}

export function addDaysIsoTimestamp(
  timestamp: ISODateTime,
  days: number,
): ISODateTime {
  if (!Number.isInteger(days)) {
    throw new Error(`days must be an integer, received ${days}.`);
  }
  const ms = Date.parse(timestamp);
  if (!Number.isFinite(ms)) {
    throw new Error(`Invalid ISO timestamp "${timestamp}".`);
  }
  return new Date(ms + days * MS_PER_DAY).toISOString();
}

export function diffDaysIsoDate(startDate: ISODate, endDate: ISODate): number {
  return Math.round(
    (parseIsoDateUtc(endDate) - parseIsoDateUtc(startDate)) / MS_PER_DAY,
  );
}
