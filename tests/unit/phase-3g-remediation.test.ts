import { describe, expect, it, vi } from "vitest";
import {
  createDistanceRouteService,
  createDefaultSimulatedRouteFixtures,
  SimulatedRouteFixtureProvider,
  InMemoryRouteCache,
  OsrmRoutingProvider,
  toRouteDTO,
  evaluateRouteSuitability,
  type RoutingProvider,
} from "@/domain/logistics/distance";
import { calculateTransportTime } from "@/domain/logistics/transport-time";
import {
  evaluateTransportCost,
  roundToMinorUnit,
  getSyntheticPricingProfile,
} from "@/domain/logistics/transport-cost";
import {
  evaluateRedistributionForRecipient,
  evaluateMultiRecipientRedistribution,
  type CandidateDonorInput,
  type RecipientRequirementInput,
  type FacilityProfile,
} from "@/domain/redistribution";

type Mutable<T> = T extends object
  ? { -readonly [K in keyof T]: Mutable<T[K]> }
  : T;

const asOf = "2026-12-06T08:00:00.000Z";
const facility = (
  id: string,
  timezone = "Asia/Kolkata",
): Mutable<FacilityProfile> => ({
  id,
  code: id,
  name: id,
  type: "HOSPITAL",
  status: "ACTIVE",
  timezone,
  latitude: 23.2599,
  longitude: 77.4126,
  storageCapabilities: ["AMBIENT", "REFRIGERATED_2_8C"],
  handlingCapabilities: ["NONE"],
});
function recipient(): Mutable<RecipientRequirementInput> {
  return {
    facility: facility("recipient"),
    medicine: {
      id: "medicine",
      canonicalCode: "SYNTHETIC",
      genericName: "Synthetic",
      displayName: "Synthetic",
      strength: "1g",
      dosageForm: "VIAL",
      unitOfMeasure: "VIAL",
      storageRequirements: ["AMBIENT"],
      handlingRestrictions: ["NONE"],
      active: true,
    },
    currentUsableStock: 0,
    targetStockQuantity: 100,
    safetyStockQuantity: 10,
    averageDailyUsage: 10,
    predictedStockoutAt: null,
    deliverySafetyBufferMinutes: 0,
    minRemainingShelfLifeDays: 1,
  };
}
function donor(): Mutable<CandidateDonorInput> {
  return {
    facility: facility("donor"),
    medicine: recipient().medicine,
    batches: [
      {
        id: "batch",
        facilityId: "donor",
        medicineId: "medicine",
        batchNumber: "SYN-1",
        expiryDate: "2027-06-01",
        qualityStatus: "RELEASED",
        physicalQuantity: 300,
        reservedQuantity: 0,
        quarantinedQuantity: 0,
        expiredQuantity: 0,
      },
    ],
    safetyStockQuantity: 10,
    averageDailyUsage: 1,
    demandDataQuality: "SUFFICIENT",
    route: {
      originFacilityId: "donor",
      destinationFacilityId: "recipient",
      roadDistanceKm: 4.5,
      travelDurationMinutes: 14,
      source: "SIMULATED",
      retrievedAt: asOf,
    },
    transportTiming: {
      dispatchPreparationMinutes: 30,
      loadingHandlingMinutes: 20,
      receivingHandlingMinutes: 20,
    },
    transportProfile: {
      ...getSyntheticPricingProfile("AMBIENT_LIGHT_VAN"),
      fixedVehicleMinor: 15000,
      ratePerKmMinor: 1800,
      handlingCostMinor: 5000,
      specialHandlingMinor: 3000,
      coldChainCostMinor: 0,
      supportedStorageCapabilities: ["AMBIENT", "REFRIGERATED_2_8C"],
      supportedHandlingCapabilities: ["NONE"],
      source: "CONFIGURED_SIMULATION",
    },
  };
}
function evaluate(r = recipient(), d = donor(), clock = asOf) {
  return evaluateRedistributionForRecipient({
    asOf: clock,
    recipient: r,
    candidateDonors: [d],
  });
}
const routeInput = {
  source: "SIMULATED" as const,
  retrievedAt: asOf,
  travelDurationMinutes: 14,
};
const coldInput = () => ({
  currency: "INR",
  roadDistanceKm: 4.5,
  deliveredQuantity: 10,
  pricingProfile: getSyntheticPricingProfile("COLD_CHAIN_VAN"),
  storageRequirement: "REFRIGERATED_2_8C" as const,
});

