import { z } from "zod";
import { facilityResponseSchema, medicineResponseSchema } from "@/contracts/catalogue-responses";
import { explanationOutputSchema } from "@/contracts/explanations";
import { scalarFactsSchema } from "@/contracts/common";
import {
  asRecord,
  asString,
  asNumber,
  asNullableNumber,
  asNullableString,
  readApiError,
  isUnmountedEndpointResponse,
  createIdempotencyKey,
  defaultApiErrorCode,
  defaultApiErrorMessage,
} from "@/lib/api-response";
import {
  recommendationDtoSchema,
  recommendationRecordSchema,
  redistributionResponseSchema,
} from "@/contracts/phase-three-responses";
import { transferProposalSchema } from "@/contracts/transfers";
import type {
  DonorCandidateDTO,
  FacilityDTO,
  MedicineDTO,
  RecommendationDTO,
  TransferDTO,
} from "@/contracts/dto";
import {
  buildScopedRedistributionDetailFallback,
  buildScopedRedistributionFallback,
  MOCK_FACILITIES_BY_CODE,
  MOCK_MEDICINES_BY_CODE,
  MOCK_REDISTRIBUTION_RECORDS,
  REDISTRIBUTION_SCENARIO_AS_OF,
} from "./mock-redistribution-fixtures";
import type {
  CandidateDisplayDetails,
  FeasibilityFilterMode,
  RecommendationExplanationView,
  RecommendationReviewStatus,
  RedistributionActorScope,
  RedistributionDetailPayload,
  RedistributionFilterState,
  RedistributionListPayload,
  RedistributionRecommendationRecord,
  RejectRecommendationResult,
  SubmitForApprovalResult,
} from "./types";

export class RedistributionApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public requestId?: string,
    public details?: unknown,
  ) {
    super(message);
    this.name = "RedistributionApiError";
  }
}

async function parseErrorResponse(
  response: Response,
): Promise<RedistributionApiError> {
  const errorObj = await readApiError(response);

  const code =
    asNullableString(errorObj.code) ?? defaultApiErrorCode(response.status);
  const message =
    asNullableString(errorObj.message) ??
    defaultApiErrorMessage(response.status, {
      403: "Access restricted for this facility or role.",
      404: "Requested recommendation was not found.",
    });

  return new RedistributionApiError(
    response.status,
    code,
    message,
    asNullableString(errorObj.requestId) ?? undefined,
    errorObj.details,
  );
}

/**
 * Distinguishes an unmounted Phase 3 endpoint (Next.js 404 HTML / 405 / 501)
 * from a mounted API endpoint returning a structured ApiError envelope.
 */

function findFallbackFacility(
  facilityId: string,
  facilities?: FacilityDTO[],
): FacilityDTO {
  const fromProvided = facilities?.find((f) => f.id === facilityId);
  if (fromProvided) return fromProvided;
  const fromMock = Object.values(MOCK_FACILITIES_BY_CODE).find(
    (f) => f.id === facilityId,
  );
  if (fromMock) return fromMock;
  return {
    id: facilityId,
    code: "FAC",
    name: "Facility",
    type: "FACILITY",
    status: "ACTIVE",
    latitude: null,
    longitude: null,
    address: null,
    storageCapabilities: ["AMBIENT"],
    timezone: "Asia/Kolkata",
  };
}

function findFallbackMedicine(
  medicineId: string,
  medicines?: MedicineDTO[],
): MedicineDTO {
  const fromProvided = medicines?.find((m) => m.id === medicineId);
  if (fromProvided) return fromProvided;
  const fromMock = Object.values(MOCK_MEDICINES_BY_CODE).find(
    (m) => m.id === medicineId,
  );
  if (fromMock) return fromMock;
  return {
    id: medicineId,
    canonicalCode: "MED",
    genericName: "Medicine",
    displayName: "Medicine",
    strength: "",
    dosageForm: "UNIT",
    unitOfMeasure: "UNIT",
    category: "GENERAL",
    criticality: "NORMAL",
    storageRequirements: ["AMBIENT"],
    active: true,
  };
}

