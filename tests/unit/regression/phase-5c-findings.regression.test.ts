/**
 * Phase 5D Regression Tests — Phase 5C Audit Findings.
 *
 * Each test asserts the REQUIRED, specification-compliant behavior for a known
 * Phase 5C defect in commit 4e1425133f7ddf4bbd775cab87b62b6f11355bd6:
 *   1. Reservation extension beyond `requiredBy` and batch shelf-life limits
 *      (`src/server/services/transfers.ts`).
 *   2. `AUDITOR` role persisting simulation records
 *      (`src/server/services/simulations.ts`).
 *   3. Incorrect redistribution `operationsAvailable` / stale Phase 4 status
 *      metadata (`src/server/services/redistribution.ts`).
 *
 * Expected outcome against unpatched commit 4e142513: FAIL (exposing each defect).
 * Expected outcome once Phase 5C fixes are merged: PASS.
 */

import { describe, expect, it, vi } from "vitest";
vi.mock("@/generated/prisma/client", () => ({
  Prisma: {
    TransactionIsolationLevel: {
      Serializable: "Serializable",
      ReadCommitted: "ReadCommitted",
    },
    PrismaClientKnownRequestError: class PrismaClientKnownRequestError extends Error {
      code = "P2002";
    },
  },
}));
import type { Principal } from "@/contracts/auth";
import { ApiFailure } from "@/server/api/errors";
import { transitionTransfer } from "@/server/services/transfers";
import { executeSimulation } from "@/server/services/simulations";
import {
  loadRedistribution,
  revalidateRecommendation,
} from "@/server/services/redistribution";
import type { ServiceContext } from "@/server/services/context";

const AS_OF = new Date("2026-12-07T08:00:00.000Z");

const FAC_DONOR = "51000000-0000-4000-8000-000000000001";
const FAC_RECIPIENT = "51000000-0000-4000-8000-000000000002";
const MED_1 = "52000000-0000-4000-8000-000000000001";
const TRANSFER_ID = "53000000-0000-4000-8000-000000000001";
const BATCH_ID = "54000000-0000-4000-8000-000000000001";
const USER_FM = "55000000-0000-4000-8000-000000000001";
const USER_REQ = "55000000-0000-4000-8000-000000000002";
const USER_AUDITOR = "55000000-0000-4000-8000-000000000003";

function makeActor(
  id: string,
  roles: Principal["roles"],
  facilityIds: string[],
): Principal {
  return {
    id,
    roles,
    facilityIds,
  };
}

function makeExtendReservationContext(params: {
  requiredBy: Date | null;
  reservationExpiresAt: Date;
  batchExpirySnapshot: Date;
}) {
  const transferRow = {
    id: TRANSFER_ID,
    code: "TRF-5C-001",
    donorFacilityId: FAC_DONOR,
    recipientFacilityId: FAC_RECIPIENT,
    medicineId: MED_1,
    recommendationId: null,
    status: "RESERVED",
    proposedQuantity: 50,
    approvedQuantity: 50,
    dispatchedQuantity: null,
    receivedQuantity: 0,
    requiredBy: params.requiredBy,
    estimatedArrivalAt: null,
    reservationExpiresAt: params.reservationExpiresAt,
    requestedById: USER_REQ,
    approvedById: USER_FM,
    dispatchedById: null,
    version: 2,
    createdAt: AS_OF,
    updatedAt: AS_OF,
    donorFacility: {
      id: FAC_DONOR,
      code: "DON",
      name: "Donor",
      timezone: "UTC",
      status: "ACTIVE",
    },
    recipientFacility: {
      id: FAC_RECIPIENT,
      code: "REC",
      name: "Recipient",
      timezone: "UTC",
      status: "ACTIVE",
    },
    medicine: {
      id: MED_1,
      canonicalCode: "MED-1",
      displayName: "Medicine 1",
      active: true,
    },
    transferLineBatch_transfer: [
      {
        id: "56000000-0000-4000-8000-000000000001",
        transferId: TRANSFER_ID,
        donorBatchId: BATCH_ID,
        recipientBatchId: null,
        batchNumberSnapshot: "BN-SHORT-LIFE",
        batchExpirySnapshot: params.batchExpirySnapshot,
        allocatedQuantity: 50,
        dispatchedQuantity: 0,
        receivedGoodQuantity: 0,
        receivedDamagedQuantity: 0,
        discrepancyQuantity: 0,
      },
    ],
    transferEvent_transfer: [],
  };

  const transferUpdateSpy = vi.fn().mockResolvedValue(transferRow);

  const tx = {
    $queryRaw: vi.fn().mockResolvedValue([{ id: TRANSFER_ID }]),
    idempotencyRecord: {
      findUnique: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue({ id: "idem-1" }),
      update: vi.fn().mockResolvedValue({ id: "idem-1" }),
    },
    transfer: {
      findUnique: vi.fn().mockResolvedValue(transferRow),
      updateMany: transferUpdateSpy,
      update: transferUpdateSpy,
    },
    transferEvent: {
      create: vi.fn().mockResolvedValue({ id: "te-1" }),
    },
    transferAuditEvent: {
      create: vi.fn().mockResolvedValue({ id: "tae-1" }),
    },
    auditEvent: {
      create: vi.fn().mockResolvedValue({ id: "ae-1" }),
    },
  };

  const db = {
    transfer: {
      findUnique: vi.fn().mockResolvedValue({
        id: TRANSFER_ID,
        donorFacilityId: FAC_DONOR,
        recipientFacilityId: FAC_RECIPIENT,
      }),
    },
    $transaction: vi.fn(async (cb: (t: typeof tx) => Promise<unknown>) =>
      cb(tx),
    ),
  };

  const ctx = {
    db,
    actor: makeActor(USER_FM, ["FACILITY_MANAGER"], [FAC_DONOR]),
    clock: { now: () => AS_OF },
    requestId: "req-5c-extend-test",
  } as unknown as ServiceContext;

  return { ctx, transferUpdateSpy };
}

