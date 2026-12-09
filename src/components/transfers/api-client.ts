import {
  readApiResponse,
  parseApiResponse,
  asRecord,
  asString,
  asNumber,
  asNullableNumber,
  asNonemptyString as asNullableString,
  readApiError,
  isUnmountedEndpointResponse,
  createIdempotencyKey,
  defaultApiErrorCode,
  defaultApiErrorMessage,
} from "@/lib/api-response";
import { z } from "zod";
import {
  apiSuccessResponseSchema,
  responsePaginationSchema,
} from "@/contracts/api-responses";
import { transferRecordResponseSchema } from "@/contracts/transfer-responses";
import { uuidSchema } from "@/contracts/common";
import {
  transferExceptionSchema,
  transferReceiptSchema,
  transferStatusSchema,
} from "@/contracts/transfers";
import type {
  FacilityDTO,
  MedicineDTO,
  TransferDTO,
  TransferLineBatchDTO,
} from "@/contracts/dto";
import type {
  CanonicalRoleCode,
  RouteSource,
  UrgencyTier,
} from "@/components/shared/types";
import type { RedistributionRecommendationRecord } from "@/components/redistribution/types";
import { normalizeApiRecommendation } from "@/components/redistribution/api-client";
import { recommendationRecordSchema } from "@/contracts/phase-three-responses";
import type {
  ApprovalQueueTab,
  TransferActionPermissions,
  TransferAxisStatusMeta,
  TransferCostSnapshotView,
  TransferDetailPayload,
  TransferEventView,
  TransferFilterState,
  TransferListPayload,
  TransferQueueTab,
  TransferReceiptStatusMeta,
  TransferRecommendationSummary,
  TransferRecordView,
  TransferRouteSnapshotView,
  TransferStatus,
  TransferActorScope,
} from "./types";

export class TransferApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly requestId?: string,
    public readonly details?: unknown,
    public readonly unmountedRoute = false,
  ) {
    super(message);
    this.name = "TransferApiError";
  }
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function asUrgencyTier(value: unknown): UrgencyTier {
  if (
    value === "CRITICAL_IMMINENT" ||
    value === "HIGH" ||
    value === "MODERATE" ||
    value === "LOW"
  ) {
    return value;
  }
  return "MODERATE";
}

function asTransferStatus(value: unknown): TransferStatus {
  const parsed = transferStatusSchema.safeParse(value);
  return parsed.success ? parsed.data : "PROPOSED";
}

function asRouteSource(value: unknown): RouteSource {
  if (
    value === "OSRM" ||
    value === "OTHER_PROVIDER" ||
    value === "CACHE" ||
    value === "SIMULATED" ||
    value === "UNAVAILABLE"
  ) {
    return value;
  }
  return "UNAVAILABLE";
}

async function parseErrorResponse(
  response: Response,
): Promise<TransferApiError> {
  const unmountedRoute = await isUnmountedEndpointResponse(response);
  const errorObj = await readApiError(response);

  const code =
    asNullableString(errorObj.code) ??
    (unmountedRoute
      ? "TRANSFER_API_UNAVAILABLE"
      : defaultApiErrorCode(response.status));
  const message =
    asNullableString(errorObj.message) ??
    (unmountedRoute
      ? "Transfer backend API endpoint is not yet mounted on this environment."
      : defaultApiErrorMessage(response.status, {
          403: "Your role or facility scope does not permit this transfer action.",
          404: "Requested transfer record was not found.",
        }));

  return new TransferApiError(
    response.status,
    code,
    message,
    asNullableString(errorObj.requestId) ?? undefined,
    errorObj.details,
    unmountedRoute,
  );
}

function fallbackFacility(
  facilityId: string,
  facilitiesById?: Map<string, FacilityDTO>,
): FacilityDTO {
  const match = facilitiesById?.get(facilityId);
  if (match) return match;
  return {
    id: facilityId,
    code: facilityId ? facilityId.slice(0, 8).toUpperCase() : "FAC",
    name: facilityId ? `Facility ${facilityId.slice(0, 8)}` : "Facility",
    type: "FACILITY",
    status: "ACTIVE",
    latitude: null,
    longitude: null,
    address: null,
    storageCapabilities: [],
  };
}

function fallbackMedicine(
  medicineId: string,
  medicinesById?: Map<string, MedicineDTO>,
): MedicineDTO {
  const match = medicinesById?.get(medicineId);
  if (match) return match;
  return {
    id: medicineId,
    canonicalCode: medicineId ? medicineId.slice(0, 8).toUpperCase() : "MED",
    genericName: "Essential Medicine",
    displayName: medicineId ? `Medicine ${medicineId.slice(0, 8)}` : "Medicine",
    strength: "",
    dosageForm: "UNIT",
    unitOfMeasure: "UNIT",
    category: "GENERAL",
    criticality: "NORMAL",
    storageRequirements: ["AMBIENT"],
  };
}

function normalizeFacility(
  raw: unknown,
  fallbackId: string,
  facilitiesById?: Map<string, FacilityDTO>,
): FacilityDTO {
  const obj = asRecord(raw);
  const id = asString(obj.id, fallbackId);
  if (!id || (!obj.code && !obj.name)) {
    return fallbackFacility(fallbackId || id, facilitiesById);
  }
  return {
    id,
    code: asString(obj.code, fallbackFacility(id, facilitiesById).code),
    name: asString(obj.name, fallbackFacility(id, facilitiesById).name),
    type: asString(obj.type, "FACILITY"),
    status: asString(obj.status, "ACTIVE"),
    latitude: asNullableNumber(obj.latitude),
    longitude: asNullableNumber(obj.longitude),
    address: asNullableString(obj.address),
    storageCapabilities: asStringArray(obj.storageCapabilities),
    timezone: asNullableString(obj.timezone) ?? undefined,
  };
}

function normalizeMedicine(
  raw: unknown,
  fallbackId: string,
  medicinesById?: Map<string, MedicineDTO>,
): MedicineDTO {
  const obj = asRecord(raw);
  const id = asString(obj.id, fallbackId);
  if (!id || (!obj.canonicalCode && !obj.displayName)) {
    return fallbackMedicine(fallbackId || id, medicinesById);
  }
  const critRaw = asString(
    obj.criticality ?? obj.configuredCriticality,
    "NORMAL",
  );
  const criticality =
    critRaw === "CRITICAL" ||
    critRaw === "HIGH" ||
    critRaw === "NORMAL" ||
    critRaw === "LOW"
      ? critRaw
      : "NORMAL";
  return {
    id,
    canonicalCode: asString(
      obj.canonicalCode,
      fallbackMedicine(id, medicinesById).canonicalCode,
    ),
    genericName: asString(
      obj.genericName,
      asString(obj.displayName, "Medicine"),
    ),
    displayName: asString(
      obj.displayName,
      fallbackMedicine(id, medicinesById).displayName,
    ),
    strength: asString(obj.strength, ""),
    dosageForm: asString(obj.dosageForm, "UNIT"),
    unitOfMeasure: asString(obj.unitOfMeasure, "UNIT"),
    category: asString(obj.category, "GENERAL"),
    criticality,
    storageRequirements: asStringArray(obj.storageRequirements),
    active: typeof obj.active === "boolean" ? obj.active : true,
  };
}

