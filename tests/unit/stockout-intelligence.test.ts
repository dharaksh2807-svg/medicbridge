import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ApiFailure } from "@/server/api/errors";

const mocks = vi.hoisted(() => ({
  principal: vi.fn(),
  facilityFindMany: vi.fn(),
  medicineFindMany: vi.fn(),
  redirect: vi.fn(),
  setCustomBreadcrumbLabel: vi.fn(),
  setActiveFacilityId: vi.fn(),
  setForecastHorizon: vi.fn(),
}));

vi.mock("@/server/auth/session", () => ({ requirePrincipal: mocks.principal }));
vi.mock("@/server/db/client", () => ({
  getDb: () => ({
    facility: { findMany: mocks.facilityFindMany },
    medicine: { findMany: mocks.medicineFindMany },
  }),
}));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/components/navigation/shell-context", () => ({
  useShell: () => ({
    activeFacilityId: null,
    setActiveFacilityId: mocks.setActiveFacilityId,
    forecastHorizon: 14,
    setForecastHorizon: mocks.setForecastHorizon,
    setCustomBreadcrumbLabel: mocks.setCustomBreadcrumbLabel,
  }),
}));

import StockoutIntelligencePage from "@/app/(dashboard)/intelligence/stockout/page";
import {
  StockoutApiError,
  StockoutDashboard,
  StockoutPredictionDetail,
  fetchStockoutRisks,
  filterStockoutRisks,
  summarizeStockoutCounts,
} from "@/components/intelligence/stockout";
import {
  MOCK_STOCKOUT_DETAILS,
  MOCK_STOCKOUT_RISK_ITEMS,
  alignMockDetailsWithScope,
} from "../fixtures/stockout-mock-data";

beforeEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

describe("Stockout Intelligence fixtures & domain boundary integrity", () => {
  it("covers all four risk tiers and clearly separates actual stockout, predicted stockout, safety breach, and insufficient data", () => {
    const counts = summarizeStockoutCounts(MOCK_STOCKOUT_RISK_ITEMS);
    expect(counts.critical).toBeGreaterThan(0);
    expect(counts.high).toBeGreaterThan(0);
    expect(counts.moderate).toBeGreaterThan(0);
    expect(counts.low).toBeGreaterThan(0);

    expect(counts.actualStockout).toBeGreaterThan(0);
    expect(counts.predictedStockout).toBeGreaterThan(0);
    expect(counts.safetyStockBreach).toBeGreaterThan(0);
    expect(counts.insufficientData).toBeGreaterThan(0);

    const actual = MOCK_STOCKOUT_DETAILS.find(
      (d) => d.conditionStatus === "ACTUAL_STOCKOUT",
    )!;
    expect(actual.inventory.usableAvailableQuantity).toBe(0);
    expect(actual.forecast.projectedStockoutAt).toBeNull();

    const insufficient = MOCK_STOCKOUT_DETAILS.find(
      (d) => d.conditionStatus === "INSUFFICIENT_DATA",
    )!;
    expect(insufficient.forecast.dataQuality).toBe("INSUFFICIENT");
    expect(insufficient.averageDailyUsageDisplay).toBeNull();
    expect(insufficient.forecast.daysOfSupply).toBeNull();
    expect(insufficient.forecast.projectedStockoutAt).toBeNull();
    expect(insufficient.forecast.safetyStockBreachAt).toBeNull();
    expect(
      insufficient.historicalConsumption.some(
        (pt) => !pt.observed && pt.quantity === null,
      ),
    ).toBe(true);

    const safetyBreachWithInbound = MOCK_STOCKOUT_DETAILS.find(
      (d) =>
        d.conditionStatus === "SAFETY_STOCK_BREACH" &&
        d.confirmedInboundTotal > 0,
    )!;
    expect(safetyBreachWithInbound.confirmedInboundSupply.length).toBeGreaterThan(
      0,
    );
    expect(safetyBreachWithInbound.inventory.usableAvailableQuantity).toBeGreaterThan(
      0,
    );

    const draftExcluded = MOCK_STOCKOUT_DETAILS.find(
      (d) => d.medicine.canonicalCode === "SYN-MED-02",
    )!;
    expect(draftExcluded.confirmedInboundTotal).toBe(0);
    expect(
      draftExcluded.unconfirmedSupply.some((u) => u.status === "DRAFT"),
    ).toBe(true);
  });

  it("filters deterministically by facility, medicine, risk level, condition status, and query", () => {
    const first = MOCK_STOCKOUT_RISK_ITEMS[0];
    const byFacility = filterStockoutRisks(MOCK_STOCKOUT_RISK_ITEMS, {
      facilityId: first.facility.id,
      medicineId: null,
      priority: "ALL",
      conditionStatus: "ALL",
      horizon: 14,
      query: "",
    });
    expect(byFacility.length).toBeGreaterThan(0);
    expect(byFacility.every((r) => r.facility.id === first.facility.id)).toBe(
      true,
    );

    const byMedicine = filterStockoutRisks(MOCK_STOCKOUT_RISK_ITEMS, {
      facilityId: null,
      medicineId: first.medicine.id,
      priority: "ALL",
      conditionStatus: "ALL",
      horizon: 14,
      query: "",
    });
    expect(byMedicine.length).toBe(1);
    expect(byMedicine[0].id).toBe(first.id);

    const byInsufficient = filterStockoutRisks(MOCK_STOCKOUT_RISK_ITEMS, {
      facilityId: null,
      medicineId: null,
      priority: "ALL",
      conditionStatus: "INSUFFICIENT_DATA",
      horizon: 14,
      query: "",
    });
    expect(byInsufficient.length).toBeGreaterThan(0);
    expect(
      byInsufficient.every((r) => r.conditionStatus === "INSUFFICIENT_DATA"),
    ).toBe(true);
  });

  it("aligns mock fixtures to DB facility IDs and fails closed for non-admin empty scope", () => {
    const emptyScoped = alignMockDetailsWithScope({
      isPlatformAdmin: false,
      accessibleFacilities: [],
      medicines: [],
    });
    expect(emptyScoped).toEqual([]);

    const dbFacilityId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const scopedA = alignMockDetailsWithScope({
      isPlatformAdmin: false,
      accessibleFacilities: [
        {
          id: dbFacilityId,
          code: "DEMO-A",
          name: "DB Central Community Hospital",
          type: "COMMUNITY_HOSPITAL",
          status: "ACTIVE",
          latitude: 23.26,
          longitude: 77.41,
          address: "Sector 1",
          storageCapabilities: ["AMBIENT"],
        },
      ],
    });
    expect(scopedA.length).toBeGreaterThan(0);
    expect(scopedA.every((item) => item.facility.id === dbFacilityId)).toBe(true);
    expect(scopedA.every((item) => item.facility.code === "DEMO-A")).toBe(true);
  });
});

