import { beforeEach, describe, expect, it, vi } from "vitest";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ApiFailure } from "@/server/api/errors";

const mocks = vi.hoisted(() => ({
  principal: vi.fn(),
  findMany: vi.fn(),
  redirect: vi.fn(),
  loadDirectoryHealthSafe: vi.fn(),
  loadFacilityDetailSafe: vi.fn(),
}));

vi.mock("@/server/auth/session", () => ({ requirePrincipal: mocks.principal }));
vi.mock("@/server/db/client", () => ({
  getDb: () => ({ facility: { findMany: mocks.findMany } }),
}));
vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("@/components/facilities/server-facilities", async () => {
  const actual = await vi.importActual<
    typeof import("@/components/facilities/server-facilities")
  >("@/components/facilities/server-facilities");
  return {
    ...actual,
    loadDirectoryHealthSafe: mocks.loadDirectoryHealthSafe,
    loadFacilityDetailSafe: mocks.loadFacilityDetailSafe,
  };
});

import FacilitiesPage from "@/app/(dashboard)/facilities/page";
import FacilityDetailPage from "@/app/(dashboard)/facilities/[id]/page";
import { FALLBACK_FACILITIES } from "@/components/facilities/mock-facilities-data";
import type { FacilityOperationalDetail } from "@/components/facilities/types";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.loadDirectoryHealthSafe.mockResolvedValue(null);
  mocks.loadFacilityDetailSafe.mockResolvedValue(null);
});

describe("/facilities directory route", () => {
  it("redirects unauthenticated requests to /login", async () => {
    mocks.principal.mockRejectedValue(
      new ApiFailure(401, "UNAUTHENTICATED", "Sign in required"),
    );
    mocks.redirect.mockImplementation(() => {
      throw new Error("redirect");
    });

    await expect(FacilitiesPage()).rejects.toThrow("redirect");
    expect(mocks.redirect).toHaveBeenCalledWith("/login");
  });

  it("renders directory metadata and explicit loading states when operational metrics are unbacked during SSR", async () => {
    mocks.principal.mockResolvedValue({
      id: "admin-1",
      roles: ["PLATFORM_ADMIN"],
      facilityIds: [],
    });
    mocks.findMany.mockResolvedValue(FALLBACK_FACILITIES);

    const html = renderToStaticMarkup(await FacilitiesPage());

    expect(html).toContain("Facility Network Directory");
    expect(html).toContain("Search Facilities");
    expect(html).toContain("Facility Type");
    expect(html).toContain("Location / Region");
    expect(html).toContain("Inventory Health");
    expect(html).toContain("Shortage Indicator");
    expect(html).toContain("Surplus Indicator");
    expect(html).toContain("DEMO-A");
    expect(html).toContain("DEMO-D");
    expect(html).toContain("DEMO-I");
    expect(html).toContain("Loading...");
    expect(html).not.toContain("3 Crit · 1 High");
    expect(html).not.toContain("742 units (9 SKUs)");
  });

  it("renders authoritative SSR health metrics for in-scope facilities while restricting out-of-scope facilities", async () => {
    const demoA = FALLBACK_FACILITIES[0];
    const demoB = FALLBACK_FACILITIES[1];
    mocks.principal.mockResolvedValue({
      id: "officer-1",
      roles: ["INVENTORY_OFFICER"],
      facilityIds: [demoA.id],
    });
    mocks.findMany.mockResolvedValue(FALLBACK_FACILITIES);
    mocks.loadDirectoryHealthSafe.mockResolvedValue({
      byFacilityId: {
        [demoA.id]: {
          facility: demoA,
          region: "Sector 1",
          timezone: "Asia/Kolkata",
          healthStatus: "CRITICAL",
          healthScore: null,
          storageUtilizationPct: null,
          stockedMedicineCount: 9,
          totalPhysicalUnits: 420,
          totalUsableUnits: 380,
          criticalShortageCount: 2,
          highShortageCount: 1,
          expiringBatchCount: 1,
          expiredBatchCount: 0,
          surplusSkuCount: null,
          surplusTotalUnits: null,
          pendingIncomingCount: 1,
          pendingOutgoingCount: 0,
          minDaysOfSupply: 1.5,
          hasColdChain: true,
          isInUserScope: true,
          corridors: [],
        },
      },
    });

    const html = renderToStaticMarkup(await FacilitiesPage());

    expect(html).toContain("2 Crit · 1 High");
    expect(html).toContain("Scope Restricted");
    expect(html).toContain("Restricted");
    expect(html).not.toContain("3 Crit · 1 High");
    expect(html).not.toContain("742 units (9 SKUs)");
    expect(demoB.code).toBe("DEMO-B");
  });

  it("allows directory metadata filters while preventing out-of-scope operational metric leakage via URL filters", async () => {
    mocks.principal.mockResolvedValue({
      id: "coord-1",
      roles: ["LOGISTICS_COORDINATOR"],
      facilityIds: [FALLBACK_FACILITIES[1].id],
    });
    mocks.findMany.mockResolvedValue(FALLBACK_FACILITIES);

    // Operational health filter must never match an out-of-scope facility (DEMO-D).
    const healthFilteredHtml = renderToStaticMarkup(
      await FacilitiesPage({
        searchParams: Promise.resolve({
          q: "Regional Depot",
          health: "SURPLUS",
          indicator: "COLD_CHAIN",
        }),
      }),
    );

    expect(healthFilteredHtml).toContain("0 of 10 Facilities");
    expect(healthFilteredHtml).toContain("No facilities match your active filters");

    // Non-operational directory capability metadata (COLD_CHAIN) remains searchable.
    const metadataFilteredHtml = renderToStaticMarkup(
      await FacilitiesPage({
        searchParams: Promise.resolve({
          q: "Regional Depot",
          indicator: "COLD_CHAIN",
        }),
      }),
    );

    expect(metadataFilteredHtml).toContain("1 of 10 Facilities");
    expect(metadataFilteredHtml).toContain("DEMO-D");
    expect(metadataFilteredHtml).not.toContain("DEMO-A");
  });

  it("shows filtered empty state when no facilities match filters", async () => {
    mocks.principal.mockResolvedValue({
      id: "admin-1",
      roles: ["PLATFORM_ADMIN"],
      facilityIds: [],
    });
    mocks.findMany.mockResolvedValue(FALLBACK_FACILITIES);

    const html = renderToStaticMarkup(
      await FacilitiesPage({
        searchParams: Promise.resolve({ q: "nonexistent-facility-xyz" }),
      }),
    );

    expect(html).toContain("0 of 10 Facilities");
    expect(html).toContain("No facilities match your active filters");
  });
});

