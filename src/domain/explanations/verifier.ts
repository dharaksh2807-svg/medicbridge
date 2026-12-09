import type {
  ExplanationFactBundle,
  ExplanationOutput,
} from "@/contracts/explanations";
import type { VerificationResult } from "./types";

const CLINICAL_ADVICE_PATTERNS: readonly RegExp[] = [
  /\b(prescribe|prescribing|dosage|dose adjustment|administer to patient)\b/i,
  /\b(switch patients? to|therapeutic substitute|alternative drug for treatment)\b/i,
  /\b(patient (mortality|survival|prognosis|outcome))\b/i,
  /\b(treat (the )?patients? with)\b/i,
];

const UNAUTHORIZED_APPROVAL_PATTERNS: readonly RegExp[] = [
  /\b(i have approved|transfer (is now |has been )?approved|automatically approved)\b/i,
  /\b(stock (has been |is now )?reserved|order (has been )?automatically placed)\b/i,
  /\b(transfer (is now |has been )?dispatched by ai)\b/i,
];

function collectAuthorizedNumbers(obj: unknown, allowed: Set<string>): void {
  if (typeof obj === "number" && Number.isFinite(obj)) {
    allowed.add(String(obj));
    allowed.add(String(Math.abs(obj)));
    allowed.add(obj.toFixed(2));
    allowed.add(Math.abs(obj).toFixed(2));
    allowed.add(String(Math.round(obj)));
    allowed.add(String(Math.abs(Math.round(obj))));
    if (Number.isInteger(obj)) {
      const major = obj / 100;
      allowed.add(major.toFixed(2));
      allowed.add(String(major));
      allowed.add(Math.abs(major).toFixed(2));
      allowed.add(String(Math.abs(major)));
    }
    return;
  }
  if (typeof obj === "string") {
    // Preserve leading-zero date/time parts when an ISO timestamp is rendered for people.
    if (/^\d{4}-\d{2}-\d{2}(?:T|$)/.test(obj)) {
      for (const part of obj.match(/\d+(?:\.\d+)?/g) ?? []) {
        allowed.add(part);
        allowed.add(String(Number(part)));
      }
    }
    for (const match of obj.matchAll(/\b\d+(?:\.\d+)?\b/g)) {
      allowed.add(match[0]);
    }
    return;
  }
  if (Array.isArray(obj)) {
    for (const item of obj) collectAuthorizedNumbers(item, allowed);
    return;
  }
  if (obj && typeof obj === "object") {
    for (const val of Object.values(obj))
      collectAuthorizedNumbers(val, allowed);
  }
}

function hasPath(obj: unknown, path: string): boolean {
  const parts = path.split(".");
  let current: unknown = obj;
  for (const part of parts) {
    if (current === null || typeof current !== "object" || !Object.hasOwn(current, part)) {
      return false;
    }
    current = (current as Record<string, unknown>)[part];
  }
  return true;
}

export function verifyLlmExplanation(
  bundle: ExplanationFactBundle,
  candidate: ExplanationOutput,
): VerificationResult {
  const violations: string[] = [];
  const fullText = [
    candidate.headline,
    candidate.summary,
    ...candidate.keyFactors,
    ...candidate.constraintsSummary.passed,
    ...candidate.constraintsSummary.failed,
    ...candidate.uncertaintyDisclosures,
    candidate.recommendedNextAction,
  ].join("\n");

  for (const pattern of CLINICAL_ADVICE_PATTERNS) {
    if (pattern.test(fullText)) {
      violations.push(`CLINICAL_ADVICE_DETECTED:${pattern.source}`);
    }
  }

  for (const pattern of UNAUTHORIZED_APPROVAL_PATTERNS) {
    if (pattern.test(fullText)) {
      violations.push(`UNAUTHORIZED_APPROVAL_CLAIM:${pattern.source}`);
    }
  }

  const allowedNumbers = new Set<string>(["0", "1"]);
  collectAuthorizedNumbers(bundle, allowedNumbers);
  for (const match of fullText.matchAll(/\b\d+(?:,\d{3})*(?:\.\d+)?\b/g)) {
    const normalized = match[0].replace(/,/g, "");
    if (!allowedNumbers.has(normalized)) {
      violations.push(`UNGROUNDED_NUMBER:${match[0]}`);
    }
  }

  // Provider prose must preserve the unit as well as the numeric value.
  const allowedCostsMinor = new Set<number>();
  for (const [key, value] of Object.entries(bundle.transportationCost ?? {})) {
    if (key.endsWith("Minor") && typeof value === "number") {
      allowedCostsMinor.add(value);
    }
  }
  const currencyAmounts =
    /(?:\bINR\s*|₹\s*)(\d+(?:,\d{3})*(?:\.\d+)?)|(\d+(?:,\d{3})*(?:\.\d+)?)\s*(?:INR|rupees)\b/gi;
  for (const match of fullText.matchAll(currencyAmounts)) {
    const majorAmount = Number((match[1] ?? match[2]).replace(/,/g, ""));
    if (!allowedCostsMinor.has(Math.round(majorAmount * 100))) {
      violations.push("CURRENCY_UNIT_MISMATCH");
    }
  }

  for (const key of candidate.citedFactKeys) {
    if (!hasPath(bundle, key)) {
      violations.push(`INVALID_CITED_FACT_KEY:${key}`);
    }
  }

  if (
    bundle.uncertaintyAndProvenance.hasSimulatedData &&
    !candidate.uncertaintyDisclosures.some((d) => /simulated/i.test(d))
  ) {
    violations.push("MISSING_SIMULATED_DATA_DISCLOSURE");
  }

  if (
    bundle.stockoutPrediction.dataQuality !== "SUFFICIENT" &&
    !candidate.uncertaintyDisclosures.some((d) =>
      new RegExp(bundle.stockoutPrediction.dataQuality, "i").test(d),
    )
  ) {
    violations.push("MISSING_DATA_QUALITY_DISCLOSURE");
  }

  if (
    bundle.expiryInformation.shelfLifePolicyMissing &&
    !candidate.uncertaintyDisclosures.some((d) =>
      /shelf[- ]life|SHELF_LIFE_POLICY_MISSING/i.test(d),
    )
  ) {
    violations.push("MISSING_SHELF_LIFE_POLICY_DISCLOSURE");
  }

  return violations.length === 0
    ? { ok: true, violations: [] }
    : { ok: false, violations };
}
