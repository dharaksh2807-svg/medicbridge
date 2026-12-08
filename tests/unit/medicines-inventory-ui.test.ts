import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ApiFailure } from "@/server/api/errors";

const mocks = vi.hoisted(() => ({
  principal: vi.fn(),
  redirect: vi.fn(),
  medicinesClient: vi.fn(() => "MEDICINES_CLIENT"),
  medicineDetailClient: vi.fn((_props: Record<string, unknown>) => {
    void _props;
    return "MEDICINE_DETAIL_CLIENT";
  }),
  inventoryHubClient: vi.fn((_props: Record<string, unknown>) => {
    void _props;
    return "INVENTORY_HUB_CLIENT";
  }),
  batchDetailClient: vi.fn((_props: Record<string, unknown>) => {
    void _props;
    return "BATCH_DETAIL_CLIENT";
  }),
  fetchMock: vi.fn(),
}));

vi.mock("@/server/auth/session", () => ({
  requirePrincipal: mocks.principal,
}));
vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/medicines/medicine-catalogue-client", () => ({
  MedicineCatalogueClient: () => {
    mocks.medicinesClient();
    return null;
  },
}));
vi.mock("@/components/medicines/medicine-detail-client", () => ({
  MedicineDetailClient: (props: Record<string, unknown>) => {
    mocks.medicineDetailClient(props);
    return null;
  },
}));
vi.mock("@/components/inventory/inventory-hub-client", () => ({
  InventoryHubClient: (props: Record<string, unknown>) => {
    mocks.inventoryHubClient(props);
    return null;
  },
}));
vi.mock("@/components/inventory/batch-detail-client", () => ({
  BatchDetailClient: (props: Record<string, unknown>) => {
    mocks.batchDetailClient(props);
    return null;
  },
}));

import MedicinesPage from "@/app/(dashboard)/medicines/page";
import MedicineDetailPage from "@/app/(dashboard)/medicines/[id]/page";
import InventoryPage from "@/app/(dashboard)/inventory/page";
import BatchDetailPage from "@/app/(dashboard)/inventory/batches/[id]/page";
import {
  fetchBatchById,
  fetchFacilityInventory,
  fetchFacilityLedger,
  fetchFacilityMedicineBatches,
  fetchMedicineById,
  fetchMedicines,
  postBatchQuarantine,
  postBatchReleaseQuarantine,
  postInventoryAdjustment,
  postInventoryConsumption,
  postInventoryReceipt,
} from "@/components/inventory/api-client";
import { getPreviewBatchById } from "@/components/inventory/contract-preview-data";
import {
  canRecordInventoryEvents,
  InventoryPositionSummaryCards,
} from "@/components/inventory/quantity-display";

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("fetch", mocks.fetchMock);
});

describe("Phase 2C route auth and UUID boundary checks", () => {
  it("redirects unauthenticated visitors on all 4 routes to /login", async () => {
    mocks.principal.mockRejectedValue(
      new ApiFailure(401, "UNAUTHENTICATED", "Sign in required"),
    );
    mocks.redirect.mockImplementation(() => {
      throw new Error("redirect");
    });

    await expect(MedicinesPage()).rejects.toThrow("redirect");
    await expect(
      MedicineDetailPage({
        params: Promise.resolve({ id: "30000000-0000-4000-8000-000000000001" }),
      }),
    ).rejects.toThrow("redirect");
    await expect(InventoryPage()).rejects.toThrow("redirect");
    await expect(
      BatchDetailPage({
        params: Promise.resolve({ id: "40000000-0000-4000-8000-000000000001" }),
      }),
    ).rejects.toThrow("redirect");

    expect(mocks.redirect).toHaveBeenCalledTimes(4);
    expect(mocks.redirect).toHaveBeenCalledWith("/login");
  });

  it("renders not-found error state for invalid medicine or batch UUIDs", async () => {
    mocks.principal.mockResolvedValue({
      id: "user-1",
      roles: ["INVENTORY_OFFICER"],
      facilityIds: ["fac-a"],
    });

    const medHtml = renderToStaticMarkup(
      await MedicineDetailPage({
        params: Promise.resolve({ id: "not-a-uuid" }),
      }),
    );
    expect(medHtml).toContain("Invalid medicine identifier");
    expect(mocks.medicineDetailClient).not.toHaveBeenCalled();

    const batchHtml = renderToStaticMarkup(
      await BatchDetailPage({
        params: Promise.resolve({ id: "not-a-uuid" }),
      }),
    );
    expect(batchHtml).toContain("Invalid batch identifier");
    expect(mocks.batchDetailClient).not.toHaveBeenCalled();
  });

  it("passes server-verified roles into detail and inventory hub views", async () => {
    mocks.principal.mockResolvedValue({
      id: "user-1",
      roles: ["INVENTORY_OFFICER"],
      facilityIds: ["10000000-0000-4000-8000-000000000001"],
    });

    renderToStaticMarkup(await MedicinesPage());
    expect(mocks.medicinesClient).toHaveBeenCalledTimes(1);

    renderToStaticMarkup(
      await MedicineDetailPage({
        params: Promise.resolve({ id: "30000000-0000-4000-8000-000000000001" }),
      }),
    );
    expect(mocks.medicineDetailClient).toHaveBeenCalledWith(
      expect.objectContaining({
        medicineId: "30000000-0000-4000-8000-000000000001",
        actorRoles: ["INVENTORY_OFFICER"],
      }),
    );

    renderToStaticMarkup(await InventoryPage());
    expect(mocks.inventoryHubClient).toHaveBeenCalledWith(
      expect.objectContaining({ actorRoles: ["INVENTORY_OFFICER"] }),
    );

    renderToStaticMarkup(
      await BatchDetailPage({
        params: Promise.resolve({ id: "40000000-0000-4000-8000-000000000001" }),
      }),
    );
    expect(mocks.batchDetailClient).toHaveBeenCalledWith(
      expect.objectContaining({
        batchId: "40000000-0000-4000-8000-000000000001",
        actorRoles: ["INVENTORY_OFFICER"],
      }),
    );
  });
});