function normalizeLineBatch(
  raw: unknown,
  transferId: string,
): TransferLineBatchDTO {
  const obj = asRecord(raw);
  const donorBatchObj = asRecord(obj.donorBatch);
  return {
    id: asString(obj.id),
    transferId: asString(obj.transferId, transferId),
    donorBatchId: asString(obj.donorBatchId ?? obj.batchId ?? donorBatchObj.id),
    recipientBatchId: asNullableString(obj.recipientBatchId),
    batchNumberSnapshot: asString(
      obj.batchNumberSnapshot ?? obj.batchNumber ?? donorBatchObj.batchNumber,
      asString(obj.donorBatchId, "BATCH").slice(0, 8).toUpperCase(),
    ),
    batchExpirySnapshot: asString(
      obj.batchExpirySnapshot ?? obj.expiryDate ?? donorBatchObj.expiryDate,
      "",
    ).slice(0, 10),
    allocatedQuantity: asNumber(obj.allocatedQuantity ?? obj.quantity, 0),
    dispatchedQuantity: asNumber(obj.dispatchedQuantity, 0),
    receivedGoodQuantity: asNumber(obj.receivedGoodQuantity, 0),
    receivedDamagedQuantity: asNumber(obj.receivedDamagedQuantity, 0),
    discrepancyQuantity: asNumber(obj.discrepancyQuantity, 0),
  };
}

function normalizeTransferEvent(
  raw: unknown,
  transferId: string,
): TransferEventView {
  const obj = asRecord(raw);
  const actorObj = asRecord(obj.actorUser ?? obj.actor);
  const metadataObj = asRecord(obj.metadata);
  return {
    id: asString(obj.id),
    transferId: asString(obj.transferId, transferId),
    fromStatus: obj.fromStatus ? asTransferStatus(obj.fromStatus) : null,
    toStatus: asTransferStatus(obj.toStatus),
    actorUserId: asString(obj.actorUserId ?? actorObj.id, ""),
    actorName: asNullableString(
      obj.actorName ?? actorObj.name ?? actorObj.email,
    ),
    actorRoleLabel: asNullableString(obj.actorRoleLabel),
    note: asNullableString(obj.note),
    metadata: Object.keys(metadataObj).length > 0 ? metadataObj : null,
    idempotencyKey: asString(obj.idempotencyKey, ""),
    createdAt: asString(obj.createdAt, ""),
  };
}

function normalizeRouteSnapshot(
  raw: unknown,
): TransferRouteSnapshotView | null {
  const obj = asRecord(raw);
  if (Object.keys(obj).length === 0) return null;
  const originalRaw = obj.originalSource;
  const originalSource =
    originalRaw === "OSRM" ||
    originalRaw === "OTHER_PROVIDER" ||
    originalRaw === "SIMULATED"
      ? originalRaw
      : null;

  return {
    straightLineDistanceKm: asNullableNumber(obj.straightLineDistanceKm),
    roadDistanceKm: asNullableNumber(obj.roadDistanceKm),
    travelDurationMinutes: asNullableNumber(obj.travelDurationMinutes),
    source: asRouteSource(obj.source),
    originalSource,
    retrievedAt: asNullableString(obj.retrievedAt),
    syntheticLabel: asNullableString(obj.syntheticLabel),
  };
}

function normalizeCostSnapshot(raw: unknown): TransferCostSnapshotView | null {
  const obj = asRecord(raw);
  if (Object.keys(obj).length === 0) return null;
  return {
    currency: asString(obj.currency, "INR"),
    fixedVehicleMinor: asNullableNumber(obj.fixedVehicleMinor),
    distanceCostMinor: asNullableNumber(obj.distanceCostMinor),
    handlingCostMinor: asNullableNumber(obj.handlingCostMinor),
    specialHandlingMinor: asNullableNumber(obj.specialHandlingMinor),
    coldChainCostMinor: asNullableNumber(obj.coldChainCostMinor),
    totalCostMinor: asNullableNumber(obj.totalCostMinor),
    costPerUnitMinor: asNullableNumber(obj.costPerUnitMinor),
    source: asString(obj.source, "CONFIGURED_SIMULATION"),
    syntheticLabel: asNullableString(obj.syntheticLabel),
  };
}

function normalizeRecommendationSummary(
  rawTransfer: Record<string, unknown>,
  rawRec: Record<string, unknown>,
): TransferRecommendationSummary | null {
  const recId = asNullableString(rawTransfer.recommendationId ?? rawRec.id);
  if (!recId && Object.keys(rawRec).length === 0) return null;

  const inputSnap = asRecord(rawRec.inputSnapshot);
  return {
    id: recId ?? asString(rawRec.id),
    code: asNullableString(rawRec.code ?? inputSnap.code),
    priority: rawRec.priority ? asUrgencyTier(rawRec.priority) : null,
    requiredQuantity: asNullableNumber(rawRec.requiredQuantity),
    predictedStockoutAt: asNullableString(rawRec.predictedStockoutAt),
    reasonCodes: asStringArray(rawRec.reasonCodes),
    explanationText: asNullableString(rawRec.explanationText),
    explanationProvider: asNullableString(rawRec.explanationProvider),
    donorTransferableQuantity: asNullableNumber(
      rawRec.donorTransferableQuantity,
    ),
    candidateCount: asNullableNumber(
      rawRec.candidateCount ??
        (Array.isArray(rawRec.candidates)
          ? rawRec.candidates.length
          : undefined),
    ),
    expectedArrivalAt: asNullableString(rawRec.expectedArrivalAt),
    deliveryDeadlineAt: asNullableString(rawRec.deliveryDeadlineAt),
    deadlineMarginMinutes: asNullableNumber(rawRec.deadlineMarginMinutes),
  };
}

export function extractRejectionReasonFromEvents(
  explicitReason: string | null,
  events: TransferEventView[],
  status: TransferStatus,
): string | null {
  if (explicitReason) return explicitReason;
  const rejectedEvent = [...events]
    .reverse()
    .find((evt) => evt.toStatus === "REJECTED");
  if (rejectedEvent?.note) return rejectedEvent.note;
  if (status === "REJECTED") {
    const metaReason = asNullableString(
      asRecord(rejectedEvent?.metadata).reason,
    );
    return (
      metaReason ??
      "Rejected during approval review (no narrative note provided)."
    );
  }
  return null;
}

/** Preserve supported response shapes in precedence order, including explicit empty arrays. */
function firstArray(...values: unknown[]): unknown[] {
  return values.find((value): value is unknown[] => Array.isArray(value)) ?? [];
}

