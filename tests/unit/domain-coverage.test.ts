import { describe, expect, it } from "vitest";
import {
  addDaysIsoDate,
  addDaysIsoTimestamp,
  diffDaysIsoDate,
  extractFacilityDateFromTimestamp,
  parseIsoDateUtc,
  resolveAsOfTimestamp,
  runForecastBacktest,
} from "@/domain/forecasting";
import {
  CoordinateValidationError,
  DistanceRouteService,
  OsrmRoutingProvider,
  SimulatedRouteFixtureProvider,
  buildUnavailableRouteSuitability,
  evaluateRouteSuitability,
  rankRouteAlternatives,
} from "@/domain/logistics/distance";
import {
  EmergencyConfigValidationError,
  createEmergencyPrioritisationConfig,
} from "@/domain/emergency/config";
import {
  DEFAULT_TRANSPORT_COST_CONFIG,
  compareEstimatedVsActualCost,
  evaluateTransportCost,
  getSyntheticPricingProfile,
} from "@/domain/logistics/transport-cost";
import {
  DEFAULT_TRANSPORT_TIME_CONFIG,
  addMinutesToEpoch,
  calculateLoadingHandlingMinutes,
  calculateReceivingMinutes,
  calculateTransportTime,
  parseStrictTimestamp,
  resolveInjectedAsOf,
} from "@/domain/logistics/transport-time";
import {
  evaluateProcurementBatch,
  selectSupplierOffer,
  resolveProcurementConfig,
} from "@/domain/procurement";
import type { DonorBatchInput } from "@/domain/redistribution/types";
import {
  computeAuthoritativeUsableQuantity,
  createRedistributionConfig,
  daysBetweenIsoDates,
  evaluateDonorInventoryAndSurplus,
  evaluateMultiRecipientRedistribution,
  evaluateRecipientNeedAtArrival,
  evaluateRedistributionForRecipient,
  extractUtcIsoDate,
  isValidBatchBuckets,
  parseIsoDateUtcMs,
} from "@/domain/redistribution";
import {
  InMemorySimulationStore,
  addDaysToIsoTimestamp,
  addMinutesToIsoTimestamp,
  applyScenariosToSnapshot,
  computeBatchUsableQuantity,
  deepFreeze,
  deterministicHashHex,
  diffIsoDatesDays,
  evaluateSimulationWorld,
  resolveAsOfFacilityDate,
  roundTo,
  runWhatIfSimulation,
  type SimulationWorldSnapshot,
} from "@/domain/simulation";

type EvaluatedRouteOption = Parameters<typeof rankRouteAlternatives>[0][number];

function makeRouteOption(
  overrides: Partial<EvaluatedRouteOption> & { routeId: string },
): EvaluatedRouteOption {
  return {
    rank: 1,
    summary: "Route option",
    roadDistanceMeters: 20_000,
    roadDistanceKm: 20,
    travelDurationSeconds: 1_800,
    travelDurationMinutes: 30,
    detourRatio: 1.2,
    geometry: null,
    roadClasses: [],
    warnings: [],
    suitability: {
      status: "SUITABLE",
      feasible: true,
      reasonCodes: [],
      warnings: [],
      checks: [],
    },
    ...overrides,
  };
}

