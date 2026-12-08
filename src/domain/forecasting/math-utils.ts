/**
 * Deterministic numeric and statistical helpers for pure forecasting modules.
 */

export function roundTo(value: number, decimals = 4): number {
  if (!Number.isFinite(value)) {
    throw new Error(`Cannot round non-finite number: ${value}`);
  }
  const factor = Math.pow(10, decimals);
  const rounded =
    Math.round((value + Number.EPSILON * Math.sign(value)) * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function assertFiniteNumber(value: number, fieldName: string): void {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`${fieldName} must be a finite number.`);
  }
}

export function assertNonNegative(value: number, fieldName: string): void {
  assertFiniteNumber(value, fieldName);
  if (value < 0) {
    throw new Error(`${fieldName} must be non-negative, received ${value}.`);
  }
}

export function assertPositiveInteger(value: number, fieldName: string): void {
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(
      `${fieldName} must be a positive integer, received ${value}.`,
    );
  }
}

export function calculateMean(values: readonly number[]): number {
  if (values.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < values.length; i += 1) {
    sum += values[i];
  }
  return sum / values.length;
}

export function calculateSampleStdDev(values: readonly number[]): number | null {
  if (values.length < 2) return null;
  const mean = calculateMean(values);
  let sumSq = 0;
  for (let i = 0; i < values.length; i += 1) {
    const diff = values[i] - mean;
    sumSq += diff * diff;
  }
  return Math.sqrt(sumSq / (values.length - 1));
}

export function calculateMedian(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}
