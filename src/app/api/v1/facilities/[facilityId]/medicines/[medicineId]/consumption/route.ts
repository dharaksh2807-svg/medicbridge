import { endpoint } from "@/server/api/endpoint";
import { listConsumption } from "@/server/services/queries";
import { consumptionQuerySchema } from "@/contracts/core";
export const runtime = "nodejs";
export const GET = endpoint(
  (c, i) =>
    listConsumption(
      c,
      i.params.facilityId,
      i.params.medicineId,
      consumptionQuerySchema.parse(i.query),
    ),
  { paginated: true, facilityScoped: true },
);
