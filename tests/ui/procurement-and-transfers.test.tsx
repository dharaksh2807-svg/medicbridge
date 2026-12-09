// @vitest-environment jsdom
import React from "react";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FALLBACK_FACILITIES } from "../fixtures/facilities-mock-data";
import { AppSidebar } from "@/components/navigation/app-sidebar";
import { FacilitySelector } from "@/components/navigation/facility-selector";
import { NotificationIndicator } from "@/components/navigation/notification-indicator";
import { UserProfileMenu } from "@/components/navigation/user-profile-menu";
import { ManualRequisitionModal } from "@/components/procurement/manual-requisition-modal";
import { ProcurementCentreClient } from "@/components/procurement/procurement-centre-client";
import { PurchaseOrderDetailPanel } from "@/components/procurement/purchase-order-detail-panel";
import {
  buildProcurementCsv,
  canActorApprovePO,
  canActorCreateOrSubmitPO,
  canActorGenerateRecommendations,
  canActorReceivePO,
  canActorRejectPO,
  explainProcurementReasonCode,
  fetchProcurementCatalogue,
  filterProcurementRecommendations,
  filterPurchaseOrders,
  validateOrderQuantityAgainstOffer,
} from "@/components/procurement/api-client";
import type {
  ProcurementActorScope,
  ProcurementRecommendationRecord,
  ProcurementRecommendationsPayload,
  PurchaseOrderDTO,
  PurchaseOrderViewRecord,
  SupplierDTO,
} from "@/components/procurement/types";
import { RecommendationInspector } from "@/components/redistribution/recommendation-inspector";
import {
  canActorRejectPendingTransfer,
  canActorRejectRecommendation,
  canActorSubmitRecommendation,
  explainRejectionCode,
  filterRecommendations,
  hasActiveRedistributionFilters,
} from "@/components/redistribution/api-client";
import type {
  RedistributionActorScope,
  RedistributionRecommendationRecord,
} from "@/components/redistribution/types";
import { ApprovalsWorkspaceClient } from "@/components/transfers/approvals-workspace-client";
import { NewTransferClient } from "@/components/transfers/new-transfer-client";
import { TransferDetailClient } from "@/components/transfers/transfer-detail-client";
import { TransfersPipelineClient } from "@/components/transfers/transfers-pipeline-client";
import {
  ApproveTransferModal,
  DispatchTransferModal,
  ReceiveTransferModal,
  RejectTransferModal,
  SubmitProposalModal,
} from "@/components/transfers/transfer-modals";
import type {
  TransferActorScope,
  TransferListPayload,
} from "@/components/transfers/types";
import { SAMPLE_MED, makeTransferView } from "../fixtures/transfer-view";

const FAC_0 = FALLBACK_FACILITIES[0];
const FAC_1 = FALLBACK_FACILITIES[1];
const MED_ID = "22222222-2222-4222-8222-222222222222";
const SUP_ID = "66666666-6666-4666-8666-666666666666";
const USER_ADMIN_ID = "55555555-5555-4555-8555-555555555555";
const USER_OTHER_ID = "77777777-7777-4777-8777-777777777777";
const AS_OF = "2026-12-06T00:00:00.000Z";



const SAMPLE_SUPPLIER: SupplierDTO = {
  id: SUP_ID,
  code: "SUP-IN-01",
  name: "National Pharma Supply",
  leadTimeDays: 5,
  minimumOrderQuantity: 20,
  packSize: 10,
  status: "ACTIVE",
  contactMetadata: { email: "orders@sup.invalid" },
  medicines: [
    {
      medicineId: MED_ID,
      leadTimeDays: 5,
      minimumOrderQuantity: 20,
      packSize: 10,
      unitCostMinor: 4500,
      currency: "INR",
    },
  ],
  provenance: "SYNTHETIC",
};

const navSpies = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  setActiveFacilityId: vi.fn(),
  switchDemoRole: vi.fn(),
  markNotificationRead: vi.fn(),
  markAllNotificationsRead: vi.fn(),
  setMobileNavOpen: vi.fn(),
}));

