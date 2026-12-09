import { describe, expect, it, vi } from "vitest";
vi.mock("@/server/auth/session", () => ({
  requirePrincipal: async () => ({
    id: "evaluator",
    roles: ["AUDITOR"],
    facilityIds: [],
    isEvaluator: true,
  }),
}));
vi.mock("@/server/db/client", () => ({
  getDb: () => {
    throw new Error("Evaluator mutation reached database");
  },
}));
vi.mock("@/server/api/rate-limit", () => ({
  consumeRateLimit: vi.fn(() => true),
}));
import { consumeRateLimit } from "@/server/api/rate-limit";
const routes = import.meta.glob("../../src/app/api/v1/**/route.ts");
describe("evaluator operational mutation boundary", () => {
  it("denies every registered write operation before reading its body or entering a service", async () => {
    let checked = 0;
    for (const [path, load] of Object.entries(routes)) {
      if (path.endsWith("/explanations/route.ts")) continue;
      const route = (await load()) as Record<
        string,
        (
          request: Request,
          context: { params: Promise<Record<string, string>> },
        ) => Promise<Response>
      >;
      for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
        if (!route[method]) continue;
        const response = await route[method](
          new Request("http://localhost/api/v1/test", {
            method,
            body: "malformed",
            headers: { "content-type": "text/plain" },
          }),
          { params: Promise.resolve({}) },
        );
        expect(response.status, `${method} ${path}`).toBe(403);
        expect(response.headers.get("cache-control")).toBe("no-store");
        expect((await response.json()).error.code).toBe("FORBIDDEN");
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(25);
  });
  it("throttles evaluator explanation previews before database or provider work", async () => {
    vi.mocked(consumeRateLimit).mockReturnValue(false);
    const { POST } = await import("@/app/api/v1/explanations/route");
    const response = await POST(
      new Request("http://localhost/api/v1/explanations", {
        method: "POST",
        body: "{}",
        headers: { "content-type": "application/json" },
      }),
      { params: Promise.resolve({}) },
    );
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("60");
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});
