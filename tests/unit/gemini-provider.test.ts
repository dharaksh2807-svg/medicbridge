import { afterEach, describe, expect, it, vi } from "vitest";
import {
  GeminiExplanationProvider,
  createOptionalGeminiProviderFromEnv,
} from "@/server/providers/gemini-explanation-provider";
import { makeBaseBundle } from "../fixtures/explanation-bundle";
const baseBundle = makeBaseBundle();

describe("GeminiExplanationProvider and environment gating", () => {
  const originalEnv = { ...process.env };
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    process.env = { ...originalEnv };
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("returns null unless AI explanations flag and API key are explicitly set", () => {
    delete process.env.MEDIBRIDGE_AI_EXPLANATIONS_ENABLED;
    delete process.env.GEMINI_API_KEY;
    expect(createOptionalGeminiProviderFromEnv()).toBeNull();

    process.env.MEDIBRIDGE_AI_EXPLANATIONS_ENABLED = "true";
    expect(createOptionalGeminiProviderFromEnv()).toBeNull();

    process.env.GEMINI_API_KEY = "test-gemini-key";
    process.env.GEMINI_EXPLANATION_MODEL = "gemini-2.5-flash";
    process.env.GEMINI_EXPLANATION_TIMEOUT_MS = "1500";
    const provider = createOptionalGeminiProviderFromEnv();
    expect(provider).not.toBeNull();
    expect(provider?.modelId).toBe("gemini-2.5-flash");
  });

  it("sends API key via x-goog-api-key header (never query string) and parses structured response", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    headline: "Transfer recommended from DEMO-B",
                    summary: "DEMO-B has sufficient surplus.",
                    keyFactors: [
                      "Post-transfer donor cover stays above safety floor.",
                    ],
                    constraintsSummary: {
                      passed: ["Donor safety floor protected"],
                      failed: [],
                    },
                    uncertaintyDisclosures: [
                      "Verify simulated ETA prior to dispatch.",
                    ],
                    recommendedNextAction:
                      "Review with an authorized approver.",
                    citedFactKeys: [
                      "donorSafetyInformation.donorSafetyProtected",
                    ],
                  }),
                },
              ],
            },
          },
        ],
      }),
    }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const provider = new GeminiExplanationProvider({
      apiKey: "secret-key-not-in-url",
      modelId: "gemini-3.5-flash-lite",
      timeoutMs: 2500,
      baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    });

    const out = await provider.generate(baseBundle, "2026-12-06T00:00:00.000Z");
    expect(out.provider).toBe("GEMINI_API");
    expect(out.fallbackUsed).toBe(false);
    expect(out.headline).toContain("DEMO-B");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).not.toContain("secret-key-not-in-url");
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe(
      "secret-key-not-in-url",
    );
  });

  it("fails loudly on non-OK HTTP status, empty candidates, or invalid JSON payload", async () => {
    const provider = new GeminiExplanationProvider({
      apiKey: "secret",
      modelId: "gemini-3.5-flash-lite",
      timeoutMs: 1500,
    });

    globalThis.fetch = vi.fn(async () => ({
      ok: false,
      status: 429,
    })) as unknown as typeof fetch;
    await expect(
      provider.generate(baseBundle, "2026-12-06T00:00:00.000Z"),
    ).rejects.toThrow(/HTTP_429/);

    globalThis.fetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ candidates: [] }),
    })) as unknown as typeof fetch;
    await expect(
      provider.generate(baseBundle, "2026-12-06T00:00:00.000Z"),
    ).rejects.toThrow(/EMPTY_GEMINI_RESPONSE/);

    globalThis.fetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: "{bad-json" }] } }],
      }),
    })) as unknown as typeof fetch;
    await expect(
      provider.generate(baseBundle, "2026-12-06T00:00:00.000Z"),
    ).rejects.toThrow();
  });
});
