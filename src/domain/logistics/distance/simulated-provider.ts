/**
 * MediBridge — Phase 3A: Deterministic Simulated Route Fixture Provider
 *
 * Rules:
 * 1. Returns ONLY explicitly configured, labelled simulated route fixtures.
 * 2. NEVER invents or synthesizes road routes from Haversine distance for unknown corridors.
 * 3. Supports explicit unreachable corridor fixtures for deterministic testing.
 */

import type { UUID } from "@/contracts/dto";
import { calculateHaversineDistanceKm } from "./haversine";
import type {
  ProviderRouteOption,
  RouteGeometry,
  RouteRoadClass,
  RoutingProvider,
  RoutingProviderRequest,
  RoutingProviderResponse,
  TransportProfile,
} from "./types";

export const DEFAULT_SIMULATED_LABEL =
  "SYNTHETIC_SIMULATED_ROUTE_FIXTURE_NOT_LIVE_ROAD_DATA";

export interface SimulatedRouteFixtureOption {
  routeId: string;
  roadDistanceKm: number;
  travelDurationMinutes: number;
  summary?: string;
  roadClasses?: RouteRoadClass[];
  warnings?: string[];
  geometryCoordinates?: ReadonlyArray<readonly [number, number]>;
}

export interface SimulatedReachableCorridorFixture {
  originFacilityId: UUID;
  destinationFacilityId: UUID;
  reachable: true;
  /** Optional transport profile scope; omit to match any transport profile. */
  transportProfile?: TransportProfile;
  /** If true, fixture also matches destination -> origin with reversed geometry. */
  bidirectional?: boolean;
  routes: SimulatedRouteFixtureOption[];
  simulatedLabel?: string;
}

export interface SimulatedUnreachableCorridorFixture {
  originFacilityId: UUID;
  destinationFacilityId: UUID;
  reachable: false;
  transportProfile?: TransportProfile;
  bidirectional?: boolean;
  unreachableReason: string;
}

export type SimulatedRouteCorridorFixture =
  SimulatedReachableCorridorFixture | SimulatedUnreachableCorridorFixture;

export interface SimulatedRouteFixtureProviderConfig {
  providerName?: string;
  simulatedLabel?: string;
  fixtures: SimulatedRouteCorridorFixture[];
}

function buildFixtureGeometry(
  coords: ReadonlyArray<readonly [number, number]> | undefined,
  reversed: boolean,
  label: string,
): RouteGeometry | null {
  if (!coords || coords.length < 2) {
    return null;
  }
  const ordered = reversed ? [...coords].reverse() : [...coords];
  return {
    type: "LineString",
    coordinates: ordered,
    provenance: "SIMULATED_FIXTURE",
    label,
  };
}

/**
 * Deterministic simulated routing provider backed strictly by explicit fixtures.
 * Never invents routes for unconfigured facility pairs.
 */
export class SimulatedRouteFixtureProvider implements RoutingProvider {
  public readonly name: string;
  public readonly providerKind = "SIMULATED" as const;

  private readonly simulatedLabel: string;
  private readonly fixtures: SimulatedRouteCorridorFixture[];

  constructor(config: SimulatedRouteFixtureProviderConfig) {
    this.name = config.providerName ?? "simulated-route-fixtures";
    this.simulatedLabel = config.simulatedLabel ?? DEFAULT_SIMULATED_LABEL;
    this.fixtures = [...config.fixtures];
  }

  private findMatchingFixture(
    originFacilityId: UUID,
    destinationFacilityId: UUID,
    transportProfile: TransportProfile,
  ): { fixture: SimulatedRouteCorridorFixture; reversed: boolean } | null {
    // Prefer exact transportProfile match first, then profile-agnostic fixture.
    for (const requireExactProfile of [true, false]) {
      for (const fixture of this.fixtures) {
        const profileMatches = requireExactProfile
          ? fixture.transportProfile === transportProfile
          : fixture.transportProfile === undefined;
        if (!profileMatches) {
          continue;
        }

        if (
          fixture.originFacilityId === originFacilityId &&
          fixture.destinationFacilityId === destinationFacilityId
        ) {
          return { fixture, reversed: false };
        }

        if (
          fixture.bidirectional &&
          fixture.originFacilityId === destinationFacilityId &&
          fixture.destinationFacilityId === originFacilityId
        ) {
          return { fixture, reversed: true };
        }
      }
    }

    return null;
  }

