/**
 * MediBridge — Phase 3C: Transportation Cost Intelligence
 * Decimal-safe integer minor-unit arithmetic and currency formatting utilities.
 */

import type { CurrencyCode } from "./types";

const ISO_4217_REGEX = /^[A-Z]{3}$/;

export function isValidCurrencyCode(value: unknown): value is CurrencyCode {
  return typeof value === "string" && ISO_4217_REGEX.test(value);
}

export function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function isSafeIntegerMinorUnit(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value);
}

/**
 * Deterministic half-away-from-zero rounding to the nearest integer minor unit.
 * Uses a tiny epsilon guard (1e-9) to avoid IEEE-754 representation artefacts
 * such as `1.005 * 100 === 100.49999999999999`.
 */
export function roundToMinorUnit(value: number): number {
  if (!Number.isFinite(value))
    throw new RangeError("Minor-unit amount must be finite.");
  const sign = value < 0 ? -1 : 1;
  const abs = Math.abs(value);
  const whole = Math.floor(abs);
  const rounded = whole + (abs - whole + 1e-9 >= 0.5 ? 1 : 0);
  if (!Number.isSafeInteger(rounded))
    throw new RangeError("Minor-unit amount exceeds safe integer precision.");
  return sign * rounded;
}

/**
 * Round a floating-point metric (e.g. percentage or exact unit cost) to `decimals` places.
 */
export function roundDecimal(value: number, decimals = 2): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  const factor = 10 ** decimals;
  const rounded = Math.round((value + Number.EPSILON) * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Resolve decimal precision for a given ISO-4217 currency code.
 * Defaults to 2 minor-unit decimals for standard currencies when not listed.
 */
export function getCurrencyMinorUnitDecimals(
  currency: CurrencyCode | null,
  precisionMap: Readonly<Record<string, number>>,
): number {
  if (!currency) {
    return 2;
  }
  const configured = precisionMap[currency];
  return typeof configured === "number" &&
    Number.isInteger(configured) &&
    configured >= 0
    ? configured
    : 2;
}

/**
 * Format an integer minor-unit amount into a deterministic major-unit string
 * (e.g. `15050` in `INR` with 2 decimals -> `"INR 150.50"`).
 */
export function formatMinorUnits(
  amountMinor: number,
  currency: CurrencyCode,
  minorUnitDecimals: number,
): string {
  const isNegative = amountMinor < 0;
  const absMinor = Math.abs(amountMinor);
  const signPrefix = isNegative ? "-" : "";

  if (minorUnitDecimals === 0) {
    return `${currency} ${signPrefix}${absMinor}`;
  }

  const divisor = 10 ** minorUnitDecimals;
  const major = Math.floor(absMinor / divisor);
  const minor = absMinor % divisor;
  const paddedMinor = String(minor).padStart(minorUnitDecimals, "0");

  return `${currency} ${signPrefix}${major}.${paddedMinor}`;
}