describe("API contract client and permission helpers", () => {
  it("calls approved GET endpoints with expected query strings", async () => {
    mocks.fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ data: [], pagination: { page: 1, pageSize: 25, total: 0 } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    await fetchMedicines({
      page: 2,
      pageSize: 10,
      q: "Cef",
      category: "ANTIBIOTIC",
      criticality: "CRITICAL",
    });
    expect(mocks.fetchMock.mock.calls[0][0]).toBe(
      "/api/v1/medicines?page=2&pageSize=10&q=Cef&category=ANTIBIOTIC&criticality=CRITICAL",
    );

    await fetchMedicineById("30000000-0000-4000-8000-000000000001");
    expect(mocks.fetchMock.mock.calls[1][0]).toBe(
      "/api/v1/medicines/30000000-0000-4000-8000-000000000001",
    );

    await fetchFacilityInventory("fac-1", {
      medicineId: "med-1",
      page: 1,
      pageSize: 50,
    });
    expect(mocks.fetchMock.mock.calls[2][0]).toBe(
      "/api/v1/facilities/fac-1/inventory?medicineId=med-1&page=1&pageSize=50",
    );

    await fetchFacilityMedicineBatches("fac-1", "med-1");
    expect(mocks.fetchMock.mock.calls[3][0]).toBe(
      "/api/v1/facilities/fac-1/medicines/med-1/batches",
    );

    await fetchBatchById("batch-1");
    expect(mocks.fetchMock.mock.calls[4][0]).toBe("/api/v1/batches/batch-1");

    await fetchFacilityLedger("fac-1", { page: 1, pageSize: 25, batchId: "batch-1" });
    expect(mocks.fetchMock.mock.calls[5][0]).toBe(
      "/api/v1/facilities/fac-1/ledger?page=1&pageSize=25&batchId=batch-1",
    );
  });

  it("distinguishes unmounted Next.js route 404 from structured API NOT_FOUND", async () => {
    mocks.fetchMock.mockResolvedValueOnce(
      new Response("<html>404 Not Found</html>", {
        status: 404,
        headers: { "Content-Type": "text/html" },
      }),
    );
    const unmounted = await fetchMedicines();
    expect(unmounted.ok).toBe(false);
    if (!unmounted.ok) {
      expect(unmounted.unmountedRoute).toBe(true);
      expect(unmounted.error.code).toBe("ROUTE_NOT_MOUNTED");
    }

    mocks.fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: {
            code: "NOT_FOUND",
            message: "Medicine not found.",
            requestId: "req-404",
          },
        }),
        { status: 404, headers: { "Content-Type": "application/json" } },
      ),
    );
    const domainNotFound = await fetchMedicineById(
      "30000000-0000-4000-8000-000000000999",
    );
    expect(domainNotFound.ok).toBe(false);
    if (!domainNotFound.ok) {
      expect(domainNotFound.unmountedRoute).toBe(false);
      expect(domainNotFound.error.code).toBe("NOT_FOUND");
      expect(domainNotFound.error.requestId).toBe("req-404");
    }
  });

  it("submits approved inventory mutations with idempotency keys and handles 409 conflicts", async () => {
    mocks.fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            code: "INSUFFICIENT_STOCK",
            message: "The requested quantity exceeds eligible available stock.",
            requestId: "req-409",
          },
        }),
        { status: 409, headers: { "Content-Type": "application/json" } },
      ),
    );

    const receipt = await postInventoryReceipt({
      facilityId: "10000000-0000-4000-8000-000000000001",
      medicineId: "30000000-0000-4000-8000-000000000001",
      batchNumber: "LOT-1",
      expiryDate: "2027-06-30",
      quantity: 10,
      reason: "Synthetic receipt",
      idempotencyKey: "12345678-1234-4123-8123-123456789012",
    });
    expect(receipt.ok).toBe(false);
    if (!receipt.ok) expect(receipt.error.code).toBe("INSUFFICIENT_STOCK");

    await postInventoryConsumption({
      facilityId: "10000000-0000-4000-8000-000000000001",
      medicineId: "30000000-0000-4000-8000-000000000001",
      batchAllocations: [
        { batchId: "40000000-0000-4000-8000-000000000001", quantity: 2 },
      ],
      consumedAt: "2026-12-06T00:00:00.000Z",
      reason: "Daily consumption",
      idempotencyKey: "22345678-1234-4123-8123-123456789012",
    });
    await postInventoryAdjustment({
      facilityId: "10000000-0000-4000-8000-000000000001",
      batchId: "40000000-0000-4000-8000-000000000001",
      quantityDelta: -1,
      reason: "Cycle count reconciliation",
      idempotencyKey: "32345678-1234-4123-8123-123456789012",
    });
    await postBatchQuarantine("40000000-0000-4000-8000-000000000001", {
      quantity: 2,
      reason: "Cold-chain excursion inspection",
      idempotencyKey: "42345678-1234-4123-8123-123456789012",
    });
    await postBatchReleaseQuarantine("40000000-0000-4000-8000-000000000001", {
      quantity: 2,
      reason: "QA cleared",
      idempotencyKey: "52345678-1234-4123-8123-123456789012",
    });

    expect(mocks.fetchMock.mock.calls.map((c) => c[0])).toEqual([
      "/api/v1/inventory/receipts",
      "/api/v1/inventory/consumption",
      "/api/v1/inventory/adjustments",
      "/api/v1/batches/40000000-0000-4000-8000-000000000001/quarantine",
      "/api/v1/batches/40000000-0000-4000-8000-000000000001/release-quarantine",
    ]);
  });

  it("enforces fail-closed scope in advisory permissions and preview batch lookup", () => {
    expect(
      canRecordInventoryEvents(["PLATFORM_ADMIN"], "fac-b", []).allowed,
    ).toBe(true);
    expect(
      canRecordInventoryEvents(["INVENTORY_OFFICER"], "fac-a", ["fac-a"])
        .allowed,
    ).toBe(true);
    expect(
      canRecordInventoryEvents(["INVENTORY_OFFICER"], "fac-b", ["fac-a"])
        .allowed,
    ).toBe(false);
    expect(
      canRecordInventoryEvents(["AUDITOR"], "fac-a", ["fac-a"]).allowed,
    ).toBe(false);

    // Batch 4000...0010 belongs to DEMO-B; user scoped only to DEMO-A must not see it
    const outOfScope = getPreviewBatchById(
      "40000000-0000-4000-8000-000000000010",
      [
        {
          id: "fac-a",
          code: "DEMO-A",
          name: "Hospital A",
          type: "HOSPITAL",
          status: "ACTIVE",
          storageCapabilities: ["AMBIENT"],
        },
      ],
    );
    expect(outOfScope).toBeNull();
  });

  it("renders physical, reserved, quarantined, expired, available, and incoming quantities distinctly", () => {
    const html = renderToStaticMarkup(
      InventoryPositionSummaryCards({
        position: {
          physicalQuantity: 100,
          usableAvailableQuantity: 70,
          reservedQuantity: 10,
          quarantinedQuantity: 15,
          expiredQuantity: 5,
          inTransitInboundQuantity: 25,
          asOf: "2026-12-06T00:00:00.000Z",
        },
        unitOfMeasure: "VIAL",
        provenance: "VERIFIED",
      }),
    );

    expect(html).toContain("On-Hand (Physical)");
    expect(html).toContain("Available (Usable)");
    expect(html).toContain("Reserved");
    expect(html).toContain("Quarantined");
    expect(html).toContain("Expired");
    expect(html).toContain("Incoming / In-Transit");
    expect(html).toContain("Not included in physical on-hand");
    expect(html).toContain("100");
    expect(html).toContain("70");
    expect(html).toContain("25");
  });
});
