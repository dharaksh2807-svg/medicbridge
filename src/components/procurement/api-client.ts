import type { Paginated } from "@/contracts/common";
import type {
  FacilityDTO,
  MedicineDTO,
  ProcurementRecommendationDTO,
} from "@/contracts/dto";
import type { PurchaseOrderDTO, SupplierDTO } from "@/contracts/core";
import type { StockoutRiskItem } from "@/contracts/intelligence";
import {
  buildScopedProcurementDetailFallback,
  buildScopedProcurementFallback,
  MOCK_FACILITIES_BY_CODE,
  MOCK_MEDICINES_BY_CODE,
  MOCK_PROCUREMENT_RECORDS,
  MOCK_SUPPLIERS_BY_CODE,
  PROCUREMENT_SCENARIO_AS_OF,
} from "./mock-procurement-fixtures";
import type {
  InboundOrderReference,
  InboundTransferReference,
  ProcurementActorScope,
  ProcurementDetailResolution,
  ProcurementFilterState,
  ProcurementOrderStage,
  ProcurementRecommendationRecord,
  ProcurementRecommendationsPayload,
  PurchaseOrderFilterState,
  PurchaseOrderViewRecord,
  SupplierOfferOption,
  UnconfirmedPipelineReference,
} from "./types";

export class ProcurementApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly requestId?: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "ProcurementApiError";
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : {};
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function asNullableString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function asNumber(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function asNullableNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export async function isUnmountedEndpointResponse(
  response: Response,
): Promise<boolean> {
  if (response.status === 405 || response.status === 501) return true;
  if (response.status !== 404) return false;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return true;
  const cloned = response.clone();
  const payload = await cloned.json().catch(() => null);
  const errorObj = asRecord(asRecord(payload).error);
  return typeof errorObj.code !== "string";
}

async function parseErrorResponse(
  response: Response,
): Promise<ProcurementApiError> {
  const rawJson: unknown = await response.json().catch(() => null);
  const errorObj = asRecord(asRecord(rawJson).error);

  const code =
    asNullableString(errorObj.code) ??
    (response.status === 401
      ? "UNAUTHENTICATED"
      : response.status === 403
        ? "FORBIDDEN"
        : response.status === 404
          ? "NOT_FOUND"
          : response.status === 409
            ? "CONFLICT"
            : response.status === 422
              ? "VALIDATION_ERROR"
              : "INTERNAL_ERROR");

  const message =
    asNullableString(errorObj.message) ??
    (response.status === 401
      ? "Authentication required."
      : response.status === 403
        ? "Access restricted for this facility or role."
        : response.status === 404
          ? "Requested procurement record was not found."
          : `Request failed with status ${response.status}.`);

  return new ProcurementApiError(
    response.status,
    code,
    message,
    asNullableString(errorObj.requestId) ?? undefined,
    errorObj.details,
  );
}

export function createProcurementIdempotencyKey(prefix = "po"): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

// ---------------------------------------------------------------------------
// RBAC Helpers (mirroring src/server/permissions/policy.ts; UI advisory only)
// ---------------------------------------------------------------------------

export function canActorGenerateRecommendations(
  scope: ProcurementActorScope,
  facilityId?: string | null,
): boolean {
  if (scope.isAdmin) return true;
  const hasOperationalRole =
    scope.roles.includes("PROCUREMENT_OFFICER") ||
    scope.roles.includes("FACILITY_MANAGER") ||
    scope.roles.includes("INVENTORY_OFFICER");
  if (!hasOperationalRole) return false;
  if (facilityId) return scope.facilityIds.includes(facilityId);
  return scope.facilityIds.length > 0;
}

export function canActorCreateOrSubmitPO(
  scope: ProcurementActorScope,
  facilityId: string,
): boolean {
  if (scope.isAdmin) return true;
  return (
    scope.roles.includes("PROCUREMENT_OFFICER") &&
    scope.facilityIds.includes(facilityId)
  );
}

export function canActorModifyProposedQuantity(
  scope: ProcurementActorScope,
  facilityId: string,
): boolean {
  return canActorCreateOrSubmitPO(scope, facilityId);
}

/**
 * Mirrors `requirePurchaseOrderPermission(actor, "approve", facilityId, createdById)`:
 * requires different actor (`createdById !== actor.id`) AND scoped
 * `FACILITY_MANAGER`, `PROCUREMENT_OFFICER`, or `PLATFORM_ADMIN`.
 */
export function canActorApprovePO(
  scope: ProcurementActorScope,
  facilityId: string,
  createdById?: string | null,
): boolean {
  if (!createdById || createdById === scope.userId) return false;
  if (scope.isAdmin) return true;
  const hasApproverRole =
    scope.roles.includes("FACILITY_MANAGER") ||
    scope.roles.includes("PROCUREMENT_OFFICER");
  return hasApproverRole && scope.facilityIds.includes(facilityId);
}

export function canActorRejectPO(
  scope: ProcurementActorScope,
  facilityId: string,
  createdById?: string | null,
): boolean {
  return canActorApprovePO(scope, facilityId, createdById);
}

/**
 * Mirrors `requirePurchaseOrderPermission(actor, "receive", facilityId)`:
 * requires scoped `INVENTORY_OFFICER`, `FACILITY_MANAGER`, or `PLATFORM_ADMIN`.
 * `PROCUREMENT_OFFICER` cannot receive inventory directly.
 */
export function canActorReceivePO(
  scope: ProcurementActorScope,
  facilityId: string,
): boolean {
  if (scope.isAdmin) return true;
  const hasReceiverRole =
    scope.roles.includes("INVENTORY_OFFICER") ||
    scope.roles.includes("FACILITY_MANAGER");
  return hasReceiverRole && scope.facilityIds.includes(facilityId);
}

// ---------------------------------------------------------------------------
// Order Stage Mapping & Supplier Offer Constraints
// ---------------------------------------------------------------------------

export function mapPoStatusToStage(
  status: PurchaseOrderDTO["status"],
): ProcurementOrderStage {
  switch (status) {
    case "DRAFT":
    case "SUBMITTED":
      return "PROPOSED";
    case "APPROVED":
      return "APPROVED";
    case "ORDERED":
      return "DISPATCHED";
    case "RECEIVED":
      return "RECEIVED";
  }
}

export function isPurchaseOrderConfirmedInbound(
  status: PurchaseOrderDTO["status"],
): boolean {
  return status === "APPROVED" || status === "ORDERED";
}

export function buildSupplierOptionsForMedicine(
  medicineId: string,
  suppliers: SupplierDTO[],
  preferredSupplierId: string | null,
): SupplierOfferOption[] {
  const options: SupplierOfferOption[] = [];
  for (const sup of suppliers) {
    if (sup.status !== "ACTIVE") continue;
    const offer = sup.medicines.find((m) => m.medicineId === medicineId);
    if (!offer) continue;
    const contact = asRecord(sup.contactMetadata);
    options.push({
      supplierId: sup.id,
      supplierCode: sup.code,
      supplierName: sup.name,
      tier: asNullableString(contact.tier) ?? undefined,
      status: sup.status,
      leadTimeDays: offer.leadTimeDays,
      minimumOrderQuantity: offer.minimumOrderQuantity,
      packSize: offer.packSize,
      unitCostMinor: offer.unitCostMinor,
      currency: offer.currency,
      isRecommendedDefault: preferredSupplierId === sup.id,
    });
  }
  return options.sort((a, b) => {
    if (a.isRecommendedDefault && !b.isRecommendedDefault) return -1;
    if (!a.isRecommendedDefault && b.isRecommendedDefault) return 1;
    return a.leadTimeDays - b.leadTimeDays || a.unitCostMinor - b.unitCostMinor;
  });
}

export function validateOrderQuantityAgainstOffer(
  quantity: number,
  offer?: Pick<SupplierOfferOption, "minimumOrderQuantity" | "packSize"> | null,
): { valid: boolean; error: string | null } {
  if (!Number.isInteger(quantity) || quantity <= 0) {
    return { valid: false, error: "Order quantity must be a positive whole number." };
  }
  if (quantity > 2147483647) {
    return { valid: false, error: "Order quantity exceeds integer bounds." };
  }
  if (!offer) return { valid: true, error: null };
  if (quantity < offer.minimumOrderQuantity) {
    return {
      valid: false,
      error: `Quantity must meet supplier minimum order quantity (MOQ ${offer.minimumOrderQuantity}).`,
    };
  }
  if (quantity % offer.packSize !== 0) {
    return {
      valid: false,
      error: `Quantity must be a multiple of supplier pack size (${offer.packSize}).`,
    };
  }
  return { valid: true, error: null };
}

// ---------------------------------------------------------------------------
// Catalogue & Stock Context Fetchers
// ---------------------------------------------------------------------------

async function fetchPaginatedAll<T>(
  path: string,
  fetchFn: typeof fetch,
): Promise<T[]> {
  const response = await fetchFn(path, {
    method: "GET",
    headers: { Accept: "application/json" },
    cache: "no-store",
  });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw await parseErrorResponse(response);
    }
    return [];
  }
  const json = (await response.json()) as Partial<Paginated<T>>;
  return Array.isArray(json.data) ? json.data : [];
}

