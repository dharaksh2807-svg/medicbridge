/** Canonical URL shared by safety checks and clients, with driver target overrides rejected. */
export function parseDatabaseTarget(value: string): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(
      "Database URL is invalid. Check server-only configuration.",
    );
  }
  if (!["postgres:", "postgresql:"].includes(url.protocol))
    throw new Error("Database target must use PostgreSQL.");
  let host: string;
  let database: string;
  try {
    host = decodeURIComponent(url.hostname).toLowerCase().replace(/\.$/, "");
    database = decodeURIComponent(url.pathname.slice(1));
  } catch {
    throw new Error("Database hostname or database name is invalid.");
  }
  if (
    !/^(?:[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?|\[[a-f0-9:]+\])$/.test(host) ||
    !/^[a-z0-9_.-]+$/i.test(database)
  )
    throw new Error(
      "Database target requires an explicit unambiguous hostname and database name.",
    );
  const permittedParameters = new Set([
    "sslmode",
    "channel_binding",
    "schema",
    "options",
  ]);
  const seen = new Set<string>();
  for (const [key, parameter] of url.searchParams) {
    if (!permittedParameters.has(key) || seen.has(key))
      throw new Error(
        "Database URL contains unsupported or ambiguous driver parameters.",
      );
    seen.add(key);
    // The disposable runner alone supplies this exact, generated search path.
    if (
      key === "options" &&
      (!/^medibridge_test_[a-f0-9]{16}$/.test(
        url.searchParams.get("schema") ?? "",
      ) ||
        parameter !== `-c search_path=${url.searchParams.get("schema")}`)
    )
      throw new Error("Database URL contains unsupported connection options.");
  }
  url.hostname = host;
  // An explicit port prevents PGPORT from changing the checked target.
  url.port = url.port || "5432";
  return url;
}

export function databaseTargetIdentity(url: URL) {
  const host = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
    ? "loopback"
    : url.hostname.replace(/-pooler(?=\.)/, "");
  return `${host}:${url.port}/${decodeURIComponent(url.pathname.slice(1))}`;
}
