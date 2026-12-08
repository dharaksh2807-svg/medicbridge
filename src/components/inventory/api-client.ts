import type {
  ApiError,
  ApiSuccess,
  Paginated,
} from "@/contracts/common";
import type {
  BatchDTO,
  FacilityDTO,
  InventoryPositionDTO,
  LedgerEntryDTO,
  MedicineDTO,
} from "@/contracts/dto";

export type ApiResponseSource = "LIVE_API" | "UNMOUNTED_ROUTE_404";

export type ApiCallResult<T> =
  | { ok: true; status: number; data: T; source: "LIVE_API" }
  | {
      ok: false;
      status: number;
      unmountedRoute: boolean;
      error: ApiError["error"];
    };

export class ApiClientError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly requestId?: string,
    public readonly details?: unknown,
    public readonly unmountedRoute = false,
  ) {
    super(message);
    this.name = "ApiClientError";
  }
}

export type MedicineListParams = {
  page?: number;
  pageSize?: number;
  q?: string;
  category?: string;
  criticality?: string;
};

export type FacilityInventoryParams = {
  medicineId?: string;
  q?: string;
  page?: number;
  pageSize?: number;
};

export type FacilityLedgerParams = {
  page?: number;
  pageSize?: number;
  batchId?: string;
  medicineId?: string;
  eventType?: string;
};

export type ReceiptMutationInput = {
  facilityId: string;
  medicineId: string;
  batchNumber: string;
  expiryDate: string;
  quantity: number;
  reason: string;
  idempotencyKey: string;
};

export type ConsumptionMutationInput = {
  facilityId: string;
  medicineId: string;
  batchAllocations: Array<{ batchId: string; quantity: number }>;
  consumedAt: string;
  reason: string;
  idempotencyKey: string;
};

export type AdjustmentMutationInput = {
  facilityId: string;
  batchId: string;
  quantityDelta: number;
  reason: string;
  idempotencyKey: string;
};

export type QuarantineMutationInput = {
  quantity: number;
  reason: string;
  idempotencyKey: string;
};

function buildQuery(params: Record<string, string | number | undefined>): string {
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && String(value).trim() !== "") {
      sp.set(key, String(value));
    }
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : "";
}

function isStructuredApiError(payload: unknown): payload is ApiError {
  if (!payload || typeof payload !== "object") return false;
  const err = (payload as { error?: unknown }).error;
  if (!err || typeof err !== "object") return false;
  return (
    typeof (err as { code?: unknown }).code === "string" &&
    typeof (err as { message?: unknown }).message === "string"
  );
}

async function requestJson<T>(
  url: string,
  init?: RequestInit,
): Promise<ApiCallResult<T>> {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      cache: "no-store",
      headers: {
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    return {
      ok: false,
      status: 0,
      unmountedRoute: false,
      error: {
        code: "NETWORK_ERROR",
        message: "Unable to reach the MediBridge API server.",
        requestId: "client-network",
      },
    };
  }

  let parsed: unknown = null;
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    try {
      parsed = await response.json();
    } catch {
      parsed = null;
    }
  }

  if (response.ok) {
    return {
      ok: true,
      status: response.status,
      data: parsed as T,
      source: "LIVE_API",
    };
  }

  if (isStructuredApiError(parsed)) {
    return {
      ok: false,
      status: response.status,
      unmountedRoute: false,
      error: parsed.error,
    };
  }

  // Next.js returns an HTML or empty 404 when a route handler has not been mounted yet.
  const isUnmounted = response.status === 404;
  return {
    ok: false,
    status: response.status,
    unmountedRoute: isUnmounted,
    error: {
      code:
        response.status === 401
          ? "UNAUTHENTICATED"
          : response.status === 403
            ? "FORBIDDEN"
            : isUnmounted
              ? "ROUTE_NOT_MOUNTED"
              : "INTERNAL_ERROR",
      message: isUnmounted
        ? `Approved API endpoint (${url.split("?")[0]}) is not yet mounted in this branch.`
        : `Request failed with HTTP ${response.status}.`,
      requestId: `http-${response.status}`,
    },
  };
}

export async function fetchMedicines(
  params: MedicineListParams = {},
): Promise<ApiCallResult<Paginated<MedicineDTO>>> {
  const query = buildQuery({
    page: params.page ?? 1,
    pageSize: params.pageSize ?? 25,
    q: params.q,
    category: params.category,
    criticality: params.criticality,
  });
  return requestJson<Paginated<MedicineDTO>>(`/api/v1/medicines${query}`);
}

