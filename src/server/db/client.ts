import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
const globalDb: typeof globalThis & { medibridgeDb?: PrismaClient } = globalThis;
export function getDb(): PrismaClient {
  if (globalDb.medibridgeDb) return globalDb.medibridgeDb;
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not configured.");
  globalDb.medibridgeDb = new PrismaClient({
    adapter: new PrismaPg(
      {
        connectionString,
        max: 5,
        connectionTimeoutMillis: 10000,
      },
      {
        schema:
          new URL(connectionString).searchParams.get("schema") ?? "public",
      },
    ),
    log: [],
  });
  return globalDb.medibridgeDb;
}
