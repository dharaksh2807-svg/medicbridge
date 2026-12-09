import { describe, expect, it, vi } from "vitest";
import { makeBaseBundle, SCENARIO_AS_OF } from "../fixtures/explanation-bundle";
import { redactFactBundleForVisibility } from "@/domain/explanations/redactor";
import { ExplanationOrchestrator } from "@/domain/explanations/orchestrator";

describe("explanation visibility isolation", () => {
  it("removes raw donor batch identities even when donor safety metadata is absent", () => {
    const bundle = { ...makeBaseBundle(), donorSafetyInformation: null };
    expect(bundle.medicineAndBatch.batches.length).toBeGreaterThan(0);
    const result = redactFactBundleForVisibility(bundle, {
      isPlatformAdmin: false,
      allowedFacilityIds: [bundle.recipientFacility.id],
    });
    expect(result.medicineAndBatch.batches).toEqual([]);
    expect(result.expiryInformation.earliestBatchExpiryDate).toBeNull();
    expect(result.expiryInformation.daysUntilExpiry).toBeNull();
    expect(bundle.medicineAndBatch.batches.length).toBeGreaterThan(0);
  });
});

describe("circuit breaker across independent requests", () => {
  it("shares only failure state while scenario timestamps remain fixed and cooldown advances", async () => {
    const bundle = makeBaseBundle();
    const generate = vi.fn().mockRejectedValue(new Error("HTTP_503"));
    const provider = {
      name: "TEST",
      modelId: "security-circuit",
      isDeterministic: false,
      generate,
    };
    const state = { consecutiveFailures: 0, openUntilMs: 0 };
    let nowMs = Date.parse(SCENARIO_AS_OF);
    const scenarioClock = { now: () => new Date(SCENARIO_AS_OF) };
    const operationalClock = { now: () => new Date(nowMs) };
    for (let i = 0; i < 5; i++) {
      const orchestrator = new ExplanationOrchestrator(
        provider,
        scenarioClock,
        { failureThreshold: 5, cooldownMs: 60000 },
        state,
        operationalClock,
      );
      await orchestrator.generate(bundle);
    }
    const next = new ExplanationOrchestrator(
      provider,
      scenarioClock,
      undefined,
      state,
      operationalClock,
    );
    const blocked = await next.generate(bundle);
    expect(blocked.explanation.fallbackReason).toBe("CIRCUIT_BREAKER_OPEN");
    expect(blocked.explanation.generatedAt).toBe(SCENARIO_AS_OF);
    expect(generate).toHaveBeenCalledTimes(5);
    nowMs += 60001;
    await next.generate(bundle);
    expect(generate).toHaveBeenCalledTimes(6);
  });
});

describe("service circuit lifetime", () => {
  it("retains cooldown across request-scoped orchestrators and isolates configuration changes", async () => {
    const { requestExplanationOrchestrator } =
      await import("@/server/services/explanation-circuit");
    const provider = {
      name: "TEST",
      modelId: "service-shared-circuit",
      isDeterministic: false,
      generate: vi.fn().mockRejectedValue(new Error("HTTP_503")),
    };
    const clock = { now: () => new Date(SCENARIO_AS_OF) };
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-09T00:00:00.000Z"));
    try {
      for (let i = 0; i < 5; i++)
        await requestExplanationOrchestrator(provider, clock).generate(
          makeBaseBundle(),
        );
      const fallback = await requestExplanationOrchestrator(
        provider,
        clock,
      ).generate(makeBaseBundle());
      expect(fallback.explanation.fallbackReason).toBe("CIRCUIT_BREAKER_OPEN");
      expect(fallback.explanation.generatedAt).toBe(SCENARIO_AS_OF);
      expect(provider.generate).toHaveBeenCalledTimes(5);
      vi.advanceTimersByTime(60001);
      await requestExplanationOrchestrator(provider, clock).generate(
        makeBaseBundle(),
      );
      expect(provider.generate).toHaveBeenCalledTimes(6);
      await requestExplanationOrchestrator(
        { ...provider, modelId: "another-configuration" },
        clock,
      ).generate(makeBaseBundle());
      expect(provider.generate).toHaveBeenCalledTimes(7);
    } finally {
      vi.useRealTimers();
    }
  });
});
