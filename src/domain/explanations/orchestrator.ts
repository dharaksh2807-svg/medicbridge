import {
  explanationFactBundleSchema,
  explanationOutputSchema,
  type ExplanationFactBundle,
} from "@/contracts/explanations";
import {
  DeterministicTemplateExplanationProvider,
  renderDeterministicExplanation,
} from "./templates";
import { verifyLlmExplanation } from "./verifier";
import { computeFactBundleHash } from "./redactor";
import type {
  CircuitBreakerConfig,
  ExplanationClock,
  ExplanationOrchestratorResult,
  ExplanationProvider,
} from "./types";

const DEFAULT_CIRCUIT_BREAKER: CircuitBreakerConfig = {
  failureThreshold: 5,
  cooldownMs: 60_000,
};

export type ExplanationCircuitState = {
  consecutiveFailures: number;
  openUntilMs: number;
};

export class ExplanationOrchestrator {
  private readonly fallbackProvider =
    new DeterministicTemplateExplanationProvider();

  constructor(
    private readonly llmProvider: ExplanationProvider | null,
    private readonly clock: ExplanationClock,
    private readonly circuitBreaker: CircuitBreakerConfig = DEFAULT_CIRCUIT_BREAKER,
    private readonly circuitState: ExplanationCircuitState = {
      consecutiveFailures: 0,
      openUntilMs: 0,
    },
    private readonly operationalClock: ExplanationClock = clock,
  ) {}

  async generate(
    rawBundle: ExplanationFactBundle,
    options: { mode?: "AUTO" | "DETERMINISTIC_ONLY" } = {},
  ): Promise<ExplanationOrchestratorResult> {
    const bundle = explanationFactBundleSchema.parse(rawBundle);
    const asOf = this.clock.now().toISOString();
    const nowMs = this.operationalClock.now().getTime();
    const mode = options.mode ?? "AUTO";

    if (mode === "DETERMINISTIC_ONLY" || this.llmProvider === null) {
      const explanation = await this.fallbackProvider.generate(bundle, asOf);
      return {
        explanation,
        factBundleHash: computeFactBundleHash(bundle, null),
        safetyViolations: [],
        safetyFallbackTriggered: false,
      };
    }

    if (nowMs < this.circuitState.openUntilMs) {
      const explanation = renderDeterministicExplanation(bundle, {
        asOf,
        fallbackUsed: true,
        fallbackReason: "CIRCUIT_BREAKER_OPEN",
      });
      return {
        explanation,
        factBundleHash: computeFactBundleHash(bundle, null),
        safetyViolations: [],
        safetyFallbackTriggered: false,
      };
    }

    try {
      const rawCandidate = await this.llmProvider.generate(bundle, asOf);
      const parsed = explanationOutputSchema.safeParse(rawCandidate);
      if (!parsed.success) {
        this.recordFailure(this.operationalClock.now().getTime());
        const explanation = renderDeterministicExplanation(bundle, {
          asOf,
          fallbackUsed: true,
          fallbackReason: "LLM_SCHEMA_VALIDATION_FAILED",
        });
        return {
          explanation,
          factBundleHash: computeFactBundleHash(bundle, null),
          safetyViolations: ["LLM_SCHEMA_VALIDATION_FAILED"],
          safetyFallbackTriggered: true,
        };
      }

      const verification = verifyLlmExplanation(bundle, parsed.data);
      if (!verification.ok) {
        this.recordFailure(this.operationalClock.now().getTime());
        const explanation = renderDeterministicExplanation(bundle, {
          asOf,
          fallbackUsed: true,
          fallbackReason: `SAFETY_VERIFICATION_FAILED:${verification.violations.join(",")}`,
        });
        return {
          explanation,
          factBundleHash: computeFactBundleHash(bundle, null),
          safetyViolations: verification.violations,
          safetyFallbackTriggered: true,
        };
      }

      this.circuitState.consecutiveFailures = 0;
      this.circuitState.openUntilMs = 0;
      return {
        explanation: parsed.data,
        factBundleHash: computeFactBundleHash(bundle, this.llmProvider.modelId),
        safetyViolations: [],
        safetyFallbackTriggered: false,
      };
    } catch (error) {
      this.recordFailure(this.operationalClock.now().getTime());
      const reason =
        error instanceof Error
          ? `LLM_PROVIDER_ERROR:${error.message}`
          : "LLM_PROVIDER_ERROR";
      const explanation = renderDeterministicExplanation(bundle, {
        asOf,
        fallbackUsed: true,
        fallbackReason: reason,
      });
      return {
        explanation,
        factBundleHash: computeFactBundleHash(bundle, null),
        safetyViolations: [],
        safetyFallbackTriggered: false,
      };
    }
  }

  private recordFailure(nowMs: number): void {
    this.circuitState.consecutiveFailures += 1;
    if (
      this.circuitState.consecutiveFailures >=
      this.circuitBreaker.failureThreshold
    ) {
      this.circuitState.openUntilMs = nowMs + this.circuitBreaker.cooldownMs;
    }
  }
}
