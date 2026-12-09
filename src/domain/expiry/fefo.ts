import type { BatchEligibilityResult } from "./types";

function compareOptionalTimestampAsc(
  a?: string | null,
  b?: string | null,
): number {
  if (a && b) {
    const tsA = Date.parse(a);
    const tsB = Date.parse(b);
    if (!Number.isNaN(tsA) && !Number.isNaN(tsB) && tsA !== tsB) {
      return tsA - tsB;
    }
    const lex = a.localeCompare(b);
    if (lex !== 0) return lex;
  } else if (a && !b) {
    return -1;
  } else if (!a && b) {
    return 1;
  }
  return 0;
}

export function compareBatchesFEFO(
  a: { id: string; expiryDate: string; receivedAt?: string | null },
  b: { id: string; expiryDate: string; receivedAt?: string | null },
): number {
  const expiryDiff = a.expiryDate.localeCompare(b.expiryDate);
  if (expiryDiff !== 0) return expiryDiff;
  const receivedDiff = compareOptionalTimestampAsc(a.receivedAt, b.receivedAt);
  return receivedDiff || a.id.localeCompare(b.id);
}

export function sortEligibleBatchesFEFO(
  eligibleResults: readonly BatchEligibilityResult[],
): readonly BatchEligibilityResult[] {
  return [...eligibleResults].sort((a, b) => compareBatchesFEFO(a.batch, b.batch));
}
