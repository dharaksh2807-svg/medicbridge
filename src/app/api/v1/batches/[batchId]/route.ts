import { endpoint } from "@/server/api/endpoint";
import { readBatch } from "@/server/services/inventory";
export const runtime = "nodejs";
export const GET = endpoint((c, i) => readBatch(c.db, c, i.params.batchId));
