import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ShellFacilitySummary } from "@/components/shared/types";

const navMocks = vi.hoisted(() => ({
  pathname: "/procurement",
  searchParams: "",
  push: vi.fn(),
  replace: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: navMocks.push, replace: navMocks.replace }),
  usePathname: () => navMocks.pathname,
  useSearchParams: () => new URLSearchParams(navMocks.searchParams),
}));

import { ShellProvider } from "@/components/navigation/shell-context";
import {
  buildProcurementCsv,
  buildScopedProcurementFallback,
  canActorApprovePO,
  canActorCreateOrSubmitPO,
  canActorGenerateRecommendations,
  canActorModifyProposedQuantity,
  canActorReceivePO,
  canActorRejectPO,
  createPurchaseOrderRequest,
  fetchProcurementDetail,
  fetchProcurementRecommendations,
  generateProcurementRecommendations,
  isPurchaseOrderConfirmedInbound,
  mapPoStatusToStage,
  MOCK_FACILITIES_BY_CODE,
  MOCK_MEDICINES_BY_CODE,
  MOCK_PROCUREMENT_RECORDS,
  MOCK_SUPPLIERS_BY_CODE,
  normalizeProcurementRecommendation,
  PROCUREMENT_FACILITY_IDS,
  PROCUREMENT_MEDICINE_IDS,
  PROCUREMENT_REC_IDS,
  PROCUREMENT_SCENARIO_AS_OF,
  PROCUREMENT_SUPPLIER_IDS,
  ProcurementApiError,
  ProcurementCentreClient,
  ProcurementDetailClient,
  receivePurchaseOrderLines,
  rejectPurchaseOrderRequest,
  toPurchaseOrderView,
  transitionPurchaseOrderRequest,
  validateOrderQuantityAgainstOffer,
  type ProcurementActorScope,
  type PurchaseOrderDTO,
} from "@/components/procurement";

const ADMIN_SCOPE: ProcurementActorScope = {
  userId: "user-admin",
  roles: ["PLATFORM_ADMIN"],
  facilityIds: Object.values(PROCUREMENT_FACILITY_IDS),
  isAdmin: true,
  scenarioAsOf: PROCUREMENT_SCENARIO_AS_OF,
};

const TEST_FACILITIES: ShellFacilitySummary[] = [
  {
    id: PROCUREMENT_FACILITY_IDS["DEMO-A"],
    code: "DEMO-A",
    name: "Synthetic Central Community Hospital",
    type: "COMMUNITY_HOSPITAL",
    status: "ACTIVE",
    storageCapabilities: ["AMBIENT", "COLD_CHAIN"],
  },
  {
    id: PROCUREMENT_FACILITY_IDS["DEMO-G"],
    code: "DEMO-G",
    name: "Synthetic Outer Ring Health Centre",
    type: "PRIMARY_HEALTH_CENTRE",
    status: "ACTIVE",
    storageCapabilities: ["AMBIENT"],
  },
];

function renderWithShell(node: React.ReactElement, scope = ADMIN_SCOPE) {
  const providerProps: Omit<
    React.ComponentProps<typeof ShellProvider>,
    "children"
  > = {
    initialUser: {
      id: scope.userId,
      name: "Test Operator",
      email: "operator@demo.medibridge.invalid",
      roles: scope.roles,
      facilityIds: scope.facilityIds,
      isMockPreview: false,
    },
    initialFacilities: TEST_FACILITIES,
  };
  return renderToStaticMarkup(
    React.createElement(
      ShellProvider,
      providerProps as React.ComponentProps<typeof ShellProvider>,
      node,
    ),
  );
}