describe("Stockout API client behavior", () => {
  const defaultFilters = {
    facilityId: null,
    medicineId: null,
    priority: "ALL" as const,
    conditionStatus: "ALL" as const,
    horizon: 14 as const,
    query: "",
  };

  it("falls back to mock preview on 404 without throwing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status: 404 })),
    );
    const res = await fetchStockoutRisks(
      defaultFilters,
      MOCK_STOCKOUT_RISK_ITEMS,
      { allowMockFallback: true },
    );
    expect(res.meta.source).toBe("MOCK_PREVIEW");
    expect(res.items.length).toBe(MOCK_STOCKOUT_RISK_ITEMS.length);
  });

  it("propagates 403 FORBIDDEN without falling back to mock fixtures", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            error: {
              code: "FORBIDDEN",
              message: "Facility access denied.",
              requestId: "req-403",
            },
          }),
          { status: 403, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );
    await expect(
      fetchStockoutRisks(defaultFilters, MOCK_STOCKOUT_RISK_ITEMS),
    ).rejects.toBeInstanceOf(StockoutApiError);
  });

  it("accepts live 200 API payloads and marks source LIVE_API", async () => {
    const liveItem = {
      ...MOCK_STOCKOUT_RISK_ITEMS[0],
      isMockFixture: false,
    };
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ data: [liveItem] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );
    const res = await fetchStockoutRisks(
      defaultFilters,
      MOCK_STOCKOUT_RISK_ITEMS,
      { allowMockFallback: true },
    );
    expect(res.meta.source).toBe("LIVE_API");
    expect(res.items).toHaveLength(1);
    expect(res.items[0].isMockFixture).toBe(false);
  });
});

