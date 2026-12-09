/**
 * MediBridge — Phase 3A: OSRM-Compatible Road Routing Provider Adapter
 * Implements RoutingProvider so OSRM can be plugged in or swapped without changing
 * redistribution or logistics domain logic.
 */

import type {
  ProviderRouteOption,
  RouteGeometry,
  RoutingProvider,
  RoutingProviderRequest,
  RoutingProviderResponse,
  TransportProfile,
} from "./types";

export interface OsrmFetchResponse {
  ok: boolean;
  status: number;
  statusText?: string;
  json(): Promise<unknown>;
}

export type OsrmFetchFn = (
  input: string,
  init?: { signal?: AbortSignal; headers?: Record<string, string> },
) => Promise<OsrmFetchResponse>;

export interface OsrmRoutingProviderConfig {
  /** Base URL of the OSRM server (e.g. "https://router.project-osrm.org" or internal OSRM instance). */
  baseUrl: string;
  /** Provider display name recorded in route source metadata. Default: "osrm". */
  providerName?: string;
  /** Request timeout in milliseconds. Default: 5000. */
  timeoutMs?: number;
  /** Optional custom OSRM profile mapping per MediBridge TransportProfile. */
  profileMap?: Partial<Record<TransportProfile, string>>;
  /** Injectable fetch implementation for deterministic testing and custom HTTP clients. */
  fetchFn?: OsrmFetchFn;
}

interface OsrmApiRoute {
  distance?: unknown;
  duration?: unknown;
  legs?: Array<{ summary?: unknown }>;
  geometry?: {
    type?: unknown;
    coordinates?: unknown;
  };
}

interface OsrmApiPayload {
  code?: unknown;
  message?: unknown;
  routes?: unknown;
}

const DEFAULT_PROFILE_MAP: Record<TransportProfile, string> = {
  driving: "driving",
  cold_chain_van: "driving",
  emergency_ambulance: "driving",
  heavy_truck: "driving",
};

function parseOsrmGeometry(
  raw: OsrmApiRoute["geometry"],
): RouteGeometry | null {
  if (!raw || raw.type !== "LineString" || !Array.isArray(raw.coordinates)) {
    return null;
  }

  const coords: Array<readonly [number, number]> = [];
  for (const point of raw.coordinates) {
    if (
      !Array.isArray(point) ||
      point.length < 2 ||
      typeof point[0] !== "number" ||
      typeof point[1] !== "number" ||
      !Number.isFinite(point[0]) ||
      !Number.isFinite(point[1])
    ) {
      return null;
    }
    coords.push([point[0], point[1]] as const);
  }

  if (coords.length < 2) {
    return null;
  }

  return {
    type: "LineString",
    coordinates: coords,
    provenance: "PROVIDER_SUPPLIED",
  };
}

export class OsrmRoutingProvider implements RoutingProvider {
  public readonly name: string;
  public readonly providerKind = "OSRM" as const;

  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly profileMap: Record<TransportProfile, string>;
  private readonly fetchFn: OsrmFetchFn;

