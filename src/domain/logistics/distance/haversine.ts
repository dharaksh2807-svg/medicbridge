/**
 * MediBridge — Phase 3A: Haversine Straight-Line Distance
 * Reference: docs/ALGORITHMS.md §7
 *
 * Uses Earth mean radius R = 6371.0088 km.
 * Haversine distance is strictly straight-line (great-circle) distance and MUST NEVER
 * be represented or substituted as road distance.
 */

import type {
  FacilityLocationInput,
  GeoCoordinate,
  StraightLineDistanceResult,
} from "./types";
import {
  CoordinateValidationError,
  assertValidCoordinate,
  validateFacilityCoordinates,
} from "./validation";

/** IUGG mean Earth radius in kilometers (docs/ALGORITHMS.md §7). */
export const EARTH_RADIUS_KM = 6371.0088;

const DEG_TO_RAD = Math.PI / 180;

export function roundDistanceKm(km: number, decimals = 4): number {
  const factor = 10 ** decimals;
  return Math.round(km * factor) / factor;
}

/**
 * Computes great-circle (straight-line) Haversine distance in kilometers.
 * Throws CoordinateValidationError if either coordinate pair is invalid, non-finite, or out of range.
 */
export function calculateHaversineDistanceKm(
  origin: GeoCoordinate,
  destination: GeoCoordinate,
): number {
  const validOrigin = assertValidCoordinate(origin);
  const validDestination = assertValidCoordinate(destination);

  if (
    validOrigin.latitude === validDestination.latitude &&
    validOrigin.longitude === validDestination.longitude
  ) {
    return 0;
  }

  const phi1 = validOrigin.latitude * DEG_TO_RAD;
  const phi2 = validDestination.latitude * DEG_TO_RAD;
  const deltaPhi =
    (validDestination.latitude - validOrigin.latitude) * DEG_TO_RAD;
  const deltaLambda =
    (validDestination.longitude - validOrigin.longitude) * DEG_TO_RAD;

  const sinHalfDeltaPhi = Math.sin(deltaPhi / 2);
  const sinHalfDeltaLambda = Math.sin(deltaLambda / 2);

  const rawA =
    sinHalfDeltaPhi * sinHalfDeltaPhi +
    Math.cos(phi1) * Math.cos(phi2) * sinHalfDeltaLambda * sinHalfDeltaLambda;

  // Clamp a to [0, 1] to guard against floating-point overshoot near antipodal points.
  const a = Math.min(1, Math.max(0, rawA));
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return EARTH_RADIUS_KM * c;
}

/**
 * Computes a typed StraightLineDistanceResult explicitly marked as STRAIGHT_LINE.
 */
export function calculateStraightLineDistance(
  origin: GeoCoordinate,
  destination: GeoCoordinate,
): StraightLineDistanceResult {
  const validOrigin = assertValidCoordinate(origin);
  const validDestination = assertValidCoordinate(destination);
  const exactKm = calculateHaversineDistanceKm(validOrigin, validDestination);

  return {
    kind: "STRAIGHT_LINE",
    straightLineDistanceKm: roundDistanceKm(exactKm, 4),
    straightLineDistanceMeters: Math.round(exactKm * 1000),
    earthRadiusKm: EARTH_RADIUS_KM,
    isZeroDistance: exactKm === 0,
    origin: validOrigin,
    destination: validDestination,
  };
}

/**
 * Computes straight-line distance between two facilities with nullable coordinates.
 * - Returns null without throwing if either facility has missing (null) coordinates.
 * - Throws CoordinateValidationError if either facility has out-of-range, non-finite, or partial coordinates.
 */
export function calculateFacilityStraightLineDistance(
  origin: FacilityLocationInput,
  destination: FacilityLocationInput,
): StraightLineDistanceResult | null {
  const originValidation = validateFacilityCoordinates(origin);
  const destinationValidation = validateFacilityCoordinates(destination);

  if (
    originValidation.status === "INVALID" ||
    originValidation.status === "PARTIAL"
  ) {
    throw new CoordinateValidationError(
      `Facility ${origin.facilityId}: ${originValidation.issues.map((i) => i.message).join(" ")}`,
      originValidation.issues,
      origin.facilityId,
    );
  }

  if (
    destinationValidation.status === "INVALID" ||
    destinationValidation.status === "PARTIAL"
  ) {
    throw new CoordinateValidationError(
      `Facility ${destination.facilityId}: ${destinationValidation.issues.map((i) => i.message).join(" ")}`,
      destinationValidation.issues,
      destination.facilityId,
    );
  }

  if (!originValidation.coordinate || !destinationValidation.coordinate) {
    return null;
  }

  return calculateStraightLineDistance(
    originValidation.coordinate,
    destinationValidation.coordinate,
  );
}

/** One meter allows provider/DTO rounding at the geographic lower bound. */
export function isRoadDistanceGeographicallyValid(
  roadDistanceKm: number,
  straightLineDistanceKm: number,
): boolean {
  return (
    Number.isFinite(roadDistanceKm) &&
    roadDistanceKm >= 0 &&
    roadDistanceKm + 0.001 >= straightLineDistanceKm
  );
}
