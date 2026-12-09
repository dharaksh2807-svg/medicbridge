import { databaseTargetIdentity, parseDatabaseTarget } from "./database-target";
/** Validate before constructing any database client or creating disposable schemas. */
export function integrationTarget(
  env: Readonly<Record<string, string | undefined>>,
) {
  const connection = env.TEST_DATABASE_URL;
  if (!connection)
    throw new Error(
      "Set an explicit isolated TEST_DATABASE_URL. DIRECT_URL is never used for integration tests.",
    );
  const target = parseDatabaseTarget(connection);
  for (const configured of [env.DATABASE_URL, env.DIRECT_URL]) {
    if (
      configured &&
      databaseTargetIdentity(parseDatabaseTarget(configured)) ===
        databaseTargetIdentity(target)
    )
      throw new Error(
        "Integration target matches a configured application database. Use an isolated test database.",
      );
  }
  if (env.VERCEL_ENV === "production")
    throw new Error("Integration tests require an isolated local runner.");
  const rawPort = env.TEST_PORT ?? "3187";
  const port = Number(rawPort);
  if (
    !/^\d+$/.test(rawPort) ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535
  )
    throw new Error("TEST_PORT must be an integer from 1 to 65535.");
  return { connection: target.toString(), port };
}