  public async getRoute(
    request: RoutingProviderRequest,
  ): Promise<RoutingProviderResponse> {
    const match = this.findMatchingFixture(
      request.originFacilityId,
      request.destinationFacilityId,
      request.transportProfile,
    );

    if (!match) {
      return {
        ok: false,
        providerName: this.name,
        providerKind: this.providerKind,
        failure: {
          code: "NO_SIMULATED_FIXTURE",
          message: `No simulated route fixture configured for ${request.originFacilityId} -> ${request.destinationFacilityId} (${request.transportProfile}).`,
          providerName: this.name,
          retryable: false,
          occurredAt: request.asOf,
        },
      };
    }

    const { fixture, reversed } = match;

    if (!fixture.reachable) {
      return {
        ok: false,
        providerName: this.name,
        providerKind: this.providerKind,
        failure: {
          code: "UNREACHABLE_FACILITY",
          message: fixture.unreachableReason,
          providerName: this.name,
          retryable: false,
          occurredAt: request.asOf,
        },
      };
    }

    if (fixture.routes.length === 0) {
      return {
        ok: false,
        providerName: this.name,
        providerKind: this.providerKind,
        failure: {
          code: "PROVIDER_INVALID_RESPONSE",
          message: `Simulated fixture for ${request.originFacilityId} -> ${request.destinationFacilityId} contains no routes.`,
          providerName: this.name,
          retryable: false,
          occurredAt: request.asOf,
        },
      };
    }

    const straightLineKm = calculateHaversineDistanceKm(
      request.origin,
      request.destination,
    );
    const label = fixture.simulatedLabel ?? this.simulatedLabel;
    const maxCount = request.includeAlternatives
      ? Math.max(1, request.maxAlternatives + 1)
      : 1;

    const options: ProviderRouteOption[] = [];
    for (let i = 0; i < Math.min(fixture.routes.length, maxCount); i += 1) {
      const entry = fixture.routes[i];
      if (
        !Number.isFinite(entry.roadDistanceKm) ||
        entry.roadDistanceKm < 0 ||
        !Number.isFinite(entry.travelDurationMinutes) ||
        entry.travelDurationMinutes < 0
      ) {
        return {
          ok: false,
          providerName: this.name,
          providerKind: this.providerKind,
          failure: {
            code: "PROVIDER_INVALID_RESPONSE",
            message: `Simulated fixture route ${entry.routeId} has invalid negative or non-finite distance/duration.`,
            providerName: this.name,
            retryable: false,
            occurredAt: request.asOf,
          },
        };
      }

      // Guardrail: road distance cannot be physically shorter than straight-line distance (allow 10m rounding tolerance).
      if (entry.roadDistanceKm + 0.01 < straightLineKm) {
        return {
          ok: false,
          providerName: this.name,
          providerKind: this.providerKind,
          failure: {
            code: "PROVIDER_INVALID_RESPONSE",
            message: `Simulated fixture route ${entry.routeId} roadDistanceKm (${entry.roadDistanceKm}) is shorter than straight-line distance (${straightLineKm.toFixed(4)} km).`,
            providerName: this.name,
            retryable: false,
            occurredAt: request.asOf,
          },
        };
      }

      options.push({
        routeId: entry.routeId,
        roadDistanceMeters: Math.round(entry.roadDistanceKm * 1000),
        travelDurationSeconds: Math.round(entry.travelDurationMinutes * 60),
        summary: entry.summary,
        roadClasses: entry.roadClasses ? [...entry.roadClasses] : undefined,
        warnings: entry.warnings ? [...entry.warnings] : undefined,
        geometry: request.includeGeometry
          ? buildFixtureGeometry(entry.geometryCoordinates, reversed, label)
          : null,
      });
    }

    return {
      ok: true,
      providerName: this.name,
      providerKind: this.providerKind,
      retrievedAt: request.asOf,
      routes: options,
      simulatedLabel: label,
    };
  }
}

/**
 * Deterministic default simulated route fixtures aligned with MediBridge's
 * synthetic Bhopal / regional demo facilities.
 */
export function createDefaultSimulatedRouteFixtures(): SimulatedRouteCorridorFixture[] {
  return [
    {
      originFacilityId: "DEMO-B",
      destinationFacilityId: "DEMO-A",
      reachable: true,
      bidirectional: true,
      routes: [
        {
          routeId: "sim-demo-b-to-a-primary",
          roadDistanceKm: 4.5,
          travelDurationMinutes: 14,
          summary: "Simulated Regional Arterial Corridor (B -> A)",
          roadClasses: ["ARTERIAL", "URBAN"],
        },
        {
          routeId: "sim-demo-b-to-a-bypass",
          roadDistanceKm: 22.8,
          travelDurationMinutes: 31,
          summary: "Simulated Ring Road Bypass (B -> A)",
          roadClasses: ["HIGHWAY", "TOLL"],
        },
      ],
    },
    {
      originFacilityId: "DEMO-C",
      destinationFacilityId: "DEMO-A",
      reachable: true,
      bidirectional: true,
      routes: [
        {
          routeId: "sim-demo-c-to-a-primary",
          roadDistanceKm: 5.6,
          travelDurationMinutes: 18,
          summary: "Simulated District Highway Corridor (C -> A)",
          roadClasses: ["HIGHWAY", "ARTERIAL"],
        },
      ],
    },
    {
      originFacilityId: "DEMO-ISLAND",
      destinationFacilityId: "DEMO-A",
      reachable: false,
      bidirectional: true,
      unreachableReason:
        "No connected road corridor available between isolated facility DEMO-ISLAND and DEMO-A.",
    },
  ];
}
