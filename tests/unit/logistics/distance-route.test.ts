import { describe, it, expect, vi } from "vitest";
import {
  CoordinateValidationError,
  DEFAULT_SIMULATED_LABEL,
  EARTH_RADIUS_KM,
  InMemoryRouteCache,
  OsrmRoutingProvider,
  SimulatedRouteFixtureProvider,
  assertValidCoordinate,
  calculateFacilityStraightLineDistance,
  calculateHaversineDistanceKm,
  calculateStraightLineDistance,
  createDefaultSimulatedRouteFixtures,
  createDistanceRouteService,
  toRouteDTO,
  validateCoordinatePair,
  validateFacilityCoordinates,
  type FacilityLocationInput,
  type OsrmFetchFn,
  type RoutingProvider,
} from "@/domain/logistics/distance";

const FIXED_AS_OF = "2026-12-06T08:00:00.000Z";

const FACILITY_A: FacilityLocationInput = {
  facilityId: "DEMO-A",
  code: "FAC-A",
  name: "Bhopal District Hospital",
  latitude: 23.2599,
  longitude: 77.4126,
};

const FACILITY_B: FacilityLocationInput = {
  facilityId: "DEMO-B",
  code: "FAC-B",
  name: "Kolar Regional Depot",
  latitude: 23.1685,
  longitude: 77.4165,
};

const FACILITY_C: FacilityLocationInput = {
  facilityId: "DEMO-C",
  code: "FAC-C",
  name: "Sehore Sub-District Store",
  latitude: 23.203,
  longitude: 77.0844,
};

const FACILITY_ISLAND: FacilityLocationInput = {
  facilityId: "DEMO-ISLAND",
  code: "FAC-ISL",
  name: "Isolated Outpost",
  latitude: 23.45,
  longitude: 77.65,
};

const FACILITY_UNKNOWN_CORRIDOR: FacilityLocationInput = {
  facilityId: "DEMO-UNMAPPED",
  code: "FAC-UNM",
  name: "Unmapped Rural Clinic",
  latitude: 23.51,
  longitude: 77.82,
};

describe("Phase 3A — Facility Coordinate Validation", () => {
  it("accepts valid coordinates including exact boundary extremes [-90, 90] and [-180, 180]", () => {
    expect(validateCoordinatePair(23.2599, 77.4126).valid).toBe(true);
    expect(validateCoordinatePair(-90, -180).valid).toBe(true);
    expect(validateCoordinatePair(90, 180).valid).toBe(true);
    expect(validateCoordinatePair(0, 0).valid).toBe(true);
  });

  it("rejects out-of-range latitudes and longitudes with CoordinateValidationError", () => {
    expect(() =>
      assertValidCoordinate({ latitude: 95.0, longitude: 75.8 }, "FAC-BAD-LAT"),
    ).toThrow(CoordinateValidationError);

    expect(() =>
      assertValidCoordinate({ latitude: -90.0001, longitude: 0 }),
    ).toThrow(CoordinateValidationError);

    expect(() =>
      assertValidCoordinate({ latitude: 23.25, longitude: 180.0001 }),
    ).toThrow(CoordinateValidationError);

    expect(() =>
      assertValidCoordinate({ latitude: 23.25, longitude: -180.0001 }),
    ).toThrow(CoordinateValidationError);
  });

  it("rejects NaN and Infinity coordinates", () => {
    const nanCheck = validateCoordinatePair(Number.NaN, 77.41);
    expect(nanCheck.valid).toBe(false);
    expect(nanCheck.status).toBe("INVALID");
    expect(nanCheck.issues[0]?.code).toBe("NON_FINITE_LATITUDE");

    const infCheck = validateCoordinatePair(23.25, Number.POSITIVE_INFINITY);
    expect(infCheck.valid).toBe(false);
    expect(infCheck.status).toBe("INVALID");
    expect(infCheck.issues[0]?.code).toBe("NON_FINITE_LONGITUDE");
  });

  it("distinguishes missing (null) coordinates from partial and invalid coordinates", () => {
    const missing = validateFacilityCoordinates({
      facilityId: "FAC-NULL",
      latitude: null,
      longitude: null,
    });
    expect(missing.valid).toBe(false);
    expect(missing.status).toBe("MISSING");
    expect(missing.coordinate).toBeNull();

    const partial = validateFacilityCoordinates({
      facilityId: "FAC-PARTIAL",
      latitude: 23.25,
      longitude: null,
    });
    expect(partial.valid).toBe(false);
    expect(partial.status).toBe("PARTIAL");
    expect(partial.issues[0]?.code).toBe("MISSING_LONGITUDE");
  });
});

