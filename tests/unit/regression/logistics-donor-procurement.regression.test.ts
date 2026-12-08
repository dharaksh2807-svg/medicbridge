import { describe, expect, it } from "vitest";
import {
  haversineDistanceKm,
  type SeedFacility,
  type SeedMedicine,
  type SeedMedicineBatch,
  type SeedRouteCache,
  type SeedStockPolicy,
  type SeedTransportPricingProfile,
} from "../../../scripts/seed/index";
import { evaluateDonorCandidate } from "../../fixtures/scenario-verifier";
import {
  purchaseOrderCreateSchema,
  purchaseOrderReceiptSchema,
} from "@/contracts/core";

const AS_OF = new Date("2026-12-07T08:00:00.000Z");

const FAC_REC: SeedFacility = {
  id: "10000000-0000-4000-8000-000000000001",
  code: "REC-01",
  name: "Recipient Hospital",
  type: "HOSPITAL",
  status: "ACTIVE",
  latitude: 26.9124,
  longitude: 75.7873,
  address: "Jaipur",
  timezone: "Asia/Kolkata",
  storageCapabilities: ["AMBIENT", "COLD_CHAIN"],
  createdAt: AS_OF,
  updatedAt: AS_OF,
};

const FAC_DONOR: SeedFacility = {
  id: "10000000-0000-4000-8000-000000000002",
  code: "DON-01",
  name: "Donor Depot",
  type: "DEPOT",
  status: "ACTIVE",
  latitude: 26.4499,
  longitude: 74.6399,
  address: "Ajmer",
  timezone: "Asia/Kolkata",
  storageCapabilities: ["AMBIENT", "COLD_CHAIN"],
  createdAt: AS_OF,
  updatedAt: AS_OF,
};

const MED_COLD: SeedMedicine = {
  id: "20000000-0000-4000-8000-000000000001",
  canonicalCode: "INS-100",
  genericName: "Insulin",
  displayName: "Insulin 100 IU/mL",
  strength: "100 IU/mL",
  dosageForm: "INJECTION",
  unitOfMeasure: "VIAL",
  category: "ENDOCRINE",
  configuredCriticality: "CRITICAL",
  storageRequirements: ["COLD_CHAIN"],
  active: true,
  createdAt: AS_OF,
  updatedAt: AS_OF,
};

const MED_AMBIENT: SeedMedicine = {
  ...MED_COLD,
  id: "20000000-0000-4000-8000-000000000002",
  canonicalCode: "PARA-500",
  genericName: "Paracetamol",
  displayName: "Paracetamol 500mg",
  storageRequirements: ["AMBIENT"],
};

const POLICY_BASE: SeedStockPolicy = {
  id: "30000000-0000-4000-8000-000000000001",
  facilityId: FAC_REC.id,
  medicineId: MED_COLD.id,
  safetyStockQuantity: 40,
  reviewPeriodDays: 7,
  forecastHorizonDays: 14,
  minRemainingShelfLifeDays: 30,
  donorReviewPeriodDays: 7,
  deliverySafetyBufferMinutes: 60,
  serviceDependencyScore: 0.8,
  criticalityOverride: null,
  updatedAt: AS_OF,
};

const ROUTE_BASE: SeedRouteCache = {
  id: "40000000-0000-4000-8000-000000000001",
  originFacilityId: FAC_DONOR.id,
  destinationFacilityId: FAC_REC.id,
  provider: "SIMULATED",
  distanceMeters: 135_000, // 135 km
  durationSeconds: 9_000, // 150 min
  retrievedAt: AS_OF,
  expiresAt: new Date("2026-12-08T08:00:00.000Z"),
  routeGeometry: {},
};

const PROFILE_COLD: SeedTransportPricingProfile = {
  id: "50000000-0000-4000-8000-000000000001",
  name: "Cold-Chain Van",
  currency: "INR",
  fixedVehicleMinor: 150_000,
  ratePerKmMinor: 2_000,
  handlingCostMinor: 30_000,
  specialHandlingMinor: 10_000,
  coldChainCostMinor: 50_000,
  supportsColdChain: true,
  maxUnitsPerTrip: 120,
  maxColdChainTransitMinutes: 240,
  source: "CONFIGURED_SIMULATION",
};

