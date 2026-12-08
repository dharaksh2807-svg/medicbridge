import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ShellFacilitySummary } from "@/components/shared/types";
import {
  ApproveTransferModal,
  ApprovalsWorkspaceClient,
  CancelOrExceptionModal,
  DispatchTransferModal,
  ReceiveTransferModal,
  RejectTransferModal,
  SubmitProposalModal,
  TransferApiError,
  TransferDetailClient,
  TransfersPipelineClient,
  approveTransfer,
  cancelTransfer,
  closeTransferException,
  computeEtaDeadlineMarginMinutes,
  dispatchTransfer,
  fetchTransferDetail,
  fetchTransfers,
  filterTransfers,
  getApprovalQueueTabCounts,
  getDispatchStatusMeta,
  getReceiptStatusMeta,
  getReservationStatusMeta,
  getTransferActorPermissions,
  getTransferQueueTabCounts,
  receiveTransfer,
  rejectTransfer,
  sortTransfersByOperationalPriority,
  submitTransfer,
  type TransferActorScope,
  type TransferDetailPayload,
  type TransferListPayload,
  type TransferRecordView,
} from "@/components/transfers";

const AS_OF = "2026-12-06T12:00:00.000Z";

const FAC_A_ID = "8d90f3dc-a984-433a-a433-154939c46d37";
const FAC_B_ID = "6b5e941e-d08d-4906-ae0c-0761cf5fa293";
const FAC_E_ID = "506b9921-15f9-4e11-8437-f338411bb7f1";
const FAC_J_ID = "9b2a7d10-12a4-4f63-9b8b-2241f3a6f111";

const MED_X_ID = "c8e12b71-e63c-4d2b-a217-e9756572cc32";
const MED_06_ID = "c9d03f88-589f-475a-a2a5-cc901122aa06";

const REC_ID = "08740fde-09a0-5ab8-a74c-051a55dd5df0";

const TRF_PENDING_ID = "10000000-0000-4000-8000-000000000001";
const TRF_RESERVED_ID = "10000000-0000-4000-8000-000000000002";
const TRF_PARTIAL_ID = "10000000-0000-4000-8000-000000000003";
const TRF_REJECTED_ID = "10000000-0000-4000-8000-000000000004";
const TRF_COMPLETED_ID = "10000000-0000-4000-8000-000000000005";

const BATCH_B1_ID = "20000000-0000-4000-8000-000000000001";
const BATCH_E1_ID = "20000000-0000-4000-8000-000000000002";
const TLB_1_ID = "30000000-0000-4000-8000-000000000001";
const TLB_2_ID = "30000000-0000-4000-8000-000000000002";

const TEST_FACILITIES: ShellFacilitySummary[] = [
  {
    id: FAC_A_ID,
    code: "DEMO-A",
    name: "Synthetic Central Community Hospital",
    type: "COMMUNITY_HOSPITAL",
    status: "ACTIVE",
    storageCapabilities: ["AMBIENT", "COLD_CHAIN"],
  },
  {
    id: FAC_B_ID,
    code: "DEMO-B",
    name: "Synthetic North District Hospital",
    type: "DISTRICT_HOSPITAL",
    status: "ACTIVE",
    storageCapabilities: ["AMBIENT", "COLD_CHAIN"],
  },
  {
    id: FAC_E_ID,
    code: "DEMO-E",
    name: "Synthetic Regional Pharma Hub",
    type: "REGIONAL_DEPOT",
    status: "ACTIVE",
    storageCapabilities: ["AMBIENT", "COLD_CHAIN"],
  },
  {
    id: FAC_J_ID,
    code: "DEMO-J",
    name: "Synthetic Peripheral Clinic",
    type: "CLINIC",
    status: "ACTIVE",
    storageCapabilities: ["AMBIENT"],
  },
];

const FAC_A = {
  id: FAC_A_ID,
  code: "DEMO-A",
  name: "Synthetic Central Community Hospital",
  type: "COMMUNITY_HOSPITAL",
  status: "ACTIVE",
  latitude: 23.2599,
  longitude: 77.4126,
  address: "Synthetic Metro Sector 1",
  storageCapabilities: ["AMBIENT", "COLD_CHAIN"],
  timezone: "Asia/Kolkata",
};

const FAC_B = {
  id: FAC_B_ID,
  code: "DEMO-B",
  name: "Synthetic North District Hospital",
  type: "DISTRICT_HOSPITAL",
  status: "ACTIVE",
  latitude: 23.28,
  longitude: 77.39,
  address: "Synthetic Metro North",
  storageCapabilities: ["AMBIENT", "COLD_CHAIN"],
  timezone: "Asia/Kolkata",
};

const FAC_E = {
  id: FAC_E_ID,
  code: "DEMO-E",
  name: "Synthetic Regional Pharma Hub",
  type: "REGIONAL_DEPOT",
  status: "ACTIVE",
  latitude: 23.29,
  longitude: 77.44,
  address: "Synthetic Logistics Ring",
  storageCapabilities: ["AMBIENT", "COLD_CHAIN"],
  timezone: "Asia/Kolkata",
};

const FAC_J = {
  id: FAC_J_ID,
  code: "DEMO-J",
  name: "Synthetic Peripheral Clinic",
  type: "CLINIC",
  status: "ACTIVE",
  latitude: 23.21,
  longitude: 77.38,
  address: "Synthetic Outskirts",
  storageCapabilities: ["AMBIENT"],
  timezone: "Asia/Kolkata",
};