describe("Phase 3A — Haversine Straight-Line Distance", () => {
  it("uses EARTH_RADIUS_KM = 6371.0088 and returns 0 for identical coordinates", () => {
    expect(EARTH_RADIUS_KM).toBe(6371.0088);
    const result = calculateStraightLineDistance(
      { latitude: 23.2599, longitude: 77.4126 },
      { latitude: 23.2599, longitude: 77.4126 },
    );
    expect(result.kind).toBe("STRAIGHT_LINE");
    expect(result.straightLineDistanceKm).toBe(0);
    expect(result.straightLineDistanceMeters).toBe(0);
    expect(result.isZeroDistance).toBe(true);
  });

  it("computes accurate, symmetric great-circle distance", () => {
    // Equator 1 degree longitude = (pi / 180) * 6371.0088 ≈ 111.1951 km
    const eqDist = calculateHaversineDistanceKm(
      { latitude: 0, longitude: 0 },
      { latitude: 0, longitude: 1 },
    );
    expect(eqDist).toBeCloseTo(111.1951, 3);

    const ab = calculateHaversineDistanceKm(
      { latitude: FACILITY_B.latitude!, longitude: FACILITY_B.longitude! },
      { latitude: FACILITY_A.latitude!, longitude: FACILITY_A.longitude! },
    );
    const ba = calculateHaversineDistanceKm(
      { latitude: FACILITY_A.latitude!, longitude: FACILITY_A.longitude! },
      { latitude: FACILITY_B.latitude!, longitude: FACILITY_B.longitude! },
    );
    expect(ab).toBeCloseTo(ba, 10);
    expect(ab).toBeGreaterThan(10);
    expect(ab).toBeLessThan(11);
  });

  it("returns null for null facility coordinates without throwing, but throws on out-of-range coordinates", () => {
    const missingOrigin: FacilityLocationInput = {
      facilityId: "FAC-NO-COORDS",
      latitude: null,
      longitude: null,
    };
    expect(
      calculateFacilityStraightLineDistance(missingOrigin, FACILITY_A),
    ).toBeNull();

    const invalidOrigin: FacilityLocationInput = {
      facilityId: "FAC-INVALID",
      latitude: 95.0,
      longitude: 75.8,
    };
    expect(() =>
      calculateFacilityStraightLineDistance(invalidOrigin, FACILITY_A),
    ).toThrow(CoordinateValidationError);
  });
});