const STABLE_ROUTER = { push: navSpies.push, replace: navSpies.replace };
const STABLE_SEARCH_PARAMS = new URLSearchParams();
const STABLE_USER = {
  id: USER_ADMIN_ID,
  name: "Admin User",
  email: "admin@demo.invalid",
  roles: ["PLATFORM_ADMIN" as const],
  facilityIds: [FAC_0.id, FAC_1.id],
};
const STABLE_FACILITIES = [FAC_0, FAC_1];
const STABLE_NOTIFS = [
  {
    id: "n-1",
    title: "Critical stockout alert",
    description: "Insulin < 2 days cover",
    severity: "critical" as const,
    timestamp: "10m ago",
    href: "/intelligence/emergency",
    provenance: "ESTIMATED" as const,
    read: false,
  },
];
const STABLE_EMPTY_OBJ = {};
const WITH_SHELL_PARAMS = (h: string) => h;
const NOOP = () => {};

vi.mock("next/navigation", () => ({
  useRouter: () => STABLE_ROUTER,
  useSearchParams: () => STABLE_SEARCH_PARAMS,
  usePathname: () => "/procurement",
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

vi.mock("@/components/navigation/shell-context", () => ({
  useShell: () => ({
    mobileNavOpen: true,
    setMobileNavOpen: navSpies.setMobileNavOpen,
    sidebarCollapsed: false,
    setSidebarCollapsed: NOOP,
    toggleSidebarCollapsed: NOOP,
    searchOpen: false,
    setSearchOpen: NOOP,
    user: STABLE_USER,
    switchDemoRole: navSpies.switchDemoRole,
    facilities: STABLE_FACILITIES,
    accessibleFacilities: STABLE_FACILITIES,
    activeFacilityId: null,
    selectedFacility: null,
    setActiveFacilityId: navSpies.setActiveFacilityId,
    forecastHorizon: 14,
    setForecastHorizon: NOOP,
    hasActiveFilters: false,
    resetGlobalFilters: NOOP,
    withShellParams: WITH_SHELL_PARAMS,
    notifications: STABLE_NOTIFS,
    unreadCount: 1,
    markNotificationRead: navSpies.markNotificationRead,
    markAllNotificationsRead: navSpies.markAllNotificationsRead,
    searchItems: [],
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

function makeProcurementFixtures(): {
  scope: ProcurementActorScope;
  rec: ProcurementRecommendationRecord;
  recPayload: ProcurementRecommendationsPayload;
  poDraft: PurchaseOrderViewRecord;
  poSubmitted: PurchaseOrderViewRecord;
  poApproved: PurchaseOrderViewRecord;
} {
  const scope: ProcurementActorScope = {
    userId: USER_ADMIN_ID,
    roles: ["PLATFORM_ADMIN"],
    facilityIds: [FAC_0.id, FAC_1.id],
    isAdmin: true,
    scenarioAsOf: AS_OF,
  };
  const rec: ProcurementRecommendationRecord = {
    id: "rec-proc-1",
    code: "PREC-001",
    facility: FAC_0,
    medicine: SAMPLE_MED,
    recommendation: {
      facilityId: FAC_0.id,
      medicineId: MED_ID,
      usableAvailableQuantity: 25,
      projectedDemandDuringLeadTime: 60,
      confirmedInboundQuantity: 0,
      safetyStockQuantity: 40,
      suggestedOrderQuantity: 80,
      supplierId: SUP_ID,
      estimatedCostMinor: 360000,
      currency: "INR",
      reasonCodes: ["STOCKOUT_WITHIN_LEAD_TIME", "ROUNDED_TO_PACK_SIZE"],
    },
    averageDailyUsage: 12,
    dataQuality: "SUFFICIENT",
    daysOfSupply: 2.1,
    projectedStockAtLeadTime: 0,
    projectedStockoutAt: "2026-12-08T00:00:00.000Z",
    safetyStockBreachAt: "2026-12-07T00:00:00.000Z",
    suggestedProcurementDate: "2026-12-06",
    targetStockQuantity: 105,
    netNeedQuantity: 75,
    confirmedIncomingOrdersQuantity: 0,
    approvedIncomingTransfersQuantity: 0,
    confirmedIncomingOrders: [],
    approvedIncomingTransfers: [],
    unapprovedTransfersQuantity: 10,
    unapprovedTransfers: [
      {
        id: "trf-u1",
        referenceCode: "TRF-OPEN-1",
        sourceType: "TRANSFER",
        status: "PROPOSED",
        quantity: 10,
        note: "Pending approval",
      },
    ],
    unapprovedOrdersQuantity: 0,
    unapprovedOrders: [],
    supplierLeadTimeDays: 5,
    supplierOptions: [
      {
        supplierId: SUP_ID,
        supplierCode: "SUP-IN-01",
        supplierName: "National Pharma Supply",
        status: "ACTIVE",
        leadTimeDays: 5,
        minimumOrderQuantity: 20,
        packSize: 10,
        unitCostMinor: 4500,
        currency: "INR",
        isRecommendedDefault: true,
      },
    ],
    reviewStatus: "RECOMMENDED",
    explanation: {
      provider: "DETERMINISTIC_TEMPLATE",
      text: "Recommended order of 80 VIAL to prevent stockout within lead time.",
      facts: { suggestedOrderQuantity: 80, daysOfSupply: 2.1 },
      generatedAt: AS_OF,
    },
    asOf: AS_OF,
    provenance: "ESTIMATED",
    dataSource: "api",
  };

  const makePoView = (
    id: string,
    code: string,
    status: PurchaseOrderDTO["status"],
    createdById = USER_OTHER_ID,
    received = 0,
  ): PurchaseOrderViewRecord => ({
    order: {
      id,
      facilityId: FAC_0.id,
      supplierId: SUP_ID,
      status,
      currency: "INR",
      subtotalMinor: 360000,
      createdById,
      approvedById: status === "APPROVED" || status === "ORDERED" || status === "RECEIVED" ? USER_ADMIN_ID : null,
      expectedDeliveryAt: "2026-12-11T00:00:00.000Z",
      orderedAt: status === "ORDERED" || status === "RECEIVED" ? "2026-12-06T02:00:00.000Z" : null,
      lines: [
        {
          id: `${id}-line-1`,
          medicineId: MED_ID,
          quantityOrdered: 80,
          quantityReceived: received,
          unitCostMinor: 4500,
          packSizeSnapshot: 10,
        },
      ],
      provenance: "SYNTHETIC",
    },
    code,
    stage:
      status === "DRAFT" || status === "SUBMITTED"
        ? "PROPOSED"
        : status === "APPROVED"
          ? "APPROVED"
          : status === "ORDERED"
            ? "DISPATCHED"
            : "RECEIVED",
    isConfirmedInbound: status === "APPROVED" || status === "ORDERED",
    facility: FAC_0,
    supplier: SAMPLE_SUPPLIER,
    totalOrdered: 80,
    totalReceived: received,
    totalRemaining: 80 - received,
    lines: [
      {
        id: `${id}-line-1`,
        medicineId: MED_ID,
        medicine: SAMPLE_MED,
        quantityOrdered: 80,
        quantityReceived: received,
        remainingQuantity: 80 - received,
        unitCostMinor: 4500,
        packSizeSnapshot: 10,
        lineSubtotalMinor: 360000,
      },
    ],
  });

  return {
    scope,
    rec,
    recPayload: {
      asOf: AS_OF,
      currency: "INR",
      recommendations: [rec],
      dataSource: "api",
    },
    poDraft: makePoView("10000000-0000-4000-8000-000000000001", "PO-001", "DRAFT", USER_ADMIN_ID),
    poSubmitted: makePoView("10000000-0000-4000-8000-000000000002", "PO-002", "SUBMITTED", USER_OTHER_ID),
    poApproved: makePoView("10000000-0000-4000-8000-000000000003", "PO-003", "APPROVED", USER_OTHER_ID),
  };
}


describe("Procurement, Transfers, Redistribution, and Navigation UI interactions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("ResizeObserver", class {
      observe() {}
      unobserve() {}
      disconnect() {}
    });
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL: vi.fn(() => "blob:mock"),
      revokeObjectURL: vi.fn(),
    });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("tests procurement helpers, ManualRequisitionModal, PurchaseOrderDetailPanel, and ProcurementCentreClient tabs/CSV", async () => {
    const { scope, rec, recPayload, poDraft, poSubmitted, poApproved } =
      makeProcurementFixtures();

    expect(canActorGenerateRecommendations(scope, FAC_0.id)).toBe(true);
    expect(canActorCreateOrSubmitPO(scope, FAC_0.id)).toBe(true);
    expect(canActorApprovePO(scope, FAC_0.id, USER_OTHER_ID)).toBe(true);
    expect(canActorApprovePO(scope, FAC_0.id, USER_ADMIN_ID)).toBe(false);
    expect(canActorRejectPO(scope, FAC_0.id, USER_OTHER_ID)).toBe(true);
    expect(canActorReceivePO(scope, FAC_0.id)).toBe(true);
    expect(explainProcurementReasonCode("STOCKOUT_WITHIN_LEAD_TIME")).toBeTruthy();

    const csv = buildProcurementCsv([rec]);
    expect(csv).toContain("Insulin Glargine");
    expect(
      validateOrderQuantityAgainstOffer(25, rec.supplierOptions[0]).valid,
    ).toBe(false);
    expect(
      validateOrderQuantityAgainstOffer(30, rec.supplierOptions[0]),
    ).toEqual({ valid: true, error: null });
    expect(
      filterProcurementRecommendations([rec], {
        facilityId: FAC_0.id,
        medicineId: MED_ID,
        reasonCode: "ALL",
        reviewStatus: "ALL",
        criticality: "CRITICAL",
        searchQuery: "Insulin",
      }),
    ).toHaveLength(1);
    expect(
      filterPurchaseOrders([poSubmitted, poApproved], {
        facilityId: FAC_0.id,
        stage: "APPROVED",
        rawStatus: "APPROVED",
        supplierId: SUP_ID,
        searchQuery: "PO-003",
      }),
    ).toHaveLength(1);

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === "string" ? input : input.toString();
        if (url.includes("/api/v1/facilities")) return jsonRes({ data: [FAC_0, FAC_1] });
        if (url.includes("/api/v1/medicines")) return jsonRes({ data: [SAMPLE_MED] });
        if (url.includes("/api/v1/suppliers")) return jsonRes({ data: [SAMPLE_SUPPLIER] });
        if (url.includes("/api/v1/procurement/recommendations/generate")) {
          return jsonRes({ data: { recommendations: [] } });
        }
        if (url.includes("/api/v1/procurement/recommendations")) {
          return jsonRes({ data: [] });
        }
        if (url.includes("/api/v1/purchase-orders") && init?.method === "POST") {
          return jsonRes({ data: poSubmitted.order }, 201);
        }
        if (url.includes("/api/v1/purchase-orders")) {
          return jsonRes({ data: [poDraft.order, poSubmitted.order, poApproved.order] });
        }
        return jsonRes({ error: { code: "NOT_FOUND" } }, 404);
      }),
    );

    const cat = await fetchProcurementCatalogue();
    expect(cat.suppliers).toHaveLength(1);

    const onCreated = vi.fn();
    render(
      <ManualRequisitionModal
        open={true}
        onClose={NOOP}
        scope={scope}
        facilities={STABLE_FACILITIES}
        medicines={[SAMPLE_MED]}
        suppliers={[SAMPLE_SUPPLIER]}
        defaultFacilityId={FAC_0.id}
        defaultMedicineId={MED_ID}
        onCreated={onCreated}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Create & Submit Request/i }));
    await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(1));

    cleanup();

    render(
      <ProcurementCentreClient
        actorScope={scope}
        facilities={STABLE_FACILITIES.map((f) => ({
          id: f.id,
          code: f.code,
          name: f.name,
          type: f.type,
          status: f.status,
          timezone: f.timezone ?? "UTC",
          storageCapabilities: f.storageCapabilities,
        }))}
        initialRecommendationsPayload={recPayload}
        initialPurchaseOrders={[poDraft, poSubmitted, poApproved]}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Generate Recommendations/i }));
    fireEvent.click(screen.getByRole("tab", { name: /Purchase Orders & Tracking/i }));
    expect(screen.getAllByText(/PO-002/i).length).toBeGreaterThanOrEqual(1);

    cleanup();

    const onUpdated = vi.fn();
    render(
      <PurchaseOrderDetailPanel
        view={poSubmitted}
        relatedStockContext={null}
        scope={scope}
        onUpdated={onUpdated}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Approve Order/i }));
    expect(
      screen.getByRole("heading", { name: /Approve Purchase Order PO-002/i }),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Reject$/i })).toBeNull();
  });

  it("drives TransfersPipelineClient, ApprovalsWorkspaceClient, transfer modals, and RecommendationInspector", async () => {
    const scope: TransferActorScope = {
      userId: USER_ADMIN_ID,
      roles: ["PLATFORM_ADMIN"],
      facilityIds: [FAC_0.id, FAC_1.id],
      isAdmin: true,
      scenarioAsOf: AS_OF,
    };

    const proposed = makeTransferView("10000000-0000-4000-8000-000000000004", "TRF-001", "PROPOSED", USER_ADMIN_ID);
    const pending = makeTransferView("10000000-0000-4000-8000-000000000005", "TRF-002", "PENDING_APPROVAL", USER_OTHER_ID);
    const reserved = makeTransferView("10000000-0000-4000-8000-000000000006", "TRF-003", "RESERVED", USER_OTHER_ID);
    const inTransit = makeTransferView("10000000-0000-4000-8000-000000000007", "TRF-004", "IN_TRANSIT", USER_OTHER_ID);

    const payload: TransferListPayload = {
      transfers: [proposed, pending, reserved, inTransit],
      pagination: { page: 1, pageSize: 50, total: 4 },
      asOf: AS_OF,
      currency: "INR",
      dataSource: "api",
    };

    const mockFetch: typeof fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/api/v1/transfers/") && url.endsWith("/approve")) {
        return jsonRes({ data: reserved.transfer });
      }
      if (url.includes("/api/v1/transfers/") && url.endsWith("/dispatch")) {
        return jsonRes({ data: inTransit.transfer });
      }
      if (url.includes("/api/v1/transfers/") && url.endsWith("/receive")) {
        return jsonRes({ data: makeTransferView("10000000-0000-4000-8000-000000000007", "TRF-004", "COMPLETED").transfer });
      }
      if (url.includes("/api/v1/transfers/") && url.endsWith("/submit")) {
        return jsonRes({ data: pending.transfer });
      }
      if (url.includes("/api/v1/transfers/") && url.endsWith("/reject")) {
        return jsonRes({ data: makeTransferView("10000000-0000-4000-8000-000000000005", "TRF-002", "REJECTED").transfer });
      }
      return jsonRes({ data: { transfers: payload.transfers } });
    });

    const shellFacs = STABLE_FACILITIES.map((f) => ({
      id: f.id,
      code: f.code,
      name: f.name,
      type: f.type,
      status: f.status,
      timezone: f.timezone ?? "UTC",
      storageCapabilities: f.storageCapabilities,
    }));

    render(
      <TransfersPipelineClient
        actorScope={scope}
        facilities={shellFacs}
        initialPayload={payload}
        fetchImpl={mockFetch}
      />,
    );
    fireEvent.click(screen.getByRole("tab", { name: /^Pending Approval/i }));
    fireEvent.click(screen.getByRole("tab", { name: /^All Transfers/i }));
    cleanup();

    render(
      <ApprovalsWorkspaceClient
        actorScope={scope}
        facilities={shellFacs}
        initialPayload={payload}
        fetchImpl={mockFetch}
      />,
    );
    expect(screen.getAllByText(/Pending Approval Queue/i).length).toBeGreaterThanOrEqual(1);
    cleanup();

    // Direct modal state & confirmation coverage
    const onConfirmed = vi.fn();
    render(
      <SubmitProposalModal
        record={proposed}
        onClose={NOOP}
        onConfirmed={onConfirmed}
        fetchImpl={mockFetch}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: /Confirm & Submit for Approval/i }),
    );
    await waitFor(() => expect(onConfirmed).toHaveBeenCalledTimes(1));
    cleanup();

    render(
      <ApproveTransferModal
        record={pending}
        onClose={NOOP}
        onConfirmed={onConfirmed}
        fetchImpl={mockFetch}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: /^Approve & Reserve Stock$/i }),
    );
    await waitFor(() => expect(onConfirmed).toHaveBeenCalledTimes(2));
    cleanup();

    render(
      <RejectTransferModal
        record={pending}
        onClose={NOOP}
        onConfirmed={onConfirmed}
        fetchImpl={mockFetch}
      />,
    );
    fireEvent.change(screen.getByPlaceholderText(/Explain why/i), {
      target: { value: "Alternative purchase order preferred" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Confirm Rejection/i }));
    await waitFor(() => expect(onConfirmed).toHaveBeenCalledTimes(3));
    cleanup();

    render(
      <DispatchTransferModal
        record={reserved}
        asOfIso={AS_OF}
        onClose={NOOP}
        onConfirmed={onConfirmed}
        fetchImpl={mockFetch}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: /Confirm Dispatch Handoff/i }),
    );
    await waitFor(() => expect(onConfirmed).toHaveBeenCalledTimes(4));
    cleanup();

    render(
      <ReceiveTransferModal
        record={inTransit}
        onClose={NOOP}
        onConfirmed={onConfirmed}
        fetchImpl={mockFetch}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: /Confirm Delivery Receipt/i }),
    );
    await waitFor(() => expect(onConfirmed).toHaveBeenCalledTimes(5));
    cleanup();

    // Redistribution RecommendationInspector + api-client helpers
    const redistScope: RedistributionActorScope = {
      userId: USER_ADMIN_ID,
      roles: ["PLATFORM_ADMIN"],
      facilityIds: [FAC_0.id, FAC_1.id],
      isAdmin: true,
      scenarioAsOf: AS_OF,
    };
    const recRecord: RedistributionRecommendationRecord = {
      code: "RED-001",
      status: "OPEN",
      expiresAt: "2026-12-08T00:00:00.000Z",
      recipientFacility: FAC_0,
      medicine: SAMPLE_MED,
      recommendation: {
        id: "redist-1",
        recipientFacilityId: FAC_0.id,
        medicineId: MED_ID,
        requiredQuantity: 40,
        predictedStockoutAt: "2026-12-07T12:00:00.000Z",
        priority: "CRITICAL_IMMINENT",
        reasonCodes: ["STOCKOUT_IMMINENT"],
        candidates: [
          {
            donorFacility: FAC_1,
            feasible: true,
            rejectionCodes: [],
            transferableQuantity: 60,
            batchAllocations: [
              {
                batchId: "b-don-1",
                quantity: 40,
                expiryDate: "2027-06-01",
              },
            ],
            route: {
              originFacilityId: FAC_1.id,
              destinationFacilityId: FAC_0.id,
              straightLineDistanceKm: 12.5,
              roadDistanceKm: 15.8,
              travelDurationMinutes: 35,
              source: "SIMULATED",
              retrievedAt: AS_OF,
            },
            transport: {
              preparationMinutes: 20,
              handlingMinutes: 30,
              travelMinutes: 35,
              receivingMinutes: 15,
              totalEtaMinutes: 100,
              expectedArrivalAt: "2026-12-06T01:40:00.000Z",
              deliveryDeadlineAt: "2026-12-07T10:00:00.000Z",
              deadlineMarginMinutes: 1940,
              feasibility: "ON_TIME",
            },
            cost: {
              currency: "INR",
              fixedVehicleMinor: 50000,
              distanceCostMinor: 15800,
              handlingCostMinor: 8000,
              specialHandlingMinor: 0,
              coldChainCostMinor: 12000,
              totalCostMinor: 85800,
              costPerUnitMinor: 2145,
              source: "CONFIGURED_SIMULATION",
            },
            rankScore: 0.91,
            rankFactors: { eta: 0.95, costPerUnit: 0.88 },
          },
        ],
        createdAt: AS_OF,
      },
      recipientContext: {
        usableAvailableQuantity: 5,
        safetyStockQuantity: 30,
        confirmedInboundQuantity: 0,
        openProposedQuantity: 0,
        averageDailyUsage: 10,
        daysOfSupply: 0.5,
        dataQuality: "SUFFICIENT",
        safetyStockBreachAt: AS_OF,
        deliverySafetyBufferMinutes: 120,
        deliveryDeadlineAt: "2026-12-07T10:00:00.000Z",
        minRemainingShelfLifeDays: 30,
        alreadyStockedOut: false,
        recipientTargetCoverDays: 7,
      },
      candidateDetails: {
        [FAC_1.id]: {
          donorFacilityId: FAC_1.id,
          donorUsableQuantity: 120,
          donorSafetyStockQuantity: 20,
          donorSevenDayDemand: 35,
          donorDemandDataLimited: false,
          donorPostTransferUsable: 80,
          donorDaysOfSupplyBefore: 24,
          donorDaysOfSupplyAfter: 16,
          recipientDaysOfSupplyBefore: 0.5,
          recipientDaysOfSupplyAfter: 4.5,
          batchDetails: [
            {
              batchId: "b-don-1",
              batchNumber: "DON-B1",
              expiryDate: "2027-06-01",
              quantity: 40,
              daysUntilExpiryAtAsOf: 177,
              remainingShelfLifeDaysAtArrival: 177,
              shelfLifeEligible: true,
              qualityStatus: "RELEASED",
            },
          ],
          remainingShelfLifeDaysAtArrival: 177,
          shelfLifeEligible: true,
          coldChainCompatible: true,
          maxColdChainTransitMinutes: 240,
          transportProfileKey: "cold-van",
          transportProfileName: "Cold Van",
          maxUnitsPerTrip: 200,
          cappedByVehicleCapacity: false,
          detourRatio: 1.26,
          routeNotes: null,
          rejectionExplanations: [],
          rankFactorLabels: [
            { key: "eta", label: "Total ETA", valueDisplay: "85m" },
          ],
        },
      },
      explanation: {
        provider: "DETERMINISTIC_TEMPLATE",
        text: "Feasible cold-chain transfer within deadline.",
        facts: { transferableQuantity: 60 },
        generatedAt: AS_OF,
      },
      dataSource: "api",
    };

    expect(canActorSubmitRecommendation(redistScope, FAC_0.id, FAC_1.id)).toBe(
      true,
    );
    expect(canActorRejectRecommendation(redistScope, FAC_0.id, FAC_1.id)).toBe(
      true,
    );
    expect(
      canActorRejectPendingTransfer(redistScope, FAC_1.id, USER_OTHER_ID),
    ).toBe(true);
    expect(
      canActorRejectPendingTransfer(redistScope, FAC_1.id, USER_ADMIN_ID),
    ).toBe(false);
    expect(explainRejectionCode("ROUTE_UNAVAILABLE")).toBeTruthy();
    const defaultRedistFilter = {
      facilityId: null,
      recipientFacilityId: null,
      medicineId: null,
      donorBatchId: null,
      priority: "ALL" as const,
      feasibility: "ALL" as const,
      status: "ALL" as const,
      coldChainOnly: false,
      searchQuery: "",
    };
    expect(hasActiveRedistributionFilters(defaultRedistFilter)).toBe(false);
    expect(filterRecommendations([recRecord], defaultRedistFilter)).toHaveLength(1);

    render(
      <RecommendationInspector
        record={recRecord}
        scope={redistScope}
        variant="full"
        withShellParams={WITH_SHELL_PARAMS}
        onRecordUpdated={NOOP}
      />,
    );
    expect(
      screen.getByRole("button", { name: /Submit for Approval/i }),
    ).toBeTruthy();

    cleanup();

    const evaluatorRedactedRecord: RedistributionRecommendationRecord = {
      ...recRecord,
      operationsAvailable: false,
      recommendation: {
        ...recRecord.recommendation,
        candidates: [
          {
            ...recRecord.recommendation.candidates[0],
            batchAllocations: [],
          },
        ],
      },
      candidateDetails: {
        [FAC_1.id]: {
          ...recRecord.candidateDetails[FAC_1.id],
          batchDetails: [],
        },
      },
    };
    render(
      <RecommendationInspector
        record={evaluatorRedactedRecord}
        scope={{
          userId: "eval-1",
          roles: ["AUDITOR"],
          facilityIds: [FAC_0.id],
          isAdmin: false,
          isEvaluator: true,
          scenarioAsOf: AS_OF,
        }}
        variant="full"
        withShellParams={WITH_SHELL_PARAMS}
        onRecordUpdated={NOOP}
      />,
    );
    expect(screen.queryByRole("button", { name: /^Refresh$/i })).toBeNull();
    expect(screen.queryByRole("link", { name: /Open in Transfer Form/i })).toBeNull();
    expect(screen.getAllByText(/Cross-facility batch IDs redacted/i).length).toBeGreaterThanOrEqual(1);
    expect(
      (screen.getByTestId("submit-for-approval-btn") as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("renders navigation controls (AppSidebar, FacilitySelector, NotificationIndicator, UserProfileMenu) and triggers interactions", () => {
    render(
      <div>
        <AppSidebar />
        <FacilitySelector />
        <NotificationIndicator />
        <UserProfileMenu />
      </div>,
    );

    expect(screen.getAllByText(/MediBridge/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/^Command$/i).length).toBeGreaterThanOrEqual(1);

    fireEvent.click(
      screen.getByRole("button", {
        name: /unread notifications/i,
      }),
    );
    expect(screen.getByText(/Critical stockout alert/i)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Mark all read/i }));
    expect(navSpies.markAllNotificationsRead).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTitle("Facility scope selector"));
    const filterFac = screen.getByLabelText("Filter facilities");
    fireEvent.change(filterFac, { target: { value: FAC_0.code } });
    fireEvent.click(screen.getByRole("option", { name: new RegExp(FAC_0.code) }));
    expect(navSpies.setActiveFacilityId).toHaveBeenCalledWith(FAC_0.id);

    fireEvent.click(screen.getByRole("button", { name: /Admin User/i }));
    expect(
      screen.getByRole("menu", { name: /Account and role details/i }),
    ).toBeTruthy();
  });

  it("renders TransferDetailClient actions and NewTransferClient creation/submission form", async () => {
    const scope: TransferActorScope = {
      userId: USER_ADMIN_ID,
      roles: ["PLATFORM_ADMIN"],
      facilityIds: [FAC_0.id, FAC_1.id],
      isAdmin: true,
      scenarioAsOf: AS_OF,
    };
    const pendingView = makeTransferView("10000000-0000-4000-8000-000000000008", "TRF-DET-1", "PENDING_APPROVAL", USER_OTHER_ID);
    const reservedView = makeTransferView("10000000-0000-4000-8000-000000000008", "TRF-DET-1", "RESERVED", USER_OTHER_ID);

    const mockFetch: typeof fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/approve")) {
        return jsonRes({ data: reservedView.transfer });
      }
      if (url.includes("/submit")) {
        return jsonRes({ data: pendingView.transfer });
      }
      if (url.endsWith("/api/v1/transfers") && init?.method === "POST") {
        return jsonRes({ data: pendingView.transfer }, 201);
      }
      return jsonRes({ data: pendingView });
    });

    const shellFacs = STABLE_FACILITIES.map((f) => ({
      id: f.id,
      code: f.code,
      name: f.name,
      type: f.type,
      status: f.status,
      timezone: f.timezone ?? "UTC",
      storageCapabilities: f.storageCapabilities,
    }));

    render(
      <TransferDetailClient
        transferId={pendingView.transfer.id}
        actorScope={scope}
        facilities={shellFacs}
        initialPayload={{
          transfer: pendingView,
          recommendationDetail: null,
          asOf: AS_OF,
          dataSource: "api",
        }}
        fetchImpl={mockFetch}
      />,
    );

    expect(screen.getAllByText(/TRF-DET-1/i).length).toBeGreaterThanOrEqual(1);
    fireEvent.click(screen.getByRole("button", { name: /Approve & Reserve/i }));
    expect(
      screen.getByRole("button", { name: /^Approve & Reserve Stock$/i }),
    ).toBeTruthy();

    cleanup();

    vi.stubGlobal("fetch", mockFetch);
    render(
      <NewTransferClient
        actorScope={scope}
        facilities={STABLE_FACILITIES}
        medicines={[SAMPLE_MED]}
        initialPrefill={{
          donorFacilityId: FAC_1.id,
          recipientFacilityId: FAC_0.id,
          medicineId: MED_ID,
          proposedQuantity: 35,
          priority: "CRITICAL_IMMINENT",
          reason: "Urgent stockout replenishment from depot",
        }}
      />,
    );

    fireEvent.click(
      screen.getByRole("button", { name: /Create & Submit for Approval/i }),
    );
    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalledWith(
        "/api/v1/transfers",
        expect.objectContaining({ method: "POST" }),
      );
    });
  });

  it("retains idempotency keys across unchanged ManualRequisitionModal retries and exposes saved PO links", async () => {
    const { scope, poDraft, poSubmitted } = makeProcurementFixtures();
    const createKeys: string[] = [];
    const submitKeys: string[] = [];
    let submitAttempts = 0;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === "string" ? input : input.toString();
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        if (url === "/api/v1/purchase-orders" && init?.method === "POST") {
          createKeys.push(String(body.idempotencyKey));
          return jsonRes({ data: poDraft.order }, 201);
        }
        if (url.endsWith("/submit") && init?.method === "POST") {
          submitAttempts += 1;
          submitKeys.push(String(body.idempotencyKey));
          if (submitAttempts === 1) {
            return jsonRes(
              { error: { code: "SUBMIT_FAILED", message: "Submit gateway timeout", requestId: "req-po-1" } },
              503,
            );
          }
          return jsonRes({ data: poSubmitted.order }, 200);
        }
        return jsonRes({ error: { code: "NOT_FOUND" } }, 404);
      }),
    );

    const onCreated = vi.fn();
    render(
      <ManualRequisitionModal
        open={true}
        onClose={NOOP}
        scope={scope}
        facilities={STABLE_FACILITIES}
        medicines={[SAMPLE_MED]}
        suppliers={[SAMPLE_SUPPLIER]}
        defaultFacilityId={FAC_0.id}
        defaultMedicineId={MED_ID}
        withShellParams={WITH_SHELL_PARAMS}
        onCreated={onCreated}
      />,
    );

    const submitBtn = screen.getByRole("button", { name: /Create & Submit Request/i });
    fireEvent.click(submitBtn);
    const savedLink = await screen.findByRole("link", { name: /Review Saved Purchase Order/i });
    expect(savedLink.getAttribute("href")).toBe(`/procurement/${poDraft.order.id}?kind=po`);
    expect(onCreated).not.toHaveBeenCalled();

    fireEvent.click(submitBtn);
    await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(1));
    expect(createKeys).toHaveLength(2);
    expect(createKeys[1]).toBe(createKeys[0]);
    expect(submitKeys).toHaveLength(2);
    expect(submitKeys[1]).toBe(submitKeys[0]);
  });
});
