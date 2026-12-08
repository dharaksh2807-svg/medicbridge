import "server-only";
import {
  Prisma,
  type MedicineBatch,
  type LedgerEventType,
} from "@/generated/prisma/client";
import { receiptSchema, bucketsSchema } from "@/contracts/inventory";
import {
  adjustmentSchema,
  consumptionSchema,
  quarantineSchema,
} from "@/contracts/core";
import {
  requireInventoryWrite,
  requireScope,
} from "@/server/permissions/policy";
import {
  activeStockTargets,
  audit,
  dateOnly,
  exists,
  fail,
  facilityDate,
  lock,
  mutation,
  type ServiceContext,
  type Tx,
} from "./context";
import { batchDTO, consumptionDTO } from "./dto";

export async function lockBatches(tx: Tx, ids: string[]) {
  if (ids.length)
    await tx.$queryRaw(
      Prisma.sql`SELECT id FROM "MedicineBatch" WHERE id IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))}) ORDER BY id FOR UPDATE`,
    );
}
/** Prototype-wide per-medicine ordering also protects absent recipient batch rows. */
export async function lockMedicineStock(tx: Tx, medicineIds: string[]) {
  for (const id of [...new Set(medicineIds)].sort())
    await lock(tx, `stock-medicine:${id}`);
}
export async function readBatch(tx: Tx, ctx: ServiceContext, id: string) {
  const batch = exists(
    await tx.medicineBatch.findUnique({
      where: { id },
      include: { facility: true },
    }),
  );
  requireScope(ctx.actor, batch.facilityId);
  return batchDTO(batch, batch.facility.timezone, ctx.clock.now());
}
type Deltas = {
  physicalDelta?: number;
  reservedDelta?: number;
  quarantinedDelta?: number;
  expiredDelta?: number;
};
export async function move(
  tx: Tx,
  ctx: ServiceContext,
  batch: MedicineBatch,
  eventType: LedgerEventType,
  deltas: Deltas,
  operation: { reason: string; idempotencyKey: string },
  referenceType: string,
  referenceId: string,
) {
  const quantities = bucketsSchema.parse({
    physicalQuantity: batch.physicalQuantity + (deltas.physicalDelta ?? 0),
    reservedQuantity: batch.reservedQuantity + (deltas.reservedDelta ?? 0),
    quarantinedQuantity:
      batch.quarantinedQuantity + (deltas.quarantinedDelta ?? 0),
    expiredQuantity: batch.expiredQuantity + (deltas.expiredDelta ?? 0),
  });
  await tx.medicineBatch.update({
    where: { id: batch.id },
    data: { ...quantities, version: { increment: 1 }, updatedAt: ctx.clock.now() },
  });
  await tx.inventoryLedgerEntry.create({
    data: {
      ...deltas,
      eventType,
      batchId: batch.id,
      facilityId: batch.facilityId,
      medicineId: batch.medicineId,
      actorUserId: ctx.actor.id,
      reason: operation.reason,
      idempotencyKey: operation.idempotencyKey,
      referenceType,
      referenceId,
      createdAt: ctx.clock.now(),
    },
  });
}
/** Shared by direct and purchase-order receipts; caller must already have stock authority. */
export async function receiveBatch(
  tx: Tx,
  ctx: ServiceContext,
  input: {
    facilityId: string;
    medicineId: string;
    batchNumber: string;
    expiryDate: string;
    quantity: number;
    reason: string;
    idempotencyKey: string;
  },
  referenceType: string,
  referenceId: string,
) {
  await lockMedicineStock(tx, [input.medicineId]);
  const { facility, medicine } = await activeStockTargets(
    tx,
    input.facilityId,
    input.medicineId,
  );
  if (input.expiryDate < facilityDate(ctx.clock.now(), facility.timezone))
    fail(
      422,
      "BATCH_INELIGIBLE",
      "Cannot receive an expired batch as usable stock.",
    );
  if (
    !medicine.storageRequirements.every((s) =>
      facility.storageCapabilities.includes(s),
    )
  )
    fail(
      422,
      "STORAGE_INCOMPATIBLE",
      "Facility storage does not satisfy medicine requirements.",
    );
  await lock(
    tx,
    `batch:${input.facilityId}:${input.medicineId}:${input.batchNumber}`,
  );
  let batch = await tx.medicineBatch.findUnique({
    where: {
      facilityId_medicineId_batchNumber: {
        facilityId: input.facilityId,
        medicineId: input.medicineId,
        batchNumber: input.batchNumber,
      },
    },
  });
  if (batch) {
    await lockBatches(tx, [batch.id]);
    batch = exists(
      await tx.medicineBatch.findUnique({ where: { id: batch.id } }),
    );
    if (dateOnly(batch.expiryDate) !== input.expiryDate)
      fail(
        409,
        "BATCH_EXPIRY_MISMATCH",
        "Existing batch has a different expiry date.",
      );
    if (batch.qualityStatus !== "RELEASED")
      fail(422, "BATCH_INELIGIBLE", "Existing batch is not released.");
  } else
    batch = await tx.medicineBatch.create({
      data: {
        facilityId: input.facilityId,
        medicineId: input.medicineId,
        batchNumber: input.batchNumber,
        expiryDate: new Date(input.expiryDate),
        receivedAt: ctx.clock.now(),
        qualityStatus: "RELEASED",
        storageStatus: "COMPLIANT",
      },
    });
  await move(
    tx,
    ctx,
    batch,
    "RECEIPT",
    { physicalDelta: input.quantity },
    input,
    referenceType,
    referenceId,
  );
  return batch.id;
}
export async function receiveInventory(ctx: ServiceContext, body: unknown) {
  const input = receiptSchema.parse(body);
  requireInventoryWrite(ctx.actor, input.facilityId);
  return mutation(
    ctx,
    "INVENTORY_RECEIPT",
    "MedicineBatch",
    input,
    undefined,
    async (tx, id) => {
      const batchId = await receiveBatch(
        tx,
        ctx,
        input,
        "INVENTORY_RECEIPT",
        id,
      );
      await audit(
        tx,
        ctx,
        "RECEIPT",
        "MedicineBatch",
        batchId,
        input.reason,
        input.facilityId,
      );
      return batchId;
    },
    (tx, id) => readBatch(tx, ctx, id),
  );
}
export async function consumeInventory(ctx: ServiceContext, body: unknown) {
  const input = consumptionSchema.parse(body);
  requireInventoryWrite(ctx.actor, input.facilityId);
  return mutation(
    ctx,
    "CONSUMPTION",
    "ConsumptionRecord",
    input,
    undefined,
    async (tx, id) => {
      await lockMedicineStock(tx, [input.medicineId]);
      const { facility } = await activeStockTargets(
        tx,
        input.facilityId,
        input.medicineId,
      );
      const consumedAt = new Date(input.consumedAt);
      if (consumedAt > ctx.clock.now())
        fail(422, "VALIDATION_ERROR", "Consumption cannot be future dated.");
      await lockBatches(
        tx,
        input.batchAllocations.map((b) => b.batchId),
      );
      for (const allocation of input.batchAllocations) {
        const batch = exists(
          await tx.medicineBatch.findUnique({
            where: { id: allocation.batchId },
          }),
        );
        if (
          batch.facilityId !== input.facilityId ||
          batch.medicineId !== input.medicineId
        )
          fail(
            422,
            "BATCH_MISMATCH",
            "Batch does not match the requested facility and medicine.",
          );
        if (
          batch.receivedAt > consumedAt ||
          batch.qualityStatus !== "RELEASED" ||
          dateOnly(batch.expiryDate) <
            facilityDate(ctx.clock.now(), facility.timezone)
        )
          fail(
            422,
            "BATCH_INELIGIBLE",
            "Batch is not eligible for consumption.",
          );
        if (
          allocation.quantity >
          batchDTO(batch, facility.timezone, ctx.clock.now())
            .usableAvailableQuantity
        )
          fail(
            409,
            "INSUFFICIENT_STOCK",
            "Quantity exceeds eligible available stock.",
          );
        await move(
          tx,
          ctx,
          batch,
          "CONSUMPTION",
          { physicalDelta: -allocation.quantity },
          input,
          "ConsumptionRecord",
          id,
        );
      }
      await tx.consumptionRecord.create({
        data: {
          id,
          facilityId: input.facilityId,
          medicineId: input.medicineId,
          consumedOn: new Date(facilityDate(consumedAt, facility.timezone)),
          quantity: input.batchAllocations.reduce((n, b) => n + b.quantity, 0),
          source: "SYNTHETIC_OPERATION",
          confidence: null,
          createdAt: ctx.clock.now(),
        },
      });
      await audit(
        tx,
        ctx,
        "CONSUMPTION",
        "ConsumptionRecord",
        id,
        input.reason,
        input.facilityId,
      );
    },
    async (tx, id) =>
      consumptionDTO(
        exists(await tx.consumptionRecord.findUnique({ where: { id } })),
      ),
  );
}
export async function adjustInventory(ctx: ServiceContext, body: unknown) {
  const input = adjustmentSchema.parse(body);
  requireInventoryWrite(ctx.actor, input.facilityId);
  return mutation(
    ctx,
    "ADJUSTMENT",
    "MedicineBatch",
    input,
    input.batchId,
    async (tx) => {
      const target = exists(await tx.medicineBatch.findUnique({ where: { id: input.batchId } }));
      await lockMedicineStock(tx, [target.medicineId]);
      await lockBatches(tx, [input.batchId]);
      const batch = exists(
        await tx.medicineBatch.findUnique({
          where: { id: input.batchId },
          include: { facility: true },
        }),
      );
      if (batch.facilityId !== input.facilityId)
        fail(422, "BATCH_MISMATCH", "Batch does not belong to facility.");
      await activeStockTargets(tx, batch.facilityId, batch.medicineId);
      if (
        batch.qualityStatus !== "RELEASED" ||
        dateOnly(batch.expiryDate) <
          facilityDate(ctx.clock.now(), batch.facility.timezone)
      )
        fail(
          422,
          "BATCH_INELIGIBLE",
          "Adjust usable stock only; blocked stock requires a write-off workflow.",
        );
      if (
        -input.quantityDelta >
        batchDTO(batch, batch.facility.timezone, ctx.clock.now())
          .usableAvailableQuantity
      )
        fail(409, "INSUFFICIENT_STOCK", "Adjustment exceeds eligible stock.");
      await move(
        tx,
        ctx,
        batch,
        input.quantityDelta > 0 ? "ADJUSTMENT_IN" : "ADJUSTMENT_OUT",
        { physicalDelta: input.quantityDelta },
        input,
        "MedicineBatch",
        batch.id,
      );
      await audit(
        tx,
        ctx,
        "ADJUSTMENT",
        "MedicineBatch",
        batch.id,
        input.reason,
        batch.facilityId,
      );
    },
    (tx, id) => readBatch(tx, ctx, id),
  );
}
export async function quarantineBatch(
  ctx: ServiceContext,
  batchId: string,
  body: unknown,
  release = false,
) {
  const input = quarantineSchema.parse(body);
  const existing = exists(
    await ctx.db.medicineBatch.findUnique({ where: { id: batchId } }),
  );
  requireInventoryWrite(ctx.actor, existing.facilityId);
  const action = release ? "RELEASE_QUARANTINE" : "QUARANTINE";
  return mutation(
    ctx,
    action,
    "MedicineBatch",
    input,
    batchId,
    async (tx) => {
      await lockMedicineStock(tx, [existing.medicineId]);
      await lockBatches(tx, [batchId]);
      const batch = exists(
        await tx.medicineBatch.findUnique({
          where: { id: batchId },
          include: { facility: true },
        }),
      );
      const available = release
        ? batch.quarantinedQuantity
        : batchDTO(batch, batch.facility.timezone, ctx.clock.now())
            .usableAvailableQuantity;
      if (input.quantity > available)
        fail(
          409,
          "INSUFFICIENT_STOCK",
          "Quantity exceeds the eligible source bucket.",
        );
      await move(
        tx,
        ctx,
        batch,
        action,
        { quarantinedDelta: release ? -input.quantity : input.quantity },
        input,
        "MedicineBatch",
        batchId,
      );
      await audit(
        tx,
        ctx,
        action,
        "MedicineBatch",
        batchId,
        input.reason,
        batch.facilityId,
      );
    },
    (tx, id) => readBatch(tx, ctx, id),
  );
}