describe("Phase 3A — Live Provider (OSRM & Custom Abstraction), Alternatives, and Caching", () => {
  it("resolves live OSRM road route with alternatives and distinguishes straight-line vs road distance", async () => {
    const mockFetch: OsrmFetchFn = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        code: "Ok",
        routes: [
          {
            distance: 14850,
            duration: 1620,
            legs: [{ summary: "Kolar Rd" }],
            geometry: {
              type: "LineString",
              coordinates: [
                [77.4165, 23.1685],
                [77.414, 23.21],
                [77.4126, 23.2599],
              ],
            },
          },
          {
            distance: 17200,
            duration: 1500,
            legs: [{ summary: "Ring Road Bypass" }],
          },
        ],
      }),
    }));

    const osrm = new OsrmRoutingProvider({
      baseUrl: "https://osrm.internal.test",
      fetchFn: mockFetch,
    });

    const cache = new InMemoryRouteCache();
    const service = createDistanceRouteService({
      primaryProvider: osrm,
      cache,
      cacheTtlSeconds: 600,
      clock: () => FIXED_AS_OF,
    });

    const liveResult = await service.resolveRoute(FACILITY_B, FACILITY_A, {
      includeAlternatives: true,
      includeGeometry: true,
      selectionStrategy: "SUITABILITY_THEN_FASTEST",
    });

    expect(liveResult.failure).toBeNull();
    expect(liveResult.straightLineDistanceKm).toBeCloseTo(10.171, 2);
    // Fastest route (1500s = 25 min, 17.2 km) selected as primary
    expect(liveResult.roadDistanceKm).toBe(17.2);
    expect(liveResult.travelDurationMinutes).toBe(25);
    expect(liveResult.roadDistanceKm).not.toBe(
      liveResult.straightLineDistanceKm,
    );
    expect(liveResult.alternatives).toHaveLength(1);
    expect(liveResult.alternatives[0].roadDistanceKm).toBe(14.85);
    expect(liveResult.alternatives[0].geometry?.provenance).toBe(
      "PROVIDER_SUPPLIED",
    );

    // Provenance flags: live provider result
    expect(liveResult.sourceMetadata.dtoSource).toBe("OSRM");
    expect(liveResult.sourceMetadata.resultType).toBe("LIVE_PROVIDER");
    expect(liveResult.sourceMetadata.isLiveProvider).toBe(true);
    expect(liveResult.sourceMetadata.isCached).toBe(false);
    expect(liveResult.sourceMetadata.isSimulated).toBe(false);
    expect(liveResult.sourceMetadata.confidence).toBe("HIGH");

    // DTO projection matches RouteDTO
    const dto = toRouteDTO(liveResult);
    expect(dto.source).toBe("OSRM");
    expect(dto.straightLineDistanceKm).toBe(liveResult.straightLineDistanceKm);
    expect(dto.roadDistanceKm).toBe(17.2);

    // Second call within TTL hits cache and preserves original OSRM provenance
    const cachedResult = await service.resolveRoute(FACILITY_B, FACILITY_A, {
      includeAlternatives: true,
      includeGeometry: true,
      asOf: "2026-12-06T08:05:00.000Z",
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(cachedResult.sourceMetadata.dtoSource).toBe("CACHE");
    expect(cachedResult.sourceMetadata.resultType).toBe("CACHED");
    expect(cachedResult.sourceMetadata.isCached).toBe(true);
    expect(cachedResult.sourceMetadata.isLiveProvider).toBe(false);
    expect(cachedResult.sourceMetadata.isSimulated).toBe(false);
    expect(cachedResult.sourceMetadata.originalSource).toBe("OSRM");
    expect(cachedResult.sourceMetadata.retrievedAt).toBe(FIXED_AS_OF);
    expect(cachedResult.sourceMetadata.cachedAt).toBe(FIXED_AS_OF);

    // Call after TTL expires hits live provider again
    await service.resolveRoute(FACILITY_B, FACILITY_A, {
      includeAlternatives: true,
      includeGeometry: true,
      asOf: "2026-12-06T08:15:00.000Z",
    });
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("supports swapping in a non-OSRM RoutingProvider without changing service logic", async () => {
    const customProvider: RoutingProvider = {
      name: "valhalla-custom",
      providerKind: "OTHER_PROVIDER",
      async getRoute(req) {
        return {
          ok: true,
          providerName: "valhalla-custom",
          providerKind: "OTHER_PROVIDER",
          retrievedAt: req.asOf,
          routes: [
            {
              routeId: "valhalla-1",
              roadDistanceMeters: 15400,
              travelDurationSeconds: 1380,
              summary: "Custom Provider Route",
            },
          ],
        };
      },
    };

    const service = createDistanceRouteService({
      primaryProvider: customProvider,
      clock: () => FIXED_AS_OF,
    });

    const result = await service.resolveRoute(FACILITY_B, FACILITY_A);
    expect(result.sourceMetadata.dtoSource).toBe("OTHER_PROVIDER");
    expect(result.sourceMetadata.providerName).toBe("valhalla-custom");
    expect(result.sourceMetadata.isLiveProvider).toBe(true);
    expect(result.roadDistanceKm).toBe(15.4);
  });
});