export async function fetchProcurementCatalogue(
  fetchImpl?: typeof fetch,
): Promise<{
  facilities: FacilityDTO[];
  medicines: MedicineDTO[];
  suppliers: SupplierDTO[];
}> {
  const fetchFn = fetchImpl ?? fetch;
  const [facilities, medicines, suppliers] = await Promise.all([
    fetchPaginatedAll<FacilityDTO>("/api/v1/facilities?pageSize=100", fetchFn),
    fetchPaginatedAll<MedicineDTO>("/api/v1/medicines?pageSize=100", fetchFn),
    fetchPaginatedAll<SupplierDTO>("/api/v1/suppliers?pageSize=100", fetchFn),
  ]);
  return { facilities, medicines, suppliers };
}

async function fetchStockoutContextMap(
  fetchFn: typeof fetch,
  facilityId?: string | null,
): Promise<Map<string, StockoutRiskItem>> {
  const qs = facilityId ? `?facilityId=${encodeURIComponent(facilityId)}` : "";
  const response = await fetchFn(`/api/v1/intelligence/stockout${qs}`, {
    method: "GET",
    headers: { Accept: "application/json" },
    cache: "no-store",
  });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw await parseErrorResponse(response);
    }
    return new Map();
  }
  const json = (await response.json()) as { data?: StockoutRiskItem[] };
  const map = new Map<string, StockoutRiskItem>();
  for (const item of json.data ?? []) {
    map.set(`${item.facility.id}:${item.medicine.id}`, item);
  }
  return map;
}

function findFallbackFacility(
  facilityId: string,
  facilities?: FacilityDTO[],
): FacilityDTO {
  return (
    facilities?.find((f) => f.id === facilityId) ??
    Object.values(MOCK_FACILITIES_BY_CODE).find((f) => f.id === facilityId) ?? {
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
    }
  );
}

function findFallbackMedicine(
  medicineId: string,
  medicines?: MedicineDTO[],
): MedicineDTO {
  return (
    medicines?.find((m) => m.id === medicineId) ??
    Object.values(MOCK_MEDICINES_BY_CODE).find((m) => m.id === medicineId) ?? {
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
    }
  );
}

/**
 * Maps a raw `ProcurementRecommendationDTO` (or enriched backend payload) into
 * `ProcurementRecommendationRecord` without performing procurement calculations
 * in the frontend. Any omitted calculation metric remains `null`.
 */