function makePo(overrides: Partial<PurchaseOrderDTO> = {}): PurchaseOrderDTO {
  return {
    id: "8bb68656-f6a6-48d2-a651-e0f994bf49f3",
    facilityId: PROCUREMENT_FACILITY_IDS["DEMO-A"],
    supplierId: PROCUREMENT_SUPPLIER_IDS["SYN-SUP-01"],
    status: "DRAFT",
    currency: "INR",
    subtotalMinor: 420000,
    createdById: "user-proc-a",
    approvedById: null,
    expectedDeliveryAt: "2026-12-08T00:00:00.000Z",
    orderedAt: null,
    lines: [
      {
        id: "line-1",
        medicineId: PROCUREMENT_MEDICINE_IDS["SYN-MED-02"],
        quantityOrdered: 100,
        quantityReceived: 0,
        unitCostMinor: 4200,
        packSizeSnapshot: 10,
      },
    ],
    provenance: "SYNTHETIC",
    ...overrides,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  navMocks.pathname = "/procurement";
  navMocks.searchParams = "";
});

describe("Phase 4C Procurement Rules, Inbound Exclusion & RBAC", () => {
  it("never counts unapproved transfers or draft/submitted POs as guaranteed incoming supply", () => {
    const demoGM10 = MOCK_PROCUREMENT_RECORDS.find(
      (r) => r.id === PROCUREMENT_REC_IDS["DEMO-G:SYN-MED-10"],
    )!;
    expect(demoGM10.recommendation.confirmedInboundQuantity).toBe(0);
    expect(demoGM10.approvedIncomingTransfersQuantity).toBe(0);
    expect(demoGM10.unapprovedTransfersQuantity).toBe(15);
    expect(demoGM10.unapprovedTransfers[0].referenceCode).toBe(
      "TRF-PROPOSED-01",
    );
    expect(demoGM10.unapprovedTransfers[0].status).toBe("PROPOSED");

    const demoAM02 = MOCK_PROCUREMENT_RECORDS.find(
      (r) => r.id === PROCUREMENT_REC_IDS["DEMO-A:SYN-MED-02"],
    )!;
    expect(demoAM02.recommendation.confirmedInboundQuantity).toBe(0);
    expect(demoAM02.confirmedIncomingOrdersQuantity).toBe(0);
    expect(demoAM02.unapprovedOrdersQuantity).toBe(100);
    expect(demoAM02.unapprovedOrders[0].referenceCode).toBe("PO-DRAFT-01");

    const demoJM06 = MOCK_PROCUREMENT_RECORDS.find(
      (r) => r.id === PROCUREMENT_REC_IDS["DEMO-J:SYN-MED-06"],
    )!;
    expect(demoJM06.approvedIncomingTransfersQuantity).toBe(15);
    expect(demoJM06.recommendation.confirmedInboundQuantity).toBe(15);
  });

  it("distinguishes proposed, approved, dispatched, and received purchase orders", () => {
    expect(mapPoStatusToStage("DRAFT")).toBe("PROPOSED");
    expect(mapPoStatusToStage("SUBMITTED")).toBe("PROPOSED");
    expect(mapPoStatusToStage("APPROVED")).toBe("APPROVED");
    expect(mapPoStatusToStage("ORDERED")).toBe("DISPATCHED");
    expect(mapPoStatusToStage("RECEIVED")).toBe("RECEIVED");

    expect(isPurchaseOrderConfirmedInbound("DRAFT")).toBe(false);
    expect(isPurchaseOrderConfirmedInbound("SUBMITTED")).toBe(false);
    expect(isPurchaseOrderConfirmedInbound("APPROVED")).toBe(true);
    expect(isPurchaseOrderConfirmedInbound("ORDERED")).toBe(true);
    expect(isPurchaseOrderConfirmedInbound("RECEIVED")).toBe(false);
  });

  it("enforces canonical PO RBAC and separation of duties matching policy.ts", () => {
    const procA: ProcurementActorScope = {
      userId: "user-proc-a",
      roles: ["PROCUREMENT_OFFICER"],
      facilityIds: [PROCUREMENT_FACILITY_IDS["DEMO-A"]],
      isAdmin: false,
      scenarioAsOf: PROCUREMENT_SCENARIO_AS_OF,
    };
    const mgrA: ProcurementActorScope = {
      userId: "user-mgr-a",
      roles: ["FACILITY_MANAGER"],
      facilityIds: [PROCUREMENT_FACILITY_IDS["DEMO-A"]],
      isAdmin: false,
      scenarioAsOf: PROCUREMENT_SCENARIO_AS_OF,
    };
    const invA: ProcurementActorScope = {
      userId: "user-inv-a",
      roles: ["INVENTORY_OFFICER"],
      facilityIds: [PROCUREMENT_FACILITY_IDS["DEMO-A"]],
      isAdmin: false,
      scenarioAsOf: PROCUREMENT_SCENARIO_AS_OF,
    };
    const auditorA: ProcurementActorScope = {
      userId: "user-aud-a",
      roles: ["AUDITOR"],
      facilityIds: [PROCUREMENT_FACILITY_IDS["DEMO-A"]],
      isAdmin: false,
      scenarioAsOf: PROCUREMENT_SCENARIO_AS_OF,
    };

    const facA = PROCUREMENT_FACILITY_IDS["DEMO-A"];
    const facG = PROCUREMENT_FACILITY_IDS["DEMO-G"];

    // Create / modify quantity
    expect(canActorCreateOrSubmitPO(procA, facA)).toBe(true);
    expect(canActorModifyProposedQuantity(procA, facA)).toBe(true);
    expect(canActorCreateOrSubmitPO(procA, facG)).toBe(false);
    expect(canActorCreateOrSubmitPO(mgrA, facA)).toBe(false);
    expect(canActorCreateOrSubmitPO(invA, facA)).toBe(false);
    expect(canActorCreateOrSubmitPO(auditorA, facA)).toBe(false);
    expect(canActorCreateOrSubmitPO(ADMIN_SCOPE, facG)).toBe(true);

    // Approve / Reject (Separation of duties: creator cannot self-approve even if admin)
    expect(canActorApprovePO(procA, facA, "user-proc-a")).toBe(false);
    expect(canActorApprovePO(ADMIN_SCOPE, facA, ADMIN_SCOPE.userId)).toBe(
      false,
    );
    expect(canActorApprovePO(mgrA, facA, "user-proc-a")).toBe(true);
    expect(canActorRejectPO(mgrA, facA, "user-proc-a")).toBe(true);
    expect(canActorApprovePO(invA, facA, "user-proc-a")).toBe(false);
    expect(canActorApprovePO(auditorA, facA, "user-proc-a")).toBe(false);

    // Receive PO (Inventory Officer / Facility Manager / Admin; NEVER Procurement Officer or Auditor)
    expect(canActorReceivePO(invA, facA)).toBe(true);
    expect(canActorReceivePO(mgrA, facA)).toBe(true);
    expect(canActorReceivePO(procA, facA)).toBe(false);
    expect(canActorReceivePO(auditorA, facA)).toBe(false);

    // Generate Recommendations
    expect(canActorGenerateRecommendations(procA, facA)).toBe(true);
    expect(canActorGenerateRecommendations(auditorA, facA)).toBe(false);
  });

  it("validates order quantities strictly against supplier MOQ and pack size", () => {
    const offer = { minimumOrderQuantity: 20, packSize: 10 };
    expect(validateOrderQuantityAgainstOffer(0, offer).valid).toBe(false);
    expect(validateOrderQuantityAgainstOffer(10, offer).valid).toBe(false);
    expect(validateOrderQuantityAgainstOffer(25, offer).valid).toBe(false);
    expect(validateOrderQuantityAgainstOffer(30, offer)).toEqual({
      valid: true,
      error: null,
    });
  });

  it("keeps bare backend ProcurementRecommendationDTO metrics uncalculated in frontend", () => {
    const normalized = normalizeProcurementRecommendation(
      {
        facilityId: PROCUREMENT_FACILITY_IDS["DEMO-A"],
        medicineId: PROCUREMENT_MEDICINE_IDS["SYN-MED-02"],
        usableAvailableQuantity: 12,
        projectedDemandDuringLeadTime: 16,
        confirmedInboundQuantity: 0,
        safetyStockQuantity: 24,
        suggestedOrderQuantity: 80,
        supplierId: PROCUREMENT_SUPPLIER_IDS["SYN-SUP-01"],
        estimatedCostMinor: 336000,
        currency: "INR",
        reasonCodes: ["IMMINENT_STOCKOUT"],
      },
      {
        facilities: Object.values(MOCK_FACILITIES_BY_CODE),
        medicines: Object.values(MOCK_MEDICINES_BY_CODE),
        suppliers: Object.values(MOCK_SUPPLIERS_BY_CODE),
      },
    );

    expect(normalized.projectedStockAtLeadTime).toBeNull();
    expect(normalized.suggestedProcurementDate).toBeNull();
    expect(normalized.recommendation.suggestedOrderQuantity).toBe(80);
    expect(normalized.recommendation.estimatedCostMinor).toBe(336000);
  });
});

