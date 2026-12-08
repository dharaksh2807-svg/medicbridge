import { endpoint } from "@/server/api/endpoint";
import { listSuppliers, saveSupplier } from "@/server/services/catalogue";
import { supplierListSchema } from "@/contracts/core";
export const runtime = "nodejs";
export const GET = endpoint(
  (c, i) => listSuppliers(c, supplierListSchema.parse(i.query)),
  { paginated: true },
);
export const POST = endpoint((c, i) => saveSupplier(c, i.body));
