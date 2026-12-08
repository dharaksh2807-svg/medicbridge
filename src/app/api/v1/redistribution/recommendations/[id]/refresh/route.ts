import { endpoint } from "@/server/api/endpoint";
import { emptyRequestSchema } from "@/contracts/phase-three";
import { redistributionDetail } from "@/server/services/redistribution";
export const POST = endpoint((ctx, { params, body }) => { emptyRequestSchema.parse(body); return redistributionDetail(ctx, params.id); });
