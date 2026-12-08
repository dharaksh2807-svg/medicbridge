import { endpoint } from "@/server/api/endpoint";
import { executiveDashboard } from "@/server/services/executive-dashboard";
export const runtime = "nodejs";
export const GET = endpoint(
  (ctx, input) => executiveDashboard(ctx, input.query),
  { allowQuery: true },
);
