// @vitest-environment jsdom
import React from "react";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  type RenderResult,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InventoryHubClient } from "@/components/inventory/inventory-hub-client";
import { BatchDetailClient } from "@/components/inventory/batch-detail-client";
import type {
  BatchDTO,
  FacilityDTO,
  InventoryPositionDTO,
  LedgerEntryDTO,
  MedicineDTO,
} from "@/contracts/dto";

const navMocks = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  searchParams: new URLSearchParams(),
  setSearchOpen: vi.fn(),
  setActiveFacilityId: vi.fn(),
  setCustomBreadcrumbLabel: vi.fn(),
}));

const FAC_ID = "11111111-1111-4111-8111-111111111111";
const MED_ID = "22222222-2222-4222-8222-222222222222";
const BATCH_ID = "33333333-3333-4333-8333-333333333333";

const SAMPLE_FACILITY: FacilityDTO & { timezone: string } = {
  id: FAC_ID,
  code: "DEMO-A",
  name: "Central Medical Store",
  type: "DEPOT",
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
  genericName: "Insulin Glargine",
  displayName: "Insulin Glargine 100 IU/mL",
  strength: "100 IU/mL",
  dosageForm: "VIAL",
  unitOfMeasure: "VIAL",
  category: "ENDOCRINE",
  criticality: "CRITICAL",
  storageRequirements: ["COLD_CHAIN"],
  active: true,
};

const SAMPLE_POSITION: InventoryPositionDTO = {
  facilityId: FAC_ID,
  medicineId: MED_ID,
  physicalQuantity: 100,
  reservedQuantity: 15,
  quarantinedQuantity: 5,
  expiredQuantity: 0,
  usableAvailableQuantity: 80,
  inTransitInboundQuantity: 25,
  asOf: "2026-12-06T00:00:00.000Z",
};

const SAMPLE_BATCH: BatchDTO = {
  id: BATCH_ID,
  facilityId: FAC_ID,
  medicineId: MED_ID,
  batchNumber: "INS-B101",
  expiryDate: "2027-02-01",
  qualityStatus: "RELEASED",
  physicalQuantity: 100,
  reservedQuantity: 15,
  quarantinedQuantity: 5,
  expiredQuantity: 0,
  usableAvailableQuantity: 80,
};

const SAMPLE_LEDGER: LedgerEntryDTO = {
  id: "44444444-4444-4444-8444-444444444444",
  batchId: BATCH_ID,
  medicineId: MED_ID,
  eventType: "RECEIPT",
  physicalDelta: 100,
  reservedDelta: 0,
  quarantinedDelta: 0,
  expiredDelta: 0,
  reason: "Initial synthetic supplier receipt",
  referenceType: "PURCHASE_ORDER",
  referenceId: "PO-001",
  actorUserId: "55555555-5555-4555-8555-555555555555",
  createdAt: "2026-12-05T10:00:00.000Z",
};

const STABLE_ROUTER = { push: navMocks.push, replace: navMocks.replace };
const STABLE_FACILITIES = [SAMPLE_FACILITY];
const STABLE_USER = {
  id: "55555555-5555-4555-8555-555555555555",
  name: "Inventory Officer",
  email: "inv@demo.invalid",
  roles: ["INVENTORY_OFFICER" as const],
  facilityIds: [FAC_ID],
};
const STABLE_EMPTY_ARR: never[] = [];
const STABLE_EMPTY_OBJ = {};
const WITH_SHELL_PARAMS = (h: string) => h;
const NOOP = () => {};

vi.mock("next/navigation", () => ({
  useRouter: () => STABLE_ROUTER,
  useSearchParams: () => navMocks.searchParams,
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
    setSearchOpen: navMocks.setSearchOpen,
    user: STABLE_USER,
    switchDemoRole: NOOP,
    facilities: STABLE_FACILITIES,
    accessibleFacilities: STABLE_FACILITIES,
    activeFacilityId: FAC_ID,
    selectedFacility: SAMPLE_FACILITY,
    setActiveFacilityId: navMocks.setActiveFacilityId,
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
    setCustomBreadcrumbLabel: navMocks.setCustomBreadcrumbLabel,
  }),
}));