export function normalizeTransferRecord(
  raw: unknown,
  lookups?: {
    facilitiesById?: Map<string, FacilityDTO>;
    medicinesById?: Map<string, MedicineDTO>;
  },
): TransferRecordView {
  const root = asRecord(raw);
  const transferObj = root.transfer ? asRecord(root.transfer) : root;

  const id = asString(transferObj.id);
  const donorFacilityId = asString(transferObj.donorFacilityId);
  const recipientFacilityId = asString(transferObj.recipientFacilityId);
  const medicineId = asString(transferObj.medicineId);
  const status = asTransferStatus(transferObj.status);

  const transfer: TransferDTO = {
    id,
    code: asString(
      transferObj.code,
      id ? `TRF-${id.slice(0, 6).toUpperCase()}` : "TRF",
    ),
    donorFacilityId,
    recipientFacilityId,
    medicineId,
    status,
    proposedQuantity: asNumber(transferObj.proposedQuantity, 0),
    approvedQuantity: asNullableNumber(transferObj.approvedQuantity),
    dispatchedQuantity: asNullableNumber(transferObj.dispatchedQuantity),
    receivedQuantity: asNumber(transferObj.receivedQuantity, 0),
    requiredBy: asNullableString(transferObj.requiredBy),
    estimatedArrivalAt: asNullableString(transferObj.estimatedArrivalAt),
  };

  const rawLines = firstArray(
    root.lineBatches,
    root.lines,
    root.batches,
    transferObj.lineBatches,
    transferObj.lines,
    transferObj.transferLineBatches,
    transferObj.transferLineBatch_transfer,
  );

  const lineBatches = rawLines.map((line) => normalizeLineBatch(line, id));

  const rawEvents = firstArray(
    root.events,
    root.timeline,
    transferObj.events,
    transferObj.transferEvents,
    transferObj.transferEvent_transfer,
  );

  const events = rawEvents
    .map((evt) => normalizeTransferEvent(evt, id))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  const requestedByObj = asRecord(transferObj.requestedBy ?? root.requestedBy);
  const approvedByObj = asRecord(transferObj.approvedBy ?? root.approvedBy);
  const dispatchedByObj = asRecord(
    transferObj.dispatchedBy ?? root.dispatchedBy,
  );
  const receivedByObj = asRecord(transferObj.receivedBy ?? root.receivedBy);

  const explicitRejection = asNullableString(
    root.rejectionReason ?? transferObj.rejectionReason,
  );
  const rejectionReason = extractRejectionReasonFromEvents(
    explicitRejection,
    events,
    status,
  );

  const routeSnapshot = normalizeRouteSnapshot(
    root.routeSnapshot ?? transferObj.routeSnapshot ?? root.route,
  );
  const costSnapshot = normalizeCostSnapshot(
    root.costSnapshot ?? transferObj.costSnapshot ?? root.cost,
  );

  const recommendationObj = asRecord(
    root.recommendation ?? transferObj.recommendation,
  );
  const recommendationSummary = normalizeRecommendationSummary(
    transferObj,
    recommendationObj,
  );

  return {
    transfer,
    priority: asUrgencyTier(transferObj.priority ?? root.priority),
    version: asNumber(transferObj.version, 0),
    createdAt: asString(transferObj.createdAt, ""),
    updatedAt: asString(
      transferObj.updatedAt,
      asString(transferObj.createdAt, ""),
    ),
    approvedAt: asNullableString(transferObj.approvedAt),
    reservationExpiresAt: asNullableString(transferObj.reservationExpiresAt),
    recommendationId: asNullableString(
      transferObj.recommendationId ?? recommendationObj.id,
    ),
    requestedById: asString(transferObj.requestedById ?? requestedByObj.id, ""),
    approvedById: asNullableString(
      transferObj.approvedById ?? approvedByObj.id,
    ),
    dispatchedById: asNullableString(
      transferObj.dispatchedById ?? dispatchedByObj.id,
    ),
    receivedById: asNullableString(
      transferObj.receivedById ?? receivedByObj.id,
    ),
    requestedByName: asNullableString(
      transferObj.requestedByName ??
        requestedByObj.name ??
        requestedByObj.email,
    ),
    approvedByName: asNullableString(
      transferObj.approvedByName ?? approvedByObj.name ?? approvedByObj.email,
    ),
    dispatchedByName: asNullableString(
      transferObj.dispatchedByName ??
        dispatchedByObj.name ??
        dispatchedByObj.email,
    ),
    receivedByName: asNullableString(
      transferObj.receivedByName ?? receivedByObj.name ?? receivedByObj.email,
    ),
    donorFacility: normalizeFacility(
      root.donorFacility ?? transferObj.donorFacility,
      donorFacilityId,
      lookups?.facilitiesById,
    ),
    recipientFacility: normalizeFacility(
      root.recipientFacility ?? transferObj.recipientFacility,
      recipientFacilityId,
      lookups?.facilitiesById,
    ),
    medicine: normalizeMedicine(
      root.medicine ?? transferObj.medicine,
      medicineId,
      lookups?.medicinesById,
    ),
    lineBatches,
    events,
    routeSnapshot,
    costSnapshot,
    recommendationSummary,
    rejectionReason,
  };
}

async function fetchMetadataLookups(fetchFn: typeof fetch): Promise<{
  facilitiesById: Map<string, FacilityDTO>;
  medicinesById: Map<string, MedicineDTO>;
}> {
  const facilitiesById = new Map<string, FacilityDTO>();
  const medicinesById = new Map<string, MedicineDTO>();

  const [facRes, medRes] = await Promise.all([
    fetchFn("/api/v1/facilities?page=1&pageSize=100", {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
    }).catch(() => null),
    fetchFn("/api/v1/medicines?page=1&pageSize=100", {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
    }).catch(() => null),
  ]);

  if (facRes?.ok) {
    const json = (await facRes.json().catch(() => null)) as {
      data?: unknown;
    } | null;
    if (Array.isArray(json?.data)) {
      for (const entry of json.data) {
        const obj = asRecord(entry);
        if (typeof obj.id === "string") {
          facilitiesById.set(obj.id, normalizeFacility(obj, obj.id));
        }
      }
    }
  }

  if (medRes?.ok) {
    const json = (await medRes.json().catch(() => null)) as {
      data?: unknown;
    } | null;
    if (Array.isArray(json?.data)) {
      for (const entry of json.data) {
        const obj = asRecord(entry);
        if (typeof obj.id === "string") {
          medicinesById.set(obj.id, normalizeMedicine(obj, obj.id));
        }
      }
    }
  }

  return { facilitiesById, medicinesById };
}

function recordNeedsLookup(raw: unknown): boolean {
  const root = asRecord(raw);
  const transferObj = root.transfer ? asRecord(root.transfer) : root;
  const hasDonor = Boolean(
    asRecord(root.donorFacility ?? transferObj.donorFacility).code,
  );
  const hasRecip = Boolean(
    asRecord(root.recipientFacility ?? transferObj.recipientFacility).code,
  );
  const hasMed = Boolean(
    asRecord(root.medicine ?? transferObj.medicine).canonicalCode,
  );
  return !hasDonor || !hasRecip || !hasMed;
}

const transferListResponseSchema = z
  .object({
    data: z.union([
      z.array(transferRecordResponseSchema),
      z
        .object({
          items: z.array(transferRecordResponseSchema),
          pagination: responsePaginationSchema.optional(),
        })
        .passthrough(),
      z
        .object({
          transfers: z.array(transferRecordResponseSchema),
          pagination: responsePaginationSchema.optional(),
        })
        .passthrough()
        // Extraction prefers an items array, so another branch cannot bypass its validation.
        .refine((value) => !Array.isArray(value.items)),
    ]),
    pagination: responsePaginationSchema.optional(),
  })
  .passthrough();

function invalidTransferResponse(requestId?: string): TransferApiError {
  return new TransferApiError(
    502,
    "INVALID_RESPONSE",
    "Invalid transfer API response.",
    requestId,
  );
}

async function readTransferResponse(response: Response) {
  const payload: unknown = await response.json().catch(() => null);
  if ("data" in asRecord(payload)) {
    return parseApiResponse(
      payload,
      apiSuccessResponseSchema(transferRecordResponseSchema),
      invalidTransferResponse,
    ).data;
  }
  return parseApiResponse(
    payload,
    transferRecordResponseSchema,
    invalidTransferResponse,
  );
}