export function normalizeProcurementRecommendation(
  raw: unknown,
  context?: {
    facilities?: FacilityDTO[];
    medicines?: MedicineDTO[];
    suppliers?: SupplierDTO[];
    stockoutMap?: Map<string, StockoutRiskItem>;
    asOf?: string;
  },
): ProcurementRecommendationRecord {
  const obj = asRecord(raw);
  const dtoSource = obj.recommendation ? asRecord(obj.recommendation) : obj;
  const recommendation: ProcurementRecommendationDTO = {
    facilityId: asString(dtoSource.facilityId),
    medicineId: asString(dtoSource.medicineId),
    usableAvailableQuantity: asNumber(dtoSource.usableAvailableQuantity, 0),
    projectedDemandDuringLeadTime: asNumber(
      dtoSource.projectedDemandDuringLeadTime,
      0,
    ),
    confirmedInboundQuantity: asNumber(dtoSource.confirmedInboundQuantity, 0),
    safetyStockQuantity: asNumber(dtoSource.safetyStockQuantity, 0),
    suggestedOrderQuantity: asNumber(dtoSource.suggestedOrderQuantity, 0),
    supplierId: asNullableString(dtoSource.supplierId),
    estimatedCostMinor: asNullableNumber(dtoSource.estimatedCostMinor),
    currency: asNullableString(dtoSource.currency),
    reasonCodes: Array.isArray(dtoSource.reasonCodes)
      ? dtoSource.reasonCodes.filter((c): c is string => typeof c === "string")
      : [],
  };

  const facility =
    (obj.facility as FacilityDTO | undefined) ??
    findFallbackFacility(recommendation.facilityId, context?.facilities);
  const medicine =
    (obj.medicine as MedicineDTO | undefined) ??
    findFallbackMedicine(recommendation.medicineId, context?.medicines);

  const pairKey = `${recommendation.facilityId}:${recommendation.medicineId}`;
  const matchedFixture = MOCK_PROCUREMENT_RECORDS.find(
    (m) =>
      m.facility.id === recommendation.facilityId &&
      m.medicine.id === recommendation.medicineId,
  );
  const stockoutItem = context?.stockoutMap?.get(pairKey);

  const supplierOptionsFromPayload = Array.isArray(obj.supplierOptions)
    ? (obj.supplierOptions as SupplierOfferOption[])
    : null;
  const supplierOptions =
    supplierOptionsFromPayload && supplierOptionsFromPayload.length > 0
      ? supplierOptionsFromPayload
      : buildSupplierOptionsForMedicine(
          recommendation.medicineId,
          context?.suppliers ?? [],
          recommendation.supplierId,
        );

  const activeSupplier = supplierOptions.find(
    (o) => o.supplierId === recommendation.supplierId,
  ) ?? supplierOptions[0] ?? null;

  // Segregate confirmed incoming orders vs approved incoming transfers ONLY
  // from explicit server enrichment or server-classified StockoutRiskItem.
  // Never count unapproved transfers or draft/submitted POs as confirmed supply.
  const rawConfirmedOrders = Array.isArray(obj.confirmedIncomingOrders)
    ? (obj.confirmedIncomingOrders as InboundOrderReference[])
    : stockoutItem
      ? stockoutItem.confirmedInboundSupply
          .filter((i) => i.sourceType === "PURCHASE_ORDER")
          .map((i) => ({
            id: i.id,
            referenceCode: i.referenceCode,
            status: (i.status === "ORDERED" ? "ORDERED" : "APPROVED") as
              | "APPROVED"
              | "ORDERED",
            quantityRemaining: i.quantityRemaining,
            expectedArrivalAt: i.expectedArrivalAt,
            supplierName: i.originLabel,
          }))
      : [];

  const rawApprovedTransfers = Array.isArray(obj.approvedIncomingTransfers)
    ? (obj.approvedIncomingTransfers as InboundTransferReference[])
    : stockoutItem
      ? stockoutItem.confirmedInboundSupply
          .filter((i) => i.sourceType === "TRANSFER")
          .map((i) => ({
            id: i.id,
            referenceCode: i.referenceCode,
            status: i.status as InboundTransferReference["status"],
            quantityRemaining: i.quantityRemaining,
            expectedArrivalAt: i.expectedArrivalAt,
            originLabel: i.originLabel,
          }))
      : [];

  const rawUnapprovedTransfers: UnconfirmedPipelineReference[] = Array.isArray(
    obj.unapprovedTransfers,
  )
    ? (obj.unapprovedTransfers as UnconfirmedPipelineReference[])
    : stockoutItem
      ? stockoutItem.unconfirmedSupply
          .filter((u) => u.sourceType === "TRANSFER")
          .map((u) => ({
            id: u.id,
            referenceCode: u.referenceCode,
            sourceType: "TRANSFER" as const,
            status: u.status as "PROPOSED" | "PENDING_APPROVAL",
            quantity: u.quantity,
            note: u.note,
          }))
      : [];

  const rawUnapprovedOrders: UnconfirmedPipelineReference[] = Array.isArray(
    obj.unapprovedOrders,
  )
    ? (obj.unapprovedOrders as UnconfirmedPipelineReference[])
    : stockoutItem
      ? stockoutItem.unconfirmedSupply
          .filter((u) => u.sourceType === "PURCHASE_ORDER")
          .map((u) => ({
            id: u.id,
            referenceCode: u.referenceCode,
            sourceType: "PURCHASE_ORDER" as const,
            status: u.status as "DRAFT" | "SUBMITTED",
            quantity: u.quantity,
            note: u.note,
          }))
      : [];

  const confirmedIncomingOrdersQuantity =
    asNullableNumber(obj.confirmedIncomingOrdersQuantity) ??
    rawConfirmedOrders.reduce((sum, item) => sum + item.quantityRemaining, 0);
  const approvedIncomingTransfersQuantity =
    asNullableNumber(obj.approvedIncomingTransfersQuantity) ??
    rawApprovedTransfers.reduce((sum, item) => sum + item.quantityRemaining, 0);
  const unapprovedTransfersQuantity =
    asNullableNumber(obj.unapprovedTransfersQuantity) ??
    rawUnapprovedTransfers.reduce((sum, item) => sum + item.quantity, 0);
  const unapprovedOrdersQuantity =
    asNullableNumber(obj.unapprovedOrdersQuantity) ??
    rawUnapprovedOrders.reduce((sum, item) => sum + item.quantity, 0);

  const id =
    asNullableString(obj.id) ??
    matchedFixture?.id ??
    `${recommendation.facilityId}:${recommendation.medicineId}`;
  const code =
    asNullableString(obj.code) ??
    `PROC-${facility.code.replace("DEMO-", "")}-${medicine.canonicalCode.replace("SYN-MED-", "M").replace("DEMO-", "DX")}`;

  const rawExplanation = asRecord(obj.explanation);
  const asOf =
    asNullableString(obj.asOf) ??
    context?.asOf ??
    stockoutItem?.asOf ??
    PROCUREMENT_SCENARIO_AS_OF;

  return {
    id,
    code,
    facility,
    medicine,
    recommendation,
    averageDailyUsage:
      asNullableNumber(obj.averageDailyUsage) ??
      stockoutItem?.averageDailyUsageDisplay ??
      null,
    dataQuality:
      obj.dataQuality === "SUFFICIENT" ||
      obj.dataQuality === "LIMITED" ||
      obj.dataQuality === "INSUFFICIENT"
        ? obj.dataQuality
        : stockoutItem?.forecast.dataQuality ?? "INSUFFICIENT",
    daysOfSupply:
      asNullableNumber(obj.daysOfSupply) ??
      stockoutItem?.forecast.daysOfSupply ??
      null,
    projectedStockAtLeadTime: asNullableNumber(obj.projectedStockAtLeadTime),
    projectedStockoutAt:
      asNullableString(obj.projectedStockoutAt) ??
      stockoutItem?.forecast.projectedStockoutAt ??
      null,
    safetyStockBreachAt:
      asNullableString(obj.safetyStockBreachAt) ??
      stockoutItem?.forecast.safetyStockBreachAt ??
      null,
    suggestedProcurementDate: asNullableString(obj.suggestedProcurementDate),
    targetStockQuantity: asNullableNumber(obj.targetStockQuantity),
    netNeedQuantity: asNullableNumber(obj.netNeedQuantity),
    confirmedIncomingOrdersQuantity,
    approvedIncomingTransfersQuantity,
    confirmedIncomingOrders: rawConfirmedOrders,
    approvedIncomingTransfers: rawApprovedTransfers,
    unapprovedTransfersQuantity,
    unapprovedTransfers: rawUnapprovedTransfers,
    unapprovedOrdersQuantity,
    unapprovedOrders: rawUnapprovedOrders,
    supplierLeadTimeDays:
      asNullableNumber(obj.supplierLeadTimeDays) ??
      activeSupplier?.leadTimeDays ??
      null,
    supplierOptions,
    reviewStatus:
      obj.reviewStatus === "DRAFTED" ||
      obj.reviewStatus === "SUBMITTED" ||
      obj.reviewStatus === "ORDERED" ||
      obj.reviewStatus === "DISMISSED"
        ? obj.reviewStatus
        : "RECOMMENDED",
    linkedPurchaseOrderId: asNullableString(obj.linkedPurchaseOrderId),
    explanation: {
      provider:
        rawExplanation.provider === "AI_GROUNDED" ||
        rawExplanation.provider === "UNAVAILABLE"
          ? rawExplanation.provider
          : "DETERMINISTIC_TEMPLATE",
      text: asString(
        rawExplanation.text,
        `Backend procurement assessment for ${facility.code} on ${medicine.displayName}: ${recommendation.usableAvailableQuantity} usable units on hand, ${recommendation.confirmedInboundQuantity} confirmed inbound units, ${recommendation.safetyStockQuantity} safety stock floor, suggested order ${recommendation.suggestedOrderQuantity} ${medicine.unitOfMeasure}.`,
      ),
      facts:
        Object.keys(asRecord(rawExplanation.facts)).length > 0
          ? (asRecord(rawExplanation.facts) as Record<
              string,
              string | number | boolean | null
            >)
          : {
              facilityCode: facility.code,
              medicineCode: medicine.canonicalCode,
              usableAvailableQuantity: recommendation.usableAvailableQuantity,
              confirmedInboundQuantity: recommendation.confirmedInboundQuantity,
              safetyStockQuantity: recommendation.safetyStockQuantity,
              suggestedOrderQuantity: recommendation.suggestedOrderQuantity,
              unapprovedTransfersExcluded: unapprovedTransfersQuantity,
            },
      generatedAt: asString(rawExplanation.generatedAt, asOf),
    },
    asOf,
    provenance: "ESTIMATED",
    dataSource: "api",
  };
}