describe("Phase 3A — Route Suitability Evaluation", () => {
  it("flags routes exceeding cold-chain transit limit or restricted road classes as UNSUITABLE", async () => {
    const simulatedProvider = new SimulatedRouteFixtureProvider({
      fixtures: createDefaultSimulatedRouteFixtures(),
    });

    const service = createDistanceRouteService({
      simulatedFallbackProvider: simulatedProvider,
      clock: () => FIXED_AS_OF,
    });

    // DEMO-B -> DEMO-A has 2 simulated routes:
    // 1) primary: 4.5 km, 14 min, [ARTERIAL, URBAN]
    // 2) bypass:  22.8 km, 31 min, [HIGHWAY, TOLL]
    // If TOLL is restricted, SUITABILITY_THEN_FASTEST must rank the non-toll arterial route first!
    const restrictedTollResult = await service.resolveRoute(
      { ...FACILITY_B, latitude: 23.28, longitude: 77.39 },
      FACILITY_A,
      {
        constraints: {
          restrictedRoadClasses: ["TOLL"],
          requiresColdChain: true,
          maxColdChainTransitMinutes: 45,
          nonTravelMinutes: 0,
        },
        selectionStrategy: "SUITABILITY_THEN_FASTEST",
      },
    );

    expect(restrictedTollResult.primaryRoute?.routeId).toBe(
      "sim-demo-b-to-a-primary",
    );
    expect(restrictedTollResult.suitability.feasible).toBe(true);
    expect(restrictedTollResult.suitability.status).toBe(
      "SUITABLE_WITH_WARNINGS",
    );
    expect(restrictedTollResult.suitability.reasonCodes).toContain(
      "SIMULATED_ROUTE_FALLBACK",
    );
    expect(restrictedTollResult.alternatives[0].suitability.status).toBe(
      "UNSUITABLE",
    );
    expect(
      restrictedTollResult.alternatives[0].suitability.reasonCodes,
    ).toContain("RESTRICTED_ROAD_CLASS");

    // When maxColdChainTransitMinutes = 10, both routes fail cold-chain constraint
    const coldChainFail = await service.resolveRoute(
      { ...FACILITY_B, latitude: 23.28, longitude: 77.39 },
      FACILITY_A,
      {
        constraints: {
          requiresColdChain: true,
          maxColdChainTransitMinutes: 10,
        },
      },
    );
    expect(coldChainFail.suitability.feasible).toBe(false);
    expect(coldChainFail.suitability.status).toBe("UNSUITABLE");
    expect(coldChainFail.suitability.reasonCodes).toContain(
      "EXCEEDS_MAX_COLD_CHAIN_TRANSIT",
    );
  });
});

