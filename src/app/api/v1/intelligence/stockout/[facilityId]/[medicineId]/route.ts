import { endpoint } from "@/server/api/endpoint";
import { stockoutDetailQuerySchema } from "@/contracts/intelligence";
import { stockoutIntelligenceDetail } from "@/server/services/intelligence-views";
export const runtime = "nodejs";
export const GET = endpoint(
  (ctx, input) =>
    stockoutIntelligenceDetail(
      ctx,
      input.params.facilityId,
      input.params.medicineId,
      stockoutDetailQuerySchema.parse(input.query).horizonDays,
    ),
  { facilityScoped: true, allowQuery: true },
);
