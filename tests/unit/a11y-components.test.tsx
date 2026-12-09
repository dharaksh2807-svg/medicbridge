import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StockoutTrendChart } from "@/components/dashboard/stockout-trend-chart";
import { AiAdvisoryCard } from "@/components/shared/card";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { ErrorState } from "@/components/shared/error-state";
import { ProcurementSupplyChart } from "@/components/procurement/procurement-charts";

describe("Accessibility component structural regression checks", () => {
  it("renders StockoutTrendChart without interactive focusable descendants inside role=img", () => {
    const html = renderToStaticMarkup(
      <StockoutTrendChart
        horizonDays={14}
        points={[
          {
            dayOffset: 0,
            label: "Dec 6",
            date: "2026-12-06",
            criticalShortages: 2,
            safetyBreaches: 3,
            coveredByInbound: 1,
          },
        ]}
      />,
    );

    expect(html).not.toMatch(/<svg[^>]*role="img"/);
    expect(html).toContain('aria-label="Projected stockout trend chart over 14 days"');
    expect(html).toContain('role="button"');
  });

  it("supports configurable headingLevel on EmptyState to preserve heading hierarchy", () => {
    const html = renderToStaticMarkup(
      <EmptyState
        headingLevel="h2"
        variant="healthy"
        title="No proposals awaiting approval"
      />,
    );

    expect(html).toContain("<h2");
    expect(html).not.toContain("<h3");
  });

  it("keeps DataTable mobile row selection button separate from nested links/buttons and exposes sr-only header when empty", () => {
    interface Row {
      id: string;
      name: string;
    }
    const columns: DataTableColumn<Row>[] = [
      {
        id: "name",
        header: "Item",
        renderCell: (r) => <a href={`/items/${r.id}`}>{r.name}</a>,
      },
      {
        id: "actions",
        header: "",
        renderCell: (r) => <button type="button">Inspect {r.id}</button>,
      },
    ];

    const html = renderToStaticMarkup(
      <DataTable
        data={[{ id: "1", name: "Insulin" }]}
        columns={columns}
        getRowId={(r) => r.id}
        onRowClick={() => {}}
        caption="Test table"
      />,
    );

    expect(html).toContain('<span class="sr-only">Actions</span>');
    // The mobile role="button" selector must not enclose the row anchor link
    const roleBtnMatch = html.match(/<div role="button"[\s\S]*?<\/div>/);
    expect(roleBtnMatch).not.toBeNull();
    expect(roleBtnMatch?.[0]).not.toContain("<a ");
    expect(roleBtnMatch?.[0]).not.toContain("<button");
  });

  it("does not emit invalid ARIA role attributes on ProcurementSupplyComparisonChart data", () => {
    const record = {
      id: "rec-1",
      code: "REC-001",
      provenance: "ESTIMATED",
      reviewStatus: "PENDING_REVIEW",
      facility: { id: "f1", code: "DEMO-A", name: "Central", type: "HOSPITAL", status: "ACTIVE" },
      medicine: {
        id: "m1",
        canonicalCode: "MED-01",
        genericName: "Insulin",
        displayName: "Insulin 100 IU",
        strength: "100 IU",
        dosageForm: "Vial",
        unitOfMeasure: "VIAL",
        criticality: "CRITICAL",
        storageRequirements: ["COLD_CHAIN"],
      },
      recommendation: {
        facilityId: "f1",
        medicineId: "m1",
        supplierId: "s1",
        usableAvailableQuantity: 20,
        projectedDemandDuringLeadTime: 40,
        safetyStockQuantity: 25,
        suggestedOrderQuantity: 60,
        estimatedCostMinor: 60000,
        currency: "INR",
        reasonCodes: ["LEAD_TIME_STOCKOUT"],
      },
      confirmedIncomingOrdersQuantity: 10,
      approvedIncomingTransfersQuantity: 5,
      unapprovedTransfersQuantity: 15,
      unapprovedOrdersQuantity: 0,
      supplierOptions: [],
    } as unknown as Parameters<typeof ProcurementSupplyChart>[0]["record"];

    const html = renderToStaticMarkup(
      <ProcurementSupplyChart record={record} selectedQuantity={60} />,
    );
    expect(html).not.toContain('role="Counted Supply"');
  });

  it("renders ErrorState and AiAdvisoryCard with h2 by default and configurable headingLevel", () => {
    const defaultErrorHtml = renderToStaticMarkup(
      <ErrorState kind="not_found" title="Record not found (404)" />,
    );
    expect(defaultErrorHtml).toContain("<h2");
    expect(defaultErrorHtml).not.toContain("<h3");

    const nestedErrorHtml = renderToStaticMarkup(
      <ErrorState kind="error" headingLevel="h3" title="Panel error" />,
    );
    expect(nestedErrorHtml).toContain("<h3");

    const defaultAiHtml = renderToStaticMarkup(
      <AiAdvisoryCard title="Procurement Decision Rationale">
        <p>Explanation text</p>
      </AiAdvisoryCard>,
    );
    expect(defaultAiHtml).toContain("<h2");
    expect(defaultAiHtml).not.toContain("<h3");

    const nestedAiHtml = renderToStaticMarkup(
      <AiAdvisoryCard title="Nested AI Rationale" headingLevel="h3">
        <p>Explanation text</p>
      </AiAdvisoryCard>,
    );
    expect(nestedAiHtml).toContain("<h3");
  });
});
