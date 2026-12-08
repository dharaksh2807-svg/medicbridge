import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock("@/server/db/client", () => ({
  getDb: () => ({ $queryRaw: mocks.query }),
}));

beforeEach(() => vi.resetAllMocks());

describe("release health checks", () => {
  it("reports liveness without accessing the database", async () => {
    const { GET } = await import("@/app/api/health/route");
    const response = await GET();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(mocks.query).not.toHaveBeenCalled();
  });

  it("reports readiness after a successful database probe", async () => {
    mocks.query.mockResolvedValue([{ ready: 1 }]);
    const { GET } = await import("@/app/api/health/ready/route");
    const response = await GET();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ready" });
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("returns an uncached 503 without leaking database failure details", async () => {
    mocks.query.mockRejectedValue(new Error("postgresql://private-credential"));
    const { GET } = await import("@/app/api/health/ready/route");
    const response = await GET();
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ status: "unavailable" });
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });
});
