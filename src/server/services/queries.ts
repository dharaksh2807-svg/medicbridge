import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import type { InventoryPositionDTO } from "@/contracts/dto";
import type { ConsumptionDayDTO, DashboardDTO } from "@/contracts/core";
import {
  inventoryListSchema,
  ledgerQuerySchema,
  consumptionQuerySchema,
} from "@/contracts/core";
import { requireScope } from "@/server/permissions/policy";
import { inTransitQuantity } from "@/domain/inventory/quantities";
import { batchDTO, ledgerDTO } from "./dto";
import {
  dateOnly,
  exists,
  readSnapshot,
  scopeFilter,
  type ServiceContext,
  type Tx,
} from "./context";

export async function inventoryPositions(
  tx: Tx,
  facilityIds: string[],
  now: Date,
  medicineId?: string,
  q?: string,
): Promise<InventoryPositionDTO[]> {
  const medicineFilter: Prisma.MedicineWhereInput = {
    id: medicineId,
    ...(q
      ? {
          OR: ["canonicalCode", "genericName", "displayName"].map((field) => ({
            [field]: { contains: q, mode: "insensitive" },
          })),
        }
      : {}),
  };
  const medicines = await tx.medicine.findMany({
    where: medicineFilter,
    select: { id: true },
  });
  const filter = {
    facilityId: { in: facilityIds },
    medicineId: { in: medicines.map((m) => m.id) },
  };
  const [batches, policies, transfers] = await Promise.all([
    tx.medicineBatch.findMany({
      where: filter,
      include: { facility: { select: { timezone: true } } },
    }),
    tx.stockPolicy.findMany({
      where: filter,
      select: { facilityId: true, medicineId: true },
    }),
    tx.transfer.findMany({
      where: {
        recipientFacilityId: filter.facilityId,
        medicineId: filter.medicineId,
        status: { in: ["DISPATCHED", "IN_TRANSIT", "PARTIALLY_RECEIVED"] },
      },
      include: { transferLineBatch_transfer: true },
    }),
  ]);
  const positions = new Map<string, InventoryPositionDTO>();
  const position = (facilityId: string, medicineId: string) => {
    const key = `${facilityId}:${medicineId}`;
    let p = positions.get(key);
    if (!p) {
      p = {
        facilityId,
        medicineId,
        physicalQuantity: 0,
        reservedQuantity: 0,
        quarantinedQuantity: 0,
        expiredQuantity: 0,
        usableAvailableQuantity: 0,
        inTransitInboundQuantity: 0,
        asOf: now.toISOString(),
      };
      positions.set(key, p);
    }
    return p;
  };
  for (const p of policies) position(p.facilityId, p.medicineId);
  for (const b of batches) {
    const p = position(b.facilityId, b.medicineId);
    const dto = batchDTO(b, b.facility.timezone, now);
    for (const key of [
      "physicalQuantity",
      "reservedQuantity",
      "quarantinedQuantity",
      "expiredQuantity",
      "usableAvailableQuantity",
    ] as const)
      p[key] += dto[key];
  }
  for (const t of transfers)
    position(t.recipientFacilityId, t.medicineId).inTransitInboundQuantity +=
      t.transferLineBatch_transfer.reduce(
        (sum, l) =>
          sum +
          inTransitQuantity({
            dispatchedQuantity: l.dispatchedQuantity,
            receivedGoodQuantity: l.receivedGoodQuantity,
            receivedDamagedQuantity: l.receivedDamagedQuantity,
            discrepancyQuantity: l.discrepancyQuantity,
          }),
        0,
      );
  return [...positions.values()].sort(
    (a, b) =>
      a.facilityId.localeCompare(b.facilityId) ||
      a.medicineId.localeCompare(b.medicineId),
  );
}
export async function listInventory(
  ctx: ServiceContext,
  facilityId: string,
  q: z.infer<typeof inventoryListSchema>,
) {
  requireScope(ctx.actor, facilityId);
  return readSnapshot(ctx, async (tx) => {
    exists(await tx.facility.findUnique({ where: { id: facilityId } }));
    const positions = await inventoryPositions(
      tx,
      [facilityId],
      ctx.clock.now(),
      q.medicineId,
      q.q,
    );
    return {
      data: positions.slice((q.page - 1) * q.pageSize, q.page * q.pageSize),
      pagination: {
        page: q.page,
        pageSize: q.pageSize,
        total: positions.length,
      },
    };
  });
}
export async function listBatches(
  ctx: ServiceContext,
  facilityId: string,
  medicineId: string,
  q: { page: number; pageSize: number },
) {
  requireScope(ctx.actor, facilityId);
  return readSnapshot(ctx, async (tx) => {
    const facility = exists(
      await tx.facility.findUnique({ where: { id: facilityId } }),
    );
    exists(await tx.medicine.findUnique({ where: { id: medicineId } }));
    const where = { facilityId, medicineId };
    const data = await tx.medicineBatch.findMany({
      where,
      orderBy: [{ expiryDate: "asc" }, { receivedAt: "asc" }, { id: "asc" }],
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
    });
    return {
      data: data.map((b) => batchDTO(b, facility.timezone, ctx.clock.now())),
      pagination: {
        page: q.page,
        pageSize: q.pageSize,
        total: await tx.medicineBatch.count({ where }),
      },
    };
  });
}
export async function listLedger(
  ctx: ServiceContext,
  facilityId: string,
  q: z.infer<typeof ledgerQuerySchema>,
) {
  requireScope(ctx.actor, facilityId);
  const where: Prisma.InventoryLedgerEntryWhereInput = {
    facilityId,
    medicineId: q.medicineId,
    batchId: q.batchId,
    eventType: q.eventType,
    createdAt: {
      gte: q.from ? new Date(q.from) : undefined,
      lte: q.to ? new Date(q.to) : undefined,
    },
  };
  return readSnapshot(ctx, async (tx) => {
    exists(await tx.facility.findUnique({ where: { id: facilityId } }));
    return {
      data: (
        await tx.inventoryLedgerEntry.findMany({
          where,
          orderBy: [{ createdAt: "desc" }, { id: "asc" }],
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
        })
      ).map(ledgerDTO),
      pagination: {
        page: q.page,
        pageSize: q.pageSize,
        total: await tx.inventoryLedgerEntry.count({ where }),
      },
    };
  });
}
export async function listConsumption(
  ctx: ServiceContext,
  facilityId: string,
  medicineId: string,
  q: z.infer<typeof consumptionQuerySchema>,
) {
  requireScope(ctx.actor, facilityId);
  return readSnapshot(ctx, async (tx) => {
    exists(await tx.facility.findUnique({ where: { id: facilityId } }));
    exists(await tx.medicine.findUnique({ where: { id: medicineId } }));
    const rows = await tx.consumptionRecord.groupBy({
      by: ["consumedOn"],
      where: {
        facilityId,
        medicineId,
        consumedOn: {
          gte: q.from ? new Date(q.from) : undefined,
          lte: q.to ? new Date(q.to) : undefined,
        },
      },
      _sum: { quantity: true },
      _count: true,
      orderBy: { consumedOn: "asc" },
    });
    const data: ConsumptionDayDTO[] = rows
      .slice((q.page - 1) * q.pageSize, q.page * q.pageSize)
      .map((r) => ({
        consumedOn: dateOnly(r.consumedOn),
        quantity: r._sum.quantity ?? 0,
        recordCount: r._count,
      }));
    return {
      data,
      pagination: { page: q.page, pageSize: q.pageSize, total: rows.length },
    };
  });
}
export async function dashboard(
  ctx: ServiceContext,
  facilityId?: string,
): Promise<DashboardDTO> {
  if (facilityId) requireScope(ctx.actor, facilityId);
  return readSnapshot(ctx, async (tx) => {
    if (facilityId)
      exists(await tx.facility.findUnique({ where: { id: facilityId } }));
    const facilities = await tx.facility.findMany({
      where: { id: scopeFilter(ctx, facilityId) },
      select: { id: true },
      orderBy: { id: "asc" },
    });
    const facilityIds = facilities.map((f) => f.id);
    const positions = await inventoryPositions(
      tx,
      facilityIds,
      ctx.clock.now(),
    );
    const [batchCount, consumption, orders] = await Promise.all([
      tx.medicineBatch.count({ where: { facilityId: { in: facilityIds } } }),
      tx.consumptionRecord.aggregate({
        where: { facilityId: { in: facilityIds } },
        _sum: { quantity: true },
      }),
      tx.purchaseOrder.groupBy({
        by: ["status"],
        where: { facilityId: { in: facilityIds } },
        _count: true,
      }),
    ]);
    const result: DashboardDTO = {
      asOf: ctx.clock.now().toISOString(),
      provenance: "SYNTHETIC",
      facilityIds,
      facilityCount: facilityIds.length,
      medicineCount: new Set(positions.map((p) => p.medicineId)).size,
      batchCount,
      physicalQuantity: 0,
      reservedQuantity: 0,
      quarantinedQuantity: 0,
      expiredQuantity: 0,
      usableAvailableQuantity: 0,
      inTransitInboundQuantity: 0,
      recordedConsumptionQuantity: consumption._sum.quantity ?? 0,
      purchaseOrders: {
        DRAFT: 0,
        SUBMITTED: 0,
        APPROVED: 0,
        ORDERED: 0,
        RECEIVED: 0,
      },
      intelligenceStatus: "NOT_IMPLEMENTED",
    };
    for (const p of positions)
      for (const key of [
        "physicalQuantity",
        "reservedQuantity",
        "quarantinedQuantity",
        "expiredQuantity",
        "usableAvailableQuantity",
        "inTransitInboundQuantity",
      ] as const)
        result[key] += p[key];
    for (const o of orders) result.purchaseOrders[o.status] = o._count;
    return result;
  });
}
