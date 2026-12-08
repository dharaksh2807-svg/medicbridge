import { endpoint } from "@/server/api/endpoint";
import { createTransfer, listTransfers } from "@/server/services/transfers";
export const runtime = "nodejs";
export const GET = endpoint((c, i) => listTransfers(c, i.query), {
  paginated: true,
});
export const POST = endpoint((c, i) => createTransfer(c, i.body));
