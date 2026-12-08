import { transferProposalSchema } from "@/contracts/transfers";
import type { TransferDTO } from "@/contracts/dto";
import type { UrgencyTier } from "@/components/shared/types";
import {
  buildScopedEmergencyFallback,
  buildScopedExpiryFallback,
  SEEDED_SCENARIO_AS_OF,
} from "./mock-intelligence-fixtures";
import type {
  ActorScopeContext,
  EmergencyAlertItem,
  EmergencyIntelligencePayload,
  ExpiryBatchItem,
  ExpiryHorizonSummary,
  ExpiryIntelligencePayload,
  ExpiryWindowDays,
  ExpiryWindowFilter,
  RedistributionProposalSubmissionResult,
  UrgencyScoreFactor,
} from "./types";

export class IntelligenceApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public requestId?: string,
    public details?: unknown,
  ) {
    super(message);
    this.name = "IntelligenceApiError";
  }
}

const URGENCY_TIER_RANK: Record<UrgencyTier, number> = {
  CRITICAL_IMMINENT: 0,
  HIGH: 1,
  MODERATE: 2,
  LOW: 3,
};

export function sortEmergencyAlertsDeterministically(
  alerts: EmergencyAlertItem[],
): EmergencyAlertItem[] {
  return [...alerts].sort((a, b) => {
    if (a.priorityRank !== undefined && b.priorityRank !== undefined) {
      return a.priorityRank - b.priorityRank;
    }
    const tierDiff =
      URGENCY_TIER_RANK[a.urgencyTier] - URGENCY_TIER_RANK[b.urgencyTier];
    if (tierDiff !== 0) return tierDiff;
    if (b.urgencyScore !== a.urgencyScore) return b.urgencyScore - a.urgencyScore;
    return a.id.localeCompare(b.id);
  });
}

