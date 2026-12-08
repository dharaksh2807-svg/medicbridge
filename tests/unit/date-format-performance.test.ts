import { describe, expect, it, vi } from "vitest";
import { extractFacilityDateFromTimestamp } from "@/domain/forecasting/date-utils";

describe("facility calendar formatter reuse", () => {
  it("reuses a timezone formatter across projections while respecting local midnight", () => {
    const formatter = vi.spyOn(Intl, "DateTimeFormat");
    try {
      expect(
        extractFacilityDateFromTimestamp(
          "2026-12-06T09:59:59Z",
          "Pacific/Kiritimati",
        ),
      ).toBe("2026-12-06");
      expect(
        extractFacilityDateFromTimestamp(
          "2026-12-06T10:00:00Z",
          "Pacific/Kiritimati",
        ),
      ).toBe("2026-12-07");
      expect(formatter).toHaveBeenCalledTimes(1);
    } finally {
      formatter.mockRestore();
    }
  });
  it("preserves DST boundaries, invalid-input rejection and timezone isolation", () => {
    expect(
      extractFacilityDateFromTimestamp(
        "2026-03-08T04:59:59Z",
        "America/New_York",
      ),
    ).toBe("2026-03-07");
    expect(
      extractFacilityDateFromTimestamp(
        "2026-03-08T05:00:00Z",
        "America/New_York",
      ),
    ).toBe("2026-03-08");
    expect(
      extractFacilityDateFromTimestamp("2026-03-08T05:00:00Z", "Asia/Kolkata"),
    ).toBe("2026-03-08");
    expect(() => extractFacilityDateFromTimestamp("invalid", "UTC")).toThrow();
    expect(() =>
      extractFacilityDateFromTimestamp("2026-03-08T05:00:00Z", "Invalid/Zone"),
    ).toThrow();
  });
});
