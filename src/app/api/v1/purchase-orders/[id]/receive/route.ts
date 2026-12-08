import { endpoint } from "@/server/api/endpoint";
import { receivePurchaseOrder } from "@/server/services/purchase-orders";
export const runtime = "nodejs";
export const POST = endpoint((c, i) =>
  receivePurchaseOrder(c, i.params.id, i.body),
);
