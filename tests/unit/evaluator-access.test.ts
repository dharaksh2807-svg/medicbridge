import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CredentialsConfig } from "next-auth/providers/credentials";
const mocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
  verifyPassword: vi.fn(),
  session: vi.fn(),
}));
vi.mock("@/server/db/client", () => ({
  getDb: () => ({ user: { findUnique: mocks.findUnique } }),
}));
vi.mock("@/server/auth/password", () => ({
  verifyPassword: mocks.verifyPassword,
}));
vi.mock("next-auth", () => ({ getServerSession: mocks.session }));
import { authOptions } from "@/server/auth/options";
import { requirePrincipal } from "@/server/auth/session";
const id = "1381a051-9c73-4a66-9b6b-456479a53766";
const facilityId = "2481a051-9c73-4a66-9b6b-456479a53766";
const user = {
  id,
  email: "evaluator@demo.medibridge.invalid",
  name: "Read-only evaluator",
  active: true,
  passwordHash: "isolated-hash",
  userRole_user: [{ role: { code: "AUDITOR" } }],
  facilityMembership_user: [{ facilityId }],
};
function provider() {
  const p = authOptions.providers.find((p) => p.options?.id === "evaluator") as
    CredentialsConfig | undefined;
  expect(p, "Dedicated Auth.js evaluator provider must exist").toBeDefined();
  return p!.options.authorize!;
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("APP_ENV", "demo");
  vi.stubEnv("SCENARIO_AS_OF", "2026-12-06T00:00:00.000Z");
  vi.stubEnv("EVALUATOR_DEMO_ENABLED", "true");
  vi.stubEnv("EVALUATOR_USER_ID", id);
  vi.stubEnv("EVALUATOR_FACILITY_IDS", facilityId);
  vi.stubEnv("EVALUATOR_PASSWORD", "isolated-evaluator-credential-123456789");
  mocks.findUnique.mockResolvedValue(user);
  mocks.verifyPassword.mockResolvedValue(true);
  mocks.session.mockResolvedValue({ user: { id } });
});
afterEach(() => vi.unstubAllEnvs());
describe("dedicated read-only evaluator identity", () => {
  it("ignores forged account, role and facility fields and authenticates only the provisioned identity", async () => {
    const result = await provider()(
      {
        email: "platform_admin@demo.medibridge.invalid",
        password: "shared",
        roles: "PLATFORM_ADMIN",
      },
      {},
    );
    expect(result).toEqual({ id, email: user.email, name: user.name });
    expect(mocks.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id } }),
    );
    expect(mocks.verifyPassword).toHaveBeenCalledWith(
      "isolated-evaluator-credential-123456789",
      "isolated-hash",
    );
  });
  it.each(["false", "", "TRUE"])(
    "fails closed when the feature flag is %j",
    async (flag) => {
      vi.stubEnv("EVALUATOR_DEMO_ENABLED", flag);
      expect(await provider()({}, {})).toBeNull();
      expect(mocks.findUnique).not.toHaveBeenCalled();
    },
  );
  it("rejects privileged, inactive and credential-mismatched evaluator accounts", async () => {
    mocks.findUnique.mockResolvedValue({
      ...user,
      userRole_user: [{ role: { code: "PLATFORM_ADMIN" } }],
    });
    expect(await provider()({}, {})).toBeNull();
    mocks.findUnique.mockResolvedValue({ ...user, active: false });
    expect(await provider()({}, {})).toBeNull();
    mocks.findUnique.mockResolvedValue(user);
    mocks.verifyPassword.mockResolvedValue(false);
    expect(await provider()({}, {})).toBeNull();
  });
  it("reloads membership and marks the evaluator principal without accepting JWT claims", async () => {
    mocks.findUnique.mockResolvedValue({
      ...user,
      facilityMembership_user: [{ facilityId }, { facilityId: "forged" }],
    });
    expect(await requirePrincipal()).toEqual({
      id,
      roles: ["AUDITOR"],
      facilityIds: [facilityId],
      isEvaluator: true,
    });
  });
  it("revokes existing sessions when disabled or granted an elevated role", async () => {
    vi.stubEnv("EVALUATOR_DEMO_ENABLED", "false");
    await expect(requirePrincipal()).rejects.toMatchObject({ status: 401 });
    vi.stubEnv("EVALUATOR_DEMO_ENABLED", "true");
    mocks.findUnique.mockResolvedValue({
      ...user,
      userRole_user: [
        { role: { code: "AUDITOR" } },
        { role: { code: "INVENTORY_OFFICER" } },
      ],
    });
    await expect(requirePrincipal()).rejects.toMatchObject({ status: 401 });
  });
});
