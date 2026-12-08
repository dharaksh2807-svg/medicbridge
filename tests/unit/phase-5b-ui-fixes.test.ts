import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ApiFailure } from "@/server/api/errors";

const mocks = vi.hoisted(() => ({
  principal: vi.fn(),
  facilityFindMany: vi.fn(),
  medicineFindMany: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock("@/server/auth/session", () => ({ requirePrincipal: mocks.principal }));
vi.mock("@/server/db/client", () => ({
  getDb: () => ({
    facility: { findMany: mocks.facilityFindMany },
    medicine: { findMany: mocks.medicineFindMany },
  }),
}));
vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/transfers/new",
  useSearchParams: () => new URLSearchParams(),
}));

import NewTransferPage from "@/app/(dashboard)/transfers/new/page";
import { ShellProvider } from "@/components/navigation/shell-context";
import { ShelfLifeEligibilityBadge } from "@/components/redistribution/redistribution-badges";
import { SimulatorClient } from "@/components/simulation/simulator-client";
import { applyLiveHealthToRecord } from "@/components/facilities/live-hydration";
import { FALLBACK_FACILITIES, mergeFacilitiesWithMetrics } from "@/components/facilities/mock-facilities-data";

beforeEach(() => vi.resetAllMocks());

describe("Phase 5B UI bugfix regression tests", () => {
  it("redirects unauthenticated visitors on /transfers/new to /login", async () => {
    mocks.principal.mockRejectedValue(
      new ApiFailure(401, "UNAUTHENTICATED", "Sign in required"),
    );
    mocks.redirect.mockImplementation(() => {
      throw new Error("redirect");
    });

    await expect(NewTransferPage({})).rejects.toThrow("redirect");
    expect(mocks.redirect).toHaveBeenCalledWith("/login");
    expect(mocks.facilityFindMany).not.toHaveBeenCalled();
  });

  it("renders /transfers/new form prefilled from redistribution query parameters", async () => {
    const donorId = "10000000-0000-4000-8000-000000000002";
    const recipId = "10000000-0000-4000-8000-000000000001";
    const medId = "20000000-0000-4000-8000-000000000001";
    const recId = "30000000-0000-4000-8000-000000000009";

    mocks.principal.mockResolvedValue({
      id: "user-admin",
      roles: ["PLATFORM_ADMIN"],
      facilityIds: [],
    });
    mocks.facilityFindMany.mockResolvedValue([
      {
        id: recipId,
        code: "DEMO-A",
        name: "Central Hospital",
        type: "COMMUNITY_HOSPITAL",
        status: "ACTIVE",
        latitude: 23.25,
        longitude: 77.41,
        address: "Sector 1",
        storageCapabilities: ["AMBIENT"],
      },
      {
        id: donorId,
        code: "DEMO-B",
        name: "North District Hospital",
        type: "DISTRICT_HOSPITAL",
        status: "ACTIVE",
        latitude: 23.31,
        longitude: 77.44,
        address: "Sector 2",
        storageCapabilities: ["AMBIENT", "COLD_CHAIN"],
      },
    ]);
    mocks.medicineFindMany.mockResolvedValue([
      {
        id: medId,
        canonicalCode: "DEMO-X",
        genericName: "Ceftriaxone",
        displayName: "Ceftriaxone 1g Vial",
        strength: "1g",
        dosageForm: "VIAL",
        unitOfMeasure: "VIAL",
        category: "ANTIBIOTIC",
        configuredCriticality: "CRITICAL",
        storageRequirements: ["AMBIENT"],
        active: true,
      },
    ]);

    const element = await NewTransferPage({
      searchParams: Promise.resolve({
        recommendationId: recId,
        donorFacilityId: donorId,
        recipientFacilityId: recipId,
        medicineId: medId,
        proposedQuantity: "42",
        priority: "CRITICAL_IMMINENT",
      }),
    });

    const shellProps: Omit<
      React.ComponentProps<typeof ShellProvider>,
      "children"
    > = {
      initialUser: {
        id: "user-admin",
        name: "Admin",
        email: "admin@demo.medibridge.invalid",
        roles: ["PLATFORM_ADMIN"],
        facilityIds: [],
        isMockPreview: false,
      },
      initialFacilities: [],
    };
    const html = renderToStaticMarkup(
      React.createElement(
        ShellProvider,
        shellProps as React.ComponentProps<typeof ShellProvider>,
        element,
      ),
    );

    expect(html).toContain("Create Inter-Facility Transfer Proposal");
    expect(html).toContain("REC-30000000");
    expect(html).toContain('value="42"');
    expect(html).toContain("DEMO-B · North District Hospital");
    expect(html).toContain("DEMO-X · Ceftriaxone 1g Vial");
  });

  it("distinguishes un-evaluated shelf life from true shelf-life rejections", () => {
    const notEvaluatedHtml = renderToStaticMarkup(
      React.createElement(ShelfLifeEligibilityBadge, {
        eligible: false,
        remainingDays: null,
        minDays: 30,
        evaluated: false,
        compact: true,
      }),
    );
    expect(notEvaluatedHtml).toContain("Not Evaluated");
    expect(notEvaluatedHtml).not.toContain("Shelf-Life Rejected");

    const rejectedHtml = renderToStaticMarkup(
      React.createElement(ShelfLifeEligibilityBadge, {
        eligible: false,
        remainingDays: 12,
        minDays: 30,
        evaluated: true,
        compact: true,
      }),
    );
    expect(rejectedHtml).toContain("Shelf-Life Rejected (12d &lt; 30d)");
  });

  it("renders accessible SimulatorClient labels and handles nullable live health score hydration", () => {
    const simHtml = renderToStaticMarkup(
      React.createElement(SimulatorClient, {
        facilities: [{ id: "f1", code: "DEMO-A", name: "Central Hospital" }],
        isAdmin: true,
      }),
    );
    expect(simHtml).toContain('for="sim-run-name"');
    expect(simHtml).toContain('id="sim-run-name"');
    expect(simHtml).toContain('for="sim-facility-id"');
    expect(simHtml).toContain('for="sim-scenario-type"');
    expect(simHtml).toContain('for="sim-multiplier"');
    expect(simHtml).toContain('step="0.01"');
    expect(simHtml).toContain('noValidate=""');

    const base = mergeFacilitiesWithMetrics(FALLBACK_FACILITIES, {
      roles: ["PLATFORM_ADMIN"],
      facilityIds: [],
      globalScope: true,
    })[0];
    const updated = applyLiveHealthToRecord(base, {
      facility: base.facility,
      region: base.region,
      timezone: base.timezone,
      healthStatus: "AT_RISK",
      healthScore: null,
      storageUtilizationPct: null,
      stockedMedicineCount: 22,
      totalPhysicalUnits: 1200,
      totalUsableUnits: 1050,
      criticalShortageCount: 1,
      highShortageCount: 2,
      expiringBatchCount: 3,
      expiredBatchCount: 0,
      surplusSkuCount: null,
      surplusTotalUnits: null,
      pendingIncomingCount: 1,
      pendingOutgoingCount: 0,
      minDaysOfSupply: 2.5,
      hasColdChain: true,
      isInUserScope: true,
      corridors: [],
    });
    expect(updated.healthScore).toBe(-1);
    expect(updated.stockedMedicineCount).toBe(22);
    expect(updated.criticalShortageCount).toBe(1);
    expect(updated.surplusTotalUnits).toBe(0);
  });

  it("disables SimulatorClient controls and displays read-only banner when canRunSimulation is false", () => {
    const readOnlyHtml = renderToStaticMarkup(
      React.createElement(SimulatorClient, {
        facilities: [{ id: "f1", code: "DEMO-A", name: "Central Hospital" }],
        isAdmin: false,
        canRunSimulation: false,
      }),
    );
    expect(readOnlyHtml).toContain("Read-Only Access");
    expect(readOnlyHtml).toContain("AUDITOR");
    expect(readOnlyHtml).toContain('disabled=""');
    expect(readOnlyHtml).not.toContain(">Run Simulation<");
  });
});
