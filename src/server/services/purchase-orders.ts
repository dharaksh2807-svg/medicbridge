import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import {
  purchaseOrderCreateSchema,
  purchaseOrderActionSchema,
  purchaseOrderReceiptSchema,
  purchaseOrderListSchema,
} from "@/contracts/core";
import {
  requirePurchaseOrderPermission,
  requireScope,
} from "@/server/permissions/policy";
import {
  activeStockTargets,
  audit,
  exists,
  fail,
  mutation,
  readSnapshot,
  scopeFilter,
  type ServiceContext,
  type Tx,
} from "./context";
import { purchaseOrderDTO } from "./dto";
import { lockMedicineStock, receiveBatch } from "./inventory";
async function readOrder(tx: Tx, ctx: ServiceContext, id: string) {
  const order = exists(
    await tx.purchaseOrder.findUnique({
      where: { id },
      include: { purchaseOrderLine_purchaseOrder: { orderBy: { id: "asc" } } },
    }),
  );
  requireScope(ctx.actor, order.facilityId);
  return purchaseOrderDTO(order);
}
export async function getPurchaseOrder(ctx: ServiceContext, id: string) {
  return readOrder(ctx.db, ctx, id);
}
export async function listPurchaseOrders(
  ctx: ServiceContext,
  q: z.infer<typeof purchaseOrderListSchema>,
) {
  if (q.facilityId) requireScope(ctx.actor, q.facilityId);
  const where: Prisma.PurchaseOrderWhereInput = {
    facilityId: scopeFilter(ctx, q.facilityId),
    supplierId: q.supplierId,
    status: q.status,
    ...(q.q
      ? { supplier: { name: { contains: q.q, mode: "insensitive" } } }
      : {}),
  };
  return readSnapshot(ctx, async (tx) => ({
    data: (
      await tx.purchaseOrder.findMany({
        where,
        include: {
          purchaseOrderLine_purchaseOrder: { orderBy: { id: "asc" } },
        },
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      })
    ).map(purchaseOrderDTO),
    pagination: {
      page: q.page,
      pageSize: q.pageSize,
      total: await tx.purchaseOrder.count({ where }),
    },
  }));
}
export async function createPurchaseOrder(ctx: ServiceContext, body: unknown) {
  const input = purchaseOrderCreateSchema.parse(body);
  requirePurchaseOrderPermission(ctx.actor, "create", input.facilityId);
  return mutation(
    ctx,
    "PO_CREATE",
    "PurchaseOrder",
    input,
    undefined,
    async (tx, id) => {
      const supplier = exists(
        await tx.supplier.findUnique({
          where: { id: input.supplierId },
          include: { supplierMedicine_supplier: true },
        }),
      );
      if (supplier.status !== "ACTIVE")
        fail(422, "INACTIVE_RECORD", "Supplier is inactive.");
      const lines = [];
      for (const line of input.lines) {
        await activeStockTargets(tx, input.facilityId, line.medicineId);
        const offer = supplier.supplierMedicine_supplier.find(
          (m) => m.medicineId === line.medicineId,
        );
        if (!offer || offer.currency !== input.currency)
          fail(
            422,
            "SUPPLIER_INCOMPATIBLE",
            "Supplier has no compatible currency/medicine offer.",
          );
        if (line.unitCostMinor !== offer.unitCostMinor)
          fail(
            409,
            "PRICE_CHANGED",
            "Unit price must match the current synthetic supplier offer.",
          );
        if (
          line.quantity < offer.minimumOrderQuantity ||
          line.quantity % offer.packSize !== 0
        )
          fail(
            422,
            "INVALID_ORDER_QUANTITY",
            "Quantity must satisfy the supplier MOQ and pack size.",
          );
        lines.push({
          medicineId: line.medicineId,
          quantityOrdered: line.quantity,
          unitCostMinor: offer.unitCostMinor,
          packSizeSnapshot: offer.packSize,
        });
      }
      await tx.purchaseOrder.create({
        data: {
          id,
          facilityId: input.facilityId,
          supplierId: input.supplierId,
          currency: input.currency,
          subtotalMinor: lines.reduce(
            (n, l) => n + l.quantityOrdered * l.unitCostMinor,
            0,
          ),
          expectedDeliveryAt: input.expectedDeliveryAt
            ? new Date(input.expectedDeliveryAt)
            : null,
          createdById: ctx.actor.id,
          createdAt: ctx.clock.now(),
          purchaseOrderLine_purchaseOrder: { create: lines },
        },
      });
      await audit(
        tx,
        ctx,
        "PO_CREATE",
        "PurchaseOrder",
        id,
        input.reason,
        input.facilityId,
      );
    },
    (tx, id) => readOrder(tx, ctx, id),
  );
}
export async function transitionPurchaseOrder(
  ctx: ServiceContext,
  id: string,
  action: "submit" | "approve",
  body: unknown,
) {
  const input = purchaseOrderActionSchema.parse(body);
  const original = await readOrder(ctx.db, ctx, id);
  requirePurchaseOrderPermission(
    ctx.actor,
    action,
    original.facilityId,
    original.createdById,
  );
  return mutation(
    ctx,
    `PO_${action.toUpperCase()}`,
    "PurchaseOrder",
    input,
    id,
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM "PurchaseOrder" WHERE id = ${id}::uuid FOR UPDATE`;
      const order = exists(
        await tx.purchaseOrder.findUnique({ where: { id } }),
      );
      requirePurchaseOrderPermission(
        ctx.actor,
        action,
        order.facilityId,
        order.createdById,
      );
      if (order.status !== (action === "submit" ? "DRAFT" : "SUBMITTED"))
        fail(
          422,
          "INVALID_STATE_TRANSITION",
          "Purchase order is not in the required state.",
        );
      await tx.purchaseOrder.update({
        where: { id },
        data: {
          status: action === "submit" ? "SUBMITTED" : "APPROVED",
          ...(action === "approve" ? { approvedById: ctx.actor.id } : {}),
        },
      });
      await audit(
        tx,
        ctx,
        `PO_${action.toUpperCase()}`,
        "PurchaseOrder",
        id,
        input.reason,
        order.facilityId,
      );
    },
    (tx, key) => readOrder(tx, ctx, key),
  );
}
export async function receivePurchaseOrder(
  ctx: ServiceContext,
  id: string,
  body: unknown,
) {
  const input = purchaseOrderReceiptSchema.parse(body);
  const original = await readOrder(ctx.db, ctx, id);
  requirePurchaseOrderPermission(ctx.actor, "receive", original.facilityId);
  return mutation(
    ctx,
    "PO_RECEIVE",
    "PurchaseOrder",
    input,
    id,
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM "PurchaseOrder" WHERE id = ${id}::uuid FOR UPDATE`;
      const order = await readOrder(tx, ctx, id);
      await lockMedicineStock(tx, order.lines.map(line => line.medicineId));
      if (!["APPROVED", "ORDERED"].includes(order.status))
        fail(
          422,
          "INVALID_STATE_TRANSITION",
          "Only approved or ordered purchases can be received.",
        );
      const receipts = input.lines
        .map((receipt) => {
          const line = order.lines.find((l) => l.id === receipt.lineId);
          if (!line)
            fail(
              422,
              "PO_LINE_MISMATCH",
              "Line does not belong to purchase order.",
            );
          if (receipt.quantity > line.quantityOrdered - line.quantityReceived)
            fail(
              409,
              "EXCESS_RECEIPT",
              "Receipt exceeds the outstanding ordered quantity.",
            );
          return { ...receipt, medicineId: line.medicineId };
        })
        .sort(
          (a, b) =>
            a.medicineId.localeCompare(b.medicineId) ||
            a.batchNumber.localeCompare(b.batchNumber),
        );
      for (const receipt of receipts) {
        await receiveBatch(
          tx,
          ctx,
          {
            ...receipt,
            facilityId: order.facilityId,
            reason: input.reason,
            idempotencyKey: input.idempotencyKey,
          },
          "PurchaseOrder",
          id,
        );
        await tx.purchaseOrderLine.update({
          where: { id: receipt.lineId },
          data: { quantityReceived: { increment: receipt.quantity } },
        });
      }
      const remaining = await tx.purchaseOrderLine.findMany({
        where: { purchaseOrderId: id },
      });
      if (remaining.every((l) => l.quantityReceived === l.quantityOrdered))
        await tx.purchaseOrder.update({
          where: { id },
          data: { status: "RECEIVED" },
        });
      await audit(
        tx,
        ctx,
        "PO_RECEIVE",
        "PurchaseOrder",
        id,
        input.reason,
        order.facilityId,
      );
    },
    (tx, key) => readOrder(tx, ctx, key),
  );
}
