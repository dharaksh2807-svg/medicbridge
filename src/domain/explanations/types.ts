import type {
  ExplanationFactBundle,
  ExplanationOutput,
} from "@/contracts/explanations";

export type ExplanationClock = {
  now(): Date;
};

export type VerificationResult =
  | { readonly ok: true; readonly violations: readonly [] }
  | { readonly ok: false; readonly violations: readonly string[] };

export interface ExplanationProvider {
  readonly name: string;
  readonly modelId: string | null;
  readonly isDeterministic: boolean;
  generate(
    bundle: ExplanationFactBundle,
    asOf: string,
  ): Promise<ExplanationOutput>;
}

export interface CircuitBreakerConfig {
  readonly failureThreshold: number;
  readonly cooldownMs: number;
}

export interface ExplanationOrchestratorResult {
  readonly explanation: ExplanationOutput;
  readonly factBundleHash: string;
  readonly safetyViolations: readonly string[];
  readonly safetyFallbackTriggered: boolean;
}