describe("/facilities/[id] detail route", () => {
  it("redirects unauthenticated requests to /login", async () => {
    mocks.principal.mockRejectedValue(
      new ApiFailure(401, "UNAUTHENTICATED", "Sign in required"),
    );
    mocks.redirect.mockImplementation(() => {
      throw new Error("redirect");
    });

    await expect(
      FacilityDetailPage({
        params: Promise.resolve({ id: FALLBACK_FACILITIES[0].id }),
      }),
    ).rejects.toThrow("redirect");
    expect(mocks.redirect).toHaveBeenCalledWith("/login");
  });

  it("renders loading or restricted states without mock operational metrics when unbacked during SSR", async () => {
    const demoA = FALLBACK_FACILITIES[0];
    mocks.principal.mockResolvedValue({
      id: "officer-a",
      roles: ["INVENTORY_OFFICER"],
      facilityIds: [demoA.id],
    });
    mocks.findMany.mockResolvedValue(FALLBACK_FACILITIES);

    const overviewHtml = renderToStaticMarkup(
      await FacilityDetailPage({
        params: Promise.resolve({ id: demoA.id }),
      }),
    );

    expect(overviewHtml).toContain("DEMO-A — Synthetic Central Community Hospital");
    expect(overviewHtml).toContain("Facility Profile &amp; Capabilities");
    expect(overviewHtml).toContain("Loading authoritative operational metrics for DEMO-A...");
    expect(overviewHtml).not.toContain("48%");
    expect(overviewHtml).not.toContain("TRF-DEMO-001");

    const stockHtml = renderToStaticMarkup(
      await FacilityDetailPage({
        params: Promise.resolve({ id: demoA.id }),
        searchParams: Promise.resolve({ tab: "stock" }),
      }),
    );
    expect(stockHtml).toContain("Loading authoritative operational metrics for DEMO-A...");
    expect(stockHtml).not.toContain("Epinephrine 1mg/mL Ampoule");

    const consumptionHtml = renderToStaticMarkup(
      await FacilityDetailPage({
        params: Promise.resolve({ id: FALLBACK_FACILITIES[5].id }),
        searchParams: Promise.resolve({ tab: "consumption" }),
      }),
    );
    // Out of scope for officer-a!
    expect(consumptionHtml).toContain(
      "Operational records for DEMO-F are scope-restricted",
    );
    expect(consumptionHtml).not.toContain("Consumption History &amp; Demand Baseline");
    expect(consumptionHtml).not.toContain("44%");
  });

  it("renders authoritative operational overview, stock, shortages, expiry, consumption, and transfers when DB-backed", async () => {
    const demoA = FALLBACK_FACILITIES[0];
    const demoB = FALLBACK_FACILITIES[1];
    mocks.principal.mockResolvedValue({
      id: "admin-1",
      roles: ["PLATFORM_ADMIN"],
      facilityIds: [],
    });
    mocks.findMany.mockResolvedValue(FALLBACK_FACILITIES);

    const authoritativeDetail: FacilityOperationalDetail = {
      summary: {
        facility: demoA,
        region: demoA.address ?? "Sector 1",
        timezone: "Asia/Kolkata",
        healthStatus: "CRITICAL",
        healthScore: -1,
        storageUtilizationPct: -1,
        stockedMedicineCount: 4,
        totalPhysicalUnits: 120,
        totalUsableUnits: 110,
        criticalShortageCount: 1,
        highShortageCount: 1,
        expiringBatchCount: 1,
        expiredBatchCount: 0,
        surplusSkuCount: 0,
        surplusTotalUnits: 0,
        pendingIncomingCount: 1,
        pendingOutgoingCount: 0,
        minDaysOfSupply: 1.5,
        hasColdChain: true,
        isInUserScope: true,
        corridors: [
          {
            partnerCode: demoB.code,
            partnerName: demoB.name,
            direction: "INBOUND_DONOR",
            straightLineDistanceKm: 3.21,
            roadDistanceKm: 4.5,
            etaMinutes: 14,
            source: "CACHE",
            supportsColdChain: true,
          },
        ],
        metricsState: "authoritative",
        surplusMetricsAvailable: false,
      },
      stockSummary: [
        {
          medicine: {
            id: "20000000-0000-4000-8000-000000000002",
            canonicalCode: "SYN-MED-02",
            genericName: "Ceftriaxone",
            displayName: "Ceftriaxone Sodium 1g Vial",
            strength: "1g",
            dosageForm: "VIAL",
            unitOfMeasure: "VIAL",
            category: "ANTIBIOTIC",
            criticality: "CRITICAL",
            storageRequirements: ["AMBIENT"],
          },
          position: {
            facilityId: demoA.id,
            medicineId: "20000000-0000-4000-8000-000000000002",
            physicalQuantity: 12,
            reservedQuantity: 0,
            quarantinedQuantity: 0,
            expiredQuantity: 0,
            usableAvailableQuantity: 12,
            inTransitInboundQuantity: 0,
            asOf: "2026-12-06T00:00:00.000Z",
          },
          safetyStockQuantity: 24,
          averageDailyUsage: 8,
          daysOfSupply: 1.5,
          dataQuality: "SUFFICIENT",
          projectedStockoutAt: "2026-12-07T12:00:00.000Z",
          safetyStockBreachAt: "2026-12-06T00:00:00.000Z",
          openProposedQuantity: 0,
          urgencyTier: "CRITICAL_IMMINENT",
          surplusAvailableQuantity: 0,
          expiringSoonQuantity: 0,
          stockStatus: "SHORTAGE",
          batches: [],
        },
      ],
      activeShortages: [
        {
          id: `${demoA.id}:med2`,
          facilityCode: demoA.code,
          medicine: {
            id: "20000000-0000-4000-8000-000000000002",
            canonicalCode: "SYN-MED-02",
            genericName: "Ceftriaxone",
            displayName: "Ceftriaxone Sodium 1g Vial",
            strength: "1g",
            dosageForm: "VIAL",
            unitOfMeasure: "VIAL",
            category: "ANTIBIOTIC",
            criticality: "CRITICAL",
            storageRequirements: ["AMBIENT"],
          },
          usableAvailableQuantity: 12,
          safetyStockQuantity: 24,
          confirmedInboundQuantity: 0,
          openProposedQuantity: 0,
          averageDailyUsage: 8,
          daysOfSupply: 1.5,
          projectedStockoutAt: "2026-12-07T12:00:00.000Z",
          safetyStockBreachAt: "2026-12-06T00:00:00.000Z",
          recipientNeedQuantity: 12,
          urgencyTier: "CRITICAL_IMMINENT",
          dataQuality: "SUFFICIENT",
          reasonCodes: ["SAFETY_STOCK_BREACHED"],
          recommendedPath: "REDISTRIBUTE",
          recommendedSummary: "CRITICAL IMMINENT · SAFETY_STOCK_BREACHED",
          provenance: "ESTIMATED",
        },
      ],
      expiryAlerts: [
        {
          id: "batch-auth-1",
          facilityCode: demoA.code,
          batch: {
            id: "batch-auth-1",
            facilityId: demoA.id,
            medicineId: "20000000-0000-4000-8000-000000000002",
            batchNumber: "AUTH-EXP-01",
            expiryDate: "2026-12-20",
            qualityStatus: "RELEASED",
            physicalQuantity: 30,
            reservedQuantity: 0,
            quarantinedQuantity: 0,
            expiredQuantity: 0,
            usableAvailableQuantity: 30,
          },
          medicine: {
            id: "20000000-0000-4000-8000-000000000002",
            canonicalCode: "SYN-MED-02",
            genericName: "Ceftriaxone",
            displayName: "Ceftriaxone Sodium 1g Vial",
            strength: "1g",
            dosageForm: "VIAL",
            unitOfMeasure: "VIAL",
            category: "ANTIBIOTIC",
            criticality: "CRITICAL",
            storageRequirements: ["AMBIENT"],
          },
          daysToExpiry: 14,
          fefoRank: 1,
          projectedLocalConsumption: 10,
          potentiallyUnusedQuantity: 20,
          exposureStatus: "IMMINENT",
          recommendedAction: "REDISTRIBUTE_SURPLUS",
          provenance: "ESTIMATED",
        },
      ],
      consumptionSeries: [
        {
          medicineId: "20000000-0000-4000-8000-000000000002",
          medicineCode: "SYN-MED-02",
          medicineName: "Ceftriaxone Sodium 1g Vial",
          unitOfMeasure: "VIAL",
          method: "ROLLING_AVERAGE",
          averageDailyUsage: 8,
          baselineAdu: 4,
          surgeRatio: 2.0,
          dataQuality: "SUFFICIENT",
          notes: "Persisted daily consumption baseline (8.0 vial/day).",
          points: [
            {
              date: "2026-12-05",
              label: "12-05",
              quantity: 8,
              baselineAdu: 4,
              isMissing: false,
              isSurge: true,
            },
          ],
        },
      ],
      transfers: [
        {
          transfer: {
            id: "50000000-0000-4000-8000-000000000099",
            code: "TRF-AUTH-001",
            donorFacilityId: demoB.id,
            recipientFacilityId: demoA.id,
            medicineId: "20000000-0000-4000-8000-000000000002",
            status: "RESERVED",
            proposedQuantity: 20,
            approvedQuantity: 20,
            dispatchedQuantity: null,
            receivedQuantity: 0,
            requiredBy: "2026-12-08T00:00:00.000Z",
            estimatedArrivalAt: "2026-12-06T01:00:00.000Z",
          },
          direction: "INCOMING",
          donorFacilityCode: demoB.code,
          donorFacilityName: demoB.name,
          recipientFacilityCode: demoA.code,
          recipientFacilityName: demoA.name,
          medicineCode: "SYN-MED-02",
          medicineName: "Ceftriaxone Sodium 1g Vial",
          unitOfMeasure: "VIAL",
          priority: "CRITICAL_IMMINENT",
          reservationExpiresAt: "2026-12-08T00:00:00.000Z",
          roadDistanceKm: 4.5,
          estimatedCostMinor: 28100,
          currency: "INR",
          routeSource: "CACHE",
          provenance: "VERIFIED",
        },
      ],
      recentLedger: [],
    };
    mocks.loadFacilityDetailSafe.mockResolvedValue(authoritativeDetail);

    const overviewHtml = renderToStaticMarkup(
      await FacilityDetailPage({
        params: Promise.resolve({ id: demoA.id }),
      }),
    );
    expect(overviewHtml).toContain("Unavailable");
    expect(overviewHtml).toContain("DEMO-B");
    expect(overviewHtml).toContain("Active Shortages");
    expect(overviewHtml).toContain("Expiry Alerts");

    const stockHtml = renderToStaticMarkup(
      await FacilityDetailPage({
        params: Promise.resolve({ id: demoA.id }),
        searchParams: Promise.resolve({ tab: "stock" }),
      }),
    );
    expect(stockHtml).toContain("Ceftriaxone Sodium 1g Vial");

    const consumptionHtml = renderToStaticMarkup(
      await FacilityDetailPage({
        params: Promise.resolve({ id: demoA.id }),
        searchParams: Promise.resolve({ tab: "consumption" }),
      }),
    );
    expect(consumptionHtml).toContain("Consumption History &amp; Demand Baseline");
    expect(consumptionHtml).toContain("2.0×");

    const transfersHtml = renderToStaticMarkup(
      await FacilityDetailPage({
        params: Promise.resolve({ id: demoA.id }),
        searchParams: Promise.resolve({ tab: "transfers" }),
      }),
    );
    expect(transfersHtml).toContain("TRF-AUTH-001");

    const expiryHtml = renderToStaticMarkup(
      await FacilityDetailPage({
        params: Promise.resolve({ id: demoA.id }),
        searchParams: Promise.resolve({ tab: "expiry" }),
      }),
    );
    expect(expiryHtml).toContain("AUTH-EXP-01");
    expect(expiryHtml).toContain("REDISTRIBUTE SURPLUS");
  });

  it("renders FacilityNetworkPlot with metro nodes and inter-district corridor", async () => {
    const { FacilityNetworkPlot } = await import(
      "@/components/facilities/facility-network-plot"
    );
    const { mergeFacilitiesWithMetrics } = await import(
      "@/components/facilities/mock-facilities-data"
    );
    const records = mergeFacilitiesWithMetrics(FALLBACK_FACILITIES, {
      roles: ["PLATFORM_ADMIN"],
      facilityIds: [],
      globalScope: true,
    });
    const html = renderToStaticMarkup(
      React.createElement(FacilityNetworkPlot, {
        records,
        selectedFacilityId: records[0].facility.id,
      }),
    );
    expect(html).toContain("Facility Coordinate Plot");
    expect(html).toContain("DEMO-A");
    expect(html).toContain("DEMO-I");
    expect(html).toContain("Inter-District Corridor:");
  });

  it("renders 404 error state for an unknown facility id", async () => {
    mocks.principal.mockResolvedValue({
      id: "admin-1",
      roles: ["PLATFORM_ADMIN"],
      facilityIds: [],
    });
    mocks.findMany.mockResolvedValue(FALLBACK_FACILITIES);

    const html = renderToStaticMarkup(
      await FacilityDetailPage({
        params: Promise.resolve({ id: "99999999-9999-4999-8999-999999999999" }),
      }),
    );

    expect(html).toContain("Facility record not found (404)");
    expect(html).toContain("Return to Facility Directory");
  });
});
