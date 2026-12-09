// @vitest-environment jsdom
import { resolveFacilityDetailFixture as resolveFacilityDetail } from "../fixtures/facility-ui-detail";
import React from "react";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FacilityDirectoryView } from "@/components/facilities/facility-directory-view";
import { FacilityDetailView } from "@/components/facilities/facility-detail-view";
import {
  applyLiveHealthToRecord,
  buildDirectoryRecordFromMetadata,
  fetchExecutiveDirectoryHealth,
  fetchFacilityLedgerFromApi,
  fetchLiveFacilitiesDirectoryFromApi,
  fetchLiveFacilityDetailPatch,
} from "@/components/facilities/live-hydration";
import { FALLBACK_FACILITIES } from "@/components/facilities/mock-facilities-data";
import { LogisticsMapWorkspace } from "@/components/logistics/logistics-map-workspace";
import {
  FALLBACK_LOGISTICS_FACILITIES,
  LOGISTICS_SCENARIO_AS_OF,
} from "@/components/logistics/mock-logistics-data";
import { ExpiryWorkspace } from "@/components/intelligence/expiry-workspace";
import { EmergencyWorkspace } from "@/components/intelligence/emergency-workspace";
import { StockoutDashboard } from "@/components/intelligence/stockout/stockout-dashboard";
import { MOCK_STOCKOUT_DETAILS } from "@/components/intelligence/stockout/mock-stockout-data";
import { MOCK_EXPIRY_BATCHES } from "@/components/intelligence/mock-intelligence-fixtures";
import {
  DataTable,
  type DataTableColumn,
} from "@/components/shared/data-table";

const FAC_0 = FALLBACK_FACILITIES[0];
const FAC_1 = FALLBACK_FACILITIES[1];

const STABLE_ROUTER = { push: vi.fn(), replace: vi.fn() };
const STABLE_SEARCH_PARAMS = new URLSearchParams();
const STABLE_PATHNAME = "/intelligence/expiry";
const STABLE_USER = {
  id: "55555555-5555-4555-8555-555555555555",
  name: "Platform Admin",
  email: "admin@demo.invalid",
  roles: ["PLATFORM_ADMIN" as const],
  facilityIds: FALLBACK_FACILITIES.map((f) => f.id),
};
const STABLE_EMPTY_ARR: never[] = [];
const STABLE_EMPTY_OBJ = {};
const WITH_SHELL_PARAMS = (h: string) => h;
const NOOP = () => {};

vi.mock("next/navigation", () => ({
  useRouter: () => STABLE_ROUTER,
  useSearchParams: () => STABLE_SEARCH_PARAMS,
  usePathname: () => STABLE_PATHNAME,
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    [k: string]: unknown;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/components/navigation/shell-context", () => ({
  useShell: () => ({
    mobileNavOpen: false,
    setMobileNavOpen: NOOP,
    sidebarCollapsed: false,
    setSidebarCollapsed: NOOP,
    toggleSidebarCollapsed: NOOP,
    searchOpen: false,
    setSearchOpen: NOOP,
    user: STABLE_USER,
    switchDemoRole: NOOP,
    facilities: FALLBACK_FACILITIES,
    accessibleFacilities: FALLBACK_FACILITIES,
    activeFacilityId: null,
    selectedFacility: null,
    setActiveFacilityId: NOOP,
    forecastHorizon: 14,
    setForecastHorizon: NOOP,
    hasActiveFilters: false,
    resetGlobalFilters: NOOP,
    withShellParams: WITH_SHELL_PARAMS,
    notifications: STABLE_EMPTY_ARR,
    unreadCount: 0,
    markNotificationRead: NOOP,
    markAllNotificationsRead: NOOP,
    searchItems: STABLE_EMPTY_ARR,
    navBadges: STABLE_EMPTY_OBJ,
    routingHealth: "SIMULATED_FALLBACK",
    customBreadcrumbLabels: STABLE_EMPTY_OBJ,
    setCustomBreadcrumbLabel: NOOP,
  }),
}));

vi.mock("recharts", async () => {
  const ReactMod = await import("react");
  const DivBox = ({ children }: { children?: React.ReactNode }) =>
    ReactMod.createElement("div", null, children);
  const SvgBox = ({ children }: { children?: React.ReactNode }) =>
    ReactMod.createElement("svg", null, children);
  return {
    ResponsiveContainer: DivBox,
    ComposedChart: SvgBox,
    AreaChart: SvgBox,
    BarChart: SvgBox,
    LineChart: SvgBox,
    XAxis: () => null,
    YAxis: () => null,
    CartesianGrid: () => null,
    Tooltip: () => null,
    Legend: () => null,
    ReferenceLine: () => null,
    Area: () => null,
    Bar: () => null,
    Line: () => null,
    Cell: () => null,
  };
});

