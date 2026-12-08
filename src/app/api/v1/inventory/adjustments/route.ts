import { endpoint } from "@/server/api/endpoint";
import { adjustInventory } from "@/server/services/inventory";
export const runtime = "nodejs";
export const POST = endpoint((c, i) => adjustInventory(c, i.body));
