import { logisticsNetworkResponseSchema, routeResponseSchema } from "@/contracts/phase-three-responses";
import type {
  CostEstimateDTO,
  DonorCandidateDTO,
  FacilityDTO,
  RecommendationDTO,
  RouteDTO,
  TransferDTO,
  TransportEstimateDTO,
} from "@/contracts/dto";
import type {
  AdapterPreviewMode,
  LogisticsMapActorScope,
  LogisticsNetworkPayload,
  RouteGeometryCorridor,
  ShortageRecommendationCase,
} from "./types";
import {
  areValidCoordinates,
  buildScopedLogisticsNetworkFallback,
  computeHaversineKm,
  LOGISTICS_ROUTE_RETRIEVED_AT,
  MOCK_ROUTE_CORRIDORS,
} from "./mock-logistics-data";

/**
 * Frontend Logistics Map API Client & Integration Adapter.
 *
 * Prepared for Phase 3A–3D & Phase 4 backend endpoints from `docs/API_CONTRACTS.md`:
 * - GET  /api/v1/facilities
 * - POST /api/v1/redistribution/recommendations
 * - GET  /api/v1/redistribution/recommendations
 * - POST /api/v1/logistics/route-estimates
 * - POST /api/v1/logistics/transport-estimates
 * - POST /api/v1/logistics/cost-estimates
 * - GET  /api/v1/transfers
 *
 * Security & Resilience Rules:
 * - Never masks 401/403 authorization failures with mock fallback data.
 * - Falls back to deterministic synthetic fixtures ONLY on 404/501 (not yet mounted)
 *   or network unavailability during independent parallel UI development.
 */

export class LogisticsApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly requestId?: string,
  ) {
    super(message);
    this.name = "LogisticsApiError";
  }
}

function asRecord(val: unknown): Record<string, unknown> {
  return typeof val === "object" && val !== null ? (val as Record<string, unknown>) : {};
}

function asNullableNumber(val: unknown): number | null {
  return typeof val === "number" && Number.isFinite(val) ? val : null;
}

function asNullableString(val: unknown): string | null {
  return typeof val === "string" ? val : null;
}

function asString(val: unknown, fallback = ""): string {
  return typeof val === "string" ? val : fallback;
}

function asNumber(val: unknown, fallback = 0): number {
  return typeof val === "number" && Number.isFinite(val) ? val : fallback;
}

async function parseApiError(response: Response): Promise<LogisticsApiError> {
  const json: unknown = await response.json().catch(() => null);
  const err = asRecord(asRecord(json).error);
  const code =
    asNullableString(err.code) ??
    (response.status === 401
      ? "UNAUTHENTICATED"
      : response.status === 403
        ? "FORBIDDEN"
        : "INTERNAL_ERROR");
  const message =
    asNullableString(err.message) ??
    (response.status === 401
      ? "Authentication required."
      : response.status === 403
        ? "Access denied for this facility scope."
        : `Request failed with status ${response.status}.`);
  return new LogisticsApiError(
    response.status,
    code,
    message,
    asNullableString(err.requestId) ?? undefined,
  );
}

/**
 * Normalizes a backend `RouteDTO` payload, preserving strict separation between
 * `straightLineDistanceKm` and `roadDistanceKm` and provenance `source`.
 */
export function normalizeRouteDto(raw: unknown): RouteDTO {
  const r = asRecord(raw);
  const rawSource = asString(r.source, "UNAVAILABLE");
  const source: RouteDTO["source"] =
    rawSource === "OSRM" ||
    rawSource === "OTHER_PROVIDER" ||
    rawSource === "CACHE" ||
    rawSource === "SIMULATED" ||
    rawSource === "UNAVAILABLE"
      ? rawSource
      : "UNAVAILABLE";

  return {
    originFacilityId: asString(r.originFacilityId),
    destinationFacilityId: asString(r.destinationFacilityId),
    straightLineDistanceKm: asNullableNumber(r.straightLineDistanceKm),
    roadDistanceKm: asNullableNumber(r.roadDistanceKm),
    travelDurationMinutes: asNullableNumber(r.travelDurationMinutes),
    source,
    retrievedAt: asNullableString(r.retrievedAt),
  };
}

