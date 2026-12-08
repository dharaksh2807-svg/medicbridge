import { endpoint } from "@/server/api/endpoint";
import { dashboard } from "@/server/services/queries";
import { dashboardQuerySchema } from "@/contracts/core";
export const runtime = "nodejs";
export const GET = endpoint(
  (c, i) => dashboard(c, dashboardQuerySchema.parse(i.query).facilityId),
  { allowQuery: true },
);
