import { describe, expect, it } from "vitest";
import type { Principal, RoleCode } from "@/contracts/auth";
import { idempotencyKeySchema } from "@/contracts/common";
import { consumptionSchema } from "@/contracts/core";
import { transferReceiptSchema } from "@/contracts/inventory";
import {
  transferProposalSchema,
  transferStatusSchema,
  type TransferStatus,
} from "@/contracts/transfers";
import { inTransitQuantity } from "@/domain/inventory/quantities";
import { runForecastAndStockoutEngine } from "@/domain/forecasting";
import { allocateBatchesFEFO, analyzeExpiryIntelligence } from "@/domain/expiry";
import { evaluateEmergencyPriority } from "@/domain/emergency";
import { ApiFailure } from "@/server/api/errors";
import {
  requireAdmin,
  requireInventoryWrite,
  requirePurchaseOrderPermission,
  requireScope,
  requireTransferPermission,
} from "@/server/permissions/policy";

const FAC_DONOR = "10000000-0000-4000-8000-000000000001";
const FAC_RECIPIENT = "10000000-0000-4000-8000-000000000002";
const FAC_FOREIGN = "10000000-0000-4000-8000-000000000003";
const MED_1 = "20000000-0000-4000-8000-000000000001";
const LINE_1 = "30000000-0000-4000-8000-000000000001";
const USER_REQ = "40000000-0000-4000-8000-000000000001";
const USER_OTHER = "40000000-0000-4000-8000-000000000002";

function makePrincipal(
  role: RoleCode,
  facilityIds: string[],
  id = USER_OTHER,
): Principal {
  return {
    id,
    roles: [role],
    facilityIds,
  };
}

function deepFreeze<T>(obj: T): T {
  if (obj !== null && typeof obj === "object") {
    Object.freeze(obj);
    for (const val of Object.values(obj as Record<string, unknown>)) {
      if (val !== null && typeof val === "object" && !Object.isFrozen(val)) {
        deepFreeze(val);
      }
    }
  }
  return obj;
}

describe("Phase 5D Regression — Transfer State Transitions", () => {
  it("validates all 10 canonical transfer statuses and rejects unknown statuses", () => {
    const canonical: TransferStatus[] = [
      "PROPOSED",
      "PENDING_APPROVAL",
      "RESERVED",
      "DISPATCHED",
      "IN_TRANSIT",
      "PARTIALLY_RECEIVED",
      "COMPLETED",
      "REJECTED",
      "CANCELLED",
      "EXCEPTION",
    ];
    for (const status of canonical) {
      expect(transferStatusSchema.safeParse(status).success).toBe(true);
    }
    expect(transferStatusSchema.safeParse("SHIPPED").success).toBe(false);
    expect(transferStatusSchema.safeParse("DRAFT").success).toBe(false);
  });

  it("rejects self-transfer proposals where donorFacilityId equals recipientFacilityId", () => {
    const res = transferProposalSchema.safeParse({
      donorFacilityId: FAC_DONOR,
      recipientFacilityId: FAC_DONOR,
      medicineId: MED_1,
      proposedQuantity: 25,
      reason: "Invalid self-transfer",
      idempotencyKey: "trf-self-00001",
    });
    expect(res.success).toBe(false);
  });

  it("blocks cancellation with 422 INVALID_STATE_TRANSITION for all 7 post-dispatch/terminal states even for PLATFORM_ADMIN", () => {
    const admin = makePrincipal("PLATFORM_ADMIN", []);
    const blockedStatuses: TransferStatus[] = [
      "DISPATCHED",
      "IN_TRANSIT",
      "PARTIALLY_RECEIVED",
      "COMPLETED",
      "REJECTED",
      "CANCELLED",
      "EXCEPTION",
    ];

    for (const status of blockedStatuses) {
      try {
        requireTransferPermission(admin, "cancel", {
          donorFacilityId: FAC_DONOR,
          recipientFacilityId: FAC_RECIPIENT,
          requestedById: USER_REQ,
          status,
        });
        expect.unreachable(`Expected 422 for status=${status}`);
      } catch (err) {
        expect(err).toBeInstanceOf(ApiFailure);
        expect((err as ApiFailure).status).toBe(422);
        expect((err as ApiFailure).code).toBe("INVALID_STATE_TRANSITION");
      }
    }
  });

  it("allows requester self-cancellation in PROPOSED and PENDING_APPROVAL, but requires FACILITY_MANAGER once RESERVED", () => {
    const requester = makePrincipal(
      "INVENTORY_OFFICER",
      [FAC_RECIPIENT],
      USER_REQ,
    );

    expect(() =>
      requireTransferPermission(requester, "cancel", {
        donorFacilityId: FAC_DONOR,
        recipientFacilityId: FAC_RECIPIENT,
        requestedById: USER_REQ,
        status: "PROPOSED",
      }),
    ).not.toThrow();

    expect(() =>
      requireTransferPermission(requester, "cancel", {
        donorFacilityId: FAC_DONOR,
        recipientFacilityId: FAC_RECIPIENT,
        requestedById: USER_REQ,
        status: "PENDING_APPROVAL",
      }),
    ).not.toThrow();

    expect(() =>
      requireTransferPermission(requester, "cancel", {
        donorFacilityId: FAC_DONOR,
        recipientFacilityId: FAC_RECIPIENT,
        requestedById: USER_REQ,
        status: "RESERVED",
      }),
    ).toThrow(ApiFailure);
  });
});