export async function fetchTransfers(params: {
  facilityId?: string | null;
  status?: TransferStatus | null;
  page?: number;
  pageSize?: number;
  asOf?: string;
  fetchImpl?: typeof fetch;
}): Promise<TransferListPayload> {
  const fetchFn = params.fetchImpl ?? fetch;
  const sp = new URLSearchParams();
  if (params.facilityId) sp.set("facilityId", params.facilityId);
  if (params.status) sp.set("status", params.status);
  if (params.page) sp.set("page", String(params.page));
  if (params.pageSize) sp.set("pageSize", String(params.pageSize));

  const url = `/api/v1/transfers${sp.toString() ? `?${sp.toString()}` : ""}`;
  const response = await fetchFn(url, {
    method: "GET",
    headers: { Accept: "application/json" },
    cache: "no-store",
  });

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  const json = await readApiResponse(
    response,
    transferListResponseSchema,
    invalidTransferResponse,
  );

  const dataObj = asRecord(json.data);
  const rawArray = Array.isArray(json.data)
    ? json.data
    : Array.isArray(dataObj.items)
      ? dataObj.items
      : Array.isArray(dataObj.transfers)
        ? dataObj.transfers
        : [];

  const needsLookups = rawArray.some(recordNeedsLookup);
  const lookups = needsLookups
    ? await fetchMetadataLookups(fetchFn)
    : undefined;

  const transfers = rawArray.map((item) =>
    normalizeTransferRecord(item, lookups),
  );
  const paginationObj = json.pagination ?? asRecord(dataObj.pagination);

  return {
    transfers,
    pagination: {
      page: asNumber(paginationObj.page, params.page ?? 1),
      pageSize: asNumber(paginationObj.pageSize, params.pageSize ?? 25),
      total: asNumber(paginationObj.total, transfers.length),
    },
    asOf: asString(dataObj.asOf, params.asOf ?? "2026-12-06T00:00:00.000Z"),
    currency:
      transfers[0]?.costSnapshot?.currency ?? asString(dataObj.currency, "INR"),
    dataSource: "api",
  };
}

export async function fetchTransferDetail(params: {
  id: string;
  asOf?: string;
  includeRecommendation?: boolean;
  fetchImpl?: typeof fetch;
}): Promise<TransferDetailPayload> {
  if (!uuidSchema.safeParse(params.id).success) {
    throw new TransferApiError(
      422,
      "VALIDATION_ERROR",
      "Transfer identifier must be a valid UUID.",
    );
  }

  const fetchFn = params.fetchImpl ?? fetch;
  const response = await fetchFn(
    `/api/v1/transfers/${encodeURIComponent(params.id)}`,
    {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
    },
  );

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  const rawData = await readTransferResponse(response);

  const lookups = recordNeedsLookup(rawData)
    ? await fetchMetadataLookups(fetchFn)
    : undefined;

  let transfer = normalizeTransferRecord(rawData, lookups);
  let recommendationDetail: RedistributionRecommendationRecord | null = null;

  if (params.includeRecommendation !== false && transfer.recommendationId) {
    try {
      const recRes = await fetchFn(
        `/api/v1/redistribution/recommendations/${encodeURIComponent(
          transfer.recommendationId,
        )}`,
        {
          method: "GET",
          headers: { Accept: "application/json" },
          cache: "no-store",
        },
      );
      if (recRes.ok) {
        const recJson = (await recRes.json().catch(() => null)) as {
          data?: unknown;
        } | null;
        const parsed = recommendationRecordSchema.safeParse(recJson?.data);
        if (parsed.success) {
          recommendationDetail = normalizeApiRecommendation(parsed.data);
          const matchingCand =
            recommendationDetail.recommendation.candidates.find(
              (c) => c.donorFacility.id === transfer.transfer.donorFacilityId,
            );
          transfer = {
            ...transfer,
            recommendationSummary: {
              id: recommendationDetail.recommendation.id,
              code: recommendationDetail.code,
              priority: recommendationDetail.recommendation.priority,
              requiredQuantity:
                recommendationDetail.recommendation.requiredQuantity,
              predictedStockoutAt:
                recommendationDetail.recommendation.predictedStockoutAt ?? null,
              reasonCodes: recommendationDetail.recommendation.reasonCodes,
              explanationText: recommendationDetail.explanation.text,
              explanationProvider: recommendationDetail.explanation.provider,
              donorTransferableQuantity:
                matchingCand?.transferableQuantity ?? null,
              candidateCount:
                recommendationDetail.recommendation.candidates.length,
              expectedArrivalAt:
                matchingCand?.transport.expectedArrivalAt ?? null,
              deliveryDeadlineAt:
                matchingCand?.transport.deliveryDeadlineAt ?? null,
              deadlineMarginMinutes:
                matchingCand?.transport.deadlineMarginMinutes ?? null,
            },
          };
        }
      }
    } catch {
      // Recommendation context enrichment is strictly advisory and optional.
    }
  }

  return {
    transfer,
    recommendationDetail,
    asOf: params.asOf ?? "2026-12-06T00:00:00.000Z",
    dataSource: "api",
  };
}

async function postTransferAction(params: {
  url: string;
  body: unknown;
  idempotencyKey: string;
  fetchImpl?: typeof fetch;
}): Promise<TransferRecordView> {
  const fetchFn = params.fetchImpl ?? fetch;
  const response = await fetchFn(params.url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "Idempotency-Key": params.idempotencyKey,
    },
    body: JSON.stringify(params.body),
  });

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  const rawData = await readTransferResponse(response);
  return normalizeTransferRecord(rawData);
}

export async function createTransfer(params: {
  recommendationId?: string | null;
  donorFacilityId: string;
  recipientFacilityId: string;
  medicineId: string;
  proposedQuantity: number;
  requiredBy?: string | null;
  reason: string;
  idempotencyKey: string;
  fetchImpl?: typeof fetch;
}): Promise<TransferRecordView> {
  if (
    !Number.isInteger(params.proposedQuantity) ||
    params.proposedQuantity <= 0
  ) {
    throw new TransferApiError(
      422,
      "VALIDATION_ERROR",
      "Proposed quantity must be a positive integer.",
    );
  }
  const trimmedReason = params.reason.trim();
  if (!trimmedReason) {
    throw new TransferApiError(
      422,
      "VALIDATION_ERROR",
      "A mandatory operational justification reason is required.",
    );
  }

  return postTransferAction({
    url: "/api/v1/transfers",
    body: {
      ...(params.recommendationId
        ? { recommendationId: params.recommendationId }
        : {}),
      donorFacilityId: params.donorFacilityId,
      recipientFacilityId: params.recipientFacilityId,
      medicineId: params.medicineId,
      proposedQuantity: params.proposedQuantity,
      ...(params.requiredBy ? { requiredBy: params.requiredBy } : {}),
      reason: trimmedReason,
      idempotencyKey: params.idempotencyKey,
    },
    idempotencyKey: params.idempotencyKey,
    fetchImpl: params.fetchImpl,
  });
}

export async function submitTransfer(params: {
  id: string;
  idempotencyKey: string;
  fetchImpl?: typeof fetch;
}): Promise<TransferRecordView> {
  return postTransferAction({
    url: `/api/v1/transfers/${encodeURIComponent(params.id)}/submit`,
    body: { idempotencyKey: params.idempotencyKey },
    idempotencyKey: params.idempotencyKey,
    fetchImpl: params.fetchImpl,
  });
}