function buildFallbackCandidateDetails(
  candidate: DonorCandidateDTO,
  recommendation: RecommendationDTO,
  rawDetails?: Record<string, unknown>,
): CandidateDisplayDetails {
  const detailsObj = asRecord(rawDetails);
  const straight = candidate.route.straightLineDistanceKm;
  const road = candidate.route.roadDistanceKm;
  const detour =
    straight && road && straight > 0
      ? Number((road / straight).toFixed(2))
      : null;

  return {
    donorFacilityId: candidate.donorFacility.id,
    donorUsableQuantity: asNumber(
      detailsObj.donorUsableQuantity,
      candidate.transferableQuantity,
    ),
    donorSafetyStockQuantity: asNumber(detailsObj.donorSafetyStockQuantity, 0),
    donorSevenDayDemand: asNullableNumber(detailsObj.donorSevenDayDemand),
    donorDemandDataLimited: Boolean(detailsObj.donorDemandDataLimited),
    donorPostTransferUsable: asNumber(detailsObj.donorPostTransferUsable, 0),
    donorDaysOfSupplyBefore: asNullableNumber(
      detailsObj.donorDaysOfSupplyBefore,
    ),
    donorDaysOfSupplyAfter: asNullableNumber(detailsObj.donorDaysOfSupplyAfter),
    recipientDaysOfSupplyBefore: asNullableNumber(
      detailsObj.recipientDaysOfSupplyBefore,
    ),
    recipientDaysOfSupplyAfter: asNullableNumber(
      detailsObj.recipientDaysOfSupplyAfter,
    ),
    batchDetails: candidate.batchAllocations.map((alloc) => ({
      batchId: alloc.batchId,
      batchNumber: alloc.batchId.slice(0, 8).toUpperCase(),
      expiryDate: alloc.expiryDate,
      quantity: alloc.quantity,
      daysUntilExpiryAtAsOf: Math.max(
        0,
        Math.round(
          (Date.parse(`${alloc.expiryDate}T00:00:00.000Z`) -
            Date.parse(recommendation.createdAt)) /
            86_400_000,
        ),
      ),
      remainingShelfLifeDaysAtArrival: asNullableNumber(
        detailsObj.remainingShelfLifeDaysAtArrival,
      ),
      shelfLifeEligible:
        typeof detailsObj.shelfLifeEligible === "boolean"
          ? detailsObj.shelfLifeEligible
          : candidate.rejectionCodes.includes("INSUFFICIENT_SHELF_LIFE")
            ? false
            : candidate.rejectionCodes.includes("SHELF_LIFE_POLICY_MISSING")
              ? null
              : true,
      qualityStatus: "RELEASED",
    })),
    remainingShelfLifeDaysAtArrival: asNullableNumber(
      detailsObj.remainingShelfLifeDaysAtArrival,
    ),
    shelfLifeEligible:
      typeof detailsObj.shelfLifeEligible === "boolean"
        ? detailsObj.shelfLifeEligible
        : candidate.rejectionCodes.includes("INSUFFICIENT_SHELF_LIFE")
          ? false
          : candidate.rejectionCodes.includes("SHELF_LIFE_POLICY_MISSING")
            ? null
            : true,
    coldChainCompatible: !candidate.rejectionCodes.some((c) =>
      c.includes("COLD_CHAIN"),
    ),
    maxColdChainTransitMinutes: asNullableNumber(
      detailsObj.maxColdChainTransitMinutes,
    ),
    transportProfileKey: asString(
      detailsObj.transportProfileKey,
      "configured-profile",
    ),
    transportProfileName: asString(
      detailsObj.transportProfileName,
      candidate.cost.source === "CONFIGURED_SIMULATION"
        ? "Configured Transport Profile (Simulated)"
        : "Transport Profile",
    ),
    maxUnitsPerTrip: asNumber(detailsObj.maxUnitsPerTrip, 500),
    cappedByVehicleCapacity: candidate.rejectionCodes.includes(
      "CAPPED_BY_VEHICLE_CAPACITY",
    ),
    detourRatio: asNullableNumber(detailsObj.detourRatio) ?? detour,
    routeNotes: asNullableString(detailsObj.routeNotes),
    rejectionExplanations: Array.isArray(detailsObj.rejectionExplanations)
      ? detailsObj.rejectionExplanations.filter(
          (x): x is string => typeof x === "string",
        )
      : candidate.rejectionCodes.map((code) => explainRejectionCode(code)),
    rankFactorLabels: Object.entries(candidate.rankFactors).map(
      ([key, value]) => ({
        key,
        label: key,
        valueDisplay: String(value),
      }),
    ),
  };
}

/**
 * Normalizes a live backend `ApiSuccess<RecommendationDTO>` item (or enriched
 * API wrapper) into `RedistributionRecommendationRecord` while preserving exact
 * backend candidate ordering and never recalculating rankScore client-side.
 */
function readRecommendationField<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new RedistributionApiError(502, "INVALID_RESPONSE", "The server returned an invalid recommendation.");
  return parsed.data;
}

