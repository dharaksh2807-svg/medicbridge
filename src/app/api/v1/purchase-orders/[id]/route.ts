import { endpoint } from "@/server/api/endpoint";
import { getPurchaseOrder } from "@/server/services/purchase-orders";
export const runtime = "nodejs";
export const GET = endpoint((c, i) => getPurchaseOrder(c, i.params.id));