describe("Phase 3A — Unreachable Facilities", () => {
  it("handles OSRM NoRoute as UNREACHABLE_FACILITY without inventing a road route or falling back", async () => {
    const noRouteFetch: OsrmFetchFn = vi.fn(async () => ({
      ok: false,
      status: 400,
      json: async () => ({
        code: "NoRoute",
        message: "Impossible route between points",
      }),
    }));

    const osrm = new OsrmRoutingProvider({
      baseUrl: "https://osrm.internal.test",
      fetchFn: noRouteFetch,
    });
    const simulatedProvider = new SimulatedRouteFixtureProvider({
      fixtures: createDefaultSimulatedRouteFixtures(),
    });

    const service = createDistanceRouteService({
      primaryProvider: osrm,
      simulatedFallbackProvider: simulatedProvider,
      clock: () => FIXED_AS_OF,
    });

    const result = await service.resolveRoute(FACILITY_ISLAND, FACILITY_A);

    expect(result.straightLineDistanceKm).not.toBeNull();
    expect(result.straightLineDistanceKm!).toBeGreaterThan(20);
    // CRITICAL: road distance is null, NEVER straight-line distance
    expect(result.roadDistanceKm).toBeNull();
    expect(result.travelDurationMinutes).toBeNull();
    expect(result.primaryRoute).toBeNull();
    expect(result.sourceMetadata.dtoSource).toBe("UNAVAILABLE");
    expect(result.sourceMetadata.resultType).toBe("UNAVAILABLE");
    expect(result.sourceMetadata.isRoadDistanceAvailable).toBe(false);
    expect(result.failure?.code).toBe("UNREACHABLE_FACILITY");
    expect(result.suitability.status).toBe("UNSUITABLE");
    expect(result.suitability.feasible).toBe(false);
    expect(result.suitability.reasonCodes).toContain("UNREACHABLE_FACILITY");
  });

  it("handles unreachable simulated corridor fixtures cleanly with straight-line preserved", async () => {
    const simulatedProvider = new SimulatedRouteFixtureProvider({
      fixtures: createDefaultSimulatedRouteFixtures(),
    });

    const service = createDistanceRouteService({
      simulatedFallbackProvider: simulatedProvider,
      clock: () => FIXED_AS_OF,
    });

    const result = await service.resolveRoute(FACILITY_ISLAND, FACILITY_A);
    expect(result.straightLineDistanceKm).toBeGreaterThan(20);
    expect(result.roadDistanceKm).toBeNull();
    expect(result.failure?.code).toBe("UNREACHABLE_FACILITY");
    expect(result.sourceMetadata.dtoSource).toBe("UNAVAILABLE");
  });
});

