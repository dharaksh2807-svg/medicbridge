import { endpoint } from "@/server/api/endpoint";
import { transitionPurchaseOrder } from "@/server/services/purchase-orders";
export const runtime = "nodejs";
export const POST = endpoint((c, i) =>
  transitionPurchaseOrder(c, i.params.id, "approve", i.body),
);
