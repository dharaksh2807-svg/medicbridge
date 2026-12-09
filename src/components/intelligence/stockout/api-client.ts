import type { ApiSuccess, Paginated } from "@/contracts/common";
import type { FacilityDTO, ForecastDTO, MedicineDTO } from "@/contracts/dto";
import {
  asNullableString,
  defaultApiErrorCode,
  defaultApiErrorMessage,
  isUnmountedEndpointResponse,
  readApiError,
} from "@/lib/api-response";
import type {
  StockoutConditionStatus,
  StockoutDetailPayload,
  StockoutFiltersState,
  StockoutQueryMetadata,
  StockoutRiskItem,
  StockoutRiskLevel,
} from "./types";

export class StockoutApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId?: string;

  constructor(status: number, code: string, message: string, requestId?: string) {
    super(message);
    this.name = "StockoutApiError";
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}

export interface StockoutSummaryCounts {
  total: number;
  critical: number;
  high: number;
  moderate: number;
  low: number;
  actualStockout: number;
  predictedStockout: number;
  safetyStockBreach: number;
  insufficientData: number;
  healthy: number;
}

const RISK_RANK: Record<StockoutRiskLevel, number> = {
  CRITICAL: 0,
  HIGH: 1,
  MODERATE: 2,
  LOW: 3,
};

const CONDITION_RANK: Record<StockoutConditionStatus, number> = {
  ACTUAL_STOCKOUT: 0,
  PREDICTED_STOCKOUT: 1,
  SAFETY_STOCK_BREACH: 2,
  INSUFFICIENT_DATA: 3,
  HEALTHY: 4,
};

export function sortStockoutRiskItems<T extends StockoutRiskItem>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const riskDiff = RISK_RANK[a.riskLevel] - RISK_RANK[b.riskLevel];
    if (riskDiff !== 0) return riskDiff;

    const condDiff =
      CONDITION_RANK[a.conditionStatus] - CONDITION_RANK[b.conditionStatus];
    if (condDiff !== 0) return condDiff;

    const da = a.forecast.daysOfSupply;
    const db = b.forecast.daysOfSupply;
    if (da !== null && db !== null && da !== db) return da - db;
    if (da !== null && db === null) return -1;
    if (da === null && db !== null) return 1;

    return a.facility.code.localeCompare(b.facility.code);
  });
}

export function filterStockoutRisks<T extends StockoutRiskItem>(
  items: T[],
  filters: StockoutFiltersState,
): T[] {
  const q = filters.query.trim().toLowerCase();

  return sortStockoutRiskItems(
    items.filter((item) => {
      if (filters.facilityId && item.facility.id !== filters.facilityId) {
        return false;
      }
      if (filters.medicineId && item.medicine.id !== filters.medicineId) {
        return false;
      }
      if (filters.priority !== "ALL" && item.riskLevel !== filters.priority) {
        return false;
      }
      if (
        filters.conditionStatus !== "ALL" &&
        item.conditionStatus !== filters.conditionStatus
      ) {
        return false;
      }
      if (q) {
        const haystack = [
          item.facility.code,
          item.facility.name,
          item.medicine.canonicalCode,
          item.medicine.displayName,
          item.medicine.genericName,
          item.medicine.category,
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    }),
  );
}

export function summarizeStockoutCounts(
  items: StockoutRiskItem[],
): StockoutSummaryCounts {
  const counts: StockoutSummaryCounts = {
    total: items.length,
    critical: 0,
    high: 0,
    moderate: 0,
    low: 0,
    actualStockout: 0,
    predictedStockout: 0,
    safetyStockBreach: 0,
    insufficientData: 0,
    healthy: 0,
  };

  for (const item of items) {
    if (item.riskLevel === "CRITICAL") counts.critical += 1;
    else if (item.riskLevel === "HIGH") counts.high += 1;
    else if (item.riskLevel === "MODERATE") counts.moderate += 1;
    else counts.low += 1;

    if (item.conditionStatus === "ACTUAL_STOCKOUT") counts.actualStockout += 1;
    else if (item.conditionStatus === "PREDICTED_STOCKOUT") {
      counts.predictedStockout += 1;
    } else if (item.conditionStatus === "SAFETY_STOCK_BREACH") {
      counts.safetyStockBreach += 1;
    } else if (item.conditionStatus === "INSUFFICIENT_DATA") {
      counts.insufficientData += 1;
    } else {
      counts.healthy += 1;
    }
  }

  return counts;
}

export function extractDistinctFacilities(items: StockoutRiskItem[]): FacilityDTO[] {
  const map = new Map<string, FacilityDTO>();
  for (const item of items) {
    if (!map.has(item.facility.id)) map.set(item.facility.id, item.facility);
  }
  return Array.from(map.values()).sort((a, b) => a.code.localeCompare(b.code));
}

export function extractDistinctMedicines(items: StockoutRiskItem[]): MedicineDTO[] {
  const map = new Map<string, MedicineDTO>();
  for (const item of items) {
    if (!map.has(item.medicine.id)) map.set(item.medicine.id, item.medicine);
  }
  return Array.from(map.values()).sort((a, b) =>
    a.displayName.localeCompare(b.displayName),
  );
}

export function formatUtcDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}

export function formatUtcDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return `${new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "UTC",
  }).format(parsed)} UTC`;
}

