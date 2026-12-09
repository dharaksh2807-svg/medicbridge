import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createServer } from "node:net";
import { describe, expect, it } from "vitest";
const root = process.cwd();
function run(cwd: string, extra: Record<string, string | undefined>) {
  const result = spawnSync(
    process.execPath,
    [
      resolve(root, "node_modules/tsx/dist/cli.mjs"),
      resolve(root, "scripts/test-integration.ts"),
    ],
    {
      cwd,
      env: {
        ...process.env,
        TEST_DATABASE_URL: undefined,
        DATABASE_URL: undefined,
        DIRECT_URL: undefined,
        VERCEL_ENV: undefined,
        ...extra,
      },
      encoding: "utf8",
      timeout: 15000,
    },
  );
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}
describe("integration runner preflight diagnostics", () => {
  it("refuses DIRECT_URL-only configuration before build or database work", () => {
    const result = run(tmpdir(), {
      DIRECT_URL: "postgresql://127.0.0.1:1/production",
    });
    expect(result.status).not.toBe(0);
    expect(result.output).toContain(
      "Set an explicit isolated TEST_DATABASE_URL",
    );
    expect(result.output).not.toContain("Applied all migrations");
  });
  it("explains the missing local production build before attempting a database connection", () => {
    const directory = mkdtempSync(join(tmpdir(), "medibridge-missing-build-"));
    try {
      const result = run(directory, {
        TEST_DATABASE_URL: "postgresql://127.0.0.1:1/isolated_test",
      });
      expect(result.status).not.toBe(0);
      expect(result.output).toContain(
        "Integration build is missing. Run npm run build",
      );
      expect(result.output).not.toContain("Applied all migrations");
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
  it("refuses an occupied local port before creating or seeding a schema", async () => {
    const directory = mkdtempSync(join(tmpdir(), "medibridge-occupied-port-"));
    mkdirSync(join(directory, ".next"));
    writeFileSync(join(directory, ".next/BUILD_ID"), "preflight-only-fixture");
    const server = createServer();
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const address = server.address();
    if (!address || typeof address === "string")
      throw new Error("Local test port unavailable");
    try {
      const result = run(directory, {
        TEST_DATABASE_URL: "postgresql://127.0.0.1:1/isolated_test",
        TEST_PORT: String(address.port),
      });
      expect(result.status).not.toBe(0);
      expect(result.output).toContain(
        "Integration port is unavailable. Set TEST_PORT",
      );
      expect(result.output).not.toContain("Applied all migrations");
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
