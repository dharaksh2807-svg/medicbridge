import "server-only";
import { createHash } from "node:crypto";
import {
  ExplanationOrchestrator,
  type ExplanationCircuitState,
  type ExplanationClock,
  type ExplanationProvider,
} from "@/domain/explanations";

// Only operational failure counters are shared. Facts, visibility and outputs stay per request.
let active: { key: string; state: ExplanationCircuitState } | undefined;
export function requestExplanationOrchestrator(
  provider: ExplanationProvider | null,
  scenarioClock: ExplanationClock,
) {
  if (!provider) return new ExplanationOrchestrator(null, scenarioClock);
  const key = createHash("sha256")
    .update(
      JSON.stringify([
        provider.name,
        provider.modelId,
        process.env.GEMINI_API_KEY,
        process.env.GEMINI_EXPLANATION_TIMEOUT_MS,
      ]),
    )
    .digest("hex");
  if (active?.key !== key)
    active = { key, state: { consecutiveFailures: 0, openUntilMs: 0 } };
  return new ExplanationOrchestrator(
    provider,
    scenarioClock,
    undefined,
    active.state,
    { now: () => new Date() },
  );
}
