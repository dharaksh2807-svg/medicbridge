import { afterEach, describe, expect, it, vi } from "vitest";
import { requestRecommendationExplanation } from "@/components/redistribution/api-client";
import { MOCK_REDISTRIBUTION_RECORDS } from "@/components/redistribution/mock-redistribution-fixtures";
import { renderDeterministicExplanation } from "@/domain/explanations";
import { makeBaseBundle, SCENARIO_AS_OF } from "../fixtures/explanation-bundle";
const record = MOCK_REDISTRIBUTION_RECORDS[0];
const output = () => ({
  ...renderDeterministicExplanation(makeBaseBundle(), { asOf: SCENARIO_AS_OF }),
  recommendationId: record.recommendation.id,
  provider: "GEMINI_API",
  modelId: "gemini-3.1-flash-lite",
  fallbackUsed: false,
  fallbackReason: null,
  text: "Authoritative operational explanation",
  facts: {
    safetyViolations: [],
    output: { citedFactKeys: ["donorFacility.name"] },
  },
});
afterEach(() => vi.restoreAllMocks());
const request = (data: unknown) =>
  requestRecommendationExplanation({
    recommendationId: record.recommendation.id,
    currentRecord: record,
    fetchImpl: vi.fn<typeof fetch>().mockResolvedValue(Response.json({ data })),
  });
describe("AI explanation provenance and display boundary", () => {
  it("labels a complete successful Gemini response as grounded AI and preserves structured evidence", async () => {
    const result = await request(output());
    expect(result.provider).toBe("AI_GROUNDED");
    expect(result.facts).toEqual(output().facts);
    expect(result.text).toBe(output().text);
  });
  it.each([
    { summary: 17 },
    { recommendationId: "00000000-0000-4000-8000-000000000001" },
    { fallbackUsed: true },
  ])(
    "rejects malformed or contradictory Gemini success metadata",
    async (patch) => {
      const result = await request({ ...output(), ...patch });
      expect(result.provider).toBe("UNAVAILABLE");
      expect(result.errorMessage).toBeTruthy();
    },
  );
  it("exposes the safe deterministic fallback and sanitized failure reason", async () => {
    const result = await request({
      ...output(),
      provider: "DETERMINISTIC_FALLBACK",
      modelId: null,
      fallbackUsed: true,
      fallbackReason: "LLM_PROVIDER_ERROR:timeout",
    });
    expect(result.provider).toBe("DETERMINISTIC_TEMPLATE");
    expect(result.errorMessage).toContain("LLM_PROVIDER_ERROR:timeout");
  });
});
