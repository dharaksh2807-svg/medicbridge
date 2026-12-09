import { describe, expect, it } from "vitest";
import { integrationTarget } from "../../scripts/integration-guard";
describe("isolated integration database selection", () => {
  it("requires TEST_DATABASE_URL and never falls back to DIRECT_URL", () => {
    expect(() =>
      integrationTarget({
        DIRECT_URL: "postgresql://user:secret@prod.example/neondb",
      }),
    ).toThrow(/TEST_DATABASE_URL/);
  });
  it("rejects equivalent pooled and direct application targets even with a different schema", () => {
    expect(() =>
      integrationTarget({
        TEST_DATABASE_URL:
          "postgresql://test:secret@ep-demo-pooler.neon.tech/neondb?schema=disposable",
        DIRECT_URL: "postgresql://prod:secret@ep-demo.neon.tech/neondb",
      }),
    ).toThrow(/application database/);
  });
  it("accepts an explicit separate test database and validates a configurable port", () => {
    const result = integrationTarget({
      TEST_DATABASE_URL: "postgresql://localhost/medibridge_test",
      DATABASE_URL: "postgresql://localhost/medibridge",
      TEST_PORT: "3198",
    });
    expect(result.port).toBe(3198);
    expect(result.connection).toBe(
      "postgresql://localhost:5432/medibridge_test",
    );
    for (const port of ["0", "-1", "65536", "abc", "3187x"])
      expect(() =>
        integrationTarget({
          TEST_DATABASE_URL: "postgresql://localhost/test",
          TEST_PORT: port,
        }),
      ).toThrow(/TEST_PORT/);
  });
});

it("rejects driver target overrides and canonicalizes encoded/DNS-dot host aliases", () => {
  for (const query of [
    "host=prod.example",
    "port=6543",
    "service=production",
    "options=endpoint%3Dproduction",
  ]) {
    expect(() =>
      integrationTarget({
        TEST_DATABASE_URL: `postgresql://user:secret@test.example/neondb?${query}`,
        DATABASE_URL: "postgresql://prod.example/neondb",
      }),
    ).toThrow(/ambiguous|unsupported/);
  }
  for (const host of ["prod%2eexample", "prod.example."]) {
    expect(() =>
      integrationTarget({
        TEST_DATABASE_URL: `postgresql://${host}/neondb`,
        DATABASE_URL: "postgresql://prod.example/neondb",
      }),
    ).toThrow(/application database/);
  }
  for (const target of ["postgresql:///neondb", "postgresql://localhost/"]) {
    expect(() => integrationTarget({ TEST_DATABASE_URL: target })).toThrow(
      /hostname|database/,
    );
  }
});
