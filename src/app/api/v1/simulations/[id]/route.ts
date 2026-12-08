import { endpoint } from "@/server/api/endpoint";
import { getSimulationById } from "@/server/services/simulations";

export const runtime = "nodejs";

export const GET = endpoint((c, i) => getSimulationById(c, i.params.id));