export async function approveTransfer(params: {
  id: string;
  approvedQuantity: number;
  note?: string;
  idempotencyKey: string;
  fetchImpl?: typeof fetch;
}): Promise<TransferRecordView> {
  if (
    !Number.isInteger(params.approvedQuantity) ||
    params.approvedQuantity <= 0
  ) {
    throw new TransferApiError(
      422,
      "VALIDATION_ERROR",
      "Approved quantity must be a positive integer.",
    );
  }
  const trimmedNote = params.note?.trim();
  return postTransferAction({
    url: `/api/v1/transfers/${encodeURIComponent(params.id)}/approve`,
    body: {
      approvedQuantity: params.approvedQuantity,
      ...(trimmedNote ? { note: trimmedNote } : {}),
      idempotencyKey: params.idempotencyKey,
    },
    idempotencyKey: params.idempotencyKey,
    fetchImpl: params.fetchImpl,
  });
}

export async function rejectTransfer(params: {
  id: string;
  reason: string;
  idempotencyKey: string;
  fetchImpl?: typeof fetch;
}): Promise<TransferRecordView> {
  const trimmedReason = params.reason.trim();
  if (!trimmedReason) {
    throw new TransferApiError(
      422,
      "VALIDATION_ERROR",
      "A mandatory rejection reason is required.",
    );
  }
  return postTransferAction({
    url: `/api/v1/transfers/${encodeURIComponent(params.id)}/reject`,
    body: {
      reason: trimmedReason,
      idempotencyKey: params.idempotencyKey,
    },
    idempotencyKey: params.idempotencyKey,
    fetchImpl: params.fetchImpl,
  });
}

export async function dispatchTransfer(params: {
  id: string;
  dispatchedAt?: string;
  batchAllocations: Array<{ batchId: string; quantity: number }>;
  note?: string;
  expectedVersion?: number;
  idempotencyKey: string;
  fetchImpl?: typeof fetch;
}): Promise<TransferRecordView> {
  if (params.batchAllocations.length === 0) {
    throw new TransferApiError(
      422,
      "VALIDATION_ERROR",
      "Reserved donor batch allocations are required before dispatch.",
    );
  }
  const trimmedNote = params.note?.trim();
  return postTransferAction({
    url: `/api/v1/transfers/${encodeURIComponent(params.id)}/dispatch`,
    body: {
      ...(trimmedNote ? { note: trimmedNote } : {}),
      ...(params.expectedVersion !== undefined
        ? { expectedVersion: params.expectedVersion }
        : {}),
      idempotencyKey: params.idempotencyKey,
    },
    idempotencyKey: params.idempotencyKey,
    fetchImpl: params.fetchImpl,
  });
}

export async function receiveTransfer(params: {
  id: string;
  receiptReference?: string;
  verified?: true;
  batchReceipts: Array<{
    transferLineBatchId: string;
    goodQuantity: number;
    damagedQuantity: number;
  }>;
  reason: string;
  expectedVersion?: number;
  idempotencyKey: string;
  fetchImpl?: typeof fetch;
}): Promise<TransferRecordView> {
  const receiptReference =
    params.receiptReference?.trim() ||
    `RCPT-${params.idempotencyKey.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 32)}`;
  const validated = transferReceiptSchema.parse({
    receiptReference,
    verified: params.verified ?? true,
    batchReceipts: params.batchReceipts,
    reason: params.reason,
    ...(params.expectedVersion !== undefined
      ? { expectedVersion: params.expectedVersion }
      : {}),
    idempotencyKey: params.idempotencyKey,
  });
  return postTransferAction({
    url: `/api/v1/transfers/${encodeURIComponent(params.id)}/receive`,
    body: validated,
    idempotencyKey: validated.idempotencyKey,
    fetchImpl: params.fetchImpl,
  });
}

export async function cancelTransfer(params: {
  id: string;
  reason: string;
  idempotencyKey: string;
  fetchImpl?: typeof fetch;
}): Promise<TransferRecordView> {
  const trimmedReason = params.reason.trim();
  if (!trimmedReason) {
    throw new TransferApiError(
      422,
      "VALIDATION_ERROR",
      "A mandatory cancellation reason is required.",
    );
  }
  return postTransferAction({
    url: `/api/v1/transfers/${encodeURIComponent(params.id)}/cancel`,
    body: {
      reason: trimmedReason,
      idempotencyKey: params.idempotencyKey,
    },
    idempotencyKey: params.idempotencyKey,
    fetchImpl: params.fetchImpl,
  });
}

export async function closeTransferException(params: {
  id: string;
  reason: string;
  discrepancies?: Array<{ transferLineBatchId: string; quantity: number }>;
  expectedVersion?: number;
  idempotencyKey: string;
  fetchImpl?: typeof fetch;
}): Promise<TransferRecordView> {
  const trimmedReason = params.reason.trim();
  if (!trimmedReason) {
    throw new TransferApiError(
      422,
      "VALIDATION_ERROR",
      "A mandatory discrepancy reason is required to close an exception.",
    );
  }
  const body =
    params.discrepancies && params.discrepancies.length > 0
      ? transferExceptionSchema.parse({
          reason: trimmedReason,
          discrepancies: params.discrepancies,
          ...(params.expectedVersion !== undefined
            ? { expectedVersion: params.expectedVersion }
            : {}),
          idempotencyKey: params.idempotencyKey,
        })
      : {
          reason: trimmedReason,
          ...(params.expectedVersion !== undefined
            ? { expectedVersion: params.expectedVersion }
            : {}),
          idempotencyKey: params.idempotencyKey,
        };
  return postTransferAction({
    url: `/api/v1/transfers/${encodeURIComponent(params.id)}/close-exception`,
    body,
    idempotencyKey: params.idempotencyKey,
    fetchImpl: params.fetchImpl,
  });
}

export function createTransferIdempotencyKey(prefix = "trf"): string {
  return createIdempotencyKey(prefix);
}

function hasRoleInScope(
  scope: TransferActorScope,
  allowedRoles: CanonicalRoleCode[],
  facilityId: string,
): boolean {
  if (scope.isAdmin || scope.roles.includes("PLATFORM_ADMIN")) return true;
  if (!scope.facilityIds.includes(facilityId)) return false;
  return scope.roles.some((role) => allowedRoles.includes(role));
}

export function isReservationExpired(
  transfer: Pick<TransferRecordView, "reservationExpiresAt" | "transfer">,
  asOfIso: string,
): boolean {
  if (transfer.transfer.status !== "RESERVED") return false;
  if (!transfer.reservationExpiresAt) return false;
  const expiresMs = Date.parse(transfer.reservationExpiresAt);
  const asOfMs = Date.parse(asOfIso);
  if (Number.isNaN(expiresMs) || Number.isNaN(asOfMs)) return false;
  return asOfMs > expiresMs;
}

/**
 * Mirrors `src/server/permissions/policy.ts` (`requireTransferPermission`) for
 * transparent UI guardrails. Server authorization always remains authoritative.
 */