export function normalizeApiRecommendation(
  raw: unknown,
  context?: { facilities?: FacilityDTO[]; medicines?: MedicineDTO[] },
): RedistributionRecommendationRecord {
  const obj = asRecord(raw);
  const recSource = obj.recommendation ? asRecord(obj.recommendation) : obj;
  const recommendation = readRecommendationField(recommendationDtoSchema, recSource);
  const matchedFixture = MOCK_REDISTRIBUTION_RECORDS.find(
    (m) => m.recommendation.id === recommendation.id,
  );

  const recipientFacility =
    (obj.recipientFacility === undefined ? undefined : readRecommendationField(facilityResponseSchema, obj.recipientFacility)) ??
    matchedFixture?.recipientFacility ??
    findFallbackFacility(
      recommendation.recipientFacilityId,
      context?.facilities,
    );
  const medicine =
    (obj.medicine === undefined ? undefined : readRecommendationField(medicineResponseSchema, obj.medicine)) ??
    matchedFixture?.medicine ??
    findFallbackMedicine(recommendation.medicineId, context?.medicines);

  const rawCandidateDetails = asRecord(obj.candidateDetails);
  const candidateDetails: Record<string, CandidateDisplayDetails> = {};
  for (const candidate of recommendation.candidates ?? []) {
    const donorId = candidate.donorFacility.id;
    candidateDetails[donorId] =
      (rawCandidateDetails[donorId] ? undefined : matchedFixture?.candidateDetails[donorId]) ??
      buildFallbackCandidateDetails(
        candidate,
        recommendation,
        asRecord(rawCandidateDetails[donorId]),
      );
  }

  const rawRecipientContext = asRecord(obj.recipientContext);
  const rawExplanation = asRecord(obj.explanation);
  const statusRaw = asString(obj.status, "OPEN");
  const status: RecommendationReviewStatus =
    statusRaw === "SUBMITTED_FOR_APPROVAL" ||
    statusRaw === "REJECTED" ||
    statusRaw === "EXPIRED"
      ? statusRaw
      : "OPEN";

  return {
    recommendation,
    code: asString(
      obj.code,
      matchedFixture?.code ??
        `REC-${recommendation.id.slice(0, 8).toUpperCase()}`,
    ),
    status,
    expiresAt: asNullableString(obj.expiresAt),
    recipientFacility,
    medicine,
    recipientContext: (Object.keys(rawRecipientContext).length ? undefined : matchedFixture?.recipientContext) ?? {
      usableAvailableQuantity: asNumber(
        rawRecipientContext.usableAvailableQuantity,
        0,
      ),
      safetyStockQuantity: asNumber(rawRecipientContext.safetyStockQuantity, 0),
      confirmedInboundQuantity: asNumber(
        rawRecipientContext.confirmedInboundQuantity,
        0,
      ),
      openProposedQuantity: asNumber(
        rawRecipientContext.openProposedQuantity,
        0,
      ),
      openProposedReference: asNullableString(
        rawRecipientContext.openProposedReference,
      ),
      averageDailyUsage: asNullableNumber(
        rawRecipientContext.averageDailyUsage,
      ),
      daysOfSupply: asNullableNumber(rawRecipientContext.daysOfSupply),
      dataQuality:
        rawRecipientContext.dataQuality === "SUFFICIENT" ||
        rawRecipientContext.dataQuality === "LIMITED"
          ? rawRecipientContext.dataQuality
          : "INSUFFICIENT",
      safetyStockBreachAt: asNullableString(
        rawRecipientContext.safetyStockBreachAt,
      ),
      deliverySafetyBufferMinutes: asNumber(
        rawRecipientContext.deliverySafetyBufferMinutes,
        0,
      ),
      deliveryDeadlineAt:
        asNullableString(rawRecipientContext.deliveryDeadlineAt) ??
        recommendation.candidates[0]?.transport.deliveryDeadlineAt ??
        null,
      minRemainingShelfLifeDays: asNullableNumber(
        rawRecipientContext.minRemainingShelfLifeDays,
      ),
      alreadyStockedOut:
        Boolean(rawRecipientContext.alreadyStockedOut) ||
        recommendation.reasonCodes.includes("ALREADY_STOCKED_OUT"),
      recipientTargetCoverDays: asNumber(
        rawRecipientContext.recipientTargetCoverDays,
        7,
      ),
    },
    candidateDetails,
    explanation: {
      provider:
        rawExplanation.provider === "AI_GROUNDED" ||
        rawExplanation.provider === "UNAVAILABLE"
          ? rawExplanation.provider
          : "DETERMINISTIC_TEMPLATE",
      text: asString(
        rawExplanation.text,
        matchedFixture?.explanation.text ??
          "Deterministic backend recommendation returned from /api/v1/redistribution/recommendations.",
      ),
      facts: readRecommendationField(scalarFactsSchema, rawExplanation.facts ?? {}),
      generatedAt: asString(
        rawExplanation.generatedAt,
        recommendation.createdAt,
      ),
    },
    dataSource: "api",
    operationsAvailable:
      typeof obj.operationsAvailable === "boolean"
        ? obj.operationsAvailable
        : undefined,
    ...(obj.safety && typeof obj.safety === "object"
      ? {
          safety: obj.safety as RedistributionRecommendationRecord["safety"],
        }
      : {}),
  };
}

