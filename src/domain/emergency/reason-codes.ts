/**
 * MediBridge — Phase 2H: Emergency Prioritisation Engine
 * Structured reason code builders and deterministic numeric/time helpers.
 */

import type {
  ReasonCategory,
  ReasonCodeId,
  SeverityLevel,
  StructuredReasonCode,
} from "./types";

export function buildReasonCode(
  code: ReasonCodeId,
  category: ReasonCategory,
  severity: SeverityLevel,
  summary: string,
  metrics: Readonly<Record<string, number | string | boolean | null>> = {},
): StructuredReasonCode {
  return {
    code,
    category,
    severity,
    summary,
    metrics,
  };
}

export function roundMetric(value: number, decimals = 4): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

/** Clamps a normalized score into [0, 1] per IMPLEMENTATION_CONTRACT.md §6. */
export function clampUnitScore(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(1, roundMetric(value, 4)));
}

export function parseClockTimestamp(
  value: string | Date,
  fieldName: string,
): Date {
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid timestamp for "${fieldName}": ${String(value)}`);
  }
  return date;
}

export function diffHours(target: Date, asOf: Date): number {
  return roundMetric((target.getTime() - asOf.getTime()) / 3_600_000, 4);
}
