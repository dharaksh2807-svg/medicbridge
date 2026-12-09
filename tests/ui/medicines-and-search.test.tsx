// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GlobalSearchDialog, GlobalSearchTrigger } from "@/components/navigation/global-search";
import { MedicineCatalogueClient } from "@/components/medicines/medicine-catalogue-client";
import { MedicineDetailClient } from "@/components/medicines/medicine-detail-client";
import { SimulatorClient } from "@/components/simulation/simulator-client";
import type {
  BatchDTO,
  FacilityDTO,
  InventoryPositionDTO,
  LedgerEntryDTO,
  MedicineDTO,
} from "@/contracts/dto";

const uiMocks = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  setSearchOpen: vi.fn(),
  setActiveFacilityId: vi.fn(),
  setCustomBreadcrumbLabel: vi.fn(),
  searchOpen: true,
}));

const FAC_ID = "11111111-1111-4111-8111-111111111111";
const MED_ID = "22222222-2222-4222-8222-222222222222";
const BATCH_ID = "33333333-3333-4333-8333-333333333333";

const SAMPLE_FACILITY: FacilityDTO & { timezone: string } = {
  id: FAC_ID,
  code: "DEMO-A",
  name: "Central Hospital",
  type: "HOSPITAL",
  status: "ACTIVE",
  latitude: 23.25,
  longitude: 77.41,
  address: "Bhopal",
  storageCapabilities: ["AMBIENT", "COLD_CHAIN"],
  timezone: "Asia/Kolkata",
};

const SAMPLE_MEDICINE: MedicineDTO = {
  id: MED_ID,
  canonicalCode: "SYN-MED-01",
  genericName: "Amoxicillin",
  displayName: "Amoxicillin 500mg Capsule",
  strength: "500mg",
  dosageForm: "CAPSULE",
  unitOfMeasure: "CAPSULE",
  category: "ANTIBIOTIC",
  criticality: "HIGH",
  storageRequirements: ["AMBIENT"],
  active: true,
};

const SAMPLE_POSITION: InventoryPositionDTO = {
  facilityId: FAC_ID,
  medicineId: MED_ID,
  physicalQuantity: 200,
  reservedQuantity: 20,
  quarantinedQuantity: 0,
  expiredQuantity: 0,
  usableAvailableQuantity: 180,
  inTransitInboundQuantity: 0,
  asOf: "2026-12-06T00:00:00.000Z",
};

const SAMPLE_BATCH: BatchDTO = {
  id: BATCH_ID,
  facilityId: FAC_ID,
  medicineId: MED_ID,
  batchNumber: "AMX-01",
  expiryDate: "2027-05-01",
  qualityStatus: "RELEASED",
  physicalQuantity: 200,
  reservedQuantity: 20,
  quarantinedQuantity: 0,
  expiredQuantity: 0,
  usableAvailableQuantity: 180,
};

const SAMPLE_LEDGER: LedgerEntryDTO = {
  id: "44444444-4444-4444-8444-444444444444",
  batchId: BATCH_ID,
  medicineId: MED_ID,
  eventType: "RECEIPT",
  physicalDelta: 200,
  reservedDelta: 0,
  quarantinedDelta: 0,
  expiredDelta: 0,
  reason: "Verified antibiotic delivery",
  referenceType: "PURCHASE_ORDER",
  referenceId: "PO-02",
  actorUserId: "55555555-5555-4555-8555-555555555555",
  createdAt: "2026-12-05T08:00:00.000Z",
};

