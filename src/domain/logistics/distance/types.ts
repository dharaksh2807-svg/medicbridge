/**
 * MediBridge — Phase 3A: Distance and Route Intelligence
 * Core domain types, provider contracts, provenance metadata, and suitability models.
 *
 * Invariants:
 * 1. Straight-line (Haversine) distance is ALWAYS distinct from road distance.
 * 2. Straight-line distance NEVER silently substitutes for road distance.
 * 3. Every result explicitly distinguishes live provider, cached, simulated, and unavailable results.
 * 4. Routes are NEVER invented when providers fail and no explicit simulated fixture exists.
 */

import type { ISODateTime, RouteDTO, UUID } from "@/contracts/dto";

export type TransportProfile =
  "driving" | "cold_chain_van" | "emergency_ambulance" | "heavy_truck";

/**
 * Canonical RouteDTO source union from src/contracts/dto.ts.
 */
export type RouteDtoSource = RouteDTO["source"];

/**
 * Live or fixture provider category (never "CACHE" or "UNAVAILABLE").
 */
export type RouteProviderKind = "OSRM" | "OTHER_PROVIDER" | "SIMULATED";

/**
 * High-level provenance classification distinguishing live, cached, simulated, and unavailable results.
 */
export type RouteResultType =
  "LIVE_PROVIDER" | "CACHED" | "SIMULATED" | "UNAVAILABLE";

export type RouteConfidence = "HIGH" | "MEDIUM" | "LOW" | "NONE";

export type GeometryProvenance =
  "PROVIDER_SUPPLIED" | "SIMULATED_FIXTURE" | "NONE";

/**
 * Validated WGS84 geographic coordinate pair.
 */
export interface GeoCoordinate {
  latitude: number;
  longitude: number;
}

/**
 * Raw facility location input matching FacilityDTO nullable coordinates.
 */
export interface FacilityLocationInput {
  facilityId: UUID;
  code?: string;
  name?: string;
  latitude: number | null;
  longitude: number | null;
}

export type CoordinateValidationStatus =
  "VALID" | "MISSING" | "PARTIAL" | "INVALID";

export interface CoordinateValidationIssue {
  field: "latitude" | "longitude" | "coordinates";
  code:
    | "MISSING_LATITUDE"
    | "MISSING_LONGITUDE"
    | "MISSING_COORDINATES"
    | "NON_FINITE_LATITUDE"
    | "NON_FINITE_LONGITUDE"
    | "LATITUDE_OUT_OF_RANGE"
    | "LONGITUDE_OUT_OF_RANGE";
  message: string;
  value: unknown;
}

export interface CoordinateValidationResult {
  valid: boolean;
  status: CoordinateValidationStatus;
  coordinate: GeoCoordinate | null;
  issues: CoordinateValidationIssue[];
  facilityId?: UUID;
}

/**
 * Explicit straight-line Haversine measurement.
 * Never interchangeable with road distance.
 */
export interface StraightLineDistanceResult {
  kind: "STRAIGHT_LINE";
  straightLineDistanceKm: number;
  straightLineDistanceMeters: number;
  earthRadiusKm: number;
  isZeroDistance: boolean;
  origin: GeoCoordinate;
  destination: GeoCoordinate;
}

/**
 * Optional GeoJSON LineString geometry — present ONLY when supplied by a provider or explicit fixture.
 */
export interface RouteGeometry {
  type: "LineString";
  /** [longitude, latitude] pairs in GeoJSON order */
  coordinates: ReadonlyArray<readonly [number, number]>;
  provenance: Exclude<GeometryProvenance, "NONE">;
  label?: string;
}

export type RouteRoadClass =
  "HIGHWAY" | "ARTERIAL" | "URBAN" | "RURAL" | "FERRY" | "TOLL" | "UNPAVED";

/**
 * Raw route candidate returned by a RoutingProvider before suitability assessment.
 */
export interface ProviderRouteOption {
  routeId: string;
  roadDistanceMeters: number;
  travelDurationSeconds: number;
  summary?: string;
  roadClasses?: RouteRoadClass[];
  warnings?: string[];
  geometry?: RouteGeometry | null;
}

export type RouteFailureCode =
  | "MISSING_COORDINATES"
  | "INVALID_COORDINATES"
  | "UNREACHABLE_FACILITY"
  | "PROVIDER_TIMEOUT"
  | "PROVIDER_UNAVAILABLE"
  | "PROVIDER_RATE_LIMITED"
  | "PROVIDER_INVALID_RESPONSE"
  | "NO_SIMULATED_FIXTURE"
  | "PROVIDER_ERROR";

