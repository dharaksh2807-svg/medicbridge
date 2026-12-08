/**
 * MediBridge — Phase 3A: Distance and Route Intelligence Engine
 *
 * Coordinates:
 * 1. Facility coordinate validation
 * 2. Independent Haversine straight-line distance
 * 3. Cache lookup (preserving original provider provenance)
 * 4. Primary road-distance provider invocation
 * 5. Route alternatives evaluation & suitability checks
 * 6. Structured failure handling & optional simulated fallback
 *
 * Guarantees:
 * - Straight-line distance is NEVER represented as road distance.
 * - Routes are NEVER invented when providers fail and no simulated fixture exists.
 * - Every result clearly distinguishes straight-line, road, live, cached, simulated, and unavailable states.
 */

import type { ISODateTime, RouteDTO } from "@/contracts/dto";
import { buildRouteCacheKey } from "./cache";
import {
  calculateStraightLineDistance,
  roundDistanceKm,
  isRoadDistanceGeographicallyValid,
} from "./haversine";
import {
  buildUnavailableRouteSuitability,
  evaluateRouteSuitability,
  rankRouteAlternatives,
} from "./suitability";
import type {
  CachedRouteEntry,
  EvaluatedRouteOption,
  FacilityLocationInput,
  GeometryProvenance,
  ProviderAttemptRecord,
  ProviderRouteOption,
  RouteCacheStore,
  RouteConfidence,
  RouteFailureDetail,
  RouteIntelligenceResult,
  RouteResolutionOptions,
  RouteSourceMetadata,
  RoutingProvider,
  RoutingProviderRequest,
  RoutingProviderResponse,
  StraightLineDistanceResult,
  TransportProfile,
} from "./types";
import {
  CoordinateValidationError,
  validateFacilityCoordinates,
} from "./validation";

export interface DistanceRouteServiceConfig {
  /** Primary live routing provider (e.g., OsrmRoutingProvider or another provider). Optional for fixture-only mode. */
  primaryProvider?: RoutingProvider;
  /** Optional route cache store. */
  cache?: RouteCacheStore;
  /** Cache TTL in seconds for live provider responses. Default: 1800 (30 minutes). */
  cacheTtlSeconds?: number;
  /** Optional simulated fallback provider backed by explicit deterministic fixtures. */
  simulatedFallbackProvider?: RoutingProvider;
  /** Whether to fall back to simulatedFallbackProvider when primaryProvider fails. Default: true if fallback provider is set. */
  allowSimulatedFallback?: boolean;
  /**
   * Whether to fall back to simulatedFallbackProvider when primaryProvider reports UNREACHABLE_FACILITY.
   * Default: false (an unreachable road topology from a live provider should not be masked by a fixture).
   */
  fallbackOnUnreachable?: boolean;
  /** Injected deterministic clock returning ISO-8601 UTC timestamp. */
  clock?: () => ISODateTime;
}

const DEFAULT_TRANSPORT_PROFILE: TransportProfile = "driving";
const DEFAULT_CACHE_TTL_SECONDS = 1800;
const DEFAULT_MAX_ALTERNATIVES = 2;

function roundMinutes(seconds: number): number {
  return Math.round((seconds / 60) * 100) / 100;
}

function addSecondsIso(iso: ISODateTime, seconds: number): ISODateTime {
  const baseMs = Date.parse(iso);
  if (Number.isNaN(baseMs)) {
    return iso;
  }
  return new Date(baseMs + seconds * 1000).toISOString();
}

function detectGeometryProvenance(
  routes: EvaluatedRouteOption[],
): GeometryProvenance {
  const primaryGeom = routes[0]?.geometry;
  if (!primaryGeom) {
    return "NONE";
  }
  return primaryGeom.provenance;
}