export async function fetchProcurementRecommendations(params: {
  scope: ProcurementActorScope;
  facilityId?: string | null;
  allowPreviewFallback?: boolean;
  fetchImpl?: typeof fetch;
}): Promise<ProcurementRecommendationsPayload> {
  const fetchFn = params.fetchImpl ?? fetch;
  const allowFallback = params.allowPreviewFallback ?? true;
  const qs = params.facilityId
    ? `?facilityId=${encodeURIComponent(params.facilityId)}`
    : "";

  const response = await fetchFn(`/api/v1/procurement/recommendations${qs}`, {
    method: "GET",
    headers: { Accept: "application/json" },
    cache: "no-store",
  });

  if (allowFallback && (await isUnmountedEndpointResponse(response))) {
    return buildScopedProcurementFallback(params.scope, params.facilityId);
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  const json = (await response.json()) as { data?: unknown };
  const envelope = asRecord(json.data);
  const rawList = Array.isArray(json.data)
    ? json.data
    : Array.isArray(envelope.recommendations)
      ? envelope.recommendations
      : Array.isArray(envelope.items)
        ? envelope.items
        : [];

  const [catalogue, stockoutMap] = await Promise.all([
    fetchProcurementCatalogue(fetchFn),
    fetchStockoutContextMap(fetchFn, params.facilityId),
  ]);

  const asOf = asString(
    envelope.asOf,
    params.scope.scenarioAsOf || PROCUREMENT_SCENARIO_AS_OF,
  );
  const recommendations = rawList.map((raw) =>
    normalizeProcurementRecommendation(raw, {
      ...catalogue,
      stockoutMap,
      asOf,
    }),
  );

  return {
    asOf,
    currency: asString(envelope.currency, "INR"),
    recommendations,
    dataSource: "api",
  };
}

export async function generateProcurementRecommendations(params: {
  scope: ProcurementActorScope;
  facilityId: string;
  medicineIds?: string[];
  allowPreviewFallback?: boolean;
  fetchImpl?: typeof fetch;
}): Promise<ProcurementRecommendationsPayload> {
  const fetchFn = params.fetchImpl ?? fetch;
  const allowFallback = params.allowPreviewFallback ?? true;
  const response = await fetchFn("/api/v1/procurement/recommendations/generate", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      facilityId: params.facilityId,
      ...(params.medicineIds?.length ? { medicineIds: params.medicineIds } : {}),
    }),
  });

  if (allowFallback && (await isUnmountedEndpointResponse(response))) {
    const preview = buildScopedProcurementFallback(
      params.scope,
      params.facilityId,
    );
    return {
      ...preview,
      endpointStatusNote:
        "POST /api/v1/procurement/recommendations/generate is awaiting Phase 4 backend mount. Showing static scoped ProcurementRecommendationDTO previews.",
    };
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  const json = (await response.json()) as { data?: unknown };
  const envelope = asRecord(json.data);
  const rawList = Array.isArray(json.data)
    ? json.data
    : Array.isArray(envelope.recommendations)
      ? envelope.recommendations
      : Array.isArray(envelope.items)
        ? envelope.items
        : envelope.facilityId
          ? [envelope]
          : [];

  const [catalogue, stockoutMap] = await Promise.all([
    fetchProcurementCatalogue(fetchFn),
    fetchStockoutContextMap(fetchFn, params.facilityId),
  ]);

  const asOf = asString(
    envelope.asOf,
    params.scope.scenarioAsOf || PROCUREMENT_SCENARIO_AS_OF,
  );
  return {
    asOf,
    currency: asString(envelope.currency, "INR"),
    recommendations: rawList.map((raw) =>
      normalizeProcurementRecommendation(raw, {
        ...catalogue,
        stockoutMap,
        asOf,
      }),
    ),
    dataSource: "api",
  };
}

