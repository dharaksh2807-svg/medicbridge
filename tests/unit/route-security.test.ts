import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OsrmRoutingProvider } from "@/domain/logistics/distance";

const mocks = vi.hoisted(() => ({
  consume: vi.fn(),
  requirePrincipal: vi.fn(),
  logisticsEstimate: vi.fn(),
  redistributionDetail: vi.fn(),
  revalidateRecommendation: vi.fn(),
}));

vi.mock("@/server/api/rate-limit", () => ({
  consumeRateLimit: mocks.consume,
}));

vi.mock("@/server/auth/session", () => ({
  requirePrincipal: mocks.requirePrincipal,
}));

vi.mock("@/server/db/client", () => ({
  getDb: () => ({}),
}));

vi.mock("@/server/clock", () => ({
  fixedClock: () => ({ now: () => new Date("2026-12-06T00:00:00.000Z") }),
  getClock: () => ({ now: () => new Date("2026-12-06T00:00:00.000Z") }),
}));

vi.mock("@/server/services/logistics-network", () => ({
  logisticsEstimate: mocks.logisticsEstimate,
  logisticsNetwork: vi.fn(),
}));

vi.mock("@/server/services/redistribution", () => ({
  loadRedistribution: vi.fn(),
  generateRedistribution: vi.fn(),
  redistributionDetail: mocks.redistributionDetail,
  revalidateRecommendation: mocks.revalidateRecommendation,
}));

function walkRouteFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      out.push(...walkRouteFiles(full));
    } else if (entry === "route.ts") {
      out.push(full);
    }
  }
  return out.sort();
}

function jsonPostRequest(path: string, body: string = "{}") {
  return new NextRequest(`http://localhost${path}`, {
    method: "POST",
    body,
    headers: {
      "content-type": "application/json",
      origin: "http://localhost",
    },
  });
}

describe("API route security, runtime declarations, and OSRM provider safety", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requirePrincipal.mockResolvedValue({
      id: "user-1",
      email: "admin@demo.invalid",
      name: "Admin",
      roles: ["PLATFORM_ADMIN"],
      facilityIds: [],
    });
    mocks.consume.mockReturnValue(false);
  });

  it("declares nodejs runtime explicitly on every /api/v1 route handler", () => {
    const files = walkRouteFiles(join(process.cwd(), "src/app/api/v1"));
    expect(files.length).toBeGreaterThan(30);

    for (const file of files) {
      const source = readFileSync(file, "utf8");
      expect(
        source,
        `Missing explicit runtime = "nodejs" in ${file}`,
      ).toMatch(/export\s+const\s+runtime\s*=\s*["']nodejs["']/);
    }
  });

  it("enforces rate limiting on expensive logistics and redistribution POST endpoints", async () => {
    const { POST: postRouteEstimate } = await import(
      "@/app/api/v1/logistics/route-estimates/route"
    );
    const { POST: postTransportEstimate } = await import(
      "@/app/api/v1/logistics/transport-estimates/route"
    );
    const { POST: postCostEstimate } = await import(
      "@/app/api/v1/logistics/cost-estimates/route"
    );
    const { POST: postRefresh } = await import(
      "@/app/api/v1/redistribution/recommendations/[id]/refresh/route"
    );
    const { POST: postRevalidate } = await import(
      "@/app/api/v1/redistribution/recommendations/[id]/revalidate/route"
    );

    const id = "11111111-1111-4111-8111-111111111111";
    const responses = await Promise.all([
      postRouteEstimate(jsonPostRequest("/api/v1/logistics/route-estimates"), {
        params: Promise.resolve({}),
      }),
      postTransportEstimate(
        jsonPostRequest("/api/v1/logistics/transport-estimates"),
        { params: Promise.resolve({}) },
      ),
      postCostEstimate(jsonPostRequest("/api/v1/logistics/cost-estimates"), {
        params: Promise.resolve({}),
      }),
      postRefresh(
        jsonPostRequest(`/api/v1/redistribution/recommendations/${id}/refresh`),
        { params: Promise.resolve({ id }) },
      ),
      postRevalidate(
        jsonPostRequest(
          `/api/v1/redistribution/recommendations/${id}/revalidate`,
        ),
        { params: Promise.resolve({ id }) },
      ),
    ]);

    for (const res of responses) {
      expect(res.status).toBe(429);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(res.headers.get("retry-after")).toBe("60");
    }

    expect(mocks.logisticsEstimate).not.toHaveBeenCalled();
    expect(mocks.redistributionDetail).not.toHaveBeenCalled();
    expect(mocks.revalidateRecommendation).not.toHaveBeenCalled();
  });

  it("rejects non-HTTP(S) schemes and embedded credentials in OsrmRoutingProvider baseUrl", () => {
    expect(
      () => new OsrmRoutingProvider({ baseUrl: "file:///etc/passwd" }),
    ).toThrow(/http/i);
    expect(
      () =>
        new OsrmRoutingProvider({ baseUrl: "https://user:secret@osrm.example.com" }),
    ).toThrow(/credentials/i);
    expect(
      () => new OsrmRoutingProvider({ baseUrl: "https://router.project-osrm.org" }),
    ).not.toThrow();
  });
});
