import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import {
  evaluatorProvisionConfig,
  provisionEvaluator,
} from "./evaluator-provision";

const config = evaluatorProvisionConfig(process.env);
const connectionString = config.EVALUATOR_PROVISION_DATABASE_URL;
const db = new PrismaClient({
  adapter: new PrismaPg(
    { connectionString },
    {
      schema: new URL(connectionString).searchParams.get("schema") ?? "public",
    },
  ),
  log: [],
});
try {
  const result = await provisionEvaluator(db, process.env);
  console.log(
    result.created
      ? "Created read-only evaluator."
      : "Evaluator already matches. No changes applied.",
  );
} catch {
  console.error(
    "Evaluator provisioning failed. Check configuration, identity, credential isolation and synthetic facility allowlist.",
  );
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
