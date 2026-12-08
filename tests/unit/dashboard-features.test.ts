import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ApiFailure } from "@/server/api/errors";

const mocks = vi.hoisted(() => ({
  principal: vi.fn(),
  findMany: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock("@/server/auth/session", () => ({ requirePrincipal: mocks.principal }));
vi.mock("@/server/db/client", () => ({
  getDb: () => ({ facility: { findMany: mocks.findMany } }),
}));
vi.mock("@/components/sign-out-button", () => ({ SignOutButton: () => null }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));

vi.mock("@/server/services/executive-dashboard", async () => {
  const { buildDashboardSnapshot } =
    await import("@/components/dashboard/mock-dashboard-data");
  const { FALLBACK_FACILITIES } =
    await import("@/components/facilities/mock-facilities-data");
  return {
    executiveDashboard: vi.fn(async (ctx, query) =>
      buildDashboardSnapshot(FALLBACK_FACILITIES, {
        globalScope: ctx.actor.roles.includes("PLATFORM_ADMIN"),
        assignedFacilityIds: ctx.actor.facilityIds,
        selectedFacilityId: query.facilityId ?? null,
        horizonDays: query.horizonDays,
        criticality: "ALL",
        roles: ctx.actor.roles,
      }),
    ),
  };
});
import Dashboard from "@/app/(dashboard)/dashboard/page";
import { buildDashboardSnapshot } from "@/components/dashboard/mock-dashboard-data";
import { FALLBACK_FACILITIES } from "@/components/facilities/mock-facilities-data";

beforeEach(() => {
  vi.resetAllMocks();
});

describe("executive dashboard route & features", () => {
  it("renders all 10 executive dashboard features for PLATFORM_ADMIN", async () => {
    mocks.principal.mockResolvedValue({
      id: "admin-1",
      roles: ["PLATFORM_ADMIN"],
      facilityIds: [],
    });

    const html = renderToStaticMarkup(await Dashboard());

    expect(html).toContain("Executive Supply Command");
    expect(html).toContain("Total Facilities");
    expect(html).toContain("Total Medicines");
    expect(html).toContain("Critical Shortages");
    expect(html).toContain("Expiry Risk");
    expect(html).toContain("Pending Transfers");
    expect(html).toContain("Procurement Alerts");
    expect(html).toContain("Facility Inventory Health");
    expect(html).toContain("Projected Stockout Trend (14d Horizon)");
    expect(html).toContain("Expiry Horizon Distribution");
    expect(html).toContain("Recent Operational Activity");
    expect(html).toContain("All facilities (platform-wide access).");
    expect(mocks.findMany).not.toHaveBeenCalled();
  });

  it("scopes dashboard metrics and URL horizon params for non-admin users", async () => {
    const demoAId = FALLBACK_FACILITIES[0].id;
    mocks.principal.mockResolvedValue({
      id: "officer-1",
      roles: ["INVENTORY_OFFICER"],
      facilityIds: [demoAId],
    });
    mocks.findMany.mockResolvedValue([
      {
        id: demoAId,
        code: "DEMO-A",
        name: "Synthetic Central Community Hospital",
      },
    ]);

    const html = renderToStaticMarkup(
      await Dashboard({
        searchParams: Promise.resolve({ horizon: "7d", facilityId: demoAId }),
      }),
    );

    expect(html).toContain("Projected Stockout Trend (7d Horizon)");
    expect(html).toContain("DEMO-A — Synthetic Central Community Hospital");
    expect(html).toContain("INVENTORY_OFFICER");
    expect(html).not.toContain("DEMO-F — Synthetic Central Polyclinic");
  });

  it("fails closed when a non-admin has no facility memberships", async () => {
    mocks.principal.mockResolvedValue({
      id: "empty-1",
      roles: ["AUDITOR"],
      facilityIds: [],
    });
    mocks.findMany.mockResolvedValue([]);

    const html = renderToStaticMarkup(await Dashboard());

    expect(html).toContain("No active facility memberships.");
    expect(html).toContain("No facilities in assigned scope");
    expect(html).toContain("No procurement alerts in scope");
    expect(html).toContain("Operational activity unavailable in this summary");
  });

  it("redirects unauthenticated visitors to /login", async () => {
    mocks.principal.mockRejectedValue(
      new ApiFailure(401, "UNAUTHENTICATED", "Sign in required"),
    );
    mocks.redirect.mockImplementation(() => {
      throw new Error("redirect");
    });

    await expect(Dashboard()).rejects.toThrow("redirect");
    expect(mocks.redirect).toHaveBeenCalledWith("/login");
  });
});

describe("dashboard deterministic filtering & aggregation", () => {
  it("computes global vs facility-scoped KPIs, horizon trends, and criticality filters", () => {
    const global14d = buildDashboardSnapshot(FALLBACK_FACILITIES, {
      globalScope: true,
      assignedFacilityIds: [],
      selectedFacilityId: null,
      horizonDays: 14,
      criticality: "ALL",
      roles: ["PLATFORM_ADMIN"],
    });

    expect(global14d.kpis.totalFacilities).toBe(10);
    expect(global14d.kpis.totalMedicines).toBe(30);
    expect(global14d.kpis.criticalShortageCount).toBe(4);
    expect(global14d.kpis.expiryRiskCount).toBe(13);
    expect(global14d.kpis.pendingTransferCount).toBe(5);
    expect(global14d.kpis.procurementAlertCount).toBe(4);
    expect(global14d.stockoutTrend).toHaveLength(14);
    expect(global14d.expiryDistribution).toHaveLength(5);

    const global7d = buildDashboardSnapshot(FALLBACK_FACILITIES, {
      globalScope: true,
      assignedFacilityIds: [],
      selectedFacilityId: null,
      horizonDays: 7,
      criticality: "ALL",
      roles: ["PLATFORM_ADMIN"],
    });
    expect(global7d.kpis.expiryRiskCount).toBe(5);
    expect(global7d.stockoutTrend).toHaveLength(7);

    const demoFOnly = buildDashboardSnapshot(FALLBACK_FACILITIES, {
      globalScope: false,
      assignedFacilityIds: [FALLBACK_FACILITIES[5].id],
      selectedFacilityId: null,
      horizonDays: 7,
      criticality: "CRITICAL",
      roles: ["FACILITY_MANAGER"],
    });

    expect(demoFOnly.kpis.totalFacilities).toBe(1);
    expect(demoFOnly.kpis.criticalShortageCount).toBe(1);
    expect(demoFOnly.kpis.procurementAlertCount).toBe(1);
    expect(demoFOnly.stockoutTrend).toHaveLength(7);
    expect(demoFOnly.facilityHealth.map((r) => r.facility.code)).toEqual([
      "DEMO-F",
    ]);

    const lowCritOnly = buildDashboardSnapshot(FALLBACK_FACILITIES, {
      globalScope: true,
      assignedFacilityIds: [],
      selectedFacilityId: null,
      horizonDays: 30,
      criticality: "LOW",
      roles: ["PLATFORM_ADMIN"],
    });

    expect(lowCritOnly.kpis.criticalShortageCount).toBe(0);
    expect(lowCritOnly.kpis.procurementAlertCount).toBe(0);
    expect(lowCritOnly.stockoutTrend).toHaveLength(15);
  });
});