// ---------------------------------------------------------------------------
// Live Purchase Order API Integration
// ---------------------------------------------------------------------------

export function toPurchaseOrderView(
  order: PurchaseOrderDTO,
  context?: {
    facilities?: FacilityDTO[];
    medicines?: MedicineDTO[];
    suppliers?: SupplierDTO[];
  },
): PurchaseOrderViewRecord {
  const facility =
    context?.facilities?.find((f) => f.id === order.facilityId) ??
    Object.values(MOCK_FACILITIES_BY_CODE).find(
      (f) => f.id === order.facilityId,
    ) ??
    null;
  const supplier =
    context?.suppliers?.find((s) => s.id === order.supplierId) ??
    Object.values(MOCK_SUPPLIERS_BY_CODE).find(
      (s) => s.id === order.supplierId,
    ) ??
    null;

  const lines = order.lines.map((line) => ({
    ...line,
    medicine:
      context?.medicines?.find((m) => m.id === line.medicineId) ??
      Object.values(MOCK_MEDICINES_BY_CODE).find(
        (m) => m.id === line.medicineId,
      ) ??
      null,
    remainingQuantity: Math.max(0, line.quantityOrdered - line.quantityReceived),
    lineSubtotalMinor: line.quantityOrdered * line.unitCostMinor,
  }));

  return {
    order,
    code: `PO-${order.id.slice(0, 8).toUpperCase()}`,
    stage: mapPoStatusToStage(order.status),
    isConfirmedInbound: isPurchaseOrderConfirmedInbound(order.status),
    facility,
    supplier,
    totalOrdered: lines.reduce((sum, l) => sum + l.quantityOrdered, 0),
    totalReceived: lines.reduce((sum, l) => sum + l.quantityReceived, 0),
    totalRemaining: lines.reduce((sum, l) => sum + l.remainingQuantity, 0),
    lines,
  };
}

export async function fetchPurchaseOrders(params: {
  facilityId?: string | null;
  supplierId?: string | null;
  status?: PurchaseOrderDTO["status"] | "ALL";
  q?: string;
  page?: number;
  pageSize?: number;
  catalogue?: {
    facilities: FacilityDTO[];
    medicines: MedicineDTO[];
    suppliers: SupplierDTO[];
  };
  fetchImpl?: typeof fetch;
}): Promise<{
  orders: PurchaseOrderViewRecord[];
  pagination: { page: number; pageSize: number; total: number };
}> {
  const fetchFn = params.fetchImpl ?? fetch;
  const qs = new URLSearchParams();
  if (params.facilityId) qs.set("facilityId", params.facilityId);
  if (params.supplierId) qs.set("supplierId", params.supplierId);
  if (params.status && params.status !== "ALL") qs.set("status", params.status);
  if (params.q && params.q.trim()) qs.set("q", params.q.trim());
  qs.set("page", String(params.page ?? 1));
  qs.set("pageSize", String(params.pageSize ?? 50));

  const [poRes, catalogue] = await Promise.all([
    fetchFn(`/api/v1/purchase-orders?${qs.toString()}`, {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
    }),
    params.catalogue
      ? Promise.resolve(params.catalogue)
      : fetchProcurementCatalogue(fetchFn),
  ]);

  if (!poRes.ok) {
    throw await parseErrorResponse(poRes);
  }

  const json = (await poRes.json()) as Paginated<PurchaseOrderDTO>;
  return {
    orders: (json.data ?? []).map((po) => toPurchaseOrderView(po, catalogue)),
    pagination: json.pagination ?? { page: 1, pageSize: 50, total: 0 },
  };
}