export function formatShortUtcDate(isoOrYmd: string): string {
  const normalized = isoOrYmd.length === 10 ? `${isoOrYmd}T00:00:00.000Z` : isoOrYmd;
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) return isoOrYmd;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}

export function formatRelativeDaysFromAsOf(
  iso: string | null | undefined,
  asOfIso: string,
): string | null {
  if (!iso) return null;
  const targetMs = Date.parse(iso);
  const asOfMs = Date.parse(asOfIso);
  if (!Number.isFinite(targetMs) || !Number.isFinite(asOfMs)) return null;
  const diffDays = Math.round((targetMs - asOfMs) / 86_400_000);
  if (diffDays === 0) return "Today (as-of)";
  if (diffDays === 1) return "In 1 day";
  if (diffDays > 1) return `In ${diffDays} days`;
  if (diffDays === -1) return "1 day ago";
  return `${Math.abs(diffDays)} days ago`;
}

async function parseApiError(response: Response): Promise<StockoutApiError> {
  const err = await readApiError(response);
  return new StockoutApiError(
    response.status,
    asNullableString(err.code) ?? defaultApiErrorCode(response.status),
    asNullableString(err.message) ?? defaultApiErrorMessage(response.status),
    asNullableString(err.requestId) ?? undefined,
  );
}

function isLiveStockoutItemShape(raw: unknown): raw is StockoutRiskItem {
  if (!raw || typeof raw !== "object") return false;
  const candidate = raw as Record<string, unknown>;
  return (
    typeof candidate.id === "string" &&
    typeof candidate.facility === "object" &&
    typeof candidate.medicine === "object" &&
    typeof candidate.forecast === "object" &&
    typeof candidate.conditionStatus === "string"
  );
}

function normalizeForecastListResponse(
  payload: ApiSuccess<unknown> | Paginated<unknown>,
  fallbackById: Map<string, StockoutRiskItem>,
): StockoutRiskItem[] {
  const rawList = Array.isArray(payload?.data) ? payload.data : [];
  const normalized: StockoutRiskItem[] = [];

  for (const entry of rawList) {
    if (isLiveStockoutItemShape(entry)) {
      normalized.push({ ...entry, isMockFixture: false });
      continue;
    }
    const forecast = entry as Partial<ForecastDTO>;
    if (forecast.facilityId && forecast.medicineId) {
      const key = `${forecast.facilityId}:${forecast.medicineId}`;
      const base = fallbackById.get(key);
      if (base) {
        const conditionStatus: StockoutConditionStatus =
          base.inventory.usableAvailableQuantity === 0
            ? "ACTUAL_STOCKOUT"
            : forecast.dataQuality === "INSUFFICIENT"
              ? "INSUFFICIENT_DATA"
              : forecast.projectedStockoutAt
                ? "PREDICTED_STOCKOUT"
                : forecast.safetyStockBreachAt
                  ? "SAFETY_STOCK_BREACH"
                  : "HEALTHY";
        normalized.push({
          ...base,
          forecast: { ...base.forecast, ...forecast },
          averageDailyUsageDisplay:
            forecast.dataQuality === "INSUFFICIENT"
              ? null
              : (forecast.averageDailyUsage ?? base.averageDailyUsageDisplay),
          conditionStatus,
          isMockFixture: false,
          provenance: "ESTIMATED",
        });
      }
    }
  }
  return sortStockoutRiskItems(normalized);
}