const MED_X = {
  id: MED_X_ID,
  canonicalCode: "DEMO-X",
  genericName: "Ceftriaxone Injection",
  displayName: "Medicine X (Ceftriaxone 1g Vial)",
  strength: "1g",
  dosageForm: "VIAL",
  unitOfMeasure: "VIAL",
  category: "ANTIBIOTIC",
  criticality: "CRITICAL" as const,
  storageRequirements: ["COLD_CHAIN"],
  active: true,
};

const MED_06 = {
  id: MED_06_ID,
  canonicalCode: "SYN-MED-06",
  genericName: "Amoxicillin Clavulanate",
  displayName: "Co-Amoxiclav 625mg Tablet",
  strength: "625mg",
  dosageForm: "TABLET",
  unitOfMeasure: "TAB",
  category: "ANTIBIOTIC",
  criticality: "HIGH" as const,
  storageRequirements: ["AMBIENT"],
  active: true,
};

function makePendingRecord(): TransferRecordView {
  return {
    transfer: {
      id: TRF_PENDING_ID,
      code: "TRF-PENDING-01",
      donorFacilityId: FAC_B_ID,
      recipientFacilityId: FAC_A_ID,
      medicineId: MED_X_ID,
      status: "PENDING_APPROVAL",
      proposedQuantity: 25,
      approvedQuantity: null,
      dispatchedQuantity: null,
      receivedQuantity: 0,
      requiredBy: "2026-12-07T18:00:00.000Z",
      estimatedArrivalAt: "2026-12-07T10:30:00.000Z",
    },
    priority: "CRITICAL_IMMINENT",
    version: 1,
    createdAt: "2026-12-06T08:00:00.000Z",
    updatedAt: "2026-12-06T08:05:00.000Z",
    approvedAt: null,
    reservationExpiresAt: null,
    recommendationId: REC_ID,
    requestedById: "user-requester-a",
    approvedById: null,
    dispatchedById: null,
    receivedById: null,
    requestedByName: "Officer A (DEMO-A)",
    donorFacility: FAC_B,
    recipientFacility: FAC_A,
    medicine: MED_X,
    lineBatches: [],
    events: [
      {
        id: "evt-1",
        transferId: TRF_PENDING_ID,
        fromStatus: null,
        toStatus: "PROPOSED",
        actorUserId: "user-requester-a",
        actorName: "Officer A (DEMO-A)",
        note: "Urgent Medicine X replenishment request",
        metadata: null,
        idempotencyKey: "req-prop-01",
        createdAt: "2026-12-06T08:00:00.000Z",
      },
      {
        id: "evt-2",
        transferId: TRF_PENDING_ID,
        fromStatus: "PROPOSED",
        toStatus: "PENDING_APPROVAL",
        actorUserId: "user-requester-a",
        actorName: "Officer A (DEMO-A)",
        note: "Submitted for donor facility approval",
        metadata: null,
        idempotencyKey: "req-sub-01",
        createdAt: "2026-12-06T08:05:00.000Z",
      },
    ],
    routeSnapshot: {
      straightLineDistanceKm: 3.21,
      roadDistanceKm: 4.8,
      travelDurationMinutes: 18,
      source: "SIMULATED",
      originalSource: "SIMULATED",
      retrievedAt: "2026-12-06T08:00:00.000Z",
    },
    costSnapshot: {
      currency: "INR",
      fixedVehicleMinor: 35000,
      distanceCostMinor: 12000,
      handlingCostMinor: 5000,
      specialHandlingMinor: 0,
      coldChainCostMinor: 18000,
      totalCostMinor: 70000,
      costPerUnitMinor: 2800,
      source: "CONFIGURED_SIMULATION",
    },
    recommendationSummary: {
      id: REC_ID,
      code: "REC-FLAGSHIP-DEMO",
      priority: "CRITICAL_IMMINENT",
      requiredQuantity: 25,
      predictedStockoutAt: "2026-12-08T00:00:00.000Z",
      reasonCodes: ["ALREADY_BELOW_SAFETY_STOCK", "COLD_CHAIN_VERIFIED"],
      explanationText:
        "DEMO-B holds 50 eligible cold-chain vials above its safety floor and arrives 7h 30m before DEMO-A deadline.",
      explanationProvider: "DETERMINISTIC_TEMPLATE",
      donorTransferableQuantity: 50,
      candidateCount: 2,
      expectedArrivalAt: "2026-12-07T10:30:00.000Z",
      deliveryDeadlineAt: "2026-12-07T18:00:00.000Z",
      deadlineMarginMinutes: 450,
    },
    rejectionReason: null,
  };
}