function jsonRes(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("Facilities, Logistics, Stockout Dashboard, and DataTable UI interactions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    class ResizeObserverMock {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    vi.stubGlobal("ResizeObserver", ResizeObserverMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("exercises facilities live hydration helpers across happy paths and error/restricted branches", async () => {
    const sampleStockout = MOCK_STOCKOUT_DETAILS[0];
    const med = sampleStockout.medicine;

    const fetchSpy = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/api/v1/dashboard/executive")) {
        return jsonRes({
          data: {
            facilityHealth: [
              {
                facility: FAC_0,
                healthStatus: "AT_RISK",
                healthScore: 68,
                storageUtilizationPct: 62,
                stockedMedicineCount: 4,
                totalPhysicalUnits: 1200,
                totalUsableUnits: 1050,
                criticalShortageCount: 1,
                highShortageCount: 1,
                expiringBatchCount: 2,
                expiredBatchCount: 0,
                surplusSkuCount: 1,
                surplusTotalUnits: 140,
                pendingIncomingCount: 2,
                pendingOutgoingCount: 1,
                minDaysOfSupply: 3.5,
              },
            ],
          },
        });
      }
      if (url.includes("/ledger")) {
        return jsonRes({
          data: [
            {
              id: "led-1",
              batchId: "b-1",
              medicineId: med.id,
              eventType: "RECEIPT",
              physicalDelta: 50,
              reservedDelta: 0,
              quarantinedDelta: 0,
              expiredDelta: 0,
              reason: "Replenishment",
              referenceType: "PURCHASE_ORDER",
              referenceId: "PO-1",
              actorUserId: STABLE_USER.id,
              createdAt: "2026-12-05T10:00:00.000Z",
            },
          ],
        });
      }
      if (url.includes("/api/v1/facilities/") && url.includes("/inventory")) {
        return jsonRes({
          data: [
            {
              facilityId: FAC_0.id,
              medicineId: med.id,
              physicalQuantity: 100,
              reservedQuantity: 10,
              quarantinedQuantity: 0,
              expiredQuantity: 0,
              usableAvailableQuantity: 90,
              inTransitInboundQuantity: 0,
              asOf: "2026-12-06T00:00:00.000Z",
            },
          ],
          pagination: { page: 1, pageSize: 100, total: 1 },
        });
      }
      if (url.includes("/api/v1/facilities")) {
        return jsonRes({ data: [FAC_0, FAC_1] });
      }
      if (url.includes("/api/v1/medicines")) {
        return jsonRes({ data: [med] });
      }
      if (url.includes("/api/v1/intelligence/stockout")) {
        return jsonRes({
          asOf: "2026-12-06T00:00:00.000Z",
          data: [{ ...sampleStockout, facility: FAC_0, isMockFixture: false }],
        });
      }
      if (url.includes("/api/v1/intelligence/expiry")) {
        return jsonRes({
          data: {
            dataSource: "api",
            asOf: "2026-12-06T00:00:00.000Z",
            currency: "INR",
            horizonSummaries: [],
            hasMissingConsumptionFallback: false,
            batches: [
              {
                ...MOCK_EXPIRY_BATCHES[0],
                batchId: "b-exp-1",
                facilityId: FAC_0.id,
                facilityCode: FAC_0.code,
                medicineId: med.id,
                canonicalCode: med.canonicalCode,
                medicineDisplayName: med.displayName,
                strength: med.strength,
                dosageForm: med.dosageForm,
                unitOfMeasure: med.unitOfMeasure,
                criticality: med.criticality,
                storageRequirements: med.storageRequirements,
                batchNumber: "EXP-12",
                expiryDate: "2026-12-18",
                daysUntilExpiry: 12,
                expiryWindow: "15D",
                qualityStatus: "RELEASED",
                physicalQuantity: 80,
                reservedQuantity: 0,
                quarantinedQuantity: 0,
                expiredQuantity: 0,
                usableAvailableQuantity: 80,
                fefoOrder: 1,
                projectedConsumedBeforeExpiry: 30,
                potentiallyUnusedQuantity: 50,
                recommendedAction: "REDISTRIBUTE_SURPLUS",
              },
            ],
          },
        });
      }
      if (url.includes("/api/v1/transfers")) {
        return jsonRes({ data: [] });
      }
      return jsonRes({ error: { code: "NOT_FOUND", message: "missing" } }, 404);
    });
    vi.stubGlobal("fetch", fetchSpy);

    const healthMap = await fetchExecutiveDirectoryHealth(FAC_0.id);
    expect(healthMap?.byFacilityId[FAC_0.id]?.healthScore).toBe(68);

    const restrictedRecord = applyLiveHealthToRecord(
      buildDirectoryRecordFromMetadata(FAC_1, {
        roles: ["AUDITOR"],
        facilityIds: [FAC_0.id],
        globalScope: false,
      }),
      healthMap?.byFacilityId[FAC_0.id],
    );
    expect(restrictedRecord.metricsState).toBe("restricted");

    const baseAdminRec = buildDirectoryRecordFromMetadata(FAC_0, {
      roles: ["PLATFORM_ADMIN"],
      facilityIds: [FAC_0.id],
      globalScope: true,
    });
    const hydratedRec = applyLiveHealthToRecord(
      baseAdminRec,
      healthMap?.byFacilityId[FAC_0.id],
    );
    expect(hydratedRec.metricsState).toBe("authoritative");
    expect(hydratedRec.surplusTotalUnits).toBe(140);

    const dirRes = await fetchLiveFacilitiesDirectoryFromApi();
    expect(dirRes.live).toBe(true);
    expect(dirRes.facilities).toHaveLength(2);

    const ledgerRes = await fetchFacilityLedgerFromApi(FAC_0.id);
    expect(ledgerRes.live).toBe(true);
    expect(ledgerRes.entries).toHaveLength(1);

    const detailPatch = await fetchLiveFacilityDetailPatch({
      facilityId: FAC_0.id,
      facilityCode: FAC_0.code,
      baseSummary: baseAdminRec,
      principalScope: {
        roles: ["PLATFORM_ADMIN"],
        facilityIds: [FAC_0.id],
        globalScope: true,
      },
    });
    expect(detailPatch?.summary?.healthScore).toBe(68);
    expect(detailPatch?.activeShortages?.length).toBeGreaterThanOrEqual(0);
    expect(detailPatch?.expiryAlerts).toHaveLength(1);
    expect(detailPatch?.stockSummary?.length).toBeGreaterThanOrEqual(1);

    // Verify 403 and network failure branches
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonRes({ error: { code: "FORBIDDEN" } }, 403)),
    );
    expect(await fetchFacilityLedgerFromApi(FAC_1.id)).toEqual({
      entries: null,
      live: true,
      forbidden: true,
    });
    expect(await fetchExecutiveDirectoryHealth()).toBeNull();
  });

  it("renders FacilityDirectoryView & FacilityDetailView with filters, view toggles, and detail tabs", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = typeof input === "string" ? input : input.toString();
        if (url.includes("/api/v1/dashboard/executive")) {
          return jsonRes({ data: { facilityHealth: [] } });
        }
        if (url.includes("/api/v1/facilities?")) {
          return jsonRes({ data: FALLBACK_FACILITIES });
        }
        return jsonRes({ data: [] });
      }),
    );

    render(
      <FacilityDirectoryView
        initialFacilities={FALLBACK_FACILITIES}
        principalScope={{
          roles: ["PLATFORM_ADMIN"],
          facilityIds: FALLBACK_FACILITIES.map((f) => f.id),
          globalScope: true,
        }}
      />,
    );

    expect(await screen.findByText("Facility Network Directory")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /^Table/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Cold/i }));
    const searchInput = screen.getByPlaceholderText(/Code, facility name/i);
    fireEvent.change(searchInput, { target: { value: FAC_0.code } });
    expect(screen.getAllByText(FAC_0.code).length).toBeGreaterThanOrEqual(1);

    cleanup();

    const detail = resolveFacilityDetail(FAC_0.code, FALLBACK_FACILITIES, {
      roles: ["PLATFORM_ADMIN"],
      facilityIds: FALLBACK_FACILITIES.map((f) => f.id),
      globalScope: true,
    });
    expect(detail).not.toBeNull();

    render(
      <FacilityDetailView
        facilityIdOrCode={FAC_0.code}
        initialFacilities={FALLBACK_FACILITIES}
        initialDetail={detail}
        principalScope={{
          roles: ["PLATFORM_ADMIN"],
          facilityIds: FALLBACK_FACILITIES.map((f) => f.id),
          globalScope: true,
        }}
      />,
    );

    expect(
      screen.getByRole("tablist", { name: "Facility operational sections" }),
    ).toBeTruthy();
    for (const tabLabel of [
      /Medicine Stock Summary/i,
      /Active Shortages/i,
      /Expiry Alerts/i,
      /Consumption History/i,
      /Transfers/i,
    ]) {
      const tabBtn = screen.getByRole("tab", { name: tabLabel });
      fireEvent.click(tabBtn);
      expect(tabBtn.getAttribute("aria-selected")).toBe("true");
    }
  });

  it("drives LogisticsMapWorkspace view toggles, filters, overlay layers, and corridor distance probe", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = typeof input === "string" ? input : input.toString();
        if (url.includes("/api/v1/logistics/route-estimates")) {
          return jsonRes({
            data: {
              id: "probe-1",
              originFacilityId: FALLBACK_LOGISTICS_FACILITIES[0].id,
              destinationFacilityId: FALLBACK_LOGISTICS_FACILITIES[1].id,
              roadDistanceKm: 18.4,
              straightLineDistanceKm: 14.1,
              travelDurationMinutes: 34,
              source: "SIMULATED",
              retrievedAt: LOGISTICS_SCENARIO_AS_OF,
              waypoints: [],
            },
          });
        }
        return jsonRes({ data: {} });
      }),
    );

    render(
      <LogisticsMapWorkspace
        initialFacilities={FALLBACK_LOGISTICS_FACILITIES}
        previewFixtures={true}
        actorScope={{
          userId: STABLE_USER.id,
          roles: ["PLATFORM_ADMIN"],
          facilityIds: FALLBACK_LOGISTICS_FACILITIES.map((f) => f.id),
          isAdmin: true,
          scenarioAsOf: LOGISTICS_SCENARIO_AS_OF,
        }}
      />,
    );

    expect(
      screen.getByLabelText("Filter facilities by code or name"),
    ).toBeTruthy();

    fireEvent.change(
      screen.getByLabelText("Filter facilities by code or name"),
      {
        target: { value: FALLBACK_LOGISTICS_FACILITIES[0].code },
      },
    );
    fireEvent.click(screen.getByLabelText(/Cold-Chain Capable Only/i));
    fireEvent.click(screen.getByLabelText(/Haversine Straight-Line Ref/i));
    fireEvent.change(screen.getByLabelText("Shortage Severity"), {
      target: { value: "CRITICAL_IMMINENT" },
    });
    fireEvent.change(screen.getByLabelText("Shortage Severity"), {
      target: { value: "ALL" },
    });
    fireEvent.change(
      screen.getByLabelText("Filter facilities by code or name"),
      {
        target: { value: "" },
      },
    );

    fireEvent.change(screen.getByLabelText("Corridor origin facility"), {
      target: { value: FALLBACK_LOGISTICS_FACILITIES[0].id },
    });
    fireEvent.change(screen.getByLabelText("Corridor destination facility"), {
      target: { value: FALLBACK_LOGISTICS_FACILITIES[1].id },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Check Corridor Distance" }),
    );

    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalledWith(
        expect.stringContaining("/api/v1/logistics/route-estimates"),
        expect.objectContaining({ method: "POST" }),
      );
    });

    fireEvent.click(screen.getByRole("button", { name: /List View/i }));
    expect(
      screen
        .getByRole("button", { name: /List View/i })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: /^Map$/i }));
  });

  it("interacts with StockoutDashboard filters, row selection, recalculation, and DataTable pagination/sort/column controls", async () => {
    const sampleItems = MOCK_STOCKOUT_DETAILS.slice(0, 5).map((d) => {
      const {
        historicalConsumption: _hc,
        forecastSeries: _fs,
        projectedInventorySeries: _pi,
        methodVariants: _mv,
        ...risk
      } = d;
      void _hc;
      void _fs;
      void _pi;
      void _mv;
      return { ...risk, isMockFixture: false };
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = typeof input === "string" ? input : input.toString();
        if (url.includes("/api/v1/intelligence/recalculate")) {
          return jsonRes({
            data: {
              jobStatus: "COMPLETED",
              calculatedAt: "2026-12-06T01:00:00.000Z",
            },
          });
        }
        if (url.includes("/api/v1/intelligence/stockout/")) {
          return jsonRes({ data: { ...MOCK_STOCKOUT_DETAILS[0], isMockFixture: false } });
        }
        return jsonRes({
          asOf: "2026-12-06T00:00:00.000Z",
          data: sampleItems,
        });
      }),
    );

    render(
      <StockoutDashboard
        initialDetails={MOCK_STOCKOUT_DETAILS.slice(0, 5)}
        accessibleFacilities={FALLBACK_FACILITIES}
        medicinesCatalog={MOCK_STOCKOUT_DETAILS.slice(0, 5).map(
          (d) => d.medicine,
        )}
        isPlatformAdmin={true}
        canRecalculate={true}
        initialHorizon={14}
        initialAsOf="2026-12-06T00:00:00.000Z"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /^30d$/i }));
    fireEvent.click(
      screen.getByRole("button", { name: /Recalculate Forecast/i }),
    );
    await waitFor(() => {
      expect(
        screen.getByText(/Forecast recalculation completed/i),
      ).toBeTruthy();
    });

    cleanup();

    type TestRow = {
      id: string;
      code: string;
      units: number | null;
      note?: string;
    };
    const clicked: string[] = [];
    const cols: DataTableColumn<TestRow>[] = [
      {
        id: "code",
        header: "Code",
        sortable: true,
        sortValue: (r) => r.code,
        renderCell: (r) => r.code,
      },
      {
        id: "units",
        header: "Units",
        numeric: true,
        sortable: true,
        sortValue: (r) => r.units,
        renderCell: (r) => String(r.units ?? "—"),
      },
      {
        id: "note",
        header: "Note",
        defaultHidden: true,
        hideable: true,
        renderCell: (r) => r.note ?? "",
      },
    ];
    const rows: TestRow[] = [
      { id: "1", code: "FAC-10", units: 40, note: "First" },
      { id: "2", code: "FAC-2", units: 10, note: "Second" },
      { id: "3", code: "FAC-5", units: null, note: "Third" },
    ];

    render(
      <DataTable
        data={rows}
        columns={cols}
        getRowId={(r) => r.id}
        clientPagination={true}
        defaultPageSize={2}
        onRowClick={(r) => clicked.push(r.id)}
      />,
    );

    // Cycle sort asc -> desc -> null
    const sortBtn = screen.getByRole("button", { name: /^Code/i });
    fireEvent.click(sortBtn);
    fireEvent.click(sortBtn);
    fireEvent.click(sortBtn);

    // Density toggle & column visibility menu
    fireEvent.click(screen.getByRole("button", { name: /^Default$/i }));
    expect(screen.getByRole("button", { name: /^Compact$/i })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Columns/i }));
    const noteToggle = screen.getByLabelText("Note");
    fireEvent.click(noteToggle);
    expect(screen.getAllByText("Note").length).toBeGreaterThanOrEqual(2);

    // Pagination Next / Prev & page size change
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    fireEvent.click(screen.getByRole("button", { name: "Previous page" }));
    const pageSelect = screen.getByLabelText("Rows");
    fireEvent.change(pageSelect, { target: { value: "25" } });

    // Mobile card Enter selection
    const rowBtns = screen.getAllByRole("button", {
      name: /Select \/ Inspect Row/i,
    });
    fireEvent.keyDown(rowBtns[0], { key: "Enter" });
    expect(clicked).toHaveLength(1);
  });

  it("renders ExpiryWorkspace & EmergencyWorkspace with filters and modal workflows via 404 preview fallback", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonRes({ error: { code: "NOT_FOUND" } }, 404)),
    );

    const shellFacs = FALLBACK_FACILITIES.map((f) => ({
      id: f.id,
      code: f.code,
      name: f.name,
      type: f.type,
      status: f.status,
      timezone: f.timezone,
      storageCapabilities: f.storageCapabilities,
    }));
    const scope = {
      userId: STABLE_USER.id,
      roles: ["PLATFORM_ADMIN" as const],
      facilityIds: FALLBACK_FACILITIES.map((f) => f.id),
      isAdmin: true,
      scenarioAsOf: "2026-12-06T00:00:00.000Z",
    };

    render(<ExpiryWorkspace actorScope={scope} facilities={shellFacs} />);
    await waitFor(() => {
      expect(
        screen.getAllByText(/Expiry Intelligence & FEFO/i).length,
      ).toBeGreaterThan(0);
    });
    const window30Btn = screen.getByRole("button", { name: /Within 30d/i });
    fireEvent.click(window30Btn);

    cleanup();

    render(<EmergencyWorkspace actorScope={scope} facilities={shellFacs} />);
    await waitFor(() => {
      expect(screen.getAllByText(/Emergency/i).length).toBeGreaterThan(0);
    });
    const tierBtn = screen.queryByRole("button", { name: /Critical/i });
    if (tierBtn) fireEvent.click(tierBtn);
  });
});
