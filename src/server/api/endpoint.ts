import { readBoundedJson } from "./request-body";
import { consumeRateLimit } from "./rate-limit";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { uuidSchema } from "@/contracts/common";
import { requirePrincipal } from "@/server/auth/session";
import { requireScope } from "@/server/permissions/policy";
import { getDb } from "@/server/db/client";
import { fixedClock, getClock } from "@/server/clock";
import { ApiFailure, errorResponse } from "./errors";
import type { ServiceContext } from "@/server/services/context";
type Input = {
  params: Record<string, string>;
  query: Record<string, string>;
  body: unknown;
};
export function endpoint(
  handler: (ctx: ServiceContext, input: Input) => Promise<unknown>,
  options: {
    paginated?: boolean;
    facilityScoped?: boolean;
    allowQuery?: boolean;
    rateLimit?: boolean;
    evaluatorReadOnlyPost?: boolean;
  } = {},
) {
  const {
    paginated = false,
    facilityScoped = false,
    allowQuery = paginated,
  } = options;
  return async (
    request: Request,
    context: { params: Promise<Record<string, string>> },
  ) => {
    const requestId = randomUUID();
    try {
      const actor = await requirePrincipal();
      if (
        actor.isEvaluator &&
        !["GET", "HEAD"].includes(request.method) &&
        !(request.method === "POST" && options.evaluatorReadOnlyPost)
      )
        throw new ApiFailure(
          403,
          "FORBIDDEN",
          "Evaluator demonstration is read-only.",
        );
      const params: Record<string, string> = {};
      for (const [key, value] of Object.entries((await context?.params) ?? {}))
        params[key] = uuidSchema.parse(value);
      if (facilityScoped && params.facilityId)
        requireScope(actor, params.facilityId);
      const url = new URL(request.url);
      if (
        options.rateLimit &&
        !consumeRateLimit(`operation:${actor.id}:${url.pathname}`, 20)
      )
        throw new ApiFailure(
          429,
          "RATE_LIMITED",
          "Too many requests. Retry in one minute.",
        );
      const query: Record<string, string> = {};
      for (const [key, value] of url.searchParams) {
        if (key in query)
          throw new ApiFailure(
            422,
            "VALIDATION_ERROR",
            "Duplicate query parameter.",
          );
        query[key] = value;
      }
      if (!allowQuery) z.strictObject({}).parse(query);
      let body: unknown;
      if (!["GET", "HEAD"].includes(request.method)) {
        const origin = request.headers.get("origin");
        const allowedOrigin = process.env.NEXTAUTH_URL
          ? new URL(process.env.NEXTAUTH_URL).origin
          : url.origin;
        if (
          request.headers.get("sec-fetch-site") === "cross-site" ||
          (origin && origin !== allowedOrigin)
        )
          throw new ApiFailure(
            403,
            "FORBIDDEN",
            "Cross-origin mutation denied.",
          );
        if (
          request.headers.get("content-type")?.split(";")[0].trim() !==
          "application/json"
        )
          throw new ApiFailure(
            415,
            "UNSUPPORTED_MEDIA_TYPE",
            "Send application/json.",
          );
        body = await readBoundedJson(request);
      }
      const data = await handler(
        {
          actor,
          db: getDb(),
          clock: fixedClock(getClock().now().toISOString()),
          requestId,
        },
        { params, query, body },
      );
      return Response.json(paginated ? data : { data, meta: { requestId } }, {
        headers: { "Cache-Control": "no-store", "X-Request-Id": requestId },
      });
    } catch (error) {
      return errorResponse(error, requestId);
    }
  };
}