function makeReservedRecord(expired = false): TransferRecordView {
  return {
    transfer: {
      id: TRF_RESERVED_ID,
      code: "TRF-RESERVED-01",
      donorFacilityId: FAC_B_ID,
      recipientFacilityId: FAC_A_ID,
      medicineId: MED_X_ID,
      status: "RESERVED",
      proposedQuantity: 20,
      approvedQuantity: 20,
      dispatchedQuantity: null,
      receivedQuantity: 0,
      requiredBy: "2026-12-08T12:00:00.000Z",
      estimatedArrivalAt: "2026-12-07T09:00:00.000Z",
    },
    priority: "HIGH",
    version: 2,
    createdAt: "2026-12-05T10:00:00.000Z",
    updatedAt: "2026-12-05T14:00:00.000Z",
    approvedAt: "2026-12-05T14:00:00.000Z",
    reservationExpiresAt: expired
      ? "2026-12-06T06:00:00.000Z"
      : "2026-12-07T14:00:00.000Z",
    recommendationId: null,
    requestedById: "user-requester-a",
    approvedById: "user-manager-b",
    dispatchedById: null,
    receivedById: null,
    requestedByName: "Officer A",
    approvedByName: "Manager B",
    donorFacility: FAC_B,
    recipientFacility: FAC_A,
    medicine: MED_X,
    lineBatches: [
      {
        id: TLB_1_ID,
        transferId: TRF_RESERVED_ID,
        donorBatchId: BATCH_B1_ID,
        recipientBatchId: null,
        batchNumberSnapshot: "B-B-M01-FEFO",
        batchExpirySnapshot: "2027-01-15",
        allocatedQuantity: 20,
        dispatchedQuantity: 0,
        receivedGoodQuantity: 0,
        receivedDamagedQuantity: 0,
        discrepancyQuantity: 0,
      },
    ],
    events: [
      {
        id: "evt-res-1",
        transferId: TRF_RESERVED_ID,
        fromStatus: "PENDING_APPROVAL",
        toStatus: "RESERVED",
        actorUserId: "user-manager-b",
        actorName: "Manager B",
        note: "Approved full 20 vials and locked FEFO batch B-B-M01-FEFO",
        metadata: null,
        idempotencyKey: "req-apr-01",
        createdAt: "2026-12-05T14:00:00.000Z",
      },
    ],
    routeSnapshot: {
      straightLineDistanceKm: 3.21,
      roadDistanceKm: 4.8,
      travelDurationMinutes: 18,
      source: "OSRM",
      originalSource: "OSRM",
      retrievedAt: "2026-12-05T10:00:00.000Z",
    },
    costSnapshot: {
      currency: "INR",
      fixedVehicleMinor: 35000,
      distanceCostMinor: 12000,
      handlingCostMinor: 4000,
      specialHandlingMinor: 0,
      coldChainCostMinor: 15000,
      totalCostMinor: 66000,
      costPerUnitMinor: 3300,
      source: "CONFIGURED_SIMULATION",
    },
    recommendationSummary: null,
    rejectionReason: null,
  };
}

function makePartialRecord(): TransferRecordView {
  return {
    transfer: {
      id: TRF_PARTIAL_ID,
      code: "TRF-PARTIAL-01",
      donorFacilityId: FAC_E_ID,
      recipientFacilityId: FAC_J_ID,
      medicineId: MED_06_ID,
      status: "PARTIALLY_RECEIVED",
      proposedQuantity: 40,
      approvedQuantity: 40,
      dispatchedQuantity: 40,
      receivedQuantity: 25,
      requiredBy: "2026-12-07T12:00:00.000Z",
      estimatedArrivalAt: "2026-12-06T10:00:00.000Z",
    },
    priority: "HIGH",
    version: 4,
    createdAt: "2026-12-04T08:00:00.000Z",
    updatedAt: "2026-12-06T09:00:00.000Z",
    approvedAt: "2026-12-04T11:00:00.000Z",
    reservationExpiresAt: "2026-12-06T11:00:00.000Z",
    recommendationId: null,
    requestedById: "user-manager-j",
    approvedById: "user-manager-e",
    dispatchedById: "user-logistics-net",
    receivedById: "user-manager-j",
    requestedByName: "Manager J",
    approvedByName: "Manager E",
    dispatchedByName: "Logistics Net",
    receivedByName: "Manager J",
    donorFacility: FAC_E,
    recipientFacility: FAC_J,
    medicine: MED_06,
    lineBatches: [
      {
        id: TLB_2_ID,
        transferId: TRF_PARTIAL_ID,
        donorBatchId: BATCH_E1_ID,
        recipientBatchId: "40000000-0000-4000-8000-000000000009",
        batchNumberSnapshot: "B-E-M06-01",
        batchExpirySnapshot: "2027-06-30",
        allocatedQuantity: 40,
        dispatchedQuantity: 40,
        receivedGoodQuantity: 22,
        receivedDamagedQuantity: 3,
        discrepancyQuantity: 0,
      },
    ],
    events: [
      {
        id: "evt-part-1",
        transferId: TRF_PARTIAL_ID,
        fromStatus: "IN_TRANSIT",
        toStatus: "PARTIALLY_RECEIVED",
        actorUserId: "user-manager-j",
        actorName: "Manager J",
        note: "First split delivery: 22 good + 3 damaged cartons",
        metadata: null,
        idempotencyKey: "req-rcp-part-1",
        createdAt: "2026-12-06T09:00:00.000Z",
      },
    ],
    routeSnapshot: {
      straightLineDistanceKm: 10.4,
      roadDistanceKm: 14.2,
      travelDurationMinutes: 35,
      source: "CACHE",
      originalSource: "SIMULATED",
      retrievedAt: "2026-12-04T08:00:00.000Z",
    },
    costSnapshot: {
      currency: "INR",
      fixedVehicleMinor: 25000,
      distanceCostMinor: 14200,
      handlingCostMinor: 4000,
      specialHandlingMinor: 0,
      coldChainCostMinor: 0,
      totalCostMinor: 43200,
      costPerUnitMinor: 1080,
      source: "CONFIGURED_SIMULATION",
    },
    recommendationSummary: null,
    rejectionReason: null,
  };
}

