import { FALLBACK_FACILITIES } from "@/components/facilities/mock-facilities-data";
import type { MedicineDTO } from "@/contracts/dto";
import type { TransferRecordView } from "@/components/transfers/types";

const FAC_0 = FALLBACK_FACILITIES[0];
const FAC_1 = FALLBACK_FACILITIES[1];
const MED_ID = "22222222-2222-4222-8222-222222222222";
const USER_ADMIN_ID = "55555555-5555-4555-8555-555555555555";
const USER_OTHER_ID = "77777777-7777-4777-8777-777777777777";
const AS_OF = "2026-12-06T00:00:00.000Z";

export const SAMPLE_MED: MedicineDTO = {
  id: MED_ID,
  canonicalCode: "SYN-INS-01",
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

export function makeTransferView(
  id: string,
  code: string,
  status: TransferRecordView["transfer"]["status"],
  requestedById = USER_OTHER_ID,
): TransferRecordView {
  return {
    transfer: {
      id,
      code,
      donorFacilityId: FAC_1.id,
      recipientFacilityId: FAC_0.id,
      medicineId: MED_ID,
      status,
      proposedQuantity: 40,
      approvedQuantity:
        status === "PROPOSED" || status === "PENDING_APPROVAL" ? null : 40,
      dispatchedQuantity:
        status === "DISPATCHED" ||
        status === "IN_TRANSIT" ||
        status === "COMPLETED"
          ? 40
          : null,
      receivedQuantity: status === "COMPLETED" ? 40 : 0,
      requiredBy: "2026-12-08T00:00:00.000Z",
      estimatedArrivalAt: "2026-12-06T03:00:00.000Z",
    },
    priority: "CRITICAL_IMMINENT",
    version: 1,
    createdAt: AS_OF,
    updatedAt: AS_OF,
    approvedAt: status === "RESERVED" || status === "IN_TRANSIT" ? AS_OF : null,
    reservationExpiresAt:
      status === "RESERVED" ? "2026-12-07T00:00:00.000Z" : null,
    recommendationId: null,
    requestedById,
    approvedById:
      status === "RESERVED" || status === "IN_TRANSIT" ? USER_ADMIN_ID : null,
    dispatchedById: status === "IN_TRANSIT" ? USER_ADMIN_ID : null,
    receivedById: null,
    donorFacility: FAC_1,
    recipientFacility: FAC_0,
    medicine: SAMPLE_MED,
    lineBatches: [
      {
        id: "88888888-8888-4888-8888-888888888888",
        transferId: id,
        donorBatchId: "33333333-3333-4333-8333-333333333333",
        recipientBatchId: null,
        batchNumberSnapshot: "DON-B1",
        batchExpirySnapshot: "2027-06-01",
        allocatedQuantity: 40,
        dispatchedQuantity: status === "IN_TRANSIT" ? 40 : 0,
        receivedGoodQuantity: status === "COMPLETED" ? 40 : 0,
        receivedDamagedQuantity: 0,
        discrepancyQuantity: 0,
      },
    ],
    events: [
      {
        id: `${id}-evt-1`,
        transferId: id,
        fromStatus: null,
        toStatus: status,
        actorUserId: requestedById,
        note: "Initial record",
        metadata: null,
        idempotencyKey: `k-${id}`,
        createdAt: AS_OF,
      },
    ],
    routeSnapshot: {
      straightLineDistanceKm: 12.5,
      roadDistanceKm: 15.8,
      travelDurationMinutes: 35,
      source: "SIMULATED",
      originalSource: "SIMULATED",
      retrievedAt: AS_OF,
    },
    costSnapshot: {
      currency: "INR",
      fixedVehicleMinor: 50000,
      distanceCostMinor: 15800,
      handlingCostMinor: 8000,
      specialHandlingMinor: 2000,
      coldChainCostMinor: 12000,
      totalCostMinor: 87800,
      costPerUnitMinor: 2195,
      source: "CONFIGURED_SIMULATION",
    },
    recommendationSummary: null,
    rejectionReason: status === "REJECTED" ? "Superseded by PO" : null,
  };
}
