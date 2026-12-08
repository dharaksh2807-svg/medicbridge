import { endpoint } from "@/server/api/endpoint";
import { getProcurementRecommendationById } from "@/server/services/procurement";

export const runtime = "nodejs";

export const GET = endpoint((c, i) =>
  getProcurementRecommendationById(c, i.params.id),
);
