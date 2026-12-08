import "server-only";
import { extractFacilityDateFromTimestamp } from "@/domain/forecasting/date-utils";
import { createHash, randomUUID } from "node:crypto";
import type { Principal } from "@/contracts/auth";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import type { Clock } from "@/server/clock";
import { ApiFailure } from "@/server/api/errors";

export type ServiceContext = {
  db: PrismaClient;
  actor: Principal;
  clock: Clock;
  requestId: string;
};
export type Tx = Prisma.TransactionClient;
export function fail(status: number, code: string, message: string): never {
  throw new ApiFailure(status, code, message);
}
export function exists<T>(value: T | null): T {
  return value ?? fail(404, "NOT_FOUND", "Record not found.");
}
export function facilityDate(now: Date, timezone: string): string {
  return extractFacilityDateFromTimestamp(now.toISOString(), timezone);
}
export function dateOnly(value: Date) {
  return value.toISOString().slice(0, 10);
}
export function scopeFilter(ctx: ServiceContext, facilityId?: string) {
  if (facilityId) return facilityId;
  return ctx.actor.roles.includes("PLATFORM_ADMIN")
    ? undefined
    : { in: ctx.actor.facilityIds };
}
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.entries(value)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`)
      .join(",")}`;
  return JSON.stringify(value);
}
export async function lock(tx: Tx, key: string) {
  await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
}
export async function audit(
  tx: Tx,
  ctx: ServiceContext,
  action: string,
  entityType: string,
  entityId: string,
  reason: string,
  facilityId?: string,
) {
  await tx.auditEvent.create({
    data: {
      actorUserId: ctx.actor.id,
      action,
      entityType,
      entityId,
      facilityId,
      reason,
      requestId: ctx.requestId,
      createdAt: ctx.clock.now(),
    },
  });
}
/** Key lock serializes retries; identity and payload bind a key to its authenticated caller. */
export async function mutation<T>(
  ctx: ServiceContext,
  action: string,
  entityType: string,
  input: { idempotencyKey: string },
  targetId: string | undefined,
  write: (tx: Tx, id: string) => Promise<void | string>,
  read: (tx: Tx, id: string) => Promise<T>,
): Promise<T> {
  const requestHash = createHash("sha256")
    .update(
      canonical({ actorId: ctx.actor.id, targetId: targetId ?? null, input }),
    )
    .digest("hex");
  return ctx.db.$transaction(
    async (tx) => {
      await lock(tx, `idempotency:${input.idempotencyKey}`);
      const previous = await tx.idempotencyRecord.findUnique({
        where: { key: input.idempotencyKey },
      });
      if (previous) {
        if (previous.action !== action || previous.requestHash !== requestHash)
          fail(
            409,
            "IDEMPOTENCY_CONFLICT",
            "Key already used for a different request.",
          );
        return read(tx, previous.entityId);
      }
      const id = targetId ?? randomUUID();
      await tx.idempotencyRecord.create({
        data: {
          key: input.idempotencyKey,
          action,
          entityType,
          entityId: id,
          requestHash,
          createdAt: ctx.clock.now(),
        },
      });
      const actualId = (await write(tx, id)) ?? id;
      if (actualId !== id)
        await tx.idempotencyRecord.update({
          where: { key: input.idempotencyKey },
          data: { entityId: actualId },
        });
      return read(tx, actualId);
    },
    { timeout: 30000, maxWait: 10000 },
  );
}
export function readSnapshot<T>(
  ctx: ServiceContext,
  fn: (tx: Tx) => Promise<T>,
) {
  return ctx.db.$transaction(fn, {
    isolationLevel: "RepeatableRead",
    timeout: 30000,
    maxWait: 10000,
  });
}
export async function activeStockTargets(
  tx: Tx,
  facilityId: string,
  medicineId: string,
) {
  const facility = exists(
    await tx.facility.findUnique({ where: { id: facilityId } }),
  );
  const medicine = exists(
    await tx.medicine.findUnique({ where: { id: medicineId } }),
  );
  if (facility.status !== "ACTIVE" || !medicine.active)
    fail(422, "INACTIVE_RECORD", "Facility and medicine must be active.");
  return { facility, medicine };
}
