import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "next-auth";
import { roleSchema } from "@/contracts/auth";

const mocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
  verifyPassword: vi.fn(),
  getServerSession: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/server/db/client", () => ({
  getDb: () => ({ user: { findUnique: mocks.findUnique } }),
}));
vi.mock("@/server/auth/password", () => ({
  verifyPassword: mocks.verifyPassword,
}));
vi.mock("next-auth", () => ({ getServerSession: mocks.getServerSession }));
import { authOptions } from "@/server/auth/options";
import { requirePrincipal } from "@/server/auth/session";
import type { CredentialsConfig } from "next-auth/providers/credentials";
const provider = authOptions.providers[0] as CredentialsConfig;
// Auth.js resolves provider options before invoking authorize.
const authorize = provider.options.authorize!;
const input = {
  email: "FACILITY_MANAGER@demo.medibridge.invalid",
  password: "synthetic-password",
  csrfToken: "transport-token",
  callbackUrl: "http://localhost/dashboard",
  json: "true",
};
const user = {
  id: "user-id",
  name: "Synthetic user",
  email: input.email.toLowerCase(),
  passwordHash: "stored-hash",
  active: true,
};
beforeEach(() => {
  vi.resetAllMocks();
  mocks.findUnique.mockResolvedValue(user);
  mocks.verifyPassword.mockResolvedValue(true);
});
describe("Phase 1A authentication regression", () => {
  it("bounds repeated login work per normalized account and restores access after the window", async () => {
    const credentials = {
      ...input,
      email: "rate-test@demo.medibridge.invalid",
    };
    for (let attempt = 0; attempt < 30; attempt++)
      await authorize(credentials, {});
    mocks.findUnique.mockClear();
    mocks.verifyPassword.mockClear();
    expect(
      await authorize(
        { ...credentials, email: credentials.email.toUpperCase() },
        {},
      ),
    ).toBeNull();
    expect(mocks.findUnique).not.toHaveBeenCalled();
    expect(mocks.verifyPassword).not.toHaveBeenCalled();
    const now = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 60_001);
    try {
      expect(await authorize(credentials, {})).not.toBeNull();
    } finally {
      now.mockRestore();
    }
  });
  it("AUTH-U01 accepts Auth.js transport fields and normalizes email", async () => {
    expect(await authorize(input, {})).toEqual({
      id: user.id,
      name: user.name,
      email: user.email,
    });
    expect(mocks.findUnique).toHaveBeenCalledWith({
      where: { email: user.email },
    });
    expect(mocks.verifyPassword).toHaveBeenCalledWith(
      input.password,
      user.passwordHash,
    );
  });
  it("AUTH-U02 rejects wrong passwords and unknown accounts", async () => {
    mocks.verifyPassword.mockResolvedValue(false);
    expect(await authorize(input, {})).toBeNull();
    mocks.findUnique.mockResolvedValue(null);
    expect(await authorize(input, {})).toBeNull();
    expect(mocks.verifyPassword).toHaveBeenLastCalledWith(
      input.password,
      expect.stringMatching(/^scrypt:/),
    );
  });
  it("AUTH-U03 rejects malformed credentials before database access", async () => {
    for (const invalid of [
      undefined,
      { ...input, email: "invalid" },
      { ...input, password: "" },
      { ...input, password: "x".repeat(129) },
    ]) {
      expect(await authorize(invalid, {})).toBeNull();
    }
    expect(mocks.findUnique).not.toHaveBeenCalled();
  });
  it("AUTH-U04 rejects disabled accounts even with a valid password", async () => {
    mocks.findUnique.mockResolvedValue({ ...user, active: false });
    expect(await authorize(input, {})).toBeNull();
    expect(mocks.verifyPassword).toHaveBeenCalled();
  });
  it("AUTH-U05 carries server user identity through JWT and session callbacks", async () => {
    const jwt = authOptions.callbacks!.jwt!;
    const sessionCallback = authOptions.callbacks!.session!;
    const token = await jwt({ token: {}, user, account: null });
    expect(token.sub).toBe(user.id);
    const session: Session = {
      user: { id: "", name: user.name },
      expires: "2030-01-01",
    };
    expect(
      await sessionCallback({
        session,
        token,
        user: { ...user, emailVerified: null },
        newSession: session,
        trigger: "update",
      }),
    ).toMatchObject({ user: { id: user.id } });
  });
  it("AUTH-U06 reloads canonical roles and active memberships on every request", async () => {
    mocks.getServerSession.mockResolvedValue({
      user: { id: user.id, roles: ["PLATFORM_ADMIN"], facilityIds: ["forged"] },
    });
    for (const role of roleSchema.options) {
      mocks.findUnique.mockResolvedValue({
        ...user,
        userRole_user: [{ role: { code: role } }],
        facilityMembership_user: [{ facilityId: "assigned" }],
      });
      expect(await requirePrincipal()).toEqual({
        id: user.id,
        roles: [role],
        facilityIds: ["assigned"],
      });
    }
    mocks.findUnique.mockResolvedValue({
      ...user,
      userRole_user: [],
      facilityMembership_user: [],
    });
    expect(await requirePrincipal()).toEqual({
      id: user.id,
      roles: [],
      facilityIds: [],
    });
    expect(mocks.findUnique).toHaveBeenLastCalledWith({
      where: { id: user.id },
      include: {
        userRole_user: { include: { role: true } },
        facilityMembership_user: { where: { active: true } },
      },
    });
    mocks.findUnique.mockResolvedValue({ ...user, active: false });
    await expect(requirePrincipal()).rejects.toMatchObject({ status: 401 });
    mocks.findUnique.mockResolvedValue(null);
    await expect(requirePrincipal()).rejects.toMatchObject({ status: 401 });
    mocks.getServerSession.mockResolvedValue(null);
    await expect(requirePrincipal()).rejects.toMatchObject({ status: 401 });
  });
});
