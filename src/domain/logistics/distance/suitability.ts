/**
 * MediBridge — Phase 3A: Route Suitability & Alternative Selection
 * Evaluates operational suitability of road routes against distance, transit time,
 * cold-chain duration limits, detour ratios, restricted road classes, and provenance rules.
 */

import type {
  EvaluatedRouteOption,
  RouteFailureCode,
  RouteSelectionStrategy,
  RouteSourceMetadata,
  RouteSuitabilityAssessment,
  RouteSuitabilityCheck,
  RouteSuitabilityConstraints,
  RouteSuitabilityReasonCode,
} from "./types";

export const DEFAULT_ROUTE_SUITABILITY_CONSTRAINTS: Required<
  Pick<
    RouteSuitabilityConstraints,
    "maxDetourRatio" | "requireVerifiedRoadRoute"
  >
> = {
  maxDetourRatio: 2.2,
  requireVerifiedRoadRoute: false,
};

/**
 * Evaluates operational suitability for a resolved road route option.
 */
export function evaluateRouteSuitability(
  route: Pick<
    EvaluatedRouteOption,
    "roadDistanceKm" | "travelDurationMinutes" | "detourRatio" | "roadClasses"
  >,
  sourceMetadata: Pick<
    RouteSourceMetadata,
    "isSimulated" | "isRoadDistanceAvailable" | "fallbackApplied"
  >,
  constraints: RouteSuitabilityConstraints = {},
): RouteSuitabilityAssessment {
  const checks: RouteSuitabilityCheck[] = [];
  const reasonCodes = new Set<RouteSuitabilityReasonCode>();
  const warnings: string[] = [];

  if (!sourceMetadata.isRoadDistanceAvailable) {
    reasonCodes.add("ROUTE_UNAVAILABLE");
    return {
      status: "UNKNOWN",
      feasible: false,
      reasonCodes: Array.from(reasonCodes),
      warnings: ["Road route is unavailable; suitability cannot be confirmed."],
      checks: [
        {
          name: "road_route_availability",
          status: "UNKNOWN",
          reasonCode: "ROUTE_UNAVAILABLE",
          message: "No road route available.",
        },
      ],
    };
  }

  let hasHardFailure = false;
  let hasWarning = false;
  let hasUnknownColdChain = false;

  // 1. Max road distance constraint
  if (
    constraints.maxRoadDistanceKm !== undefined &&
    constraints.maxRoadDistanceKm !== null
  ) {
    if (route.roadDistanceKm > constraints.maxRoadDistanceKm) {
      hasHardFailure = true;
      reasonCodes.add("EXCEEDS_MAX_ROAD_DISTANCE");
      checks.push({
        name: "max_road_distance",
        status: "FAIL",
        reasonCode: "EXCEEDS_MAX_ROAD_DISTANCE",
        message: `Road distance ${route.roadDistanceKm} km exceeds maximum allowed ${constraints.maxRoadDistanceKm} km.`,
      });
    } else {
      checks.push({
        name: "max_road_distance",
        status: "PASS",
        message: `Road distance ${route.roadDistanceKm} km is within ${constraints.maxRoadDistanceKm} km limit.`,
      });
    }
  }

  // 2. Max travel duration constraint
  if (
    constraints.maxTravelDurationMinutes !== undefined &&
    constraints.maxTravelDurationMinutes !== null
  ) {
    if (route.travelDurationMinutes > constraints.maxTravelDurationMinutes) {
      hasHardFailure = true;
      reasonCodes.add("EXCEEDS_MAX_TRAVEL_DURATION");
      checks.push({
        name: "max_travel_duration",
        status: "FAIL",
        reasonCode: "EXCEEDS_MAX_TRAVEL_DURATION",
        message: `Travel duration ${route.travelDurationMinutes} min exceeds maximum allowed ${constraints.maxTravelDurationMinutes} min.`,
      });
    } else {
      checks.push({
        name: "max_travel_duration",
        status: "PASS",
        message: `Travel duration ${route.travelDurationMinutes} min is within ${constraints.maxTravelDurationMinutes} min limit.`,
      });
    }
  }

  // Travel alone is a lower bound. Confirm the full delivery duration when supplied.
  if (constraints.requiresColdChain) {
    const limit = constraints.maxColdChainTransitMinutes;
    const overhead = constraints.nonTravelMinutes;
    const validLimit = limit != null && Number.isFinite(limit) && limit >= 0;
    const validOverhead =
      overhead != null && Number.isFinite(overhead) && overhead >= 0;
    const duration =
      route.travelDurationMinutes + (validOverhead ? overhead : 0);
    if (validLimit && duration > limit) {
      hasHardFailure = true;
      reasonCodes.add("EXCEEDS_MAX_COLD_CHAIN_TRANSIT");
      checks.push({
        name: "cold_chain_transit_limit",
        status: "FAIL",
        reasonCode: "EXCEEDS_MAX_COLD_CHAIN_TRANSIT",
        message: "Delivery duration exceeds the cold-chain limit.",
      });
    } else if (!validLimit || !validOverhead) {
      hasUnknownColdChain = true;
      reasonCodes.add("COLD_CHAIN_DURATION_UNVERIFIED");
      checks.push({
        name: "cold_chain_transit_limit",
        status: "UNKNOWN",
        reasonCode: "COLD_CHAIN_DURATION_UNVERIFIED",
        message:
          "Complete delivery duration and cold-chain limit are required.",
      });
    } else {
      checks.push({
        name: "cold_chain_transit_limit",
        status: "PASS",
        message: "Complete delivery duration is within the cold-chain limit.",
      });
    }
  }

  // 4. Restricted road classes (e.g. FERRY, UNPAVED)
  if (
    constraints.restrictedRoadClasses &&
    constraints.restrictedRoadClasses.length > 0
  ) {
    const restrictedSet = new Set(constraints.restrictedRoadClasses);
    const matchedRestricted = route.roadClasses.filter((cls) =>
      restrictedSet.has(cls),
    );
    if (matchedRestricted.length > 0) {
      hasHardFailure = true;
      reasonCodes.add("RESTRICTED_ROAD_CLASS");
      checks.push({
        name: "restricted_road_classes",
        status: "FAIL",
        reasonCode: "RESTRICTED_ROAD_CLASS",
        message: `Route uses restricted road class(es): ${matchedRestricted.join(", ")}.`,
      });
    } else {
      checks.push({
        name: "restricted_road_classes",
        status: "PASS",
        message: "Route avoids restricted road classes.",
      });
    }
  }

  // 5. Detour ratio warning (road / straight-line)
  const maxDetourRatio =
    constraints.maxDetourRatio === undefined
      ? DEFAULT_ROUTE_SUITABILITY_CONSTRAINTS.maxDetourRatio
      : constraints.maxDetourRatio;

  if (maxDetourRatio !== null && route.detourRatio !== null) {
    if (route.detourRatio > maxDetourRatio) {
      hasWarning = true;
      reasonCodes.add("HIGH_DETOUR_RATIO");
      const msg = `High road detour ratio (${route.detourRatio.toFixed(2)}x straight-line distance exceeds ${maxDetourRatio}x threshold).`;
      warnings.push(msg);
      checks.push({
        name: "detour_ratio",
        status: "WARN",
        reasonCode: "HIGH_DETOUR_RATIO",
        message: msg,
      });
    } else {
      checks.push({
        name: "detour_ratio",
        status: "PASS",
        message: `Road detour ratio (${route.detourRatio.toFixed(2)}x) is within ${maxDetourRatio}x threshold.`,
      });
    }
  }

  // 6. Simulated provenance check
  const requireVerified =
    constraints.requireVerifiedRoadRoute ??
    DEFAULT_ROUTE_SUITABILITY_CONSTRAINTS.requireVerifiedRoadRoute;

  if (sourceMetadata.isSimulated) {
    reasonCodes.add("SIMULATED_ROUTE_FALLBACK");
    if (requireVerified) {
      hasHardFailure = true;
      reasonCodes.add("VERIFIED_ROAD_ROUTE_REQUIRED");
      checks.push({
        name: "route_provenance",
        status: "FAIL",
        reasonCode: "VERIFIED_ROAD_ROUTE_REQUIRED",
        message:
          "Simulated route fixture cannot satisfy requireVerifiedRoadRoute=true.",
      });
    } else {
      hasWarning = true;
      const msg = sourceMetadata.fallbackApplied
        ? "Route resolved via simulated fallback fixture after provider failure; verify road conditions before dispatch."
        : "Route resolved from labelled simulated fixture rather than a live routing provider.";
      warnings.push(msg);
      checks.push({
        name: "route_provenance",
        status: "WARN",
        reasonCode: "SIMULATED_ROUTE_FALLBACK",
        message: msg,
      });
    }
  } else {
    checks.push({
      name: "route_provenance",
      status: "PASS",
      message: "Route sourced from live or cached routing provider.",
    });
  }

  if (hasHardFailure) {
    return {
      status: "UNSUITABLE",
      feasible: false,
      reasonCodes: Array.from(reasonCodes),
      warnings,
      checks,
    };
  }

  if (hasUnknownColdChain) {
    return {
      status: "UNKNOWN",
      feasible: false,
      reasonCodes: Array.from(reasonCodes),
      warnings,
      checks,
    };
  }

  if (hasWarning) {
    return {
      status: "SUITABLE_WITH_WARNINGS",
      feasible: true,
      reasonCodes: Array.from(reasonCodes),
      warnings,
      checks,
    };
  }

  return {
    status: "SUITABLE",
    feasible: true,
    reasonCodes: Array.from(reasonCodes),
    warnings,
    checks,
  };
}

