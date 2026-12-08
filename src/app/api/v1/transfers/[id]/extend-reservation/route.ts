import { endpoint } from "@/server/api/endpoint";
import { transitionTransfer } from "@/server/services/transfers";
export const runtime = "nodejs";
export const POST = endpoint((c, i) =>
  transitionTransfer(c, i.params.id, "extend-reservation", i.body),
);