export async function fetchProcurementDetail(params: {
  id: string;
  scope: ProcurementActorScope;
  preferredKind?: "recommendation" | "po";
  allowPreviewFallback?: boolean;
  fetchImpl?: typeof fetch;
}): Promise<ProcurementDetailResolution> {
  const fetchFn = params.fetchImpl ?? fetch;
  const allowFallback = params.allowPreviewFallback ?? true;

  if (params.preferredKind === "recommendation") {
    const recResDirect = await fetchFn(
      `/api/v1/procurement/recommendations/${encodeURIComponent(params.id)}`,
      {
        method: "GET",
        headers: { Accept: "application/json" },
        cache: "no-store",
      },
    );
    if (
      recResDirect.status === 401 ||
      recResDirect.status === 403 ||
      recResDirect.status >= 500
    ) {
      throw await parseErrorResponse(recResDirect);
    }
    if (recResDirect.ok) {
      const json = (await recResDirect.json()) as { data?: unknown };
      const [catalogue, stockoutMap] = await Promise.all([
        fetchProcurementCatalogue(fetchFn),
        fetchStockoutContextMap(fetchFn),
      ]);
      const record = normalizeProcurementRecommendation(json.data, {
        ...catalogue,
        stockoutMap,
        asOf: params.scope.scenarioAsOf,
      });
      return {
        kind: "recommendation",
        recommendation: record,
        asOf: record.asOf,
        dataSource: "api",
      };
    }
  }

  // 1. Try live Purchase Order endpoint first (unless preferredKind === "recommendation" already handled it)
  const poRes = await fetchFn(
    `/api/v1/purchase-orders/${encodeURIComponent(params.id)}`,
    {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
    },
  );

  if (poRes.status === 401 || poRes.status === 403 || poRes.status >= 500) {
    throw await parseErrorResponse(poRes);
  }

  if (poRes.ok) {
    const json = (await poRes.json()) as { data: PurchaseOrderDTO };
    const po = json.data;
    const [catalogue, stockoutMap] = await Promise.all([
      fetchProcurementCatalogue(fetchFn),
      fetchStockoutContextMap(fetchFn, po.facilityId),
    ]);
    const view = toPurchaseOrderView(po, catalogue);
    const primaryMedId = po.lines[0]?.medicineId;
    const stockItem = primaryMedId
      ? stockoutMap.get(`${po.facilityId}:${primaryMedId}`)
      : undefined;

    const confirmedOrdersQty = stockItem
      ? stockItem.confirmedInboundSupply
          .filter((i) => i.sourceType === "PURCHASE_ORDER")
          .reduce((s, i) => s + i.quantityRemaining, 0)
      : 0;
    const approvedTransfersQty = stockItem
      ? stockItem.confirmedInboundSupply
          .filter((i) => i.sourceType === "TRANSFER")
          .reduce((s, i) => s + i.quantityRemaining, 0)
      : 0;
    const unapprovedTransfers = stockItem
      ? stockItem.unconfirmedSupply
          .filter((u) => u.sourceType === "TRANSFER")
          .map((u) => ({
            id: u.id,
            referenceCode: u.referenceCode,
            sourceType: "TRANSFER" as const,
            status: u.status as "PROPOSED" | "PENDING_APPROVAL",
            quantity: u.quantity,
            note: u.note,
          }))
      : [];
    const unapprovedOrders = stockItem
      ? stockItem.unconfirmedSupply
          .filter((u) => u.sourceType === "PURCHASE_ORDER")
          .map((u) => ({
            id: u.id,
            referenceCode: u.referenceCode,
            sourceType: "PURCHASE_ORDER" as const,
            status: u.status as "DRAFT" | "SUBMITTED",
            quantity: u.quantity,
            note: u.note,
          }))
      : [];

    return {
      kind: "purchase_order",
      purchaseOrder: view,
      relatedStockContext: stockItem
        ? {
            usableAvailableQuantity: stockItem.inventory.usableAvailableQuantity,
            safetyStockQuantity: stockItem.safetyStockQuantity,
            averageDailyUsage: stockItem.averageDailyUsageDisplay,
            dataQuality: stockItem.forecast.dataQuality,
            projectedStockoutAt: stockItem.forecast.projectedStockoutAt,
            confirmedIncomingOrdersQuantity: confirmedOrdersQty,
            approvedIncomingTransfersQuantity: approvedTransfersQty,
            unapprovedTransfersQuantity: unapprovedTransfers.reduce(
              (s, u) => s + u.quantity,
              0,
            ),
            unapprovedOrdersQuantity: unapprovedOrders.reduce(
              (s, u) => s + u.quantity,
              0,
            ),
            unapprovedItems: [...unapprovedTransfers, ...unapprovedOrders],
          }
        : null,
      asOf: stockItem?.asOf ?? params.scope.scenarioAsOf,
      dataSource: "api",
    };
  }

  // 2. Otherwise inspect procurement recommendation detail or list
  const recRes = await fetchFn(
    `/api/v1/procurement/recommendations/${encodeURIComponent(params.id)}`,
    {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
    },
  );

  if (recRes.status === 401 || recRes.status === 403 || recRes.status >= 500) {
    throw await parseErrorResponse(recRes);
  }

  if (recRes.ok) {
    const json = (await recRes.json()) as { data?: unknown };
    const [catalogue, stockoutMap] = await Promise.all([
      fetchProcurementCatalogue(fetchFn),
      fetchStockoutContextMap(fetchFn),
    ]);
    const record = normalizeProcurementRecommendation(json.data, {
      ...catalogue,
      stockoutMap,
      asOf: params.scope.scenarioAsOf,
    });
    return {
      kind: "recommendation",
      recommendation: record,
      asOf: record.asOf,
      dataSource: "api",
    };
  }

  if (allowFallback && (await isUnmountedEndpointResponse(recRes))) {
    const fallback = buildScopedProcurementDetailFallback(
      params.id,
      params.scope,
    );
    if (fallback.outcome === "forbidden") {
      throw new ProcurementApiError(
        403,
        "FORBIDDEN",
        "Your current facility scope does not permit viewing this procurement record.",
      );
    }
    if (fallback.outcome === "found") {
      return {
        kind: "recommendation",
        recommendation: fallback.record,
        asOf: fallback.record.asOf,
        dataSource: "mock_preview",
        endpointStatusNote:
          "Displaying static ProcurementRecommendationDTO preview while backend recommendation APIs await Phase 4 integration.",
      };
    }
  }

  throw new ProcurementApiError(
    404,
    "NOT_FOUND",
    "Purchase order or procurement recommendation was not found.",
  );
}

