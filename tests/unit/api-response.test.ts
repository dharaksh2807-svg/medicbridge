import { describe, expect, it } from "vitest";
import { readApiError, isUnmountedEndpointResponse } from "@/lib/api-response";

describe("shared API response decoding", () => {
  it("preserves structured authorization errors and request context", async () => {
    const response = Response.json(
      {
        error: {
          code: "FORBIDDEN",
          message: "Facility access denied.",
          requestId: "request-1",
          details: { facility: "A" },
        },
      },
      { status: 403 },
    );
    expect(await readApiError(response)).toEqual({
      code: "FORBIDDEN",
      message: "Facility access denied.",
      requestId: "request-1",
      details: { facility: "A" },
    });
  });
  it.each([null, [], { error: [] }, { error: { code: 42, message: {} } }])(
    "rejects malformed error fields without trusting them",
    async (payload) => {
      expect(
        await readApiError(Response.json(payload, { status: 500 })),
      ).toEqual({});
    },
  );
  it("handles HTML and invalid JSON failures", async () => {
    expect(
      await readApiError(new Response("unavailable", { status: 502 })),
    ).toEqual({});
    expect(
      await readApiError(
        new Response("{", {
          status: 500,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    ).toEqual({});
  });
  it("distinguishes a mounted 404 and leaves its body readable", async () => {
    const response = Response.json(
      { error: { code: "NOT_FOUND", message: "Missing" } },
      { status: 404 },
    );
    expect(await isUnmountedEndpointResponse(response)).toBe(false);
    expect((await response.json()).error.code).toBe("NOT_FOUND");
  });
  it.each([404, 405, 501])(
    "classifies unavailable HTML endpoint %i",
    async (status) => {
      expect(
        await isUnmountedEndpointResponse(
          new Response("not mounted", { status }),
        ),
      ).toBe(true);
    },
  );
  it("never treats authentication, validation or server errors as an unmounted route", async () => {
    for (const status of [401, 403, 409, 422, 500]) {
      expect(
        await isUnmountedEndpointResponse(new Response("error", { status })),
      ).toBe(false);
    }
  });
});