const STABLE_ROUTER = { push: uiMocks.push, replace: uiMocks.replace };
const STABLE_SEARCH_PARAMS = new URLSearchParams();
const STABLE_FACILITIES = [SAMPLE_FACILITY];
const STABLE_USER = {
  id: "55555555-5555-4555-8555-555555555555",
  name: "Admin",
  email: "admin@demo.invalid",
  roles: ["PLATFORM_ADMIN" as const],
  facilityIds: [FAC_ID],
};
const STABLE_SEARCH_ITEMS = [
  {
    id: "screen-dash",
    group: "Screen" as const,
    title: "Executive Dashboard",
    subtitle: "Network overview",
    href: "/dashboard",
    keywords: "dashboard kpi",
  },
  {
    id: "fac-demo-a",
    group: "Facility" as const,
    code: "DEMO-A",
    title: "Central Hospital",
    subtitle: "Bhopal",
    href: `/facilities/${FAC_ID}`,
    keywords: "demo-a central hospital",
  },
];
const STABLE_EMPTY_ARR: never[] = [];
const STABLE_EMPTY_OBJ = {};
const WITH_SHELL_PARAMS = (h: string) => h;
const NOOP = () => {};

vi.mock("next/navigation", () => ({
  useRouter: () => STABLE_ROUTER,
  useSearchParams: () => STABLE_SEARCH_PARAMS,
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
    searchOpen: uiMocks.searchOpen,
    setSearchOpen: uiMocks.setSearchOpen,
    user: STABLE_USER,
    switchDemoRole: NOOP,
    facilities: STABLE_FACILITIES,
    accessibleFacilities: STABLE_FACILITIES,
    activeFacilityId: FAC_ID,
    selectedFacility: SAMPLE_FACILITY,
    setActiveFacilityId: uiMocks.setActiveFacilityId,
    forecastHorizon: 14,
    setForecastHorizon: NOOP,
    hasActiveFilters: false,
    resetGlobalFilters: NOOP,
    withShellParams: WITH_SHELL_PARAMS,
    notifications: STABLE_EMPTY_ARR,
    unreadCount: 0,
    markNotificationRead: NOOP,
    markAllNotificationsRead: NOOP,
    searchItems: STABLE_SEARCH_ITEMS,
    navBadges: STABLE_EMPTY_OBJ,
    routingHealth: "SIMULATED_FALLBACK",
    customBreadcrumbLabels: STABLE_EMPTY_OBJ,
    setCustomBreadcrumbLabel: uiMocks.setCustomBreadcrumbLabel,
  }),
}));

