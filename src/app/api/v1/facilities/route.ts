import { endpoint } from "@/server/api/endpoint";
import { listFacilities, saveFacility } from "@/server/services/catalogue";
import { facilityListSchema } from "@/contracts/core";
export const runtime = "nodejs";
export const GET = endpoint(
  (c, i) => listFacilities(c, facilityListSchema.parse(i.query)),
  { paginated: true },
);
export const POST = endpoint((c, i) => saveFacility(c, i.body));
