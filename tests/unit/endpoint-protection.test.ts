import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ principal: vi.fn(), consume: vi.fn() }));
vi.mock("@/server/auth/session", () => ({ requirePrincipal: mocks.principal }));
vi.mock("@/server/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/server/api/rate-limit", () => ({ consumeRateLimit: mocks.consume }));
import { endpoint } from "@/server/api/endpoint";
import { ApiFailure } from "@/server/api/errors";
const context = { params: Promise.resolve({}) };
const request = (body = "{}", headers = {}) =>
  new Request("http://localhost/api/v1/simulations", {
    method: "POST",
    body,
    headers: { "content-type": "application/json", ...headers },
  });
beforeEach(() => {
  mocks.principal
    .mockReset()
    .mockResolvedValue({
      id: "actor",
      roles: ["PLATFORM_ADMIN"],
      facilityIds: [],
    });
  mocks.consume.mockReset().mockReturnValue(true);
});
describe("authenticated request resource guards", () => {
  it("returns a no-store 429 with retry guidance before invoking expensive work", async () => {
    mocks.consume.mockReturnValue(false);
    const handler = vi.fn();
    const response = await endpoint(handler, { rateLimit: true })(
      request(),
      context,
    );
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("60");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect((await response.json()).error.code).toBe("RATE_LIMITED");
    expect(handler).not.toHaveBeenCalled();
    expect(mocks.consume).toHaveBeenCalledWith(
      "operation:actor:/api/v1/simulations",
      20,
    );
  });
  it("keeps authentication ahead of throttling and does not throttle ordinary idempotent operations", async () => {
    mocks.principal.mockRejectedValueOnce(
      new ApiFailure(401, "UNAUTHENTICATED", "Sign in required."),
    );
    expect(
      (await endpoint(vi.fn(), { rateLimit: true })(request(), context)).status,
    ).toBe(401);
    expect(mocks.consume).not.toHaveBeenCalled();
    const handler = vi.fn().mockResolvedValue({ preserved: true });
    expect((await endpoint(handler)(request(), context)).status).toBe(200);
    expect(mocks.consume).not.toHaveBeenCalled();
  });
  it("rejects oversized and cross-origin input before the service runs", async () => {
    const handler = vi.fn();
    expect(
      (await endpoint(handler)(request("x".repeat(65_537)), context)).status,
    ).toBe(413);
    expect(
      (
        await endpoint(handler)(
          request("{}", { origin: "https://foreign.invalid" }),
          context,
        )
      ).status,
    ).toBe(403);
    expect(handler).not.toHaveBeenCalled();
  });
});