function validateProviderRoutes(
  routes: ProviderRouteOption[],
  providerName: string,
  asOf: ISODateTime,
  minimumRoadDistanceMeters = 0,
): RouteFailureDetail | null {
  if (!Array.isArray(routes) || routes.length === 0) {
    return {
      code: "PROVIDER_INVALID_RESPONSE",
      message: `Provider ${providerName} returned no routes.`,
      providerName,
      retryable: false,
      occurredAt: asOf,
    };
  }

  for (let i = 0; i < routes.length; i += 1) {
    const r = routes[i];
    if (
      !Number.isFinite(r.roadDistanceMeters) ||
      r.roadDistanceMeters < 0 ||
      !isRoadDistanceGeographicallyValid(
        r.roadDistanceMeters / 1000,
        minimumRoadDistanceMeters / 1000,
      ) ||
      !Number.isFinite(r.travelDurationSeconds) ||
      r.travelDurationSeconds < 0
    ) {
      return {
        code: "PROVIDER_INVALID_RESPONSE",
        message: `Provider ${providerName} route[${i}] contained invalid metrics or road distance below the geographic lower bound.`,
        providerName,
        retryable: false,
        occurredAt: asOf,
      };
    }
  }

  return null;
}

function evaluateProviderRoutes(
  rawRoutes: ProviderRouteOption[],
  straightLine: StraightLineDistanceResult,
  sourceMetadataPreview: Pick<
    RouteSourceMetadata,
    "isSimulated" | "isRoadDistanceAvailable" | "fallbackApplied"
  >,
  options: RouteResolutionOptions,
): EvaluatedRouteOption[] {
  const evaluated: EvaluatedRouteOption[] = rawRoutes.map((raw, idx) => {
    const roadDistanceKm = roundDistanceKm(raw.roadDistanceMeters / 1000, 4);
    const travelDurationMinutes = roundMinutes(raw.travelDurationSeconds);
    const detourRatio =
      straightLine.straightLineDistanceKm > 0
        ? Math.round(
            (roadDistanceKm / straightLine.straightLineDistanceKm) * 1000,
          ) / 1000
        : null;

    const roadClasses = raw.roadClasses ? [...raw.roadClasses] : [];
    const suitability = evaluateRouteSuitability(
      {
        roadDistanceKm,
        travelDurationMinutes,
        detourRatio,
        roadClasses,
      },
      sourceMetadataPreview,
      options.constraints,
    );

    return {
      routeId: raw.routeId || `route-${idx + 1}`,
      rank: idx + 1,
      roadDistanceKm,
      roadDistanceMeters: Math.round(raw.roadDistanceMeters),
      travelDurationMinutes,
      travelDurationSeconds: Math.round(raw.travelDurationSeconds),
      detourRatio,
      summary: raw.summary ?? null,
      roadClasses,
      warnings: [...(raw.warnings ?? []), ...suitability.warnings],
      geometry: raw.geometry ?? null,
      suitability,
    };
  });

  return rankRouteAlternatives(
    evaluated,
    options.selectionStrategy ?? "SUITABILITY_THEN_FASTEST",
  );
}

function buildUnavailableResult(params: {
  originFacilityId: string;
  destinationFacilityId: string;
  transportProfile: TransportProfile;
  straightLine: StraightLineDistanceResult | null;
  failure: RouteFailureDetail;
  providerAttempts: ProviderAttemptRecord[];
}): RouteIntelligenceResult {
  const suitability = buildUnavailableRouteSuitability(
    params.failure.code,
    params.failure.message,
  );

  const sourceMetadata: RouteSourceMetadata = {
    dtoSource: "UNAVAILABLE",
    resultType: "UNAVAILABLE",
    isLiveProvider: false,
    isCached: false,
    isSimulated: false,
    isRoadDistanceAvailable: false,
    providerName: params.failure.providerName,
    originalSource: null,
    originalProviderName: null,
    retrievedAt: null,
    cachedAt: null,
    cacheExpiresAt: null,
    fallbackApplied: false,
    fallbackReason: null,
    confidence: "NONE",
    geometryProvenance: "NONE",
    simulatedLabel: null,
  };

  return {
    originFacilityId: params.originFacilityId,
    destinationFacilityId: params.destinationFacilityId,
    transportProfile: params.transportProfile,
    straightLineDistanceKm: params.straightLine?.straightLineDistanceKm ?? null,
    straightLine: params.straightLine,
    roadDistanceKm: null,
    roadDistanceMeters: null,
    travelDurationMinutes: null,
    travelDurationSeconds: null,
    primaryRoute: null,
    alternatives: [],
    allRoutes: [],
    sourceMetadata,
    suitability,
    failure: params.failure,
    providerAttempts: params.providerAttempts,
  };
}