describe("Phase 5D Regression — Partial Receipts & Duplicate Operations", () => {
  it("tracks multi-step partial receipt accounting accurately and rejects negative, fractional, or over-accounted lines", () => {
    // 100 dispatched -> 40 good + 5 damaged + 5 discrepancy = 50 still in transit
    expect(
      inTransitQuantity({
        dispatchedQuantity: 100,
        receivedGoodQuantity: 40,
        receivedDamagedQuantity: 5,
        discrepancyQuantity: 5,
      }),
    ).toBe(50);

    // Final receipt closes out remaining 50 -> 0 in transit
    expect(
      inTransitQuantity({
        dispatchedQuantity: 100,
        receivedGoodQuantity: 90,
        receivedDamagedQuantity: 5,
        discrepancyQuantity: 5,
      }),
    ).toBe(0);

    // Fractional and over-accounted rejected
    expect(() =>
      inTransitQuantity({
        dispatchedQuantity: 100,
        receivedGoodQuantity: 50.5,
        receivedDamagedQuantity: 0,
        discrepancyQuantity: 0,
      }),
    ).toThrow();
    expect(() =>
      inTransitQuantity({
        dispatchedQuantity: 100,
        receivedGoodQuantity: 95,
        receivedDamagedQuantity: 6,
        discrepancyQuantity: 0,
      }),
    ).toThrow();
  });

  it("validates partial good+damaged transfer receipts and rejects zero-total or duplicate shipment lines", () => {
    // Partial receipt with all damaged (0 good, 15 damaged) is valid
    expect(
      transferReceiptSchema.safeParse({
        batchReceipts: [
          {
            transferLineBatchId: LINE_1,
            goodQuantity: 0,
            damagedQuantity: 15,
          },
        ],
        reason: "Cold-chain breach on arrival",
        idempotencyKey: "trf-rcpt-000001",
      }).success,
    ).toBe(true);

    // 0 good AND 0 damaged rejected
    expect(
      transferReceiptSchema.safeParse({
        batchReceipts: [
          {
            transferLineBatchId: LINE_1,
            goodQuantity: 0,
            damagedQuantity: 0,
          },
        ],
        reason: "Empty receipt",
        idempotencyKey: "trf-rcpt-000002",
      }).success,
    ).toBe(false);

    // Duplicate transferLineBatchId rejected
    expect(
      transferReceiptSchema.safeParse({
        batchReceipts: [
          { transferLineBatchId: LINE_1, goodQuantity: 10, damagedQuantity: 0 },
          { transferLineBatchId: LINE_1, goodQuantity: 5, damagedQuantity: 0 },
        ],
        reason: "Duplicate line",
        idempotencyKey: "trf-rcpt-000003",
      }).success,
    ).toBe(false);
  });

  it("enforces idempotencyKey length bounds (8..128) and rejects duplicate consumption batch allocations", () => {
    expect(idempotencyKeySchema.safeParse("1234567").success).toBe(false);
    expect(idempotencyKeySchema.safeParse("12345678").success).toBe(true);
    expect(idempotencyKeySchema.safeParse("a".repeat(128)).success).toBe(true);
    expect(idempotencyKeySchema.safeParse("a".repeat(129)).success).toBe(false);

    expect(
      consumptionSchema.safeParse({
        facilityId: FAC_RECIPIENT,
        medicineId: MED_1,
        date: "2026-12-07",
        allocations: [
          { batchId: LINE_1, quantity: 5 },
          { batchId: LINE_1, quantity: 5 },
        ],
        reason: "Duplicate batch consumption",
        idempotencyKey: "cons-dup-000001",
      }).success,
    ).toBe(false);
  });
});

