import { endpoint } from "@/server/api/endpoint";
import { listMedicines, saveMedicine } from "@/server/services/catalogue";
import { medicineListSchema } from "@/contracts/core";
export const runtime = "nodejs";
export const GET = endpoint(
  (c, i) => listMedicines(c, medicineListSchema.parse(i.query)),
  { paginated: true },
);
export const POST = endpoint((c, i) => saveMedicine(c, i.body));