export function normalizeTransportEstimateDto(raw: unknown): TransportEstimateDTO {
  const r = asRecord(raw);
  const rawFeasibility = asString(r.feasibility, "UNKNOWN");
  const feasibility: TransportEstimateDTO["feasibility"] =
    rawFeasibility === "ON_TIME" ||
    rawFeasibility === "LATE" ||
    rawFeasibility === "UNKNOWN"
      ? rawFeasibility
      : "UNKNOWN";

  return {
    preparationMinutes: asNumber(r.preparationMinutes, 0),
    handlingMinutes: asNumber(r.handlingMinutes, 0),
    travelMinutes: asNumber(r.travelMinutes, 0),
    receivingMinutes: asNumber(r.receivingMinutes, 0),
    totalEtaMinutes: asNullableNumber(r.totalEtaMinutes),
    expectedArrivalAt: asNullableString(r.expectedArrivalAt),
    deliveryDeadlineAt: asNullableString(r.deliveryDeadlineAt),
    deadlineMarginMinutes: asNullableNumber(r.deadlineMarginMinutes),
    feasibility,
  };
}

export function normalizeCostEstimateDto(raw: unknown): CostEstimateDTO {
  const r = asRecord(raw);
  const rawSource = asString(r.source, "INCOMPLETE");
  const source: CostEstimateDTO["source"] =
    rawSource === "CONFIGURED_SIMULATION" ||
    rawSource === "QUOTE" ||
    rawSource === "INCOMPLETE"
      ? rawSource
      : "INCOMPLETE";

  return {
    currency: asString(r.currency, "INR"),
    fixedVehicleMinor: asNumber(r.fixedVehicleMinor, 0),
    distanceCostMinor: asNumber(r.distanceCostMinor, 0),
    handlingCostMinor: asNumber(r.handlingCostMinor, 0),
    specialHandlingMinor: asNumber(r.specialHandlingMinor, 0),
    coldChainCostMinor: asNumber(r.coldChainCostMinor, 0),
    totalCostMinor: asNullableNumber(r.totalCostMinor),
    costPerUnitMinor: asNullableNumber(r.costPerUnitMinor),
    source,
  };
}

export function normalizeDonorCandidateDto(raw: unknown): DonorCandidateDTO {
  const r = asRecord(raw);
  const rawAllocations = Array.isArray(r.batchAllocations) ? r.batchAllocations : [];
  const rawRankFactors = asRecord(r.rankFactors);
  const rankFactors: Record<string, number | string> = {};
  for (const [k, v] of Object.entries(rawRankFactors)) {
    if (typeof v === "number" || typeof v === "string") {
      rankFactors[k] = v;
    }
  }

  return {
    donorFacility: asRecord(r.donorFacility) as FacilityDTO,
    feasible: Boolean(r.feasible),
    rejectionCodes: Array.isArray(r.rejectionCodes)
      ? r.rejectionCodes.filter((c): c is string => typeof c === "string")
      : [],
    transferableQuantity: asNumber(r.transferableQuantity, 0),
    batchAllocations: rawAllocations.map((a) => {
      const rec = asRecord(a);
      return {
        batchId: asString(rec.batchId),
        quantity: asNumber(rec.quantity, 0),
        expiryDate: asString(rec.expiryDate),
      };
    }),
    route: normalizeRouteDto(r.route),
    transport: normalizeTransportEstimateDto(r.transport),
    cost: normalizeCostEstimateDto(r.cost),
    rankScore: asNullableNumber(r.rankScore),
    rankFactors,
  };
}

