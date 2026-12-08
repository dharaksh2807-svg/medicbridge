import { endpoint } from "@/server/api/endpoint";
import { listProcurementRecommendations } from "@/server/services/procurement";

export const runtime = "nodejs";

export const GET = endpoint(
  (c, i) => listProcurementRecommendations(c, i.query),
  { allowQuery: true },
);