export function getTransferActorPermissions(
  scope: TransferActorScope,
  record: TransferRecordView,
): TransferActionPermissions {
  const { transfer, donorFacility, recipientFacility, requestedById } = record;
  const status = transfer.status;
  const donorId = transfer.donorFacilityId;
  const recipientId = transfer.recipientFacilityId;
  const donorLabel = donorFacility.code || donorId.slice(0, 8);
  const recipientLabel = recipientFacility.code || recipientId.slice(0, 8);
  const isRequester = Boolean(requestedById) && requestedById === scope.userId;
  const expired = isReservationExpired(record, scope.scenarioAsOf);

  const hasEitherProposeRole =
    hasRoleInScope(scope, ["FACILITY_MANAGER", "INVENTORY_OFFICER"], donorId) ||
    hasRoleInScope(
      scope,
      ["FACILITY_MANAGER", "INVENTORY_OFFICER"],
      recipientId,
    );

  const canSubmit = status === "PROPOSED" && hasEitherProposeRole;
  const submitReason =
    status !== "PROPOSED"
      ? `Submit is only available while status is PROPOSED (currently ${status}).`
      : hasEitherProposeRole
        ? "Authorised to submit proposal into the pending approval queue."
        : `Requires Facility Manager or Inventory Officer scope at ${donorLabel} or ${recipientLabel}.`;

  const hasDonorApproveRole = hasRoleInScope(
    scope,
    ["FACILITY_MANAGER"],
    donorId,
  );
  const canApprove =
    status === "PENDING_APPROVAL" && !isRequester && hasDonorApproveRole;
  const canReject = canApprove;

  const approveOrRejectReason =
    status !== "PENDING_APPROVAL"
      ? `Approval and rejection require PENDING_APPROVAL status (currently ${status}).`
      : isRequester
        ? "Separation of duties: the requester cannot approve or reject their own request. A different Donor Facility Manager or Platform Admin is required."
        : hasDonorApproveRole
          ? "Authorised to approve (atomically reserve FEFO stock) or reject with mandatory reason."
          : `Requires Donor Facility Manager scope at ${donorLabel} or Platform Admin.`;

  const hasDispatchRole = hasRoleInScope(
    scope,
    ["LOGISTICS_COORDINATOR", "FACILITY_MANAGER", "INVENTORY_OFFICER"],
    donorId,
  );
  const canDispatch = status === "RESERVED" && hasDispatchRole;
  const dispatchReason =
    status !== "RESERVED"
      ? `Dispatch requires RESERVED stock allocations (currently ${status}).`
      : !hasDispatchRole
        ? `Requires Logistics Coordinator, Facility Manager, or Inventory Officer scope at donor ${donorLabel}.`
        : expired
          ? "Reservation deadline has passed. Backend will enforce 422 RESERVATION_EXPIRED unless cancelled and re-approved."
          : "Authorised to confirm dispatch handoff of reserved FEFO allocations.";

  const hasReceiveRole = hasRoleInScope(
    scope,
    ["LOGISTICS_COORDINATOR", "FACILITY_MANAGER", "INVENTORY_OFFICER"],
    recipientId,
  );
  const receiptStatus = getReceiptStatusMeta(record);
  const canReceive =
    (status === "DISPATCHED" ||
      status === "IN_TRANSIT" ||
      status === "PARTIALLY_RECEIVED") &&
    receiptStatus.remainingUnreceivedQuantity > 0 &&
    hasReceiveRole;

  const receiveReason = ![
    "DISPATCHED",
    "IN_TRANSIT",
    "PARTIALLY_RECEIVED",
  ].includes(status)
    ? `Receipt requires DISPATCHED, IN_TRANSIT, or PARTIALLY_RECEIVED status (currently ${status}).`
    : receiptStatus.remainingUnreceivedQuantity <= 0
      ? "No remaining unreceived units are open on this shipment."
      : hasReceiveRole
        ? "Authorised to confirm full or partial delivery receipt into recipient inventory."
        : `Requires Inventory Officer, Facility Manager, or Logistics Coordinator scope at recipient ${recipientLabel}.`;

  const canCancelPreDispatch = [
    "PROPOSED",
    "PENDING_APPROVAL",
    "RESERVED",
  ].includes(status);
  const inEitherFacility =
    scope.isAdmin ||
    scope.roles.includes("PLATFORM_ADMIN") ||
    scope.facilityIds.includes(donorId) ||
    scope.facilityIds.includes(recipientId);
  const hasEitherManager =
    hasRoleInScope(scope, ["FACILITY_MANAGER"], donorId) ||
    hasRoleInScope(scope, ["FACILITY_MANAGER"], recipientId);
  const canCancel =
    canCancelPreDispatch &&
    (status !== "RESERVED" && isRequester
      ? inEitherFacility
      : hasEitherManager);

  const cancelReason = !canCancelPreDispatch
    ? "Cancellation is blocked once a transfer has been dispatched."
    : canCancel
      ? status === "RESERVED"
        ? "Authorised to cancel and atomically release donor batch reservations."
        : "Authorised to cancel pre-reservation transfer proposal."
      : status === "RESERVED"
        ? `Cancelling a RESERVED transfer requires Facility Manager scope at ${donorLabel} or ${recipientLabel} (or Platform Admin).`
        : "Cancelling requires requester scope or Facility Manager scope at an involved facility.";

  const hasCloseExceptionRole =
    hasRoleInScope(
      scope,
      ["FACILITY_MANAGER", "LOGISTICS_COORDINATOR"],
      donorId,
    ) ||
    hasRoleInScope(
      scope,
      ["FACILITY_MANAGER", "LOGISTICS_COORDINATOR"],
      recipientId,
    );
  const canCloseException =
    ["DISPATCHED", "IN_TRANSIT", "PARTIALLY_RECEIVED"].includes(status) &&
    receiptStatus.remainingUnreceivedQuantity > 0 &&
    hasCloseExceptionRole;

  const closeExceptionReason = ![
    "DISPATCHED",
    "IN_TRANSIT",
    "PARTIALLY_RECEIVED",
  ].includes(status)
    ? "Exception closure applies only to in-transit or partially received shipments."
    : receiptStatus.remainingUnreceivedQuantity <= 0
      ? "No open unreceived balance remains to close as an exception."
      : hasCloseExceptionRole
        ? "Authorised to record unreceived units as transit discrepancy and close as EXCEPTION."
        : "Closing an exception requires Facility Manager or Logistics Coordinator scope at donor or recipient facility.";

  return {
    canSubmit,
    canApprove,
    canReject,
    canDispatch,
    canReceive,
    canCancel,
    canCloseException,
    isRequester,
    isReservationExpired: expired,
    reasons: {
      submit: submitReason,
      approve: approveOrRejectReason,
      reject: approveOrRejectReason,
      dispatch: dispatchReason,
      receive: receiveReason,
      cancel: cancelReason,
      closeException: closeExceptionReason,
    },
  };
}