export async function createPurchaseOrderRequest(params: {
  facilityId: string;
  supplierId: string;
  medicineId: string;
  quantity: number;
  unitCostMinor: number;
  expectedDeliveryAt?: string | null;
  reason: string;
  idempotencyKey: string;
  submitImmediately?: boolean;
  fetchImpl?: typeof fetch;
}): Promise<{
  purchaseOrder: PurchaseOrderDTO;
  submitted: boolean;
  message: string;
}> {
  const fetchFn = params.fetchImpl ?? fetch;
  const createResp = await fetchFn("/api/v1/purchase-orders", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      facilityId: params.facilityId,
      supplierId: params.supplierId,
      currency: "INR",
      ...(params.expectedDeliveryAt
        ? { expectedDeliveryAt: params.expectedDeliveryAt }
        : {}),
      lines: [
        {
          medicineId: params.medicineId,
          quantity: params.quantity,
          unitCostMinor: params.unitCostMinor,
        },
      ],
      reason: params.reason.trim(),
      idempotencyKey: params.idempotencyKey,
    }),
  });

  if (!createResp.ok) {
    throw await parseErrorResponse(createResp);
  }

  const created = ((await createResp.json()) as { data: PurchaseOrderDTO }).data;
  if (!params.submitImmediately) {
    return {
      purchaseOrder: created,
      submitted: false,
      message: `Draft purchase order PO-${created.id.slice(0, 8).toUpperCase()} saved (DRAFT — excluded from confirmed inbound until approved).`,
    };
  }

  const submitKey = `${params.idempotencyKey}-submit`.slice(0, 128);
  const submitResp = await fetchFn(
    `/api/v1/purchase-orders/${encodeURIComponent(created.id)}/submit`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        reason: params.reason.trim(),
        idempotencyKey: submitKey,
      }),
    },
  );

  if (!submitResp.ok) {
    throw await parseErrorResponse(submitResp);
  }

  const submitted = ((await submitResp.json()) as { data: PurchaseOrderDTO })
    .data;
  return {
    purchaseOrder: submitted,
    submitted: true,
    message: `Purchase request PO-${submitted.id.slice(0, 8).toUpperCase()} submitted for independent approval (SUBMITTED — awaiting approval).`,
  };
}

