import { endpoint } from "@/server/api/endpoint";
import { logisticsEstimate } from "@/server/services/logistics-network";
export const POST = endpoint((ctx, { body }) => logisticsEstimate(ctx, body, "transport"));
