import { endpoint } from "@/server/api/endpoint";
import { generateDecisionExplanation } from "@/server/services/explanations";

export const runtime = "nodejs";

export const POST = endpoint(
  (ctx, { body }) => generateDecisionExplanation(ctx, body),
  { rateLimit: true, evaluatorReadOnlyPost: true },
);