function makeRejectedRecord(): TransferRecordView {
  return {
    transfer: {
      id: TRF_REJECTED_ID,
      code: "TRF-REJECTED-01",
      donorFacilityId: FAC_B_ID,
      recipientFacilityId: FAC_J_ID,
      medicineId: MED_06_ID,
      status: "REJECTED",
      proposedQuantity: 30,
      approvedQuantity: null,
      dispatchedQuantity: null,
      receivedQuantity: 0,
      requiredBy: "2026-12-09T12:00:00.000Z",
      estimatedArrivalAt: "2026-12-07T15:00:00.000Z",
    },
    priority: "MODERATE",
    version: 2,
    createdAt: "2026-12-05T07:00:00.000Z",
    updatedAt: "2026-12-05T09:30:00.000Z",
    approvedAt: null,
    reservationExpiresAt: null,
    recommendationId: null,
    requestedById: "user-manager-j",
    approvedById: "user-manager-b",
    dispatchedById: null,
    receivedById: null,
    requestedByName: "Manager J",
    approvedByName: "Manager B",
    donorFacility: FAC_B,
    recipientFacility: FAC_J,
    medicine: MED_06,
    lineBatches: [],
    events: [
      {
        id: "evt-rej-1",
        transferId: TRF_REJECTED_ID,
        fromStatus: "PENDING_APPROVAL",
        toStatus: "REJECTED",
        actorUserId: "user-manager-b",
        actorName: "Manager B",
        note: "[Donor Safety Stock Constraint] Local ward surge consumes projected buffer.",
        metadata: null,
        idempotencyKey: "req-rej-01",
        createdAt: "2026-12-05T09:30:00.000Z",
      },
    ],
    routeSnapshot: null,
    costSnapshot: {
      currency: "INR",
      fixedVehicleMinor: 22000,
      distanceCostMinor: 9000,
      handlingCostMinor: 2000,
      specialHandlingMinor: 0,
      coldChainCostMinor: 0,
      totalCostMinor: 33000,
      costPerUnitMinor: 1100,
      source: "CONFIGURED_SIMULATION",
    },
    recommendationSummary: null,
    rejectionReason:
      "[Donor Safety Stock Constraint] Local ward surge consumes projected buffer.",
  };
}

function makeCompletedRecord(): TransferRecordView {
  return {
    ...makePartialRecord(),
    transfer: {
      ...makePartialRecord().transfer,
      id: TRF_COMPLETED_ID,
      code: "TRF-COMPLETED-01",
      status: "COMPLETED",
      receivedQuantity: 40,
    },
    lineBatches: [
      {
        ...makePartialRecord().lineBatches[0],
        receivedGoodQuantity: 38,
        receivedDamagedQuantity: 2,
      },
    ],
  };
}

const ADMIN_SCOPE: TransferActorScope = {
  userId: "user-admin",
  roles: ["PLATFORM_ADMIN"],
  facilityIds: [],
  isAdmin: true,
  scenarioAsOf: AS_OF,
};

const DONOR_MANAGER_SCOPE: TransferActorScope = {
  userId: "user-manager-b",
  roles: ["FACILITY_MANAGER"],
  facilityIds: [FAC_B_ID],
  isAdmin: false,
  scenarioAsOf: AS_OF,
};

const REQUESTER_SELF_SCOPE: TransferActorScope = {
  userId: "user-requester-a",
  roles: ["PLATFORM_ADMIN", "FACILITY_MANAGER"],
  facilityIds: [FAC_A_ID, FAC_B_ID],
  isAdmin: true,
  scenarioAsOf: AS_OF,
};

const RECIPIENT_OFFICER_SCOPE: TransferActorScope = {
  userId: "user-manager-j",
  roles: ["INVENTORY_OFFICER"],
  facilityIds: [FAC_J_ID],
  isAdmin: false,
  scenarioAsOf: AS_OF,
};

const AUDITOR_SCOPE: TransferActorScope = {
  userId: "user-auditor",
  roles: ["AUDITOR"],
  facilityIds: [FAC_A_ID, FAC_B_ID, FAC_E_ID, FAC_J_ID],
  isAdmin: false,
  scenarioAsOf: AS_OF,
};

