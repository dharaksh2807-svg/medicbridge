import { endpoint } from "@/server/api/endpoint";
import { getSupplier, saveSupplier } from "@/server/services/catalogue";
export const runtime = "nodejs";
export const GET = endpoint((c, i) => getSupplier(c, i.params.id));
export const PATCH = endpoint((c, i) => saveSupplier(c, i.body, i.params.id));
