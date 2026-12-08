import { endpoint } from "@/server/api/endpoint";
import {
  createPurchaseOrder,
  listPurchaseOrders,
} from "@/server/services/purchase-orders";
import { purchaseOrderListSchema } from "@/contracts/core";
export const runtime = "nodejs";
export const GET = endpoint(
  (c, i) => listPurchaseOrders(c, purchaseOrderListSchema.parse(i.query)),
  { paginated: true },
);
export const POST = endpoint((c, i) => createPurchaseOrder(c, i.body));
