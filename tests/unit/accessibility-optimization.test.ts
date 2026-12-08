import * as React from "react";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CardTitle } from "@/components/shared/card";
import { DataTable } from "@/components/shared/data-table";
import { SimulatorClient } from "@/components/simulation/simulator-client";

describe("targeted accessibility regressions", () => {
  it("uses section-level card headings under the page h1", () => {
    expect(
      renderToStaticMarkup(React.createElement(CardTitle, null, "Section")),
    ).toMatch(/^<h2/);
  });
  it("makes mobile selectable rows keyboard-operable and desktop scrolling focusable", () => {
    const html = renderToStaticMarkup(
      React.createElement(DataTable<{ id: string }>, {
        data: [{ id: "one" }],
        columns: [{ id: "name", header: "Name", renderCell: (r) => r.id }],
        getRowId: (r) => r.id,
        onRowClick: () => {},
        caption: "Example inventory",
      }),
    );
    expect(html).toContain('role="button"');
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain('aria-label="Example inventory"');
    expect(html).toContain('role="region"');
  });
  it("allows simulator cards and long facility selectors to shrink on mobile", () => {
    const html = renderToStaticMarkup(
      React.createElement(SimulatorClient, {
        facilities: [{ id: "one", code: "A", name: "A long facility" }],
        isAdmin: true,
      }),
    );
    expect(html).toContain("min-w-0");
    expect(html).toContain("flex-col");
    expect(html).toContain("max-w-full");
  });
});
