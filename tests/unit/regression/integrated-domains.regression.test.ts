import { describe, expect, it, vi } from "vitest";
import type { Principal } from "@/contracts/auth";
import {
  createDistanceRouteService,
  InMemoryRouteCache,
  OsrmRoutingProvider,
  SimulatedRouteFixtureProvider,
} from "@/domain/logistics/distance";
import { calculateTransportTime } from "@/domain/logistics/transport-time";
import {
  evaluateTransportCost,
  getSyntheticPricingProfile,
} from "@/domain/logistics/transport-cost";
import { evaluateRedistributionForRecipient } from "@/domain/redistribution";
import { evaluateProcurementRecommendation } from "@/domain/procurement";
import {
  deepFreeze,
  makePairKey,
  runWhatIfSimulation,
  type SimulationWorldSnapshot,
} from "@/domain/simulation";
import { ApiFailure } from "@/server/api/errors";
import { requireTransferPermission } from "@/server/permissions/policy";

const AS_OF = "2026-12-07T08:00:00.000Z";
const AS_OF_DATE = "2026-12-07";
const FAC_ORIGIN = "11000000-0000-4000-8000-000000000001";
const FAC_DEST = "11000000-0000-4000-8000-000000000002";
const FAC_DONOR_2 = "11000000-0000-4000-8000-000000000003";
const MED_1 = "22000000-0000-4000-8000-000000000001";
const SUP_1 = "33000000-0000-4000-8000-000000000001";

