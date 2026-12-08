import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FacilityKpis } from "@/components/facilities/facility-kpis";
import {
  FALLBACK_FACILITIES,
  mergeFacilitiesWithMetrics,
} from "@/components/facilities/mock-facilities-data";

const summary = mergeFacilitiesWithMetrics([FALLBACK_FACILITIES[0]], {
  globalScope: true,
  facilityIds: [],
  roles: ["PLATFORM_ADMIN"],
})[0];
describe("facility KPI availability policy", () => {
  it("renders restricted, loading and error states without displaying stock totals", () => {
    for (const [inScope, loadState, expected] of [
      [false, "loaded", "Restricted"],
      [true, "loading", "Loading..."],
      [true, "error", "Unavailable"],
    ] as const) {
      const html = renderToStaticMarkup(
        createElement(FacilityKpis, {
          summary: {
            ...summary,
            isInUserScope: inScope,
            stockedMedicineCount: 987654,
          },
          hasOperationalData: false,
          detailLoadState: loadState,
        }),
      );
      expect(html).toContain(expected);
      expect(html).not.toContain("987654");
    }
  });
  it("keeps unavailable surplus separate from authoritative stock and shortage metrics", () => {
    const html = renderToStaticMarkup(
      createElement(FacilityKpis, {
        summary: {
          ...summary,
          stockedMedicineCount: 123,
          surplusMetricsAvailable: false,
          criticalShortageCount: 2,
        },
        hasOperationalData: true,
        detailLoadState: "loaded",
      }),
    );
    expect(html).toContain("123");
    expect(html).toContain("2 Critical Imminent");
    expect(html).toContain("Unavailable");
  });
});