describe("Phase 5D Regression — Full 6-Role RBAC & Scope Matrix", () => {
  it("enforces AUDITOR as strictly read-only across all inventory, transfer, and purchase order mutations", () => {
    const auditor = makePrincipal("AUDITOR", [FAC_DONOR, FAC_RECIPIENT]);

    expect(() => requireScope(auditor, FAC_DONOR)).not.toThrow();
    expect(() => requireScope(auditor, FAC_FOREIGN)).toThrow(ApiFailure);
    expect(() => requireAdmin(auditor)).toThrow(ApiFailure);
    expect(() => requireInventoryWrite(auditor, FAC_DONOR)).toThrow(ApiFailure);

    for (const action of [
      "propose",
      "submit",
      "approve",
      "reject",
      "dispatch",
      "receive",
      "cancel",
      "close-exception",
    ] as const) {
      expect(() =>
        requireTransferPermission(auditor, action, {
          donorFacilityId: FAC_DONOR,
          recipientFacilityId: FAC_RECIPIENT,
          requestedById: USER_REQ,
          status: "PROPOSED",
        }),
      ).toThrow(ApiFailure);
    }

    for (const poAction of ["create", "submit", "approve", "receive"] as const) {
      expect(() =>
        requirePurchaseOrderPermission(auditor, poAction, FAC_DONOR, USER_REQ),
      ).toThrow(ApiFailure);
    }
  });

  it("enforces donor vs recipient scope for dispatch/receive and fails closed when PO approver createdById is missing", () => {
    const donorLogistics = makePrincipal("LOGISTICS_COORDINATOR", [FAC_DONOR]);
    const recLogistics = makePrincipal("LOGISTICS_COORDINATOR", [FAC_RECIPIENT]);
    const transfer = {
      donorFacilityId: FAC_DONOR,
      recipientFacilityId: FAC_RECIPIENT,
      requestedById: USER_REQ,
      status: "RESERVED" as TransferStatus,
    };

    expect(() =>
      requireTransferPermission(donorLogistics, "dispatch", transfer),
    ).not.toThrow();
    expect(() =>
      requireTransferPermission(recLogistics, "dispatch", transfer),
    ).toThrow(ApiFailure);

    expect(() =>
      requireTransferPermission(recLogistics, "receive", transfer),
    ).not.toThrow();
    expect(() =>
      requireTransferPermission(donorLogistics, "receive", transfer),
    ).toThrow(ApiFailure);

    // Missing createdById on PO approve fails closed (403)
    const fm = makePrincipal("FACILITY_MANAGER", [FAC_DONOR]);
    expect(() =>
      requirePurchaseOrderPermission(fm, "approve", FAC_DONOR, undefined),
    ).toThrow(ApiFailure);
  });
});