describe("Phase 5C Finding 1 — Reservation extension beyond requiredBy and batch shelf-life limits", () => {
  it("rejects extending reservationExpiresAt past transfer.requiredBy", async () => {
    const { ctx, transferUpdateSpy } = makeExtendReservationContext({
      requiredBy: new Date("2026-12-10T08:00:00.000Z"),
      reservationExpiresAt: new Date("2026-12-09T08:00:00.000Z"),
      batchExpirySnapshot: new Date("2027-06-30T00:00:00.000Z"),
    });

    await expect(
      transitionTransfer(ctx, TRANSFER_ID, "extend-reservation", {
        reservationExpiresAt: "2026-12-15T08:00:00.000Z", // 5 days AFTER requiredBy
        reason: "Attempt to extend past requiredBy deadline",
        idempotencyKey: "ext-past-reqby-0001",
      }),
    ).rejects.toMatchObject({ status: 422 });

    expect(transferUpdateSpy).not.toHaveBeenCalled();
  });

  it("rejects extending reservationExpiresAt past reserved batch expiry / shelf-life limit", async () => {
    const { ctx, transferUpdateSpy } = makeExtendReservationContext({
      requiredBy: null,
      reservationExpiresAt: new Date("2026-12-09T08:00:00.000Z"),
      batchExpirySnapshot: new Date("2026-12-12T00:00:00.000Z"),
    });

    await expect(
      transitionTransfer(ctx, TRANSFER_ID, "extend-reservation", {
        reservationExpiresAt: "2026-12-20T08:00:00.000Z", // 8 days AFTER batch expires!
        reason: "Attempt to extend past batch expiry date",
        idempotencyKey: "ext-past-batch-0001",
      }),
    ).rejects.toMatchObject({ status: 422 });

    expect(transferUpdateSpy).not.toHaveBeenCalled();
  });
});