describe("Phase 5D Regression — Integrated Routing, ETA & Transport Cost (commit 4e142513)", () => {
  it("serves valid cache hits without calling live provider and refreshes after TTL expiry", async () => {
    let nowMs = Date.parse(AS_OF);
    const liveFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        code: "Ok",
        routes: [
          {
            distance: 145_000,
            duration: 7_200,
            legs: [],
          },
        ],
      }),
    });

    const service = createDistanceRouteService({
      primaryProvider: new OsrmRoutingProvider({
        baseUrl: "https://osrm.example.test",
        fetchFn: liveFetch,
      }),
      cache: new InMemoryRouteCache(),
      cacheTtlSeconds: 600,
      clock: () => new Date(nowMs).toISOString(),
    });

    const origin = {
      facilityId: FAC_ORIGIN,
      latitude: 26.4499,
      longitude: 74.6399,
    };
    const destination = {
      facilityId: FAC_DEST,
      latitude: 26.9124,
      longitude: 75.7873,
    };

    const first = await service.resolveRoute(origin, destination);
    expect(first.sourceMetadata.dtoSource).toBe("OSRM");
    expect(first.sourceMetadata.isCached).toBe(false);
    expect(liveFetch).toHaveBeenCalledTimes(1);

    // Within TTL -> served from CACHE without hitting liveFetch again
    nowMs += 300_000;
    const cached = await service.resolveRoute(origin, destination);
    expect(cached.sourceMetadata.dtoSource).toBe("CACHE");
    expect(cached.sourceMetadata.isCached).toBe(true);
    expect(liveFetch).toHaveBeenCalledTimes(1);

    // Past TTL -> liveFetch invoked again
    nowMs += 400_000;
    const refreshed = await service.resolveRoute(origin, destination);
    expect(refreshed.sourceMetadata.dtoSource).toBe("OSRM");
    expect(refreshed.sourceMetadata.isCached).toBe(false);
    expect(liveFetch).toHaveBeenCalledTimes(2);
  });

  it("falls back to labelled simulated corridor when OSRM returns malformed empty routes array", async () => {
    const emptyOsrmFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ code: "Ok", routes: [] }),
    });

    const simulatedProvider = new SimulatedRouteFixtureProvider({
      fixtures: [
        {
          reachable: true,
          originFacilityId: FAC_ORIGIN,
          destinationFacilityId: FAC_DEST,
          bidirectional: true,
          routes: [
            {
              routeId: "sim-corridor-1",
              roadDistanceKm: 135,
              travelDurationMinutes: 150,
              summary: "Simulated Corridor Fixture",
            },
          ],
        },
      ],
    });

    const service = createDistanceRouteService({
      primaryProvider: new OsrmRoutingProvider({
        baseUrl: "https://osrm.example.test",
        fetchFn: emptyOsrmFetch,
      }),
      simulatedFallbackProvider: simulatedProvider,
      clock: () => AS_OF,
    });

    const res = await service.resolveRoute(
      { facilityId: FAC_ORIGIN, latitude: 26.4499, longitude: 74.6399 },
      { facilityId: FAC_DEST, latitude: 26.9124, longitude: 75.7873 },
    );

    expect(res.sourceMetadata.dtoSource).toBe("SIMULATED");
    expect(res.sourceMetadata.isSimulated).toBe(true);
    expect(res.roadDistanceKm).toBe(135);
    expect(res.travelDurationMinutes).toBe(150);
  });

  it("honors explicitDeliveryDeadlineAt override and dispatchDelayMinutes in calculateTransportTime", () => {
    const res = calculateTransportTime({
      asOf: AS_OF,
      dispatchDelayMinutes: 120, // +2h dispatch delay
      route: {
        originFacilityId: FAC_ORIGIN,
        destinationFacilityId: FAC_DEST,
        straightLineDistanceKm: 100,
        roadDistanceKm: 120,
        travelDurationMinutes: 120,
        source: "OSRM",
        retrievedAt: AS_OF,
      },
      explicitDeliveryDeadlineAt: "2026-12-07T16:00:00.000Z",
      predictedStockoutAt: "2026-12-09T08:00:00.000Z",
    });

    expect(res.deadline.deliveryDeadlineAt).toBe("2026-12-07T16:00:00.000Z");
    expect(res.deadline.expectedArrivalAt).not.toBeNull();
    // asOf (08:00) + 120m delay + 120m travel + handling > 12:00
    expect(Date.parse(res.deadline.expectedArrivalAt!)).toBeGreaterThan(
      Date.parse("2026-12-07T12:00:00.000Z"),
    );
    expect(res.deadline.feasibility).toBe("ON_TIME");
  });

  it("charges fixed and handling cost with zero distanceCostMinor on a 0 km same-campus trip", () => {
    const res = evaluateTransportCost({
      roadDistanceKm: 0,
      roadDistanceProvenance: "VERIFIED_QUOTE",
      deliveredQuantity: 50,
      currency: "INR",
      storageRequirement: "AMBIENT",
      requiresSpecialHandling: false,
      requiresColdChain: false,
      estimatedTransitMinutes: 10,
      routeFeasible: true,
      additionalCharges: [],
      pricingProfile: getSyntheticPricingProfile("AMBIENT_LIGHT_VAN"),
    });

    // SYNTHETIC_AMBIENT_LIGHT_VAN: fixed=15000, handling=5000, distance=0 -> total=20000, perUnit=400
    expect(res.eligible).toBe(true);
    expect(res.eligibilityStatus).toBe("ELIGIBLE");
    expect(res.distanceCost.amountMinor).toBe(0);
    expect(res.coldChain.amountMinor).toBe(0);
    expect(res.totalEstimatedCostMinor).toBe(20_000);
    expect(res.unitCost.costPerUnitMinor).toBe(400);
  });
});