export function normalizeRecommendationDto(raw: unknown): RecommendationDTO {
  const r = asRecord(raw);
  const rawPriority = asString(r.priority, "MODERATE");
  const priority: RecommendationDTO["priority"] =
    rawPriority === "CRITICAL_IMMINENT" ||
    rawPriority === "HIGH" ||
    rawPriority === "MODERATE" ||
    rawPriority === "LOW"
      ? rawPriority
      : "MODERATE";

  return {
    id: asString(r.id),
    recipientFacilityId: asString(r.recipientFacilityId),
    medicineId: asString(r.medicineId),
    requiredQuantity: asNumber(r.requiredQuantity, 0),
    predictedStockoutAt: asNullableString(r.predictedStockoutAt),
    priority,
    reasonCodes: Array.isArray(r.reasonCodes)
      ? r.reasonCodes.filter((c): c is string => typeof c === "string")
      : [],
    candidates: Array.isArray(r.candidates)
      ? r.candidates.map(normalizeDonorCandidateDto)
      : [],
    createdAt: asString(r.createdAt),
  };
}

/**
 * Fetches live logistics recommendations & transfers when backend 3A–3D/4 endpoints
 * exist, transparently falling back to deterministic typed fixtures when unmounted.
 * Auth failures (401/403) propagate immediately so RBAC cannot be bypassed.
 */
export async function fetchLogisticsNetworkSnapshot(params: {
  previewFixtures?: boolean;
  scope: LogisticsMapActorScope;
  liveFacilities?: FacilityDTO[];
  fetchImpl?: typeof fetch;
}): Promise<LogisticsNetworkPayload> {
  const fetcher = params.fetchImpl ?? fetch;
  if (!params.previewFixtures) {
    try {
      const response = await fetcher("/api/v1/logistics/network", { cache: "no-store", headers: { Accept: "application/json" } });
      if (!response.ok) throw await parseApiError(response);
      const json = asRecord(await response.json());
      if (!logisticsNetworkResponseSchema.safeParse(json.data).success)
        throw new LogisticsApiError(502, "INVALID_RESPONSE", "Invalid logistics API response.");
      return json.data as LogisticsNetworkPayload;
    } catch (error) {
      if (error instanceof LogisticsApiError) throw error;
      throw new LogisticsApiError(503, "NETWORK_UNAVAILABLE", "Logistics service is unavailable.");
    }
  }

  const fallback = buildScopedLogisticsNetworkFallback({
    scope: params.scope,
    liveFacilities: params.liveFacilities,
  });

  try {
    const [recRes, trfRes] = await Promise.all([
      fetcher("/api/v1/redistribution/recommendations", {
        method: "GET",
        headers: { Accept: "application/json" },
        cache: "no-store",
      }),
      fetcher("/api/v1/transfers?page=1&pageSize=25", {
        method: "GET",
        headers: { Accept: "application/json" },
        cache: "no-store",
      }),
    ]);

    if (recRes.status === 401 || recRes.status === 403) {
      throw await parseApiError(recRes);
    }
    if (trfRes.status === 401 || trfRes.status === 403) {
      throw await parseApiError(trfRes);
    }

    if (recRes.status === 404 || recRes.status === 501) {
      return fallback;
    }

    if (!recRes.ok) {
      throw await parseApiError(recRes);
    }

    const recJson: unknown = await recRes.json();
    const recListRaw = Array.isArray(asRecord(recJson).data)
      ? (asRecord(recJson).data as unknown[])
      : [];

    if (recListRaw.length === 0) {
      return fallback;
    }

    const normalizedRecs = recListRaw.map(normalizeRecommendationDto);
    const mergedShortages: ShortageRecommendationCase[] = fallback.shortages.map(
      (baseCase) => {
        const liveRec = normalizedRecs.find(
          (r) =>
            r.recipientFacilityId === baseCase.recommendation.recipientFacilityId &&
            r.medicineId === baseCase.recommendation.medicineId,
        );
        if (!liveRec) return baseCase;
        return {
          ...baseCase,
          recommendation: liveRec,
          provenance: "ESTIMATED",
        };
      },
    );

    const anyProviderRoute = mergedShortages.some((s) =>
      s.recommendation.candidates.some(
        (c) =>
          c.route.source === "OSRM" ||
          c.route.source === "OTHER_PROVIDER" ||
          (c.route.source === "CACHE" && c.route.originalSource !== "SIMULATED"),
      ),
    );

    let activeTransfers = fallback.activeTransfers;
    if (trfRes.ok) {
      const trfJson: unknown = await trfRes.json();
      const trfRaw = Array.isArray(asRecord(trfJson).data)
        ? (asRecord(trfJson).data as TransferDTO[])
        : [];
      if (trfRaw.length > 0) {
        activeTransfers = fallback.activeTransfers.map((item) => {
          const match = trfRaw.find((t) => t.code === item.transfer.code || t.id === item.transfer.id);
          return match ? { ...item, transfer: match, provenance: "VERIFIED" } : item;
        });
      }
    }

    return {
      ...fallback,
      shortages: mergedShortages,
      activeTransfers,
      routingHealth: anyProviderRoute ? "OSRM_LIVE" : "SIMULATED_FALLBACK",
      dataSource: "api",
      endpointStatusNote: undefined,
    };
  } catch (err) {
    if (err instanceof LogisticsApiError) {
      if (err.status === 401 || err.status === 403) {
        throw err;
      }
      if (err.status === 404 || err.status === 501) {
        return fallback;
      }
    }
    return fallback;
  }
}