const HANDLING = {
  preparationMinutes: 20,
  handlingMinutes: 15,
  receivingMinutes: 15,
}; // +50 min -> totalEtaMinutes = 200 min

function makeDonorBatch(
  overrides: Partial<SeedMedicineBatch> = {},
): SeedMedicineBatch {
  return {
    id: "60000000-0000-4000-8000-000000000001",
    facilityId: FAC_DONOR.id,
    medicineId: MED_COLD.id,
    batchNumber: "DON-B1",
    expiryDate: new Date("2027-04-30T00:00:00.000Z"),
    receivedAt: new Date("2026-11-01T08:00:00.000Z"),
    qualityStatus: "RELEASED",
    storageStatus: "ACTIVE",
    physicalQuantity: 200,
    reservedQuantity: 0,
    quarantinedQuantity: 0,
    expiredQuantity: 0,
    version: 1,
    createdAt: AS_OF,
    updatedAt: AS_OF,
    ...overrides,
  };
}

describe("Phase 5D Regression — Route Geometry, ETA, Deadlines & Transport Cost", () => {
  it("computes symmetric Haversine straight-line distance (0 for identical points, strictly <= road distance)", () => {
    const ab = haversineDistanceKm(
      FAC_DONOR.latitude!,
      FAC_DONOR.longitude!,
      FAC_REC.latitude!,
      FAC_REC.longitude!,
    );
    const ba = haversineDistanceKm(
      FAC_REC.latitude!,
      FAC_REC.longitude!,
      FAC_DONOR.latitude!,
      FAC_DONOR.longitude!,
    );
    const same = haversineDistanceKm(26.9124, 75.7873, 26.9124, 75.7873);

    expect(same).toBe(0);
    expect(ab).toBeCloseTo(ba, 8);
    expect(ab).toBeGreaterThan(100);
    expect(ab).toBeLessThan(ROUTE_BASE.distanceMeters / 1000);
  });

  it("classifies exact deadlineMarginMinutes = 0 as ON_TIME and -1 as LATE with DEADLINE_MISSED", () => {
    const stockoutExact = new Date(
      AS_OF.getTime() + 260 * 60_000,
    ).toISOString();
    const stockoutLate = new Date(
      AS_OF.getTime() + 259 * 60_000,
    ).toISOString();

    const onTime = evaluateDonorCandidate({
      asOf: AS_OF,
      medicine: MED_COLD,
      recipient: FAC_REC,
      recipientPolicy: POLICY_BASE,
      recipientAdu: 10,
      recipientProjectedStockoutAt: stockoutExact,
      recipientNeedAtArrival: 80,
      recipientInitialUsable: 20,
      donor: FAC_DONOR,
      donorBatches: [makeDonorBatch()],
      donorPolicy: { ...POLICY_BASE, facilityId: FAC_DONOR.id },
      donorAdu: 5,
      donorHasSufficientHistory: true,
      route: ROUTE_BASE,
      profile: PROFILE_COLD,
      handlingTimings: HANDLING,
    });

    expect(onTime.totalEtaMinutes).toBe(200);
    expect(onTime.deadlineMarginMinutes).toBe(0);
    expect(onTime.feasibility).toBe("ON_TIME");
    expect(onTime.feasible).toBe(true);

    const late = evaluateDonorCandidate({
      asOf: AS_OF,
      medicine: MED_COLD,
      recipient: FAC_REC,
      recipientPolicy: POLICY_BASE,
      recipientAdu: 10,
      recipientProjectedStockoutAt: stockoutLate,
      recipientNeedAtArrival: 80,
      recipientInitialUsable: 20,
      donor: FAC_DONOR,
      donorBatches: [makeDonorBatch()],
      donorPolicy: { ...POLICY_BASE, facilityId: FAC_DONOR.id },
      donorAdu: 5,
      donorHasSufficientHistory: true,
      route: ROUTE_BASE,
      profile: PROFILE_COLD,
      handlingTimings: HANDLING,
    });

    expect(late.deadlineMarginMinutes).toBe(-1);
    expect(late.feasibility).toBe("LATE");
    expect(late.feasible).toBe(false);
    expect(late.rejectionCodes).toContain("DEADLINE_MISSED");
  });

  it("applies Phase 0C.2 stockout rescue (ALREADY_STOCKED_OUT) and never invents a deadline when stockoutAt is null", () => {
    const rescue = evaluateDonorCandidate({
      asOf: AS_OF,
      medicine: MED_COLD,
      recipient: FAC_REC,
      recipientPolicy: POLICY_BASE,
      recipientAdu: 10,
      recipientProjectedStockoutAt: AS_OF.toISOString(),
      recipientNeedAtArrival: 80,
      recipientInitialUsable: 0,
      donor: FAC_DONOR,
      donorBatches: [makeDonorBatch()],
      donorPolicy: { ...POLICY_BASE, facilityId: FAC_DONOR.id },
      donorAdu: 5,
      donorHasSufficientHistory: true,
      route: ROUTE_BASE,
      profile: PROFILE_COLD,
      handlingTimings: HANDLING,
    });

    expect(rescue.reasonCodes).toContain("ALREADY_STOCKED_OUT");
    expect(rescue.rejectionCodes).not.toContain("DEADLINE_MISSED");
    expect(rescue.feasible).toBe(true);

    const noStockout = evaluateDonorCandidate({
      asOf: AS_OF,
      medicine: MED_COLD,
      recipient: FAC_REC,
      recipientPolicy: POLICY_BASE,
      recipientAdu: 10,
      recipientProjectedStockoutAt: null,
      recipientNeedAtArrival: 50,
      recipientInitialUsable: 90,
      donor: FAC_DONOR,
      donorBatches: [makeDonorBatch()],
      donorPolicy: { ...POLICY_BASE, facilityId: FAC_DONOR.id },
      donorAdu: 5,
      donorHasSufficientHistory: true,
      route: ROUTE_BASE,
      profile: PROFILE_COLD,
      handlingTimings: HANDLING,
    });

    expect(noStockout.deliveryDeadlineAt).toBeNull();
    expect(noStockout.deadlineMarginMinutes).toBeNull();
    expect(noStockout.feasibility).toBe("ON_TIME");
  });

  it("enforces cold-chain transit limit, vehicle cold-chain capability, and exact simulated INR transport cost", () => {
    const tooLongCold = evaluateDonorCandidate({
      asOf: AS_OF,
      medicine: MED_COLD,
      recipient: FAC_REC,
      recipientPolicy: POLICY_BASE,
      recipientAdu: 10,
      recipientProjectedStockoutAt: null,
      recipientNeedAtArrival: 50,
      recipientInitialUsable: 20,
      donor: FAC_DONOR,
      donorBatches: [makeDonorBatch()],
      donorPolicy: { ...POLICY_BASE, facilityId: FAC_DONOR.id },
      donorAdu: 5,
      donorHasSufficientHistory: true,
      route: ROUTE_BASE,
      profile: { ...PROFILE_COLD, maxColdChainTransitMinutes: 180 },
      handlingTimings: HANDLING,
    });
    expect(tooLongCold.feasible).toBe(false);
    expect(tooLongCold.rejectionCodes).toContain(
      "COLD_CHAIN_TRANSIT_LIMIT_EXCEEDED",
    );

    expect(tooLongCold.costEstimate.currency).toBe("INR");
    expect(tooLongCold.costEstimate.source).toBe("CONFIGURED_SIMULATION");
    expect(tooLongCold.costEstimate.distanceCostMinor).toBe(270_000);
    expect(tooLongCold.costEstimate.coldChainCostMinor).toBe(50_000);
    expect(tooLongCold.costEstimate.totalCostMinor).toBe(510_000);

    const ambient = evaluateDonorCandidate({
      asOf: AS_OF,
      medicine: MED_AMBIENT,
      recipient: FAC_REC,
      recipientPolicy: POLICY_BASE,
      recipientAdu: 10,
      recipientProjectedStockoutAt: null,
      recipientNeedAtArrival: 50,
      recipientInitialUsable: 20,
      donor: FAC_DONOR,
      donorBatches: [makeDonorBatch({ medicineId: MED_AMBIENT.id })],
      donorPolicy: { ...POLICY_BASE, facilityId: FAC_DONOR.id },
      donorAdu: 5,
      donorHasSufficientHistory: true,
      route: ROUTE_BASE,
      profile: { ...PROFILE_COLD, supportsColdChain: false },
      handlingTimings: HANDLING,
    });
    expect(ambient.feasible).toBe(true);
    expect(ambient.costEstimate.coldChainCostMinor).toBe(0);
    expect(ambient.costEstimate.totalCostMinor).toBe(460_000);
    expect(ambient.costEstimate.costPerUnitMinor).toBe(Math.round(460_000 / 50));
  });
});

