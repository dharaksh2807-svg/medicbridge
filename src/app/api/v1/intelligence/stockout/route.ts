import { endpoint } from "@/server/api/endpoint";
import { stockoutQuerySchema } from "@/contracts/intelligence";
import { listStockoutIntelligence } from "@/server/services/intelligence-views";
export const runtime = "nodejs";
export const GET = endpoint(
  (ctx, input) =>
    listStockoutIntelligence(ctx, stockoutQuerySchema.parse(input.query)),
  { paginated: true },
);