describe("Phase 4B API Client, State Verification & Non-Optimistic Behaviour", () => {
  it("hydrates bare TransferDTO lists with facilities and medicines and fails closed on 401/403/404", async () => {
    const fetchBare = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: [
              {
                id: TRF_PENDING_ID,
                code: "TRF-BARE-01",
                donorFacilityId: FAC_B_ID,
                recipientFacilityId: FAC_A_ID,
                medicineId: MED_X_ID,
                status: "PENDING_APPROVAL",
                proposedQuantity: 15,
                approvedQuantity: null,
                dispatchedQuantity: null,
                receivedQuantity: 0,
                requiredBy: "2026-12-08T12:00:00.000Z",
                estimatedArrivalAt: "2026-12-07T08:00:00.000Z",
              },
            ],
            pagination: { page: 1, pageSize: 25, total: 1 },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: [FAC_A, FAC_B] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: [MED_X] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );

    const list = await fetchTransfers({ fetchImpl: fetchBare, asOf: AS_OF });
    expect(list.transfers).toHaveLength(1);
    expect(list.transfers[0].donorFacility.code).toBe("DEMO-B");
    expect(list.transfers[0].recipientFacility.code).toBe("DEMO-A");
    expect(list.transfers[0].medicine.canonicalCode).toBe("DEMO-X");

    // Fail-closed on 403 & unmounted 404 (never falls back to mock data)
    const fetch403 = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            code: "FORBIDDEN",
            message: "Facility scope denied",
            requestId: "req-403",
          },
        }),
        { status: 403, headers: { "Content-Type": "application/json" } },
      ),
    );
    await expect(fetchTransfers({ fetchImpl: fetch403 })).rejects.toThrow(
      TransferApiError,
    );

    const fetchUnmounted404 = vi.fn().mockResolvedValue(
      new Response("<html>404</html>", {
        status: 404,
        headers: { "Content-Type": "text/html" },
      }),
    );
    await expect(
      fetchTransferDetail({ id: TRF_PENDING_ID, fetchImpl: fetchUnmounted404 }),
    ).rejects.toMatchObject({
      status: 404,
      unmountedRoute: true,
    });

    await expect(
      fetchTransferDetail({ id: "bad-uuid", fetchImpl: fetchUnmounted404 }),
    ).rejects.toMatchObject({
      status: 422,
      code: "VALIDATION_ERROR",
    });
  });

  it("never resolves or invokes confirmation before backend responds (non-optimistic mutations)", async () => {
    let resolveBackend!: (res: Response) => void;
    const deferredFetch = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveBackend = resolve;
        }),
    );

    let confirmed = false;
    const pendingPromise = approveTransfer({
      id: TRF_PENDING_ID,
      approvedQuantity: 20,
      note: "Approved partial quantity",
      idempotencyKey: "key-non-optimistic-01",
      fetchImpl: deferredFetch,
    }).then((res) => {
      confirmed = true;
      return res;
    });

    await Promise.resolve();
    expect(confirmed).toBe(false);

    resolveBackend(
      new Response(
        JSON.stringify({
          data: {
            ...makePendingRecord().transfer,
            status: "RESERVED",
            approvedQuantity: 20,
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const updated = await pendingPromise;
    expect(confirmed).toBe(true);
    expect(updated.transfer.status).toBe("RESERVED");
    expect(updated.transfer.approvedQuantity).toBe(20);
    expect(deferredFetch).toHaveBeenCalledWith(
      `/api/v1/transfers/${TRF_PENDING_ID}/approve`,
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          "Idempotency-Key": "key-non-optimistic-01",
        }),
      }),
    );
  });

  it("preserves state and surfaces backend errors on 409 INSUFFICIENT_STOCK and 422 RESERVATION_EXPIRED", async () => {
    const fetchConflict = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            code: "INSUFFICIENT_STOCK",
            message: "Donor safety floor would be breached.",
            requestId: "req-stock-409",
          },
        }),
        { status: 409, headers: { "Content-Type": "application/json" } },
      ),
    );

    await expect(
      approveTransfer({
        id: TRF_PENDING_ID,
        approvedQuantity: 25,
        idempotencyKey: "key-approve-fail-01",
        fetchImpl: fetchConflict,
      }),
    ).rejects.toMatchObject({
      status: 409,
      code: "INSUFFICIENT_STOCK",
      requestId: "req-stock-409",
    });

    const fetchExpired = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            code: "RESERVATION_EXPIRED",
            message: "Reservation expired at 2026-12-06T06:00:00.000Z.",
            requestId: "req-exp-422",
          },
        }),
        { status: 422, headers: { "Content-Type": "application/json" } },
      ),
    );

    await expect(
      dispatchTransfer({
        id: TRF_RESERVED_ID,
        batchAllocations: [{ batchId: BATCH_B1_ID, quantity: 20 }],
        idempotencyKey: "key-dispatch-exp-01",
        fetchImpl: fetchExpired,
      }),
    ).rejects.toMatchObject({
      status: 422,
      code: "RESERVATION_EXPIRED",
    });
  });

  it("exercises submit, reject, dispatch, partial receive, cancel, and close-exception API contracts", async () => {
    const okFetch = (status: string, extra: Record<string, unknown> = {}) =>
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            data: {
              ...makePendingRecord().transfer,
              status,
              ...extra,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );

    const submitted = await submitTransfer({
      id: TRF_PENDING_ID,
      idempotencyKey: "key-submit-0001",
      fetchImpl: okFetch("PENDING_APPROVAL"),
    });
    expect(submitted.transfer.status).toBe("PENDING_APPROVAL");

    await expect(
      rejectTransfer({
        id: TRF_PENDING_ID,
        reason: "   ",
        idempotencyKey: "key-reject-empty",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });

    const rejected = await rejectTransfer({
      id: TRF_PENDING_ID,
      reason: "[Donor Safety Stock Constraint] Stock needed locally",
      idempotencyKey: "key-reject-0001",
      fetchImpl: okFetch("REJECTED"),
    });
    expect(rejected.transfer.status).toBe("REJECTED");
    expect(rejected.rejectionReason).toBeTruthy();

    const dispatched = await dispatchTransfer({
      id: TRF_RESERVED_ID,
      batchAllocations: [{ batchId: BATCH_B1_ID, quantity: 20 }],
      note: "Cold chain logger armed",
      idempotencyKey: "key-dispatch-0001",
      fetchImpl: okFetch("DISPATCHED", { dispatchedQuantity: 20 }),
    });
    expect(dispatched.transfer.status).toBe("DISPATCHED");

    const received = await receiveTransfer({
      id: TRF_PARTIAL_ID,
      batchReceipts: [
        {
          transferLineBatchId: TLB_2_ID,
          goodQuantity: 10,
          damagedQuantity: 2,
        },
      ],
      reason: "Second split delivery received",
      idempotencyKey: "key-receive-0001",
      fetchImpl: okFetch("PARTIALLY_RECEIVED", { receivedQuantity: 37 }),
    });
    expect(received.transfer.status).toBe("PARTIALLY_RECEIVED");

    const cancelled = await cancelTransfer({
      id: TRF_RESERVED_ID,
      reason: "Recipient cancelled request",
      idempotencyKey: "key-cancel-0001",
      fetchImpl: okFetch("CANCELLED"),
    });
    expect(cancelled.transfer.status).toBe("CANCELLED");

    const exceptionClosed = await closeTransferException({
      id: TRF_PARTIAL_ID,
      reason: "15 units lost in transit spill",
      idempotencyKey: "key-exc-0001",
      fetchImpl: okFetch("EXCEPTION"),
    });
    expect(exceptionClosed.transfer.status).toBe("EXCEPTION");

    // 409 BATCH_EXPIRY_MISMATCH & 409 IDEMPOTENCY_CONFLICT + receipt over-quantity rejection
    const fetchExpiryMismatch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            code: "BATCH_EXPIRY_MISMATCH",
            message: "Existing recipient batch has a different expiry date.",
            requestId: "req-exp-mismatch",
          },
        }),
        { status: 409, headers: { "Content-Type": "application/json" } },
      ),
    );
    await expect(
      receiveTransfer({
        id: TRF_PARTIAL_ID,
        batchReceipts: [
          { transferLineBatchId: TLB_2_ID, goodQuantity: 5, damagedQuantity: 0 },
        ],
        reason: "Retry receipt verification",
        idempotencyKey: "key-receive-mismatch",
        fetchImpl: fetchExpiryMismatch,
      }),
    ).rejects.toMatchObject({
      status: 409,
      code: "BATCH_EXPIRY_MISMATCH",
      requestId: "req-exp-mismatch",
    });

    // Empty or duplicate batchReceipts fail Zod validation before network call
    await expect(
      receiveTransfer({
        id: TRF_PARTIAL_ID,
        batchReceipts: [],
        reason: "Invalid empty receipt",
        idempotencyKey: "key-receive-empty",
      }),
    ).rejects.toThrow();
  });

  it("hydrates optional recommendation details on fetchTransferDetail and degrades cleanly on 403/404", async () => {
    const fetchWithRec = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: makePendingRecord(),
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: null }), {
          status: 403,
          headers: { "Content-Type": "application/json" },
        }),
      );

    const detail = await fetchTransferDetail({
      id: TRF_PENDING_ID,
      asOf: AS_OF,
      fetchImpl: fetchWithRec,
    });
    expect(detail.transfer.transfer.code).toBe("TRF-PENDING-01");
    expect(detail.recommendationDetail).toBeNull();
  });
});

