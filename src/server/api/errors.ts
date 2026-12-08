import { randomUUID } from "node:crypto";
import { ZodError } from "zod";
import type { ApiError } from "@/contracts/common";
export class ApiFailure extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
export function errorResponse(
  error: unknown,
  requestId: string = randomUUID(),
): Response {
  if (
    error &&
    typeof error === "object" &&
    "code" in error &&
    error.code === "P2010" &&
    "meta" in error
  ) {
    const meta = error.meta;
    if (
      meta &&
      typeof meta === "object" &&
      "code" in meta &&
      ["40P01", "40001", "55P03"].includes(String(meta.code))
    )
      error = new ApiFailure(
        409,
        "CONCURRENT_MODIFICATION",
        "Concurrent change; retry with the same idempotency key.",
      );
  }
  if (error && typeof error === "object" && "code" in error) {
    const mapped: Record<string, [number, string, string]> = {
      P2002: [
        409,
        "DUPLICATE_RECORD",
        "A record with this identity already exists.",
      ],
      P2003: [422, "INVALID_REFERENCE", "A referenced record is invalid."],
      P2025: [404, "NOT_FOUND", "Record not found."],
      P2034: [
        409,
        "CONCURRENT_MODIFICATION",
        "Concurrent change; retry with the same idempotency key.",
      ],
    };
    const match = mapped[String(error.code)];
    if (match) error = new ApiFailure(...match);
  }
  const status =
    error instanceof ApiFailure
      ? error.status
      : error instanceof ZodError
        ? 422
        : 500;
  const body: ApiError = {
    error: {
      code:
        error instanceof ApiFailure
          ? error.code
          : error instanceof ZodError
            ? "VALIDATION_ERROR"
            : "INTERNAL_ERROR",
      message:
        error instanceof ApiFailure
          ? error.message
          : error instanceof ZodError
            ? "Invalid request."
            : "The request could not be completed.",
      requestId,
    },
  };
  // Never serialize database errors, connection strings, credentials or submitted values.
  return Response.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      ...(status === 429 ? { "Retry-After": "60" } : {}),
    },
  });
}
