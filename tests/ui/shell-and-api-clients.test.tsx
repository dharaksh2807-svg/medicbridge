// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ExecutiveDashboard } from "@/components/dashboard/executive-dashboard";
import type { DashboardDatasetSnapshot } from "@/components/dashboard/types";
import { FALLBACK_FACILITIES } from "../fixtures/facilities-mock-data";
import { EmptyState } from "@/components/shared/empty-state";
import { ErrorBanner, ErrorState } from "@/components/shared/error-state";
import {
  ChartSkeleton,
  DetailDrawerSkeleton,
  KpiRowSkeleton,
  MapSkeleton,
  TableSkeleton,
} from "@/components/shared/skeletons";
import { RedistributionCentreClient } from "@/components/redistribution/redistribution-centre-client";
import { ShellProvider, useShell } from "@/components/navigation/shell-context";
import { ProcurementCalculationInspector } from "@/components/procurement/procurement-calculation-inspector";
import {
  ProcurementApiError,
  createPurchaseOrderRequest,
  fetchProcurementDetail,
  fetchProcurementRecommendations,
  fetchPurchaseOrders,
  generateProcurementRecommendations,
  receivePurchaseOrderLines,
  rejectPurchaseOrderRequest,
  transitionPurchaseOrderRequest,
} from "@/components/procurement/api-client";
import type {
  ProcurementActorScope,
  ProcurementRecommendationRecord,
  PurchaseOrderDTO,
} from "@/components/procurement/types";
import {
  RedistributionApiError,
  fetchRedistributionRecommendationDetail,
  fetchRedistributionRecommendations,
  refreshRedistributionRecommendation,
  rejectRecommendationOrTransfer,
  requestRecommendationExplanation,
  submitRecommendationForApproval,
} from "@/components/redistribution/api-client";
import { MOCK_REDISTRIBUTION_RECORDS } from "@/components/redistribution/mock-redistribution-fixtures";
import {
  cancelTransfer,
  closeTransferException,
  fetchTransferDetail,
  fetchTransfers,
} from "@/components/transfers/api-client";
import type { MedicineDTO } from "@/contracts/dto";

const FAC_0 = FALLBACK_FACILITIES[0];
const FAC_1 = FALLBACK_FACILITIES[1];
const MED_ID = "22222222-2222-4222-8222-222222222222";
const SUP_ID = "66666666-6666-4666-8666-666666666666";
const USER_ID = "55555555-5555-4555-8555-555555555555";
const REC_ID = "77777777-7777-4777-8777-777777777777";
const PO_ID = "88888888-8888-4888-8888-888888888888";
const TRF_ID = "99999999-9999-4999-8999-999999999999";
const AS_OF = "2026-12-06T00:00:00.000Z";

const navSpies = vi.hoisted(() => ({
  replace: vi.fn(),
  push: vi.fn(),
}));

const STABLE_ROUTER = { replace: navSpies.replace, push: navSpies.push };
let currentSearchParams = new URLSearchParams(
  `facilityId=${FAC_0.id}&horizon=7d`,
);