export async function fetchMedicineById(
  medicineId: string,
): Promise<ApiCallResult<ApiSuccess<MedicineDTO>>> {
  return requestJson<ApiSuccess<MedicineDTO>>(
    `/api/v1/medicines/${encodeURIComponent(medicineId)}`,
  );
}

export async function fetchFacilities(params: {
  page?: number;
  pageSize?: number;
  q?: string;
} = {}): Promise<ApiCallResult<Paginated<FacilityDTO>>> {
  const query = buildQuery({
    page: params.page ?? 1,
    pageSize: params.pageSize ?? 50,
    q: params.q,
  });
  return requestJson<Paginated<FacilityDTO>>(`/api/v1/facilities${query}`);
}

export async function fetchFacilityInventory(
  facilityId: string,
  params: FacilityInventoryParams = {},
): Promise<ApiCallResult<Paginated<InventoryPositionDTO>>> {
  const query = buildQuery({
    medicineId: params.medicineId,
    q: params.q,
    page: params.page ?? 1,
    pageSize: params.pageSize ?? 50,
  });
  return requestJson<Paginated<InventoryPositionDTO>>(
    `/api/v1/facilities/${encodeURIComponent(facilityId)}/inventory${query}`,
  );
}

export async function fetchFacilityMedicineBatches(
  facilityId: string,
  medicineId: string,
): Promise<ApiCallResult<ApiSuccess<BatchDTO[]> | Paginated<BatchDTO>>> {
  return requestJson<ApiSuccess<BatchDTO[]> | Paginated<BatchDTO>>(
    `/api/v1/facilities/${encodeURIComponent(facilityId)}/medicines/${encodeURIComponent(medicineId)}/batches`,
  );
}

export async function fetchBatchById(
  batchId: string,
): Promise<ApiCallResult<ApiSuccess<BatchDTO>>> {
  return requestJson<ApiSuccess<BatchDTO>>(
    `/api/v1/batches/${encodeURIComponent(batchId)}`,
  );
}

export async function fetchFacilityLedger(
  facilityId: string,
  params: FacilityLedgerParams = {},
): Promise<ApiCallResult<Paginated<LedgerEntryDTO>>> {
  const query = buildQuery({
    page: params.page ?? 1,
    pageSize: params.pageSize ?? 50,
    batchId: params.batchId,
    medicineId: params.medicineId,
    eventType: params.eventType,
  });
  return requestJson<Paginated<LedgerEntryDTO>>(
    `/api/v1/facilities/${encodeURIComponent(facilityId)}/ledger${query}`,
  );
}

export async function postInventoryReceipt(
  body: ReceiptMutationInput,
): Promise<ApiCallResult<ApiSuccess<unknown>>> {
  return requestJson<ApiSuccess<unknown>>("/api/v1/inventory/receipts", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function postInventoryConsumption(
  body: ConsumptionMutationInput,
): Promise<ApiCallResult<ApiSuccess<unknown>>> {
  return requestJson<ApiSuccess<unknown>>("/api/v1/inventory/consumption", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function postInventoryAdjustment(
  body: AdjustmentMutationInput,
): Promise<ApiCallResult<ApiSuccess<unknown>>> {
  return requestJson<ApiSuccess<unknown>>("/api/v1/inventory/adjustments", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function postBatchQuarantine(
  batchId: string,
  body: QuarantineMutationInput,
): Promise<ApiCallResult<ApiSuccess<BatchDTO>>> {
  return requestJson<ApiSuccess<BatchDTO>>(
    `/api/v1/batches/${encodeURIComponent(batchId)}/quarantine`,
    {
      method: "POST",
      body: JSON.stringify(body),
    },
  );
}

export async function postBatchReleaseQuarantine(
  batchId: string,
  body: QuarantineMutationInput,
): Promise<ApiCallResult<ApiSuccess<BatchDTO>>> {
  return requestJson<ApiSuccess<BatchDTO>>(
    `/api/v1/batches/${encodeURIComponent(batchId)}/release-quarantine`,
    {
      method: "POST",
      body: JSON.stringify(body),
    },
  );
}

export function unwrapBatchListResponse(
  payload: ApiSuccess<BatchDTO[]> | Paginated<BatchDTO>,
): BatchDTO[] {
  return Array.isArray(payload.data) ? payload.data : [];
}
