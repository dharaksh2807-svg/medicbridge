import { describe, expect, it } from "vitest";
import { makeBaseBundle, SCENARIO_AS_OF } from "../fixtures/explanation-bundle";
import { renderDeterministicExplanation } from "@/domain/explanations";
import { readCachedExplanation } from "@/server/services/explanation-cache";

const bundle = makeBaseBundle();
const output = renderDeterministicExplanation(bundle, { asOf: SCENARIO_AS_OF });
const now = Date.parse("2026-12-09T00:00:00Z");
const facts = {
  factBundleHash: "current",
  visibilityScope: "facility-a",
  output,
};
const read = (value: unknown, age = 0) =>
  readCachedExplanation(value, {
    bundle,
    expectedHash: "current",
    scopeTag: "facility-a",
    createdAt: new Date(now - age),
    nowMs: now,
  });

describe("persisted explanation cache boundaries and failure recovery", () => {
  it("reuses schema-valid successful output after authorization and fact/scope matching", () => {
    expect(read(facts)).toEqual(facts);
    expect(read({ ...facts, visibilityScope: "facility-b" })).toBeNull();
    expect(read({ ...facts, factBundleHash: "stale" })).toBeNull();
  });
  it.each([
    null,
    [],
    {},
    { ...facts, output: { summary: "partial" } },
    { ...facts, output: { ...output, keyFactors: [false] } },
  ])("regenerates malformed or historical incomplete stored JSON", (value) => {
    expect(read(value)).toBeNull();
  });
  it("retains transient fallback briefly, then retries using real elapsed time instead of frozen scenario time", () => {
    const failed = {
      ...facts,
      output: {
        ...output,
        fallbackUsed: true,
        fallbackReason: "LLM_PROVIDER_ERROR:timeout",
        provider: "DETERMINISTIC_FALLBACK",
      },
    };
    expect(read(failed, 29999)).toEqual(failed);
    expect(read(failed, 30000)).toBeNull();
    expect(read(failed, -1)).toBeNull();
  });
  it("rejects cached model narratives with forged citations or mismatched entity identity", () => {
    expect(
      read({
        ...facts,
        output: {
          ...output,
          provider: "GEMINI_API",
          modelId: "gemini-3.1-flash-lite",
          citedFactKeys: ["__proto__"],
        },
      }),
    ).toBeNull();
    expect(
      read({
        ...facts,
        output: {
          ...output,
          recommendationId: "00000000-0000-4000-8000-000000000001",
        },
      }),
    ).toBeNull();
  });
});
