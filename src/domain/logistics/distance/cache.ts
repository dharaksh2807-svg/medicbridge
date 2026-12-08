/**
 * MediBridge — Phase 3A: Route Cache Abstraction
 * Deterministic TTL cache that preserves original provider provenance on every cache hit.
 */

import type { ISODateTime, UUID } from "@/contracts/dto";
import type {
  CachedRouteEntry,
  GeoCoordinate,
  RouteCacheStore,
  TransportProfile,
} from "./types";

export interface RouteCacheKeyParams {
  originFacilityId: UUID;
  destinationFacilityId: UUID;
  origin: GeoCoordinate;
  destination: GeoCoordinate;
  transportProfile: TransportProfile;
  includeAlternatives: boolean;
  maxAlternatives?: number;
  includeGeometry: boolean;
}

/**
 * Builds a deterministic cache key incorporating facility IDs, rounded coordinates,
 * transport profile, and route options so coordinate changes automatically invalidate cache.
 */
export function buildRouteCacheKey(params: RouteCacheKeyParams): string {
  const oLat = params.origin.latitude.toFixed(5);
  const oLon = params.origin.longitude.toFixed(5);
  const dLat = params.destination.latitude.toFixed(5);
  const dLon = params.destination.longitude.toFixed(5);
  return [
    params.originFacilityId,
    params.destinationFacilityId,
    `${oLat},${oLon}`,
    `${dLat},${dLon}`,
    params.transportProfile,
    params.includeAlternatives
      ? `alt-${params.maxAlternatives ?? 2}`
      : "single",
    params.includeGeometry ? "geom" : "nogeom",
  ].join("|");
}

/**
 * In-memory deterministic RouteCacheStore using injected timestamps for expiration checks.
 */
export class InMemoryRouteCache implements RouteCacheStore {
  private readonly entries = new Map<string, CachedRouteEntry>();

  get(cacheKey: string, nowIso: ISODateTime): CachedRouteEntry | null {
    const entry = this.entries.get(cacheKey);
    if (!entry) {
      return null;
    }

    const nowMs = Date.parse(nowIso);
    const expiresMs = Date.parse(entry.expiresAt);
    const cachedMs = Date.parse(entry.cachedAt);
    if (
      Number.isNaN(nowMs) ||
      Number.isNaN(expiresMs) ||
      Number.isNaN(cachedMs) ||
      nowMs < cachedMs ||
      nowMs >= expiresMs
    ) {
      this.entries.delete(cacheKey);
      return null;
    }

    return {
      ...entry,
      routes: entry.routes.map((route) => ({
        ...route,
        geometry: route.geometry
          ? {
              ...route.geometry,
              coordinates: route.geometry.coordinates.map(
                ([lon, lat]) => [lon, lat] as const,
              ),
            }
          : route.geometry,
        roadClasses: route.roadClasses ? [...route.roadClasses] : undefined,
        warnings: route.warnings ? [...route.warnings] : undefined,
      })),
    };
  }

  set(cacheKey: string, entry: CachedRouteEntry): void {
    this.entries.set(cacheKey, {
      ...entry,
      routes: entry.routes.map((route) => ({
        ...route,
        geometry: route.geometry
          ? {
              ...route.geometry,
              coordinates: route.geometry.coordinates.map(
                ([lon, lat]) => [lon, lat] as const,
              ),
            }
          : route.geometry,
        roadClasses: route.roadClasses ? [...route.roadClasses] : undefined,
        warnings: route.warnings ? [...route.warnings] : undefined,
      })),
    });
  }

  delete(cacheKey: string): void {
    this.entries.delete(cacheKey);
  }

  clear(): void {
    this.entries.clear();
  }

  size(): number {
    return this.entries.size;
  }
}