export async function fetchRedistributionRecommendations(params: {
  previewFixtures?: boolean;
  scope: RedistributionActorScope;
  facilityId?: string | null;
  status?: RecommendationReviewStatus | "ALL";
  fetchImpl?: typeof fetch;
}): Promise<RedistributionListPayload> {
  const fetchFn = params.fetchImpl ?? fetch;
  const qs = new URLSearchParams();
  if (params.facilityId) qs.set("facilityId", params.facilityId);
  if (params.status && params.status !== "ALL") qs.set("status", params.status);

  const url = `/api/v1/redistribution/recommendations${qs.toString() ? `?${qs.toString()}` : ""}`;
  const response = await fetchFn(url, {
    method: "GET",
    headers: { Accept: "application/json" },
    cache: "no-store",
  });

  if (params.previewFixtures && (await isUnmountedEndpointResponse(response))) {
    return buildScopedRedistributionFallback(params.scope, params.facilityId);
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  const json = (await response.json()) as { data?: unknown };
  if (!params.previewFixtures) {
    if (!redistributionResponseSchema.safeParse(json.data).success)
      throw new RedistributionApiError(
        502,
        "INVALID_RESPONSE",
        "Invalid redistribution API response.",
      );
    return json.data as RedistributionListPayload;
  }
  const envelopeData = json.data;
  const dataObj = asRecord(envelopeData);
  const rawList = Array.isArray(envelopeData)
    ? envelopeData
    : Array.isArray(dataObj.recommendations)
      ? dataObj.recommendations
      : Array.isArray(dataObj.items)
        ? dataObj.items
        : [];

  const recommendations = rawList.map((entry) =>
    normalizeApiRecommendation(entry),
  );

  return {
    asOf: asString(
      dataObj.asOf,
      params.scope.scenarioAsOf || REDISTRIBUTION_SCENARIO_AS_OF,
    ),
    currency: asString(dataObj.currency, "INR"),
    routingHealth:
      dataObj.routingHealth === "OSRM_LIVE"
        ? "OSRM_LIVE"
        : "SIMULATED_FALLBACK",
    recommendations,
    dataSource: "api",
  };
}

export async function fetchRedistributionRecommendationDetail(params: {
  previewFixtures?: boolean;
  id: string;
  scope: RedistributionActorScope;
  fetchImpl?: typeof fetch;
}): Promise<RedistributionDetailPayload> {
  const fetchFn = params.fetchImpl ?? fetch;
  const response = await fetchFn(
    `/api/v1/redistribution/recommendations/${encodeURIComponent(params.id)}`,
    {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
    },
  );

  if (params.previewFixtures && (await isUnmountedEndpointResponse(response))) {
    const fallback = buildScopedRedistributionDetailFallback(
      params.id,
      params.scope,
    );
    if (fallback.outcome === "not_found") {
      throw new RedistributionApiError(
        404,
        "NOT_FOUND",
        "Recommendation could not be found in the current synthetic dataset.",
      );
    }
    if (fallback.outcome === "forbidden") {
      throw new RedistributionApiError(
        403,
        "FORBIDDEN",
        "Your current facility scope does not permit viewing this recommendation.",
      );
    }
    return fallback.payload;
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  const json = (await response.json()) as { data?: unknown };
  if (
    !params.previewFixtures &&
    !recommendationRecordSchema.safeParse(json.data).success
  )
    throw new RedistributionApiError(
      502,
      "INVALID_RESPONSE",
      "Invalid recommendation API response.",
    );
  const record = params.previewFixtures
    ? normalizeApiRecommendation(json.data)
    : (json.data as RedistributionRecommendationRecord);

  const hasProviderRoute = record.recommendation.candidates.some(
    (c) =>
      c.route.source === "OSRM" ||
      c.route.source === "OTHER_PROVIDER" ||
      (c.route.source === "CACHE" && c.route.originalSource !== "SIMULATED"),
  );
  const hasSimulatedRoute = record.recommendation.candidates.some(
    (c) =>
      c.route.source === "SIMULATED" || c.route.originalSource === "SIMULATED",
  );

  return {
    asOf:
      record.recommendation.createdAt ||
      params.scope.scenarioAsOf ||
      REDISTRIBUTION_SCENARIO_AS_OF,
    currency: record.recommendation.candidates[0]?.cost.currency ?? "INR",
    routingHealth: hasProviderRoute
      ? "OSRM_LIVE"
      : hasSimulatedRoute
        ? "SIMULATED_FALLBACK"
        : "UNAVAILABLE",
    record,
    dataSource: "api",
  };
}

export async function refreshRedistributionRecommendation(params: {
  previewFixtures?: boolean;
  id: string;
  scope: RedistributionActorScope;
  fetchImpl?: typeof fetch;
}): Promise<{
  status: "refreshed" | "endpoint_unavailable";
  record?: RedistributionRecommendationRecord;
  message: string;
}> {
  const fetchFn = params.fetchImpl ?? fetch;
  const response = await fetchFn(
    `/api/v1/redistribution/recommendations/${encodeURIComponent(params.id)}/refresh`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({}),
    },
  );

  if (params.previewFixtures && (await isUnmountedEndpointResponse(response))) {
    return {
      status: "endpoint_unavailable",
      message:
        "Recommendation refresh endpoint (/api/v1/redistribution/recommendations/:id/refresh) is awaiting Phase 3 backend integration; retaining current deterministic fixture snapshot.",
    };
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  const json = (await response.json()) as { data?: unknown };
  return {
    status: "refreshed",
    record: normalizeApiRecommendation(readRecommendationField(recommendationRecordSchema, json.data)),
    message:
      "Recommendation refreshed against live backend stock and route state.",
  };
}

const providerExplanationSchema = explanationOutputSchema.loose();

export async function requestRecommendationExplanation(params: {
  previewFixtures?: boolean;
  recommendationId: string;
  currentRecord: RedistributionRecommendationRecord;
  fetchImpl?: typeof fetch;
}): Promise<RecommendationExplanationView> {
  const fetchFn = params.fetchImpl ?? fetch;
  try {
    const response = await fetchFn("/api/v1/explanations", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ recommendationId: params.recommendationId }),
    });

    if (
      params.previewFixtures &&
      (await isUnmountedEndpointResponse(response))
    ) {
      return {
        ...params.currentRecord.explanation,
        provider: "DETERMINISTIC_TEMPLATE",
      };
    }

    if (response.status === 401 || response.status === 403) {
      throw await parseErrorResponse(response);
    }

    if (!response.ok) {
      return {
        ...params.currentRecord.explanation,
        provider: "UNAVAILABLE",
        errorMessage:
          "AI explanation provider is temporarily unavailable; displaying grounded deterministic summary.",
      };
    }

    const json = (await response.json()) as { data?: unknown };
    const dataObj = asRecord(json.data);
    if (typeof dataObj.text !== "string" || dataObj.text.trim().length === 0) {
      return {
        ...params.currentRecord.explanation,
        provider: "UNAVAILABLE",
        errorMessage:
          "Explanation payload omitted narrative text; displaying deterministic template rationale.",
      };
    }
    if (dataObj.provider === "GEMINI_API") {
      const parsed = providerExplanationSchema.safeParse(dataObj);
      if (
        !parsed.success ||
        parsed.data.fallbackUsed ||
        !parsed.data.modelId ||
        parsed.data.recommendationId !== params.recommendationId
      ) {
        return {
          ...params.currentRecord.explanation,
          provider: "UNAVAILABLE",
          errorMessage:
            "Explanation success metadata was invalid; displaying the grounded deterministic summary.",
        };
      }
    }
    const facts = asRecord(dataObj.facts);
    return {
      provider:
        dataObj.provider === "AI_GROUNDED" || dataObj.provider === "GEMINI_API"
          ? "AI_GROUNDED"
          : "DETERMINISTIC_TEMPLATE",
      text: dataObj.text,
      facts:
        Object.keys(facts).length > 0
          ? facts
          : params.currentRecord.explanation.facts,
      generatedAt: asString(
        dataObj.generatedAt ?? dataObj.createdAt,
        params.currentRecord.explanation.generatedAt,
      ),
      ...(dataObj.fallbackUsed === true
        ? {
            errorMessage: `Grounded deterministic explanation used. ${asString(dataObj.fallbackReason, "Provider unavailable.")}`,
          }
        : {}),
    };
  } catch (error) {
    if (error instanceof RedistributionApiError) throw error;
    return {
      ...params.currentRecord.explanation,
      provider: "UNAVAILABLE",
      errorMessage:
        "Explanation service could not be reached; displaying deterministic template rationale.",
    };
  }
}

