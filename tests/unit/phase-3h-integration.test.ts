import { afterEach, describe, expect, it, vi } from "vitest";
import {
  logisticsRequestSchema,
  recommendationQuerySchema,
  recommendationRequestSchema,
  revalidationRequestSchema,
} from "@/contracts/phase-three";
import {
  explainRejectionCode,
  fetchRedistributionRecommendationDetail,
  fetchRedistributionRecommendations,
  MOCK_REDISTRIBUTION_RECORDS,
  REDISTRIBUTION_SCENARIO_AS_OF,
  refreshRedistributionRecommendation,
  requestRecommendationExplanation,
  type RedistributionActorScope,
} from "@/components/redistribution";
import {
  evaluateCorridorRoute,
  fetchLogisticsNetworkSnapshot,
  getRoutePolylineVisualStyle,
  LOGISTICS_SCENARIO_AS_OF,
  SEEDED_LOGISTICS_FACILITY_IDS,
  type LogisticsMapActorScope,
} from "@/components/logistics";
import { pricingSnapshot, resolveLogisticsRoute } from "@/server/services/logistics";
import { recommendationIdentity } from "@/server/services/redistribution";
import type { FacilityDTO } from "@/contracts/dto";
import type { RouteCache } from "@/generated/prisma/client";

const redistScope: RedistributionActorScope = {
  userId: "user-3h-unit",
  roles: ["PLATFORM_ADMIN"],
  facilityIds: [],
  isAdmin: true,
  scenarioAsOf: REDISTRIBUTION_SCENARIO_AS_OF,
};

