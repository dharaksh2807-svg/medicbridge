import type {
  EnrichedDonorCandidate,
  FacilityMarkerShape,
  ShortageRecommendationCase,
  TransportProfileOption,
} from "./types";

export function areValidCoordinates(
  lat: number | null | undefined,
  lng: number | null | undefined,
): lat is number {
  return (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

/**
 * Pure geometric Haversine straight-line calculation (R = 6371.0088 km).
 * Strictly distinct from road distance; never used as a substitute for road distance.
 */
export function computeHaversineKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const R = 6371.0088;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Number((R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(3));
}

export function resolveFacilityMarkerShape(type: string): FacilityMarkerShape {
  const upper = type.toUpperCase();
  if (upper.includes("DEPOT") || upper.includes("WAREHOUSE")) return "depot";
  if (upper.includes("CARE_CENTRE") || upper.includes("SPECIALTY")) {
    return "care_centre";
  }
  if (
    upper.includes("CLINIC") ||
    upper.includes("HEALTH_CENTRE") ||
    upper.includes("PRIMARY")
  ) {
    return "clinic";
  }
  return "hospital";
}

export function isMetroClusterCoordinate(
  lat: number | null,
  lng: number | null,
): boolean {
  if (!areValidCoordinates(lat, lng) || typeof lng !== "number") return false;
  return lat >= 23.0 && lat <= 23.6 && lng >= 77.0 && lng <= 78.0;
}

function resolveBaseAsOfMs(
  shortage: ShortageRecommendationCase,
  donorCandidate: EnrichedDonorCandidate,
): number | null {
  const existingArrival = donorCandidate.candidate.transport.expectedArrivalAt;
  const existingTotalEta = donorCandidate.candidate.transport.totalEtaMinutes;
  if (existingArrival && existingTotalEta !== null) {
    const parsedArrival = Date.parse(existingArrival);
    if (Number.isFinite(parsedArrival)) {
      return parsedArrival - existingTotalEta * 60_000;
    }
  }
  const createdMs = Date.parse(shortage.recommendation.createdAt);
  return Number.isFinite(createdMs) ? createdMs : null;
}

export function buildProfileVariantForCandidate(params: {
  shortage: ShortageRecommendationCase;
  donorCandidate: EnrichedDonorCandidate;
  profile: TransportProfileOption;
}): EnrichedDonorCandidate {
  const { shortage, donorCandidate, profile } = params;
  const requiresColdChain = shortage.medicine.storageRequirements.some((r) =>
    r.toUpperCase().includes("COLD_CHAIN"),
  );
  const route = donorCandidate.candidate.route;
  const baseTravelMin = route.travelDurationMinutes;
  const adjustedTravelMin =
    baseTravelMin !== null
      ? Math.max(1, Math.round(baseTravelMin * profile.speedMultiplier))
      : null;

  const prep = donorCandidate.candidate.transport.preparationMinutes;
  const handling = donorCandidate.candidate.transport.handlingMinutes;
  const recv = donorCandidate.candidate.transport.receivingMinutes;
  const totalEta =
    adjustedTravelMin !== null ? prep + handling + adjustedTravelMin + recv : null;

  const deadlineIso = donorCandidate.candidate.transport.deliveryDeadlineAt;
  const asOfMs = resolveBaseAsOfMs(shortage, donorCandidate);
  const expectedArrivalAt =
    totalEta !== null && asOfMs !== null
      ? new Date(asOfMs + totalEta * 60_000).toISOString()
      : null;

  let deadlineMarginMinutes =
    donorCandidate.candidate.transport.deadlineMarginMinutes;
  let feasibility = donorCandidate.candidate.transport.feasibility;
  if (expectedArrivalAt && deadlineIso) {
    deadlineMarginMinutes = Math.round(
      (Date.parse(deadlineIso) - Date.parse(expectedArrivalAt)) / 60_000,
    );
    feasibility = deadlineMarginMinutes >= 0 ? "ON_TIME" : "LATE";
  }

  const rejectionCodes = [...donorCandidate.candidate.rejectionCodes];
  if (requiresColdChain && !profile.supportsColdChain) {
    if (!rejectionCodes.includes("COLD_CHAIN_VEHICLE_UNSUPPORTED")) {
      rejectionCodes.push("COLD_CHAIN_VEHICLE_UNSUPPORTED");
    }
  }
  if (
    requiresColdChain &&
    profile.maxColdChainTransitMinutes !== null &&
    totalEta !== null &&
    totalEta > profile.maxColdChainTransitMinutes &&
    !rejectionCodes.includes("COLD_CHAIN_TRANSIT_LIMIT_EXCEEDED")
  ) {
    rejectionCodes.push("COLD_CHAIN_TRANSIT_LIMIT_EXCEEDED");
  }
  if (feasibility === "LATE" && !rejectionCodes.includes("DEADLINE_MISSED")) {
    rejectionCodes.push("DEADLINE_MISSED");
  }

  const rawQty = donorCandidate.candidate.transferableQuantity;
  const capacityCapped = rawQty > profile.maxUnitsPerTrip;
  const transferableQty = Math.min(rawQty, profile.maxUnitsPerTrip);

  const roadKm = route.roadDistanceKm;
  const distanceCostMinor =
    roadKm !== null ? Math.round(roadKm * profile.ratePerKmMinor) : 0;
  const coldChainCostMinor = requiresColdChain ? profile.coldChainCostMinor : 0;
  const totalCostMinor =
    roadKm !== null
      ? profile.fixedVehicleMinor +
        distanceCostMinor +
        profile.handlingCostMinor +
        profile.specialHandlingMinor +
        coldChainCostMinor
      : null;

  const costPerUnitMinor =
    totalCostMinor !== null && transferableQty > 0
      ? Math.round(totalCostMinor / transferableQty)
      : null;

  const feasible =
    donorCandidate.candidate.feasible &&
    (!requiresColdChain || profile.supportsColdChain) &&
    feasibility !== "LATE" &&
    rejectionCodes.length === 0 &&
    transferableQty > 0;

  return {
    ...donorCandidate,
    coldChainCompatible: !requiresColdChain || profile.supportsColdChain,
    capacityCapped,
    maxUnitsPerTrip: profile.maxUnitsPerTrip,
    transportProfileKey: profile.key,
    transportProfileName: profile.name,
    candidate: {
      ...donorCandidate.candidate,
      feasible,
      rejectionCodes,
      transferableQuantity: feasible ? transferableQty : 0,
      route: {
        ...route,
        travelDurationMinutes: adjustedTravelMin,
      },
      transport: {
        preparationMinutes: prep,
        handlingMinutes: handling,
        travelMinutes: adjustedTravelMin ?? 0,
        receivingMinutes: recv,
        totalEtaMinutes: totalEta,
        expectedArrivalAt,
        deliveryDeadlineAt: deadlineIso,
        deadlineMarginMinutes,
        feasibility,
      },
      cost: {
        currency: profile.currency,
        fixedVehicleMinor: profile.fixedVehicleMinor,
        distanceCostMinor,
        handlingCostMinor: profile.handlingCostMinor,
        specialHandlingMinor: profile.specialHandlingMinor,
        coldChainCostMinor,
        totalCostMinor,
        costPerUnitMinor,
        source: roadKm !== null ? "CONFIGURED_SIMULATION" : "INCOMPLETE",
      },
    },
  };
}