/**
 * Builds a suitability assessment when no road route is available.
 */
export function buildUnavailableRouteSuitability(
  failureCode: RouteFailureCode,
  message: string,
): RouteSuitabilityAssessment {
  const reasonCodes: RouteSuitabilityReasonCode[] = ["ROUTE_UNAVAILABLE"];
  let status: RouteSuitabilityAssessment["status"] = "UNKNOWN";

  if (failureCode === "UNREACHABLE_FACILITY") {
    reasonCodes.push("UNREACHABLE_FACILITY");
    status = "UNSUITABLE";
  } else if (failureCode === "MISSING_COORDINATES") {
    reasonCodes.push("MISSING_COORDINATES");
  } else if (failureCode === "INVALID_COORDINATES") {
    reasonCodes.push("INVALID_COORDINATES");
    status = "UNSUITABLE";
  } else if (failureCode === "NO_SIMULATED_FIXTURE") {
    reasonCodes.push("NO_SIMULATED_FIXTURE");
  }

  return {
    status,
    feasible: false,
    reasonCodes,
    warnings: [message],
    checks: [
      {
        name: "road_route_availability",
        status: status === "UNSUITABLE" ? "FAIL" : "UNKNOWN",
        reasonCode: reasonCodes[reasonCodes.length - 1],
        message,
      },
    ],
  };
}