// Reproduces the supplied Phase 3G findings and adversarial boundaries through public entry points.
describe("Phase 3G-R route findings", () => {
  it.each([
    ["DEMO-B", 23.28, 77.39, 4.5, 14],
    ["DEMO-C", 23.25, 77.45, 5.6, 18],
  ] as const)(
    "G01 approved fixture %s",
    async (id, latitude, longitude, km, minutes) => {
      const service = createDistanceRouteService({
        simulatedFallbackProvider: new SimulatedRouteFixtureProvider({
          fixtures: createDefaultSimulatedRouteFixtures(),
        }),
      });
      const result = await service.resolveRoute(
        { facilityId: id, latitude, longitude },
        { facilityId: "DEMO-A", latitude: 23.2599, longitude: 77.4126 },
        { asOf },
      );
      expect(result.failure).toBeNull();
      expect([result.roadDistanceKm, result.travelDurationMinutes]).toEqual([
        km,
        minutes,
      ]);
      expect(result.sourceMetadata.isSimulated).toBe(true);
    },
  );
  it("G02 uses the portable OSRM alternatives boolean", () => {
    const provider = new OsrmRoutingProvider({ baseUrl: "https://osrm.test" });
    const url = provider.buildRouteUrl({
      originFacilityId: "a",
      destinationFacilityId: "b",
      origin: { latitude: 0, longitude: 0 },
      destination: { latitude: 0, longitude: 1 },
      transportProfile: "driving",
      includeAlternatives: true,
      maxAlternatives: 2,
      includeGeometry: false,
      asOf,
    });
    expect(new URL(url).searchParams.get("alternatives")).toBe("true");
  });
  it("G03 rejects geographically impossible provider routes and keeps fallback labelled", async () => {
    const bad: RoutingProvider = {
      name: "bad",
      providerKind: "OSRM",
      getRoute: async () => ({
        ok: true,
        providerKind: "OSRM",
        providerName: "bad",
        retrievedAt: asOf,
        routes: [
          { routeId: "bad", roadDistanceMeters: 1, travelDurationSeconds: 1 },
        ],
      }),
    };
    const service = createDistanceRouteService({
      primaryProvider: bad,
      simulatedFallbackProvider: new SimulatedRouteFixtureProvider({
        fixtures: createDefaultSimulatedRouteFixtures(),
      }),
    });
    const result = await service.resolveRoute(
      { facilityId: "DEMO-B", latitude: 23.28, longitude: 77.39 },
      { facilityId: "DEMO-A", latitude: 23.2599, longitude: 77.4126 },
      { asOf },
    );
    expect(result.providerAttempts[0].failureCode).toBe(
      "PROVIDER_INVALID_RESPONSE",
    );
    expect(result.sourceMetadata).toMatchObject({
      isSimulated: true,
      fallbackApplied: true,
    });
  });
  it("G04 retains simulated cache provenance in the DTO and downstream ETA", async () => {
    const cache = new InMemoryRouteCache();
    const service = createDistanceRouteService({
      primaryProvider: new SimulatedRouteFixtureProvider({
        fixtures: createDefaultSimulatedRouteFixtures(),
      }),
      cache,
    });
    const origin = { facilityId: "DEMO-B", latitude: 23.28, longitude: 77.39 };
    const destination = {
      facilityId: "DEMO-A",
      latitude: 23.2599,
      longitude: 77.4126,
    };
    await service.resolveRoute(origin, destination, { asOf });
    const cached = await service.resolveRoute(origin, destination, { asOf });
    const route = toRouteDTO(cached);
    expect(route).toMatchObject({
      source: "CACHE",
      originalSource: "SIMULATED",
      retrievedAt: asOf,
    });
    const eta = calculateTransportTime({
      asOf,
      route,
      predictedStockoutAt: null,
    });
    expect(eta.confidenceIndicator.provenance).toBe("SIMULATED_ESTIMATE");
    expect(eta.breakdown.isTravelUncertain).toBe(true);
    expect(eta.confidenceIndicator.confidenceScore).toBeLessThanOrEqual(0.55);
  });
  it("G05 isolates alternative limits in cache keys", async () => {
    const getRoute = vi.fn<RoutingProvider["getRoute"]>(async () => ({
      ok: true,
      providerKind: "OSRM",
      providerName: "mock",
      retrievedAt: asOf,
      routes: [
        {
          routeId: "one",
          roadDistanceMeters: 5000,
          travelDurationSeconds: 840,
        },
      ],
    }));
    const service = createDistanceRouteService({
      primaryProvider: { name: "mock", providerKind: "OSRM", getRoute },
      cache: new InMemoryRouteCache(),
    });
    const point = { facilityId: "a", latitude: 0, longitude: 0 };
    await service.resolveRoute(
      point,
      { ...point, facilityId: "b" },
      { asOf, maxAlternatives: 1 },
    );
    await service.resolveRoute(
      point,
      { ...point, facilityId: "b" },
      { asOf, maxAlternatives: 2 },
    );
    expect(getRoute).toHaveBeenCalledTimes(2);
  });
  it("G06 does not verify cold chain from travel alone", () => {
    const route = {
      roadDistanceKm: 4.5,
      travelDurationMinutes: 14,
      detourRatio: 1.3,
      roadClasses: [],
    };
    const source = {
      isSimulated: true,
      isRoadDistanceAvailable: true,
      fallbackApplied: false,
    };
    expect(
      evaluateRouteSuitability(route, source, {
        requiresColdChain: true,
        maxColdChainTransitMinutes: 80,
      }).status,
    ).toBe("UNKNOWN");
    expect(
      evaluateRouteSuitability(route, source, {
        requiresColdChain: true,
        maxColdChainTransitMinutes: 80,
        nonTravelMinutes: 70,
      }).feasible,
    ).toBe(false);
  });
});

