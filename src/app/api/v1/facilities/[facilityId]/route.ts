import { endpoint } from "@/server/api/endpoint";
import { getFacility, saveFacility } from "@/server/services/catalogue";
export const runtime = "nodejs";
export const GET = endpoint((c, i) => getFacility(c, i.params.facilityId));
export const PATCH = endpoint((c, i) =>
  saveFacility(c, i.body, i.params.facilityId),
);
