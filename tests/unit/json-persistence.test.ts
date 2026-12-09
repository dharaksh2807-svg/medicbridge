import { describe, expect, it } from "vitest";
import { toJsonObject } from "@/server/db/json";

describe("validated JSON persistence boundary", () => {
  it("preserves JSON data while serializing dates and omitted optional fields", () => {
    expect(
      toJsonObject({
        asOf: new Date("2026-12-06T00:00:00Z"),
        optional: undefined,
        flags: [true, null],
        nested: { quantity: 26 },
      }),
    ).toEqual({
      asOf: "2026-12-06T00:00:00.000Z",
      flags: [true, null],
      nested: { quantity: 26 },
    });
  });
  it.each([null, "opaque", 7, []])(
    "rejects a non-object persistence envelope",
    (value) => {
      expect(() => toJsonObject(value)).toThrow();
    },
  );
  it("rejects cyclic values before a database write can occur", () => {
    const value: Record<string, unknown> = {};
    value.self = value;
    expect(() => toJsonObject(value)).toThrow();
  });
});