describe("Phase 3G-R time and cost source verification", () => {
  it.each([null, -1, NaN, Infinity])(
    "G07 unknown/invalid duration %s cannot become ON_TIME",
    (duration) => {
      expect(
        calculateTransportTime({
          asOf,
          route: { ...routeInput, travelDurationMinutes: duration },
          predictedStockoutAt: null,
        }).deadline.feasibility,
      ).toBe("UNKNOWN");
    },
  );
  it("G08 explicit deadline wins when stockout deadline is absent", () => {
    const result = calculateTransportTime({
      asOf,
      route: routeInput,
      predictedStockoutAt: null,
      explicitDeliveryDeadlineAt: asOf,
    });
    expect(result.deadline.feasibility).toBe("LATE");
    expect(result.deadline.deadlineMarginMinutes).toBe(-84);
  });
  it("G09 complete duration includes handling in cold-chain checks", () => {
    const result = calculateTransportTime({
      asOf,
      route: routeInput,
      predictedStockoutAt: null,
      operationalOverrides: {
        dispatchPreparationMinutes: 30,
        loadingHandlingMinutes: 20,
        receivingMinutes: 20,
      },
      handlingContext: {
        requiresColdChain: true,
        maxColdChainTransitMinutes: 80,
      },
    });
    expect(result.deadline.exceedsColdChainTransitLimit).toBe(true);
  });
  it("G10 missing cold-chain limit requires review", () => {
    expect(
      calculateTransportTime({
        asOf,
        route: routeInput,
        predictedStockoutAt: null,
        handlingContext: { requiresColdChain: true },
      }).reasonCodes.map((reason) => reason.code),
    ).toContain("COLD_CHAIN_TRANSIT_UNVERIFIED");
  });
  it("G11 rejects date overflow without throwing", () => {
    expect(
      calculateTransportTime({
        asOf,
        route: { ...routeInput, travelDurationMinutes: 1e20 },
        predictedStockoutAt: null,
      }).deadline.feasibility,
    ).toBe("UNKNOWN");
    expect(
      calculateTransportTime({
        asOf,
        route: routeInput,
        dispatchDelayMinutes: 1e20,
        predictedStockoutAt: null,
      }).deadline.feasibility,
    ).toBe("UNKNOWN");
  });
  it.each([null, undefined, -1, NaN])(
    "G12 absent/invalid cold-chain duration %s cannot be cost eligible",
    (estimatedTransitMinutes) => {
      const result = evaluateTransportCost({
        ...coldInput(),
        estimatedTransitMinutes,
      });
      expect(result.eligible).toBe(false);
      expect(result.totalEstimatedCostMinor).toBeNull();
    },
  );
  it("G13 cold-chain equality is allowed and one minute over is blocked", () => {
    expect(
      evaluateTransportCost({ ...coldInput(), estimatedTransitMinutes: 240 })
        .eligible,
    ).toBe(true);
    expect(
      evaluateTransportCost({ ...coldInput(), estimatedTransitMinutes: 241 })
        .eligible,
    ).toBe(false);
  });
  it.each([0, -1])(
    "G14 nonpositive quantity %s has null unit cost",
    (deliveredQuantity) => {
      expect(
        evaluateTransportCost({
          ...coldInput(),
          deliveredQuantity,
          estimatedTransitMinutes: 84,
        }).dto.costPerUnitMinor,
      ).toBeNull();
    },
  );
  it("G15 arithmetic overflow cannot turn into free transport", () => {
    const input = coldInput();
    const result = evaluateTransportCost({
      ...input,
      estimatedTransitMinutes: 84,
      roadDistanceKm: 1e308,
    });
    expect(result.totalEstimatedCostMinor).toBeNull();
    expect(result.distanceCost.amountMinor).toBeNull();
    expect(roundToMinorUnit(Number.MAX_SAFE_INTEGER)).toBe(
      Number.MAX_SAFE_INTEGER,
    );
    expect(() => roundToMinorUnit(Infinity)).toThrow(RangeError);
    const total = evaluateTransportCost({
      ...input,
      estimatedTransitMinutes: 84,
      pricingProfile: {
        ...input.pricingProfile,
        fixedVehicleMinor: Number.MAX_SAFE_INTEGER,
      },
    });
    expect(total.totalEstimatedCostMinor).toBeNull();
  });
  it("G16 unverified route provenance cannot produce QUOTE", () => {
    const input = coldInput();
    const result = evaluateTransportCost({
      ...input,
      estimatedTransitMinutes: 84,
      pricingProfile: {
        ...input.pricingProfile,
        source: "VERIFIED_QUOTE",
        isSynthetic: false,
      },
    });
    expect(result.dto.source).toBe("CONFIGURED_SIMULATION");
  });
});

