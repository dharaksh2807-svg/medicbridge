import { describe, it, expect, vi, beforeEach } from "vitest";
import { ApiFailure } from "@/server/api/errors";
const mocks = vi.hoisted(() => ({ principal: vi.fn(), db: vi.fn() }));
vi.mock("@/server/auth/session", () => ({ requirePrincipal: mocks.principal }));
vi.mock("@/server/db/client", () => ({ getDb: mocks.db }));
import { GET } from "@/app/api/v1/facilities/[facilityId]/ledger/route";
beforeEach(() => vi.resetAllMocks());
const id = "00000000-0000-4000-8000-000000000001";
const request = new Request(`http://localhost/api/v1/facilities/${id}/ledger`);
describe("ledger route authorization", () => {
  it("rejects unauthenticated request before DB access", async () => {
    mocks.principal.mockRejectedValue(
      new ApiFailure(401, "UNAUTHENTICATED", "Sign in required"),
    );
    const r = await GET(request, {
      params: Promise.resolve({ facilityId: id }),
    });
    expect(r.status).toBe(401);
    expect(mocks.db).not.toHaveBeenCalled();
  });
  it("rejects out-of-scope user despite guessed facility ID", async () => {
    mocks.principal.mockResolvedValue({
      id: "actor",
      roles: ["AUDITOR"],
      facilityIds: [],
    });
    const r = await GET(request, {
      params: Promise.resolve({ facilityId: id }),
    });
    expect(r.status).toBe(403);
    expect(mocks.db).not.toHaveBeenCalled();
  });
  it("rejects invalid facility identifier", async () => {
    mocks.principal.mockResolvedValue({
      id: "actor",
      roles: ["PLATFORM_ADMIN"],
      facilityIds: [],
    });
    const r = await GET(request, {
      params: Promise.resolve({ facilityId: "invalid" }),
    });
    expect(r.status).toBe(422);
    expect(mocks.db).not.toHaveBeenCalled();
  });
});
