import { z } from "zod";
import {
  explanationOutputSchema,
  type ExplanationFactBundle,
} from "@/contracts/explanations";
import { verifyLlmExplanation } from "@/domain/explanations/verifier";

const cachedFactsSchema = z
  .object({
    factBundleHash: z.string(),
    visibilityScope: z.string(),
    output: explanationOutputSchema,
  })
  .catchall(z.unknown());

/** Failed provider results have a short cooldown, measured with the operational clock. */
export function readCachedExplanation(
  facts: unknown,
  context: {
    bundle: ExplanationFactBundle;
    expectedHash: string;
    scopeTag: string;
    createdAt: Date;
    nowMs: number;
  },
) {
  const parsed = cachedFactsSchema.safeParse(facts);
  if (!parsed.success) return null;
  const cached = parsed.data;
  if (
    cached.factBundleHash !== context.expectedHash ||
    cached.visibilityScope !== context.scopeTag
  )
    return null;
  const output = cached.output;
  if (
    output.recommendationId !== context.bundle.recommendationId ||
    output.explanationType !== context.bundle.explanationType
  )
    return null;
  const age = context.nowMs - context.createdAt.getTime();
  if (
    output.fallbackUsed &&
    (!Number.isFinite(age) || age < 0 || age >= 30_000)
  )
    return null;
  if (
    output.provider === "GEMINI_API" &&
    !verifyLlmExplanation(context.bundle, output).ok
  )
    return null;
  return cached;
}