export function getReservationStatusMeta(
  record: TransferRecordView,
  asOfIso: string,
): TransferAxisStatusMeta {
  const { transfer, lineBatches, reservationExpiresAt } = record;
  const expired = isReservationExpired(record, asOfIso);
  switch (transfer.status) {
    case "PROPOSED":
    case "PENDING_APPROVAL":
      return {
        label: "Not Yet Reserved",
        tone: "caution",
        detail:
          "Donor stock remains unreserved until Donor Facility Manager approval atomically locks FEFO batches.",
      };
    case "RESERVED":
      if (expired) {
        return {
          label: "Reservation Expired",
          tone: "critical",
          isExpired: true,
          detail: `Reservation TTL passed at ${formatUtcTimestamp(reservationExpiresAt)}. Dispatch is blocked until cancelled/released.`,
        };
      }
      return {
        label: "Active Reservation",
        tone: "surplus",
        detail: `${transfer.approvedQuantity ?? 0} ${record.medicine.unitOfMeasure} locked across ${lineBatches.length} FEFO batch(es).`,
      };
    case "DISPATCHED":
    case "IN_TRANSIT":
    case "PARTIALLY_RECEIVED":
    case "COMPLETED":
      return {
        label: "Consumed on Dispatch",
        tone: "healthy",
        detail: `${transfer.dispatchedQuantity ?? transfer.approvedQuantity ?? 0} ${record.medicine.unitOfMeasure} released from donor reserved bucket at dispatch.`,
      };
    case "REJECTED":
      return {
        label: "Never Reserved",
        tone: "critical",
        detail: "Proposal was rejected prior to donor stock reservation.",
      };
    case "CANCELLED":
      return {
        label: lineBatches.length > 0 ? "Reservation Released" : "Cancelled",
        tone: "neutral",
        detail:
          lineBatches.length > 0
            ? "Previously reserved donor stock was released back to usable inventory."
            : "Cancelled before donor stock reservation.",
      };
    case "EXCEPTION":
      return {
        label: "Consumed · Exception",
        tone: "critical",
        detail:
          "Donor reservation was dispatched; unreceived balance closed as transit discrepancy.",
      };
  }
}

export function getDispatchStatusMeta(
  record: TransferRecordView,
): TransferAxisStatusMeta {
  const { transfer, dispatchedByName, dispatchedById } = record;
  const dispatchedQty = transfer.dispatchedQuantity ?? 0;
  const actorLabel =
    dispatchedByName ?? (dispatchedById ? dispatchedById.slice(0, 8) : null);

  switch (transfer.status) {
    case "PROPOSED":
    case "PENDING_APPROVAL":
      return {
        label: "Awaiting Approval",
        tone: "neutral",
        detail: "Cannot dispatch before donor approval & FEFO reservation.",
      };
    case "RESERVED":
      return {
        label: "Ready for Dispatch",
        tone: "surplus",
        detail: `${transfer.approvedQuantity ?? 0} ${record.medicine.unitOfMeasure} reserved and awaiting donor handoff.`,
      };
    case "DISPATCHED":
      return {
        label: "Dispatched",
        tone: "surplus",
        detail: `${dispatchedQty} ${record.medicine.unitOfMeasure} handed off${actorLabel ? ` by ${actorLabel}` : ""}.`,
      };
    case "IN_TRANSIT":
      return {
        label: "In Transit",
        tone: "warning",
        detail: `${dispatchedQty} ${record.medicine.unitOfMeasure} in transit to ${record.recipientFacility.code}.`,
      };
    case "PARTIALLY_RECEIVED":
    case "COMPLETED":
    case "EXCEPTION":
      return {
        label: "Dispatched Complete",
        tone: "healthy",
        detail: `${dispatchedQty} ${record.medicine.unitOfMeasure} dispatched from ${record.donorFacility.code}.`,
      };
    case "REJECTED":
    case "CANCELLED":
      return {
        label: "Not Dispatched",
        tone: "neutral",
        detail: `Transfer closed (${transfer.status.toLowerCase()}) prior to dispatch.`,
      };
  }
}

export function getReceiptStatusMeta(
  record: TransferRecordView,
): TransferReceiptStatusMeta {
  const { transfer, lineBatches } = record;
  const lineSummary = lineBatches.reduce(
    (acc, line) => {
      acc.good += line.receivedGoodQuantity;
      acc.damaged += line.receivedDamagedQuantity;
      acc.discrepancy += line.discrepancyQuantity;
      return acc;
    },
    { good: 0, damaged: 0, discrepancy: 0 },
  );

  const receivedGoodQuantity =
    lineBatches.length > 0 ? lineSummary.good : transfer.receivedQuantity;
  const receivedDamagedQuantity = lineSummary.damaged;
  const discrepancyQuantity = lineSummary.discrepancy;
  const dispatchedOrApprovedQuantity =
    transfer.dispatchedQuantity ?? transfer.approvedQuantity ?? 0;

  const accounted =
    receivedGoodQuantity + receivedDamagedQuantity + discrepancyQuantity;
  const remainingUnreceivedQuantity = Math.max(
    0,
    dispatchedOrApprovedQuantity - accounted,
  );
  const isPartialDelivery =
    transfer.status === "PARTIALLY_RECEIVED" ||
    (accounted > 0 && remainingUnreceivedQuantity > 0);

  if (
    transfer.status === "PROPOSED" ||
    transfer.status === "PENDING_APPROVAL" ||
    transfer.status === "RESERVED" ||
    transfer.status === "REJECTED" ||
    transfer.status === "CANCELLED"
  ) {
    return {
      label: "Not Dispatched",
      tone: "neutral",
      detail: "Receipt reconciliation opens after donor dispatch.",
      receivedGoodQuantity,
      receivedDamagedQuantity,
      discrepancyQuantity,
      dispatchedOrApprovedQuantity,
      remainingUnreceivedQuantity: 0,
      isPartialDelivery: false,
    };
  }

  if (transfer.status === "COMPLETED") {
    return {
      label: "Completed & Reconciled",
      tone: "healthy",
      detail: `${receivedGoodQuantity} good${receivedDamagedQuantity > 0 ? `, ${receivedDamagedQuantity} damaged (quarantined)` : ""} reconciled.`,
      receivedGoodQuantity,
      receivedDamagedQuantity,
      discrepancyQuantity,
      dispatchedOrApprovedQuantity,
      remainingUnreceivedQuantity,
      isPartialDelivery: false,
    };
  }

  if (transfer.status === "EXCEPTION") {
    return {
      label: "Exception Closed",
      tone: "critical",
      detail: `${receivedGoodQuantity} good, ${receivedDamagedQuantity} damaged, ${discrepancyQuantity} lost/discrepancy.`,
      receivedGoodQuantity,
      receivedDamagedQuantity,
      discrepancyQuantity,
      dispatchedOrApprovedQuantity,
      remainingUnreceivedQuantity,
      isPartialDelivery: false,
    };
  }

  if (transfer.status === "PARTIALLY_RECEIVED") {
    return {
      label: "Partially Received",
      tone: "caution",
      detail: `${receivedGoodQuantity} good${receivedDamagedQuantity > 0 ? ` + ${receivedDamagedQuantity} damaged` : ""} received; ${remainingUnreceivedQuantity} still open in transit.`,
      receivedGoodQuantity,
      receivedDamagedQuantity,
      discrepancyQuantity,
      dispatchedOrApprovedQuantity,
      remainingUnreceivedQuantity,
      isPartialDelivery: true,
    };
  }

  return {
    label: "Awaiting Receipt",
    tone: "warning",
    detail: `${dispatchedOrApprovedQuantity} ${record.medicine.unitOfMeasure} awaiting delivery confirmation at ${record.recipientFacility.code}.`,
    receivedGoodQuantity,
    receivedDamagedQuantity,
    discrepancyQuantity,
    dispatchedOrApprovedQuantity,
    remainingUnreceivedQuantity,
    isPartialDelivery,
  };
}

export function computeEtaDeadlineMarginMinutes(
  estimatedArrivalAt: string | null | undefined,
  requiredBy: string | null | undefined,
): number | null {
  if (!estimatedArrivalAt || !requiredBy) return null;
  const etaMs = Date.parse(estimatedArrivalAt);
  const reqMs = Date.parse(requiredBy);
  if (Number.isNaN(etaMs) || Number.isNaN(reqMs)) return null;
  return Math.round((reqMs - etaMs) / 60000);
}