describe("Phase 4C API Client Contracts & Fail-Closed Handling", () => {
  it("consumes live /api/v1/procurement/recommendations and never falls back on 403/500", async () => {
    const okFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("/api/v1/procurement/recommendations")) {
        return new Response(
          JSON.stringify({
            data: [
              {
                facilityId: PROCUREMENT_FACILITY_IDS["DEMO-A"],
                medicineId: PROCUREMENT_MEDICINE_IDS["SYN-MED-02"],
                usableAvailableQuantity: 12,
                projectedDemandDuringLeadTime: 16,
                confirmedInboundQuantity: 0,
                safetyStockQuantity: 24,
                suggestedOrderQuantity: 80,
                supplierId: PROCUREMENT_SUPPLIER_IDS["SYN-SUP-01"],
                estimatedCostMinor: 336000,
                currency: "INR",
                reasonCodes: ["IMMINENT_STOCKOUT"],
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ data: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const live = await fetchProcurementRecommendations({
      scope: ADMIN_SCOPE,
      fetchImpl: okFetch as unknown as typeof fetch,
    });
    expect(live.dataSource).toBe("api");
    expect(live.recommendations).toHaveLength(1);

    const forbiddenFetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            error: {
              code: "FORBIDDEN",
              message: "Facility denied",
              requestId: "req-1",
            },
          }),
          { status: 403, headers: { "Content-Type": "application/json" } },
        ),
    );
    await expect(
      fetchProcurementRecommendations({
        scope: ADMIN_SCOPE,
        fetchImpl: forbiddenFetch as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({ status: 403, code: "FORBIDDEN" });

    // Unmounted Next.js HTML 404 triggers scoped static preview
    const unmountedFetch = vi.fn(
      async () =>
        new Response("<!DOCTYPE html><html>404</html>", {
          status: 404,
          headers: { "Content-Type": "text/html" },
        }),
    );
    const preview = await fetchProcurementRecommendations({
      scope: {
        ...ADMIN_SCOPE,
        isAdmin: false,
        facilityIds: [PROCUREMENT_FACILITY_IDS["DEMO-G"]],
      },
      allowPreviewFallback: true,
      fetchImpl: unmountedFetch as unknown as typeof fetch,
    });
    expect(preview.dataSource).toBe("mock_preview");
    expect(
      preview.recommendations.every(
        (r) => r.facility.id === PROCUREMENT_FACILITY_IDS["DEMO-G"],
      ),
    ).toBe(true);
  });

  it("calls generate, PO create/submit, approve, reject, and receive endpoints with idempotency", async () => {
    const createdPo = makePo({ status: "DRAFT" });
    const submittedPo = makePo({ status: "SUBMITTED" });
    const approvedPo = makePo({
      status: "APPROVED",
      approvedById: "user-mgr-a",
    });
    const receivedPo = makePo({
      status: "RECEIVED",
      lines: [
        {
          id: "line-1",
          medicineId: PROCUREMENT_MEDICINE_IDS["SYN-MED-02"],
          quantityOrdered: 100,
          quantityReceived: 100,
          unitCostMinor: 4200,
          packSizeSnapshot: 10,
        },
      ],
    });

    const mockFetch = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url === "/api/v1/procurement/recommendations/generate") {
          return new Response(
            JSON.stringify({
              data: [
                {
                  facilityId: PROCUREMENT_FACILITY_IDS["DEMO-A"],
                  medicineId: PROCUREMENT_MEDICINE_IDS["SYN-MED-02"],
                  usableAvailableQuantity: 12,
                  projectedDemandDuringLeadTime: 16,
                  confirmedInboundQuantity: 0,
                  safetyStockQuantity: 24,
                  suggestedOrderQuantity: 80,
                  supplierId: PROCUREMENT_SUPPLIER_IDS["SYN-SUP-01"],
                  estimatedCostMinor: 336000,
                  currency: "INR",
                  reasonCodes: ["IMMINENT_STOCKOUT"],
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        if (url === "/api/v1/purchase-orders" && init?.method === "POST") {
          return new Response(JSON.stringify({ data: createdPo }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url.endsWith("/submit")) {
          return new Response(JSON.stringify({ data: submittedPo }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url.endsWith("/approve")) {
          return new Response(JSON.stringify({ data: approvedPo }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url.endsWith("/reject")) {
          return new Response("Not Found", {
            status: 404,
            headers: { "Content-Type": "text/html" },
          });
        }
        if (url.endsWith("/receive")) {
          return new Response(JSON.stringify({ data: receivedPo }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url.startsWith(`/api/v1/purchase-orders/${createdPo.id}`)) {
          return new Response(JSON.stringify({ data: submittedPo }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response(JSON.stringify({ data: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      },
    );

    const gen = await generateProcurementRecommendations({
      scope: ADMIN_SCOPE,
      facilityId: PROCUREMENT_FACILITY_IDS["DEMO-A"],
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    expect(gen.recommendations).toHaveLength(1);

    const created = await createPurchaseOrderRequest({
      facilityId: PROCUREMENT_FACILITY_IDS["DEMO-A"],
      supplierId: PROCUREMENT_SUPPLIER_IDS["SYN-SUP-01"],
      medicineId: PROCUREMENT_MEDICINE_IDS["SYN-MED-02"],
      quantity: 100,
      unitCostMinor: 4200,
      reason: "Stockout replenishment",
      idempotencyKey: "key-create-1234",
      submitImmediately: true,
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    expect(created.submitted).toBe(true);
    expect(created.purchaseOrder.status).toBe("SUBMITTED");

    const approved = await transitionPurchaseOrderRequest({
      id: createdPo.id,
      action: "approve",
      reason: "Approved independently",
      idempotencyKey: "key-approve-1234",
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    expect(approved.status).toBe("APPROVED");

    const rejected = await rejectPurchaseOrderRequest({
      id: createdPo.id,
      reason: "Supplier delay",
      idempotencyKey: "key-reject-1234",
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    expect(rejected.status).toBe("endpoint_unavailable");

    const received = await receivePurchaseOrderLines({
      id: createdPo.id,
      lines: [
        {
          lineId: "line-1",
          quantity: 100,
          batchNumber: "LOT-2026",
          expiryDate: "2027-06-30",
        },
      ],
      reason: "Full delivery verified",
      idempotencyKey: "key-receive-1234",
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    expect(received.status).toBe("RECEIVED");

    const detail = await fetchProcurementDetail({
      id: createdPo.id,
      scope: ADMIN_SCOPE,
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    expect(detail.kind).toBe("purchase_order");
    expect(detail.purchaseOrder?.stage).toBe("PROPOSED");
  });

  it("throws ProcurementApiError 403 when recommendation detail is out of scope", async () => {
    const unmounted = vi.fn(
      async () =>
        new Response("Not Found", {
          status: 404,
          headers: { "Content-Type": "text/html" },
        }),
    );

    await expect(
      fetchProcurementDetail({
        id: PROCUREMENT_REC_IDS["DEMO-G:SYN-MED-10"],
        scope: {
          ...ADMIN_SCOPE,
          isAdmin: false,
          facilityIds: [PROCUREMENT_FACILITY_IDS["DEMO-A"]],
        },
        allowPreviewFallback: true,
        fetchImpl: unmounted as unknown as typeof fetch,
      }),
    ).rejects.toBeInstanceOf(ProcurementApiError);
  });
});

describe("Phase 4C UI Rendering & Required Data Presence", () => {
  it("renders /procurement centre with all required metrics, excluded unapproved transfers, and CSV export", () => {
    const payload = buildScopedProcurementFallback(ADMIN_SCOPE);
    const poViews = [
      toPurchaseOrderView(makePo({ status: "DRAFT" })),
      toPurchaseOrderView(
        makePo({
          id: "b9cd043e-b2ec-408d-ab7f-a0c12cfd4828",
          status: "APPROVED",
        }),
      ),
      toPurchaseOrderView(
        makePo({
          id: "0b1efbe1-3e86-45af-aa47-06d0c70b3f43",
          status: "ORDERED",
          orderedAt: "2026-12-04T00:00:00.000Z",
        }),
      ),
      toPurchaseOrderView(
        makePo({
          id: "e82cc21a-5bf3-481f-a1d5-ffce7c8d5763",
          status: "RECEIVED",
          lines: [
            {
              id: "line-r",
              medicineId: PROCUREMENT_MEDICINE_IDS["SYN-MED-02"],
              quantityOrdered: 100,
              quantityReceived: 100,
              unitCostMinor: 4200,
              packSizeSnapshot: 10,
            },
          ],
        }),
      ),
    ];

    const html = renderWithShell(
      React.createElement(ProcurementCentreClient, {
        actorScope: ADMIN_SCOPE,
        facilities: TEST_FACILITIES,
        initialRecommendationsPayload: payload,
        initialPurchaseOrders: poViews,
      }),
    );

    expect(html).toContain("Procurement Intelligence Centre");
    expect(html).toContain("Current Usable Stock");
    expect(html).toContain("Projected Stock");
    expect(html).toContain("Average Daily Usage");
    expect(html).toContain("Confirmed Incoming Orders");
    expect(html).toContain("Approved Incoming Transfers");
    expect(html).toContain("Safety Stock Floor");
    expect(html).toContain("Suggested Order Qty");
    expect(html).toContain("Suggested Procurement Date");
    expect(html).toContain("Unapproved Pipeline (Excluded)");
    expect(html).toContain("Generate Recommendations");
    expect(html).toContain("Inspect Deterministic Calculation Breakdown");
    expect(html).toContain("Submit Purchase Request");

    const csv = buildProcurementCsv(payload.recommendations);
    expect(csv).toContain("ExcludedUnapprovedTransfers");
    expect(csv).toContain("PROC-G-M10");
  });

  it("renders /procurement/[id] detail for both a Purchase Order (4 lifecycle stages) and a Recommendation", () => {
    const poView = toPurchaseOrderView(
      makePo({
        status: "ORDERED",
        orderedAt: "2026-12-04T00:00:00.000Z",
        lines: [
          {
            id: "line-1",
            medicineId: PROCUREMENT_MEDICINE_IDS["SYN-MED-12"],
            quantityOrdered: 60,
            quantityReceived: 20,
            unitCostMinor: 18500,
            packSizeSnapshot: 10,
          },
        ],
      }),
      {
        facilities: Object.values(MOCK_FACILITIES_BY_CODE),
        medicines: Object.values(MOCK_MEDICINES_BY_CODE),
        suppliers: Object.values(MOCK_SUPPLIERS_BY_CODE),
      },
    );

    const poHtml = renderWithShell(
      React.createElement(ProcurementDetailClient, {
        id: poView.order.id,
        actorScope: ADMIN_SCOPE,
        facilities: TEST_FACILITIES,
        initialDetail: {
          kind: "purchase_order",
          purchaseOrder: poView,
          relatedStockContext: {
            usableAvailableQuantity: 44,
            safetyStockQuantity: 20,
            averageDailyUsage: 3,
            dataQuality: "SUFFICIENT",
            projectedStockoutAt: null,
            confirmedIncomingOrdersQuantity: 40,
            approvedIncomingTransfersQuantity: 0,
            unapprovedTransfersQuantity: 15,
            unapprovedOrdersQuantity: 0,
            unapprovedItems: [
              {
                id: "trf-1",
                referenceCode: "TRF-PROPOSED-01",
                sourceType: "TRANSFER",
                status: "PROPOSED",
                quantity: 15,
                note: "Excluded",
              },
            ],
          },
          asOf: PROCUREMENT_SCENARIO_AS_OF,
          dataSource: "api",
        },
      }),
    );

    expect(poHtml).toContain("1. Proposed Order");
    expect(poHtml).toContain("2. Approved Order");
    expect(poHtml).toContain("3. Dispatched / Ordered");
    expect(poHtml).toContain("4. Received Order");
    expect(poHtml).toContain("Dispatched / Ordered (Partial)");
    expect(poHtml).toContain("20 / 60 received");
    expect(poHtml).toContain("TRF-PROPOSED-01");

    const auditorScope: ProcurementActorScope = {
      userId: "auditor-1",
      roles: ["AUDITOR"],
      facilityIds: [PROCUREMENT_FACILITY_IDS["DEMO-G"]],
      isAdmin: false,
      scenarioAsOf: PROCUREMENT_SCENARIO_AS_OF,
    };
    const rec = MOCK_PROCUREMENT_RECORDS.find(
      (r) => r.id === PROCUREMENT_REC_IDS["DEMO-G:SYN-MED-10"],
    )!;
    const recHtml = renderWithShell(
      React.createElement(ProcurementDetailClient, {
        id: rec.id,
        actorScope: auditorScope,
        facilities: TEST_FACILITIES,
        initialDetail: {
          kind: "recommendation",
          recommendation: rec,
          asOf: PROCUREMENT_SCENARIO_AS_OF,
          dataSource: "mock_preview",
        },
      }),
      auditorScope,
    );

    expect(recHtml).toContain("TRF-PROPOSED-01");
    expect(recHtml).toContain("15 units (0 counted)");
    expect(recHtml).toContain("Read-Only Role");
  });
});

describe("procurement response validation", () => {
  it.each([
    { facility: { id: "incomplete", storageCapabilities: "COLD_CHAIN" } },
    { medicine: { id: "incomplete", criticality: "INVENTED" } },
    { supplierOptions: [{ supplierId: "supplier", packSize: 0 }] },
    { explanation: { facts: { unsafe: { nested: "unvalidated" } } } },
  ])(
    "rejects malformed server enrichment before using it as a DTO",
    (enrichment) => {
      expect(() =>
        normalizeProcurementRecommendation({
          facilityId: PROCUREMENT_FACILITY_IDS["DEMO-A"],
          medicineId: PROCUREMENT_MEDICINE_IDS["SYN-MED-02"],
          ...enrichment,
        }),
      ).toThrow();
    },
  );

  it("P1 data integrity: excludes mock fixtures from live normalizers and defaults allowPreviewFallback to false", async () => {
    const normalized = normalizeProcurementRecommendation({
      facilityId: PROCUREMENT_FACILITY_IDS["DEMO-A"],
      medicineId: PROCUREMENT_MEDICINE_IDS["SYN-MED-02"],
      usableAvailableQuantity: 5,
      projectedDemandDuringLeadTime: 10,
      confirmedInboundQuantity: 0,
      safetyStockQuantity: 20,
      suggestedOrderQuantity: 40,
      supplierId: PROCUREMENT_SUPPLIER_IDS["SYN-SUP-01"],
      estimatedCostMinor: 10000,
      currency: "INR",
      reasonCodes: [],
    });
    expect(normalized.id).toBe(
      `${PROCUREMENT_FACILITY_IDS["DEMO-A"]}:${PROCUREMENT_MEDICINE_IDS["SYN-MED-02"]}`,
    );
    expect(normalized.asOf).toBe("");
    expect(normalized.facility.name).toBe("Facility");

    const unmounted = vi.fn(
      async () =>
        new Response("<!DOCTYPE html><html>404</html>", {
          status: 404,
          headers: { "Content-Type": "text/html" },
        }),
    ) as unknown as typeof fetch;

    await expect(
      fetchProcurementRecommendations({
        scope: ADMIN_SCOPE,
        fetchImpl: unmounted,
      }),
    ).rejects.toBeInstanceOf(ProcurementApiError);
  });
});
