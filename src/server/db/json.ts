import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";

const jsonObjectSchema = z.record(z.string(), z.json());

/** Match JSON serialization semantics and validate the persisted object boundary. */
export function toJsonObject(value: unknown): Prisma.InputJsonObject {
  return jsonObjectSchema.parse(JSON.parse(JSON.stringify(value)));
}