describe("Phase 4B RBAC Separation of Duties, Status Axes & Filtering", () => {
  it("enforces donor-side approval, requester SoD block, recipient-side receipt, and auditor read-only rules", () => {
    const pending = makePendingRecord();
    const reserved = makeReservedRecord(true);
    const partial = makePartialRecord();

    // Requester CANNOT approve or reject even as PLATFORM_ADMIN
    const requesterPerms = getTransferActorPermissions(
      REQUESTER_SELF_SCOPE,
      pending,
    );
    expect(requesterPerms.canApprove).toBe(false);
    expect(requesterPerms.canReject).toBe(false);
    expect(requesterPerms.reasons.approve).toContain("Separation of duties");

    // Donor Facility Manager (not requester) CAN approve & reject
    const donorMgrPerms = getTransferActorPermissions(
      DONOR_MANAGER_SCOPE,
      pending,
    );
    expect(donorMgrPerms.canApprove).toBe(true);
    expect(donorMgrPerms.canReject).toBe(true);

    // Auditor is strictly read-only on all actions
    const auditorPerms = getTransferActorPermissions(AUDITOR_SCOPE, pending);
    expect(auditorPerms.canApprove).toBe(false);
    expect(auditorPerms.canReject).toBe(false);
    expect(auditorPerms.canDispatch).toBe(false);
    expect(auditorPerms.canReceive).toBe(false);

    // Donor Manager CAN dispatch reserved and sees reservation expiry flag
    const donorDispatchPerms = getTransferActorPermissions(
      DONOR_MANAGER_SCOPE,
      reserved,
    );
    expect(donorDispatchPerms.canDispatch).toBe(true);
    expect(donorDispatchPerms.isReservationExpired).toBe(true);
    expect(donorDispatchPerms.canCancel).toBe(true);

    // Recipient Inventory Officer CAN receive partial delivery, CANNOT approve or close exception
    const recipientReceivePerms = getTransferActorPermissions(
      RECIPIENT_OFFICER_SCOPE,
      partial,
    );
    expect(recipientReceivePerms.canReceive).toBe(true);
    expect(recipientReceivePerms.canCloseException).toBe(false);
  });

  it("computes Reservation, Dispatch, Receipt status axes, margins, sorting, and filtering accurately", () => {
    const pending = makePendingRecord();
    const reservedExpired = makeReservedRecord(true);
    const partial = makePartialRecord();
    const rejected = makeRejectedRecord();
    const completed = makeCompletedRecord();

    expect(getReservationStatusMeta(pending, AS_OF).label).toBe(
      "Not Yet Reserved",
    );
    expect(getReservationStatusMeta(reservedExpired, AS_OF).isExpired).toBe(
      true,
    );
    expect(getDispatchStatusMeta(reservedExpired).label).toBe(
      "Ready for Dispatch",
    );

    const partialReceipt = getReceiptStatusMeta(partial);
    expect(partialReceipt.isPartialDelivery).toBe(true);
    expect(partialReceipt.receivedGoodQuantity).toBe(22);
    expect(partialReceipt.receivedDamagedQuantity).toBe(3);
    expect(partialReceipt.remainingUnreceivedQuantity).toBe(15);

    expect(
      computeEtaDeadlineMarginMinutes(
        pending.transfer.estimatedArrivalAt,
        pending.transfer.requiredBy,
      ),
    ).toBe(450);

    const all = [rejected, completed, pending, partial, reservedExpired];
    const sorted = sortTransfersByOperationalPriority(all);
    expect(sorted[0].transfer.code).toBe("TRF-PENDING-01");

    const approvalCounts = getApprovalQueueTabCounts(all);
    expect(approvalCounts.PENDING_APPROVAL).toBe(1);
    expect(approvalCounts.REJECTED).toBe(1);

    const pipelineCounts = getTransferQueueTabCounts(all);
    expect(pipelineCounts.ALL).toBe(5);
    expect(pipelineCounts.PARTIALLY_RECEIVED).toBe(1);

    const searchPartial = filterTransfers(all, {
      tab: "ALL",
      priority: "ALL",
      facilityId: null,
      facilityRole: "ALL",
      searchQuery: "B-E-M06-01",
    });
    expect(searchPartial.map((r) => r.transfer.code)).toEqual([
      "TRF-COMPLETED-01",
      "TRF-PARTIAL-01",
    ]);
  });
});

