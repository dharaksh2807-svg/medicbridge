import { describe, expect, it } from "vitest";
import { z } from "zod";
import { ApiFailure, errorResponse } from "@/server/api/errors";

describe("server API error boundary", () => {
  it.each([
    ["P2002", 409, "DUPLICATE_RECORD"],
    ["P2003", 422, "INVALID_REFERENCE"],
    ["P2025", 404, "NOT_FOUND"],
    ["P2034", 409, "CONCURRENT_MODIFICATION"],
  ])(
    "maps database code %s without exposing the original payload",
    async (code, status, expectedCode) => {
      const response = errorResponse(
        {
          code,
          message: "private database details",
          connection: "private-connection",
        },
        "request-boundary",
      );
      expect(response.status).toBe(status);
      const text = await response.text();
      expect(JSON.parse(text).error).toMatchObject({
        code: expectedCode,
        requestId: "request-boundary",
      });
      expect(text).not.toContain("private");
      expect(response.headers.get("cache-control")).toBe("no-store");
    },
  );
  it.each(["40P01", "40001", "55P03"])(
    "maps transactional conflict %s to retry-safe errors",
    async (code) => {
      const response = errorResponse({
        code: "P2010",
        meta: { code, message: "private query" },
      });
      expect(response.status).toBe(409);
      expect((await response.json()).error.code).toBe(
        "CONCURRENT_MODIFICATION",
      );
    },
  );
  it("sanitizes unexpected failures and validation input", async () => {
    const unexpected = errorResponse(new Error("private credentials"));
    expect(unexpected.status).toBe(500);
    expect(await unexpected.text()).not.toContain("private credentials");
    const parsed = z
      .object({ quantity: z.number() })
      .safeParse({ quantity: "private input" });
    if (parsed.success) throw new Error("Expected a validation failure");
    const validation = errorResponse(parsed.error);
    expect(validation.status).toBe(422);
    expect(await validation.text()).not.toContain("private input");
  });
  it("preserves authorized domain errors and retry guidance", async () => {
    const response = errorResponse(
      new ApiFailure(429, "RATE_LIMITED", "Retry later."),
      "known-request",
    );
    expect(response.headers.get("retry-after")).toBe("60");
    expect(await response.json()).toEqual({
      error: {
        code: "RATE_LIMITED",
        message: "Retry later.",
        requestId: "known-request",
      },
    });
  });
});
