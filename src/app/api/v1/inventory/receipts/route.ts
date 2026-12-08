import { endpoint } from "@/server/api/endpoint";
import { receiveInventory } from "@/server/services/inventory";
export const runtime = "nodejs";
export const POST = endpoint((c, i) => receiveInventory(c, i.body));
