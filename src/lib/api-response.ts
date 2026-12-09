import type { z } from "zod";

/** Untrusted API error envelopes are decoded once before domain-specific mapping. */
export interface ApiErrorFields {
  code?: string;
  message?: string;
  requestId?: string;
  details?: unknown;
}

export function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

export function asNullableString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

export function asNumber(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

export function asNullableNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function asNonemptyString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}

export async function readApiError(
  response: Response,
): Promise<ApiErrorFields> {
  const payload: unknown = await response.json().catch(() => null);
  const error = asRecord(asRecord(payload).error);
  return {
    ...(typeof error.code === "string" ? { code: error.code } : {}),
    ...(typeof error.message === "string" ? { message: error.message } : {}),
    ...(typeof error.requestId === "string"
      ? { requestId: error.requestId }
      : {}),
    ...("details" in error ? { details: error.details } : {}),
  };
}

/** Decode a success body once, preserving each adapter's public error type. */
export async function readApiResponse<T>(
  response: Response,
  schema: z.ZodType<T>,
  invalidResponse: (requestId?: string) => Error,
): Promise<T> {
  const payload: unknown = await response.json().catch(() => null);
  return parseApiResponse(payload, schema, invalidResponse);
}

export function parseApiResponse<T>(
  payload: unknown,
  schema: z.ZodType<T>,
  invalidResponse: (requestId?: string) => Error,
): T {
  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    const requestId = asRecord(asRecord(payload).meta).requestId;
    throw invalidResponse(
      typeof requestId === "string" ? requestId : undefined,
    );
  }
  return parsed.data;
}

/** A structured 404 is an application error. Preserve its body for the caller. */
export async function isUnmountedEndpointResponse(
  response: Response,
): Promise<boolean> {
  if (response.status === 405 || response.status === 501) return true;
  if (response.status !== 404) return false;
  if (!response.headers.get("content-type")?.includes("application/json"))
    return true;
  return (await readApiError(response.clone())).code === undefined;
}

export function createIdempotencyKey(prefix: string): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Derive a retry-stable action key without truncating distinct request identities. */
export async function deriveIdempotencyKey(
  key: string,
  action: string,
): Promise<string> {
  const combined = `${key}-${action}`;
  if (combined.length <= 128) return combined;
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify([key, action])),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

const commonErrorCodes: Readonly<Record<number, string>> = {
  401: "UNAUTHENTICATED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
};

export function defaultApiErrorCode(
  status: number,
  overrides: Readonly<Record<number, string>> = {},
): string {
  return overrides[status] ?? commonErrorCodes[status] ?? "INTERNAL_ERROR";
}

export function defaultApiErrorMessage(
  status: number,
  messages: Readonly<Record<number, string>> = {},
): string {
  return (
    messages[status] ??
    (status === 401
      ? "Authentication required."
      : `Request failed with status ${status}.`)
  );
}

export interface ClientErrorState {
  kind: "error" | "forbidden";
  code: string;
  message: string;
  requestId?: string;
  unmounted?: boolean;
}

export function toClientErrorState(
  error: unknown,
  fallbackMessage: string,
): ClientErrorState {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    "message" in error
  ) {
    const e = error as {
      status?: unknown;
      code?: unknown;
      message?: unknown;
      requestId?: unknown;
      unmountedRoute?: unknown;
    };
    return {
      kind: e.status === 403 ? "forbidden" : "error",
      code: typeof e.code === "string" ? e.code : "INTERNAL_ERROR",
      message: typeof e.message === "string" ? e.message : fallbackMessage,
      requestId: typeof e.requestId === "string" ? e.requestId : undefined,
      unmounted: e.unmountedRoute === true ? true : undefined,
    };
  }
  return {
    kind: "error",
    code: "INTERNAL_ERROR",
    message: fallbackMessage,
  };
}