export interface RouteFailureDetail {
  code: RouteFailureCode;
  message: string;
  providerName: string | null;
  retryable: boolean;
  httpStatus?: number;
  occurredAt: ISODateTime;
  cause?: string;
}

export interface ProviderAttemptRecord {
  providerName: string;
  providerKind: RouteProviderKind;
  outcome: "SUCCESS" | "FAILURE";
  occurredAt: ISODateTime;
  failureCode?: RouteFailureCode;
  message?: string;
}

export interface RoutingProviderRequest {
  originFacilityId: UUID;
  destinationFacilityId: UUID;
  origin: GeoCoordinate;
  destination: GeoCoordinate;
  transportProfile: TransportProfile;
  includeAlternatives: boolean;
  maxAlternatives: number;
  includeGeometry: boolean;
  asOf: ISODateTime;
}

export interface RoutingProviderSuccess {
  ok: true;
  providerName: string;
  providerKind: RouteProviderKind;
  retrievedAt: ISODateTime;
  routes: ProviderRouteOption[];
  simulatedLabel?: string;
}

export interface RoutingProviderFailure {
  ok: false;
  providerName: string;
  providerKind: RouteProviderKind;
  failure: RouteFailureDetail;
}

export type RoutingProviderResponse =
  RoutingProviderSuccess | RoutingProviderFailure;

/**
 * Provider abstraction allowing OSRM, Google/Mapbox/Valhalla, or simulated fixture providers
 * to be swapped without modifying redistribution or transfer logic.
 */
export interface RoutingProvider {
  readonly name: string;
  readonly providerKind: RouteProviderKind;
  getRoute(request: RoutingProviderRequest): Promise<RoutingProviderResponse>;
}

/**
 * Operational suitability constraints for medical supply transfers.
 */
export interface RouteSuitabilityConstraints {
  maxRoadDistanceKm?: number | null;
  maxTravelDurationMinutes?: number | null;
  requiresColdChain?: boolean;
  maxColdChainTransitMinutes?: number | null;
  /** Preparation + loading + receiving duration for the complete cold-chain check. */
  nonTravelMinutes?: number | null;
  maxDetourRatio?: number | null;
  restrictedRoadClasses?: RouteRoadClass[];
  /**
   * When true, simulated fallback routes fail suitability instead of only emitting a warning.
   */
  requireVerifiedRoadRoute?: boolean;
}

export type RouteSuitabilityStatus =
  "SUITABLE" | "SUITABLE_WITH_WARNINGS" | "UNSUITABLE" | "UNKNOWN";

export type RouteSuitabilityReasonCode =
  | "ROUTE_UNAVAILABLE"
  | "MISSING_COORDINATES"
  | "INVALID_COORDINATES"
  | "UNREACHABLE_FACILITY"
  | "EXCEEDS_MAX_ROAD_DISTANCE"
  | "EXCEEDS_MAX_TRAVEL_DURATION"
  | "EXCEEDS_MAX_COLD_CHAIN_TRANSIT"
  | "COLD_CHAIN_DURATION_UNVERIFIED"
  | "HIGH_DETOUR_RATIO"
  | "RESTRICTED_ROAD_CLASS"
  | "SIMULATED_ROUTE_FALLBACK"
  | "VERIFIED_ROAD_ROUTE_REQUIRED"
  | "NO_SIMULATED_FIXTURE";

export interface RouteSuitabilityCheck {
  name: string;
  status: "PASS" | "WARN" | "FAIL" | "UNKNOWN";
  reasonCode?: RouteSuitabilityReasonCode;
  message: string;
}

export interface RouteSuitabilityAssessment {
  status: RouteSuitabilityStatus;
  feasible: boolean;
  reasonCodes: RouteSuitabilityReasonCode[];
  warnings: string[];
  checks: RouteSuitabilityCheck[];
}

/**
 * Evaluated road route alternative with explicit road metrics and suitability.
 */
export interface EvaluatedRouteOption {
  routeId: string;
  rank: number;
  roadDistanceKm: number;
  roadDistanceMeters: number;
  travelDurationMinutes: number;
  travelDurationSeconds: number;
  /** Ratio of roadDistanceKm / straightLineDistanceKm; null when straightLineDistanceKm === 0 */
  detourRatio: number | null;
  summary: string | null;
  roadClasses: RouteRoadClass[];
  warnings: string[];
  geometry: RouteGeometry | null;
  suitability: RouteSuitabilityAssessment;
}