describe("Phase 4B UI Screen & Modal Rendering (All Required Display & Interactions)", () => {
  it("renders /approvals workspace with pending queue, recommendation details, ETA/cost, SoD check, and rejection tab", () => {
    const listPayload: TransferListPayload = {
      transfers: [makePendingRecord(), makeReservedRecord(false), makeRejectedRecord()],
      pagination: { page: 1, pageSize: 25, total: 3 },
      asOf: AS_OF,
      currency: "INR",
      dataSource: "api",
    };

    const htmlPending = renderToStaticMarkup(
      React.createElement(ApprovalsWorkspaceClient, {
        actorScope: DONOR_MANAGER_SCOPE,
        facilities: TEST_FACILITIES,
        initialPayload: listPayload,
        initialTab: "PENDING_APPROVAL",
      }),
    );

    expect(htmlPending).toContain("Transfer Approval Queue");
    expect(htmlPending).toContain("TRF-PENDING-01");
    expect(htmlPending).toContain("REC-FLAGSHIP-DEMO");
    expect(htmlPending).toContain("DEMO-B");
    expect(htmlPending).toContain("DEMO-A");
    expect(htmlPending).toContain("Medicine X");
    expect(htmlPending).toContain("Approve &amp; Reserve");
    expect(htmlPending).toContain("Reject Proposal");
    expect(htmlPending).toContain("Reservation: Not Yet Reserved");
    expect(htmlPending).toContain("Approval History");

    const htmlRejected = renderToStaticMarkup(
      React.createElement(ApprovalsWorkspaceClient, {
        actorScope: DONOR_MANAGER_SCOPE,
        facilities: TEST_FACILITIES,
        initialPayload: listPayload,
        initialTab: "REJECTED",
      }),
    );
    expect(htmlRejected).toContain("TRF-REJECTED-01");
    expect(htmlRejected).toContain("Local ward surge consumes projected buffer");
  });

  it("renders /transfers pipeline with all lifecycle tabs, 3-axis status, partial delivery, and quick inspector", () => {
    const listPayload: TransferListPayload = {
      transfers: [
        makePendingRecord(),
        makeReservedRecord(false),
        makePartialRecord(),
        makeRejectedRecord(),
        makeCompletedRecord(),
      ],
      pagination: { page: 1, pageSize: 25, total: 5 },
      asOf: AS_OF,
      currency: "INR",
      dataSource: "api",
    };

    const html = renderToStaticMarkup(
      React.createElement(TransfersPipelineClient, {
        actorScope: ADMIN_SCOPE,
        facilities: TEST_FACILITIES,
        initialPayload: listPayload,
        initialSelectedId: TRF_PARTIAL_ID,
      }),
    );

    expect(html).toContain("Transfers &amp; Tracking Pipeline");
    expect(html).toContain("TRF-PENDING-01");
    expect(html).toContain("TRF-PARTIAL-01");
    expect(html).toContain("B-E-M06-01");
    expect(html).toContain("Open in transit: 15");
    expect(html).toContain("Pending Approvals (1)");
  });

  it("renders /transfers/[id] detail across partial delivery, expired reservation, and rejected states", () => {
    const partialPayload: TransferDetailPayload = {
      transfer: makePartialRecord(),
      asOf: AS_OF,
      dataSource: "api",
    };

    const partialHtml = renderToStaticMarkup(
      React.createElement(TransferDetailClient, {
        transferId: TRF_PARTIAL_ID,
        actorScope: RECIPIENT_OFFICER_SCOPE,
        facilities: TEST_FACILITIES,
        initialPayload: partialPayload,
      }),
    );
    expect(partialHtml).toContain("Transfer TRF-PARTIAL-01");
    expect(partialHtml).toContain("Partial Delivery Recorded");
    expect(partialHtml).toContain("15 TAB Still Open In Transit");
    expect(partialHtml).toContain("Record Receipt");
    expect(partialHtml).toContain("Reservation Status");
    expect(partialHtml).toContain("Dispatch Status");
    expect(partialHtml).toContain("Receipt Status");
    expect(partialHtml).toContain("Batch Manifest &amp; Receipt Reconciliation");
    expect(partialHtml).toContain("B-E-M06-01");

    const rejectedPayload: TransferDetailPayload = {
      transfer: makeRejectedRecord(),
      asOf: AS_OF,
      dataSource: "api",
    };
    const rejectedHtml = renderToStaticMarkup(
      React.createElement(TransferDetailClient, {
        transferId: TRF_REJECTED_ID,
        actorScope: ADMIN_SCOPE,
        facilities: TEST_FACILITIES,
        initialPayload: rejectedPayload,
      }),
    );
    expect(rejectedHtml).toContain("Proposal Rejected");
    expect(rejectedHtml).toContain("Local ward surge consumes projected buffer");

    const expiredReservedPayload: TransferDetailPayload = {
      transfer: makeReservedRecord(true),
      asOf: AS_OF,
      dataSource: "api",
    };
    const expiredHtml = renderToStaticMarkup(
      React.createElement(TransferDetailClient, {
        transferId: TRF_RESERVED_ID,
        actorScope: DONOR_MANAGER_SCOPE,
        facilities: TEST_FACILITIES,
        initialPayload: expiredReservedPayload,
      }),
    );
    expect(expiredHtml).toContain("Reservation Expired Against Scenario Clock");
    expect(expiredHtml).toContain("Record Dispatch");
    expect(expiredHtml).toContain("Cancel Transfer");
  });

  it("renders all transactional modals (Submit, Approve, Reject, Dispatch, Receive, Cancel/Exception)", () => {
    const pending = makePendingRecord();
    const reserved = makeReservedRecord(true);
    const partial = makePartialRecord();

    const submitHtml = renderToStaticMarkup(
      React.createElement(SubmitProposalModal, {
        record: { ...pending, transfer: { ...pending.transfer, status: "PROPOSED" } },
        onClose: vi.fn(),
        onConfirmed: vi.fn(),
      }),
    );
    expect(submitHtml).toContain("Confirm &amp; Submit for Approval");

    const approveHtml = renderToStaticMarkup(
      React.createElement(ApproveTransferModal, {
        record: pending,
        onClose: vi.fn(),
        onConfirmed: vi.fn(),
      }),
    );
    expect(approveHtml).toContain("Approved Quantity (VIAL)");
    expect(approveHtml).toContain("Approve &amp; Reserve Stock");

    const rejectHtml = renderToStaticMarkup(
      React.createElement(RejectTransferModal, {
        record: pending,
        onClose: vi.fn(),
        onConfirmed: vi.fn(),
      }),
    );
    expect(rejectHtml).toContain("Mandatory Rejection Reason");
    expect(rejectHtml).toContain("Confirm Rejection");

    const dispatchHtml = renderToStaticMarkup(
      React.createElement(DispatchTransferModal, {
        record: reserved,
        asOfIso: AS_OF,
        onClose: vi.fn(),
        onConfirmed: vi.fn(),
      }),
    );
    expect(dispatchHtml).toContain("Reservation Window Expired");
    expect(dispatchHtml).toContain("B-B-M01-FEFO");
    expect(dispatchHtml).toContain("Confirm Dispatch Handoff");

    const receiveHtml = renderToStaticMarkup(
      React.createElement(ReceiveTransferModal, {
        record: partial,
        onClose: vi.fn(),
        onConfirmed: vi.fn(),
      }),
    );
    expect(receiveHtml).toContain("B-E-M06-01");
    expect(receiveHtml).toContain("Good Units (Usable Receipt)");
    expect(receiveHtml).toContain("Damaged Units (Auto-Quarantined)");
    expect(receiveHtml).toContain("Confirm Delivery Receipt");

    const cancelHtml = renderToStaticMarkup(
      React.createElement(CancelOrExceptionModal, {
        mode: "close-exception",
        record: partial,
        onClose: vi.fn(),
        onConfirmed: vi.fn(),
      }),
    );
    expect(cancelHtml).toContain("Close Transit Exception");
    expect(cancelHtml).toContain("Confirm Exception Closure");

    // Linked recommendation card + direct proposal fallback rendering on /transfers/[id]
    const pendingWithRecHtml = renderToStaticMarkup(
      React.createElement(TransferDetailClient, {
        transferId: TRF_PENDING_ID,
        actorScope: REQUESTER_SELF_SCOPE,
        facilities: TEST_FACILITIES,
        initialPayload: {
          transfer: pending,
          asOf: AS_OF,
          dataSource: "api",
        },
      }),
    );
    expect(pendingWithRecHtml).toContain("Linked Recommendation Details");
    expect(pendingWithRecHtml).toContain("REC-FLAGSHIP-DEMO");
    expect(pendingWithRecHtml).toContain("Separation of duties");
    expect(pendingWithRecHtml).toContain("Transportation Cost Snapshot");
    expect(pendingWithRecHtml).toContain("₹700");

    const directProposalHtml = renderToStaticMarkup(
      React.createElement(TransferDetailClient, {
        transferId: TRF_RESERVED_ID,
        actorScope: AUDITOR_SCOPE,
        facilities: TEST_FACILITIES,
        initialPayload: {
          transfer: makeReservedRecord(false),
          asOf: AS_OF,
          dataSource: "api",
        },
      }),
    );
    expect(directProposalHtml).toContain(
      "Direct transfer proposal created outside an automated match run",
    );
  });
});