describe("Stockout Intelligence server page & UI rendering", () => {
  it("redirects unauthenticated visitors to /login before database queries", async () => {
    mocks.principal.mockRejectedValue(
      new ApiFailure(401, "UNAUTHENTICATED", "Sign in required"),
    );
    mocks.redirect.mockImplementation(() => {
      throw new Error("redirect");
    });

    await expect(StockoutIntelligencePage({})).rejects.toThrow("redirect");
    expect(mocks.facilityFindMany).not.toHaveBeenCalled();
    expect(mocks.medicineFindMany).not.toHaveBeenCalled();
  });

  it("enforces facility scope on server and prevents out-of-scope data exposure", async () => {
    mocks.principal.mockResolvedValue({
      id: "officer-a",
      roles: ["INVENTORY_OFFICER"],
      facilityIds: ["fac-a-db"],
    });
    mocks.facilityFindMany.mockResolvedValue([
      {
        id: "fac-a-db",
        code: "DEMO-A",
        name: "Synthetic Central Community Hospital",
        type: "COMMUNITY_HOSPITAL",
        status: "ACTIVE",
        latitude: 23.2599,
        longitude: 77.4126,
        address: "Sector 1",
        storageCapabilities: ["AMBIENT", "COLD_CHAIN"],
      },
    ]);
    mocks.medicineFindMany.mockResolvedValue([]);

    const html = renderToStaticMarkup(
      await StockoutIntelligencePage({
        searchParams: Promise.resolve({ facilityId: "other-fac-id" }),
      }),
    );

    expect(html).toContain("Stockout Intelligence");
    expect(html).toContain("DEMO-A");
    expect(html).not.toContain("DEMO-J");
    expect(html).not.toContain("DEMO-F");
    expect(mocks.facilityFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: { in: ["fac-a-db"] }, status: "ACTIVE" },
      }),
    );
  });

  it("renders fail-closed empty scope banner when non-admin has zero memberships", async () => {
    mocks.principal.mockResolvedValue({
      id: "unassigned-user",
      roles: ["FACILITY_MANAGER"],
      facilityIds: [],
    });
    mocks.medicineFindMany.mockResolvedValue([]);

    const html = renderToStaticMarkup(await StockoutIntelligencePage({}));

    expect(html).toContain("No Active Facility Scope Assigned");
    expect(mocks.facilityFindMany).not.toHaveBeenCalled();
  });

  it("renders all required sections in StockoutDashboard and StockoutPredictionDetail", () => {
    const dashboardHtml = renderToStaticMarkup(
      React.createElement(StockoutDashboard, {
        initialDetails: MOCK_STOCKOUT_DETAILS,
        accessibleFacilities: [],
        medicinesCatalog: [],
        isPlatformAdmin: true,
        canRecalculate: true,
        allowMockPreview: true,
      }),
    );

    expect(dashboardHtml).toContain("Critical Risk");
    expect(dashboardHtml).toContain("High Risk");
    expect(dashboardHtml).toContain("Moderate Risk");
    expect(dashboardHtml).toContain("Low Risk");
    expect(dashboardHtml).toContain("Actual Stockout");
    expect(dashboardHtml).toContain("Predicted Stockout");
    expect(dashboardHtml).toContain("Safety-Stock Breach");
    expect(dashboardHtml).toContain("Insufficient Forecasting Data");
    expect(dashboardHtml).toContain("Stockout Risk Watchlist");
    expect(dashboardHtml).toContain("Projected Inventory Burn-Down");
    expect(dashboardHtml).toContain("Historical Consumption");
    expect(dashboardHtml).toContain("Demand Forecast");
    expect(dashboardHtml).toContain("Confirmed Incoming Supply Schedule");
    expect(dashboardHtml).toContain("Forecast Assumptions &amp; Data Quality");

    const insufficientDetail = MOCK_STOCKOUT_DETAILS.find(
      (d) => d.conditionStatus === "INSUFFICIENT_DATA",
    )!;
    const insufficientHtml = renderToStaticMarkup(
      React.createElement(StockoutPredictionDetail, {
        detail: insufficientDetail,
        horizonDays: 14,
      }),
    );
    expect(insufficientHtml).toContain(
      "Insufficient Forecasting Data — Stockout Date Suppressed",
    );
    expect(insufficientHtml).toContain("Not Predicted");
    expect(insufficientHtml).toContain("Unavailable");
  });
});
