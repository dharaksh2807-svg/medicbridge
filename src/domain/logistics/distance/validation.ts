/**
 * MediBridge — Phase 3A: Facility Coordinate Validation
 * Enforces WGS84 bounds: latitude in [-90, 90], longitude in [-180, 180], finite numbers.
 * Distinguishes nullable/missing facility coordinates from invalid out-of-range values.
 */

import type { UUID } from "@/contracts/dto";
import type {
  CoordinateValidationIssue,
  CoordinateValidationResult,
  FacilityLocationInput,
  GeoCoordinate,
} from "./types";

export const MIN_LATITUDE = -90;
export const MAX_LATITUDE = 90;
export const MIN_LONGITUDE = -180;
export const MAX_LONGITUDE = 180;

export class CoordinateValidationError extends Error {
  public readonly code: CoordinateValidationIssue["code"];
  public readonly issues: CoordinateValidationIssue[];
  public readonly facilityId?: UUID;

  constructor(
    message: string,
    issues: CoordinateValidationIssue[],
    facilityId?: UUID,
  ) {
    super(message);
    this.name = "CoordinateValidationError";
    this.code = issues[0]?.code ?? "MISSING_COORDINATES";
    this.issues = issues;
    this.facilityId = facilityId;
  }
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/**
 * Validates raw latitude/longitude values without throwing.
 * - Both null/undefined -> status: "MISSING"
 * - Only one null/undefined -> status: "PARTIAL" (plus any range issue on the provided coordinate)
 * - Out of [-90, 90] / [-180, 180] or NaN/Infinity -> status: "INVALID"
 * - Both valid finite numbers in range -> status: "VALID"
 */
export function validateCoordinatePair(
  latitude: number | null | undefined,
  longitude: number | null | undefined,
  facilityId?: UUID,
): CoordinateValidationResult {
  const latMissing = latitude === null || latitude === undefined;
  const lonMissing = longitude === null || longitude === undefined;

  if (latMissing && lonMissing) {
    return {
      valid: false,
      status: "MISSING",
      coordinate: null,
      facilityId,
      issues: [
        {
          field: "coordinates",
          code: "MISSING_COORDINATES",
          message: "Facility latitude and longitude are missing.",
          value: { latitude, longitude },
        },
      ],
    };
  }

  const issues: CoordinateValidationIssue[] = [];
  let hasInvalidValue = false;

  if (latMissing) {
    issues.push({
      field: "latitude",
      code: "MISSING_LATITUDE",
      message: "Facility latitude is missing while longitude is provided.",
      value: latitude,
    });
  } else if (!isFiniteNumber(latitude)) {
    hasInvalidValue = true;
    issues.push({
      field: "latitude",
      code: "NON_FINITE_LATITUDE",
      message: `Latitude must be a finite number; received ${String(latitude)}.`,
      value: latitude,
    });
  } else if (latitude < MIN_LATITUDE || latitude > MAX_LATITUDE) {
    hasInvalidValue = true;
    issues.push({
      field: "latitude",
      code: "LATITUDE_OUT_OF_RANGE",
      message: `Latitude ${latitude} is out of valid range [${MIN_LATITUDE}, ${MAX_LATITUDE}].`,
      value: latitude,
    });
  }

  if (lonMissing) {
    issues.push({
      field: "longitude",
      code: "MISSING_LONGITUDE",
      message: "Facility longitude is missing while latitude is provided.",
      value: longitude,
    });
  } else if (!isFiniteNumber(longitude)) {
    hasInvalidValue = true;
    issues.push({
      field: "longitude",
      code: "NON_FINITE_LONGITUDE",
      message: `Longitude must be a finite number; received ${String(longitude)}.`,
      value: longitude,
    });
  } else if (longitude < MIN_LONGITUDE || longitude > MAX_LONGITUDE) {
    hasInvalidValue = true;
    issues.push({
      field: "longitude",
      code: "LONGITUDE_OUT_OF_RANGE",
      message: `Longitude ${longitude} is out of valid range [${MIN_LONGITUDE}, ${MAX_LONGITUDE}].`,
      value: longitude,
    });
  }

  if (issues.length > 0) {
    return {
      valid: false,
      status: hasInvalidValue ? "INVALID" : "PARTIAL",
      coordinate: null,
      facilityId,
      issues,
    };
  }

  return {
    valid: true,
    status: "VALID",
    coordinate: {
      latitude: latitude as number,
      longitude: longitude as number,
    },
    facilityId,
    issues: [],
  };
}

/**
 * Validates a FacilityLocationInput object without throwing.
 */
export function validateFacilityCoordinates(
  facility: FacilityLocationInput,
): CoordinateValidationResult {
  return validateCoordinatePair(
    facility.latitude,
    facility.longitude,
    facility.facilityId,
  );
}

/**
 * Strict assertion: throws CoordinateValidationError if coordinate pair is missing, partial,
 * non-finite, or out of range.
 */
export function assertValidCoordinate(
  coord: { latitude: number | null | undefined; longitude: number | null | undefined },
  facilityId?: UUID,
): GeoCoordinate {
  const result = validateCoordinatePair(
    coord.latitude,
    coord.longitude,
    facilityId,
  );
  if (!result.valid || !result.coordinate) {
    const prefix = facilityId ? `Facility ${facilityId}: ` : "";
    const detail = result.issues.map((issue) => issue.message).join(" ");
    throw new CoordinateValidationError(
      `${prefix}${detail}`,
      result.issues,
      facilityId,
    );
  }
  return result.coordinate;
}
