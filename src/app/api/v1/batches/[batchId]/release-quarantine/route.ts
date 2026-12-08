import { endpoint } from "@/server/api/endpoint";
import { quarantineBatch } from "@/server/services/inventory";
export const runtime = "nodejs";
export const POST = endpoint((c, i) =>
  quarantineBatch(c, i.params.batchId, i.body, true),
);