describe("Phase 5D Regression — Integrated Redistribution, Procurement, Transfers RBAC & Simulation", () => {
  it("breaks ties deterministically across identical-score donors regardless of input ordering and rejects INACTIVE donors", () => {
    const makeDonor = (id: string, status: "ACTIVE" | "INACTIVE") => ({
      facility: {
        id,
        code: id.slice(-4),
        name: `Donor ${id.slice(-4)}`,
        type: "DEPOT",
        status,
        active: status === "ACTIVE",
        eligibleAsDonor: status === "ACTIVE",
        handlingCapabilities: ["NONE"],
        latitude: 26.5,
        longitude: 75.0,
        storageCapabilities: ["AMBIENT"],
        timezone: "UTC",
      },
      medicine: {
        id: MED_1,
        canonicalCode: "PARA-500",
        genericName: "Paracetamol",
        displayName: "Paracetamol 500mg",
        strength: "500mg",
        dosageForm: "TABLET",
        unitOfMeasure: "TABLET",
        category: "ANALGESIC",
        criticality: "CRITICAL" as const,
        active: true,
        storageRequirements: ["AMBIENT"],
        handlingRestrictions: [],
      },
      batches: [
        {
          id: `batch-${id}`,
          facilityId: id,
          medicineId: MED_1,
          batchNumber: `BN-${id.slice(-4)}`,
          expiryDate: "2027-06-30",
          qualityStatus: "RELEASED",
          physicalQuantity: 300,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
          receivedAt: "2026-11-01T00:00:00.000Z",
        },
      ],
      safetyStockQuantity: 50,
      donorReviewPeriodDays: 7,
      averageDailyUsage: 5,
      demandDataQuality: "SUFFICIENT" as const,
      confirmedInbound: [],
      existingReservations: [],
      asOfFacilityDate: AS_OF_DATE,
      route: {
        originFacilityId: id,
        destinationFacilityId: FAC_DEST,
        straightLineDistanceKm: 91.2,
        roadDistanceKm: 110,
        travelDurationMinutes: 60,
        source: "OSRM" as const,
        retrievedAt: AS_OF,
      },
      transportProfile: {
        id: "prof-1",
        name: "Standard Van",
        currency: "INR",
        fixedVehicleMinor: 100_000,
        ratePerKmMinor: 1_500,
        handlingCostMinor: 20_000,
        specialHandlingMinor: 0,
        coldChainCostMinor: 0,
        supportsColdChain: false,
        supportedStorageCapabilities: ["AMBIENT"],
        supportedHandlingCapabilities: ["NONE"],
        maxUnitsPerTrip: 250,
        maxColdChainTransitMinutes: null,
        source: "CONFIGURED_SIMULATION" as const,
      },
      transportTiming: {
        dispatchPreparationMinutes: 20,
        loadingHandlingMinutes: 15,
        receivingHandlingMinutes: 15,
      },
    });

    const recipient = {
      facility: {
        id: FAC_DEST,
        code: "REC",
        name: "Recipient",
        type: "HOSPITAL",
        status: "ACTIVE" as const,
        active: true,
        eligibleAsDonor: true,
        handlingCapabilities: ["NONE"],
        latitude: 26.9,
        longitude: 75.8,
        storageCapabilities: ["AMBIENT"],
        timezone: "UTC",
      },
      medicine: {
        id: MED_1,
        canonicalCode: "PARA-500",
        genericName: "Paracetamol",
        displayName: "Paracetamol 500mg",
        strength: "500mg",
        dosageForm: "TABLET",
        unitOfMeasure: "TABLET",
        category: "ANALGESIC",
        criticality: "CRITICAL" as const,
        active: true,
        storageRequirements: ["AMBIENT"],
        handlingRestrictions: [],
      },
      currentUsableStock: 20,
      safetyStockQuantity: 50,
      targetStockQuantity: 150,
      averageDailyUsage: 10,
      demandDataQuality: "SUFFICIENT" as const,
      confirmedInbound: [],
      openProposedQuantity: 0,
      predictedStockoutAt: "2026-12-09T08:00:00.000Z",
      deliverySafetyBufferMinutes: 120,
      minRemainingShelfLifeDays: 30,
      urgencyTier: "CRITICAL_IMMINENT" as const,
      emergencyPriorityScore: 0.85,
      deadlineMandatory: true,
      asOfFacilityDate: AS_OF_DATE,
    };

    const donorA = makeDonor(FAC_ORIGIN, "ACTIVE");
    const donorB = makeDonor(FAC_DONOR_2, "ACTIVE");
    const donorInactive = makeDonor(
      "11000000-0000-4000-8000-000000000099",
      "INACTIVE",
    );

    const run1 = evaluateRedistributionForRecipient({
      asOf: AS_OF,
      recipient,
      candidateDonors: [donorB, donorInactive, donorA],
    });
    const run2 = evaluateRedistributionForRecipient({
      asOf: AS_OF,
      recipient,
      candidateDonors: [donorA, donorB, donorInactive],
    });

    expect(run1.eligibleDonors.map((d) => d.donorFacilityId)).toEqual(
      run2.eligibleDonors.map((d) => d.donorFacilityId),
    );
    expect(run1.eligibleDonors).toHaveLength(2);
    const rejectedInactive = run1.rejectedDonors.find(
      (d) => d.donorFacilityId === donorInactive.facility.id,
    );
    expect(rejectedInactive).toBeDefined();
    expect(rejectedInactive!.feasible).toBe(false);
  });

  it("suppresses MOQ when projectedStockAtDelivery === targetStockAtDelivery and triggers pack-rounded MOQ at 1 unit below", () => {
    const history = Array.from({ length: 10 }, (_, idx) => ({
      date: `2026-11-${String(21 + idx).padStart(2, "0")}`,
      quantityConsumed: 10,
    }));

    // Lead time = 5d (50), reviewPeriod = 7d (70), safetyStock = 50 -> targetStockAtDelivery = 120
    // usable = 170 => projectedStockAtDelivery = 120 === 120 -> netNeed = 0 -> order = 0 (MOQ suppressed)
    // usable = 169 => projectedStockAtDelivery = 119 -> netNeed = 1 -> max(MOQ=50, 1) rounded to pack 20 = 60
    const baseInput = {
      facilityId: FAC_DEST,
      medicineId: MED_1,
      asOf: AS_OF,
      consumptionHistory: history,
      stockPolicy: {
        safetyStockQuantity: 50,
        reviewPeriodDays: 7,
      },
      supplierOffers: [
        {
          supplierId: SUP_1,
          supplierName: "Sup 1",
          supplierStatus: "ACTIVE" as const,
          medicineId: MED_1,
          leadTimeDays: 5,
          minimumOrderQuantity: 50,
          packSize: 20,
          unitCostMinor: 1_000,
          currency: "INR",
        },
      ],
    };

    const atTarget = evaluateProcurementRecommendation({
      ...baseInput,
      usableAvailableQuantity: 170,
    });
    expect(atTarget.recommendation.suggestedOrderQuantity).toBe(0);

    const oneBelow = evaluateProcurementRecommendation({
      ...baseInput,
      usableAvailableQuantity: 169,
    });
    expect(oneBelow.recommendation.suggestedOrderQuantity).toBe(60);
    expect(oneBelow.recommendation.estimatedCostMinor).toBe(60_000);
  });

  it("enforces donor-only FACILITY_MANAGER permission for extend-reservation and donor logistics/manager/inventory for in-transit", () => {
    const transfer = {
      donorFacilityId: FAC_ORIGIN,
      recipientFacilityId: FAC_DEST,
      requestedById: "99000000-0000-4000-8000-000000000001",
      status: "RESERVED" as const,
    };

    const donorFm: Principal = {
      id: "99000000-0000-4000-8000-000000000002",
      roles: ["FACILITY_MANAGER"],
      facilityIds: [FAC_ORIGIN],
    };
    const recFm: Principal = { ...donorFm, facilityIds: [FAC_DEST] };
    const donorInv: Principal = { ...donorFm, roles: ["INVENTORY_OFFICER"] };
    const auditor: Principal = {
      ...donorFm,
      roles: ["AUDITOR"],
      facilityIds: [FAC_ORIGIN, FAC_DEST],
    };

    expect(() =>
      requireTransferPermission(donorFm, "extend-reservation", transfer),
    ).not.toThrow();
    expect(() =>
      requireTransferPermission(recFm, "extend-reservation", transfer),
    ).toThrow(ApiFailure);
    expect(() =>
      requireTransferPermission(donorInv, "extend-reservation", transfer),
    ).toThrow(ApiFailure);
    expect(() =>
      requireTransferPermission(auditor, "extend-reservation", transfer),
    ).toThrow(ApiFailure);

    expect(() =>
      requireTransferPermission(donorInv, "in-transit", {
        ...transfer,
        status: "DISPATCHED",
      }),
    ).not.toThrow();
    expect(() =>
      requireTransferPermission(recFm, "in-transit", {
        ...transfer,
        status: "DISPATCHED",
      }),
    ).toThrow(ApiFailure);
  });

  it("handles partial batch quarantine and 0% partial transfer receipt in What-If Simulation without mutating baseline", () => {
    const snapshot: SimulationWorldSnapshot = deepFreeze({
      asOf: AS_OF,
      asOfFacilityDate: AS_OF_DATE,
      facilities: [
        {
          id: FAC_DEST,
          code: "REC",
          name: "Recipient",
          type: "HOSPITAL",
          status: "ACTIVE",
          latitude: 26.9,
          longitude: 75.8,
          address: "Jaipur",
          storageCapabilities: ["AMBIENT"],
          isAvailable: true,
        },
      ],
      medicines: [
        {
          id: MED_1,
          canonicalCode: "PARA-500",
          genericName: "Paracetamol",
          displayName: "Paracetamol 500mg",
          strength: "500mg",
          dosageForm: "TABLET",
          unitOfMeasure: "TABLET",
          category: "ANALGESIC",
          criticality: "NORMAL",
          storageRequirements: ["AMBIENT"],
        },
      ],
      batches: [
        {
          id: "44000000-0000-4000-8000-000000000001",
          facilityId: FAC_DEST,
          medicineId: MED_1,
          batchNumber: "SIM-B1",
          expiryDate: "2027-06-30",
          qualityStatus: "RELEASED",
          physicalQuantity: 100,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
          usableAvailableQuantity: 100,
        },
      ],
      demandSeries: [
        {
          facilityId: FAC_DEST,
          medicineId: MED_1,
          consumptionHistory: [
            { date: "2026-12-01", quantityConsumed: 10 },
            { date: "2026-12-02", quantityConsumed: 10 },
            { date: "2026-12-03", quantityConsumed: 10 },
            { date: "2026-12-04", quantityConsumed: 10 },
            { date: "2026-12-05", quantityConsumed: 10 },
            { date: "2026-12-06", quantityConsumed: 10 },
          ],
        },
      ],
      stockPolicies: [
        {
          facilityId: FAC_DEST,
          medicineId: MED_1,
          safetyStockQuantity: 30,
          reviewPeriodDays: 7,
        },
      ],
      inboundSupplies: [
        {
          referenceId: "TRF-ZERO-REC",
          sourceType: "TRANSFER",
          facilityId: FAC_DEST,
          medicineId: MED_1,
          donorFacilityId: FAC_ORIGIN,
          quantity: 40,
          expectedArrivalAt: "2026-12-09T08:00:00.000Z",
          isConfirmed: true,
        },
      ],
      routes: [],
      supplierMedicines: [],
    }) as SimulationWorldSnapshot;

    const result = runWhatIfSimulation({
      name: "Partial Quarantine + Zero Receipt",
      baselineSnapshot: snapshot,
      scenarios: [
        {
          type: "BATCH_QUARANTINED",
          batchIds: ["44000000-0000-4000-8000-000000000001"],
          quarantineQuantity: 35,
        },
        {
          type: "TRANSFER_PARTIAL_RECEIPT",
          transferReferenceId: "TRF-ZERO-REC",
          receivedRatio: 0,
        },
      ],
    });

    const key = makePairKey(FAC_DEST, MED_1);
    const after = result.simulated.items.find((i) => i.key === key)!;
    expect(after.usableAvailableQuantity).toBe(65);
    expect(after.expiryExposure.totalQuarantinedQuantity).toBe(35);
    expect(after.expiryExposure.batches[0].qualityStatus).toBe("RELEASED");
    expect(after.confirmedInboundQuantity).toBe(0);
    expect(result.metadata.isSimulated).toBe(true);
    expect(result.metadata.mutatesProductionInventory).toBe(false);
  });
});