/**
 * Provenance metadata attached to every RouteIntelligenceResult.
 */
export interface RouteSourceMetadata {
  dtoSource: RouteDtoSource;
  resultType: RouteResultType;
  isLiveProvider: boolean;
  isCached: boolean;
  isSimulated: boolean;
  isRoadDistanceAvailable: boolean;
  providerName: string | null;
  /** Preserves original provider kind even when served from cache */
  originalSource: RouteProviderKind | null;
  originalProviderName: string | null;
  retrievedAt: ISODateTime | null;
  cachedAt: ISODateTime | null;
  cacheExpiresAt: ISODateTime | null;
  fallbackApplied: boolean;
  fallbackReason: string | null;
  confidence: RouteConfidence;
  geometryProvenance: GeometryProvenance;
  simulatedLabel: string | null;
}

/**
 * Cached route payload preserving original provenance.
 */
export interface CachedRouteEntry {
  cacheKey: string;
  originFacilityId: UUID;
  destinationFacilityId: UUID;
  transportProfile: TransportProfile;
  originalSource: RouteProviderKind;
  originalProviderName: string;
  originalRetrievedAt: ISODateTime;
  cachedAt: ISODateTime;
  expiresAt: ISODateTime;
  routes: ProviderRouteOption[];
  simulatedLabel?: string;
}

export interface RouteCacheStore {
  get(
    cacheKey: string,
    nowIso: ISODateTime,
  ): Promise<CachedRouteEntry | null> | CachedRouteEntry | null;
  set(cacheKey: string, entry: CachedRouteEntry): Promise<void> | void;
  delete?(cacheKey: string): Promise<void> | void;
  clear?(): Promise<void> | void;
}

export type RouteSelectionStrategy =
  "SUITABILITY_THEN_FASTEST" | "FASTEST" | "SHORTEST_DISTANCE";

export interface RouteResolutionOptions {
  transportProfile?: TransportProfile;
  includeAlternatives?: boolean;
  maxAlternatives?: number;
  includeGeometry?: boolean;
  bypassCache?: boolean;
  allowSimulatedFallback?: boolean;
  /**
   * If true, out-of-range/non-finite coordinates throw CoordinateValidationError.
   * If false, returns an UNAVAILABLE result with INVALID_COORDINATES failure.
   * Default: true.
   */
  throwOnInvalidCoordinates?: boolean;
  constraints?: RouteSuitabilityConstraints;
  selectionStrategy?: RouteSelectionStrategy;
  asOf?: ISODateTime;
}

/**
 * Complete distance & route intelligence result.
 * Explicitly separates straightLineDistanceKm from roadDistanceKm and exposes full provenance.
 */
export interface RouteIntelligenceResult {
  originFacilityId: UUID;
  destinationFacilityId: UUID;
  transportProfile: TransportProfile;
  /** Haversine straight-line distance (km). Independent of road routing. Null only if coordinates are missing/invalid. */
  straightLineDistanceKm: number | null;
  /** Detailed straight-line measurement object when coordinates are valid. */
  straightLine: StraightLineDistanceResult | null;
  /** Road distance (km) of the selected primary route. Null when road route is unavailable. NEVER populated from Haversine. */
  roadDistanceKm: number | null;
  /** Road distance (meters) of the selected primary route. */
  roadDistanceMeters: number | null;
  /** Estimated road travel duration (minutes) of the selected primary route. */
  travelDurationMinutes: number | null;
  /** Estimated road travel duration (seconds) of the selected primary route. */
  travelDurationSeconds: number | null;
  /** Selected primary route option (null when unavailable). */
  primaryRoute: EvaluatedRouteOption | null;
  /** Alternative route options ranked deterministically (excluding primaryRoute). */
  alternatives: EvaluatedRouteOption[];
  /** All evaluated route options (primary first, followed by alternatives). */
  allRoutes: EvaluatedRouteOption[];
  /** Provenance and source metadata distinguishing live, cached, simulated, and unavailable results. */
  sourceMetadata: RouteSourceMetadata;
  /** Overall suitability assessment for the selected route (or unavailable status). */
  suitability: RouteSuitabilityAssessment;
  /** Failure detail when road routing could not be resolved (null when resolved). */
  failure: RouteFailureDetail | null;
  /** Chronological trace of provider/fallback attempts made during resolution. */
  providerAttempts: ProviderAttemptRecord[];
}