export async function transitionPurchaseOrderRequest(params: {
  id: string;
  action: "submit" | "approve";
  reason: string;
  idempotencyKey: string;
  fetchImpl?: typeof fetch;
}): Promise<PurchaseOrderDTO> {
  const fetchFn = params.fetchImpl ?? fetch;
  const response = await fetchFn(
    `/api/v1/purchase-orders/${encodeURIComponent(params.id)}/${params.action}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        reason: params.reason.trim(),
        idempotencyKey: params.idempotencyKey,
      }),
    },
  );

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  return ((await response.json()) as { data: PurchaseOrderDTO }).data;
}

export async function rejectPurchaseOrderRequest(params: {
  id: string;
  reason: string;
  idempotencyKey: string;
  fetchImpl?: typeof fetch;
}): Promise<{
  status: "rejected" | "endpoint_unavailable";
  purchaseOrder?: PurchaseOrderDTO;
  message: string;
}> {
  const fetchFn = params.fetchImpl ?? fetch;
  const response = await fetchFn(
    `/api/v1/purchase-orders/${encodeURIComponent(params.id)}/reject`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        reason: params.reason.trim(),
        idempotencyKey: params.idempotencyKey,
      }),
    },
  );

  if (await isUnmountedEndpointResponse(response)) {
    return {
      status: "endpoint_unavailable",
      message:
        "Purchase order rejection endpoint (/api/v1/purchase-orders/:id/reject) is not yet available in the backend contract (PurchaseOrderStatus currently defines DRAFT → SUBMITTED → APPROVED → ORDERED → RECEIVED). Database record unchanged.",
    };
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  const json = (await response.json()) as { data?: PurchaseOrderDTO };
  return {
    status: "rejected",
    purchaseOrder: json.data,
    message: "Purchase order rejected.",
  };
}

export async function receivePurchaseOrderLines(params: {
  id: string;
  lines: Array<{
    lineId: string;
    quantity: number;
    batchNumber: string;
    expiryDate: string;
  }>;
  reason: string;
  idempotencyKey: string;
  fetchImpl?: typeof fetch;
}): Promise<PurchaseOrderDTO> {
  const fetchFn = params.fetchImpl ?? fetch;
  const response = await fetchFn(
    `/api/v1/purchase-orders/${encodeURIComponent(params.id)}/receive`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        lines: params.lines,
        reason: params.reason.trim(),
        idempotencyKey: params.idempotencyKey,
      }),
    },
  );

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  return ((await response.json()) as { data: PurchaseOrderDTO }).data;
}

// ---------------------------------------------------------------------------
// Filtering, Formatting, and CSV Export Helpers
// ---------------------------------------------------------------------------

export function filterProcurementRecommendations(
  records: ProcurementRecommendationRecord[],
  filters: ProcurementFilterState,
): ProcurementRecommendationRecord[] {
  const query = filters.searchQuery.trim().toLowerCase();
  return records.filter((rec) => {
    if (filters.facilityId && rec.facility.id !== filters.facilityId) {
      return false;
    }
    if (filters.medicineId && rec.medicine.id !== filters.medicineId) {
      return false;
    }
    if (
      filters.reasonCode !== "ALL" &&
      !rec.recommendation.reasonCodes.includes(filters.reasonCode)
    ) {
      return false;
    }
    if (
      filters.reviewStatus !== "ALL" &&
      rec.reviewStatus !== filters.reviewStatus
    ) {
      return false;
    }
    if (
      filters.criticality !== "ALL" &&
      rec.medicine.criticality !== filters.criticality
    ) {
      return false;
    }
    if (query) {
      const haystack = [
        rec.code,
        rec.facility.code,
        rec.facility.name,
        rec.medicine.canonicalCode,
        rec.medicine.displayName,
        rec.medicine.genericName,
        ...rec.recommendation.reasonCodes,
        ...rec.supplierOptions.map((s) => `${s.supplierCode} ${s.supplierName}`),
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });
}

export function filterPurchaseOrders(
  orders: PurchaseOrderViewRecord[],
  filters: PurchaseOrderFilterState,
): PurchaseOrderViewRecord[] {
  const query = filters.searchQuery.trim().toLowerCase();
  return orders.filter((item) => {
    if (filters.facilityId && item.order.facilityId !== filters.facilityId) {
      return false;
    }
    if (filters.supplierId && item.order.supplierId !== filters.supplierId) {
      return false;
    }
    if (filters.stage !== "ALL" && item.stage !== filters.stage) {
      return false;
    }
    if (filters.rawStatus !== "ALL" && item.order.status !== filters.rawStatus) {
      return false;
    }
    if (query) {
      const haystack = [
        item.code,
        item.order.id,
        item.order.status,
        item.facility?.code ?? "",
        item.facility?.name ?? "",
        item.supplier?.code ?? "",
        item.supplier?.name ?? "",
        ...item.lines.map(
          (l) =>
            `${l.medicine?.canonicalCode ?? ""} ${l.medicine?.displayName ?? ""}`,
        ),
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });
}

export function explainProcurementReasonCode(code: string): string {
  switch (code) {
    case "IMMINENT_STOCKOUT":
      return "Projected stockout falls within critical replenishment window.";
    case "BELOW_SAFETY_STOCK":
      return "Usable or projected inventory drops below configured safety stock.";
    case "NO_FEASIBLE_DONOR":
      return "No network donor satisfied safety stock, shelf-life, and delivery deadlines.";
    case "DEADLINE_BREACH_RISK":
      return "Emergency stockout horizon requires expedited replenishment.";
    case "DEMAND_SURGE_ACTIVE":
      return "Recent 7-day demand exceeds baseline consumption.";
    case "UNAPPROVED_TRANSFER_EXCLUDED":
      return "Unapproved transfer excluded from guaranteed incoming supply.";
    case "UNCONFIRMED_DRAFT_PO_EXCLUDED":
      return "Draft purchase order excluded from confirmed incoming supply.";
    case "UNCONFIRMED_SUBMITTED_PO_EXCLUDED":
      return "Submitted purchase request excluded until approved.";
    case "COVERED_BY_CONFIRMED_INBOUND_PO":
      return "Confirmed approved/ordered PO covers projected demand; no extra order needed.";
    case "PARTIAL_PO_RECEIPT_IN_TRANSIT":
      return "Remaining units on partially received PO are counted as confirmed inbound.";
    case "CONFIRMED_TRANSFER_PARTIAL_INBOUND":
      return "Remaining units on approved transfer included; net gap remains.";
    case "BELOW_TARGET_AFTER_APPROVED_TRANSFER":
      return "Projected stock remains below target after approved inbound transfers.";
    case "LIMITED_DEMAND_HISTORY":
      return "Limited historical observations; verify consumption forecast assumptions.";
    case "EXPIRING_BATCH_TODAY":
      return "On-hand batch expires after current facility-local calendar day.";
    case "COLD_CHAIN_MEDICINE":
      return "Requires 2–8°C cold-chain supplier handling.";
    default:
      return code.replaceAll("_", " ");
  }
}

export function formatUtcDateTime(iso: string | null | undefined): string {
  if (!iso) return "Not Scheduled";
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return iso;
  return `${iso.slice(0, 16).replace("T", " ")} UTC`;
}

export function formatUtcDateOnly(iso: string | null | undefined): string {
  if (!iso) return "Not Required";
  return iso.slice(0, 10);
}

export function buildProcurementCsv(
  records: ProcurementRecommendationRecord[],
): string {
  const headers = [
    "Code",
    "FacilityCode",
    "FacilityName",
    "MedicineCode",
    "MedicineName",
    "UsableAvailable",
    "ProjectedStockAtLeadTime",
    "AverageDailyUsage",
    "SafetyStock",
    "ConfirmedIncomingOrders",
    "ApprovedIncomingTransfers",
    "ExcludedUnapprovedTransfers",
    "SuggestedOrderQty",
    "SuggestedProcurementDate",
    "LeadTimeDays",
    "EstimatedCostMinor",
    "Currency",
    "ReviewStatus",
    "ReasonCodes",
  ];
  const escape = (v: unknown) => {
    const str = v === null || v === undefined ? "" : String(v);
    return `"${str.replaceAll('"', '""')}"`;
  };
  const rows = records.map((r) =>
    [
      r.code,
      r.facility.code,
      r.facility.name,
      r.medicine.canonicalCode,
      r.medicine.displayName,
      r.recommendation.usableAvailableQuantity,
      r.projectedStockAtLeadTime ?? "UNAVAILABLE",
      r.averageDailyUsage ?? "INSUFFICIENT_DATA",
      r.recommendation.safetyStockQuantity,
      r.confirmedIncomingOrdersQuantity,
      r.approvedIncomingTransfersQuantity,
      r.unapprovedTransfersQuantity,
      r.recommendation.suggestedOrderQuantity,
      r.suggestedProcurementDate ?? "",
      r.supplierLeadTimeDays ?? "",
      r.recommendation.estimatedCostMinor ?? "",
      r.recommendation.currency ?? "INR",
      r.reviewStatus,
      r.recommendation.reasonCodes.join("|"),
    ]
      .map(escape)
      .join(","),
  );
  return [headers.join(","), ...rows].join("\n");
}
