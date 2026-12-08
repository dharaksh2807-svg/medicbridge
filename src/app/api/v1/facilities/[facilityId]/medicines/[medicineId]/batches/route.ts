import { endpoint } from "@/server/api/endpoint";
import { listBatches } from "@/server/services/queries";
import { paginationSchema } from "@/contracts/common";
export const runtime = "nodejs";
export const GET = endpoint(
  (c, i) =>
    listBatches(
      c,
      i.params.facilityId,
      i.params.medicineId,
      paginationSchema.strict().parse(i.query),
    ),
  { paginated: true, facilityScoped: true },
);