/**
 * Evaluates a point-to-point route between any two facilities.
 * Calls POST /api/v1/logistics/route-estimates when available; otherwise returns
 * matching deterministic corridor fixture or geometric Haversine + UNAVAILABLE road route
 * (never fabricates road distance from straight-line distance).
 */
export async function evaluateCorridorRoute(params: {
  previewFixtures?: boolean;
  origin: FacilityDTO;
  destination: FacilityDTO;
  fetchImpl?: typeof fetch;
}): Promise<RouteGeometryCorridor> {
  const { origin, destination } = params;
  if (!params.previewFixtures) {
    const response = await (params.fetchImpl ?? fetch)("/api/v1/logistics/route-estimates", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ originFacilityId: origin.id, destinationFacilityId: destination.id }),
    });
    if (!response.ok) throw await parseApiError(response);
    const json = asRecord(await response.json());
    if (!routeResponseSchema.safeParse(json.data).success) throw new LogisticsApiError(502, "INVALID_RESPONSE", "Invalid route API response.");
    const route = json.data as RouteDTO & { waypoints?: Array<[number, number]> };
    return { ...route, id: `route-${origin.id}-${destination.id}`, originCode: origin.code, destinationCode: destination.code, notes: "Server-calculated route. Road geometry unavailable unless supplied by provider or fixture.", waypoints: route.waypoints ?? [] };
  }
  const fetcher = params.fetchImpl ?? fetch;

  const coordsValid =
    areValidCoordinates(origin.latitude, origin.longitude) &&
    areValidCoordinates(destination.latitude, destination.longitude) &&
    typeof origin.longitude === "number" &&
    typeof destination.longitude === "number";

  const straightLineDistanceKm = coordsValid
    ? computeHaversineKm(
        origin.latitude as number,
        origin.longitude as number,
        destination.latitude as number,
        destination.longitude as number,
      )
    : null;

  const directWaypoints: Array<[number, number]> = coordsValid
    ? [
        [origin.latitude as number, origin.longitude as number],
        [destination.latitude as number, destination.longitude as number],
      ]
    : [];

  const fixtureMatch = MOCK_ROUTE_CORRIDORS.find(
    (c) =>
      (c.originFacilityId === origin.id || c.originCode === origin.code) &&
      (c.destinationFacilityId === destination.id ||
        c.destinationCode === destination.code),
  );

  try {
    const res = await fetcher("/api/v1/logistics/route-estimates", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        originFacilityId: origin.id,
        destinationFacilityId: destination.id,
      }),
    });

    if (res.status === 401 || res.status === 403) {
      throw await parseApiError(res);
    }

    if (res.ok) {
      const json: unknown = await res.json();
      const route = normalizeRouteDto(asRecord(json).data);
      return {
        id: `api-route-${origin.code}-${destination.code}`,
        originFacilityId: origin.id,
        destinationFacilityId: destination.id,
        originCode: origin.code,
        destinationCode: destination.code,
        straightLineDistanceKm:
          route.straightLineDistanceKm ?? straightLineDistanceKm,
        roadDistanceKm: route.roadDistanceKm,
        travelDurationMinutes: route.travelDurationMinutes,
        source: route.source,
        retrievedAt: route.retrievedAt,
        notes: "Evaluated via backend /api/v1/logistics/route-estimates adapter.",
        waypoints: fixtureMatch?.waypoints ?? directWaypoints,
      };
    }
  } catch (err) {
    if (
      err instanceof LogisticsApiError &&
      (err.status === 401 || err.status === 403)
    ) {
      throw err;
    }
  }

  if (fixtureMatch) {
    return fixtureMatch;
  }

  return {
    id: `unavailable-${origin.code}-${destination.code}`,
    originFacilityId: origin.id,
    destinationFacilityId: destination.id,
    originCode: origin.code,
    destinationCode: destination.code,
    straightLineDistanceKm,
    roadDistanceKm: null,
    travelDurationMinutes: null,
    source: "UNAVAILABLE",
    retrievedAt: null,
    notes:
      "No corridor fixture or live OSRM route exists for this pair. Showing geometric straight-line Haversine reference only.",
    waypoints: directWaypoints,
  };
}

