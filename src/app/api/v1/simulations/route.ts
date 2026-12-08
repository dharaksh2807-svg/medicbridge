import { endpoint } from "@/server/api/endpoint";
import {
  executeSimulation,
  listSimulations,
} from "@/server/services/simulations";

export const runtime = "nodejs";

export const GET = endpoint((c) => listSimulations(c));
export const POST = endpoint((c, i) => executeSimulation(c, i.body), {
  rateLimit: true,
});
