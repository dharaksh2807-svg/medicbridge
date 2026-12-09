import { describe, expect, it } from "vitest";
import { evaluatorProvisionConfig } from "../../scripts/evaluator-provision";
import { getEvaluatorConfig } from "@/server/auth/evaluator-config";
const env = {
  APP_ENV: "demo",
  EVALUATOR_DEMO_ENABLED: "true",
  SCENARIO_AS_OF: "2026-12-06T00:00:00.000Z",
  EVALUATOR_USER_ID: "1381a051-9c73-4a66-9b6b-456479a53766",
  EVALUATOR_PASSWORD: "isolated-server-evaluator-password-123456789",
  EVALUATOR_FACILITY_IDS: "2481a051-9c73-4a66-9b6b-456479a53766",
  ALLOW_EVALUATOR_PROVISION: "true",
  EVALUATOR_PROVISION_DATABASE_URL: "postgresql://localhost/medibridge_test",
  EVALUATOR_PROVISION_DATABASE_HOST: "localhost",
  EVALUATOR_PROVISION_DATABASE_NAME: "medibridge_test",
};
describe("guarded evaluator provisioning configuration", () => {
  it("is disabled by default and requires demo-only server configuration with isolated credentials", () => {
    expect(getEvaluatorConfig({ NODE_ENV: "test" })).toBeNull();
    for (const invalid of [
      { ...env, APP_ENV: "development" },
      { ...env, SCENARIO_AS_OF: "invalid" },
      { ...env, EVALUATOR_FACILITY_IDS: "forged" },
      { ...env, EVALUATOR_PASSWORD: "short" },
      { ...env, DEMO_SEED_PASSWORD: env.EVALUATOR_PASSWORD },
    ])
      expect(getEvaluatorConfig({ ...invalid, NODE_ENV: "test" })).toBeNull();
  });
  it("requires an explicit local procedure invocation and exact acknowledged database target", () => {
    expect(
      evaluatorProvisionConfig({ ...env, NODE_ENV: "test" }).EVALUATOR_USER_ID,
    ).toBe(env.EVALUATOR_USER_ID);
    for (const invalid of [
      { ...env, ALLOW_EVALUATOR_PROVISION: "false" },
      { ...env, NODE_ENV: "production" as const },
      { ...env, VERCEL_ENV: "production" },
      { ...env, EVALUATOR_PROVISION_DATABASE_HOST: "another-host" },
      { ...env, EVALUATOR_PROVISION_DATABASE_NAME: "another_database" },
      {
        ...env,
        EVALUATOR_PROVISION_DATABASE_URL: "https://localhost/medibridge_test",
      },
    ])
      expect(() =>
        evaluatorProvisionConfig({ NODE_ENV: "test", ...invalid }),
      ).toThrow(/refused|PostgreSQL/);
  });
});

it("rejects driver host, port and endpoint overrides before target acknowledgement", () => {
  for (const query of [
    "host=prod.example",
    "port=6543",
    "options=endpoint%3Dproduction",
  ]) {
    expect(() =>
      evaluatorProvisionConfig({
        ...env,
        NODE_ENV: "test",
        EVALUATOR_PROVISION_DATABASE_URL: `postgresql://localhost/medibridge_test?${query}`,
      }),
    ).toThrow(/ambiguous|unsupported/);
  }
});
