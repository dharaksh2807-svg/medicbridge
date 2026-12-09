import { endpoint } from "@/server/api/endpoint";
import { logisticsNetwork } from "@/server/services/logistics-network";
export const runtime = "nodejs";
export const GET = endpoint((ctx) => logisticsNetwork(ctx));
