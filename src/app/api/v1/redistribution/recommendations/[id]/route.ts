import { endpoint } from "@/server/api/endpoint";
import { redistributionDetail } from "@/server/services/redistribution";
export const runtime = "nodejs";
export const GET = endpoint((ctx, { params }) => redistributionDetail(ctx, params.id));
