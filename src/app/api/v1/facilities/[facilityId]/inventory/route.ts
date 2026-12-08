import { endpoint } from "@/server/api/endpoint";
import { listInventory } from "@/server/services/queries";
import { inventoryListSchema } from "@/contracts/core";
export const runtime = "nodejs";
export const GET = endpoint(
  (c, i) =>
    listInventory(c, i.params.facilityId, inventoryListSchema.parse(i.query)),
  { paginated: true, facilityScoped: true },
);
