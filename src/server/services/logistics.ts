import "server-only";
import {
  DistanceRouteService, OsrmRoutingProvider, SimulatedRouteFixtureProvider,
  createDefaultSimulatedRouteFixtures, toRouteDTO,
  type SimulatedRouteCorridorFixture, InMemoryRouteCache, buildRouteCacheKey,
  validateFacilityCoordinates,
} from "@/domain/logistics/distance";
import type { FacilityDTO } from "@/contracts/dto";
import type { RouteCache, TransportPricingProfile } from "@/generated/prisma/client";
import type { TransportPricingProfileInput } from "@/domain/redistribution";
import { exists, fail } from "./context";

export function pricingSnapshot(profile: TransportPricingProfile | null): TransportPricingProfileInput | null {
  if (!profile) return null;
  return {
    ...profile,
    source: profile.source === "CONFIGURED_SIMULATION" ? "CONFIGURED_SIMULATION" : "INCOMPLETE",
    // The schema records cold-chain capability only. Other requirements remain unverified.
    supportedStorageCapabilities: profile.supportsColdChain ? ["AMBIENT", "COLD_CHAIN"] : ["AMBIENT"],
  };
}

export function selectPricing(profiles: TransportPricingProfile[], coldChain: boolean, requestedId?: string) {
  if (requestedId) return exists(profiles.find(p => p.id === requestedId) ?? null);
  return profiles.filter(p => p.supportsColdChain === coldChain)
    .sort((a, b) => a.fixedVehicleMinor - b.fixedVehicleMinor || a.id.localeCompare(b.id))[0] ?? null;
}

export async function resolveLogisticsRoute(
  facilities: FacilityDTO[], originId: string, destinationId: string, asOf: string, cached: RouteCache[] = [],
) {
  const origin = exists(facilities.find(f => f.id === originId) ?? null);
  const destination = exists(facilities.find(f => f.id === destinationId) ?? null);
  if (origin.status !== "ACTIVE" || destination.status !== "ACTIVE")
    fail(422, "INACTIVE_RECORD", "Routing requires active facilities.");
  const byCode = new Map(facilities.map(f => [f.code, f.id]));
  const fixtures: SimulatedRouteCorridorFixture[] = createDefaultSimulatedRouteFixtures().flatMap(fixture => {
    const originFacilityId = byCode.get(fixture.originFacilityId);
    const destinationFacilityId = byCode.get(fixture.destinationFacilityId);
    return originFacilityId && destinationFacilityId ? [{ ...fixture, originFacilityId, destinationFacilityId }] : [];
  });
  const byId = new Map(facilities.map(f => [f.id, f]));
  const cache = new InMemoryRouteCache();
  for (const entry of cached) {
    if (!["OSRM", "OTHER_PROVIDER", "SIMULATED"].includes(entry.provider)) continue;
    const cachedOrigin = byId.get(entry.originFacilityId);
    const cachedDest = byId.get(entry.destinationFacilityId);
    if (!cachedOrigin || !cachedDest) continue;
    const originCoord = validateFacilityCoordinates({
      facilityId: cachedOrigin.id,
      latitude: cachedOrigin.latitude,
      longitude: cachedOrigin.longitude,
    }).coordinate;
    const destCoord = validateFacilityCoordinates({
      facilityId: cachedDest.id,
      latitude: cachedDest.latitude,
      longitude: cachedDest.longitude,
    }).coordinate;
    if (!originCoord || !destCoord) continue;
    for (const includeGeometry of [true, false]) {
      const key = buildRouteCacheKey({
        originFacilityId: entry.originFacilityId,
        destinationFacilityId: entry.destinationFacilityId,
        origin: originCoord,
        destination: destCoord,
        transportProfile: "driving",
        includeAlternatives: true,
        maxAlternatives: 2,
        includeGeometry,
      });
      cache.set(key, {
        cacheKey: key, originFacilityId: entry.originFacilityId, destinationFacilityId: entry.destinationFacilityId,
        transportProfile: "driving", originalSource: entry.provider as "OSRM" | "OTHER_PROVIDER" | "SIMULATED",
        originalProviderName: entry.provider, originalRetrievedAt: entry.retrievedAt.toISOString(),
        cachedAt: entry.retrievedAt.toISOString(), expiresAt: entry.expiresAt.toISOString(),
        // Seed geometry is only a chord. It cannot be displayed as a road polyline.
        routes: [{ routeId: entry.id, roadDistanceMeters: entry.distanceMeters, travelDurationSeconds: entry.durationSeconds }],
        simulatedLabel: entry.provider === "SIMULATED" ? "Persisted synthetic route fixture. Geometry unavailable." : undefined,
      });
    }
  }
  const service = new DistanceRouteService({
    cache,
    primaryProvider: process.env.OSRM_BASE_URL ? new OsrmRoutingProvider({ baseUrl: process.env.OSRM_BASE_URL, timeoutMs: 1500 }) : undefined,
    simulatedFallbackProvider: new SimulatedRouteFixtureProvider({ fixtures }),
    clock: () => asOf,
  });
  const result = await service.resolveRoute(
    { ...origin, facilityId: origin.id }, { ...destination, facilityId: destination.id },
    { asOf, includeGeometry: true, throwOnInvalidCoordinates: false },
  );
  return {
    route: toRouteDTO(result),
    waypoints: result.primaryRoute?.geometry?.coordinates.map(([lng, lat]) => [lat, lng] as [number, number]) ?? [],
    result,
  };
}
