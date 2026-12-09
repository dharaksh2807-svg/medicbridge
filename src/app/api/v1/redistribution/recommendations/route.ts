import { endpoint } from "@/server/api/endpoint";
import {
  loadRedistribution,
  generateRedistribution,
} from "@/server/services/redistribution";
export const runtime = "nodejs";
export const GET = endpoint(
  (ctx, { query }) => loadRedistribution(ctx, query),
  { allowQuery: true },
);
export const POST = endpoint(
  (ctx, { body }) => generateRedistribution(ctx, body),
  { rateLimit: true },
);