describe("Domain edge cases and uncovered business rules", () => {
  it("handles logistics route suitability constraints, unavailable errors, and ranking strategies", () => {
    const unavailable = evaluateRouteSuitability(
      {
        roadDistanceKm: 10,
        travelDurationMinutes: 20,
        detourRatio: 1.1,
        roadClasses: [],
      },
      {
        isSimulated: false,
        isRoadDistanceAvailable: false,
        fallbackApplied: true,
      },
    );
    expect(unavailable.status).toBe("UNKNOWN");
    expect(unavailable.feasible).toBe(false);
    expect(unavailable.reasonCodes).toContain("ROUTE_UNAVAILABLE");

    const distFail = evaluateRouteSuitability(
      {
        roadDistanceKm: 250,
        travelDurationMinutes: 400,
        detourRatio: 2.8,
        roadClasses: ["FERRY"],
      },
      {
        isSimulated: false,
        isRoadDistanceAvailable: true,
        fallbackApplied: false,
      },
      {
        maxRoadDistanceKm: 100,
        maxTravelDurationMinutes: 120,
        restrictedRoadClasses: ["FERRY"],
      },
    );
    expect(distFail.status).toBe("UNSUITABLE");
    expect(distFail.reasonCodes).toEqual(
      expect.arrayContaining([
        "EXCEEDS_MAX_ROAD_DISTANCE",
        "EXCEEDS_MAX_TRAVEL_DURATION",
        "RESTRICTED_ROAD_CLASS",
        "HIGH_DETOUR_RATIO",
      ]),
    );

    const pass = evaluateRouteSuitability(
      {
        roadDistanceKm: 40,
        travelDurationMinutes: 50,
        detourRatio: 1.2,
        roadClasses: [],
      },
      {
        isSimulated: false,
        isRoadDistanceAvailable: true,
        fallbackApplied: false,
      },
      {
        maxRoadDistanceKm: 100,
        maxTravelDurationMinutes: 90,
        restrictedRoadClasses: ["FERRY"],
      },
    );
    expect(pass.status).toBe("SUITABLE");
    expect(pass.feasible).toBe(true);

    expect(
      buildUnavailableRouteSuitability("INVALID_COORDINATES", "Bad lat").status,
    ).toBe("UNSUITABLE");
    expect(
      buildUnavailableRouteSuitability("NO_SIMULATED_FIXTURE", "Missing fixture")
        .status,
    ).toBe("UNKNOWN");

    const a = makeRouteOption({
      routeId: "r-a",
      roadDistanceMeters: 30_000,
      travelDurationSeconds: 1_200,
    });
    const b = makeRouteOption({
      routeId: "r-b",
      roadDistanceMeters: 15_000,
      travelDurationSeconds: 2_400,
    });
    const c = makeRouteOption({
      routeId: "r-c",
      roadDistanceMeters: 15_000,
      travelDurationSeconds: 2_400,
    });

    expect(
      rankRouteAlternatives([a, b, c], "SHORTEST_DISTANCE").map((r) => r.routeId),
    ).toEqual(["r-b", "r-c", "r-a"]);
    expect(
      rankRouteAlternatives([b, a], "FASTEST").map((r) => r.routeId),
    ).toEqual(["r-a", "r-b"]);
    expect(
      rankRouteAlternatives([b, makeRouteOption({ routeId: "r-d", roadDistanceMeters: 15_000, travelDurationSeconds: 1_800 })], "FASTEST").map((r) => r.routeId),
    ).toEqual(["r-d", "r-b"]);
  });

  it("compares supplier offers deterministically across cost, lead-time, MOQ, and pack size tie-breakers", () => {
    const config = resolveProcurementConfig({
      supplierSelectionStrategy: "LOWEST_COST",
    });

    const baseOffer = {
      medicineId: "med-1",
      supplierName: "Sup",
      supplierStatus: "ACTIVE" as const,
      isAvailable: true,
      leadTimeDays: 5,
      minimumOrderQuantity: 10,
      packSize: 10,
      unitCostMinor: 1000,
      currency: "INR" as const,
      costProvenance: "SIMULATED" as const,
    };

    const sameCostFaster = {
      ...baseOffer,
      supplierId: "s2",
      supplierCode: "S2",
      leadTimeDays: 2,
    };
    const sameCostLeadSmallerMoq = {
      ...baseOffer,
      supplierId: "s3",
      supplierCode: "S3",
      minimumOrderQuantity: 5,
    };
    const sameCostLeadMoqSmallerPack = {
      ...baseOffer,
      supplierId: "s4",
      supplierCode: "S4",
      packSize: 5,
    };

    const resLead = selectSupplierOffer(
      "med-1",
      [
        { ...baseOffer, supplierId: "s1", supplierCode: "S1" },
        sameCostFaster,
      ],
      config,
    );
    expect(resLead.selectedOffer?.supplierId).toBe("s2");

    const resMoq = selectSupplierOffer(
      "med-1",
      [
        { ...baseOffer, supplierId: "s1", supplierCode: "S1" },
        sameCostLeadSmallerMoq,
      ],
      config,
    );
    expect(resMoq.selectedOffer?.supplierId).toBe("s3");

    const resPack = selectSupplierOffer(
      "med-1",
      [
        { ...baseOffer, supplierId: "s1", supplierCode: "S1" },
        sameCostLeadMoqSmallerPack,
      ],
      config,
    );
    expect(resPack.selectedOffer?.supplierId).toBe("s4");

    const fastestTieCost = selectSupplierOffer(
      "med-1",
      [
        { ...baseOffer, supplierId: "s1", supplierCode: "S1", unitCostMinor: 2000 },
        { ...baseOffer, supplierId: "s5", supplierCode: "S5", unitCostMinor: 500 },
      ],
      { ...config, supplierSelectionStrategy: "FASTEST_LEAD_TIME" },
    );
    expect(fastestTieCost.selectedOffer?.supplierId).toBe("s5");
  });

  it("sorts evaluateProcurementBatch deterministically across priority, stockout urgency, quantity, facility, and medicine", () => {
    const asOf = "2026-12-06T00:00:00.000Z";
    const history = Array.from({ length: 14 }, (_, i) => ({
      date: addDaysIsoDate("2026-11-22", i),
      quantityConsumed: 10,
    }));
    const offer = {
      supplierId: "sup-1",
      supplierCode: "SUP-1",
      supplierName: "Sup 1",
      medicineId: "med-b",
      supplierStatus: "ACTIVE" as const,
      isAvailable: true,
      leadTimeDays: 5,
      minimumOrderQuantity: 10,
      packSize: 10,
      unitCostMinor: 100,
      currency: "INR" as const,
    };

    const ordered = evaluateProcurementBatch([
      {
        facilityId: "fac-b",
        medicineId: "med-b",
        usableAvailableQuantity: 5,
        asOf,
        consumptionHistory: history,
        stockPolicy: { safetyStockQuantity: 20 },
        supplierOffers: [{ ...offer, medicineId: "med-b" }],
      },
      {
        facilityId: "fac-a",
        medicineId: "med-a",
        usableAvailableQuantity: 5,
        asOf,
        consumptionHistory: history,
        stockPolicy: { safetyStockQuantity: 20 },
        supplierOffers: [{ ...offer, medicineId: "med-a" }],
      },
      {
        facilityId: "fac-a",
        medicineId: "med-c",
        usableAvailableQuantity: 5,
        asOf,
        consumptionHistory: history,
        stockPolicy: { safetyStockQuantity: 40 },
        supplierOffers: [{ ...offer, medicineId: "med-c" }],
      },
      {
        facilityId: "fac-a",
        medicineId: "med-d",
        usableAvailableQuantity: 500,
        asOf,
        consumptionHistory: history,
        stockPolicy: { safetyStockQuantity: 20 },
        supplierOffers: [{ ...offer, medicineId: "med-d" }],
      },
    ]);

    expect(ordered).toHaveLength(4);
    expect(ordered[0].recommendation.suggestedOrderQuantity).toBeGreaterThanOrEqual(
      ordered[1].recommendation.suggestedOrderQuantity,
    );
    expect(ordered[3].status).toBe("NO_ORDER_NEEDED");

    const sameQtyTie = evaluateProcurementBatch([
      {
        facilityId: "fac-z",
        medicineId: "med-1",
        usableAvailableQuantity: 5,
        asOf,
        consumptionHistory: history,
        stockPolicy: { safetyStockQuantity: 20 },
        supplierOffers: [{ ...offer, medicineId: "med-1" }],
      },
      {
        facilityId: "fac-a",
        medicineId: "med-2",
        usableAvailableQuantity: 5,
        asOf,
        consumptionHistory: history,
        stockPolicy: { safetyStockQuantity: 20 },
        supplierOffers: [{ ...offer, medicineId: "med-2" }],
      },
      {
        facilityId: "fac-a",
        medicineId: "med-1",
        usableAvailableQuantity: 5,
        asOf,
        consumptionHistory: history,
        stockPolicy: { safetyStockQuantity: 20 },
        supplierOffers: [{ ...offer, medicineId: "med-1" }],
      },
    ]);
    expect(
      sameQtyTie.map((r) => `${r.recommendation.facilityId}:${r.recommendation.medicineId}`),
    ).toEqual(["fac-a:med-1", "fac-a:med-2", "fac-z:med-1"]);
  });

  it("enforces inventory surplus date, batch bucket consistency, and date-util guards", () => {
    expect(extractUtcIsoDate("2026-12-06T12:34:56.000Z")).toBe("2026-12-06");
    expect(() => parseIsoDateUtcMs("not-a-date", "testDate")).toThrow();
    expect(daysBetweenIsoDates("2026-12-10", "2026-12-06")).toBe(4);
    const batchBase: DonorBatchInput = {
      id: "b1",
      facilityId: "f1",
      medicineId: "m1",
      batchNumber: "B-001",
      expiryDate: "2027-01-01",
      qualityStatus: "RELEASED",
      physicalQuantity: 10,
      reservedQuantity: 5,
      quarantinedQuantity: 6,
      expiredQuantity: 0,
    };
    expect(isValidBatchBuckets(batchBase)).toBe(false);
    expect(
      computeAuthoritativeUsableQuantity(
        { ...batchBase, physicalQuantity: -1, reservedQuantity: 0, quarantinedQuantity: 0 },
        "2026-12-06",
      ),
    ).toBe(0);
    expect(
      computeAuthoritativeUsableQuantity(
        {
          ...batchBase,
          id: "b2",
          expiryDate: "2026-12-05",
          reservedQuantity: 0,
          quarantinedQuantity: 0,
        },
        "2026-12-06",
      ),
    ).toBe(0);
    expect(
      computeAuthoritativeUsableQuantity(
        {
          ...batchBase,
          id: "b3",
          expiryDate: "2026-12-06",
          reservedQuantity: 2,
          quarantinedQuantity: 1,
        },
        "2026-12-06",
      ),
    ).toBe(7);

    expect(() => parseIsoDateUtc("2026-02-30")).toThrow();
    expect(
      extractFacilityDateFromTimestamp("2026-12-06T20:00:00Z", "Asia/Kolkata"),
    ).toBe("2026-12-07");
    expect(() => addDaysIsoTimestamp("invalid-ts", 1)).toThrow();
    expect(() => resolveAsOfTimestamp(undefined)).toThrow();
    expect(diffDaysIsoDate("2026-12-01", "2026-12-06")).toBe(5);
  });

  it("exercises isolated simulation store CRUD, freeze, rounding, hashing, and route transfer disruption", () => {
    const store = new InMemorySimulationStore();
    const inputRec = {
      runId: "run-2",
      name: "Run 2",
      asOf: "2026-12-06T00:00:00.000Z",
      scenarios: [],
      baselineSnapshotHash: "abc",
    } as unknown as Parameters<InMemorySimulationStore["saveInput"]>[0];
    const inputRec1 = { ...inputRec, runId: "run-1" };
    store.saveInput(inputRec);
    store.saveInput(inputRec1);
    const resultRec = {
      runId: "run-2",
      createdAt: "2026-12-06T00:00:00.000Z",
    } as unknown as Parameters<InMemorySimulationStore["saveResult"]>[0];
    store.saveResult(resultRec);

    expect(store.listRunIds()).toEqual(["run-1", "run-2"]);
    expect(store.listInputs().map((r) => r.runId)).toEqual(["run-1", "run-2"]);
    expect(store.listResults().map((r) => r.runId)).toEqual(["run-2"]);
    expect(store.getInput("run-1")?.runId).toBe("run-1");
    expect(store.getResult("missing")).toBeNull();
    store.clear();
    expect(store.listRunIds()).toEqual([]);

    const obj = deepFreeze({ nested: { x: 1 } });
    expect(Object.isFrozen(obj.nested)).toBe(true);
    expect(roundTo(1.23456, 3)).toBe(1.235);
    expect(addMinutesToIsoTimestamp("2026-12-06T00:00:00.000Z", 30)).toBe(
      "2026-12-06T00:30:00.000Z",
    );
    expect(deterministicHashHex("seed")).toBe(deterministicHashHex("seed"));

    const minimalSnap: SimulationWorldSnapshot = {
      asOf: "2026-12-06T00:00:00.000Z",
      facilities: [
        {
          id: "f1",
          code: "F1",
          name: "Fac 1",
          type: "HOSPITAL",
          address: null,
          status: "ACTIVE",
          timezone: "UTC",
          latitude: 23.1,
          longitude: 77.1,
          storageCapabilities: ["AMBIENT"],
        },
        {
          id: "f2",
          code: "F2",
          name: "Fac 2",
          type: "HOSPITAL",
          address: null,
          status: "ACTIVE",
          timezone: "UTC",
          latitude: 23.2,
          longitude: 77.2,
          storageCapabilities: ["AMBIENT"],
        },
      ],
      medicines: [
        {
          id: "m1",
          canonicalCode: "M1",
          genericName: "Paracetamol",
          displayName: "Paracetamol",
          strength: "500mg",
          dosageForm: "Tablet",
          unitOfMeasure: "TABLET",
          category: "ANALGESIC",
          criticality: "CRITICAL",
          storageRequirements: ["AMBIENT"],
          isEmergencyMedicine: true,
        },
      ],
      batches: [],
      stockPolicies: [
        {
          facilityId: "f1",
          medicineId: "m1",
          safetyStockQuantity: 10,
          reviewPeriodDays: 7,
        },
      ],
      demandSeries: [
        {
          facilityId: "f1",
          medicineId: "m1",
          consumptionHistory: [{ date: "2026-12-05", quantityConsumed: 5 }],
        },
      ],
      inboundSupplies: [
        {
          referenceId: "trf-1",
          sourceType: "TRANSFER",
          facilityId: "f2",
          donorFacilityId: "f1",
          medicineId: "m1",
          quantity: 20,
          expectedArrivalAt: "2026-12-07T00:00:00.000Z",
          status: "DISPATCHED",
          isConfirmed: true,
          provenance: "SIMULATED",
        },
      ],
      routes: [],
      supplierMedicines: [],
    };

    const disrupted = applyScenariosToSnapshot(minimalSnap, [
      {
        type: "TRANSPORT_ROUTE_UNAVAILABLE",
        routes: [{ originFacilityId: "f1", destinationFacilityId: "f2" }],
        haltActiveTransfersOnRoute: true,
      },
      {
        type: "EMERGENCY_CONSUMPTION_INCREASE",
        medicineIds: ["m1"],
        multiplier: 2,
        additionalDailyUnits: 3,
      },
    ]);
    expect(disrupted.snapshot.inboundSupplies[0].isConfirmed).toBe(false);
    expect(disrupted.snapshot.inboundSupplies[0].status).toBe(
      "ROUTE_DISRUPTED_SIMULATED",
    );
    expect(
      disrupted.snapshot.demandSeries[0].consumptionHistory[0].quantityConsumed,
    ).toBe(13);
    // Original snapshot stays intact
    expect(minimalSnap.inboundSupplies[0].isConfirmed).toBe(true);
    expect(
      minimalSnap.demandSeries[0].consumptionHistory[0].quantityConsumed,
    ).toBe(5);
  });

  it("enforces donor surplus protections: reservations, unconfirmed/overdue inbound, expired/unreleased batches, and oversubscription", () => {
    const asOf = "2026-12-06T00:00:00.000Z";
    const config = createRedistributionConfig({
      deductPendingApprovalReservations: true,
    });
    const baseFacility = {
      id: "fac-donor",
      code: "DON-1",
      name: "Donor",
      type: "HOSPITAL",
      status: "ACTIVE",
      latitude: 23.25,
      longitude: 77.41,
      timezone: "UTC",
      storageCapabilities: ["AMBIENT"],
    };
    const med = {
      id: "med-1",
      canonicalCode: "MED-1",
      genericName: "Amoxicillin",
      displayName: "Amoxicillin 500mg",
      strength: "500mg",
      dosageForm: "Capsule",
      unitOfMeasure: "CAPSULE",
      storageRequirements: ["AMBIENT"],
      active: true,
    };

    const allExpired = evaluateDonorInventoryAndSurplus(
      {
        facility: baseFacility,
        medicine: med,
        batches: [
          {
            id: "b-exp",
            facilityId: "fac-donor",
            medicineId: "med-1",
            batchNumber: "EXP-1",
            expiryDate: "2026-12-01",
            qualityStatus: "RELEASED",
            physicalQuantity: 50,
            reservedQuantity: 0,
            quarantinedQuantity: 0,
            expiredQuantity: 0,
          },
        ],
        safetyStockQuantity: 10,
        averageDailyUsage: 2,
        demandDataQuality: "SUFFICIENT",
        route: null,
        transportProfile: null,
      },
      asOf,
      config,
    );
    expect(allExpired.rejections.map((r) => r.code)).toContain(
      "ALL_BATCHES_EXPIRED",
    );

    const allQuarantined = evaluateDonorInventoryAndSurplus(
      {
        facility: baseFacility,
        medicine: med,
        batches: [
          {
            id: "b-quar",
            facilityId: "fac-donor",
            medicineId: "med-1",
            batchNumber: "QUAR-1",
            expiryDate: "2027-06-01",
            qualityStatus: "QUARANTINED",
            physicalQuantity: 50,
            reservedQuantity: 0,
            quarantinedQuantity: 50,
            expiredQuantity: 0,
          },
        ],
        safetyStockQuantity: 10,
        averageDailyUsage: 2,
        demandDataQuality: "SUFFICIENT",
        route: null,
        transportProfile: null,
      },
      asOf,
      config,
    );
    expect(allQuarantined.rejections.map((r) => r.code)).toContain(
      "ALL_BATCHES_UNRELEASED_OR_QUARANTINED",
    );

    // Covers mixed batch reservations, facility-level reservations, overdue/unconfirmed inbound, and INSUFFICIENT demand fallback
    const mixed = evaluateDonorInventoryAndSurplus(
      {
        facility: baseFacility,
        medicine: med,
        batches: [
          {
            id: "b-1",
            facilityId: "fac-donor",
            medicineId: "med-1",
            batchNumber: "B-1",
            expiryDate: "2027-05-01",
            receivedAt: "2026-11-01T00:00:00.000Z",
            qualityStatus: "RELEASED",
            physicalQuantity: 80,
            reservedQuantity: 0,
            quarantinedQuantity: 0,
            expiredQuantity: 0,
          },
          {
            id: "b-2",
            facilityId: "fac-donor",
            medicineId: "med-1",
            batchNumber: "B-2",
            expiryDate: "2027-05-01",
            receivedAt: "2026-11-05T00:00:00.000Z",
            qualityStatus: "RELEASED",
            physicalQuantity: 40,
            reservedQuantity: 0,
            quarantinedQuantity: 0,
            expiredQuantity: 0,
          },
        ],
        safetyStockQuantity: 25,
        averageDailyUsage: null,
        demandDataQuality: "INSUFFICIENT",
        confirmedInbound: [
          {
            referenceId: "po-unconf",
            sourceType: "PURCHASE_ORDER",
            remainingQuantity: 100,
            expectedArrivalAt: "2026-12-08T00:00:00.000Z",
            isConfirmed: false,
          },
          {
            referenceId: "po-overdue",
            sourceType: "PURCHASE_ORDER",
            remainingQuantity: 30,
            expectedArrivalAt: "2026-12-01T00:00:00.000Z",
            isConfirmed: true,
          },
          {
            referenceId: "po-valid",
            sourceType: "PURCHASE_ORDER",
            remainingQuantity: 20,
            expectedArrivalAt: "2026-12-08T00:00:00.000Z",
            isConfirmed: true,
          },
        ],
        existingReservations: [
          {
            transferId: "t-batch",
            donorFacilityId: "fac-donor",
            medicineId: "med-1",
            donorBatchId: "b-1",
            reservedQuantity: 30,
            status: "RESERVED",
          },
          {
            transferId: "t-fac",
            donorFacilityId: "fac-donor",
            medicineId: "med-1",
            donorBatchId: null,
            reservedQuantity: 20,
            status: "PENDING_APPROVAL",
            expiresAt: "2026-12-10T00:00:00.000Z",
          },
          {
            transferId: "t-expired",
            donorFacilityId: "fac-donor",
            medicineId: "med-1",
            reservedQuantity: 99,
            status: "RESERVED",
            expiresAt: "2026-12-05T00:00:00.000Z",
          },
        ],
        route: null,
        transportProfile: null,
      },
      asOf,
      config,
    );
    expect(mixed.inventory.externalCommittedReservations).toBe(50);
    expect(mixed.inventory.effectiveUsableAfterExternalReservations).toBe(70);
    expect(mixed.inventory.donorSurplusQuantity).toBe(45);
    expect(mixed.explanations.map((e) => e.code)).toEqual(
      expect.arrayContaining([
        "UNCONFIRMED_INBOUND_EXCLUDED",
        "OVERDUE_INBOUND_EXCLUDED",
        "DONOR_DEMAND_DATA_LIMITED",
        "ACCOUNTED_FOR_EXISTING_RESERVATIONS",
      ]),
    );

    expect(() =>
      evaluateDonorInventoryAndSurplus(allExpired as unknown as never, "not-a-date", config),
    ).toThrow(/Invalid asOf/);
  });

  it("covers simulation validation errors, FEFO batch states, cold-chain failures, and stocked-out rescue paths", () => {
    expect(() => resolveAsOfFacilityDate("bad-date")).toThrow();
    expect(() => resolveAsOfFacilityDate("2026-12-06T00:00:00.000Z", "2026/12/06")).toThrow();
    expect(() => addDaysToIsoTimestamp("bad", 1)).toThrow();
    expect(() => addDaysToIsoTimestamp("2026-12-06T00:00:00.000Z", Number.NaN)).toThrow();
    expect(() => addMinutesToIsoTimestamp("bad", 5)).toThrow();
    expect(() => diffIsoDatesDays("bad", "2026-12-06")).toThrow();
    expect(() => diffIsoDatesDays("2026-12-06", "bad")).toThrow();
    expect(roundTo(-0.0001, 2)).toBe(0);
    expect(
      computeBatchUsableQuantity(
        {
          physicalQuantity: 20,
          reservedQuantity: 5,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
          expiryDate: "2026-12-10",
          qualityStatus: "RELEASED",
        },
        "2026-12-06",
      ),
    ).toBe(15);

    const richSnapshot: SimulationWorldSnapshot = {
      asOf: "2026-12-06T00:00:00.000Z",
      facilities: [
        {
          id: "f-rec-cold",
          code: "REC-COLD",
          name: "Recipient Cold",
          type: "PHC",
          address: null,
          status: "ACTIVE",
          timezone: "UTC",
          latitude: 23.0,
          longitude: 77.0,
          storageCapabilities: ["AMBIENT"], // lacks COLD_CHAIN
        },
        {
          id: "f-rec-rescue",
          code: "REC-RESCUE",
          name: "Recipient Rescue",
          type: "HOSPITAL",
          address: null,
          status: "ACTIVE",
          timezone: "UTC",
          latitude: 23.1,
          longitude: 77.1,
          storageCapabilities: ["AMBIENT", "COLD_CHAIN"],
        },
        {
          id: "f-don-ok",
          code: "DON-OK",
          name: "Donor OK",
          type: "DEPOT",
          address: null,
          status: "ACTIVE",
          timezone: "UTC",
          latitude: 23.5,
          longitude: 77.5,
          storageCapabilities: ["AMBIENT", "COLD_CHAIN"],
        },
        {
          id: "f-don-down",
          code: "DON-DOWN",
          name: "Donor Down",
          type: "DEPOT",
          address: null,
          status: "INACTIVE",
          isAvailable: false,
          timezone: "UTC",
          latitude: 23.6,
          longitude: 77.6,
          storageCapabilities: ["AMBIENT", "COLD_CHAIN"],
        },
      ],
      medicines: [
        {
          id: "m-cold",
          canonicalCode: "MCOLD",
          genericName: "Insulin",
          displayName: "Insulin 100IU",
          strength: "100IU",
          dosageForm: "Vial",
          unitOfMeasure: "VIAL",
          category: "ENDOCRINE",
          criticality: "CRITICAL",
          storageRequirements: ["COLD_CHAIN"],
          isEmergencyMedicine: true,
        },
        {
          id: "m-warm",
          canonicalCode: "MWARM",
          genericName: "Paracetamol",
          displayName: "Paracetamol 500mg",
          strength: "500mg",
          dosageForm: "Tablet",
          unitOfMeasure: "TABLET",
          category: "ANALGESIC",
          criticality: "CRITICAL",
          storageRequirements: ["AMBIENT"],
          isEmergencyMedicine: true,
        },
      ],
      batches: [
        // Expired + fully quarantined + zero usable on f-rec-rescue
        {
          id: "b-exp",
          facilityId: "f-rec-rescue",
          medicineId: "m-cold",
          batchNumber: "B-EXP",
          expiryDate: "2026-12-01",
          receivedAt: "2026-11-01T00:00:00.000Z",
          qualityStatus: "RELEASED",
          physicalQuantity: 10,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 10,
          usableAvailableQuantity: 0,
        },
        {
          id: "b-quar",
          facilityId: "f-rec-rescue",
          medicineId: "m-cold",
          batchNumber: "B-QUAR",
          expiryDate: "2027-03-01",
          receivedAt: "2026-11-02T00:00:00.000Z",
          qualityStatus: "RELEASED",
          physicalQuantity: 10,
          reservedQuantity: 0,
          quarantinedQuantity: 10,
          expiredQuantity: 0,
          usableAvailableQuantity: 0,
        },
        // Donor batches on f-don-ok (cold + warm)
        {
          id: "b-don-1",
          facilityId: "f-don-ok",
          medicineId: "m-cold",
          batchNumber: "B-DON-1",
          expiryDate: "2027-06-01",
          receivedAt: "2026-11-10T00:00:00.000Z",
          qualityStatus: "RELEASED",
          physicalQuantity: 500,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
          usableAvailableQuantity: 500,
        },
        {
          id: "b-don-warm",
          facilityId: "f-don-ok",
          medicineId: "m-warm",
          batchNumber: "B-DON-W",
          expiryDate: "2027-06-01",
          receivedAt: "2026-11-10T00:00:00.000Z",
          qualityStatus: "RELEASED",
          physicalQuantity: 500,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
          usableAvailableQuantity: 500,
        },
      ],
      stockPolicies: [
        {
          facilityId: "f-rec-cold",
          medicineId: "m-cold",
          safetyStockQuantity: 20,
          targetStockQuantity: 60,
          reviewPeriodDays: 7,
          minRemainingShelfLifeAtArrivalDays: 30,
        },
        {
          facilityId: "f-rec-rescue",
          medicineId: "m-cold",
          safetyStockQuantity: 30,
          targetStockQuantity: 100,
          reviewPeriodDays: 7,
          minRemainingShelfLifeAtArrivalDays: 30,
        },
        {
          facilityId: "f-don-ok",
          medicineId: "m-cold",
          safetyStockQuantity: 20,
          targetStockQuantity: 60,
          reviewPeriodDays: 7,
        },
        {
          facilityId: "f-rec-rescue",
          medicineId: "m-warm",
          safetyStockQuantity: 30,
          targetStockQuantity: 100,
          reviewPeriodDays: 7,
          minRemainingShelfLifeAtArrivalDays: 30,
        },
        {
          facilityId: "f-don-ok",
          medicineId: "m-warm",
          safetyStockQuantity: 20,
          targetStockQuantity: 60,
          reviewPeriodDays: 7,
        },
      ],
      demandSeries: [
        {
          facilityId: "f-rec-cold",
          medicineId: "m-cold",
          consumptionHistory: [{ date: "2026-12-05", quantityConsumed: 5 }],
        },
        {
          facilityId: "f-rec-rescue",
          medicineId: "m-cold",
          consumptionHistory: [{ date: "2026-12-05", quantityConsumed: 8 }],
        },
        {
          facilityId: "f-rec-rescue",
          medicineId: "m-warm",
          consumptionHistory: [{ date: "2026-12-05", quantityConsumed: 10 }],
        },
      ],
      inboundSupplies: [],
      routes: [
        {
          originFacilityId: "f-don-ok",
          destinationFacilityId: "f-rec-cold",
          roadDistanceKm: 40,
          straightLineDistanceKm: 32,
          travelDurationMinutes: 300, // exceeds maxColdChainTransitMinutes 120
          source: "SIMULATED",
          retrievedAt: "2026-12-06T00:00:00.000Z",
        },
        {
          originFacilityId: "f-don-ok",
          destinationFacilityId: "f-rec-rescue",
          roadDistanceKm: 25,
          straightLineDistanceKm: 20,
          travelDurationMinutes: 45,
          source: "SIMULATED",
          retrievedAt: "2026-12-06T00:00:00.000Z",
        },
      ],
      supplierMedicines: [
        {
          supplierId: "sup-1",
          medicineId: "m-cold",
          leadTimeDays: 5,
          minimumOrderQuantity: 10,
          packSize: 10,
          unitCostMinor: 2500,
          currency: "INR",
        },
      ],
      transportProfile: {
        id: "tp-cold",
        name: "Vans",
        currency: "INR",
        fixedVehicleMinor: 100000,
        ratePerKmMinor: 2000,
        handlingCostMinor: 15000,
        specialHandlingMinor: 5000,
        coldChainCostMinor: 25000,
        supportsColdChain: false, // triggers TRANSPORT_COLD_CHAIN_UNSUPPORTED
        maxUnitsPerTrip: 50, // caps transferable quantity
        maxColdChainTransitMinutes: 120,
        source: "CONFIGURED_SIMULATION",
      },
    };

    const evaluated = evaluateSimulationWorld(richSnapshot, "BASELINE_SNAPSHOT");
    const recColdItem = evaluated.items.find(
      (i) => i.facilityId === "f-rec-cold",
    );
    const recColdDonOk = recColdItem?.donorEligibility.candidates.find(
      (c) => c.donorFacilityId === "f-don-ok",
    );
    expect(recColdDonOk?.rejectionCodes).toEqual(
      expect.arrayContaining([
        "RECIPIENT_STORAGE_INCOMPATIBLE",
        "TRANSPORT_COLD_CHAIN_UNSUPPORTED",
        "COLD_CHAIN_TRANSIT_LIMIT_EXCEEDED",
      ]),
    );
    const recDown = recColdItem?.donorEligibility.candidates.find(
      (c) => c.donorFacilityId === "f-don-down",
    );
    expect(recDown?.rejectionCodes).toContain("DONOR_FACILITY_UNAVAILABLE");

    const rescueItem = evaluated.items.find(
      (i) => i.facilityId === "f-rec-rescue" && i.medicineId === "m-warm",
    );
    const rescueDonOk = rescueItem?.donorEligibility.candidates.find(
      (c) => c.donorFacilityId === "f-don-ok",
    );
    expect(rescueDonOk?.reasonCodes).toEqual(
      expect.arrayContaining(["ALREADY_STOCKED_OUT", "CAPPED_BY_VEHICLE_CAPACITY"]),
    );
    expect(rescueDonOk?.transferableQuantity).toBe(50);

    // Disable donor via scenario and ensure what-if run rejects invalid scenario params safely
    const whatIf = runWhatIfSimulation({
      name: "Cold chain stress",
      baselineSnapshot: richSnapshot,
      scenarios: [
        { type: "DONOR_FACILITY_UNAVAILABLE", donorFacilityIds: ["f-don-ok"] },
      ],
    });
    expect(whatIf.baseline.summary.totalEligibleDonorLinks).toBeGreaterThanOrEqual(0);
    expect(whatIf.simulated.summary.totalEligibleDonorLinks).toBe(0);

    expect(() =>
      applyScenariosToSnapshot(richSnapshot, [
        { type: "SUPPLIER_DELIVERY_DELAY", delayDays: -1 },
      ]),
    ).toThrow();
    expect(() =>
      applyScenariosToSnapshot(richSnapshot, [
        { type: "DONOR_FACILITY_UNAVAILABLE", donorFacilityIds: [] },
      ]),
    ).toThrow();
    expect(() =>
      applyScenariosToSnapshot(richSnapshot, [
        { type: "BATCH_QUARANTINED", batchIds: [] },
      ]),
    ).toThrow();
    expect(() =>
      applyScenariosToSnapshot(richSnapshot, [
        { type: "TRANSPORT_ROUTE_UNAVAILABLE", routes: [] },
      ]),
    ).toThrow();
  });

  it("handles distance engine invalid coords without throwing when requested, transport-time validation, and backtest empty holdouts", async () => {
    const svc = new DistanceRouteService({
      clock: () => "2026-12-06T00:00:00.000Z",
      simulatedFallbackProvider: new SimulatedRouteFixtureProvider({
        fixtures: [],
      }),
    });

    await expect(
      svc.resolveRoute(
        { facilityId: "f1", latitude: 999, longitude: 77 },
        { facilityId: "f2", latitude: 23, longitude: 77 },
      ),
    ).rejects.toThrow(CoordinateValidationError);

    const softOrigin = await svc.resolveRoute(
      { facilityId: "f1", latitude: 999, longitude: 77 },
      { facilityId: "f2", latitude: 23, longitude: 77 },
      { throwOnInvalidCoordinates: false },
    );
    expect(softOrigin.failure?.code).toBe("INVALID_COORDINATES");

    const softDest = await svc.resolveRoute(
      { facilityId: "f1", latitude: 23, longitude: 77 },
      { facilityId: "f2", latitude: 23, longitude: 999 },
      { throwOnInvalidCoordinates: false },
    );
    expect(softDest.failure?.code).toBe("INVALID_COORDINATES");

    expect(parseStrictTimestamp("").valid).toBe(false);
    expect(parseStrictTimestamp("2026-02-30T10:00:00Z").valid).toBe(false);
    expect(parseStrictTimestamp("2026-12-06T25:00:00Z").valid).toBe(false);
    expect(parseStrictTimestamp("2026-12-06T10:00:00+25:00").valid).toBe(false);
    expect(resolveInjectedAsOf(undefined, undefined).valid).toBe(false);
    expect(addMinutesToEpoch(Number.NaN, 5)).toBeNull();

    const emptyHoldout = runForecastBacktest(
      [
        {
          seriesId: "empty-series",
          label: "Empty Series",
          history: [],
        },
        {
          seriesId: "gap-series",
          label: "Gap Series",
          history: [
            { date: "2026-11-01", quantityConsumed: 5 },
            { date: "2026-11-02", quantityConsumed: 6 },
            { date: "2026-11-03", quantityConsumed: 4 },
            { date: "2026-11-30", quantityConsumed: 5 },
          ],
        },
      ],
      { minTrainObservations: 10, holdoutDays: 7 },
    );
    expect(emptyHoldout.seriesExcludedCount).toBe(2);
    expect(emptyHoldout.seriesEvaluatedCount).toBe(0);
    expect(emptyHoldout.models.ROLLING_AVERAGE.dailyMetrics.mae).toBeNull();
  });

  it("covers OSRM error status mapping, transport cost actual variance, partial receipt scenario, and multi-recipient contention", async () => {
    const asOf = "2026-12-06T00:00:00.000Z";
    const mkProvider = (
      impl: () => Promise<{
        ok: boolean;
        status: number;
        statusText?: string;
        json: () => Promise<unknown>;
      }>,
    ) =>
      new OsrmRoutingProvider({
        baseUrl: "https://osrm.example.test",
        fetchFn: impl as unknown as NonNullable<
          ConstructorParameters<typeof OsrmRoutingProvider>[0]["fetchFn"]
        >,
      });

    const routeReq = {
      originFacilityId: "f1",
      destinationFacilityId: "f2",
      origin: { latitude: 23.25, longitude: 77.41 },
      destination: { latitude: 23.35, longitude: 77.51 },
      transportProfile: "driving" as const,
      includeAlternatives: false,
      maxAlternatives: 1,
      includeGeometry: false,
      asOf,
    };

    const r429 = await mkProvider(async () => ({
      ok: false,
      status: 429,
      json: async () => ({}),
    })).getRoute(routeReq);
    expect(r429.ok).toBe(false);
    if (!r429.ok) expect(r429.failure.code).toBe("PROVIDER_RATE_LIMITED");

    const rNoRoute = await mkProvider(async () => ({
      ok: false,
      status: 400,
      json: async () => ({ code: "NoRoute", message: "Unreachable island" }),
    })).getRoute(routeReq);
    expect(rNoRoute.ok).toBe(false);
    if (!rNoRoute.ok) expect(rNoRoute.failure.code).toBe("UNREACHABLE_FACILITY");

    const r503 = await mkProvider(async () => ({
      ok: false,
      status: 503,
      statusText: "Service Unavailable",
      json: async () => ({ code: "Err" }),
    })).getRoute(routeReq);
    expect(r503.ok).toBe(false);
    if (!r503.ok) expect(r503.failure.code).toBe("PROVIDER_UNAVAILABLE");

    const rEmptyOk = await mkProvider(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ code: "Ok", routes: [] }),
    })).getRoute(routeReq);
    expect(rEmptyOk.ok).toBe(false);

    const rTimeout = await new OsrmRoutingProvider({
      baseUrl: "https://osrm.example.test",
      fetchFn: async () => {
        throw new DOMException("The operation was aborted.", "AbortError");
      },
    }).getRoute(routeReq);
    expect(rTimeout.ok).toBe(false);
    if (!rTimeout.ok) expect(rTimeout.failure.code).toBe("PROVIDER_TIMEOUT");

    // Transport cost variance analysis
    const estCost = evaluateTransportCost({
      evaluationId: "cost-var-1",
      currency: "INR",
      roadDistanceKm: 20,
      roadDistanceProvenance: "VERIFIED_QUOTE",
      deliveredQuantity: 50,
      pricingProfile: getSyntheticPricingProfile("AMBIENT_LIGHT_VAN"),
      requiresSpecialHandling: false,
      requiresColdChain: false,
      storageRequirement: "AMBIENT",
      estimatedTransitMinutes: 45,
      routeFeasible: true,
      additionalCharges: [],
    });

    const badCurr = compareEstimatedVsActualCost({
      estimatedCurrency: "INR",
      estimatedTotalMinor: estCost.totalEstimatedCostMinor,
      estimatedUnitCostMinor: estCost.dto.costPerUnitMinor,
      estimatedBreakdown: estCost.breakdown,
      deliveredQuantity: 50,
      actualCost: { currency: "usd", totalCostMinor: 1000 },
      config: DEFAULT_TRANSPORT_COST_CONFIG,
    });
    expect(badCurr.comparable).toBe(false);
    expect(badCurr.reasonCodes).toContain("INVALID_CURRENCY_FORMAT");

    const overBudget = compareEstimatedVsActualCost({
      estimatedCurrency: "INR",
      estimatedTotalMinor: estCost.totalEstimatedCostMinor,
      estimatedUnitCostMinor: estCost.dto.costPerUnitMinor,
      estimatedBreakdown: estCost.breakdown,
      deliveredQuantity: 50,
      actualCost: {
        currency: "INR",
        totalCostMinor: (estCost.totalEstimatedCostMinor ?? 10000) + 500000,
        actualDeliveredQuantity: 40,
        components: { FIXED_VEHICLE: 150000, DISTANCE: 100000 },
      },
      config: DEFAULT_TRANSPORT_COST_CONFIG,
    });
    expect(overBudget.comparable).toBe(true);
    expect(overBudget.direction).toBe("OVER_BUDGET");
    expect(overBudget.reasonCodes).toContain("ACTUAL_COST_OVER_BUDGET");

    // Partial receipt & error paths on scenarios
    const baseSnap: SimulationWorldSnapshot = {
      asOf,
      facilities: [
        {
          id: "f1",
          code: "F1",
          name: "Donor",
          type: "DEPOT",
          address: null,
          status: "ACTIVE",
          timezone: "UTC",
          latitude: 23.1,
          longitude: 77.1,
          storageCapabilities: ["AMBIENT"],
        },
        {
          id: "f2",
          code: "F2",
          name: "Rec A",
          type: "HOSPITAL",
          address: null,
          status: "ACTIVE",
          timezone: "UTC",
          latitude: 23.2,
          longitude: 77.2,
          storageCapabilities: ["AMBIENT"],
        },
      ],
      medicines: [
        {
          id: "m1",
          canonicalCode: "M1",
          genericName: "Med",
          displayName: "Med 1",
          strength: "500mg",
          dosageForm: "Tablet",
          unitOfMeasure: "TABLET",
          category: "ANALGESIC",
          criticality: "CRITICAL",
          storageRequirements: ["AMBIENT"],
        },
      ],
      batches: [],
      demandSeries: [],
      stockPolicies: [],
      inboundSupplies: [
        {
          referenceId: "trf-partial",
          sourceType: "TRANSFER",
          facilityId: "f2",
          donorFacilityId: "f1",
          medicineId: "m1",
          quantity: 100,
          expectedArrivalAt: "2026-12-07T00:00:00.000Z",
          status: "IN_TRANSIT",
          isConfirmed: true,
          provenance: "SIMULATED",
        },
      ],
      routes: [],
      supplierMedicines: [],
    };
    const partialRes = applyScenariosToSnapshot(baseSnap, [
      {
        type: "TRANSFER_PARTIAL_RECEIPT",
        transferReferenceId: "trf-partial",
        receivedRatio: 0.6,
      },
    ]);
    expect(partialRes.snapshot.inboundSupplies[0].quantity).toBe(60);
    expect(() =>
      applyScenariosToSnapshot(baseSnap, [
        {
          type: "TRANSFER_PARTIAL_RECEIPT",
          transferReferenceId: "missing",
          receivedGoodQuantity: 10,
        },
      ]),
    ).toThrow();
    expect(() =>
      applyScenariosToSnapshot(baseSnap, [
        { type: "EMERGENCY_CONSUMPTION_INCREASE", multiplier: -1 },
      ]),
    ).toThrow();

    // Multi-recipient contention across shared donor stock
    const recMed = {
      id: "m1",
      canonicalCode: "M1",
      genericName: "Med",
      displayName: "Med 1",
      strength: "500mg",
      dosageForm: "Tablet",
      unitOfMeasure: "TABLET",
      storageRequirements: ["AMBIENT"],
      active: true,
    };
    const recA = {
      facility: {
        id: "f2",
        code: "F2",
        name: "Rec A",
        type: "HOSPITAL",
        status: "ACTIVE",
        latitude: 23.2,
        longitude: 77.2,
        timezone: "UTC",
        storageCapabilities: ["AMBIENT"],
      },
      medicine: recMed,
      currentUsableStock: 0,
      targetStockQuantity: 60,
      safetyStockQuantity: 20,
      averageDailyUsage: 5,
      predictedStockoutAt: null,
      deliverySafetyBufferMinutes: 120,
      minRemainingShelfLifeDays: null, // triggers SHELF_LIFE_POLICY_MISSING
      urgencyTier: "CRITICAL_IMMINENT" as const,
      emergencyPriorityScore: 0.9,
    };
    const recB = {
      ...recA,
      facility: { ...recA.facility, id: "f3", code: "F3", name: "Rec B" },
      urgencyTier: "HIGH" as const,
      emergencyPriorityScore: 0.6,
    };
    const donorInput = {
      facility: {
        id: "f1",
        code: "F1",
        name: "Donor",
        type: "DEPOT",
        status: "ACTIVE",
        latitude: 23.1,
        longitude: 77.1,
        timezone: "UTC",
        storageCapabilities: ["AMBIENT"],
      },
      medicine: recMed,
      batches: [
        {
          id: "don-b1",
          facilityId: "f1",
          medicineId: "m1",
          batchNumber: "DB-1",
          expiryDate: "2027-06-01",
          qualityStatus: "RELEASED",
          physicalQuantity: 90,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
        },
      ],
      safetyStockQuantity: 10,
      averageDailyUsage: 0,
      demandDataQuality: "SUFFICIENT" as const,
      route: {
        originFacilityId: "f1",
        destinationFacilityId: "f2",
        roadDistanceKm: 15,
        travelDurationMinutes: 30,
        source: "SIMULATED" as const,
        retrievedAt: asOf,
      },
      transportProfile: {
        id: "tp-1",
        name: "Van",
        currency: "INR",
        fixedVehicleMinor: 50000,
        ratePerKmMinor: 2000,
        handlingCostMinor: 5000,
        specialHandlingMinor: 0,
        coldChainCostMinor: 0,
        supportsColdChain: true,
        maxUnitsPerTrip: 200,
        source: "CONFIGURED_SIMULATION" as const,
      },
    };
    const single = evaluateRedistributionForRecipient({
      asOf,
      recipient: recA,
      candidateDonors: [donorInput],
    });
    expect(single.requiresHumanReview).toBe(true);

    const multi = evaluateMultiRecipientRedistribution({
      asOf,
      recipients: [recA, recB],
      donorPool: [donorInput],
      routeMatrix: {
        "f1->f2": donorInput.route,
        "f1->f3": { ...donorInput.route, destinationFacilityId: "f3" },
      },
    });
    expect(multi.assignments).toHaveLength(2);
    expect(multi.assignments[0].allocatedTransferQuantity).toBe(60);
    expect(multi.assignments[1].allocatedTransferQuantity).toBe(20);
  });

  it("enforces emergency config validation, supplier selection tie-breakers, scenario filter guards, and transport cost validation boundaries", async () => {
    const asOf = "2026-12-06T00:00:00.000Z";

    // Emergency config validation branches
    expect(() =>
      createEmergencyPrioritisationConfig({
        stockoutThresholds: { coverageHorizonDays: 0 },
      }),
    ).toThrow(EmergencyConfigValidationError);
    expect(() =>
      createEmergencyPrioritisationConfig({
        demandSurgeThresholds: { moderateRatio: 2, highRatio: 1.5, extremeRatio: 3 },
      }),
    ).toThrow(EmergencyConfigValidationError);
    expect(() =>
      createEmergencyPrioritisationConfig({
        demandSurgeThresholds: { highZScore: 2, extremeZScore: 1 },
      }),
    ).toThrow(EmergencyConfigValidationError);
    expect(() =>
      createEmergencyPrioritisationConfig({ safetyOverrideImmediateHours: 9999 }),
    ).toThrow(EmergencyConfigValidationError);
    expect(() =>
      createEmergencyPrioritisationConfig({ criticalityScores: { CRITICAL: 1.5 } }),
    ).toThrow(EmergencyConfigValidationError);
    expect(() =>
      createEmergencyPrioritisationConfig({ serviceUnitWeights: { INTENSIVE_CARE: -0.1 } }),
    ).toThrow(EmergencyConfigValidationError);
    expect(() =>
      createEmergencyPrioritisationConfig({ missingCriticalityFallbackScore: 2 }),
    ).toThrow(EmergencyConfigValidationError);
    expect(() =>
      createEmergencyPrioritisationConfig({ missingServiceDependencyFallbackScore: -1 }),
    ).toThrow(EmergencyConfigValidationError);
    expect(() =>
      createEmergencyPrioritisationConfig({ singleSourceBonus: 2 }),
    ).toThrow(EmergencyConfigValidationError);
    expect(() =>
      createEmergencyPrioritisationConfig({ substituteMitigationFactor: 0 }),
    ).toThrow(EmergencyConfigValidationError);

    // Supplier selection unavailability, preferred override, and ID tie-breaker
    const cfg = resolveProcurementConfig({ preferredSupplierId: "sup-b" });
    const sel = selectSupplierOffer(
      "med-1",
      [
        {
          supplierId: "sup-a",
          supplierCode: "SA",
          supplierName: "Sup A",
          medicineId: "med-1",
          supplierStatus: "ACTIVE",
          isAvailable: false,
          leadTimeDays: 2,
          minimumOrderQuantity: 10,
          packSize: 10,
          unitCostMinor: 100,
          currency: "INR",
        },
        {
          supplierId: "sup-c",
          supplierCode: "SC",
          supplierName: "Sup C",
          medicineId: "med-1",
          supplierStatus: "ACTIVE",
          isAvailable: true,
          leadTimeDays: 5,
          minimumOrderQuantity: 10,
          packSize: 10,
          unitCostMinor: 500,
          currency: "INR",
        },
        {
          supplierId: "sup-b",
          supplierCode: "SB",
          supplierName: "Sup B",
          medicineId: "med-1",
          supplierStatus: "ACTIVE",
          isAvailable: true,
          leadTimeDays: 5,
          minimumOrderQuantity: 10,
          packSize: 10,
          unitCostMinor: 600,
          currency: "INR",
        },
      ],
      cfg,
    );
    expect(sel.supplierId).toBe("sup-b");
    expect(sel.rejectedOffers.map((r) => r.reason)).toContain("OFFER_UNAVAILABLE");

    const tieById = selectSupplierOffer(
      "med-1",
      [
        {
          supplierId: "sup-z",
          supplierCode: "SZ",
          supplierName: "Sup Z",
          medicineId: "med-1",
          supplierStatus: "ACTIVE",
          isAvailable: true,
          leadTimeDays: 5,
          minimumOrderQuantity: 10,
          packSize: 10,
          unitCostMinor: 500,
          currency: "INR",
        },
        {
          supplierId: "sup-a",
          supplierCode: "SA",
          supplierName: "Sup A",
          medicineId: "med-1",
          supplierStatus: "ACTIVE",
          isAvailable: true,
          leadTimeDays: 5,
          minimumOrderQuantity: 10,
          packSize: 10,
          unitCostMinor: 500,
          currency: "INR",
        },
      ],
      resolveProcurementConfig(),
    );
    expect(tieById.supplierId).toBe("sup-a");

    // Redistribution inactive recipient facility & inactive medicine
    const baseMed = {
      id: "m1",
      canonicalCode: "M1",
      genericName: "Med",
      displayName: "Med",
      strength: "10mg",
      dosageForm: "TAB",
      unitOfMeasure: "TAB",
      storageRequirements: ["AMBIENT"],
      active: true,
    };
    const inactiveRec = evaluateRedistributionForRecipient({
      asOf,
      recipient: {
        facility: {
          id: "f-inact",
          code: "FINACT",
          name: "Inactive",
          type: "PHC",
          status: "INACTIVE",
          latitude: 23,
          longitude: 77,
          timezone: "UTC",
          storageCapabilities: ["AMBIENT"],
        },
        medicine: baseMed,
        currentUsableStock: 0,
        targetStockQuantity: 20,
        safetyStockQuantity: 10,
        averageDailyUsage: 2,
        predictedStockoutAt: null,
        deliverySafetyBufferMinutes: 60,
        minRemainingShelfLifeDays: 10,
      },
      candidateDonors: [],
    });
    expect(inactiveRec.explanationCodes).toContain("RECIPIENT_FACILITY_INACTIVE");

    const inactiveMed = evaluateRedistributionForRecipient({
      asOf,
      recipient: {
        facility: {
          id: "f-act",
          code: "FACT",
          name: "Active",
          type: "PHC",
          status: "ACTIVE",
          latitude: 23,
          longitude: 77,
          timezone: "UTC",
          storageCapabilities: ["AMBIENT"],
        },
        medicine: { ...baseMed, active: false },
        currentUsableStock: 0,
        targetStockQuantity: 20,
        safetyStockQuantity: 10,
        averageDailyUsage: 2,
        predictedStockoutAt: null,
        deliverySafetyBufferMinutes: 60,
        minRemainingShelfLifeDays: 10,
      },
      candidateDonors: [],
    });
    expect(inactiveMed.explanationCodes).toContain("MEDICINE_INACTIVE");

    // Scenarios edge filters + error paths
    const snap: SimulationWorldSnapshot = {
      asOf,
      facilities: [
        {
          id: "f1",
          code: "F1",
          name: "Fac 1",
          type: "HOSPITAL",
          address: null,
          status: "ACTIVE",
          timezone: "UTC",
          latitude: 23.1,
          longitude: 77.1,
          storageCapabilities: ["AMBIENT"],
        },
      ],
      medicines: [
        {
          id: "m1",
          canonicalCode: "M1",
          genericName: "Med",
          displayName: "Med 1",
          strength: "500mg",
          dosageForm: "TAB",
          unitOfMeasure: "TAB",
          category: "ANALGESIC",
          criticality: "CRITICAL",
          storageRequirements: ["AMBIENT"],
        },
      ],
      batches: [],
      demandSeries: [
        {
          facilityId: "f1",
          medicineId: "m1",
          consumptionHistory: [
            { date: "2026-12-04", quantityConsumed: null },
            { date: "2026-12-05", quantityConsumed: 10 },
          ],
        },
      ],
      stockPolicies: [],
      inboundSupplies: [
        {
          referenceId: "po-ref-1",
          sourceType: "PURCHASE_ORDER",
          facilityId: "f1",
          supplierId: "sup-1",
          medicineId: "m1",
          quantity: 100,
          expectedArrivalAt: "2026-12-08T00:00:00.000Z",
          status: "APPROVED",
          isConfirmed: true,
          provenance: "SIMULATED",
        },
      ],
      routes: [],
      supplierMedicines: [
        {
          supplierId: "sup-1",
          medicineId: "m1",
          leadTimeDays: 4,
          minimumOrderQuantity: 10,
          packSize: 10,
          unitCostMinor: 100,
          currency: "INR",
        },
      ],
    };

    const delayed = applyScenariosToSnapshot(snap, [
      {
        type: "SUPPLIER_DELIVERY_DELAY",
        delayDays: 3,
        referenceIds: ["po-ref-1"],
        supplierIds: ["sup-1"],
        facilityIds: ["f1"],
        medicineIds: ["m1"],
      },
      {
        type: "EMERGENCY_CONSUMPTION_INCREASE",
        facilityIds: ["f1"],
        multiplier: 1.5,
      },
    ]);
    expect(delayed.snapshot.supplierMedicines[0].leadTimeDays).toBe(7);
    expect(() =>
      applyScenariosToSnapshot(snap, [
        { type: "DEMAND_INCREASE", multiplier: -1 },
      ]),
    ).toThrow();
    expect(() =>
      applyScenariosToSnapshot(snap, [
        { type: "EMERGENCY_CONSUMPTION_INCREASE", additionalDailyUnits: -5 },
      ]),
    ).toThrow();
    expect(() =>
      applyScenariosToSnapshot(snap, [
        {
          type: "TRANSFER_PARTIAL_RECEIPT",
          transferReferenceId: "missing",
          receivedRatio: 2,
        },
      ]),
    ).toThrow();

    // Backtest sparse holdout & short training windows
    const back = runForecastBacktest(
      [
        {
          seriesId: "short",
          history: [
            { date: "2026-11-28", quantityConsumed: 5 },
            { date: "2026-11-29", quantityConsumed: 6 },
            { date: "2026-11-30", quantityConsumed: 4 },
          ],
        },
        {
          seriesId: "sparse-holdout",
          history: [
            ...Array.from({ length: 10 }, (_, idx) => ({
              date: addDaysIsoDate("2026-11-01", idx),
              quantityConsumed: 10,
            })),
            { date: "2026-11-12", quantityConsumed: 12 },
          ],
        },
      ],
      { minTrainObservations: 7, holdoutDays: 2 },
    );
    expect(back.seriesEvaluatedCount).toBe(1);

    // Distance engine option guards + Transport cost invalid input handling
    const dsvc = new DistanceRouteService({
      simulatedFallbackProvider: new SimulatedRouteFixtureProvider({
        fixtures: [],
      }),
    });
    await expect(
      dsvc.resolveRoute(
        { facilityId: "f1", latitude: 23, longitude: 77 },
        { facilityId: "f2", latitude: 24, longitude: 78 },
      ),
    ).rejects.toThrow();
    await expect(
      dsvc.resolveRoute(
        { facilityId: "f1", latitude: 23, longitude: 77 },
        { facilityId: "f2", latitude: 24, longitude: 78 },
        { asOf: "bad-ts" },
      ),
    ).rejects.toThrow();
    await expect(
      dsvc.resolveRoute(
        { facilityId: "f1", latitude: 23, longitude: 77 },
        { facilityId: "f2", latitude: 24, longitude: 78 },
        { asOf, maxAlternatives: -1 },
      ),
    ).rejects.toThrow();

    const invalidCost = evaluateTransportCost({
      evaluationId: "bad-1",
      currency: "INR",
      roadDistanceKm: -5,
      roadDistanceProvenance: "VERIFIED_QUOTE",
      deliveredQuantity: 0,
      pricingProfile: getSyntheticPricingProfile("AMBIENT_LIGHT_VAN"),
      requiresSpecialHandling: false,
      requiresColdChain: true,
      storageRequirement: "UNKNOWN_STORAGE" as unknown as "AMBIENT",
      estimatedTransitMinutes: -1,
      routeFeasible: false,
      additionalCharges: [{ code: "TOLL", label: "Toll", amountMinor: -10, currency: "INR" }],
    });
    expect(invalidCost.eligible).toBe(false);
  });

  it("closes remaining transport-time, simulation ranking, donor oversubscription, and scenario filter guards", () => {
    const asOf = "2026-12-06T00:00:00.000Z";

    // Invalid loading and receiving duration overrides
    expect(
      calculateLoadingHandlingMinutes(
        undefined,
        { loadingHandlingMinutes: -5 },
        DEFAULT_TRANSPORT_TIME_CONFIG,
      ).valid,
    ).toBe(false);
    expect(
      calculateReceivingMinutes(
        undefined,
        { receivingMinutes: Number.NaN },
        DEFAULT_TRANSPORT_TIME_CONFIG,
      ).valid,
    ).toBe(false);

    // Simulation evaluator feasible candidate & supplier sort tie-breakers + empty batch sorting
    const simTieSnap: SimulationWorldSnapshot = {
      asOf,
      facilities: [
        {
          id: "rec",
          code: "REC",
          name: "Recipient",
          type: "HOSPITAL",
          address: null,
          status: "ACTIVE",
          timezone: "UTC",
          latitude: 23.0,
          longitude: 77.0,
          storageCapabilities: ["AMBIENT"],
        },
        {
          id: "don-1",
          code: "D1",
          name: "Donor 1",
          type: "DEPOT",
          address: null,
          status: "ACTIVE",
          timezone: "UTC",
          latitude: 23.1,
          longitude: 77.1,
          storageCapabilities: ["AMBIENT"],
        },
        {
          id: "don-2",
          code: "D2",
          name: "Donor 2",
          type: "DEPOT",
          address: null,
          status: "ACTIVE",
          timezone: "UTC",
          latitude: 23.2,
          longitude: 77.2,
          storageCapabilities: ["AMBIENT"],
        },
      ],
      medicines: [
        {
          id: "m1",
          canonicalCode: "M1",
          genericName: "Med",
          displayName: "Med",
          strength: "100mg",
          dosageForm: "TAB",
          unitOfMeasure: "TAB",
          category: "GEN",
          criticality: "HIGH",
          storageRequirements: ["AMBIENT"],
        },
      ],
      batches: [
        {
          id: "b-rec-1",
          facilityId: "rec",
          medicineId: "m1",
          batchNumber: "R1",
          expiryDate: "2027-06-01",
          receivedAt: "2026-11-05T00:00:00.000Z",
          qualityStatus: "RELEASED",
          physicalQuantity: 5,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
          usableAvailableQuantity: 5,
        },
        {
          id: "b-rec-2",
          facilityId: "rec",
          medicineId: "m1",
          batchNumber: "R2",
          expiryDate: "2027-06-01",
          receivedAt: "2026-11-01T00:00:00.000Z",
          qualityStatus: "RELEASED",
          physicalQuantity: 5,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
          usableAvailableQuantity: 5,
        },
        {
          id: "b-d1",
          facilityId: "don-1",
          medicineId: "m1",
          batchNumber: "D1-B",
          expiryDate: "2027-06-01",
          qualityStatus: "RELEASED",
          physicalQuantity: 200,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
          usableAvailableQuantity: 200,
        },
        {
          id: "b-d2",
          facilityId: "don-2",
          medicineId: "m1",
          batchNumber: "D2-B",
          expiryDate: "2027-06-01",
          qualityStatus: "RELEASED",
          physicalQuantity: 300,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
          usableAvailableQuantity: 300,
        },
      ],
      stockPolicies: [
        {
          facilityId: "rec",
          medicineId: "m1",
          safetyStockQuantity: 20,
          targetStockQuantity: 100,
          reviewPeriodDays: 7,
          minRemainingShelfLifeAtArrivalDays: 30,
        },
        {
          facilityId: "don-1",
          medicineId: "m1",
          safetyStockQuantity: 10,
          targetStockQuantity: 40,
        },
        {
          facilityId: "don-2",
          medicineId: "m1",
          safetyStockQuantity: 10,
          targetStockQuantity: 40,
        },
      ],
      demandSeries: [
        {
          facilityId: "rec",
          medicineId: "m1",
          consumptionHistory: [{ date: "2026-12-05", quantityConsumed: 10 }],
        },
      ],
      inboundSupplies: [
        {
          referenceId: "trf-partial-test",
          sourceType: "TRANSFER",
          facilityId: "rec",
          donorFacilityId: "don-1",
          medicineId: "m1",
          quantity: 40,
          expectedArrivalAt: "2026-12-07T00:00:00.000Z",
          status: "IN_TRANSIT",
          isConfirmed: true,
          provenance: "SIMULATED",
        },
      ],
      routes: [
        {
          originFacilityId: "don-1",
          destinationFacilityId: "rec",
          roadDistanceKm: 10,
          straightLineDistanceKm: 8,
          travelDurationMinutes: 20,
          source: "SIMULATED",
          retrievedAt: asOf,
        },
        {
          originFacilityId: "don-2",
          destinationFacilityId: "rec",
          roadDistanceKm: 10,
          straightLineDistanceKm: 8,
          travelDurationMinutes: 20,
          source: "SIMULATED",
          retrievedAt: asOf,
        },
      ],
      supplierMedicines: [
        {
          supplierId: "s-z",
          medicineId: "m1",
          leadTimeDays: 5,
          minimumOrderQuantity: 10,
          packSize: 10,
          unitCostMinor: 500,
          currency: "INR",
          isPreferred: false,
        },
        {
          supplierId: "s-a",
          medicineId: "m1",
          leadTimeDays: 5,
          minimumOrderQuantity: 10,
          packSize: 10,
          unitCostMinor: 500,
          currency: "INR",
          isPreferred: false,
        },
        {
          supplierId: "s-p",
          medicineId: "m1",
          leadTimeDays: 7,
          minimumOrderQuantity: 10,
          packSize: 10,
          unitCostMinor: 600,
          currency: "INR",
          isPreferred: true,
        },
      ],
    };

    const simEval = evaluateSimulationWorld(simTieSnap, "BASELINE_SNAPSHOT");
    const recEval = simEval.items.find((i) => i.facilityId === "rec");
    expect(recEval?.donorEligibility.bestDonorFacilityId).toBe("don-1");
    expect(recEval?.donorEligibility.eligibleDonorCount).toBe(2);

    // Scenarios partial quarantine + demand filter non-match + invalid quarantineQuantity
    const partQuar = applyScenariosToSnapshot(simTieSnap, [
      {
        type: "DEMAND_INCREASE",
        facilityIds: ["don-1"],
        medicineIds: ["other-med"],
        multiplier: 1.2,
      },
      {
        type: "SUPPLIER_DELIVERY_DELAY",
        delayDays: 2,
        referenceIds: ["nonexistent-po"],
        supplierIds: ["other-sup"],
        facilityIds: ["don-2"],
        medicineIds: ["other-med"],
      },
      {
        type: "BATCH_QUARANTINED",
        batchIds: ["b-d1"],
        quarantineQuantity: 25,
      },
    ]);
    const bD1After = partQuar.snapshot.batches.find((b) => b.id === "b-d1");
    expect(bD1After?.usableAvailableQuantity).toBe(175);
    expect(() =>
      applyScenariosToSnapshot(simTieSnap, [
        { type: "BATCH_QUARANTINED", batchIds: ["b-d1"], quarantineQuantity: -1 },
      ]),
    ).toThrow();
    expect(() =>
      applyScenariosToSnapshot(simTieSnap, [
        { type: "TRANSFER_PARTIAL_RECEIPT", transferReferenceId: "trf-partial-test", receivedGoodQuantity: 999 },
      ]),
    ).toThrow();
    expect(() =>
      applyScenariosToSnapshot(simTieSnap, [
        { type: "TRANSFER_PARTIAL_RECEIPT", transferReferenceId: "trf-partial-test" },
      ]),
    ).toThrow();

    // Inventory-surplus error & oversubscribed checks
    expect(() => extractUtcIsoDate("not-a-timestamp")).toThrow();
    const redCfg = createRedistributionConfig();
    expect(() =>
      evaluateDonorInventoryAndSurplus(
        {
          facility: {
            id: "f1",
            code: "F1",
            name: "F1",
            type: "DEPOT",
            status: "ACTIVE",
            latitude: 23,
            longitude: 77,
            timezone: "UTC",
            storageCapabilities: ["AMBIENT"],
          },
          medicine: {
            id: "m1",
            canonicalCode: "M1",
            genericName: "Med",
            displayName: "Med",
            strength: "10mg",
            dosageForm: "TAB",
            unitOfMeasure: "TAB",
            storageRequirements: ["AMBIENT"],
            active: true,
          },
          batches: [],
          safetyStockQuantity: 10,
          donorReviewPeriodDays: -1,
          averageDailyUsage: 1,
          demandDataQuality: "SUFFICIENT",
          route: null,
          transportProfile: null,
        },
        asOf,
        redCfg,
      ),
    ).toThrow(/donor review period/i);

    const needRes = evaluateRecipientNeedAtArrival(
      {
        facility: {
          id: "rec",
          code: "REC",
          name: "Rec",
          type: "HOSPITAL",
          status: "ACTIVE",
          latitude: 23,
          longitude: 77,
          timezone: "UTC",
          storageCapabilities: ["AMBIENT"],
        },
        medicine: {
          id: "m1",
          canonicalCode: "M1",
          genericName: "Med",
          displayName: "Med",
          strength: "10mg",
          dosageForm: "TAB",
          unitOfMeasure: "TAB",
          storageRequirements: ["AMBIENT"],
          active: true,
        },
        currentUsableStock: 10,
        targetStockQuantity: 50,
        safetyStockQuantity: 20,
        averageDailyUsage: 5,
        predictedStockoutAt: null,
        deliverySafetyBufferMinutes: 60,
        minRemainingShelfLifeDays: 10,
        confirmedInbound: [
          {
            referenceId: "po-u",
            sourceType: "PURCHASE_ORDER",
            remainingQuantity: 15,
            expectedArrivalAt: "2026-12-08T00:00:00.000Z",
            isConfirmed: false,
          },
          {
            referenceId: "po-z",
            sourceType: "PURCHASE_ORDER",
            remainingQuantity: 0,
            expectedArrivalAt: "2026-12-08T00:00:00.000Z",
            isConfirmed: true,
          },
          {
            referenceId: "po-late",
            sourceType: "PURCHASE_ORDER",
            remainingQuantity: 10,
            expectedArrivalAt: "2026-12-01T00:00:00.000Z",
            isConfirmed: true,
          },
        ],
      },
      asOf,
      asOf,
    );
    expect(needRes.explanations.map((e) => e.code)).toEqual(
      expect.arrayContaining([
        "UNCONFIRMED_INBOUND_EXCLUDED",
        "OVERDUE_INBOUND_EXCLUDED",
      ]),
    );

    // Transport-time primary vs alternative route tie-breakers & unavailable routes
    const baseRoute = {
      routeId: "r-main",
      label: "Main",
      originFacilityId: "f1",
      destinationFacilityId: "f2",
      straightLineDistanceKm: 20,
      roadDistanceKm: 25,
      travelDurationMinutes: 180,
      source: "OSRM" as const,
      retrievedAt: asOf,
    };
    const noFeasible = calculateTransportTime({
      asOf,
      predictedStockoutAt: null,
      route: { ...baseRoute, travelDurationMinutes: null, roadDistanceKm: null, source: "UNAVAILABLE" },
      alternativeRoutes: [
        { ...baseRoute, routeId: "r-alt", travelDurationMinutes: null, roadDistanceKm: null, source: "UNAVAILABLE" },
      ],
    });
    expect(noFeasible.transportEstimateDto.feasibility).toBe("UNKNOWN");

    const fasterAlt = calculateTransportTime({
      asOf,
      predictedStockoutAt: null,
      route: baseRoute,
      alternativeRoutes: [
        { ...baseRoute, routeId: "r-fast", travelDurationMinutes: 40 },
        { ...baseRoute, routeId: "r-tie-sim", travelDurationMinutes: 40, source: "SIMULATED" },
      ],
    });
    expect(fasterAlt.selectedRouteId).toBe("r-fast");

    const coldAvoid = calculateTransportTime({
      asOf,
      predictedStockoutAt: null,
      route: baseRoute,
      alternativeRoutes: [
        { ...baseRoute, routeId: "r-cold-ok", travelDurationMinutes: 45 },
      ],
      handlingContext: {
        requiresColdChain: true,
        maxColdChainTransitMinutes: 60,
      },
    });
    expect(coldAvoid.selectedRouteId).toBe("r-cold-ok");

    // Donor inventory-surplus receivedAt tie-breakers & oversubscribed facility reservation
    const tieBatches = evaluateDonorInventoryAndSurplus(
      {
        facility: {
          id: "f1",
          code: "F1",
          name: "Donor",
          type: "DEPOT",
          status: "ACTIVE",
          latitude: 23,
          longitude: 77,
          timezone: "UTC",
          storageCapabilities: ["AMBIENT"],
        },
        medicine: {
          id: "m1",
          canonicalCode: "M1",
          genericName: "Med",
          displayName: "Med",
          strength: "10mg",
          dosageForm: "TAB",
          unitOfMeasure: "TAB",
          storageRequirements: ["AMBIENT"],
          active: true,
        },
        batches: [
          {
            id: "b-no-rec",
            facilityId: "f1",
            medicineId: "m1",
            batchNumber: "B0",
            expiryDate: "2027-06-01",
            receivedAt: null,
            qualityStatus: "RELEASED",
            physicalQuantity: 30,
            reservedQuantity: 0,
            quarantinedQuantity: 0,
            expiredQuantity: 0,
          },
          {
            id: "b-with-rec",
            facilityId: "f1",
            medicineId: "m1",
            batchNumber: "B1",
            expiryDate: "2027-06-01",
            receivedAt: "2026-11-01T00:00:00.000Z",
            qualityStatus: "RELEASED",
            physicalQuantity: 30,
            reservedQuantity: 0,
            quarantinedQuantity: 0,
            expiredQuantity: 0,
          },
        ],
        safetyStockQuantity: 10,
        averageDailyUsage: 1,
        demandDataQuality: "SUFFICIENT",
        existingReservations: [
          {
            transferId: "t-other-fac",
            donorFacilityId: "f-other",
            medicineId: "m1",
            reservedQuantity: 10,
            status: "RESERVED",
          },
          {
            transferId: "t-other-med",
            donorFacilityId: "f1",
            medicineId: "m-other",
            reservedQuantity: 10,
            status: "RESERVED",
          },
          {
            transferId: "t-oversub",
            donorFacilityId: "f1",
            medicineId: "m1",
            donorBatchId: null,
            reservedQuantity: 80,
            status: "RESERVED",
          },
        ],
        route: null,
        transportProfile: null,
      },
      asOf,
      redCfg,
    );
    expect(tieBatches.fefoBatches[0].batch.id).toBe("b-with-rec");
    expect(tieBatches.inventory.effectiveUsableAfterExternalReservations).toBe(0);
  });
});