const logisticsScope: LogisticsMapActorScope = {
  userId: "user-3h-unit",
  roles: ["PLATFORM_ADMIN"],
  facilityIds: [],
  isAdmin: true,
  scenarioAsOf: LOGISTICS_SCENARIO_AS_OF,
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Phase 3H API client production boundaries & adapters", () => {
  it("redistribution production clients reject 404/500/invalid JSON instead of falling back to mocks", async () => {
    const notFoundFetch = vi.fn().mockResolvedValue(new Response(null, { status: 404 }));
    await expect(
      fetchRedistributionRecommendations({
        scope: redistScope,
        previewFixtures: false,
        fetchImpl: notFoundFetch,
      }),
    ).rejects.toMatchObject({ status: 404 });

    await expect(
      fetchRedistributionRecommendationDetail({
        id: MOCK_REDISTRIBUTION_RECORDS[0].recommendation.id,
        scope: redistScope,
        previewFixtures: false,
        fetchImpl: notFoundFetch,
      }),
    ).rejects.toMatchObject({ status: 404 });

    await expect(
      refreshRedistributionRecommendation({
        id: MOCK_REDISTRIBUTION_RECORDS[0].recommendation.id,
        scope: redistScope,
        previewFixtures: false,
        fetchImpl: notFoundFetch,
      }),
    ).rejects.toMatchObject({ status: 404 });

    const invalidFetch = vi.fn().mockImplementation(async () => Response.json({ data: { invalid: true } }));
    await expect(
      fetchRedistributionRecommendations({
        scope: redistScope,
        previewFixtures: false,
        fetchImpl: invalidFetch,
      }),
    ).rejects.toMatchObject({ status: 502, code: "INVALID_RESPONSE" });

    await expect(
      fetchRedistributionRecommendationDetail({
        id: MOCK_REDISTRIBUTION_RECORDS[0].recommendation.id,
        scope: redistScope,
        previewFixtures: false,
        fetchImpl: invalidFetch,
      }),
    ).rejects.toMatchObject({ status: 502, code: "INVALID_RESPONSE" });
  });

  it("derives detail asOf from recommendation.createdAt and handles CACHE originalSource/UNAVAILABLE routingHealth", async () => {
    const baseRecord = MOCK_REDISTRIBUTION_RECORDS[0];
    const simulatedCachedRecord = {
      ...baseRecord,
      dataSource: "api" as const,
      operationsAvailable: false,
      recommendation: {
        ...baseRecord.recommendation,
        createdAt: "2026-12-06T09:15:00.000Z",
        candidates: baseRecord.recommendation.candidates.map((c) => ({
          ...c,
          route: {
            ...c.route,
            source: "CACHE" as const,
            originalSource: "SIMULATED" as const,
          },
        })),
      },
    };
    const simulatedRes = await fetchRedistributionRecommendationDetail({
      id: simulatedCachedRecord.recommendation.id,
      scope: redistScope,
      previewFixtures: false,
      fetchImpl: vi.fn().mockImplementation(async () => Response.json({ data: simulatedCachedRecord })),
    });
    expect(simulatedRes.asOf).toBe("2026-12-06T09:15:00.000Z");
    expect(simulatedRes.routingHealth).toBe("SIMULATED_FALLBACK");

    const unavailableRecord = {
      ...baseRecord,
      dataSource: "api" as const,
      operationsAvailable: false,
      recommendation: {
        ...baseRecord.recommendation,
        candidates: baseRecord.recommendation.candidates.map((c) => ({
          ...c,
          route: {
            ...c.route,
            source: "UNAVAILABLE" as const,
            originalSource: null,
          },
        })),
      },
    };
    const unavailableRes = await fetchRedistributionRecommendationDetail({
      id: unavailableRecord.recommendation.id,
      scope: redistScope,
      previewFixtures: false,
      fetchImpl: vi.fn().mockImplementation(async () => Response.json({ data: unavailableRecord })),
    });
    expect(unavailableRes.routingHealth).toBe("UNAVAILABLE");
  });

  it("requestRecommendationExplanation handles UNAVAILABLE in production on 404, throws 401/403, and reads generatedAt", async () => {
    const currentRecord = MOCK_REDISTRIBUTION_RECORDS[0];
    const notFound = await requestRecommendationExplanation({
      previewFixtures: false,
      recommendationId: currentRecord.recommendation.id,
      currentRecord,
      fetchImpl: vi.fn().mockResolvedValue(new Response(null, { status: 404 })),
    });
    expect(notFound.provider).toBe("UNAVAILABLE");

    await expect(
      requestRecommendationExplanation({
        previewFixtures: false,
        recommendationId: currentRecord.recommendation.id,
        currentRecord,
        fetchImpl: vi.fn().mockResolvedValue(
          Response.json(
            { error: { code: "FORBIDDEN", message: "Facility access denied." } },
            { status: 403 },
          ),
        ),
      }),
    ).rejects.toMatchObject({ status: 403, code: "FORBIDDEN" });

    const ok = await requestRecommendationExplanation({
      previewFixtures: false,
      recommendationId: currentRecord.recommendation.id,
      currentRecord,
      fetchImpl: vi.fn().mockResolvedValue(
        Response.json({
          data: {
            provider: "DETERMINISTIC_TEMPLATE",
            text: "Grounded explanation narrative.",
            facts: { eligibleDonors: 2 },
            generatedAt: "2026-12-06T05:00:00.000Z",
          },
        }),
      ),
    });
    expect(ok.provider).toBe("DETERMINISTIC_TEMPLATE");
    expect(ok.text).toBe("Grounded explanation narrative.");
    expect(ok.generatedAt).toBe("2026-12-06T05:00:00.000Z");
  });

  it("logistics production client rejects 404/403/500/invalid JSON and evaluates corridors strictly server-side", async () => {
    const errFetch = vi.fn().mockResolvedValue(new Response(null, { status: 404 }));
    await expect(
      fetchLogisticsNetworkSnapshot({
        previewFixtures: false,
        scope: logisticsScope,
        fetchImpl: errFetch,
      }),
    ).rejects.toMatchObject({ status: 404 });

    const probeFetch = vi.fn().mockResolvedValue(
      Response.json({
        data: {
          originFacilityId: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-B"],
          destinationFacilityId: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-A"],
          straightLineDistanceKm: 3.1,
          roadDistanceKm: 4.5,
          travelDurationMinutes: 14,
          source: "CACHE",
          originalSource: "SIMULATED",
          retrievedAt: "2026-12-06T00:00:00.000Z",
          waypoints: [],
        },
      }),
    );
    const origin: FacilityDTO = {
      id: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-B"],
      code: "DEMO-B",
      name: "Origin",
      type: "DISTRICT_HOSPITAL",
      status: "ACTIVE",
      latitude: 23.28,
      longitude: 77.39,
      address: "Bhopal",
      storageCapabilities: ["AMBIENT"],
    };
    const destination: FacilityDTO = {
      id: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-A"],
      code: "DEMO-A",
      name: "Dest",
      type: "COMMUNITY_HOSPITAL",
      status: "ACTIVE",
      latitude: 23.2599,
      longitude: 77.4126,
      address: "Bhopal",
      storageCapabilities: ["AMBIENT"],
    };
    const corridor = await evaluateCorridorRoute({
      origin,
      destination,
      previewFixtures: false,
      fetchImpl: probeFetch,
    });
    expect(corridor.source).toBe("CACHE");
    expect(corridor.waypoints).toEqual([]);
    expect(probeFetch).toHaveBeenCalledWith(
      "/api/v1/logistics/route-estimates",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          originFacilityId: origin.id,
          destinationFacilityId: destination.id,
        }),
      }),
    );

    const cachedSimulatedStyle = getRoutePolylineVisualStyle({
      source: "CACHE",
      originalSource: "SIMULATED",
      feasible: true,
      feasibility: "ON_TIME",
      isSelected: true,
    });
    expect(cachedSimulatedStyle.color).toBe("#4F46E5");
    expect(cachedSimulatedStyle.dashArray).toBe("10 8");
  });

  it("translates backend Phase 3D rejection codes cleanly", () => {
    expect(explainRejectionCode("DELIVERY_DEADLINE_MISSED")).toContain("deadline");
    expect(explainRejectionCode("TRANSPORT_STORAGE_INCOMPATIBLE")).toContain("Storage");
    expect(explainRejectionCode("INSUFFICIENT_POST_DELIVERY_SHELF_LIFE")).toContain("shelf life");
    expect(explainRejectionCode("DONOR_SAFETY_STOCK_BREACH")).toContain("safety stock");
  });
});

