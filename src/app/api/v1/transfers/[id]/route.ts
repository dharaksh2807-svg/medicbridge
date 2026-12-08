import { endpoint } from "@/server/api/endpoint";
import { getTransfer } from "@/server/services/transfers";
export const runtime = "nodejs";
export const GET = endpoint((c, i) => getTransfer(c, i.params.id));