describe("Phase 5C Finding 2 — AUDITOR role persisting simulation records", () => {
  it("forbids read-only AUDITOR from persisting SimulationRun records via executeSimulation", async () => {
    const createSpy = vi.fn().mockResolvedValue({
      id: "59000000-0000-4000-8000-000000000001",
      name: "Auditor Simulation Attempt",
      scenarioType: "DEMAND_INCREASE",
      createdById: USER_AUDITOR,
      createdAt: AS_OF,
    });

    const snapshotTx = {
      facility: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: FAC_RECIPIENT,
            code: "REC",
            name: "Recipient",
            type: "HOSPITAL",
            status: "ACTIVE",
            latitude: 26.9,
            longitude: 75.8,
            address: "Jaipur",
            storageCapabilities: ["AMBIENT"],
            timezone: "UTC",
          },
        ]),
      },
      medicine: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: MED_1,
            canonicalCode: "PARA-500",
            genericName: "Paracetamol",
            displayName: "Paracetamol 500mg",
            strength: "500mg",
            dosageForm: "TABLET",
            unitOfMeasure: "TABLET",
            category: "ANALGESIC",
            configuredCriticality: "NORMAL",
            storageRequirements: ["AMBIENT"],
            active: true,
          },
        ]),
      },
      medicineBatch: { findMany: vi.fn().mockResolvedValue([]) },
      consumptionRecord: { findMany: vi.fn().mockResolvedValue([]) },
      stockPolicy: { findMany: vi.fn().mockResolvedValue([]) },
      purchaseOrder: { findMany: vi.fn().mockResolvedValue([]) },
      purchaseOrderLine: { findMany: vi.fn().mockResolvedValue([]) },
      transfer: { findMany: vi.fn().mockResolvedValue([]) },
      transferLineBatch: { findMany: vi.fn().mockResolvedValue([]) },
      routeCache: { findMany: vi.fn().mockResolvedValue([]) },
      supplierMedicine: { findMany: vi.fn().mockResolvedValue([]) },
      transportPricingProfile: { findFirst: vi.fn().mockResolvedValue(null) },
    };

    const db = {
      $transaction: vi.fn(async (cb: (t: typeof snapshotTx) => Promise<unknown>) =>
        cb(snapshotTx),
      ),
      simulationRun: {
        create: createSpy,
      },
    };

    const auditorCtx = {
      db,
      actor: makeActor(USER_AUDITOR, ["AUDITOR"], [FAC_RECIPIENT]),
      clock: { now: () => AS_OF },
      requestId: "req-5c-auditor-sim",
    } as unknown as ServiceContext;

    await expect(
      executeSimulation(auditorCtx, {
        name: "Auditor Simulation Attempt",
        facilityId: FAC_RECIPIENT,
        scenarios: [{ type: "DEMAND_INCREASE", multiplier: 1.5 }],
      }),
    ).rejects.toThrow(ApiFailure);

    expect(createSpy).not.toHaveBeenCalled();
  });
});

