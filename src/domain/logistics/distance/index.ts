/**
 * MediBridge — Phase 3A: Distance and Route Intelligence
 * Public barrel exports.
 */

export * from "./types";
export {
  MIN_LATITUDE,
  MAX_LATITUDE,
  MIN_LONGITUDE,
  MAX_LONGITUDE,
  CoordinateValidationError,
  validateCoordinatePair,
  validateFacilityCoordinates,
  assertValidCoordinate,
} from "./validation";
export {
  isRoadDistanceGeographicallyValid,
  EARTH_RADIUS_KM,
  roundDistanceKm,
  calculateHaversineDistanceKm,
  calculateStraightLineDistance,
  calculateFacilityStraightLineDistance,
} from "./haversine";
export {
  DEFAULT_ROUTE_SUITABILITY_CONSTRAINTS,
  evaluateRouteSuitability,
  buildUnavailableRouteSuitability,
  rankRouteAlternatives,
} from "./suitability";
export {
  buildRouteCacheKey,
  InMemoryRouteCache,
  type RouteCacheKeyParams,
} from "./cache";
export {
  OsrmRoutingProvider,
  type OsrmFetchFn,
  type OsrmFetchResponse,
  type OsrmRoutingProviderConfig,
} from "./osrm-provider";
export {
  DEFAULT_SIMULATED_LABEL,
  SimulatedRouteFixtureProvider,
  createDefaultSimulatedRouteFixtures,
  type SimulatedRouteFixtureOption,
  type SimulatedReachableCorridorFixture,
  type SimulatedUnreachableCorridorFixture,
  type SimulatedRouteCorridorFixture,
  type SimulatedRouteFixtureProviderConfig,
} from "./simulated-provider";
export {
  DistanceRouteService,
  createDistanceRouteService,
  toRouteDTO,
  type DistanceRouteServiceConfig,
} from "./engine";