export function createRedistributionIdempotencyKey(prefix = "redist"): string {
  return createIdempotencyKey(prefix);
}

/**
 * Validates and submits a proposed transfer against the approved Phase 0/2
 * Transfer contract: `POST /api/v1/transfers` (PROPOSED) followed by
 * `POST /api/v1/transfers/:id/submit` (PROPOSED -> PENDING_APPROVAL).
 */
export async function submitRecommendationForApproval(params: {
  previewFixtures?: boolean;
  recommendationId: string;
  donorFacilityId: string;
  recipientFacilityId: string;
  medicineId: string;
  proposedQuantity: number;
  requiredBy?: string | null;
  reason: string;
  idempotencyKey: string;
  estimatedArrivalAt?: string | null;
  fetchImpl?: typeof fetch;
}): Promise<SubmitForApprovalResult> {
  if (!params.previewFixtures)
    throw new RedistributionApiError(
      501,
      "PHASE_4_UNAVAILABLE",
      "Transfer submission awaits Phase 4 integration.",
    );
  const validated = transferProposalSchema.parse({
    recommendationId: params.recommendationId,
    donorFacilityId: params.donorFacilityId,
    recipientFacilityId: params.recipientFacilityId,
    medicineId: params.medicineId,
    proposedQuantity: params.proposedQuantity,
    requiredBy: params.requiredBy ?? undefined,
    reason: params.reason,
    idempotencyKey: params.idempotencyKey,
  });

  const fetchFn = params.fetchImpl ?? fetch;
  const createResp = await fetchFn("/api/v1/transfers", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "Idempotency-Key": validated.idempotencyKey,
    },
    body: JSON.stringify(validated),
  });

  if (await isUnmountedEndpointResponse(createResp)) {
    const previewTransfer: TransferDTO = {
      id: createRedistributionIdempotencyKey("trf-preview"),
      code: `TRF-PREVIEW-${params.recommendationId.slice(0, 6).toUpperCase()}`,
      donorFacilityId: validated.donorFacilityId,
      recipientFacilityId: validated.recipientFacilityId,
      medicineId: validated.medicineId,
      status: "PENDING_APPROVAL",
      proposedQuantity: validated.proposedQuantity,
      approvedQuantity: null,
      dispatchedQuantity: null,
      receivedQuantity: 0,
      requiredBy: validated.requiredBy ?? null,
      estimatedArrivalAt: params.estimatedArrivalAt ?? null,
    };

    return {
      status: "endpoint_unavailable",
      transfer: previewTransfer,
      idempotencyKey: validated.idempotencyKey,
      reason: validated.reason,
      message:
        "Transfer API (/api/v1/transfers & /submit) is awaiting Phase 3/4 backend integration. Recorded local preview submission in PENDING_APPROVAL state without mutating operational stock.",
    };
  }

  if (!createResp.ok) {
    throw await parseErrorResponse(createResp);
  }

  const createdJson = (await createResp.json()) as { data: TransferDTO };
  const createdTransfer = createdJson.data;

  const submitIdempotencyKey = `${validated.idempotencyKey}-submit`.slice(
    0,
    128,
  );
  const submitResp = await fetchFn(
    `/api/v1/transfers/${encodeURIComponent(createdTransfer.id)}/submit`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "Idempotency-Key": submitIdempotencyKey,
      },
      body: JSON.stringify({ idempotencyKey: submitIdempotencyKey }),
    },
  );

  if (await isUnmountedEndpointResponse(submitResp)) {
    return {
      status: "submitted",
      transfer: { ...createdTransfer, status: "PENDING_APPROVAL" },
      idempotencyKey: validated.idempotencyKey,
      reason: validated.reason,
      message: `Transfer ${createdTransfer.code} created in PROPOSED status (submit endpoint awaiting mount).`,
    };
  }

  if (!submitResp.ok) {
    throw await parseErrorResponse(submitResp);
  }

  const submittedJson = (await submitResp.json()) as { data?: TransferDTO };
  const finalTransfer = submittedJson.data ?? {
    ...createdTransfer,
    status: "PENDING_APPROVAL" as const,
  };

  return {
    status: "submitted",
    transfer: finalTransfer,
    idempotencyKey: validated.idempotencyKey,
    reason: validated.reason,
    message: `Transfer ${finalTransfer.code} submitted for approval (PENDING_APPROVAL). Donor Facility Manager approval is required to reserve FEFO batches.`,
  };
}

