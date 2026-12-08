import { endpoint } from "@/server/api/endpoint";
import { consumeInventory } from "@/server/services/inventory";
export const runtime = "nodejs";
export const POST = endpoint((c, i) => consumeInventory(c, i.body));
