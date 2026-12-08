import { endpoint } from "@/server/api/endpoint";
import { getMedicine, saveMedicine } from "@/server/services/catalogue";
export const runtime = "nodejs";
export const GET = endpoint((c, i) => getMedicine(c, i.params.id));
export const PATCH = endpoint((c, i) => saveMedicine(c, i.body, i.params.id));