/**
 * Handles rejection:
 * - When a linked `PENDING_APPROVAL` transfer exists and the actor is authorized
 *   for transfer rejection (`PLATFORM_ADMIN` or donor-scoped `FACILITY_MANAGER`,
 *   different from requester), calls documented `POST /api/v1/transfers/:id/reject`.
 * - For rejecting a recommendation prior to transfer creation, updates local UI
 *   review state with mandatory reason without inventing an undocumented API route.
 */
export async function rejectRecommendationOrTransfer(params: {
  previewFixtures?: boolean;
  recommendationId: string;
  actorUserId: string;
  reason: string;
  category: string;
  idempotencyKey: string;
  linkedTransfer?: {
    id: string;
    status: string;
    isMockPreview: boolean;
  } | null;
  canRejectPendingTransfer?: boolean;
  rejectedAtIso: string;
  fetchImpl?: typeof fetch;
}): Promise<RejectRecommendationResult> {
  if (!params.previewFixtures)
    throw new RedistributionApiError(
      501,
      "PHASE_4_UNAVAILABLE",
      "Recommendation rejection awaits a persisted review workflow in Phase 4.",
    );
  const trimmedReason = params.reason.trim();
  if (!trimmedReason) {
    throw new RedistributionApiError(
      422,
      "VALIDATION_ERROR",
      "A mandatory operational rejection reason is required.",
    );
  }

  if (
    params.linkedTransfer &&
    !params.linkedTransfer.isMockPreview &&
    params.linkedTransfer.status === "PENDING_APPROVAL" &&
    params.canRejectPendingTransfer
  ) {
    const fetchFn = params.fetchImpl ?? fetch;
    const response = await fetchFn(
      `/api/v1/transfers/${encodeURIComponent(params.linkedTransfer.id)}/reject`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "Idempotency-Key": params.idempotencyKey,
        },
        body: JSON.stringify({
          reason: trimmedReason,
          idempotencyKey: params.idempotencyKey,
        }),
      },
    );

    if (!(await isUnmountedEndpointResponse(response))) {
      if (!response.ok) {
        throw await parseErrorResponse(response);
      }
      const json = (await response.json()) as { data?: TransferDTO };
      return {
        status: "transfer_rejected",
        transfer: json.data,
        rejectionRecord: {
          reason: trimmedReason,
          category: params.category,
          rejectedAt: params.rejectedAtIso,
          rejectedByUserId: params.actorUserId,
          isMockPreview: false,
        },
        message: "Linked transfer rejected and recommendation closed.",
      };
    }
  }

  return {
    status: "local_preview_rejected",
    rejectionRecord: {
      reason: trimmedReason,
      category: params.category,
      rejectedAt: params.rejectedAtIso,
      rejectedByUserId: params.actorUserId,
      isMockPreview: true,
    },
    message:
      "Recommendation rejected in local review state (Phase 0 API contracts do not define a standalone recommendation-dismissal endpoint).",
  };
}