/**
 * Applies a UI adapter-state preview transform strictly for visual verification
 * of routing-provider vs simulated fallback vs unavailable states.
 * Never claims live OSRM traffic or mutates underlying authoritative state.
 */
export function applyAdapterPreviewMode(
  shortage: ShortageRecommendationCase,
  mode: AdapterPreviewMode,
): ShortageRecommendationCase {
  if (mode === "SIMULATED_FALLBACK") {
    return shortage;
  }

  if (mode === "MOCK_PROVIDER_COMPARISON") {
    return {
      ...shortage,
      provenance: "ESTIMATED",
      candidates: shortage.candidates.map((cand) => ({
        ...cand,
        provenance: "ESTIMATED",
        candidate: {
          ...cand.candidate,
          route: {
            ...cand.candidate.route,
            source:
              cand.candidate.route.roadDistanceKm !== null ? "OSRM" : "UNAVAILABLE",
            retrievedAt: LOGISTICS_ROUTE_RETRIEVED_AT,
          },
        },
      })),
    };
  }

  // PROVIDER_UNAVAILABLE mode: demonstrates explicit degraded state with roadDistanceKm=null
  return {
    ...shortage,
    provenance: "SIMULATED",
    candidates: shortage.candidates.map((cand) => ({
      ...cand,
      provenance: "SIMULATED",
      candidate: {
        ...cand.candidate,
        feasible: false,
        rejectionCodes: Array.from(
          new Set([...cand.candidate.rejectionCodes, "ROUTING_PROVIDER_UNAVAILABLE"]),
        ),
        route: {
          ...cand.candidate.route,
          roadDistanceKm: null,
          travelDurationMinutes: null,
          source: "UNAVAILABLE",
          retrievedAt: null,
        },
        transport: {
          ...cand.candidate.transport,
          travelMinutes: 0,
          totalEtaMinutes: null,
          expectedArrivalAt: null,
          deadlineMarginMinutes: null,
          feasibility: "UNKNOWN",
        },
        cost: {
          ...cand.candidate.cost,
          distanceCostMinor: 0,
          totalCostMinor: null,
          costPerUnitMinor: null,
          source: "INCOMPLETE",
        },
      },
    })),
  };
}
