/**
 * MediBridge — Phase 3B: Transportation Time Intelligence
 * 10. Deterministic ETA confidence and data-quality indicator.
 */

import type {
  EtaConfidenceIndicator,
  EtaConfidenceLevel,
  EtaDataQuality,
  EtaProvenance,
  RouteSource,
  TransportTimeBreakdown,
  TransportTimeConfig,
} from "./types";
import type { TravelTimeEvaluation } from "./components";
import { roundTo } from "./time-utils";

export interface ConfidenceEvaluationParams {
  readonly travel: TravelTimeEvaluation;
  readonly breakdown: TransportTimeBreakdown;
  readonly isDispatchDelayed: boolean;
  readonly hasBlockingInvalidInput: boolean;
  readonly config: TransportTimeConfig;
}

function mapSourceToProvenance(source: RouteSource): EtaProvenance {
  switch (source) {
    case "OSRM":
    case "OTHER_PROVIDER":
      return "PROVIDER_ESTIMATE";
    case "CACHE":
      return "CACHED_ESTIMATE";
    case "SIMULATED":
      return "SIMULATED_ESTIMATE";
    case "UNAVAILABLE":
    default:
      return "UNAVAILABLE";
  }
}

/**
 * 10. Computes a deterministic ETA confidence score in [0, 1], confidence tier,
 * and data-quality indicator based on route provenance, freshness, spread, and validity.
 */
export function evaluateEtaConfidence(
  params: ConfidenceEvaluationParams,
): EtaConfidenceIndicator {
  const {
    travel,
    breakdown,
    isDispatchDelayed,
    hasBlockingInvalidInput,
    config,
  } = params;

  const effectiveSource =
    travel.routeSource === "CACHE"
      ? (travel.originalSource ?? "SIMULATED")
      : travel.routeSource;
  const provenance = mapSourceToProvenance(
    travel.originalSource === "SIMULATED" ? "SIMULATED" : travel.routeSource,
  );
  const factors: string[] = [];

  if (
    hasBlockingInvalidInput ||
    breakdown.totalEtaMinutes === null ||
    travel.travelMinutes === null ||
    travel.routeSource === "UNAVAILABLE"
  ) {
    factors.push(
      "Required route duration or timestamp input is missing/invalid.",
    );
    return {
      confidence: "INSUFFICIENT",
      dataQuality: "INSUFFICIENT",
      confidenceScore: 0,
      provenance:
        travel.routeSource === "UNAVAILABLE" ? "UNAVAILABLE" : provenance,
      routeSource: travel.routeSource,
      routeRetrievedAt: travel.routeRetrievedAt,
      routeAgeMinutes: travel.routeAgeMinutes,
      isRouteCacheStale: travel.isRouteCacheStale,
      factors,
    };
  }

  // Base score by route source
  let score: number;
  switch (effectiveSource) {
    case "OSRM":
    case "OTHER_PROVIDER":
      score = travel.routeSource === "CACHE" ? 0.8 : 0.9;
      factors.push(`Routing provider estimate (${travel.routeSource}).`);
      break;
    case "SIMULATED":
      score = 0.55;
      factors.push(
        travel.routeSource === "CACHE" && !travel.originalSource
          ? "Cached route original provider is unverified."
          : "Deterministic simulated route fallback.",
      );
      break;
    default:
      score = 0;
  }

  // Freshness penalties
  if (travel.hasInvalidRetrievedAt) {
    score -= 0.15;
    factors.push("Route retrievedAt timestamp was invalid.");
  } else if (travel.routeRetrievedAt === null) {
    score -= 0.1;
    factors.push("Route retrievedAt timestamp not provided.");
  } else if (travel.isRouteCacheStale) {
    score -= 0.25;
    factors.push(
      `Cached route age (${travel.routeAgeMinutes} min) exceeds ${config.maxRouteCacheAgeMinutes} min freshness threshold.`,
    );
  }

  // Uncertainty spread penalty
  if (travel.travelUncertaintySpreadRatio !== null) {
    if (
      travel.travelUncertaintySpreadRatio >= config.uncertainSpreadThreshold
    ) {
      const excessPenalty = Math.min(
        0.3,
        0.15 +
          (travel.travelUncertaintySpreadRatio -
            config.uncertainSpreadThreshold) *
            0.25,
      );
      score -= excessPenalty;
      factors.push(
        `Elevated travel uncertainty spread (${roundTo(travel.travelUncertaintySpreadRatio * 100, 1)}%).`,
      );
    }
  }

  // Delayed dispatch introduces schedule variance
  if (isDispatchDelayed) {
    score -= 0.05;
    factors.push("Dispatch is delayed relative to planned schedule.");
  }

  const confidenceScore = roundTo(Math.max(0.05, Math.min(1, score)), 2);

  let confidence: EtaConfidenceLevel;
  let dataQuality: EtaDataQuality;

  if (confidenceScore >= 0.75) {
    confidence = "HIGH";
    dataQuality = "SUFFICIENT";
  } else if (confidenceScore >= 0.5) {
    confidence = "MEDIUM";
    dataQuality = "LIMITED";
  } else {
    confidence = "LOW";
    dataQuality = "LIMITED";
  }

  return {
    confidence,
    dataQuality,
    confidenceScore,
    provenance,
    routeSource: travel.routeSource,
    routeRetrievedAt: travel.routeRetrievedAt,
    routeAgeMinutes: travel.routeAgeMinutes,
    isRouteCacheStale: travel.isRouteCacheStale,
    factors,
  };
}