  constructor(config: OsrmRoutingProviderConfig) {
    if (!config.baseUrl || config.baseUrl.trim().length === 0) {
      throw new Error("OsrmRoutingProvider requires a non-empty baseUrl.");
    }
    const parsedUrl = new URL(config.baseUrl.trim());
    if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
      throw new Error(
        `OsrmRoutingProvider requires an http or https baseUrl, received ${parsedUrl.protocol}`,
      );
    }
    if (parsedUrl.username || parsedUrl.password) {
      throw new Error(
        "OsrmRoutingProvider baseUrl must not include embedded credentials.",
      );
    }
    this.baseUrl = config.baseUrl.trim().replace(/\/+$/, "");
    this.name = config.providerName ?? "osrm";
    this.timeoutMs = config.timeoutMs ?? 5000;
    this.profileMap = {
      ...DEFAULT_PROFILE_MAP,
      ...config.profileMap,
    };
    this.fetchFn =
      config.fetchFn ??
      ((url, init) => fetch(url, init) as Promise<OsrmFetchResponse>);
  }

  public buildRouteUrl(request: RoutingProviderRequest): string {
    const profile = this.profileMap[request.transportProfile] ?? "driving";
    const coordinates = `${request.origin.longitude},${request.origin.latitude};${request.destination.longitude},${request.destination.latitude}`;
    const params = new URLSearchParams({
      overview: request.includeGeometry ? "full" : "false",
      geometries: "geojson",
      alternatives: request.includeAlternatives ? "true" : "false",
      steps: "false",
    });

    return `${this.baseUrl}/route/v1/${encodeURIComponent(profile)}/${coordinates}?${params.toString()}`;
  }

  public async getRoute(
    request: RoutingProviderRequest,
  ): Promise<RoutingProviderResponse> {
    const url = this.buildRouteUrl(request);
    const controller = new AbortController();
    let timeoutHandle: ReturnType<typeof setTimeout> | undefined;

    try {
      if (this.timeoutMs > 0) {
        timeoutHandle = setTimeout(() => controller.abort(), this.timeoutMs);
      }

      const response = await this.fetchFn(url, {
        signal: controller.signal,
        headers: { Accept: "application/json" },
      });

      if (response.status === 429) {
        return {
          ok: false,
          providerName: this.name,
          providerKind: this.providerKind,
          failure: {
            code: "PROVIDER_RATE_LIMITED",
            message: `OSRM provider rate-limited request (HTTP 429).`,
            providerName: this.name,
            retryable: true,
            httpStatus: 429,
            occurredAt: request.asOf,
          },
        };
      }

      let payload: OsrmApiPayload | null = null;
      try {
        payload = (await response.json()) as OsrmApiPayload;
      } catch {
        payload = null;
      }

      // OSRM returns HTTP 400 with code "NoRoute" or "NoSegment" for unreachable coordinates
      if (
        payload &&
        (payload.code === "NoRoute" || payload.code === "NoSegment")
      ) {
        return {
          ok: false,
          providerName: this.name,
          providerKind: this.providerKind,
          failure: {
            code: "UNREACHABLE_FACILITY",
            message:
              typeof payload.message === "string" && payload.message.length > 0
                ? payload.message
                : `OSRM reported ${String(payload.code)}: no drivable road route between facilities.`,
            providerName: this.name,
            retryable: false,
            httpStatus: response.status,
            occurredAt: request.asOf,
          },
        };
      }

      if (!response.ok) {
        return {
          ok: false,
          providerName: this.name,
          providerKind: this.providerKind,
          failure: {
            code:
              response.status >= 500
                ? "PROVIDER_UNAVAILABLE"
                : "PROVIDER_INVALID_RESPONSE",
            message: `OSRM provider returned HTTP ${response.status}${response.statusText ? ` (${response.statusText})` : ""}.`,
            providerName: this.name,
            retryable: response.status >= 500,
            httpStatus: response.status,
            occurredAt: request.asOf,
          },
        };
      }

      if (
        !payload ||
        payload.code !== "Ok" ||
        !Array.isArray(payload.routes) ||
        payload.routes.length === 0
      ) {
        return {
          ok: false,
          providerName: this.name,
          providerKind: this.providerKind,
          failure: {
            code: "PROVIDER_INVALID_RESPONSE",
            message: `OSRM response missing valid routes (code=${String(payload?.code ?? "unknown")}).`,
            providerName: this.name,
            retryable: false,
            httpStatus: response.status,
            occurredAt: request.asOf,
          },
        };
      }

      const rawRoutes = payload.routes as OsrmApiRoute[];
      const maxCount = request.includeAlternatives
        ? Math.max(1, request.maxAlternatives + 1)
        : 1;

      const parsedRoutes: ProviderRouteOption[] = [];
      for (let i = 0; i < Math.min(rawRoutes.length, maxCount); i += 1) {
        const rawRoute = rawRoutes[i];
        if (
          typeof rawRoute.distance !== "number" ||
          !Number.isFinite(rawRoute.distance) ||
          rawRoute.distance < 0 ||
          typeof rawRoute.duration !== "number" ||
          !Number.isFinite(rawRoute.duration) ||
          rawRoute.duration < 0
        ) {
          return {
            ok: false,
            providerName: this.name,
            providerKind: this.providerKind,
            failure: {
              code: "PROVIDER_INVALID_RESPONSE",
              message: `OSRM route[${i}] contained invalid distance or duration.`,
              providerName: this.name,
              retryable: false,
              httpStatus: response.status,
              occurredAt: request.asOf,
            },
          };
        }

        const firstLegSummary =
          Array.isArray(rawRoute.legs) &&
          typeof rawRoute.legs[0]?.summary === "string" &&
          rawRoute.legs[0].summary.trim().length > 0
            ? rawRoute.legs[0].summary.trim()
            : undefined;

        parsedRoutes.push({
          routeId: `osrm-${i + 1}`,
          roadDistanceMeters: Math.round(rawRoute.distance),
          travelDurationSeconds: Math.round(rawRoute.duration),
          summary: firstLegSummary,
          geometry: request.includeGeometry
            ? parseOsrmGeometry(rawRoute.geometry)
            : null,
        });
      }

      return {
        ok: true,
        providerName: this.name,
        providerKind: this.providerKind,
        retrievedAt: request.asOf,
        routes: parsedRoutes,
      };
    } catch (error) {
      const isAbort =
        error instanceof Error &&
        (error.name === "AbortError" ||
          error.message.toLowerCase().includes("timeout") ||
          error.message.toLowerCase().includes("aborted"));

      return {
        ok: false,
        providerName: this.name,
        providerKind: this.providerKind,
        failure: {
          code: isAbort ? "PROVIDER_TIMEOUT" : "PROVIDER_UNAVAILABLE",
          message: isAbort
            ? `OSRM routing request timed out after ${this.timeoutMs} ms.`
            : `OSRM routing provider request failed: ${error instanceof Error ? error.message : String(error)}`,
          providerName: this.name,
          retryable: true,
          occurredAt: request.asOf,
          cause: error instanceof Error ? error.message : String(error),
        },
      };
    } finally {
      if (timeoutHandle !== undefined) {
        clearTimeout(timeoutHandle);
      }
    }
  }
}
