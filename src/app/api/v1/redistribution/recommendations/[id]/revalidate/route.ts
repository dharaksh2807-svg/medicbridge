import { endpoint } from "@/server/api/endpoint";
import { revalidateRecommendation } from "@/server/services/redistribution";
export const POST = endpoint((ctx, { params, body }) => revalidateRecommendation(ctx, params.id, body));