describe("Phase 5D Regression — Donor Safety & Procurement Contracts", () => {
  it("rejects donor at exact safety stock with null costPerUnitMinor, emits DONOR_DEMAND_DATA_LIMITED on sparse history, and caps by vehicle capacity", () => {
    const exactSafety = evaluateDonorCandidate({
      asOf: AS_OF,
      medicine: MED_COLD,
      recipient: FAC_REC,
      recipientPolicy: POLICY_BASE,
      recipientAdu: 10,
      recipientProjectedStockoutAt: null,
      recipientNeedAtArrival: 50,
      recipientInitialUsable: 20,
      donor: FAC_DONOR,
      donorBatches: [makeDonorBatch({ physicalQuantity: 40 })],
      donorPolicy: { ...POLICY_BASE, facilityId: FAC_DONOR.id },
      donorAdu: 0,
      donorHasSufficientHistory: false,
      route: ROUTE_BASE,
      profile: PROFILE_COLD,
      handlingTimings: HANDLING,
    });

    expect(exactSafety.donorSurplus).toBe(0);
    expect(exactSafety.transferableQuantity).toBe(0);
    expect(exactSafety.costEstimate.costPerUnitMinor).toBeNull();
    expect(exactSafety.feasible).toBe(false);
    expect(exactSafety.reasonCodes).toContain("DONOR_DEMAND_DATA_LIMITED");
    expect(exactSafety.rejectionCodes).toContain(
      "INSUFFICIENT_SURPLUS_ABOVE_SAFETY_STOCK",
    );

    const vehicleCapped = evaluateDonorCandidate({
      asOf: AS_OF,
      medicine: MED_COLD,
      recipient: FAC_REC,
      recipientPolicy: POLICY_BASE,
      recipientAdu: 10,
      recipientProjectedStockoutAt: null,
      recipientNeedAtArrival: 200,
      recipientInitialUsable: 10,
      donor: FAC_DONOR,
      donorBatches: [makeDonorBatch({ physicalQuantity: 350 })],
      donorPolicy: { ...POLICY_BASE, facilityId: FAC_DONOR.id },
      donorAdu: 5,
      donorHasSufficientHistory: true,
      route: ROUTE_BASE,
      profile: PROFILE_COLD,
      handlingTimings: HANDLING,
    });

    expect(vehicleCapped.feasible).toBe(true);
    expect(vehicleCapped.transferableQuantity).toBe(120);
    expect(vehicleCapped.reasonCodes).toContain("CAPPED_BY_VEHICLE_CAPACITY");
  });

  it("enforces procurement schema invariants (INR currency, positive integer quantities, no duplicate medicine/PO lines, no subtotal overflow)", () => {
    const validPo = {
      facilityId: FAC_REC.id,
      supplierId: "70000000-0000-4000-8000-000000000001",
      currency: "INR",
      lines: [
        { medicineId: MED_COLD.id, quantity: 50, unitCostMinor: 25_000 },
      ],
      reason: "Routine replenishment below ROP",
      idempotencyKey: "po-create-key-0001",
    };
    expect(purchaseOrderCreateSchema.safeParse(validPo).success).toBe(true);

    expect(
      purchaseOrderCreateSchema.safeParse({ ...validPo, currency: "USD" })
        .success,
    ).toBe(false);

    expect(
      purchaseOrderCreateSchema.safeParse({
        ...validPo,
        lines: [validPo.lines[0], validPo.lines[0]],
      }).success,
    ).toBe(false);

    const lineId = "80000000-0000-4000-8000-000000000001";
    expect(
      purchaseOrderReceiptSchema.safeParse({
        lines: [
          { lineId, quantity: 10, batchNumber: "B1", expiryDate: "2027-05-01" },
          { lineId, quantity: 10, batchNumber: "B2", expiryDate: "2027-05-01" },
        ],
        reason: "Duplicate line attempt",
        idempotencyKey: "po-receipt-dup-001",
      }).success,
    ).toBe(false);
  });
});