vi.mock("next/navigation", () => ({
  useRouter: () => STABLE_ROUTER,
  usePathname: () => "/dashboard",
  useSearchParams: () => currentSearchParams,
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    prefetch: _prefetch,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    prefetch?: boolean;
    [k: string]: unknown;
  }) => {
    void _prefetch;
    return (
      <a href={href} {...rest}>
        {children}
      </a>
    );
  },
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

const SAMPLE_MED: MedicineDTO = {
  id: MED_ID,
  canonicalCode: "SYN-MED-1",
  genericName: "Ceftriaxone",
  displayName: "Ceftriaxone 1g Vial",
  strength: "1g",
  dosageForm: "VIAL",
  unitOfMeasure: "VIAL",
  category: "ANTIBIOTIC",
  criticality: "CRITICAL",
  storageRequirements: ["AMBIENT"],
  active: true,
};

function ShellHarness() {
  const shell = useShell();
  return (
    <div>
      <span data-testid="role">{shell.user.roles[0]}</span>
      <span data-testid="fac">{shell.activeFacilityId ?? "none"}</span>
      <span data-testid="horizon">{shell.forecastHorizon}</span>
      <span data-testid="unread">{shell.unreadCount}</span>
      <span data-testid="collapsed">{String(shell.sidebarCollapsed)}</span>
      <span data-testid="href">{shell.withShellParams("/inventory")}</span>
      <button onClick={() => shell.switchDemoRole("AUDITOR")}>role-auditor</button>
      <button onClick={() => shell.setActiveFacilityId(FAC_1.id)}>set-fac</button>
      <button onClick={() => shell.setForecastHorizon(30)}>set-h30</button>
      <button onClick={() => shell.resetGlobalFilters()}>reset-filters</button>
      <button onClick={() => shell.toggleSidebarCollapsed()}>toggle-sidebar</button>
      <button onClick={() => shell.setSearchOpen(true)}>open-search</button>
      <button onClick={() => shell.markNotificationRead(shell.notifications[0]?.id ?? "")}>mark-one</button>
      <button onClick={() => shell.markAllNotificationsRead()}>mark-all</button>
      <button onClick={() => shell.setCustomBreadcrumbLabel("/inventory", "Stock Hub")}>crumb</button>
    </div>
  );
}

function jsonRes(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("ShellProvider state orchestration, procurement inspector, and API client error/live paths", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    currentSearchParams = new URLSearchParams(`facilityId=${FAC_0.id}&horizon=7d`);
    vi.stubGlobal("ResizeObserver", class {
      observe() {}
      unobserve() {}
      disconnect() {}
    });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("drives real ShellProvider navigation, role switch, URL param preservation, and notifications", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonRes({
          data: {
            kpis: { criticalStockouts: 2 },
            shortages: [{ medicine: { displayName: "Insulin" } }],
          },
        }),
      ),
    );

    render(
      <ShellProvider initialFacilities={[FAC_0, FAC_1]}>
        <ShellHarness />
      </ShellProvider>,
    );

    expect(screen.getByTestId("fac").textContent).toBe(FAC_0.id);
    expect(screen.getByTestId("horizon").textContent).toBe("7");
    expect(screen.getByTestId("href").textContent).toContain(`facilityId=${FAC_0.id}`);

    fireEvent.click(screen.getByText("set-fac"));
    fireEvent.click(screen.getByText("set-h30"));
    fireEvent.click(screen.getByText("reset-filters"));
    expect(navSpies.replace).toHaveBeenCalledTimes(3);

    fireEvent.click(screen.getByText("toggle-sidebar"));
    expect(screen.getByTestId("collapsed").textContent).toBe("true");

    fireEvent.click(screen.getByText("role-auditor"));
    expect(screen.getByTestId("role").textContent).toBe("AUDITOR");

    fireEvent.click(screen.getByText("mark-one"));
    fireEvent.click(screen.getByText("mark-all"));
    expect(screen.getByTestId("unread").textContent).toBe("0");

    fireEvent.click(screen.getByText("crumb"));
  });

  it("exercises ProcurementCalculationInspector controls & dismissal plus live/error API client branches", async () => {
    const scope: ProcurementActorScope = {
      userId: USER_ID,
      roles: ["PLATFORM_ADMIN"],
      facilityIds: [FAC_0.id, FAC_1.id],
      isAdmin: true,
      scenarioAsOf: AS_OF,
    };

    const recDto = {
      facilityId: FAC_0.id,
      medicineId: MED_ID,
      usableAvailableQuantity: 10,
      projectedDemandDuringLeadTime: 50,
      confirmedInboundQuantity: 0,
      safetyStockQuantity: 30,
      suggestedOrderQuantity: 60,
      supplierId: SUP_ID,
      estimatedCostMinor: 300000,
      currency: "INR",
      reasonCodes: ["STOCKOUT_WITHIN_LEAD_TIME"],
    };

    const poDto: PurchaseOrderDTO = {
      id: PO_ID,
      facilityId: FAC_0.id,
      supplierId: SUP_ID,
      status: "DRAFT",
      currency: "INR",
      subtotalMinor: 300000,
      createdById: USER_ID,
      approvedById: null,
      expectedDeliveryAt: "2026-12-11T00:00:00.000Z",
      orderedAt: null,
      lines: [
        {
          id: "line-1",
          medicineId: MED_ID,
          quantityOrdered: 60,
          quantityReceived: 0,
          unitCostMinor: 5000,
          packSizeSnapshot: 10,
        },
      ],
      provenance: "SYNTHETIC",
    };

    const recRecord: ProcurementRecommendationRecord = {
      id: REC_ID,
      code: "PREC-9",
      facility: FAC_0,
      medicine: SAMPLE_MED,
      recommendation: recDto,
      averageDailyUsage: 10,
      dataQuality: "SUFFICIENT",
      daysOfSupply: 1,
      projectedStockAtLeadTime: 0,
      projectedStockoutAt: "2026-12-07T00:00:00.000Z",
      safetyStockBreachAt: AS_OF,
      suggestedProcurementDate: "2026-12-06",
      targetStockQuantity: 80,
      netNeedQuantity: 70,
      confirmedIncomingOrdersQuantity: 0,
      approvedIncomingTransfersQuantity: 0,
      confirmedIncomingOrders: [],
      approvedIncomingTransfers: [],
      unapprovedTransfersQuantity: 0,
      unapprovedTransfers: [],
      unapprovedOrdersQuantity: 0,
      unapprovedOrders: [],
      supplierLeadTimeDays: 5,
      supplierOptions: [
        {
          supplierId: SUP_ID,
          supplierCode: "SUP-1",
          supplierName: "Alpha Meds",
          status: "ACTIVE",
          leadTimeDays: 5,
          minimumOrderQuantity: 20,
          packSize: 10,
          unitCostMinor: 5000,
          currency: "INR",
          isRecommendedDefault: true,
        },
      ],
      reviewStatus: "RECOMMENDED",
      explanation: {
        provider: "DETERMINISTIC_TEMPLATE",
        text: "Order 60 VIAL.",
        facts: {},
        generatedAt: AS_OF,
      },
      asOf: AS_OF,
      provenance: "ESTIMATED",
      dataSource: "api",
    };

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === "string" ? input : input.toString();
        if (url.includes("/api/v1/facilities")) return jsonRes({ data: [FAC_0, FAC_1] });
        if (url.includes("/api/v1/medicines")) return jsonRes({ data: [SAMPLE_MED] });
        if (url.includes("/api/v1/intelligence/stockout")) return jsonRes({ data: [] });
        if (url.includes("/api/v1/suppliers")) {
          return jsonRes({
            data: [
              {
                id: SUP_ID,
                code: "SUP-1",
                name: "Alpha Meds",
                leadTimeDays: 5,
                minimumOrderQuantity: 20,
                packSize: 10,
                status: "ACTIVE",
                contactMetadata: {},
                medicines: [
                  {
                    medicineId: MED_ID,
                    leadTimeDays: 5,
                    minimumOrderQuantity: 20,
                    packSize: 10,
                    unitCostMinor: 5000,
                    currency: "INR",
                  },
                ],
                provenance: "SYNTHETIC",
              },
            ],
          });
        }
        if (url.includes("/api/v1/procurement/recommendations/generate")) {
          return jsonRes({ data: { recommendations: [{ id: REC_ID, recommendation: recDto }] } });
        }
        if (url.includes(`/api/v1/procurement/recommendations/${REC_ID}`)) {
          return jsonRes({ data: { id: REC_ID, recommendation: recDto } });
        }
        if (url.includes("/api/v1/procurement/recommendations")) {
          return jsonRes({ data: [{ id: REC_ID, recommendation: recDto }] });
        }
        if (url.includes("/api/v1/purchase-orders") && init?.method === "POST") {
          return jsonRes({ data: poDto }, 201);
        }
        if (url.includes(`/api/v1/purchase-orders/${PO_ID}`)) {
          return jsonRes({ data: poDto });
        }
        if (url.includes("/api/v1/purchase-orders")) {
          return jsonRes({ data: [poDto] });
        }
        return jsonRes({ error: { code: "NOT_FOUND", message: "missing" } }, 404);
      }),
    );

    const onCreated = vi.fn();
    const onDismiss = vi.fn();
    render(
      <ProcurementCalculationInspector
        record={recRecord}
        scope={scope}
        variant="full"
        onOrderCreated={onCreated}
        onRecommendationDismissed={onDismiss}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Save Draft PO/i }));
    await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole("button", { name: /Dismiss Recommendation/i }));
    fireEvent.change(
      screen.getByPlaceholderText(/Enter specific reason/i),
      { target: { value: "Covered via intra-district emergency stock transfer" } },
    );
    fireEvent.click(screen.getByRole("button", { name: /Confirm Dismissal/i }));
    expect(onDismiss).toHaveBeenCalledTimes(1);

    const fetchedRecs = await fetchProcurementRecommendations({ scope, facilityId: FAC_0.id });
    expect(fetchedRecs.recommendations.length).toBeGreaterThanOrEqual(1);
    const genRes = await generateProcurementRecommendations({
      scope,
      facilityId: FAC_0.id,
    });
    expect(genRes.recommendations.length).toBeGreaterThanOrEqual(1);
    const pos = await fetchPurchaseOrders({ facilityId: FAC_0.id });
    expect(pos.orders.length).toBe(1);
    const poDetail = await fetchProcurementDetail({ id: PO_ID, scope });
    expect(poDetail.kind).toBe("purchase_order");

    const created = await createPurchaseOrderRequest({
      facilityId: FAC_0.id,
      supplierId: SUP_ID,
      medicineId: MED_ID,
      quantity: 60,
      unitCostMinor: 5000,
      reason: "Stockout prevention",
      idempotencyKey: "k-create",
      submitImmediately: false,
    });
    expect(created.purchaseOrder.id).toBe(PO_ID);

    await transitionPurchaseOrderRequest({
      id: PO_ID,
      action: "approve",
      reason: "Verified",
      idempotencyKey: "k-app",
    });
    await rejectPurchaseOrderRequest({
      id: PO_ID,
      reason: "Superseded",
      idempotencyKey: "k-rej",
    });
    await receivePurchaseOrderLines({
      id: PO_ID,
      lines: [
        {
          lineId: "11111111-1111-4111-8111-111111111111",
          quantity: 60,
          batchNumber: "B-1",
          expiryDate: "2027-06-01",
        },
      ],
      reason: "Delivered",
      idempotencyKey: "k-rcpt",
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonRes({ error: { code: "FORBIDDEN", message: "Denied" } }, 403)),
    );
    await expect(
      fetchProcurementRecommendations({ scope, allowPreviewFallback: false }),
    ).rejects.toBeInstanceOf(ProcurementApiError);

    const createdPoKeys: string[] = [];
    const submittedPoKeys: string[] = [];
    let recSubmitAttempt = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === "string" ? input : input.toString();
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        if (url === "/api/v1/purchase-orders" && init?.method === "POST") {
          createdPoKeys.push(String(body.idempotencyKey));
          return jsonRes({ data: poDto }, 201);
        }
        if (url.endsWith("/submit") && init?.method === "POST") {
          recSubmitAttempt += 1;
          submittedPoKeys.push(String(body.idempotencyKey));
          if (recSubmitAttempt <= 2) {
            return jsonRes(
              { error: { code: "SUBMIT_TIMEOUT", message: "Submission confirmation timed out" } },
              503,
            );
          }
          return jsonRes({ data: { ...poDto, status: "SUBMITTED" } }, 200);
        }
        return jsonRes({ error: { code: "NOT_FOUND", message: "missing" } }, 404);
      }),
    );

    const recSubmitBtn = screen.getByRole("button", { name: /Submit Purchase Request/i });
    fireEvent.click(recSubmitBtn);
    const reviewSavedLink = await screen.findByRole("link", {
      name: /Review Saved Purchase Order/i,
    });
    expect(reviewSavedLink.getAttribute("href")).toBe(`/procurement/${PO_ID}?kind=po`);

    fireEvent.click(recSubmitBtn);
    await waitFor(() => expect(createdPoKeys).toHaveLength(2));
    expect(createdPoKeys[1]).toBe(createdPoKeys[0]);
    expect(submittedPoKeys[1]).toBe(submittedPoKeys[0]);

    fireEvent.change(screen.getByLabelText(/Proposed Order Quantity/i), {
      target: { value: "70" },
    });
    fireEvent.click(recSubmitBtn);
    await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(2));
    expect(createdPoKeys[2]).not.toBe(createdPoKeys[0]);
  });

  it("exercises redistribution and transfer API clients against live envelopes, 404/403, and mutations", async () => {
    const redistScope = {
      userId: USER_ID,
      roles: ["PLATFORM_ADMIN" as const],
      facilityIds: [FAC_0.id, FAC_1.id],
      isAdmin: true,
      scenarioAsOf: AS_OF,
    };

    const trfDto = {
      id: TRF_ID,
      code: "TRF-9",
      donorFacilityId: FAC_1.id,
      recipientFacilityId: FAC_0.id,
      medicineId: MED_ID,
      status: "PROPOSED",
      proposedQuantity: 40,
      approvedQuantity: null,
      dispatchedQuantity: null,
      receivedQuantity: 0,
      requiredBy: null,
      estimatedArrivalAt: null,
    };

    const fetchMock: typeof fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/v1/transfers" && init?.method === "POST") {
        return jsonRes({ data: trfDto }, 201);
      }
      if (url.endsWith("/submit")) {
        return jsonRes({ data: { ...trfDto, status: "PENDING_APPROVAL" } });
      }
      if (url.includes("/api/v1/explanations")) {
        return jsonRes({
          data: {
            provider: "DETERMINISTIC_TEMPLATE",
            text: "Feasible cold-chain transfer",
            facts: {},
            generatedAt: AS_OF,
          },
        });
      }
      if (url.includes(`/api/v1/redistribution/recommendations/${REC_ID}/refresh`)) {
        return jsonRes({
          data: {
            ...MOCK_REDISTRIBUTION_RECORDS[0],
            dataSource: "api",
            operationsAvailable: true,
          },
        });
      }
      if (url.includes(`/api/v1/redistribution/recommendations/${REC_ID}`)) {
        return jsonRes({ data: null }, 404);
      }
      if (url.includes("/api/v1/redistribution/recommendations")) {
        return jsonRes({
          data: {
            asOf: AS_OF,
            currency: "INR",
            routingHealth: "SIMULATED_FALLBACK",
            recommendations: [
              {
                ...MOCK_REDISTRIBUTION_RECORDS[0],
                dataSource: "api",
                operationsAvailable: true,
              },
            ],
            dataSource: "api",
          },
        });
      }
      if (url.includes("/api/v1/transfers/") && url.includes("/reject")) {
        return jsonRes({ data: { ...trfDto, status: "REJECTED" } });
      }
      if (url.includes("/api/v1/transfers/") && (url.includes("/cancel") || url.includes("/close-exception"))) {
        return jsonRes({ data: { ...trfDto, status: "CANCELLED" } });
      }
      if (url.includes(`/api/v1/transfers/${TRF_ID}`)) {
        return jsonRes({
          data: {
            transfer: trfDto,
            donorFacility: FAC_1,
            recipientFacility: FAC_0,
            medicine: SAMPLE_MED,
            lineBatches: [],
            events: [],
          },
        });
      }
      if (url.includes("/api/v1/transfers")) {
        return jsonRes({
          data: {
            transfers: [
              {
                transfer: trfDto,
                priority: "HIGH",
                donorFacility: FAC_1,
                recipientFacility: FAC_0,
                medicine: SAMPLE_MED,
                lineBatches: [],
                events: [],
              },
            ],
            pagination: { page: 1, pageSize: 50, total: 1 },
          },
        });
      }
      return jsonRes({ error: { code: "NOT_FOUND" } }, 404);
    });
    vi.stubGlobal("fetch", fetchMock);

    const list = await fetchRedistributionRecommendations({ scope: redistScope });
    expect(list.recommendations).toHaveLength(1);
    const refreshed = await refreshRedistributionRecommendation({
      id: REC_ID,
      scope: redistScope,
    });
    expect(refreshed.record?.recommendation.id).toBeTruthy();

    const exp = await requestRecommendationExplanation({
      recommendationId: REC_ID,
      currentRecord: MOCK_REDISTRIBUTION_RECORDS[0],
    });
    expect(exp.provider).toBe("DETERMINISTIC_TEMPLATE");

    await expect(
      fetchRedistributionRecommendationDetail({ id: REC_ID, scope: redistScope }),
    ).rejects.toBeInstanceOf(RedistributionApiError);

    await expect(
      submitRecommendationForApproval({
        recipientFacilityId: FAC_0.id,
        donorFacilityId: FAC_1.id,
        medicineId: MED_ID,
        recommendationId: REC_ID,
        proposedQuantity: 40,
        reason: "Urgent stockout replenishment",
        idempotencyKey: "red-sub-1",
      }),
    ).rejects.toBeInstanceOf(RedistributionApiError);

    const submitted = await submitRecommendationForApproval({
      previewFixtures: true,
      recipientFacilityId: FAC_0.id,
      donorFacilityId: FAC_1.id,
      medicineId: MED_ID,
      recommendationId: REC_ID,
      proposedQuantity: 40,
      reason: "Urgent stockout replenishment",
      idempotencyKey: "red-sub-1-valid",
      fetchImpl: fetchMock,
    });
    expect(["submitted", "endpoint_unavailable"]).toContain(submitted.status);

    await rejectRecommendationOrTransfer({
      previewFixtures: true,
      recommendationId: REC_ID,
      actorUserId: USER_ID,
      category: "Duplicate",
      reason: "Superseded request",
      idempotencyKey: "red-rej-1-valid",
      linkedTransfer: {
        id: TRF_ID,
        status: "PENDING_APPROVAL",
        isMockPreview: false,
      },
      canRejectPendingTransfer: true,
      rejectedAtIso: AS_OF,
      fetchImpl: fetchMock,
    });

    const trfList = await fetchTransfers({
      facilityId: FAC_0.id,
      fetchImpl: fetchMock,
    });
    expect(trfList.transfers).toHaveLength(1);
    const trfDet = await fetchTransferDetail({ id: TRF_ID, fetchImpl: fetchMock });
    expect(trfDet.transfer.transfer.id).toBe(TRF_ID);
    await cancelTransfer({ id: TRF_ID, reason: "Changed plan", idempotencyKey: "c-1", fetchImpl: fetchMock });
    await closeTransferException({ id: TRF_ID, reason: "Audited", idempotencyKey: "e-1", fetchImpl: fetchMock });
  });

  it("renders ExecutiveDashboard and RedistributionCentreClient filters cleanly", async () => {
    currentSearchParams = new URLSearchParams();
    const snapshot: DashboardDatasetSnapshot = {
      unavailableCalculationCount: 0,
      kpis: {
        totalFacilities: 2,
        totalMedicines: 5,
        trackedBatches: 12,
        criticalShortageCount: 1,
        highShortageCount: 1,
        expiryRiskCount: 2,
        expiredBatchCount: 0,
        pendingTransferCount: 1,
        awaitingApprovalTransferCount: 1,
        inTransitTransferCount: 0,
        procurementAlertCount: 1,
      },
      facilityHealth: [
        {
          facility: FAC_0,
          region: FAC_0.address ?? "Central",
          timezone: FAC_0.timezone ?? "UTC",
          healthStatus: "AT_RISK",
          healthScore: 62,
          storageUtilizationPct: 68,
          stockedMedicineCount: 5,
          totalPhysicalUnits: 1200,
          totalUsableUnits: 1000,
          criticalShortageCount: 1,
          highShortageCount: 1,
          expiringBatchCount: 2,
          expiredBatchCount: 0,
          surplusSkuCount: 0,
          surplusTotalUnits: 0,
          pendingIncomingCount: 1,
          pendingOutgoingCount: 0,
          minDaysOfSupply: 2.2,
          hasColdChain: true,
          isInUserScope: true,
          corridors: [],
          metricsState: "authoritative",
          surplusMetricsAvailable: true,
        },
        {
          facility: FAC_1,
          region: FAC_1.address ?? "North",
          timezone: FAC_1.timezone ?? "UTC",
          healthStatus: "HEALTHY",
          healthScore: 95,
          storageUtilizationPct: 45,
          stockedMedicineCount: 4,
          totalPhysicalUnits: 800,
          totalUsableUnits: 780,
          criticalShortageCount: 0,
          highShortageCount: 0,
          expiringBatchCount: 0,
          expiredBatchCount: 0,
          surplusSkuCount: 1,
          surplusTotalUnits: 150,
          pendingIncomingCount: 0,
          pendingOutgoingCount: 1,
          minDaysOfSupply: 18,
          hasColdChain: false,
          isInUserScope: true,
          corridors: [],
          metricsState: "authoritative",
          surplusMetricsAvailable: true,
        },
      ],
      stockoutTrend: [
        {
          dayOffset: 0,
          date: "2026-12-06",
          label: "Dec 6",
          criticalShortages: 1,
          safetyBreaches: 2,
          coveredByInbound: 1,
        },
      ],
      expiryDistribution: [
        {
          id: "IMMINENT_15",
          label: "<= 15 Days",
          shortLabel: "<=15d",
          batchCount: 2,
          unitCount: 100,
          potentiallyUnusedUnits: 40,
          colorHex: "#DC2626",
          provenance: "ESTIMATED",
        },
      ],
      procurementAlerts: [],
      activeTransfers: [],
      recentActivity: [
        {
          id: "act-1",
          category: "TRANSFER",
          facilityId: FAC_0.id,
          facilityCode: FAC_0.code,
          title: "Transfer approved",
          detail: "Approved 40 units",
          actorLabel: "Admin",
          timestampLabel: "5m ago",
          isoTimestamp: AS_OF,
          provenance: "VERIFIED",
        },
      ],
      topCriticalHighlights: [
        {
          facilityId: FAC_0.id,
          facilityCode: FAC_0.code,
          medicineCode: SAMPLE_MED.canonicalCode,
          medicineName: SAMPLE_MED.displayName,
          daysOfSupply: 2.2,
        },
      ],
    };

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonRes({ data: snapshot })),
    );

    render(
      <ShellProvider initialFacilities={[FAC_0, FAC_1]}>
        <ExecutiveDashboard
          initialSnapshot={snapshot}
          roles={["PLATFORM_ADMIN"]}
          globalScope={true}
          assignedFacilities={[FAC_0, FAC_1].map((f) => ({
            id: f.id,
            code: f.code,
            name: f.name,
          }))}
          assignedFacilityIds={[FAC_0.id, FAC_1.id]}
        />
      </ShellProvider>,
    );

    expect(screen.getAllByText(/Critical Shortages/i).length).toBeGreaterThanOrEqual(1);
    fireEvent.click(screen.getByRole("button", { name: /^At Risk$/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Healthy$/i }));
    fireEvent.change(screen.getByLabelText(/Medicine Criticality/i), {
      target: { value: "CRITICAL" },
    });

    cleanup();

    const shellFacs = [FAC_0, FAC_1].map((f) => ({
      id: f.id,
      code: f.code,
      name: f.name,
      type: f.type,
      status: f.status,
      timezone: f.timezone ?? "UTC",
      storageCapabilities: f.storageCapabilities,
    }));
    const redistRec = {
      ...MOCK_REDISTRIBUTION_RECORDS[0],
      dataSource: "api" as const,
      operationsAvailable: true,
    };

    render(
      <ShellProvider initialFacilities={[FAC_0, FAC_1]}>
        <RedistributionCentreClient
          actorScope={{
            userId: USER_ID,
            roles: ["PLATFORM_ADMIN"],
            facilityIds: [FAC_0.id, FAC_1.id],
            isAdmin: true,
            scenarioAsOf: AS_OF,
          }}
          facilities={shellFacs}
          initialPayload={{
            asOf: AS_OF,
            currency: "INR",
            routingHealth: "SIMULATED_FALLBACK",
            recommendations: [redistRec],
            dataSource: "api",
          }}
        />
      </ShellProvider>,
    );

    expect(screen.getAllByText(/Critical Recipient Queue/i).length).toBeGreaterThanOrEqual(1);
    fireEvent.change(
      screen.getByLabelText("Filter by emergency priority tier"),
      { target: { value: "CRITICAL_IMMINENT" } },
    );
    fireEvent.change(
      screen.getByLabelText("Filter by donor feasibility"),
      { target: { value: "FEASIBLE_ONLY" } },
    );

    cleanup();

    const retryFn = vi.fn();
    render(
      <div>
        <ErrorBanner
          tone="critical"
          title="Live sync warning"
          message="Using cached route metadata"
          requestId="req-1"
          onRetry={retryFn}
        />
        <ErrorState
          kind="forbidden"
          currentRoleLabel="Auditor"
          requiredRoleLabel="Facility Manager"
          code="FORBIDDEN"
          requestId="req-2"
          onRetry={retryFn}
          backHref="/dashboard"
        />
        <EmptyState
          variant="healthy"
          title="All corridors healthy"
          description="No active shortages detected."
          actionLabel="Refresh"
          onAction={retryFn}
        />
        <KpiRowSkeleton count={3} />
        <TableSkeleton rows={2} columns={3} />
        <ChartSkeleton />
        <MapSkeleton />
        <DetailDrawerSkeleton />
      </div>,
    );
    fireEvent.click(screen.getAllByRole("button", { name: /Retry/i })[0]);
    fireEvent.click(screen.getByRole("button", { name: /Refresh/i }));
    expect(retryFn).toHaveBeenCalledTimes(2);
  });
});