async function parseErrorResponse(response: Response): Promise<IntelligenceApiError> {
  const rawJson: unknown = await response.json().catch(() => null);
  const errorObj = asRecord(asRecord(rawJson).error);

  const code =
    asNullableString(errorObj.code) ??
    (response.status === 401
      ? "UNAUTHENTICATED"
      : response.status === 403
        ? "FORBIDDEN"
        : "INTERNAL_ERROR");
  const message =
    asNullableString(errorObj.message) ??
    (response.status === 401
      ? "Authentication required."
      : response.status === 403
        ? "Access restricted for this facility or role."
        : `Request failed with status ${response.status}.`);
  return new IntelligenceApiError(
    response.status,
    code,
    message,
    asNullableString(errorObj.requestId) ?? undefined,
    errorObj.details,
  );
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

function deriveExpiryWindow(
  daysUntilExpiry: number,
): ExpiryBatchItem["expiryWindow"] {
  if (daysUntilExpiry < 0) return "EXPIRED";
  if (daysUntilExpiry <= 7) return "7D";
  if (daysUntilExpiry <= 15) return "15D";
  if (daysUntilExpiry <= 30) return "30D";
  return daysUntilExpiry <= 60 ? "60D" : "BEYOND_60D";
}

function normalizeExpiryBatch(raw: unknown): ExpiryBatchItem {
  const r = asRecord(raw);
  const daysUntilExpiry = asNumber(r.daysUntilExpiry, 0);
  const qualityStatus = asString(r.qualityStatus, "RELEASED");
  const usableAvailableQuantity = asNumber(
    r.usableAvailableQuantity ?? r.usableQuantity,
    0,
  );
  const fefoEligibilityStatus: ExpiryBatchItem["fefoEligibilityStatus"] =
    r.fefoEligibilityStatus === "ELIGIBLE" ||
    r.fefoEligibilityStatus === "EXPIRED" ||
    r.fefoEligibilityStatus === "QUARANTINED" ||
    r.fefoEligibilityStatus === "PENDING_QC" ||
    r.fefoEligibilityStatus === "DEPLETED"
      ? r.fefoEligibilityStatus
      : daysUntilExpiry < 0 || qualityStatus === "EXPIRED"
        ? "EXPIRED"
        : qualityStatus === "QUARANTINED"
          ? "QUARANTINED"
          : qualityStatus !== "RELEASED"
            ? "PENDING_QC"
            : usableAvailableQuantity <= 0
              ? "DEPLETED"
              : "ELIGIBLE";

  return {
    batchId: asString(r.batchId ?? r.id),
    batchNumber: asString(r.batchNumber, "UNKNOWN-BATCH"),
    facilityId: asString(r.facilityId),
    facilityCode: asString(r.facilityCode, "FAC"),
    facilityName: asString(r.facilityName, "Facility"),
    facilityTimezone: asString(r.facilityTimezone, "Asia/Kolkata"),
    medicineId: asString(r.medicineId),
    canonicalCode: asString(r.canonicalCode, "MED"),
    medicineDisplayName: asString(
      r.medicineDisplayName ?? r.displayName ?? r.genericName,
      "Unknown Medicine",
    ),
    strength: asString(r.strength),
    dosageForm: asString(r.dosageForm),
    unitOfMeasure: asString(r.unitOfMeasure, "UNIT"),
    criticality:
      r.criticality === "CRITICAL" ||
      r.criticality === "HIGH" ||
      r.criticality === "NORMAL" ||
      r.criticality === "LOW"
        ? r.criticality
        : "NORMAL",
    storageRequirements: Array.isArray(r.storageRequirements)
      ? r.storageRequirements.filter((x): x is string => typeof x === "string")
      : ["AMBIENT"],
    expiryDate: asString(r.expiryDate),
    receivedAt: asString(r.receivedAt),
    daysUntilExpiry,
    expiryWindow:
      r.expiryWindow === "EXPIRED" ||
      r.expiryWindow === "7D" ||
      r.expiryWindow === "15D" ||
      r.expiryWindow === "30D" ||
      r.expiryWindow === "60D" ||
      r.expiryWindow === "BEYOND_60D"
        ? r.expiryWindow
        : deriveExpiryWindow(daysUntilExpiry),
    qualityStatus,
    physicalQuantity: asNumber(r.physicalQuantity, 0),
    reservedQuantity: asNumber(r.reservedQuantity, 0),
    quarantinedQuantity: asNumber(r.quarantinedQuantity, 0),
    expiredQuantity: asNumber(r.expiredQuantity, 0),
    usableAvailableQuantity,
    fefoOrder: asNullableNumber(r.fefoOrder ?? r.fefoRank),
    fefoEligibilityStatus,
    fefoViolationFlag: Boolean(r.fefoViolationFlag),
    fefoViolationReason: asNullableString(r.fefoViolationReason),
    averageDailyUsage: asNullableNumber(r.averageDailyUsage),
    dataQuality:
      r.dataQuality === "SUFFICIENT" ||
      r.dataQuality === "LIMITED" ||
      r.dataQuality === "INSUFFICIENT"
        ? r.dataQuality
        : "INSUFFICIENT",
    projectedConsumedBeforeExpiry: asNullableNumber(
      r.projectedConsumedBeforeExpiry,
    ),
    potentiallyUnusedQuantity: asNullableNumber(
      r.potentiallyUnusedQuantity ?? r.potentiallyUnused,
    ),
    unitCostMinor: asNullableNumber(r.unitCostMinor),
    estimatedWastageCostMinor: asNullableNumber(r.estimatedWastageCostMinor),
    currency: asString(r.currency, "INR"),
    costProvenance:
      r.costProvenance === "QUOTE" ||
      r.costProvenance === "INCOMPLETE" ||
      r.costProvenance === "CONFIGURED_SIMULATION"
        ? r.costProvenance
        : "CONFIGURED_SIMULATION",
    shelfLifePolicyMissing: Boolean(r.shelfLifePolicyMissing),
    potentialRecipients: Array.isArray(r.potentialRecipients)
      ? (r.potentialRecipients as ExpiryBatchItem["potentialRecipients"])
      : [],
    recommendedAction:
      r.recommendedAction === "REDISTRIBUTE_SURPLUS" ||
      r.recommendedAction === "PRIORITIZE_FEFO" ||
      r.recommendedAction === "QUARANTINE_OR_WRITE_OFF" ||
      r.recommendedAction === "HUMAN_REVIEW_POLICY" ||
      r.recommendedAction === "MONITOR"
        ? r.recommendedAction
        : "MONITOR",
    assumptions: Array.isArray(r.assumptions)
      ? r.assumptions.filter((x): x is string => typeof x === "string")
      : [],
    reasonCodes: Array.isArray(r.reasonCodes)
      ? r.reasonCodes.filter((x): x is string => typeof x === "string")
      : [],
  };
}

function summarizeHorizons(
  batches: ExpiryBatchItem[],
  currency: string,
): ExpiryHorizonSummary[] {
  const windows: ExpiryWindowDays[] = [7, 15, 30, 60];
  return windows.map((withinDays) => {
    const matching = batches.filter(
      (b) => b.daysUntilExpiry >= 0 && b.daysUntilExpiry <= withinDays,
    );
    return {
      withinDays,
      batchCount: matching.length,
      usableUnits: matching.reduce((acc, b) => acc + b.usableAvailableQuantity, 0),
      potentiallyUnusedUnits: matching.reduce(
        (acc, b) => acc + (b.potentiallyUnusedQuantity ?? 0),
        0,
      ),
      estimatedWastageCostMinor: matching.reduce(
        (acc, b) => acc + (b.estimatedWastageCostMinor ?? 0),
        0,
      ),
      currency,
    };
  });
}

function normalizeScoreFactors(raw: unknown): UrgencyScoreFactor[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((entry) => {
    const f = asRecord(entry);
    const weight = asNumber(f.weight, 0);
    const normalizedValue = asNumber(f.normalizedValue, 0);
    return {
      key:
        f.key === "stockoutUrgency" ||
        f.key === "medicineCriticality" ||
        f.key === "demandSurge" ||
        f.key === "serviceDependency"
          ? f.key
          : "stockoutUrgency",
      label: asString(f.label, "Factor"),
      rawValueDisplay: asString(f.rawValueDisplay, "Unavailable"),
      normalizedValue,
      weight,
      weightedContribution: asNumber(
        f.weightedContribution,
        Number((normalizedValue * weight).toFixed(3)),
      ),
      dataStatus:
        f.dataStatus === "OBSERVED" ||
        f.dataStatus === "CONFIGURED" ||
        f.dataStatus === "SIMULATED_FALLBACK" ||
        f.dataStatus === "MISSING"
          ? f.dataStatus
          : "SIMULATED_FALLBACK",
      provenance:
        f.provenance === "VERIFIED" ||
        f.provenance === "ESTIMATED" ||
        f.provenance === "SIMULATED"
          ? f.provenance
          : "SIMULATED",
      explanation: asString(f.explanation),
    };
  });
}

function normalizeEmergencyAlert(raw: unknown): EmergencyAlertItem {
  const r = asRecord(raw);
  const facilityId = asString(r.facilityId);
  const medicineId = asString(r.medicineId);
  const rec = asRecord(r.recommendedResponse);

  return {
    priorityRank: asNullableNumber(r.priorityRank) ?? undefined,
    id: asString(r.id, `${facilityId}:${medicineId}`),
    facilityId,
    facilityCode: asString(r.facilityCode, "FAC"),
    facilityName: asString(r.facilityName, "Facility"),
    medicineId,
    canonicalCode: asString(r.canonicalCode, "MED"),
    medicineDisplayName: asString(
      r.medicineDisplayName ?? r.displayName ?? r.genericName,
      "Unknown Medicine",
    ),
    strength: asString(r.strength),
    dosageForm: asString(r.dosageForm),
    unitOfMeasure: asString(r.unitOfMeasure, "UNIT"),
    storageRequirements: Array.isArray(r.storageRequirements)
      ? r.storageRequirements.filter((x): x is string => typeof x === "string")
      : ["AMBIENT"],
    usableAvailableQuantity: asNumber(r.usableAvailableQuantity, 0),
    safetyStockQuantity: asNumber(r.safetyStockQuantity, 0),
    confirmedInboundQuantity: asNumber(r.confirmedInboundQuantity, 0),
    openProposedQuantity: asNumber(r.openProposedQuantity, 0),
    recipientNeedAtArrival: asNullableNumber(r.recipientNeedAtArrival),
    averageDailyUsage: asNullableNumber(r.averageDailyUsage),
    baselineDailyUsage: asNullableNumber(r.baselineDailyUsage),
    forecastMethod:
      r.forecastMethod === "EXPONENTIAL_SMOOTHING"
        ? "EXPONENTIAL_SMOOTHING"
        : "ROLLING_AVERAGE",
    dataQuality:
      r.dataQuality === "SUFFICIENT" ||
      r.dataQuality === "LIMITED" ||
      r.dataQuality === "INSUFFICIENT"
        ? r.dataQuality
        : "INSUFFICIENT",
    stockoutEtaAt: asNullableString(r.stockoutEtaAt ?? r.projectedStockoutAt),
    daysOfSupply: asNullableNumber(r.daysOfSupply),
    hoursToStockout: asNullableNumber(r.hoursToStockout),
    safetyStockBreachAt: asNullableString(r.safetyStockBreachAt),
    medicineCriticality:
      r.medicineCriticality === "CRITICAL" ||
      r.medicineCriticality === "HIGH" ||
      r.medicineCriticality === "NORMAL" ||
      r.medicineCriticality === "LOW"
        ? r.medicineCriticality
        : "NORMAL",
    criticalitySource:
      r.criticalitySource === "CONFIGURED_POLICY"
        ? "CONFIGURED_POLICY"
        : "SIMULATED_FALLBACK",
    criticalityClassificationLabel: asString(
      r.criticalityClassificationLabel,
      "Simulated classification (unvalidated)",
    ),
    demandSurgeRatio: asNullableNumber(r.demandSurgeRatio),
    demandSurgeClassification:
      r.demandSurgeClassification === "CRITICAL_SURGE" ||
      r.demandSurgeClassification === "ELEVATED_SURGE" ||
      r.demandSurgeClassification === "STABLE" ||
      r.demandSurgeClassification === "INSUFFICIENT_HISTORY"
        ? r.demandSurgeClassification
        : "INSUFFICIENT_HISTORY",
    serviceDependencyScore: asNullableNumber(r.serviceDependencyScore),
    serviceDisruptionRisk:
      r.serviceDisruptionRisk === "HIGH_DISRUPTION_RISK" ||
      r.serviceDisruptionRisk === "MODERATE_DISRUPTION_RISK" ||
      r.serviceDisruptionRisk === "LOW_DISRUPTION_RISK" ||
      r.serviceDisruptionRisk === "SIMULATED_UNKNOWN"
        ? r.serviceDisruptionRisk
        : "SIMULATED_UNKNOWN",
    serviceDisruptionLabel: asString(
      r.serviceDisruptionLabel,
      "Simulated operational disruption risk",
    ),
    deliverySafetyBufferMinutes: asNumber(r.deliverySafetyBufferMinutes, 0),
    deliveryDeadlineAt: asNullableString(r.deliveryDeadlineAt),
    minutesUntilDeadline: asNullableNumber(r.minutesUntilDeadline),
    urgencyTier:
      r.urgencyTier === "CRITICAL_IMMINENT" ||
      r.urgencyTier === "HIGH" ||
      r.urgencyTier === "MODERATE" ||
      r.urgencyTier === "LOW"
        ? r.urgencyTier
        : "LOW",
    urgencyClassificationSource:
      r.urgencyClassificationSource === "DETERMINISTIC_SIMULATED" ||
      r.urgencyClassificationSource === "DETERMINISTIC_ESTIMATE"
        ? r.urgencyClassificationSource
        : "SIMULATED_FALLBACK",
    urgencyScore: asNumber(r.urgencyScore ?? r.priorityScore, 0),
    scoreFactors: normalizeScoreFactors(r.scoreFactors ?? r.factors),
    recommendedResponse: {
      actionType:
        rec.actionType === "FAST_TRACK_REDISTRIBUTION" ||
        rec.actionType === "SPLIT_REDISTRIBUTION_AND_PROCURE" ||
        rec.actionType === "ESCALATE_EXTERNAL_PROCUREMENT" ||
        rec.actionType === "HUMAN_REVIEW_REQUIRED"
          ? rec.actionType
          : "HUMAN_REVIEW_REQUIRED",
      headline: asString(rec.headline, "Review shortage and replenishment options"),
      detail: asString(rec.detail),
      primaryHref: asString(
        rec.primaryHref,
        `/redistribution?recipientFacilityId=${facilityId}&medicineId=${medicineId}`,
      ),
      primaryLabel: asString(rec.primaryLabel, "Open Redistribution"),
      secondaryHref: asNullableString(rec.secondaryHref) ?? undefined,
      secondaryLabel: asNullableString(rec.secondaryLabel) ?? undefined,
    },
    donorCandidates: Array.isArray(r.donorCandidates)
      ? (r.donorCandidates as EmergencyAlertItem["donorCandidates"])
      : [],
    reasonCodes: Array.isArray(r.reasonCodes)
      ? r.reasonCodes.filter((x): x is string => typeof x === "string")
      : [],
    uncertaintyFlags: Array.isArray(r.uncertaintyFlags)
      ? r.uncertaintyFlags.filter((x): x is string => typeof x === "string")
      : [],
    assumptions: Array.isArray(r.assumptions)
      ? r.assumptions.filter((x): x is string => typeof x === "string")
      : [],
    clinicalDisclaimer: asString(
      r.clinicalDisclaimer,
      "Synthetic operational classification only. MediBridge does not predict or invent clinical patient outcomes.",
    ),
  };
}

export async function fetchExpiryIntelligence(params: {
  scope: ActorScopeContext;
  facilityId?: string | null;
  withinDays?: ExpiryWindowFilter;
  fetchImpl?: typeof fetch;
  allowMockFallback?: boolean;
}): Promise<ExpiryIntelligencePayload> {
  const fetchFn = params.fetchImpl ?? fetch;
  const qs = new URLSearchParams();
  if (params.facilityId) qs.set("facilityId", params.facilityId);
  if (
    params.withinDays !== undefined &&
    params.withinDays !== "all" &&
    params.withinDays !== "expired"
  ) {
    qs.set("withinDays", String(params.withinDays));
  }
  const url = `/api/v1/intelligence/expiry${qs.toString() ? `?${qs.toString()}` : ""}`;

  const response = await fetchFn(url, {
    method: "GET",
    headers: { Accept: "application/json" },
    cache: "no-store",
  });

  if (
    params.allowMockFallback !== false &&
    (response.status === 404 || response.status === 405 || response.status === 501)
  ) {
    return buildScopedExpiryFallback(params.scope, params.facilityId);
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  const json = (await response.json()) as { data?: unknown };
  const envelopeData = json.data;
  const dataObj = asRecord(envelopeData);
  if (
    params.allowMockFallback === false &&
    (!Array.isArray(dataObj.batches) || dataObj.dataSource !== "api" || typeof dataObj.asOf !== "string")
  ) {
    throw new IntelligenceApiError(
      502,
      "INVALID_INTELLIGENCE_RESPONSE",
      "Database-backed expiry response is unavailable.",
    );
  }
  const rawList = Array.isArray(envelopeData)
    ? envelopeData
    : Array.isArray(dataObj.batches)
      ? dataObj.batches
      : Array.isArray(dataObj.items)
        ? dataObj.items
        : [];

  const batches = rawList.map(normalizeExpiryBatch);
  const currency = asString(dataObj.currency, "INR");
  const horizonSummaries = Array.isArray(dataObj.horizonSummaries)
    ? (dataObj.horizonSummaries as ExpiryHorizonSummary[])
    : summarizeHorizons(batches, currency);

  return {
    asOf: asString(dataObj.asOf, params.scope.scenarioAsOf || SEEDED_SCENARIO_AS_OF),
    currency,
    batches,
    horizonSummaries,
    hasMissingConsumptionFallback: batches.some(
      (b) => b.projectedConsumedBeforeExpiry === null || b.dataQuality !== "SUFFICIENT",
    ),
    dataSource: "api",
    endpointStatusNote: asNullableString(dataObj.endpointStatusNote) ?? undefined,
  };
}

export async function fetchEmergencyIntelligence(params: {
  scope: ActorScopeContext;
  facilityId?: string | null;
  priority?: UrgencyTier | "ALL";
  fetchImpl?: typeof fetch;
  allowMockFallback?: boolean;
}): Promise<EmergencyIntelligencePayload> {
  const fetchFn = params.fetchImpl ?? fetch;
  const qs = new URLSearchParams();
  if (params.facilityId) qs.set("facilityId", params.facilityId);
  if (params.priority && params.priority !== "ALL") {
    qs.set("priority", params.priority);
  }
  const url = `/api/v1/intelligence/emergency${qs.toString() ? `?${qs.toString()}` : ""}`;

  const response = await fetchFn(url, {
    method: "GET",
    headers: { Accept: "application/json" },
    cache: "no-store",
  });

  if (
    params.allowMockFallback !== false &&
    (response.status === 404 || response.status === 405 || response.status === 501)
  ) {
    return buildScopedEmergencyFallback(params.scope, params.facilityId);
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  const json = (await response.json()) as { data?: unknown };
  const envelopeData = json.data;
  const dataObj = asRecord(envelopeData);
  if (
    params.allowMockFallback === false &&
    (!Array.isArray(dataObj.alerts) || dataObj.dataSource !== "api" || typeof dataObj.asOf !== "string")
  ) {
    throw new IntelligenceApiError(
      502,
      "INVALID_INTELLIGENCE_RESPONSE",
      "Database-backed emergency response is unavailable.",
    );
  }
  const rawList = Array.isArray(envelopeData)
    ? envelopeData
    : Array.isArray(dataObj.alerts)
      ? dataObj.alerts
      : Array.isArray(dataObj.items)
        ? dataObj.items
        : [];

  const alerts = sortEmergencyAlertsDeterministically(
    rawList.map(normalizeEmergencyAlert),
  );

  return {
    asOf: asString(dataObj.asOf, params.scope.scenarioAsOf || SEEDED_SCENARIO_AS_OF),
    currency: asString(dataObj.currency, "INR"),
    alerts,
    routingHealth:
      dataObj.routingHealth === "UNAVAILABLE"
        ? "UNAVAILABLE"
        : dataObj.routingHealth === "OSRM_LIVE" ? "OSRM_LIVE" : "SIMULATED_FALLBACK",
    dataSource: "api",
    endpointStatusNote: asNullableString(dataObj.endpointStatusNote) ?? undefined,
  };
}

export async function triggerIntelligenceRecalculate(params: {
  facilityIds?: string[];
  fetchImpl?: typeof fetch;
}): Promise<{ status: "completed" | "endpoint_unavailable"; message: string }> {
  const fetchFn = params.fetchImpl ?? fetch;
  const response = await fetchFn("/api/v1/intelligence/recalculate", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      facilityIds: params.facilityIds?.length ? params.facilityIds : undefined,
    }),
  });

  if (
    response.status === 404 ||
    response.status === 405 ||
    response.status === 501
  ) {
    return {
      status: "endpoint_unavailable",
      message:
        "The intelligence recalculation service is unavailable.",
    };
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  return {
    status: "completed",
    message: "Deterministic intelligence snapshots recalculated.",
  };
}

export async function submitRedistributionProposal(params: {
  donorFacilityId: string;
  recipientFacilityId: string;
  medicineId: string;
  proposedQuantity: number;
  requiredBy?: string;
  reason: string;
  idempotencyKey: string;
  fetchImpl?: typeof fetch;
}): Promise<RedistributionProposalSubmissionResult> {
  const validated = transferProposalSchema.parse({
    donorFacilityId: params.donorFacilityId,
    recipientFacilityId: params.recipientFacilityId,
    medicineId: params.medicineId,
    proposedQuantity: params.proposedQuantity,
    requiredBy: params.requiredBy,
    reason: params.reason,
    idempotencyKey: params.idempotencyKey,
  });

  const fetchFn = params.fetchImpl ?? fetch;
  const response = await fetchFn("/api/v1/transfers", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "Idempotency-Key": validated.idempotencyKey,
    },
    body: JSON.stringify(validated),
  });

  if (
    response.status === 404 ||
    response.status === 405 ||
    response.status === 501
  ) {
    return {
      status: "endpoint_unavailable",
      message:
        "Transfer creation endpoint (/api/v1/transfers) is awaiting Phase 4 integration. Use the Redistribution Centre or New Transfer workflow link below to proceed once mounted.",
    };
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  const json = (await response.json()) as { data?: TransferDTO };
  return {
    status: "created",
    transfer: json.data,
    message: json.data?.code
      ? `Transfer proposal ${json.data.code} created in PROPOSED status.`
      : "Transfer proposal created in PROPOSED status.",
  };
}