function jsonRes(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("Medicines Catalogue/Detail, Global Search, and What-If Simulator UI interactions", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    uiMocks.searchOpen = true;
  });

  afterEach(() => {
    cleanup();
    globalThis.fetch = originalFetch;
  });

  it("filters medicines catalogue by search/category/criticality and renders medicine detail", async () => {
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.startsWith(`/api/v1/medicines/${MED_ID}`)) {
        return jsonRes({ data: SAMPLE_MEDICINE });
      }
      if (url.startsWith("/api/v1/medicines")) {
        const isCriticalFilter = url.includes("criticality=CRITICAL");
        return jsonRes({
          data: isCriticalFilter ? [] : [SAMPLE_MEDICINE],
          pagination: { page: 1, pageSize: 100, total: isCriticalFilter ? 0 : 1 },
        });
      }
      if (url.includes("/inventory")) {
        return jsonRes({
          data: [SAMPLE_POSITION],
          pagination: { page: 1, pageSize: 100, total: 1 },
        });
      }
      if (url.includes("/batches")) {
        return jsonRes({ data: [SAMPLE_BATCH] });
      }
      if (url.includes("/ledger")) {
        return jsonRes({
          data: [SAMPLE_LEDGER],
          pagination: { page: 1, pageSize: 25, total: 1 },
        });
      }
      return jsonRes({}, 404);
    }) as unknown as typeof fetch;

    render(<MedicineCatalogueClient />);
    await waitFor(() => {
      expect(screen.getAllByText(/Amoxicillin/i).length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getByRole("button", { name: /^CRITICAL$/i }));
    await waitFor(() => {
      expect(screen.getAllByText(/No medicines/i).length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getByRole("button", { name: /Clear Filters/i }));
    await waitFor(() => {
      expect(screen.getAllByText("SYN-MED-01").length).toBeGreaterThan(0);
    });

    cleanup();
    render(
      <MedicineDetailClient
        medicineId={MED_ID}
        actorRoles={["PLATFORM_ADMIN"]}
      />,
    );
    await waitFor(() => {
      expect(screen.getAllByText("AMX-01").length).toBeGreaterThan(0);
    });
    expect(
      screen.getAllByText(/Verified antibiotic delivery/i).length,
    ).toBeGreaterThan(0);
  });

  it("opens, filters, keyboard-navigates, and closes GlobalSearchDialog", async () => {
    globalThis.fetch = vi.fn(async () =>
      jsonRes({
        data: [SAMPLE_MEDICINE],
        pagination: { page: 1, pageSize: 100, total: 1 },
      }),
    ) as unknown as typeof fetch;

    render(
      <>
        <GlobalSearchTrigger />
        <GlobalSearchDialog />
      </>,
    );

    await waitFor(() => {
      expect(screen.getByLabelText(/Global search query/i)).toBeTruthy();
    });

    const input = screen.getByLabelText(/Global search query/i);
    fireEvent.change(input, { target: { value: "Central Hospital" } });
    expect(screen.getAllByText(/Central Hospital/i).length).toBeGreaterThan(0);

    fireEvent.keyDown(input, { key: "Enter" });
    expect(uiMocks.push).toHaveBeenCalledWith(`/facilities/${FAC_ID}`);

    fireEvent.keyDown(input, { key: "Escape" });
    expect(uiMocks.setSearchOpen).toHaveBeenCalledWith(false);
  });

  it("submits non-mutating what-if simulations and surfaces validation errors in SimulatorClient", async () => {
    const sampleRun = {
      id: "66666666-6666-4666-8666-666666666666",
      name: "Demand Surge +50%",
      scenarioType: "DEMAND_INCREASE",
      createdAt: "2026-12-06T00:00:00.000Z",
      outputSnapshot: {
        provenance: "SIMULATED",
        scenarioName: "Demand Surge +50%",
        mutationsApplied: [
          {
            scenarioType: "DEMAND_INCREASE",
            summary: "Applied 1.5x multiplier",
            affectedEntities: {
              facilityIds: [FAC_ID],
              medicineIds: [MED_ID],
              batchIds: [],
              referenceIds: [],
              routeKeys: [],
            },
          },
        ],
        before: {
          kpis: {
            criticalShortageCount: 1,
            highShortageCount: 1,
            safetyBreachCount: 2,
            totalUsableUnits: 500,
            totalConfirmedInboundUnits: 50,
            projectedDepletionCount: 1,
            averageDaysOfCover: 12.5,
            estimatedProcurementUnits: 40,
          },
        },
        after: {
          kpis: {
            criticalShortageCount: 3,
            highShortageCount: 2,
            safetyBreachCount: 4,
            totalUsableUnits: 500,
            totalConfirmedInboundUnits: 50,
            projectedDepletionCount: 3,
            averageDaysOfCover: 8.3,
            estimatedProcurementUnits: 120,
          },
        },
        delta: {
          criticalShortageCountDelta: 2,
          highShortageCountDelta: 1,
          safetyBreachCountDelta: 2,
          projectedDepletionCountDelta: 2,
          averageDaysOfCoverDelta: -4.2,
          estimatedProcurementUnitsDelta: 80,
          worstAffectedPairs: [],
        },
        assumptions: ["Synthetic isolated simulation only."],
      },
    };

    let postCount = 0;
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/v1/simulations" && init?.method === "POST") {
        postCount += 1;
        if (postCount === 1) {
          return jsonRes(
            {
              error: {
                code: "VALIDATION_ERROR",
                message: "Simulated test validation error",
              },
            },
            422,
          );
        }
        return jsonRes({ data: sampleRun }, 201);
      }
      if (url === "/api/v1/simulations") {
        return jsonRes({ data: [sampleRun] });
      }
      return jsonRes({ data: sampleRun });
    }) as unknown as typeof fetch;

    render(
      <SimulatorClient
        facilities={[{ id: FAC_ID, code: "DEMO-A", name: "Central Hospital" }]}
        isAdmin={true}
        canRunSimulation={true}
      />,
    );

    await waitFor(() => {
      expect(screen.getAllByText(/Demand Surge \+50%/i).length).toBeGreaterThan(0);
    });

    // Submit once -> error banner shown
    const submitBtn = screen
      .getAllByRole("button")
      .find((b) => b.getAttribute("type") === "submit")!;
    fireEvent.click(submitBtn);
    await waitFor(() => {
      expect(screen.getByText(/Simulated test validation error/i)).toBeTruthy();
    });

    // Switch scenario to SUPPLIER_DELIVERY_DELAY & resubmit -> succeeds
    fireEvent.change(screen.getByLabelText(/Scenario Type/i), {
      target: { value: "SUPPLIER_DELIVERY_DELAY" },
    });
    fireEvent.click(submitBtn);
    await waitFor(() => {
      expect(postCount).toBe(2);
    });
  });

  it("P1 data integrity: excludes mock DEMO categories, omits preview fallback by default, and surfaces batch/ledger 500 errors", async () => {
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.startsWith("/api/v1/medicines")) {
        return jsonRes({
          data: [SAMPLE_MEDICINE],
          pagination: { page: 1, pageSize: 100, total: 1 },
        });
      }
      if (url.includes("/inventory")) {
        return jsonRes({
          data: [],
          pagination: { page: 1, pageSize: 100, total: 0 },
        });
      }
      return jsonRes({}, 404);
    }) as unknown as typeof fetch;

    render(<MedicineCatalogueClient />);
    await waitFor(() => {
      expect(screen.getAllByText(/Amoxicillin/i).length).toBeGreaterThan(0);
    });
    expect(screen.queryByRole("button", { name: /^DEMO$/i })).toBeNull();
    expect(
      screen.getByRole("link", {
        name: /Open facility batch inventory for Amoxicillin/i,
      }),
    ).toBeTruthy();
    cleanup();

    // Unmounted 404 must NOT silently show PREVIEW_MEDICINES by default
    globalThis.fetch = vi.fn(async () =>
      new Response("<!DOCTYPE html><html>404</html>", {
        status: 404,
        headers: { "content-type": "text/html" },
      }),
    ) as unknown as typeof fetch;
    render(<MedicineCatalogueClient />);
    await waitFor(() => {
      expect(screen.queryByText(/Synthetic Medicine X/i)).toBeNull();
      expect(screen.getAllByText(/ROUTE_NOT_MOUNTED|not yet mounted|unavailable|404/i).length).toBeGreaterThan(0);
    });
    cleanup();

    // MedicineDetailClient must NOT inject PREVIEW_AS_OF when inventory is empty and must surface /batches 500
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === `/api/v1/medicines/${MED_ID}`) {
        return jsonRes({ data: SAMPLE_MEDICINE });
      }
      if (url.includes("/inventory")) {
        return jsonRes({ data: [], pagination: { page: 1, pageSize: 25, total: 0 } });
      }
      if (url.includes("/batches") || url.includes("/ledger")) {
        return jsonRes({ error: { code: "DB_ERROR", message: "Inventory query failed" } }, 500);
      }
      return jsonRes({}, 404);
    }) as unknown as typeof fetch;

    render(
      <MedicineDetailClient
        medicineId={MED_ID}
        actorRoles={["PLATFORM_ADMIN"]}
      />,
    );
    await waitFor(() => {
      expect(screen.getAllByText(/Amoxicillin/i).length).toBeGreaterThan(0);
    });
    expect(screen.queryByText(/2026-12-06/)).toBeNull();
    await waitFor(() => {
      expect(screen.getAllByText(/DB_ERROR|Inventory query failed/i).length).toBeGreaterThan(0);
    });
  });
});
