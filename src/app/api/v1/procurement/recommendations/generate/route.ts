import { endpoint } from "@/server/api/endpoint";
import { generateProcurementRecommendationsService } from "@/server/services/procurement";

export const runtime = "nodejs";

export const POST = endpoint(
  (c, i) => generateProcurementRecommendationsService(c, i.body),
  { rateLimit: true },
);
