import { afterEach, describe, expect, it, vi } from "vitest";
import { makeBaseBundle, SCENARIO_AS_OF } from "../fixtures/explanation-bundle";
import {
  renderDeterministicExplanation,
  verifyLlmExplanation,
} from "@/domain/explanations";
import { GeminiExplanationProvider } from "@/server/providers/gemini-explanation-provider";

const bundle = makeBaseBundle();
const narrative = () => {
  const out = renderDeterministicExplanation(bundle, { asOf: SCENARIO_AS_OF });
  return {
    ...out,
    provider: "GEMINI_API" as const,
    modelId: "gemini-3.1-flash-lite",
  };
};
const envelope = (output: unknown, finishReason = "STOP") =>
  Response.json({
    candidates: [
      { finishReason, content: { parts: [{ text: JSON.stringify(output) }] } },
    ],
  });
const provider = () =>
  new GeminiExplanationProvider({
    apiKey: "synthetic-test-key",
    modelId: "gemini-3.1-flash-lite",
    timeoutMs: 15000,
  });
afterEach(() => vi.restoreAllMocks());

describe("grounded Gemini request and response reliability", () => {
  it("rejects inherited fact paths even when the JavaScript prototype resolves them", () => {
    const result = verifyLlmExplanation(bundle, {
      ...narrative(),
      citedFactKeys: ["__proto__", "constructor", "medicineAndBatch.__proto__"],
    });
    expect(result.ok).toBe(false);
    expect(result.violations).toEqual(
      expect.arrayContaining([
        "INVALID_CITED_FACT_KEY:__proto__",
        "INVALID_CITED_FACT_KEY:constructor",
        "INVALID_CITED_FACT_KEY:medicineAndBatch.__proto__",
      ]),
    );
  });

  it("constrains generated citation choices to exact authoritative dot paths", async () => {
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(envelope(narrative()));
    await provider().generate(bundle, SCENARIO_AS_OF);
    const init = fetch.mock.calls[0][1];
    const request = JSON.parse(String(init?.body));
    const schema = request.generationConfig.responseJsonSchema;
    expect(schema.required).toEqual(
      expect.arrayContaining([
        "summary",
        "keyFactors",
        "constraintsSummary",
        "citedFactKeys",
      ]),
    );
    const paths = schema.properties.citedFactKeys.items.enum;
    expect(paths).toContain("medicineAndBatch.batches.0.usableQuantity");
    expect(paths).not.toContain("medicineAndBatch.batches[0].usableQuantity");
    expect(paths).not.toContain("constructor.name");
    expect(schema.additionalProperties).toBe(false);
    expect(request.contents[0].parts[0].text).not.toContain(
      "synthetic-test-key",
    );
  });

  it("rejects the exact hosted bracket-form citation instead of rewriting it into apparent success", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      envelope({
        ...narrative(),
        citedFactKeys: ["medicineAndBatch.batches[0].usableQuantity"],
      }),
    );
    const output = await provider().generate(bundle, SCENARIO_AS_OF);
    expect(verifyLlmExplanation(bundle, output).violations).toContain(
      "INVALID_CITED_FACT_KEY:medicineAndBatch.batches[0].usableQuantity",
    );
  });

  it("rejects a truncated candidate even when its partial JSON is parseable", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      envelope(narrative(), "MAX_TOKENS"),
    );
    await expect(provider().generate(bundle, SCENARIO_AS_OF)).rejects.toThrow(
      "INCOMPLETE_GEMINI_RESPONSE",
    );
  });

  it("retries one transient HTTP failure within the same request deadline", async () => {
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(envelope(narrative()));
    const output = await provider().generate(bundle, SCENARIO_AS_OF);
    expect(output.provider).toBe("GEMINI_API");
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls[0][1]?.signal).toBe(fetch.mock.calls[1][1]?.signal);
  });

  it.each([400, 401, 403, 429])(
    "keeps permanent HTTP %i failures to one provider attempt",
    async (status) => {
      const fetch = vi
        .spyOn(globalThis, "fetch")
        .mockResolvedValue(new Response(null, { status }));
      await expect(provider().generate(bundle, SCENARIO_AS_OF)).rejects.toThrow(
        `HTTP_${status}`,
      );
      expect(fetch).toHaveBeenCalledTimes(1);
    },
  );
});

it("accepts an unpadded calendar day only when it comes from an authoritative ISO date", () => {
  const dated = makeBaseBundle({
    stockoutPrediction: {
      ...bundle.stockoutPrediction,
      projectedStockoutAt: "2026-12-08T00:00:00.000Z",
    },
  });
  const output = {
    ...narrative(),
    summary: "Projected stockout by December 8, 2026.",
  };
  expect(verifyLlmExplanation(dated, output).ok).toBe(true);
  expect(
    verifyLlmExplanation(dated, {
      ...output,
      summary: "Projected stockout after 987654 days.",
    }).violations,
  ).toContain("UNGROUNDED_NUMBER:987654");
});

it("rejects an oversized request before sending facts to the provider", async () => {
  const fetch = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(envelope(narrative()));
  const large = makeBaseBundle({
    medicineAndBatch: {
      ...bundle.medicineAndBatch,
      genericName: "synthetic ".repeat(4000),
    },
  });
  await expect(provider().generate(large, SCENARIO_AS_OF)).rejects.toThrow(
    "GEMINI_REQUEST_TOO_LARGE",
  );
  expect(fetch).not.toHaveBeenCalled();
});

it("makes at most two transient HTTP attempts and retains the same deadline", async () => {
  const fetch = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(new Response(null, { status: 503 }));
  await expect(provider().generate(bundle, SCENARIO_AS_OF)).rejects.toThrow(
    "HTTP_503",
  );
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(fetch.mock.calls[0][1]?.signal).toBe(fetch.mock.calls[1][1]?.signal);
});

it("does not retry an exhausted provider deadline", async () => {
  const fetch = vi
    .spyOn(globalThis, "fetch")
    .mockRejectedValue(
      new DOMException("Provider deadline exhausted", "TimeoutError"),
    );
  await expect(provider().generate(bundle, SCENARIO_AS_OF)).rejects.toThrow(
    "Provider deadline exhausted",
  );
  expect(fetch).toHaveBeenCalledTimes(1);
});