describe("Phase 3G-R redistribution and Phase 2K compatibility", () => {
  it("G17 uses authoritative 3B ETA and 3C cost through the 3D entry point", () => {
    const d = donor();
    const candidate = evaluate().eligibleDonors[0];
    const eta = calculateTransportTime({
      asOf,
      route: d.route,
      predictedStockoutAt: null,
      safetyBufferMinutes: 0,
    });
    expect(candidate.transport).toEqual(eta.transportEstimateDto);
    const cost = evaluateTransportCost({
      currency: "INR",
      roadDistanceKm: 4.5,
      deliveredQuantity: 100,
      pricingProfile: getSyntheticPricingProfile("AMBIENT_LIGHT_VAN"),
      roadDistanceProvenance: "ESTIMATED",
    });
    expect(candidate.cost).toEqual(cost.dto);
  });
  it("G18 arrival on expiry date has one inclusive usable day", () => {
    const d = donor();
    d.demandDataQuality = "INSUFFICIENT";
    d.batches = [{ ...d.batches[0], expiryDate: "2026-12-06" }];
    const result = evaluate(recipient(), d);
    expect(result.eligibleDonors[0].batchAllocations[0]).toMatchObject({
      remainingShelfLifeAtArrivalDays: 1,
      allocatedQuantity: 10,
    });
  });
  it.each([10, 0, null])(
    "G19 arrival after expiry always blocks with ADU %s",
    (averageDailyUsage) => {
      const r = {
        ...recipient(),
        averageDailyUsage,
        minRemainingShelfLifeDays: null,
      };
      const d = donor();
      d.demandDataQuality = "INSUFFICIENT";
      d.batches = [{ ...d.batches[0], expiryDate: "2026-12-06" }];
      d.transportTiming = {
        ...d.transportTiming!,
        departureAt: "2026-12-07T08:00:00Z",
      };
      expect(evaluate(r, d).bestTransferQuantity).toBe(0);
    },
  );
  it("G20 arrival uses recipient-local calendar date across midnight", () => {
    const r = recipient();
    const d = donor();
    d.demandDataQuality = "INSUFFICIENT";
    d.facility = { ...d.facility, timezone: "America/Los_Angeles" };
    d.batches = [{ ...d.batches[0], expiryDate: "2026-12-06" }];
    const result = evaluate(r, d, "2026-12-06T18:00:00Z");
    expect(result.bestTransferQuantity).toBe(0); // Arrival is Dec 7 in Kolkata.
  });
  it("G21 donor expiry uses local date when an override is absent", () => {
    const d = donor();
    d.demandDataQuality = "INSUFFICIENT";
    d.batches = [{ ...d.batches[0], expiryDate: "2026-12-06" }];
    expect(
      evaluate(recipient(), d, "2026-12-06T23:00:00Z").rejectedDonors[0]
        .rejectionCodes,
    ).toContain("ALL_BATCHES_EXPIRED");
  });
  it("G22 does not cover need or donor safety from overdue unreceived supply", () => {
    const overdue = {
      referenceId: "late",
      sourceType: "TRANSFER" as const,
      remainingQuantity: 1000,
      isConfirmed: true,
      expectedArrivalAt: "2026-12-05T08:00:00Z",
    };
    const r = { ...recipient(), confirmedInbound: [overdue] };
    const d = { ...donor(), confirmedInbound: [overdue] };
    const result = evaluate(r, d);
    expect(result.bestTransferQuantity).toBe(100);
    expect(result.explanationCodes).toContain("OVERDUE_INBOUND_EXCLUDED");
    expect(
      result.eligibleDonors[0].donorInventory
        ?.minProjectedDonorStockOverHorizon,
    ).toBe(293);
  });
  it("G23 missing handling evidence requires review and explicit mismatch blocks", () => {
    const r = recipient();
    r.medicine = { ...r.medicine, handlingRestrictions: ["FRAGILE"] };
    r.facility = { ...r.facility, handlingCapabilities: undefined };
    const d = donor();
    d.medicine = r.medicine;
    d.transportProfile = {
      ...d.transportProfile!,
      supportedHandlingCapabilities: undefined,
    };
    expect(evaluate(r, d).eligibleDonors[0].requiresHumanReview).toBe(true);
    r.facility = { ...r.facility, handlingCapabilities: [] };
    expect(evaluate(r, d).bestTransferQuantity).toBe(0);
  });
  it("G24 travel within limit cannot bypass total cold-chain duration", () => {
    const r = recipient();
    r.medicine = {
      ...r.medicine,
      storageRequirements: ["REFRIGERATED_2_8C"],
      maxColdChainTransitMinutes: 80,
    };
    const d = donor();
    d.medicine = r.medicine;
    d.transportProfile = {
      ...d.transportProfile!,
      supportsColdChain: true,
      maxColdChainTransitMinutes: 240,
      coldChainCostMinor: 20000,
    };
    const result = evaluate(r, d);
    expect(result.bestTransferQuantity).toBe(0);
    expect(result.rejectedDonors[0].rejectionCodes).toContain(
      "COLD_CHAIN_MAX_TRANSIT_EXCEEDED",
    );
  });
  it("G25 wrong batch identity cannot be allocated", () => {
    const d = donor();
    d.batches = [{ ...d.batches[0], facilityId: "other" }];
    expect(evaluate(recipient(), d).bestTransferQuantity).toBe(0);
  });
  it("G26 wrong route endpoints cannot be ranked", () => {
    const d = donor();
    d.route = { ...d.route!, destinationFacilityId: "other" };
    expect(evaluate(recipient(), d).bestTransferQuantity).toBe(0);
  });
  it("G27 rescues by fastest feasible ETA while preserving capacity caps", () => {
    const d = donor();
    d.transportProfile = { ...d.transportProfile!, maxUnitsPerTrip: 5 };
    const r = { ...recipient(), predictedStockoutAt: "2026-12-05T08:00:00Z" };
    const result = evaluate(r, d);
    expect(result.bestTransferQuantity).toBe(5);
    expect(result.explanationCodes).toContain("CAPPED_BY_VEHICLE_CAPACITY");
    expect(result.eligibleDonors[0].transport.feasibility).toBe("LATE");
  });
  it("G28 simulation is deterministic and cannot mutate input inventory", () => {
    const r = recipient();
    const d = donor();
    const before = JSON.stringify([r, d]);
    expect(evaluate(r, d)).toEqual(evaluate(r, d));
    expect(JSON.stringify([r, d])).toBe(before);
    evaluateMultiRecipientRedistribution({
      asOf,
      recipients: [r],
      donorPool: [d],
    });
    expect(JSON.stringify([r, d])).toBe(before);
  });
});