export class DistanceRouteService {
  private readonly primaryProvider?: RoutingProvider;
  private readonly cache?: RouteCacheStore;
  private readonly cacheTtlSeconds: number;
  private readonly simulatedFallbackProvider?: RoutingProvider;
  private readonly allowSimulatedFallback: boolean;
  private readonly fallbackOnUnreachable: boolean;
  private readonly clock: () => ISODateTime;

  constructor(config: DistanceRouteServiceConfig = {}) {
    this.primaryProvider = config.primaryProvider;
    this.cache = config.cache;
    this.cacheTtlSeconds = config.cacheTtlSeconds ?? DEFAULT_CACHE_TTL_SECONDS;
    this.simulatedFallbackProvider = config.simulatedFallbackProvider;
    this.allowSimulatedFallback =
      config.allowSimulatedFallback ??
      Boolean(config.simulatedFallbackProvider);
    this.fallbackOnUnreachable = config.fallbackOnUnreachable ?? false;
    this.clock =
      config.clock ??
      (() => {
        throw new Error(
          "An injected routing clock or asOf timestamp is required.",
        );
      });
  }

  public async resolveRoute(
    origin: FacilityLocationInput,
    destination: FacilityLocationInput,
    options: RouteResolutionOptions = {},
  ): Promise<RouteIntelligenceResult> {
    const asOf = options.asOf ?? this.clock();
    if (!Number.isFinite(Date.parse(asOf)))
      throw new Error("Invalid routing asOf timestamp.");
    const transportProfile =
      options.transportProfile ?? DEFAULT_TRANSPORT_PROFILE;
    const includeAlternatives = options.includeAlternatives ?? true;
    const maxAlternatives = options.maxAlternatives ?? DEFAULT_MAX_ALTERNATIVES;
    if (!Number.isSafeInteger(maxAlternatives) || maxAlternatives < 0)
      throw new Error("Invalid maxAlternatives.");
    const includeGeometry = options.includeGeometry ?? false;
    const throwOnInvalid = options.throwOnInvalidCoordinates ?? true;
    const providerAttempts: ProviderAttemptRecord[] = [];

    // 1. Validate origin and destination facility coordinates
    const originCheck = validateFacilityCoordinates(origin);
    const destCheck = validateFacilityCoordinates(destination);

    if (originCheck.status === "INVALID" || originCheck.status === "PARTIAL") {
      const msg = `Origin facility ${origin.facilityId} has invalid coordinates: ${originCheck.issues.map((i) => i.message).join(" ")}`;
      if (throwOnInvalid) {
        throw new CoordinateValidationError(
          msg,
          originCheck.issues,
          origin.facilityId,
        );
      }
      return buildUnavailableResult({
        originFacilityId: origin.facilityId,
        destinationFacilityId: destination.facilityId,
        transportProfile,
        straightLine: null,
        failure: {
          code: "INVALID_COORDINATES",
          message: msg,
          providerName: null,
          retryable: false,
          occurredAt: asOf,
        },
        providerAttempts,
      });
    }

    if (destCheck.status === "INVALID" || destCheck.status === "PARTIAL") {
      const msg = `Destination facility ${destination.facilityId} has invalid coordinates: ${destCheck.issues.map((i) => i.message).join(" ")}`;
      if (throwOnInvalid) {
        throw new CoordinateValidationError(
          msg,
          destCheck.issues,
          destination.facilityId,
        );
      }
      return buildUnavailableResult({
        originFacilityId: origin.facilityId,
        destinationFacilityId: destination.facilityId,
        transportProfile,
        straightLine: null,
        failure: {
          code: "INVALID_COORDINATES",
          message: msg,
          providerName: null,
          retryable: false,
          occurredAt: asOf,
        },
        providerAttempts,
      });
    }

    if (!originCheck.coordinate || !destCheck.coordinate) {
      const missingIds = [
        !originCheck.coordinate ? origin.facilityId : null,
        !destCheck.coordinate ? destination.facilityId : null,
      ].filter(Boolean);

      return buildUnavailableResult({
        originFacilityId: origin.facilityId,
        destinationFacilityId: destination.facilityId,
        transportProfile,
        straightLine: null,
        failure: {
          code: "MISSING_COORDINATES",
          message: `Missing geographic coordinates for facility: ${missingIds.join(", ")}.`,
          providerName: null,
          retryable: false,
          occurredAt: asOf,
        },
        providerAttempts,
      });
    }

    // 2. Compute Haversine straight-line distance independently of road routing
    const straightLine = calculateStraightLineDistance(
      originCheck.coordinate,
      destCheck.coordinate,
    );

    const cacheKey = buildRouteCacheKey({
      originFacilityId: origin.facilityId,
      destinationFacilityId: destination.facilityId,
      origin: originCheck.coordinate,
      destination: destCheck.coordinate,
      transportProfile,
      includeAlternatives,
      maxAlternatives,
      includeGeometry,
    });

    // 3. Check cache (if enabled and not bypassed)
    if (this.cache && !options.bypassCache) {
      const cached = await this.cache.get(cacheKey, asOf);
      if (
        cached &&
        !validateProviderRoutes(
          cached.routes,
          cached.originalProviderName,
          asOf,
          cached.originalSource === "SIMULATED"
            ? 0
            : straightLine.straightLineDistanceMeters,
        ) &&
        !(
          cached.originalSource === "SIMULATED" &&
          !(options.allowSimulatedFallback ?? this.allowSimulatedFallback) &&
          this.primaryProvider?.providerKind !== "SIMULATED"
        )
      ) {
        const isSimulatedOriginal = cached.originalSource === "SIMULATED";
        const ranked = evaluateProviderRoutes(
          cached.routes,
          straightLine,
          {
            isSimulated: isSimulatedOriginal,
            isRoadDistanceAvailable: true,
            fallbackApplied: false,
          },
          options,
        );
        const primaryRoute = ranked[0];
        const confidence: RouteConfidence = isSimulatedOriginal
          ? "LOW"
          : "MEDIUM";

        const sourceMetadata: RouteSourceMetadata = {
          dtoSource: "CACHE",
          resultType: "CACHED",
          isLiveProvider: false,
          isCached: true,
          isSimulated: isSimulatedOriginal,
          isRoadDistanceAvailable: true,
          providerName: cached.originalProviderName,
          originalSource: cached.originalSource,
          originalProviderName: cached.originalProviderName,
          retrievedAt: cached.originalRetrievedAt,
          cachedAt: cached.cachedAt,
          cacheExpiresAt: cached.expiresAt,
          fallbackApplied: false,
          fallbackReason: null,
          confidence,
          geometryProvenance: detectGeometryProvenance(ranked),
          simulatedLabel: cached.simulatedLabel ?? null,
        };

        return {
          originFacilityId: origin.facilityId,
          destinationFacilityId: destination.facilityId,
          transportProfile,
          straightLineDistanceKm: straightLine.straightLineDistanceKm,
          straightLine,
          roadDistanceKm: primaryRoute.roadDistanceKm,
          roadDistanceMeters: primaryRoute.roadDistanceMeters,
          travelDurationMinutes: primaryRoute.travelDurationMinutes,
          travelDurationSeconds: primaryRoute.travelDurationSeconds,
          primaryRoute,
          alternatives: ranked.slice(1),
          allRoutes: ranked,
          sourceMetadata,
          suitability: primaryRoute.suitability,
          failure: null,
          providerAttempts,
        };
      }
    }

    const providerRequest: RoutingProviderRequest = {
      originFacilityId: origin.facilityId,
      destinationFacilityId: destination.facilityId,
      origin: originCheck.coordinate,
      destination: destCheck.coordinate,
      transportProfile,
      includeAlternatives,
      maxAlternatives,
      includeGeometry,
      asOf,
    };

    // 4. Invoke primary routing provider if configured
    let primaryFailure: RouteFailureDetail | null = null;

    if (this.primaryProvider) {
      let response: RoutingProviderResponse;
      try {
        response = await this.primaryProvider.getRoute(providerRequest);
      } catch (error) {
        response = {
          ok: false as const,
          providerName: this.primaryProvider.name,
          providerKind: this.primaryProvider.providerKind,
          failure: {
            code: "PROVIDER_ERROR" as const,
            message: `Primary provider ${this.primaryProvider.name} threw an unexpected error: ${error instanceof Error ? error.message : String(error)}`,
            providerName: this.primaryProvider.name,
            retryable: true,
            occurredAt: asOf,
            cause: error instanceof Error ? error.message : String(error),
          },
        };
      }

      if (response.ok) {
        const validationFailure = validateProviderRoutes(
          response.routes,
          response.providerName,
          asOf,
          response.providerKind === "SIMULATED"
            ? 0
            : straightLine.straightLineDistanceMeters,
        );
        if (!validationFailure) {
          providerAttempts.push({
            providerName: response.providerName,
            providerKind: response.providerKind,
            outcome: "SUCCESS",
            occurredAt: response.retrievedAt,
          });

          const isSimulatedProvider = response.providerKind === "SIMULATED";
          const ranked = evaluateProviderRoutes(
            response.routes,
            straightLine,
            {
              isSimulated: isSimulatedProvider,
              isRoadDistanceAvailable: true,
              fallbackApplied: false,
            },
            options,
          );
          const primaryRoute = ranked[0];

          // Store in cache if configured
          if (this.cache && this.cacheTtlSeconds > 0) {
            const entry: CachedRouteEntry = {
              cacheKey,
              originFacilityId: origin.facilityId,
              destinationFacilityId: destination.facilityId,
              transportProfile,
              originalSource: response.providerKind,
              originalProviderName: response.providerName,
              originalRetrievedAt: response.retrievedAt,
              cachedAt: asOf,
              expiresAt: addSecondsIso(asOf, this.cacheTtlSeconds),
              routes: response.routes,
              simulatedLabel: response.simulatedLabel,
            };
            await this.cache.set(cacheKey, entry);
          }

          const sourceMetadata: RouteSourceMetadata = {
            dtoSource: response.providerKind,
            resultType: isSimulatedProvider ? "SIMULATED" : "LIVE_PROVIDER",
            isLiveProvider: !isSimulatedProvider,
            isCached: false,
            isSimulated: isSimulatedProvider,
            isRoadDistanceAvailable: true,
            providerName: response.providerName,
            originalSource: response.providerKind,
            originalProviderName: response.providerName,
            retrievedAt: response.retrievedAt,
            cachedAt: null,
            cacheExpiresAt: null,
            fallbackApplied: false,
            fallbackReason: null,
            confidence: isSimulatedProvider ? "LOW" : "HIGH",
            geometryProvenance: detectGeometryProvenance(ranked),
            simulatedLabel: response.simulatedLabel ?? null,
          };

          return {
            originFacilityId: origin.facilityId,
            destinationFacilityId: destination.facilityId,
            transportProfile,
            straightLineDistanceKm: straightLine.straightLineDistanceKm,
            straightLine,
            roadDistanceKm: primaryRoute.roadDistanceKm,
            roadDistanceMeters: primaryRoute.roadDistanceMeters,
            travelDurationMinutes: primaryRoute.travelDurationMinutes,
            travelDurationSeconds: primaryRoute.travelDurationSeconds,
            primaryRoute,
            alternatives: ranked.slice(1),
            allRoutes: ranked,
            sourceMetadata,
            suitability: primaryRoute.suitability,
            failure: null,
            providerAttempts,
          };
        }

        primaryFailure = validationFailure;
        providerAttempts.push({
          providerName: response.providerName,
          providerKind: response.providerKind,
          outcome: "FAILURE",
          occurredAt: asOf,
          failureCode: validationFailure.code,
          message: validationFailure.message,
        });
      } else {
        primaryFailure = response.failure;
        providerAttempts.push({
          providerName: response.providerName,
          providerKind: response.providerKind,
          outcome: "FAILURE",
          occurredAt: response.failure.occurredAt,
          failureCode: response.failure.code,
          message: response.failure.message,
        });
      }

      // Do not mask an authoritative UNREACHABLE_FACILITY from a live provider with a simulated fallback unless explicitly enabled.
      if (
        primaryFailure.code === "UNREACHABLE_FACILITY" &&
        !this.fallbackOnUnreachable
      ) {
        return buildUnavailableResult({
          originFacilityId: origin.facilityId,
          destinationFacilityId: destination.facilityId,
          transportProfile,
          straightLine,
          failure: primaryFailure,
          providerAttempts,
        });
      }
    }

    // 5. Simulated fallback (when permitted and configured)
    const canFallback =
      (options.allowSimulatedFallback ?? this.allowSimulatedFallback) &&
      Boolean(this.simulatedFallbackProvider);

    if (canFallback && this.simulatedFallbackProvider) {
      let fallbackResponse: RoutingProviderResponse;
      try {
        fallbackResponse =
          await this.simulatedFallbackProvider.getRoute(providerRequest);
      } catch (error) {
        fallbackResponse = {
          ok: false as const,
          providerName: this.simulatedFallbackProvider.name,
          providerKind: this.simulatedFallbackProvider.providerKind,
          failure: {
            code: "PROVIDER_ERROR" as const,
            message: `Simulated fallback provider threw an unexpected error: ${error instanceof Error ? error.message : String(error)}`,
            providerName: this.simulatedFallbackProvider.name,
            retryable: false,
            occurredAt: asOf,
            cause: error instanceof Error ? error.message : String(error),
          },
        };
      }

      if (fallbackResponse.ok) {
        const validationFailure = validateProviderRoutes(
          fallbackResponse.routes,
          fallbackResponse.providerName,
          asOf,
        );
        if (!validationFailure) {
          providerAttempts.push({
            providerName: fallbackResponse.providerName,
            providerKind: fallbackResponse.providerKind,
            outcome: "SUCCESS",
            occurredAt: fallbackResponse.retrievedAt,
          });

          const fallbackApplied = Boolean(primaryFailure);
          const fallbackReason = primaryFailure
            ? `${primaryFailure.code}: ${primaryFailure.message}`
            : null;

          const ranked = evaluateProviderRoutes(
            fallbackResponse.routes,
            straightLine,
            {
              isSimulated: true,
              isRoadDistanceAvailable: true,
              fallbackApplied,
            },
            options,
          );
          const primaryRoute = ranked[0];

          const sourceMetadata: RouteSourceMetadata = {
            dtoSource: "SIMULATED",
            resultType: "SIMULATED",
            isLiveProvider: false,
            isCached: false,
            isSimulated: true,
            isRoadDistanceAvailable: true,
            providerName: fallbackResponse.providerName,
            originalSource: "SIMULATED",
            originalProviderName: fallbackResponse.providerName,
            retrievedAt: fallbackResponse.retrievedAt,
            cachedAt: null,
            cacheExpiresAt: null,
            fallbackApplied,
            fallbackReason,
            confidence: "LOW",
            geometryProvenance: detectGeometryProvenance(ranked),
            simulatedLabel: fallbackResponse.simulatedLabel ?? null,
          };

          return {
            originFacilityId: origin.facilityId,
            destinationFacilityId: destination.facilityId,
            transportProfile,
            straightLineDistanceKm: straightLine.straightLineDistanceKm,
            straightLine,
            roadDistanceKm: primaryRoute.roadDistanceKm,
            roadDistanceMeters: primaryRoute.roadDistanceMeters,
            travelDurationMinutes: primaryRoute.travelDurationMinutes,
            travelDurationSeconds: primaryRoute.travelDurationSeconds,
            primaryRoute,
            alternatives: ranked.slice(1),
            allRoutes: ranked,
            sourceMetadata,
            suitability: primaryRoute.suitability,
            failure: null,
            providerAttempts,
          };
        }

        providerAttempts.push({
          providerName: fallbackResponse.providerName,
          providerKind: fallbackResponse.providerKind,
          outcome: "FAILURE",
          occurredAt: asOf,
          failureCode: validationFailure.code,
          message: validationFailure.message,
        });

        return buildUnavailableResult({
          originFacilityId: origin.facilityId,
          destinationFacilityId: destination.facilityId,
          transportProfile,
          straightLine,
          failure: primaryFailure ?? validationFailure,
          providerAttempts,
        });
      }

      providerAttempts.push({
        providerName: fallbackResponse.providerName,
        providerKind: fallbackResponse.providerKind,
        outcome: "FAILURE",
        occurredAt: fallbackResponse.failure.occurredAt,
        failureCode: fallbackResponse.failure.code,
        message: fallbackResponse.failure.message,
      });

      // Preserve UNREACHABLE_FACILITY from fixture, otherwise report primary failure if primary failed, else fixture failure.
      const finalFailure =
        fallbackResponse.failure.code === "UNREACHABLE_FACILITY"
          ? fallbackResponse.failure
          : (primaryFailure ?? fallbackResponse.failure);

      return buildUnavailableResult({
        originFacilityId: origin.facilityId,
        destinationFacilityId: destination.facilityId,
        transportProfile,
        straightLine,
        failure: finalFailure,
        providerAttempts,
      });
    }

    // 6. No provider succeeded and no fallback applied -> UNAVAILABLE (never invent road distance)
    const terminalFailure: RouteFailureDetail = primaryFailure ?? {
      code: "PROVIDER_UNAVAILABLE",
      message:
        "No routing provider or simulated fixture provider is configured.",
      providerName: null,
      retryable: false,
      occurredAt: asOf,
    };

    return buildUnavailableResult({
      originFacilityId: origin.facilityId,
      destinationFacilityId: destination.facilityId,
      transportProfile,
      straightLine,
      failure: terminalFailure,
      providerAttempts,
    });
  }
}

export function createDistanceRouteService(
  config: DistanceRouteServiceConfig = {},
): DistanceRouteService {
  return new DistanceRouteService(config);
}

/**
 * Projects a RouteIntelligenceResult into the canonical RouteDTO contract (src/contracts/dto.ts).
 */
export function toRouteDTO(result: RouteIntelligenceResult): RouteDTO {
  return {
    originFacilityId: result.originFacilityId,
    destinationFacilityId: result.destinationFacilityId,
    straightLineDistanceKm: result.straightLineDistanceKm,
    roadDistanceKm: result.roadDistanceKm,
    travelDurationMinutes: result.travelDurationMinutes,
    source: result.sourceMetadata.dtoSource,
    originalSource: result.sourceMetadata.originalSource,
    retrievedAt: result.sourceMetadata.retrievedAt,
  };
}