export function formatUtcTimestamp(iso: string | null | undefined): string {
  if (!iso) return "Not Set";
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return iso;
  return `${new Date(parsed).toISOString().slice(0, 16).replace("T", " ")} UTC`;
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
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

export function formatDeadlineMargin(
  marginMinutes: number | null | undefined,
): string {
  if (marginMinutes === null || marginMinutes === undefined) return "Unknown";
  const sign = marginMinutes >= 0 ? "+" : "-";
  return `${sign}${formatMinutesDuration(Math.abs(marginMinutes))} ${marginMinutes >= 0 ? "slack" : "breach"}`;
}

const URGENCY_RANK: Record<UrgencyTier, number> = {
  CRITICAL_IMMINENT: 0,
  HIGH: 1,
  MODERATE: 2,
  LOW: 3,
};

export function sortTransfersByOperationalPriority(
  records: TransferRecordView[],
): TransferRecordView[] {
  return [...records].sort((a, b) => {
    const urgDiff = URGENCY_RANK[a.priority] - URGENCY_RANK[b.priority];
    if (urgDiff !== 0) return urgDiff;
    const reqA = a.transfer.requiredBy
      ? Date.parse(a.transfer.requiredBy)
      : Number.MAX_SAFE_INTEGER;
    const reqB = b.transfer.requiredBy
      ? Date.parse(b.transfer.requiredBy)
      : Number.MAX_SAFE_INTEGER;
    if (reqA !== reqB) return reqA - reqB;
    return (
      b.createdAt.localeCompare(a.createdAt) ||
      a.transfer.code.localeCompare(b.transfer.code)
    );
  });
}

export function matchesTransferQueueTab(
  status: TransferStatus,
  tab: TransferQueueTab,
): boolean {
  switch (tab) {
    case "ALL":
      return true;
    case "PENDING_APPROVAL":
      return status === "PENDING_APPROVAL" || status === "PROPOSED";
    case "RESERVED":
      return status === "RESERVED";
    case "IN_TRANSIT":
      return status === "DISPATCHED" || status === "IN_TRANSIT";
    case "PARTIALLY_RECEIVED":
      return status === "PARTIALLY_RECEIVED";
    case "COMPLETED":
      return status === "COMPLETED";
    case "CLOSED_OR_REJECTED":
      return (
        status === "REJECTED" ||
        status === "CANCELLED" ||
        status === "EXCEPTION"
      );
  }
}

export function matchesApprovalQueueTab(
  status: TransferStatus,
  tab: ApprovalQueueTab,
): boolean {
  switch (tab) {
    case "PENDING_APPROVAL":
      return status === "PENDING_APPROVAL";
    case "PROPOSED":
      return status === "PROPOSED";
    case "REJECTED":
      return status === "REJECTED";
    case "DECISION_HISTORY":
      return (
        status === "RESERVED" ||
        status === "DISPATCHED" ||
        status === "IN_TRANSIT" ||
        status === "PARTIALLY_RECEIVED" ||
        status === "COMPLETED" ||
        status === "REJECTED" ||
        status === "CANCELLED" ||
        status === "EXCEPTION"
      );
  }
}

export function filterTransfers(
  records: TransferRecordView[],
  filters: TransferFilterState,
): TransferRecordView[] {
  const query = filters.searchQuery.trim().toLowerCase();

  return records.filter((record) => {
    const {
      transfer,
      donorFacility,
      recipientFacility,
      medicine,
      lineBatches,
    } = record;

    if (!matchesTransferQueueTab(transfer.status, filters.tab)) {
      return false;
    }

    if (filters.priority !== "ALL" && record.priority !== filters.priority) {
      return false;
    }

    if (filters.facilityId) {
      const isDonor = transfer.donorFacilityId === filters.facilityId;
      const isRecipient = transfer.recipientFacilityId === filters.facilityId;
      if (filters.facilityRole === "DONOR" && !isDonor) return false;
      if (filters.facilityRole === "RECIPIENT" && !isRecipient) return false;
      if (filters.facilityRole === "ALL" && !isDonor && !isRecipient)
        return false;
    }

    if (query) {
      const haystack = [
        transfer.code,
        transfer.id,
        record.recommendationId ?? "",
        record.recommendationSummary?.code ?? "",
        donorFacility.code,
        donorFacility.name,
        recipientFacility.code,
        recipientFacility.name,
        medicine.canonicalCode,
        medicine.displayName,
        medicine.genericName,
        record.rejectionReason ?? "",
        ...lineBatches.map((b) => b.batchNumberSnapshot),
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(query)) return false;
    }

    return true;
  });
}

export function getTransferQueueTabCounts(
  records: TransferRecordView[],
): Record<TransferQueueTab, number> {
  return {
    ALL: records.length,
    PENDING_APPROVAL: records.filter((r) =>
      matchesTransferQueueTab(r.transfer.status, "PENDING_APPROVAL"),
    ).length,
    RESERVED: records.filter((r) =>
      matchesTransferQueueTab(r.transfer.status, "RESERVED"),
    ).length,
    IN_TRANSIT: records.filter((r) =>
      matchesTransferQueueTab(r.transfer.status, "IN_TRANSIT"),
    ).length,
    PARTIALLY_RECEIVED: records.filter((r) =>
      matchesTransferQueueTab(r.transfer.status, "PARTIALLY_RECEIVED"),
    ).length,
    COMPLETED: records.filter((r) =>
      matchesTransferQueueTab(r.transfer.status, "COMPLETED"),
    ).length,
    CLOSED_OR_REJECTED: records.filter((r) =>
      matchesTransferQueueTab(r.transfer.status, "CLOSED_OR_REJECTED"),
    ).length,
  };
}

export function getApprovalQueueTabCounts(
  records: TransferRecordView[],
): Record<ApprovalQueueTab, number> {
  return {
    PENDING_APPROVAL: records.filter((r) =>
      matchesApprovalQueueTab(r.transfer.status, "PENDING_APPROVAL"),
    ).length,
    PROPOSED: records.filter((r) =>
      matchesApprovalQueueTab(r.transfer.status, "PROPOSED"),
    ).length,
    DECISION_HISTORY: records.filter((r) =>
      matchesApprovalQueueTab(r.transfer.status, "DECISION_HISTORY"),
    ).length,
    REJECTED: records.filter((r) =>
      matchesApprovalQueueTab(r.transfer.status, "REJECTED"),
    ).length,
  };
}

export function parseTransferQueueTab(raw: string | null): TransferQueueTab {
  if (
    raw === "ALL" ||
    raw === "PENDING_APPROVAL" ||
    raw === "RESERVED" ||
    raw === "IN_TRANSIT" ||
    raw === "PARTIALLY_RECEIVED" ||
    raw === "COMPLETED" ||
    raw === "CLOSED_OR_REJECTED"
  ) {
    return raw;
  }
  return "ALL";
}

export function parseApprovalQueueTab(raw: string | null): ApprovalQueueTab {
  if (
    raw === "PENDING_APPROVAL" ||
    raw === "PROPOSED" ||
    raw === "DECISION_HISTORY" ||
    raw === "REJECTED"
  ) {
    return raw;
  }
  return "PENDING_APPROVAL";
}

export function parseTransferUrgencyParam(
  raw: string | null,
): UrgencyTier | "ALL" {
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