export async function fetchStockoutRisks(
  filters: StockoutFiltersState,
  scopedFixtures: StockoutRiskItem[],
  options: { allowMockFallback?: boolean } = {},
): Promise<{ items: StockoutRiskItem[]; meta: StockoutQueryMetadata }> {
  const params = new URLSearchParams();
  if (filters.facilityId) params.set("facilityId", filters.facilityId);
  if (filters.medicineId) params.set("medicineId", filters.medicineId);
  if (filters.priority !== "ALL") params.set("priority", filters.priority);
  params.set("horizonDays", String(filters.horizon));
  const qs = params.toString();

  const allowFallback = options.allowMockFallback === true;

  try {
    const response = await fetch(
      `/api/v1/intelligence/stockout${qs ? `?${qs}` : ""}`,
      { method: "GET", cache: "no-store" },
    );

    if (
      allowFallback &&
      (await isUnmountedEndpointResponse(response))
    ) {
      const { STOCKOUT_MOCK_AS_OF } = await import("./mock-stockout-data");
      const filtered = filterStockoutRisks(scopedFixtures, filters);
      return {
        items: filtered,
        meta: {
          source: "MOCK_PREVIEW",
          asOf: STOCKOUT_MOCK_AS_OF,
          totalCount: filtered.length,
          notice:
            "Backend endpoint /api/v1/intelligence/stockout is not yet mounted in this branch; displaying isolated deterministic mock fixtures.",
        },
      };
    }

    if (!response.ok) {
      throw await parseApiError(response);
    }

    const body = (await response.json()) as
      | ApiSuccess<unknown>
      | Paginated<unknown>;
    if (!Array.isArray(body?.data) || !body.data.every(isLiveStockoutItemShape)) {
      throw new StockoutApiError(
        502,
        "INVALID_INTELLIGENCE_RESPONSE",
        "Database-backed stockout response is unavailable.",
      );
    }
    const metadata = body as typeof body & {
      asOf?: string;
      unavailable?: unknown[];
    };
    const items = filterStockoutRisks(
      normalizeForecastListResponse(body, new Map()),
      filters,
    );

    return {
      items,
      meta: {
        source: "LIVE_API",
        asOf: metadata.asOf ?? items[0]?.asOf ?? "",
        totalCount: items.length,
        notice: metadata.unavailable?.length
          ? `${metadata.unavailable.length} facility-medicine pairs are unavailable because configuration is missing or inactive.`
          : undefined,
      },
    };
  } catch (error) {
    if (!allowFallback || error instanceof StockoutApiError) {
      throw error;
    }
    const { STOCKOUT_MOCK_AS_OF } = await import("./mock-stockout-data");
    const filtered = filterStockoutRisks(scopedFixtures, filters);
    return {
      items: filtered,
      meta: {
        source: "MOCK_PREVIEW",
        asOf: STOCKOUT_MOCK_AS_OF,
        totalCount: filtered.length,
        notice:
          "Live forecast endpoint unavailable; displaying isolated deterministic mock fixtures.",
      },
    };
  }
}

export async function fetchStockoutDetail(
  facilityId: string,
  medicineId: string,
  fallbackDetail: StockoutDetailPayload | null,
  options: { allowMockFallback?: boolean; horizonDays?: number } = {},
): Promise<{
  detail: StockoutDetailPayload | null;
  source: "LIVE_API" | "MOCK_PREVIEW";
}> {
  const allowFallback = options.allowMockFallback === true;
  try {
    const response = await fetch(
      `/api/v1/intelligence/stockout/${encodeURIComponent(facilityId)}/${encodeURIComponent(medicineId)}${options.horizonDays ? `?horizonDays=${options.horizonDays}` : ""}`,
      { method: "GET", cache: "no-store" },
    );

    if (
      allowFallback &&
      (await isUnmountedEndpointResponse(response))
    ) {
      return { detail: fallbackDetail, source: "MOCK_PREVIEW" };
    }

    if (!response.ok) {
      throw await parseApiError(response);
    }

    const body = (await response.json()) as ApiSuccess<StockoutDetailPayload>;
    if (body?.data && "historicalConsumption" in body.data) {
      return { detail: { ...body.data, isMockFixture: false }, source: "LIVE_API" };
    }
    if (!allowFallback) {
      throw new StockoutApiError(
        502,
        "INVALID_INTELLIGENCE_RESPONSE",
        "Database-backed forecast detail is unavailable.",
      );
    }
    return { detail: fallbackDetail, source: "MOCK_PREVIEW" };
  } catch (error) {
    if (!allowFallback || error instanceof StockoutApiError) throw error;
    return { detail: fallbackDetail, source: "MOCK_PREVIEW" };
  }
}

export async function recalculateStockoutForecasts(params: {
  facilityIds?: string[];
  medicineIds?: string[];
}): Promise<{
  status: "COMPLETED" | "UNAVAILABLE";
  calculatedAt?: string;
  message: string;
}> {
  try {
    const response = await fetch("/api/v1/intelligence/recalculate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
    });

    if (response.status === 404 || response.status === 501) {
      return {
        status: "UNAVAILABLE",
        message:
          "The forecast recalculation service is unavailable.",
      };
    }

    if (!response.ok) {
      throw await parseApiError(response);
    }

    const body = (await response.json()) as ApiSuccess<{
      jobStatus: string;
      calculatedAt: string;
    }>;
    return {
      status: "COMPLETED",
      calculatedAt: body.data?.calculatedAt,
      message: `Forecast recalculation completed at ${formatUtcDateTime(body.data?.calculatedAt)}.`,
    };
  } catch (error) {
    if (error instanceof StockoutApiError) throw error;
    return {
      status: "UNAVAILABLE",
      message:
        "The forecast recalculation service is unreachable.",
    };
  }
}