describe("Phase 3G-R additional source-review regressions", () => {
  it("G29 rejects duplicate batch snapshots instead of doubling stock", () => {
    const d = donor();
    d.batches = [d.batches[0], d.batches[0]];
    expect(() => evaluate(recipient(), d)).toThrow("Duplicate donor batch");
  });
  it.each([-1, NaN, Infinity])(
    "G30 invalid safety stock %s cannot increase transferable stock",
    (safetyStockQuantity) => {
      expect(() =>
        evaluate(recipient(), { ...donor(), safetyStockQuantity }),
      ).toThrow();
    },
  );
  it("G31 chronological inbound does not consume a future receipt to satisfy past lost demand", () => {
    const r = recipient();
    r.currentUsableStock = 0;
    r.confirmedInbound = [
      {
        referenceId: "future",
        sourceType: "TRANSFER",
        isConfirmed: true,
        remainingQuantity: 20,
        expectedArrivalAt: "2026-12-07T08:00:00Z",
      },
    ];
    const d = donor();
    d.transportTiming = {
      ...d.transportTiming!,
      departureAt: "2026-12-07T08:00:00Z",
    };
    const result = evaluate(r, d);
    expect(
      result.eligibleDonors[0].recipientNeed?.projectedStockAtArrival,
    ).toBe(19);
  });
  it("G32 multiple same-expiry batches share recipient consumption capacity", () => {
    const d = donor();
    d.demandDataQuality = "INSUFFICIENT";
    d.batches = [
      { ...d.batches[0], expiryDate: "2026-12-06" },
      { ...d.batches[0], id: "batch-2", expiryDate: "2026-12-06" },
    ];
    expect(evaluate(recipient(), d).bestTransferQuantity).toBe(10);
  });
  it("G33 missing storage evidence requires review", () => {
    const d = donor();
    d.transportProfile = {
      ...d.transportProfile!,
      supportedStorageCapabilities: undefined,
    };
    expect(evaluate(recipient(), d).eligibleDonors[0].requiresHumanReview).toBe(
      true,
    );
  });
  it("G34 a cold-chain limit cannot be verified when both sources omit it", () => {
    const r = recipient();
    r.medicine = { ...r.medicine, storageRequirements: ["REFRIGERATED_2_8C"] };
    const d = donor();
    d.medicine = r.medicine;
    d.transportProfile = {
      ...d.transportProfile!,
      supportsColdChain: true,
      maxColdChainTransitMinutes: null,
    };
    const result = evaluate(r, d);
    expect(result.eligibleDonors[0].requiresHumanReview).toBe(true);
    expect(result.eligibleDonors[0].cost.source).toBe("INCOMPLETE");
  });
  it("G35 legacy CACHE without original provenance receives conservative confidence", () => {
    const result = calculateTransportTime({
      asOf,
      route: { ...routeInput, source: "CACHE" },
      predictedStockoutAt: null,
    });
    expect(result.confidenceIndicator.confidenceScore).toBeLessThanOrEqual(
      0.55,
    );
    expect(result.breakdown.isTravelUncertain).toBe(true);
    expect(result.confidenceIndicator.provenance).toBe("CACHED_ESTIMATE");
  });
  it("G36 future retrieval timestamps cannot establish fresh-route confidence", () => {
    const result = calculateTransportTime({
      asOf,
      route: {
        ...routeInput,
        source: "OSRM",
        retrievedAt: "2026-12-07T08:00:00Z",
      },
      predictedStockoutAt: null,
    });
    expect(result.reasonCodes.map((reason) => reason.code)).toContain(
      "INVALID_ROUTE_RETRIEVED_AT",
    );
    expect(result.confidenceIndicator.confidenceScore).toBeLessThan(0.9);
  });
  it("G37 synthetic additional charges cannot inherit a verified quote label", () => {
    const input = coldInput();
    const result = evaluateTransportCost({
      ...input,
      estimatedTransitMinutes: 84,
      roadDistanceProvenance: "VERIFIED_QUOTE",
      pricingProfile: {
        ...input.pricingProfile,
        source: "VERIFIED_QUOTE",
        isSynthetic: false,
      },
      additionalCharges: [
        {
          code: "SYN",
          label: "Synthetic",
          amountMinor: 100,
          currency: "INR",
          provenance: "CONFIGURED_SIMULATION",
        },
      ],
    });
    expect(result.dto.source).toBe("CONFIGURED_SIMULATION");
    expect(result.isSyntheticPricing).toBe(true);
  });
  it("G38 cache geometry mutations cannot poison stored provider evidence", () => {
    const cache = new InMemoryRouteCache();
    const route = {
      routeId: "test",
      roadDistanceMeters: 4500,
      travelDurationSeconds: 840,
      geometry: {
        type: "LineString" as const,
        coordinates: [
          [0, 0],
          [1, 1],
        ] as [number, number][],
        provenance: "PROVIDER_SUPPLIED" as const,
      },
    };
    cache.set("key", {
      cacheKey: "key",
      originFacilityId: "a",
      destinationFacilityId: "b",
      transportProfile: "driving",
      originalSource: "OSRM",
      originalProviderName: "test",
      originalRetrievedAt: asOf,
      cachedAt: asOf,
      expiresAt: "2026-12-06T09:00:00Z",
      routes: [route],
    });
    route.geometry.coordinates[0][0] = 99;
    expect(cache.get("key", asOf)?.routes[0].geometry?.coordinates[0][0]).toBe(
      0,
    );
    expect(cache.get("key", "2026-12-05T08:00:00Z")).toBeNull();
  });
});