describe("Phase 3A — Routing Provider Failure & Simulated Fallback", () => {
  it("falls back to labelled simulated fixture when live OSRM provider fails with HTTP 503 or timeout", async () => {
    const failingFetch: OsrmFetchFn = vi.fn(async () => ({
      ok: false,
      status: 503,
      statusText: "Service Unavailable",
      json: async () => ({ message: "Upstream overloaded" }),
    }));

    const osrm = new OsrmRoutingProvider({
      baseUrl: "https://osrm.internal.test",
      fetchFn: failingFetch,
    });
    const simulatedProvider = new SimulatedRouteFixtureProvider({
      fixtures: createDefaultSimulatedRouteFixtures(),
    });

    const service = createDistanceRouteService({
      primaryProvider: osrm,
      simulatedFallbackProvider: simulatedProvider,
      clock: () => FIXED_AS_OF,
    });

    const result = await service.resolveRoute(
      { ...FACILITY_C, latitude: 23.25, longitude: 77.45 },
      FACILITY_A,
    );

    expect(result.failure).toBeNull();
    expect(result.straightLineDistanceKm).not.toBeNull();
    expect(result.roadDistanceKm).toBe(5.6);
    expect(result.travelDurationMinutes).toBe(18);
    expect(result.sourceMetadata.dtoSource).toBe("SIMULATED");
    expect(result.sourceMetadata.resultType).toBe("SIMULATED");
    expect(result.sourceMetadata.isSimulated).toBe(true);
    expect(result.sourceMetadata.isLiveProvider).toBe(false);
    expect(result.sourceMetadata.isCached).toBe(false);
    expect(result.sourceMetadata.fallbackApplied).toBe(true);
    expect(result.sourceMetadata.fallbackReason).toContain(
      "PROVIDER_UNAVAILABLE",
    );
    expect(result.sourceMetadata.confidence).toBe("LOW");
    expect(result.sourceMetadata.simulatedLabel).toBe(DEFAULT_SIMULATED_LABEL);
    expect(result.providerAttempts).toHaveLength(2);
    expect(result.providerAttempts[0]).toMatchObject({
      providerName: "osrm",
      outcome: "FAILURE",
      failureCode: "PROVIDER_UNAVAILABLE",
    });
    expect(result.providerAttempts[1]).toMatchObject({
      providerName: "simulated-route-fixtures",
      outcome: "SUCCESS",
    });
  });

  it("handles provider timeout and never invents a route when no simulated fixture exists", async () => {
    const timeoutFetch: OsrmFetchFn = vi.fn(async () => {
      const err = new Error("The operation was aborted due to timeout");
      err.name = "AbortError";
      throw err;
    });

    const osrm = new OsrmRoutingProvider({
      baseUrl: "https://osrm.internal.test",
      fetchFn: timeoutFetch,
    });
    const simulatedProvider = new SimulatedRouteFixtureProvider({
      fixtures: createDefaultSimulatedRouteFixtures(),
    });

    const service = createDistanceRouteService({
      primaryProvider: osrm,
      simulatedFallbackProvider: simulatedProvider,
      clock: () => FIXED_AS_OF,
    });

    // FACILITY_UNKNOWN_CORRIDOR -> FACILITY_A has NO simulated fixture
    const result = await service.resolveRoute(
      FACILITY_UNKNOWN_CORRIDOR,
      FACILITY_A,
    );

    expect(result.straightLineDistanceKm).not.toBeNull();
    expect(result.straightLineDistanceKm!).toBeGreaterThan(40);
    // Never invent road distance from Haversine
    expect(result.roadDistanceKm).toBeNull();
    expect(result.travelDurationMinutes).toBeNull();
    expect(result.sourceMetadata.dtoSource).toBe("UNAVAILABLE");
    expect(result.sourceMetadata.resultType).toBe("UNAVAILABLE");
    expect(result.failure?.code).toBe("PROVIDER_TIMEOUT");
    expect(result.providerAttempts).toHaveLength(2);
    expect(result.providerAttempts[0]?.failureCode).toBe("PROVIDER_TIMEOUT");
    expect(result.providerAttempts[1]?.failureCode).toBe(
      "NO_SIMULATED_FIXTURE",
    );
  });

  it("handles HTTP 429 rate-limit and missing facility coordinates cleanly", async () => {
    const rateLimitFetch: OsrmFetchFn = vi.fn(async () => ({
      ok: false,
      status: 429,
      json: async () => ({ message: "Rate limit exceeded" }),
    }));

    const osrm = new OsrmRoutingProvider({
      baseUrl: "https://osrm.internal.test",
      fetchFn: rateLimitFetch,
    });

    const service = createDistanceRouteService({
      primaryProvider: osrm,
      allowSimulatedFallback: false,
      clock: () => FIXED_AS_OF,
    });

    const rateLimited = await service.resolveRoute(
      { ...FACILITY_B, latitude: 23.28, longitude: 77.39 },
      FACILITY_A,
    );
    expect(rateLimited.failure?.code).toBe("PROVIDER_RATE_LIMITED");
    expect(rateLimited.failure?.retryable).toBe(true);
    expect(rateLimited.roadDistanceKm).toBeNull();
    expect(rateLimited.straightLineDistanceKm).not.toBeNull();

    const missingCoords = await service.resolveRoute(
      { facilityId: "FAC-NO-GEO", latitude: null, longitude: null },
      FACILITY_A,
    );
    expect(missingCoords.failure?.code).toBe("MISSING_COORDINATES");
    expect(missingCoords.straightLineDistanceKm).toBeNull();
    expect(missingCoords.roadDistanceKm).toBeNull();
    expect(missingCoords.sourceMetadata.dtoSource).toBe("UNAVAILABLE");
  });
});