describe("Phase 5D Regression — Domain Purity & Non-Mutation Isolation", () => {
  it("never mutates deep-frozen input fixtures across forecasting, expiry/FEFO, and emergency engines", () => {
    const forecastInput = deepFreeze({
      facilityId: FAC_RECIPIENT,
      medicineId: MED_1,
      usableAvailableQuantity: 60,
      asOf: "2026-12-07T08:00:00.000Z",
      consumptionHistory: [
        { date: "2026-12-01", quantityConsumed: 10 },
        { date: "2026-12-02", quantityConsumed: 12 },
        { date: "2026-12-03", quantityConsumed: 11 },
      ],
      incomingSupplies: [
        {
          referenceId: "PO-1",
          sourceType: "PURCHASE_ORDER" as const,
          quantity: 50,
          expectedArrivalAt: "2026-12-10T08:00:00.000Z",
          isConfirmed: true,
        },
      ],
    });
    const forecastBefore = JSON.stringify(forecastInput);
    const forecastOut = runForecastAndStockoutEngine(forecastInput);
    expect(forecastOut.usableAvailableQuantity).toBe(60);
    expect(JSON.stringify(forecastInput)).toBe(forecastBefore);

    const expiryInput = deepFreeze({
      asOfFacilityDate: "2026-12-07",
      dailyConsumptionRate: 10,
      batches: [
        {
          id: LINE_1,
          facilityId: FAC_RECIPIENT,
          medicineId: MED_1,
          batchNumber: "ISO-B1",
          expiryDate: "2026-12-20",
          qualityStatus: "RELEASED",
          physicalQuantity: 50,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
          usableAvailableQuantity: 50,
        },
      ],
    });
    const expiryBefore = JSON.stringify(expiryInput);
    const expiryOut = analyzeExpiryIntelligence(expiryInput);
    const fefoOut = allocateBatchesFEFO({
      asOfFacilityDate: expiryInput.asOfFacilityDate,
      batches: expiryInput.batches,
      requestedQuantity: 25,
    });
    expect(expiryOut.summary.totalUsableQuantity).toBe(50);
    expect(fefoOut.totalAllocatedQuantity).toBe(25);
    expect(JSON.stringify(expiryInput)).toBe(expiryBefore);

    const emergencyInput = deepFreeze({
      itemId: "iso-em-1",
      facilityId: FAC_RECIPIENT,
      medicineId: MED_1,
      asOf: "2026-12-07T08:00:00.000Z",
      predictedStockoutAt: "2026-12-09T08:00:00.000Z",
      stockoutPredictionProvenance: "ESTIMATED" as const,
      criticalityConfig: {
        criticality: "CRITICAL" as const,
        provenance: "VERIFIED" as const,
      },
      demandSurge: {
        baselineDailyUsage: 10,
        recentDailyUsage: 20,
        provenance: "ESTIMATED" as const,
      },
      facilityServiceDependency: {
        serviceDependencyScore: 0.9,
        hasTherapeuticSubstitute: false,
        provenance: "VERIFIED" as const,
      },
      projectedAvailableStock: 20,
      stockProvenance: "VERIFIED" as const,
      expectedReplenishment: [],
      requiredDeliveryDeadlineAt: null,
      deadlineProvenance: "ESTIMATED" as const,
    });
    const emergencyBefore = JSON.stringify(emergencyInput);
    const emergencyOut = evaluateEmergencyPriority(emergencyInput);
    expect(emergencyOut.eligibilityAndSafety.urgencyTier).toBe(
      "CRITICAL_IMMINENT",
    );
    expect(JSON.stringify(emergencyInput)).toBe(emergencyBefore);
  });
});
