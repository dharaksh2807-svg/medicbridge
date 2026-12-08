import { endpoint } from "@/server/api/endpoint";
import { recalculateIntelligence } from "@/server/services/intelligence";
export const runtime = "nodejs";
export const POST = endpoint(
  (ctx, input) => recalculateIntelligence(ctx, input.body),
  { rateLimit: true },
);
