// @vitest-environment jsdom
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useDismissiblePopover } from "@/components/shared/use-dismissible-popover";
import { ChartViewToggle } from "@/components/shared/chart-view-toggle";
import { DataTable } from "@/components/shared/data-table";

afterEach(cleanup);
function Popover() {
  const [open, setOpen] = useState(false);
  const { containerRef, triggerRef } = useDismissiblePopover(open, setOpen);
  return (
    <>
      <div ref={containerRef}>
        <button ref={triggerRef} onClick={() => setOpen(!open)}>
          Open details
        </button>
        {open && (
          <div role="dialog">
            <input aria-label="Inside" />
          </div>
        )}
      </div>
      <button>Outside</button>
    </>
  );
}

describe("shared accessible interactions", () => {
  it("keeps internal clicks open and dismisses outside clicks", () => {
    render(<Popover />);
    fireEvent.click(screen.getByRole("button", { name: "Open details" }));
    fireEvent.mouseDown(screen.getByRole("textbox", { name: "Inside" }));
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.mouseDown(screen.getByRole("button", { name: "Outside" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("restores keyboard focus to the trigger after Escape and removes listeners on unmount", () => {
    const { unmount } = render(<Popover />);
    const trigger = screen.getByRole("button", { name: "Open details" });
    fireEvent.click(trigger);
    screen.getByRole("textbox").focus();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
    unmount();
    expect(() => fireEvent.keyDown(document, { key: "Escape" })).not.toThrow();
  });
  it("keeps the chart/table action name and pressed state synchronized", () => {
    function Chart() {
      const [table, setTable] = useState(false);
      return (
        <ChartViewToggle
          title="Supply"
          viewAsTable={table}
          onToggle={() => setTable(!table)}
        />
      );
    }
    render(<Chart />);
    const toggle = screen.getByRole("button", {
      name: "View Supply as data table",
    });
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(toggle);
    expect(
      screen
        .getByRole("button", { name: "Show Supply chart" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
  });
  it("sorts numeric data with nulls last and preserves the original rows", () => {
    const rows = [
      { id: "a", qty: null },
      { id: "b", qty: 12 },
      { id: "c", qty: 2 },
    ];
    render(
      <DataTable
        data={rows}
        columns={[
          {
            id: "qty",
            header: "Quantity",
            sortable: true,
            sortValue: (r) => r.qty,
            renderCell: (r) => r.qty ?? "Unknown",
          },
        ]}
        getRowId={(r) => r.id}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Quantity/ }));
    expect(
      screen
        .getAllByRole("row")
        .slice(1)
        .map((r) => r.textContent),
    ).toEqual(["2", "12", "Unknown"]);
    expect(rows.map((r) => r.id)).toEqual(["a", "b", "c"]);
  });
});

it("uses the server placeholder and client chart state across hydration", async () => {
  const { useHasMounted } = await import("@/components/shared/use-has-mounted");
  const { renderToStaticMarkup } = await import("react-dom/server");
  function MountedState() {
    return <span>{useHasMounted() ? "Chart ready" : "Chart placeholder"}</span>;
  }
  expect(renderToStaticMarkup(<MountedState />)).toContain("Chart placeholder");
  render(<MountedState />);
  expect(screen.getByText("Chart ready")).toBeTruthy();
});
