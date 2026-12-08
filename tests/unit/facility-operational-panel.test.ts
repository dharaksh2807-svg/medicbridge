import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FacilityOperationalPanel } from "@/components/facilities/facility-operational-cards";

describe("facility operational presentation boundary", () => {
  function render(
    inScope: boolean,
    available: boolean,
    loadState: "loading" | "loaded" | "error",
  ) {
    return renderToStaticMarkup(
      createElement(
        FacilityOperationalPanel,
        {
          facilityCode: "DEMO-A",
          inScope,
          available,
          loadState,
        },
        createElement("p", null, "Scoped inventory content"),
      ),
    );
  }
  it("keeps operational content hidden outside membership even if data is present", () => {
    const html = render(false, true, "loaded");
    expect(html).not.toContain("Scoped inventory content");
    expect(html).toContain("DEMO-A");
    expect(html).toContain("scope-restricted");
  });
  it("distinguishes loading and unavailable states from an authorized empty view", () => {
    expect(render(true, false, "loading")).toContain("Loading");
    expect(render(true, false, "error")).toContain("unavailable");
    expect(render(true, true, "loaded")).toBe(
      "<p>Scoped inventory content</p>",
    );
  });
});