/**
 * Mirrors canonical `src/server/permissions/policy.ts` transfer propose/submit
 * authority: PLATFORM_ADMIN or FACILITY_MANAGER / INVENTORY_OFFICER scoped to
 * donor or recipient facility. AUDITOR, LOGISTICS_COORDINATOR, PROCUREMENT_OFFICER
 * are read-only for recommendation submission/rejection.
 */
export function canActorSubmitRecommendation(
  scope: RedistributionActorScope,
  recipientFacilityId: string,
  donorFacilityId?: string | null,
): boolean {
  if (scope.isAdmin) return true;
  const hasProposeRole =
    scope.roles.includes("FACILITY_MANAGER") ||
    scope.roles.includes("INVENTORY_OFFICER");
  if (!hasProposeRole) return false;
  return (
    scope.facilityIds.includes(recipientFacilityId) ||
    Boolean(donorFacilityId && scope.facilityIds.includes(donorFacilityId))
  );
}

export function canActorRejectRecommendation(
  scope: RedistributionActorScope,
  recipientFacilityId: string,
  donorFacilityId?: string | null,
): boolean {
  return canActorSubmitRecommendation(
    scope,
    recipientFacilityId,
    donorFacilityId,
  );
}

export function canActorRejectPendingTransfer(
  scope: RedistributionActorScope,
  donorFacilityId: string,
  requestedById?: string | null,
): boolean {
  if (requestedById && requestedById === scope.userId) return false;
  if (scope.isAdmin) return true;
  return (
    scope.roles.includes("FACILITY_MANAGER") &&
    scope.facilityIds.includes(donorFacilityId)
  );
}

/**
 * Returns the backend-ranked #1 feasible candidate without performing any
 * frontend ranking calculations.
 */
export function getRecommendedCandidate(
  recommendation: RecommendationDTO,
): DonorCandidateDTO | null {
  return recommendation.candidates.find((c) => c.feasible) ?? null;
}

/**
 * Computes the UI-modifiable quantity bounds from backend candidate limits:
 * [1, min(candidate.transferableQuantity, vehicleMaxUnitsPerTrip)].
 */
export function getModifiableQuantityBounds(
  candidate: DonorCandidateDTO | null,
  details?: CandidateDisplayDetails | null,
): { min: number; max: number } {
  if (
    !candidate ||
    !candidate.feasible ||
    candidate.transferableQuantity <= 0
  ) {
    return { min: 0, max: 0 };
  }
  const vehicleCap = details?.maxUnitsPerTrip ?? candidate.transferableQuantity;
  const max = Math.max(1, Math.min(candidate.transferableQuantity, vehicleCap));
  return { min: 1, max };
}

export function filterRecommendations(
  records: RedistributionRecommendationRecord[],
  filters: RedistributionFilterState,
): RedistributionRecommendationRecord[] {
  const query = filters.searchQuery.trim().toLowerCase();

  return records.filter((record) => {
    const { recommendation, recipientFacility, medicine } = record;

    if (filters.facilityId) {
      const matchesRecipient =
        recommendation.recipientFacilityId === filters.facilityId;
      const matchesDonor = recommendation.candidates.some(
        (c) => c.donorFacility.id === filters.facilityId,
      );
      if (!matchesRecipient && !matchesDonor) return false;
    }

    if (
      filters.recipientFacilityId &&
      recommendation.recipientFacilityId !== filters.recipientFacilityId
    ) {
      return false;
    }

    if (
      filters.medicineId &&
      recommendation.medicineId !== filters.medicineId
    ) {
      return false;
    }

    if (filters.donorBatchId) {
      const hasBatch = recommendation.candidates.some((c) =>
        c.batchAllocations.some((b) => b.batchId === filters.donorBatchId),
      );
      if (!hasBatch) return false;
    }

    if (
      filters.priority !== "ALL" &&
      recommendation.priority !== filters.priority
    ) {
      return false;
    }

    const hasFeasible = recommendation.candidates.some((c) => c.feasible);
    const hasPartialOrRejected =
      !hasFeasible ||
      recommendation.candidates.some((c) => !c.feasible) ||
      (getRecommendedCandidate(recommendation)?.transferableQuantity ?? 0) <
        recommendation.requiredQuantity;

    if (filters.feasibility === "FEASIBLE_ONLY" && !hasFeasible) {
      return false;
    }
    if (
      filters.feasibility === "ESCALATION_OR_CONSTRAINED" &&
      !hasPartialOrRejected
    ) {
      return false;
    }

    if (filters.status !== "ALL" && record.status !== filters.status) {
      return false;
    }

    if (
      filters.coldChainOnly &&
      !medicine.storageRequirements.some((r) =>
        r.toUpperCase().includes("COLD"),
      )
    ) {
      return false;
    }

    if (query) {
      const haystack = [
        record.code,
        recommendation.id,
        recipientFacility.code,
        recipientFacility.name,
        medicine.canonicalCode,
        medicine.displayName,
        ...recommendation.reasonCodes,
        ...recommendation.candidates.map(
          (c) => `${c.donorFacility.code} ${c.donorFacility.name}`,
        ),
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(query)) return false;
    }

    return true;
  });
}