function suitabilityRankWeight(
  status: RouteSuitabilityAssessment["status"],
): number {
  switch (status) {
    case "SUITABLE":
      return 0;
    case "SUITABLE_WITH_WARNINGS":
      return 1;
    case "UNKNOWN":
      return 2;
    case "UNSUITABLE":
      return 3;
  }
}

/**
 * Deterministically ranks evaluated route options according to the requested selection strategy.
 * Returns a new sorted array with 1-based rank assigned.
 */
export function rankRouteAlternatives(
  options: EvaluatedRouteOption[],
  strategy: RouteSelectionStrategy = "SUITABILITY_THEN_FASTEST",
): EvaluatedRouteOption[] {
  const sorted = [...options].sort((a, b) => {
    if (strategy === "SUITABILITY_THEN_FASTEST") {
      const suitDiff =
        suitabilityRankWeight(a.suitability.status) -
        suitabilityRankWeight(b.suitability.status);
      if (suitDiff !== 0) return suitDiff;
      if (a.travelDurationSeconds !== b.travelDurationSeconds) {
        return a.travelDurationSeconds - b.travelDurationSeconds;
      }
      if (a.roadDistanceMeters !== b.roadDistanceMeters) {
        return a.roadDistanceMeters - b.roadDistanceMeters;
      }
      return a.routeId.localeCompare(b.routeId);
    }

    if (strategy === "SHORTEST_DISTANCE") {
      if (a.roadDistanceMeters !== b.roadDistanceMeters) {
        return a.roadDistanceMeters - b.roadDistanceMeters;
      }
      if (a.travelDurationSeconds !== b.travelDurationSeconds) {
        return a.travelDurationSeconds - b.travelDurationSeconds;
      }
      return a.routeId.localeCompare(b.routeId);
    }

    // FASTEST
    if (a.travelDurationSeconds !== b.travelDurationSeconds) {
      return a.travelDurationSeconds - b.travelDurationSeconds;
    }
    if (a.roadDistanceMeters !== b.roadDistanceMeters) {
      return a.roadDistanceMeters - b.roadDistanceMeters;
    }
    return a.routeId.localeCompare(b.routeId);
  });

  return sorted.map((option, index) => ({
    ...option,
    rank: index + 1,
  }));
}
