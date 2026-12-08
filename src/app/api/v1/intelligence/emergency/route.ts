import { endpoint } from "@/server/api/endpoint";
import { emergencyQuerySchema } from "@/contracts/intelligence";
import { listEmergencyIntelligence } from "@/server/services/intelligence-views";
export const runtime = "nodejs";
export const GET = endpoint(
  (ctx, input) =>
    listEmergencyIntelligence(ctx, emergencyQuerySchema.parse(input.query)),
  { allowQuery: true },
);
