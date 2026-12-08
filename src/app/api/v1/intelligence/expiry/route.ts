import { endpoint } from "@/server/api/endpoint";
import { expiryQuerySchema } from "@/contracts/intelligence";
import { listExpiryIntelligence } from "@/server/services/intelligence-views";
export const runtime = "nodejs";
export const GET = endpoint(
  (ctx, input) =>
    listExpiryIntelligence(ctx, expiryQuerySchema.parse(input.query)),
  { allowQuery: true },
);
