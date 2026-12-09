import { z } from "zod";
import {
  apiSuccessResponseSchema,
  paginatedResponseSchema,
  responsePaginationSchema,
} from "@/contracts/api-responses";
import {
  facilityResponseSchema,
  medicineResponseSchema,
} from "@/contracts/catalogue-responses";
import {
  batchResponseSchema,
  consumptionResponseSchema,
  inventoryPositionResponseSchema,
  ledgerEntryResponseSchema,
} from "@/contracts/inventory-responses";
import {
  readApiError,
  readApiResponse,
  defaultApiErrorCode,
} from "@/lib/api-response";
import type { ApiError, ApiSuccess, Paginated } from "@/contracts/common";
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

function buildQuery(
  params: Record<string, string | number | undefined>,
): string {
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && String(value).trim() !== "") {
      sp.set(key, String(value));
    }
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : "";
}

async function requestJson<T>(
  url: string,
  schema: z.ZodType<T>,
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

  if (response.ok) {
    try {
      const data = await readApiResponse(
        response,
        schema,
        (requestId) =>
          new ApiClientError(
            502,
            "INVALID_RESPONSE",
            "Invalid inventory API response.",
            requestId,
          ),
      );
      return { ok: true, status: response.status, data, source: "LIVE_API" };
    } catch (error) {
      if (!(error instanceof ApiClientError)) throw error;
      return {
        ok: false,
        status: error.status,
        unmountedRoute: false,
        error: {
          code: error.code,
          message: error.message,
          requestId: error.requestId ?? "client-invalid-response",
        },
      };
    }
  }

  const error = await readApiError(response);
  if (error.code !== undefined && error.message !== undefined) {
    return {
      ok: false,
      status: response.status,
      unmountedRoute: false,
      error: {
        ...error,
        code: error.code,
        message: error.message,
        requestId: error.requestId ?? `http-${response.status}`,
      },
    };
  }

  // Next.js returns an HTML or empty 404 when a route handler has not been mounted yet.
  const isUnmounted = response.status === 404;
  return {
    ok: false,
    status: response.status,
    unmountedRoute: isUnmounted,
    error: {
      code: isUnmounted
        ? "ROUTE_NOT_MOUNTED"
        : defaultApiErrorCode(response.status),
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
  return requestJson(
    `/api/v1/medicines${query}`,
    paginatedResponseSchema(medicineResponseSchema),
  );
}

export async function fetchMedicineById(
  medicineId: string,
): Promise<ApiCallResult<ApiSuccess<MedicineDTO>>> {
  return requestJson(
    `/api/v1/medicines/${encodeURIComponent(medicineId)}`,
    apiSuccessResponseSchema(medicineResponseSchema),
  );
}

export async function fetchFacilities(
  params: {
    page?: number;
    pageSize?: number;
    q?: string;
  } = {},
): Promise<ApiCallResult<Paginated<FacilityDTO>>> {
  const query = buildQuery({
    page: params.page ?? 1,
    pageSize: params.pageSize ?? 50,
    q: params.q,
  });
  return requestJson(
    `/api/v1/facilities${query}`,
    paginatedResponseSchema(facilityResponseSchema),
  );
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
  return requestJson(
    `/api/v1/facilities/${encodeURIComponent(facilityId)}/inventory${query}`,
    paginatedResponseSchema(inventoryPositionResponseSchema),
  );
}

export async function fetchFacilityMedicineBatches(
  facilityId: string,
  medicineId: string,
): Promise<ApiCallResult<ApiSuccess<BatchDTO[]> | Paginated<BatchDTO>>> {
  return requestJson(
    `/api/v1/facilities/${encodeURIComponent(facilityId)}/medicines/${encodeURIComponent(medicineId)}/batches`,
    apiSuccessResponseSchema(z.array(batchResponseSchema)).extend({
      pagination: responsePaginationSchema.optional(),
    }),
  );
}

export async function fetchBatchById(
  batchId: string,
): Promise<ApiCallResult<ApiSuccess<BatchDTO>>> {
  return requestJson(
    `/api/v1/batches/${encodeURIComponent(batchId)}`,
    apiSuccessResponseSchema(batchResponseSchema),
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
  return requestJson(
    `/api/v1/facilities/${encodeURIComponent(facilityId)}/ledger${query}`,
    paginatedResponseSchema(ledgerEntryResponseSchema),
  );
}

export async function postInventoryReceipt(
  body: ReceiptMutationInput,
): Promise<ApiCallResult<ApiSuccess<unknown>>> {
  return requestJson(
    "/api/v1/inventory/receipts",
    apiSuccessResponseSchema(batchResponseSchema),
    {
      method: "POST",
      body: JSON.stringify(body),
    },
  );
}

export async function postInventoryConsumption(
  body: ConsumptionMutationInput,
): Promise<ApiCallResult<ApiSuccess<unknown>>> {
  return requestJson(
    "/api/v1/inventory/consumption",
    apiSuccessResponseSchema(consumptionResponseSchema),
    {
      method: "POST",
      body: JSON.stringify(body),
    },
  );
}

export async function postInventoryAdjustment(
  body: AdjustmentMutationInput,
): Promise<ApiCallResult<ApiSuccess<unknown>>> {
  return requestJson(
    "/api/v1/inventory/adjustments",
    apiSuccessResponseSchema(batchResponseSchema),
    {
      method: "POST",
      body: JSON.stringify(body),
    },
  );
}

export async function postBatchQuarantine(
  batchId: string,
  body: QuarantineMutationInput,
): Promise<ApiCallResult<ApiSuccess<BatchDTO>>> {
  return requestJson(
    `/api/v1/batches/${encodeURIComponent(batchId)}/quarantine`,
    apiSuccessResponseSchema(batchResponseSchema),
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
  return requestJson(
    `/api/v1/batches/${encodeURIComponent(batchId)}/release-quarantine`,
    apiSuccessResponseSchema(batchResponseSchema),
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