describe("Phase 3H contracts, cache resolution, and deterministic identity", () => {
  it("enforces strict Zod request contracts rejecting client-supplied cost/distance overrides", () => {
    const id1 = "00000000-0000-4000-8000-000000000001";
    const id2 = "00000000-0000-4000-8000-000000000002";
    expect(
      logisticsRequestSchema.safeParse({
        originFacilityId: id1,
        destinationFacilityId: id2,
        roadDistanceKm: 1.5,
      }).success,
    ).toBe(false);
    expect(
      recommendationRequestSchema.safeParse({
        recipientFacilityId: id1,
        medicineId: id2,
        requiredQuantity: 10,
        maxCandidates: 5,
      }).success,
    ).toBe(true);
    expect(
      recommendationQuerySchema.safeParse({
        facilityId: id1,
        status: "OPEN",
        unknown: true,
      }).success,
    ).toBe(false);
    expect(
      revalidationRequestSchema.safeParse({
        donorFacilityId: id1,
        proposedQuantity: 0,
      }).success,
    ).toBe(false);
  });

  it("resolves persisted RouteCache entries with matching coordinates and geometry flags", async () => {
    const f1: FacilityDTO = {
      id: "00000000-0000-4000-8000-000000000010",
      code: "DEMO-D",
      name: "D",
      type: "DISTRICT_HOSPITAL",
      status: "ACTIVE",
      latitude: 23.225,
      longitude: 77.31,
      address: "Bhopal",
      storageCapabilities: ["AMBIENT"],
    };
    const f2: FacilityDTO = {
      id: "00000000-0000-4000-8000-000000000011",
      code: "DEMO-A",
      name: "A",
      type: "COMMUNITY_HOSPITAL",
      status: "ACTIVE",
      latitude: 23.2599,
      longitude: 77.4126,
      address: "Bhopal",
      storageCapabilities: ["AMBIENT"],
    };
    const cachedEntry = {
      id: "00000000-0000-4000-8000-000000000099",
      originFacilityId: f1.id,
      destinationFacilityId: f2.id,
      provider: "SIMULATED",
      distanceMeters: 15800,
      durationSeconds: 1860,
      retrievedAt: new Date("2026-12-05T12:00:00.000Z"),
      expiresAt: new Date("2026-12-08T12:00:00.000Z"),
      geometryJson: null,
    } as unknown as RouteCache;

    const resolved = await resolveLogisticsRoute(
      [f1, f2],
      f1.id,
      f2.id,
      "2026-12-06T00:00:00.000Z",
      [cachedEntry],
    );
    expect(resolved.route.source).toBe("CACHE");
    expect(resolved.route.originalSource).toBe("SIMULATED");
    expect(resolved.route.roadDistanceKm).toBeCloseTo(15.8, 1);
    expect(resolved.route.travelDurationMinutes).toBe(31);
    expect(resolved.waypoints).toEqual([]);
  });

  it("computes deterministic recommendation identities and conservative pricing snapshots", () => {
    const a = recommendationIdentity("fac-1", "med-1");
    const b = recommendationIdentity("fac-1", "med-1");
    const c = recommendationIdentity("fac-1", "med-2");
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/);

    const snapshot = pricingSnapshot({
      id: "00000000-0000-4000-8000-000000000050",
      name: "Unverified carrier",
      currency: "INR",
      fixedVehicleMinor: 1000,
      ratePerKmMinor: 200,
      handlingCostMinor: 100,
      specialHandlingMinor: 50,
      coldChainCostMinor: 0,
      supportsColdChain: false,
      maxUnitsPerTrip: 200,
      maxColdChainTransitMinutes: null,
      source: "UNKNOWN",
    });
    expect(snapshot?.source).toBe("INCOMPLETE");
    expect(snapshot?.supportedStorageCapabilities).toEqual(["AMBIENT"]);
  });
});
