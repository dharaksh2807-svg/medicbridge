import { endpoint } from "@/server/api/endpoint";
import { listLedger } from "@/server/services/queries";
import { ledgerQuerySchema } from "@/contracts/core";
export const runtime = "nodejs";
export const GET = endpoint(
  (c, i) =>
    listLedger(c, i.params.facilityId, ledgerQuerySchema.parse(i.query)),
  { paginated: true, facilityScoped: true },
);