export function hasActiveRedistributionFilters(
  filters: RedistributionFilterState,
): boolean {
  return (
    Boolean(filters.recipientFacilityId) ||
    Boolean(filters.medicineId) ||
    Boolean(filters.donorBatchId) ||
    filters.priority !== "ALL" ||
    filters.feasibility !== "ALL" ||
    filters.status !== "ALL" ||
    filters.coldChainOnly ||
    filters.searchQuery.trim().length > 0
  );
}

export function formatMinutesDuration(
  minutes: number | null | undefined,
): string {
  if (minutes === null || minutes === undefined || !Number.isFinite(minutes)) {
    return "Unknown";
  }
  const rounded = Math.round(minutes);
  const abs = Math.abs(rounded);
  const days = Math.floor(abs / 1440);
  const hours = Math.floor((abs % 1440) / 60);
  const mins = abs % 60;
  if (days > 0) {
    return `${days}d ${hours}h ${mins}m`;
  }
  if (hours > 0) {
    return `${hours}h ${mins}m`;
  }
  return `${mins}m`;
}

export function formatDeadlineMargin(
  marginMinutes: number | null | undefined,
): string {
  if (marginMinutes === null || marginMinutes === undefined) {
    return "Unknown";
  }
  const sign = marginMinutes >= 0 ? "+" : "-";
  return `${sign}${formatMinutesDuration(Math.abs(marginMinutes))} (${sign}${Math.abs(Math.round(marginMinutes)).toLocaleString("en-US")}m)`;
}

export function formatUtcTimestamp(iso: string | null | undefined): string {
  if (!iso) return "None / Not Predicted";
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return iso;
  return `${iso.slice(0, 16).replace("T", " ")} UTC`;
}

export function explainRejectionCode(code: string): string {
  switch (code) {
    case "DEADLINE_MISSED":
    case "DELIVERY_DEADLINE_MISSED":
      return "Estimated arrival breaches the recipient's hard delivery deadline.";
    case "INSUFFICIENT_SHELF_LIFE":
    case "INSUFFICIENT_POST_DELIVERY_SHELF_LIFE":
      return "Batch remaining shelf life at expected arrival falls below the recipient's minimum policy threshold.";
    case "INSUFFICIENT_SURPLUS_ABOVE_SAFETY_STOCK":
    case "INSUFFICIENT_DONOR_USABLE_INVENTORY":
    case "DONOR_SAFETY_STOCK_BREACH":
    case "ZERO_TRANSFERABLE_QUANTITY":
      return "Donor holds no transferable surplus after subtracting reservations, safety stock floor, and donor review horizon buffer.";
    case "DONOR_FACILITY_NOT_ELIGIBLE":
    case "DONOR_FACILITY_INACTIVE":
      return "Donor facility is inactive or not eligible to ship stock under configured policy.";
    case "COLD_CHAIN_UNSUPPORTED":
    case "COLD_CHAIN_INCOMPATIBLE":
      return "Route or vehicle profile lacks required 2–8°C cold-chain support.";
    case "COLD_CHAIN_TRANSIT_LIMIT_EXCEEDED":
    case "COLD_CHAIN_MAX_TRANSIT_EXCEEDED":
      return "Transit duration exceeds maximum allowable cold-chain transit window.";
    case "TRANSPORT_STORAGE_INCOMPATIBLE":
    case "RECIPIENT_STORAGE_INCOMPATIBLE":
    case "HANDLING_RESTRICTION_INCOMPATIBLE":
      return "Storage or special handling requirements are not met by the candidate transport or recipient capabilities.";
    case "ROUTE_UNAVAILABLE":
    case "TRANSPORT_ROUTE_UNAVAILABLE":
    case "TRANSPORT_ETA_UNAVAILABLE":
      return "No valid road corridor or transport estimate is available.";
    case "ALL_BATCHES_EXPIRED":
    case "ALL_BATCHES_UNRELEASED_OR_QUARANTINED":
    case "NO_ELIGIBLE_BATCHES":
      return "No unreleased, non-expired usable batches are available at the donor facility.";
    case "SHELF_LIFE_POLICY_MISSING":
      return "Recipient minimum shelf-life policy is null; requires human review.";
    case "CAPPED_BY_VEHICLE_CAPACITY":
      return "Single-trip quantity capped at configured vehicle maximum units per trip.";
    default:
      return code.replace(/_/g, " ");
  }
}

export const DEFAULT_FEASIBILITY_FILTER: FeasibilityFilterMode = "ALL";

export function parseUrgencyParam(
  raw: string | null,
): RedistributionFilterState["priority"] {
  if (
    raw === "CRITICAL_IMMINENT" ||
    raw === "HIGH" ||
    raw === "MODERATE" ||
    raw === "LOW"
  ) {
    return raw;
  }
  return "ALL";
}