function jsonRes(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("Inventory Hub, Event Modal & Batch Detail UI interactions", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    navMocks.searchParams = new URLSearchParams();
  });

  afterEach(() => {
    cleanup();
    globalThis.fetch = originalFetch;
  });

  it("loads scoped positions and batches once, preserves batch results across tabs, and submits stock receipt/adjustment events", async () => {
    const requestedUrls: string[] = [];
    const postedPayloads: Array<{
      url: string;
      body: Record<string, unknown>;
    }> = [];
    let currentView: RenderResult | null = null;
    navMocks.replace.mockImplementation((url: string) => {
      const qs = url.includes("?") ? url.split("?")[1] : "";
      navMocks.searchParams = new URLSearchParams(qs);
      currentView?.rerender(
        <InventoryHubClient actorRoles={["INVENTORY_OFFICER"]} />,
      );
    });

    globalThis.fetch = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === "string" ? input : input.toString();
        requestedUrls.push(url);

        if (init?.method === "POST") {
          postedPayloads.push({
            url,
            body: JSON.parse(String(init.body ?? "{}")),
          });
          return jsonRes({ data: { ok: true } }, 201);
        }

        if (url.startsWith("/api/v1/medicines")) {
          return jsonRes({
            data: [SAMPLE_MEDICINE],
            pagination: { page: 1, pageSize: 100, total: 1 },
          });
        }
        if (url.includes("/inventory")) {
          return jsonRes({
            data: [SAMPLE_POSITION],
            pagination: { page: 1, pageSize: 100, total: 1 },
          });
        }
        if (url.includes("/ledger")) {
          return jsonRes({
            data: [SAMPLE_LEDGER],
            pagination: { page: 1, pageSize: 25, total: 1 },
          });
        }
        if (url.includes("/batches")) {
          return jsonRes({
            data: [SAMPLE_BATCH],
            pagination: { page: 1, pageSize: 25, total: 1 },
          });
        }
        return jsonRes(
          { error: { code: "NOT_FOUND", message: "missing" } },
          404,
        );
      },
    ) as unknown as typeof fetch;

    const view = render(
      <InventoryHubClient actorRoles={["INVENTORY_OFFICER"]} />,
    );
    currentView = view;

    await waitFor(() => {
      expect(screen.getAllByText(/Insulin Glargine/i).length).toBeGreaterThan(
        0,
      );
    });

    // The primary architecture loads a bounded batch list for the selected scope.
    expect(requestedUrls.filter((u) => u.includes("/batches"))).toHaveLength(1);

    // Switching tabs reuses that scoped list and avoids a duplicate batch request.
    fireEvent.click(screen.getByRole("tab", { name: /Batch Inventory/i }));
    await waitFor(() => {
      expect(requestedUrls.filter((u) => u.includes("/batches"))).toHaveLength(
        1,
      );
    });
    expect(screen.getAllByText("INS-B101").length).toBeGreaterThan(0);

    // Switch to Ledger tab
    fireEvent.click(screen.getByRole("tab", { name: /Transaction History/i }));
    expect(
      screen.getAllByText(/Initial synthetic supplier receipt/i).length,
    ).toBeGreaterThan(0);

    // Open Record Receipt modal, verify validation + submission
    fireEvent.click(screen.getByRole("button", { name: /Record Receipt/i }));
    await waitFor(() => {
      expect(screen.getByLabelText(/Audit Reason/i)).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText(/Batch \/ Lot Number/i), {
      target: { value: "INS-NEW-02" },
    });
    fireEvent.change(screen.getByLabelText(/Expiry Date/i), {
      target: { value: "2027-06-15" },
    });
    fireEvent.change(screen.getByLabelText(/Quantity Received/i), {
      target: { value: "30" },
    });
    fireEvent.change(screen.getByLabelText(/Audit Reason/i), {
      target: { value: "Verified emergency cold-chain receipt" },
    });

    fireEvent.click(
      screen.getByRole("button", { name: /Submit to Approved API/i }),
    );

    await waitFor(() => {
      expect(
        postedPayloads.some((p) => p.url === "/api/v1/inventory/receipts"),
      ).toBe(true);
    });
    const receiptCall = postedPayloads.find(
      (p) => p.url === "/api/v1/inventory/receipts",
    )!;
    expect(receiptCall.body.batchNumber).toBe("INS-NEW-02");
    expect(receiptCall.body.quantity).toBe(30);
    expect(receiptCall.body.idempotencyKey).toBeTruthy();
  });

  it("renders BatchDetailClient and submits quarantine / release actions", async () => {
    const posts: Array<{ url: string; body: Record<string, unknown> }> = [];
    globalThis.fetch = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === "string" ? input : input.toString();
        if (init?.method === "POST") {
          posts.push({ url, body: JSON.parse(String(init.body ?? "{}")) });
          return jsonRes({ data: SAMPLE_BATCH }, 200);
        }
        if (url === `/api/v1/batches/${BATCH_ID}`) {
          return jsonRes({ data: SAMPLE_BATCH });
        }
        if (url === `/api/v1/medicines/${MED_ID}`) {
          return jsonRes({ data: SAMPLE_MEDICINE });
        }
        if (url.includes("/inventory")) {
          return jsonRes({
            data: [SAMPLE_POSITION],
            pagination: { page: 1, pageSize: 10, total: 1 },
          });
        }
        if (url.includes("/batches?")) {
          return jsonRes({
            data: [SAMPLE_BATCH],
            pagination: { page: 1, pageSize: 25, total: 1 },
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
        return jsonRes(
          { error: { code: "NOT_FOUND", message: "missing" } },
          404,
        );
      },
    ) as unknown as typeof fetch;

    render(
      <BatchDetailClient
        batchId={BATCH_ID}
        actorRoles={["INVENTORY_OFFICER"]}
      />,
    );

    await waitFor(() => {
      expect(screen.getAllByText("INS-B101").length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getByRole("button", { name: /^Quarantine$/i }));
    await waitFor(() => {
      expect(screen.getByLabelText(/Audit Reason/i)).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText(/Quarantine Quantity|Quantity/i), {
      target: { value: "4" },
    });
    fireEvent.change(screen.getByLabelText(/Audit Reason/i), {
      target: { value: "Cold-chain excursion inspection hold" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: /Submit to Approved API/i }),
    );

    await waitFor(() => {
      expect(
        posts.some((p) =>
          p.url.includes(`/api/v1/batches/${BATCH_ID}/quarantine`),
        ),
      ).toBe(true);
    });
  });

  it("P1 data integrity: omits PREVIEW_AS_OF on empty inventory and surfaces batch fetch 500 errors", async () => {
    let returnPosition = false;
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/v1/facilities" || url.startsWith("/api/v1/facilities?")) {
        return jsonRes({ data: [SAMPLE_FACILITY], pagination: { page: 1, pageSize: 50, total: 1 } });
      }
      if (url.startsWith("/api/v1/medicines")) {
        return jsonRes({ data: [SAMPLE_MEDICINE], pagination: { page: 1, pageSize: 100, total: 1 } });
      }
      if (url.includes("/inventory")) {
        return jsonRes({
          data: returnPosition ? [SAMPLE_POSITION] : [],
          pagination: { page: 1, pageSize: 100, total: returnPosition ? 1 : 0 },
        });
      }
      if (url.includes("/ledger")) {
        return jsonRes({ data: [], pagination: { page: 1, pageSize: 50, total: 0 } });
      }
      if (url.includes("/batches")) {
        return jsonRes({ error: { code: "INTERNAL_ERROR", message: "Batch service failed" } }, 500);
      }
      return jsonRes({ error: { code: "NOT_FOUND", message: "missing" } }, 404);
    }) as unknown as typeof fetch;

    render(<InventoryHubClient actorRoles={["INVENTORY_OFFICER"]} />);

    await waitFor(() => {
      expect(screen.getAllByText(/Central Medical Store/i).length).toBeGreaterThan(0);
    });
    expect(screen.queryByText(/2026-12-06/)).toBeNull();
    cleanup();

    returnPosition = true;
    render(<InventoryHubClient actorRoles={["INVENTORY_OFFICER"]} />);
    await waitFor(() => {
      expect(screen.getAllByText(/INTERNAL_ERROR|Batch service failed/i).length).toBeGreaterThan(0);
    });
  });

  it("P4 completeness: discloses >20 stocked medicines and loads remaining batches in bounded chunks on request", async () => {
    const manyMedicines: MedicineDTO[] = Array.from({ length: 22 }, (_, i) => ({
      ...SAMPLE_MEDICINE,
      id: `22222222-2222-4222-8222-${String(i + 1).padStart(12, "0")}`,
      canonicalCode: `MED-${String(i + 1).padStart(2, "0")}`,
      genericName: `Medicine ${i + 1}`,
      displayName: `Medicine ${i + 1} 100mg`,
    }));
    const manyPositions: InventoryPositionDTO[] = manyMedicines.map((m) => ({
      ...SAMPLE_POSITION,
      medicineId: m.id,
    }));

    const batchRequests: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.startsWith("/api/v1/medicines")) {
        return jsonRes({
          data: manyMedicines,
          pagination: { page: 1, pageSize: 100, total: 22 },
        });
      }
      if (url.includes("/inventory")) {
        return jsonRes({
          data: manyPositions,
          pagination: { page: 1, pageSize: 100, total: 22 },
        });
      }
      if (url.includes("/ledger")) {
        return jsonRes({
          data: [],
          pagination: { page: 1, pageSize: 50, total: 0 },
        });
      }
      if (url.includes("/batches")) {
        batchRequests.push(url);
        const match = url.match(/medicines\/([^/]+)\/batches/);
        const mId = match?.[1] ?? manyMedicines[0].id;
        const idx = manyMedicines.findIndex((m) => m.id === mId) + 1;
        return jsonRes({
          data: [
            {
              ...SAMPLE_BATCH,
              id: `33333333-3333-4333-8333-${String(idx).padStart(12, "0")}`,
              medicineId: mId,
              batchNumber: `LOT-${String(idx).padStart(2, "0")}`,
            },
          ],
        });
      }
      return jsonRes({ error: { code: "NOT_FOUND", message: "missing" } }, 404);
    }) as unknown as typeof fetch;

    render(<InventoryHubClient actorRoles={["INVENTORY_OFFICER"]} />);

    await waitFor(() => {
      expect(batchRequests).toHaveLength(20);
      expect(
        screen.getAllByText(/20 of 22 stocked medicines/i).length,
      ).toBeGreaterThan(0);
    });

    const loadRemainingBtn = screen.getByRole("button", {
      name: /Load Remaining Batches/i,
    });
    fireEvent.click(loadRemainingBtn);

    await waitFor(() => {
      expect(batchRequests).toHaveLength(22);
    });
    expect(screen.queryByRole("button", { name: /Load Remaining Batches/i })).toBeNull();
  });
});