describe("Phase 5C Finding 3 — Incorrect redistribution operation availability metadata", () => {
  function makeRedistributionTxMock() {
    const facilityDonor = {
      id: FAC_DONOR,
      code: "DON",
      name: "Donor Depot",
      type: "DEPOT",
      status: "ACTIVE",
      latitude: 26.4499,
      longitude: 74.6399,
      address: "Ajmer",
      storageCapabilities: ["AMBIENT"],
      timezone: "UTC",
    };
    const facilityRec = {
      id: FAC_RECIPIENT,
      code: "REC",
      name: "Recipient Hospital",
      type: "HOSPITAL",
      status: "ACTIVE",
      latitude: 26.9124,
      longitude: 75.7873,
      address: "Jaipur",
      storageCapabilities: ["AMBIENT"],
      timezone: "UTC",
    };
    const medicine = {
      id: MED_1,
      canonicalCode: "PARA-500",
      genericName: "Paracetamol",
      displayName: "Paracetamol 500mg",
      strength: "500mg",
      dosageForm: "TABLET",
      unitOfMeasure: "TABLET",
      category: "ANALGESIC",
      configuredCriticality: "CRITICAL",
      storageRequirements: ["AMBIENT"],
      active: true,
    };

    const consumptionRows = Array.from({ length: 14 }, (_, i) => ({
      facilityId: FAC_RECIPIENT,
      medicineId: MED_1,
      consumedOn: new Date(Date.parse("2026-11-23T00:00:00.000Z") + i * 86_400_000),
      quantity: 20,
    }));
    const donorConsumptionRows = Array.from({ length: 14 }, (_, i) => ({
      facilityId: FAC_DONOR,
      medicineId: MED_1,
      consumedOn: new Date(Date.parse("2026-11-23T00:00:00.000Z") + i * 86_400_000),
      quantity: 5,
    }));

    const tx = {
      facility: {
        findMany: vi.fn().mockResolvedValue([facilityDonor, facilityRec]),
      },
      medicine: {
        findMany: vi.fn().mockResolvedValue([medicine]),
      },
      stockPolicy: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: "pol-rec",
            facilityId: FAC_RECIPIENT,
            medicineId: MED_1,
            safetyStockQuantity: 60,
            reviewPeriodDays: 7,
            forecastHorizonDays: 14,
            donorReviewPeriodDays: 7,
            criticalityOverride: null,
            minRemainingShelfLifeDays: 30,
            deliverySafetyBufferMinutes: 120,
            serviceDependencyScore: 0.9,
          },
          {
            id: "pol-don",
            facilityId: FAC_DONOR,
            medicineId: MED_1,
            safetyStockQuantity: 40,
            reviewPeriodDays: 7,
            forecastHorizonDays: 14,
            donorReviewPeriodDays: 7,
            criticalityOverride: null,
            minRemainingShelfLifeDays: 30,
            deliverySafetyBufferMinutes: 120,
            serviceDependencyScore: 0.3,
          },
        ]),
      },
      medicineBatch: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: "b-rec",
            facilityId: FAC_RECIPIENT,
            medicineId: MED_1,
            batchNumber: "REC-B1",
            expiryDate: new Date("2027-06-30T00:00:00.000Z"),
            receivedAt: new Date("2026-11-01T00:00:00.000Z"),
            qualityStatus: "RELEASED",
            physicalQuantity: 30,
            reservedQuantity: 0,
            quarantinedQuantity: 0,
            expiredQuantity: 0,
          },
          {
            id: "b-don",
            facilityId: FAC_DONOR,
            medicineId: MED_1,
            batchNumber: "DON-B1",
            expiryDate: new Date("2027-06-30T00:00:00.000Z"),
            receivedAt: new Date("2026-11-01T00:00:00.000Z"),
            qualityStatus: "RELEASED",
            physicalQuantity: 400,
            reservedQuantity: 0,
            quarantinedQuantity: 0,
            expiredQuantity: 0,
          },
        ]),
      },
      consumptionRecord: {
        findMany: vi
          .fn()
          .mockResolvedValue([...consumptionRows, ...donorConsumptionRows]),
      },
      purchaseOrder: { findMany: vi.fn().mockResolvedValue([]) },
      purchaseOrderLine: { findMany: vi.fn().mockResolvedValue([]) },
      transfer: { findMany: vi.fn().mockResolvedValue([]) },
      transferLineBatch: { findMany: vi.fn().mockResolvedValue([]) },
      routeCache: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: "rt-1",
            originFacilityId: FAC_DONOR,
            destinationFacilityId: FAC_RECIPIENT,
            provider: "OSRM",
            distanceMeters: 135_000,
            durationSeconds: 7_200,
            retrievedAt: AS_OF,
            expiresAt: new Date("2026-12-08T08:00:00.000Z"),
            routeGeometry: null,
          },
        ]),
      },
      transportPricingProfile: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: "prof-1",
            name: "Standard Van",
            currency: "INR",
            fixedVehicleMinor: 100_000,
            ratePerKmMinor: 2_000,
            handlingCostMinor: 20_000,
            specialHandlingMinor: 0,
            coldChainCostMinor: 30_000,
            supportsColdChain: false,
            maxUnitsPerTrip: 300,
            maxColdChainTransitMinutes: 360,
            source: "CONFIGURED_SIMULATION",
          },
        ]),
      },
      recommendation: {
        findMany: vi.fn().mockResolvedValue([]),
        findUnique: vi.fn().mockResolvedValue(null),
      },
      supplierMedicine: { findMany: vi.fn().mockResolvedValue([]) },
    };

    const db = {
      ...tx,
      $transaction: vi.fn(async (cb: (t: typeof tx) => Promise<unknown>) =>
        cb(tx),
      ),
    };

    const ctx = {
      db,
      actor: makeActor(USER_FM, ["PLATFORM_ADMIN"], []),
      clock: { now: () => AS_OF },
      requestId: "req-5c-redist",
    } as unknown as ServiceContext;

    return { ctx, tx };
  }

  it("reports operationsAvailable: true and non-stale endpointStatusNote in loadRedistribution once Phase 4 transfers exist", async () => {
    const { ctx } = makeRedistributionTxMock();

    const response = await loadRedistribution(ctx, {
      facilityId: FAC_RECIPIENT,
      medicineId: MED_1,
    });

    expect(response.recommendations.length).toBeGreaterThan(0);
    expect(response.recommendations[0].operationsAvailable).toBe(true);
    expect(response.endpointStatusNote).not.toMatch(/await Phase 4/i);
  });

  it("reports operationsAvailable: true in revalidateRecommendation", async () => {
    const { ctx } = makeRedistributionTxMock();

    const list = await loadRedistribution(ctx, {
      facilityId: FAC_RECIPIENT,
      medicineId: MED_1,
    });
    const recId = list.recommendations[0].recommendation.id;

    const revalidated = await revalidateRecommendation(ctx, recId, {
      donorFacilityId: FAC_DONOR,
      proposedQuantity: 50,
    });

    expect(revalidated.eligible).toBe(true);
    expect(revalidated.operationsAvailable).toBe(true);
  });
});
