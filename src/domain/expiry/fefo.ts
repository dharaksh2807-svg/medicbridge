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

export function sortEligibleBatchesFEFO(
  eligibleResults: readonly BatchEligibilityResult[],
): readonly BatchEligibilityResult[] {
  return [...eligibleResults].sort((a, b) => {
    const expiryDiff = a.batch.expiryDate.localeCompare(b.batch.expiryDate);
    if (expiryDiff !== 0) return expiryDiff;

    const receivedDiff = compareOptionalTimestampAsc(
      a.batch.receivedAt,
      b.batch.receivedAt,
    );
    if (receivedDiff !== 0) return receivedDiff;

    return a.batch.id.localeCompare(b.batch.id);
  });
}
