import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import type { Principal, RoleCode } from "@/contracts/auth";
import { fixedClock } from "@/server/clock";
import type { ServiceContext } from "@/server/services/context";
import {
  receiveInventory,
  consumeInventory,
  adjustInventory,
  quarantineBatch,
  readBatch,
} from "@/server/services/inventory";
import {
  createPurchaseOrder,
  transitionPurchaseOrder,
  receivePurchaseOrder,
  listPurchaseOrders,
} from "@/server/services/purchase-orders";
import {
  dashboard,
  listInventory,
  listConsumption,
  listLedger,
} from "@/server/services/queries";
import {
  saveFacility,
  saveMedicine,
  saveSupplier,
  listFacilities,
  listMedicines,
  listSuppliers,
} from "@/server/services/catalogue";
const connection = process.env.TEST_DATABASE_URL;
const schema = connection
  ? new URL(connection).searchParams.get("schema")
  : null;
if (connection && !schema?.startsWith("medibridge_test_"))
  throw new Error(
    "Core mutation tests require the disposable schema created by npm run test:integration.",
  );
const db = connection
  ? new PrismaClient({
      adapter: new PrismaPg(
        { connectionString: connection, max: 5 },
        { schema: schema! },
      ),
    })
  : null;
afterAll(async () => {
  await db?.$disconnect();
});
const now = "2026-12-06T18:45:00.000Z";
const key = () => randomUUID();
const operation = () => ({
  reason: "Synthetic integration test",
  idempotencyKey: key(),
});
async function fixture() {
  return db!.$transaction(async (tx) => {
    const suffix = key();
    const user = await tx.user.create({
      data: {
        name: "Synthetic test",
        email: `${suffix}@test.invalid`,
        passwordHash: "not-a-login",
      },
    });
    const approver = await tx.user.create({
      data: {
        name: "Synthetic approver",
        email: `${key()}@test.invalid`,
        passwordHash: "not-a-login",
      },
    });
    const facility = await tx.facility.create({
      data: {
        code: suffix,
        name: `Synthetic ${suffix}`,
        type: "TEST",
        timezone: "Asia/Kolkata",
        storageCapabilities: ["AMBIENT"],
      },
    });
    const medicine = await tx.medicine.create({
      data: {
        canonicalCode: suffix,
        genericName: `Synthetic ${suffix}`,
        displayName: "Synthetic tablet",
        strength: "10mg",
        dosageForm: "TABLET",
        unitOfMeasure: "UNIT",
        category: "TEST",
        configuredCriticality: "NORMAL",
        storageRequirements: ["AMBIENT"],
      },
    });
    const supplier = await tx.supplier.create({
      data: {
        code: suffix,
        name: `Synthetic ${suffix}`,
        status: "ACTIVE",
        leadTimeDays: 2,
        minimumOrderQuantity: 1,
        packSize: 1,
        supplierMedicine_supplier: {
          create: {
            medicineId: medicine.id,
            leadTimeDays: 2,
            minimumOrderQuantity: 10,
            packSize: 5,
            unitCostMinor: 125,
            currency: "INR",
          },
        },
      },
    });
    const actor: Principal = {
      id: user.id,
      roles: ["INVENTORY_OFFICER"],
      facilityIds: [facility.id],
    };
    const ctx: ServiceContext = {
      db: db!,
      actor,
      clock: fixedClock(now),
      requestId: key(),
    };
    const context = (
      roles: RoleCode[],
      actorId = user.id,
      facilities = [facility.id],
    ): ServiceContext => ({
      ...ctx,
      actor: { id: actorId, roles, facilityIds: facilities },
    });
    const receipt = (
      quantity = 20,
      batchNumber: string = key(),
      expiryDate = "2027-12-01",
    ) => ({
      facilityId: facility.id,
      medicineId: medicine.id,
      batchNumber,
      expiryDate,
      quantity,
      ...operation(),
    });
    return {
      ctx,
      context,
      facility,
      medicine,
      supplier,
      user,
      approver,
      receipt,
    };
  });
}
async function reconcile(batchId: string) {
  const b = await db!.medicineBatch.findUniqueOrThrow({
    where: { id: batchId },
  });
  const sums = await db!.inventoryLedgerEntry.aggregate({
    where: { batchId },
    _sum: {
      physicalDelta: true,
      reservedDelta: true,
      quarantinedDelta: true,
      expiredDelta: true,
    },
  });
  expect([
    sums._sum.physicalDelta ?? 0,
    sums._sum.reservedDelta ?? 0,
    sums._sum.quarantinedDelta ?? 0,
    sums._sum.expiredDelta ?? 0,
  ]).toEqual([
    b.physicalQuantity,
    b.reservedQuantity,
    b.quarantinedQuantity,
    b.expiredQuantity,
  ]);
}
describe.skipIf(!db)("Phase 2A PostgreSQL application services", () => {
  it("receives, preserves ledger/audit and returns current batch on exact retry", async () => {
    const f = await fixture();
    const input = f.receipt();
    const first = await receiveInventory(f.ctx, input);
    await adjustInventory(f.ctx, {
      facilityId: f.facility.id,
      batchId: first.id,
      quantityDelta: 3,
      ...operation(),
    });
    expect((await receiveInventory(f.ctx, input)).physicalQuantity).toBe(23);
    expect(
      await db!.inventoryLedgerEntry.count({
        where: { idempotencyKey: input.idempotencyKey },
      }),
    ).toBe(1);
    expect(
      await db!.auditEvent.count({
        where: { entityId: first.id, action: "RECEIPT" },
      }),
    ).toBe(1);
    await reconcile(first.id);
  });
  it("rejects mismatched idempotency payload and actor", async () => {
    const f = await fixture();
    const input = f.receipt();
    await receiveInventory(f.ctx, input);
    await expect(
      receiveInventory(f.ctx, { ...input, quantity: 50 }),
    ).rejects.toMatchObject({ status: 409, code: "IDEMPOTENCY_CONFLICT" });
    await expect(
      receiveInventory(f.context(["INVENTORY_OFFICER"], f.approver.id), input),
    ).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
  });
  it("serializes simultaneous retries and independent receipts into the same new batch", async () => {
    const f = await fixture();
    const input = f.receipt(20, "SHARED");
    const same = await Promise.all([
      receiveInventory(f.ctx, input),
      receiveInventory(f.ctx, input),
    ]);
    expect(same[0].id).toBe(same[1].id);
    await Promise.all([
      receiveInventory(f.ctx, { ...input, ...operation() }),
      receiveInventory(f.ctx, { ...input, ...operation() }),
    ]);
    expect((await readBatch(db!, f.ctx, same[0].id)).physicalQuantity).toBe(60);
    await reconcile(same[0].id);
  });
  it("rolls back expiry mismatches and rejects facility-local expired receipts", async () => {
    const f = await fixture();
    const input = f.receipt();
    await receiveInventory(f.ctx, input);
    const mismatch = { ...input, ...operation(), expiryDate: "2028-01-01" };
    await expect(receiveInventory(f.ctx, mismatch)).rejects.toMatchObject({
      code: "BATCH_EXPIRY_MISMATCH",
    });
    expect(
      await db!.idempotencyRecord.findUnique({
        where: { key: mismatch.idempotencyKey },
      }),
    ).toBeNull();
    await expect(
      receiveInventory(f.ctx, f.receipt(5, "EXPIRED", "2026-12-06")),
    ).rejects.toMatchObject({ code: "BATCH_INELIGIBLE" });
    expect(
      (await receiveInventory(f.ctx, f.receipt(5, "TODAY", "2026-12-07")))
        .usableAvailableQuantity,
    ).toBe(5);
  });
  it("consumes multiple batches and creates one local-date history record atomically", async () => {
    const f = await fixture();
    const a = await receiveInventory(f.ctx, f.receipt(10));
    const b = await receiveInventory(f.ctx, f.receipt(10));
    const input = {
      facilityId: f.facility.id,
      medicineId: f.medicine.id,
      consumedAt: now,
      batchAllocations: [
        { batchId: a.id, quantity: 4 },
        { batchId: b.id, quantity: 6 },
      ],
      ...operation(),
    };
    const result = await consumeInventory(f.ctx, input);
    expect(result).toMatchObject({ quantity: 10, consumedOn: "2026-12-07" });
    expect((await consumeInventory(f.ctx, input)).id).toBe(result.id);
    expect(
      await db!.inventoryLedgerEntry.count({
        where: { idempotencyKey: input.idempotencyKey },
      }),
    ).toBe(2);
    expect(
      await db!.consumptionRecord.count({
        where: { facilityId: f.facility.id },
      }),
    ).toBe(1);
    await reconcile(a.id);
    await reconcile(b.id);
  });
  it("rolls back earlier allocations, history and key when a later batch is insufficient", async () => {
    const f = await fixture();
    const a = await receiveInventory(f.ctx, f.receipt(10));
    const b = await receiveInventory(f.ctx, f.receipt(5));
    const input = {
      facilityId: f.facility.id,
      medicineId: f.medicine.id,
      consumedAt: now,
      batchAllocations: [
        { batchId: a.id, quantity: 2 },
        { batchId: b.id, quantity: 6 },
      ],
      ...operation(),
    };
    await expect(consumeInventory(f.ctx, input)).rejects.toMatchObject({
      code: "INSUFFICIENT_STOCK",
    });
    expect((await readBatch(db!, f.ctx, a.id)).physicalQuantity).toBe(10);
    expect(
      await db!.consumptionRecord.count({
        where: { facilityId: f.facility.id },
      }),
    ).toBe(0);
    expect(
      await db!.inventoryLedgerEntry.count({
        where: { idempotencyKey: input.idempotencyKey },
      }),
    ).toBe(0);
    expect(
      await db!.idempotencyRecord.findUnique({
        where: { key: input.idempotencyKey },
      }),
    ).toBeNull();
  });
  it("prevents concurrent consumers from overspending stock", async () => {
    const f = await fixture();
    const b = await receiveInventory(f.ctx, f.receipt(10));
    const request = () =>
      consumeInventory(f.ctx, {
        facilityId: f.facility.id,
        medicineId: f.medicine.id,
        consumedAt: now,
        batchAllocations: [{ batchId: b.id, quantity: 7 }],
        ...operation(),
      });
    const results = await Promise.allSettled([request(), request()]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find((r) => r.status === "rejected")).toMatchObject({
      reason: { code: "INSUFFICIENT_STOCK" },
    });
    expect((await readBatch(db!, f.ctx, b.id)).physicalQuantity).toBe(3);
    await reconcile(b.id);
  });
  it("rejects foreign batches, unreleased batches and future consumption", async () => {
    const f = await fixture();
    const other = await fixture();
    const b = await receiveInventory(other.ctx, other.receipt());
    const input = {
      facilityId: f.facility.id,
      medicineId: f.medicine.id,
      consumedAt: now,
      batchAllocations: [{ batchId: b.id, quantity: 1 }],
      ...operation(),
    };
    await expect(consumeInventory(f.ctx, input)).rejects.toMatchObject({
      code: "BATCH_MISMATCH",
    });
    const own = await receiveInventory(f.ctx, f.receipt());
    await db!.medicineBatch.update({
      where: { id: own.id },
      data: { qualityStatus: "PENDING" },
    });
    await expect(
      consumeInventory(f.ctx, {
        ...input,
        ...operation(),
        batchAllocations: [{ batchId: own.id, quantity: 1 }],
      }),
    ).rejects.toMatchObject({ code: "BATCH_INELIGIBLE" });
    await expect(
      consumeInventory(f.ctx, {
        ...input,
        ...operation(),
        consumedAt: "2027-01-01T00:00:00Z",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  });
  it("adjusts with compensating entries and refuses negative available stock", async () => {
    const f = await fixture();
    const b = await receiveInventory(f.ctx, f.receipt(10));
    for (const quantityDelta of [-4, 2])
      await adjustInventory(f.ctx, {
        facilityId: f.facility.id,
        batchId: b.id,
        quantityDelta,
        ...operation(),
      });
    await expect(
      adjustInventory(f.ctx, {
        facilityId: f.facility.id,
        batchId: b.id,
        quantityDelta: -9,
        ...operation(),
      }),
    ).rejects.toMatchObject({ code: "INSUFFICIENT_STOCK" });
    expect((await readBatch(db!, f.ctx, b.id)).physicalQuantity).toBe(8);
    await reconcile(b.id);
  });
  it("quarantine and release preserve physical stock and prevent blocked-stock consumption", async () => {
    const f = await fixture();
    const b = await receiveInventory(f.ctx, f.receipt(10));
    expect(
      (await quarantineBatch(f.ctx, b.id, { quantity: 7, ...operation() }))
        .usableAvailableQuantity,
    ).toBe(3);
    await expect(
      consumeInventory(f.ctx, {
        facilityId: f.facility.id,
        medicineId: f.medicine.id,
        consumedAt: now,
        batchAllocations: [{ batchId: b.id, quantity: 4 }],
        ...operation(),
      }),
    ).rejects.toMatchObject({ code: "INSUFFICIENT_STOCK" });
    expect(
      (
        await quarantineBatch(
          f.ctx,
          b.id,
          { quantity: 2, ...operation() },
          true,
        )
      ).usableAvailableQuantity,
    ).toBe(5);
    await expect(
      quarantineBatch(f.ctx, b.id, { quantity: 6, ...operation() }, true),
    ).rejects.toMatchObject({ code: "INSUFFICIENT_STOCK" });
    await reconcile(b.id);
  });
  it("enforces every role's inventory permission and facility boundaries", async () => {
    const f = await fixture();
    for (const role of [
      "FACILITY_MANAGER",
      "LOGISTICS_COORDINATOR",
      "PROCUREMENT_OFFICER",
      "AUDITOR",
    ] as RoleCode[])
      await expect(
        receiveInventory(f.context([role]), f.receipt()),
      ).rejects.toMatchObject({ status: 403 });
    await expect(
      receiveInventory(
        f.context(["INVENTORY_OFFICER"], f.user.id, []),
        f.receipt(),
      ),
    ).rejects.toMatchObject({ status: 403 });
    expect(
      (
        await receiveInventory(
          f.context(["AUDITOR", "INVENTORY_OFFICER"]),
          f.receipt(),
        )
      ).physicalQuantity,
    ).toBe(20);
    expect(
      (
        await receiveInventory(
          f.context(["PLATFORM_ADMIN"], f.user.id, []),
          f.receipt(),
        )
      ).physicalQuantity,
    ).toBe(20);
    await expect(
      dashboard(f.context(["AUDITOR"], f.user.id, []), f.facility.id),
    ).rejects.toMatchObject({ status: 403 });
    expect(
      (await dashboard(f.context(["AUDITOR"], f.user.id, []))).facilityCount,
    ).toBe(0);
  });
  it("reconciles scoped dashboard, paginated inventory, ledger and daily consumption", async () => {
    const f = await fixture();
    const b = await receiveInventory(f.ctx, f.receipt(12));
    await consumeInventory(f.ctx, {
      facilityId: f.facility.id,
      medicineId: f.medicine.id,
      consumedAt: now,
      batchAllocations: [{ batchId: b.id, quantity: 2 }],
      ...operation(),
    });
    const snapshot = await dashboard(f.ctx, f.facility.id);
    const positions = await listInventory(f.ctx, f.facility.id, {
      page: 1,
      pageSize: 1,
      q: f.medicine.canonicalCode,
    });
    expect(snapshot).toMatchObject({
      facilityCount: 1,
      physicalQuantity: 10,
      usableAvailableQuantity: 10,
      recordedConsumptionQuantity: 2,
    });
    expect(positions.pagination.total).toBe(1);
    expect(positions.data[0].physicalQuantity).toBe(snapshot.physicalQuantity);
    const days = await listConsumption(f.ctx, f.facility.id, f.medicine.id, {
      page: 1,
      pageSize: 10,
      granularity: "day",
      from: "2026-12-07",
      to: "2026-12-07",
    });
    expect(days.data).toEqual([
      { consumedOn: "2026-12-07", quantity: 2, recordCount: 1 },
    ]);
    expect(
      (
        await listLedger(f.ctx, f.facility.id, {
          page: 1,
          pageSize: 1,
          eventType: "CONSUMPTION",
        })
      ).pagination.total,
    ).toBe(1);
  });
  it("supports PO submit, independent approval, partial and final idempotent receipt", async () => {
    const f = await fixture();
    const procurement = f.context(["PROCUREMENT_OFFICER"]);
    const po = await createPurchaseOrder(procurement, {
      facilityId: f.facility.id,
      supplierId: f.supplier.id,
      currency: "INR",
      lines: [{ medicineId: f.medicine.id, quantity: 10, unitCostMinor: 125 }],
      ...operation(),
    });
    expect(po).toMatchObject({ status: "DRAFT", subtotalMinor: 1250 });
    await expect(
      receivePurchaseOrder(f.ctx, po.id, {
        lines: [
          {
            lineId: po.lines[0].id,
            quantity: 1,
            batchNumber: "PO-BATCH",
            expiryDate: "2027-01-01",
          },
        ],
        ...operation(),
      }),
    ).rejects.toMatchObject({ code: "INVALID_STATE_TRANSITION" });
    const submit = operation();
    await transitionPurchaseOrder(procurement, po.id, "submit", submit);
    await expect(
      transitionPurchaseOrder(procurement, po.id, "approve", operation()),
    ).rejects.toMatchObject({ status: 403 });
    await transitionPurchaseOrder(
      f.context(["FACILITY_MANAGER"], f.approver.id),
      po.id,
      "approve",
      operation(),
    );
    expect(
      (await transitionPurchaseOrder(procurement, po.id, "submit", submit))
        .status,
    ).toBe("APPROVED");
    const partial = {
      lines: [
        {
          lineId: po.lines[0].id,
          quantity: 4,
          batchNumber: "PO-BATCH",
          expiryDate: "2027-01-01",
        },
      ],
      ...operation(),
    };
    await expect(
      receivePurchaseOrder(procurement, po.id, partial),
    ).rejects.toMatchObject({ status: 403 });
    expect((await receivePurchaseOrder(f.ctx, po.id, partial)).status).toBe(
      "APPROVED",
    );
    await expect(
      receivePurchaseOrder(f.ctx, po.id, {
        ...partial,
        ...operation(),
        lines: [{ ...partial.lines[0], quantity: 7 }],
      }),
    ).rejects.toMatchObject({ code: "EXCESS_RECEIPT" });
    const final = {
      ...partial,
      ...operation(),
      lines: [{ ...partial.lines[0], quantity: 6 }],
    };
    expect(
      (
        await receivePurchaseOrder(
          f.context(["FACILITY_MANAGER"]),
          po.id,
          final,
        )
      ).status,
    ).toBe("RECEIVED");
    expect((await receivePurchaseOrder(f.ctx, po.id, partial)).status).toBe(
      "RECEIVED",
    );
    expect((await dashboard(f.ctx, f.facility.id)).physicalQuantity).toBe(10);
    const batch = await db!.medicineBatch.findFirstOrThrow({
      where: { facilityId: f.facility.id },
    });
    await reconcile(batch.id);
    expect(
      (
        await listPurchaseOrders(f.context(["AUDITOR"], f.user.id, []), {
          page: 1,
          pageSize: 10,
        })
      ).pagination.total,
    ).toBe(0);
  });
  it("rejects fabricated supplier price, incompatible quantity and unauthorized PO creation", async () => {
    const f = await fixture();
    const input = {
      facilityId: f.facility.id,
      supplierId: f.supplier.id,
      currency: "INR",
      lines: [{ medicineId: f.medicine.id, quantity: 10, unitCostMinor: 1 }],
      ...operation(),
    };
    await expect(createPurchaseOrder(f.ctx, input)).rejects.toMatchObject({
      status: 403,
    });
    await expect(
      createPurchaseOrder(f.context(["PROCUREMENT_OFFICER"]), input),
    ).rejects.toMatchObject({ code: "PRICE_CHANGED" });
    await expect(
      createPurchaseOrder(f.context(["PROCUREMENT_OFFICER"]), {
        ...input,
        lines: [{ ...input.lines[0], unitCostMinor: 125, quantity: 11 }],
      }),
    ).rejects.toMatchObject({ code: "INVALID_ORDER_QUANTITY" });
  });
  it("master data uses admin permissions, search, updates, idempotency and duplicate identities", async () => {
    const f = await fixture();
    const admin = f.context(["PLATFORM_ADMIN"]);
    const input = {
      code: key(),
      name: "Synthetic master facility",
      type: "TEST",
      ...operation(),
    };
    await expect(saveFacility(f.ctx, input)).rejects.toMatchObject({
      status: 403,
    });
    const facility = await saveFacility(admin, input);
    expect((await saveFacility(admin, input)).id).toBe(facility.id);
    await saveFacility(
      admin,
      { name: "Updated synthetic facility", ...operation() },
      facility.id,
    );
    expect(
      (await listFacilities(f.ctx, { page: 1, pageSize: 10, q: input.code }))
        .data[0].name,
    ).toBe("Updated synthetic facility");
    const medicineInput = {
      canonicalCode: key(),
      genericName: key(),
      displayName: "Synthetic master",
      strength: "10mg",
      dosageForm: "TABLET",
      unitOfMeasure: "UNIT",
      category: "TEST",
      criticality: "NORMAL",
      ...operation(),
    };
    const medicine = await saveMedicine(admin, medicineInput);
    await expect(
      saveMedicine(admin, {
        ...medicineInput,
        canonicalCode: key(),
        genericName: ` ${medicineInput.genericName.toUpperCase()} `,
        ...operation(),
      }),
    ).rejects.toMatchObject({ code: "P2002" });
    expect(
      (
        await listMedicines(f.ctx, {
          page: 1,
          pageSize: 10,
          q: medicine.canonicalCode,
        })
      ).pagination.total,
    ).toBe(1);
    const supplier = await saveSupplier(admin, {
      code: key(),
      name: "Synthetic master supplier",
      leadTimeDays: 1,
      minimumOrderQuantity: 1,
      packSize: 1,
      medicines: [
        {
          medicineId: medicine.id,
          leadTimeDays: 1,
          minimumOrderQuantity: 1,
          packSize: 1,
          unitCostMinor: 100,
          currency: "INR",
        },
      ],
      ...operation(),
    });
    expect(
      (
        await listSuppliers(f.ctx, {
          page: 1,
          pageSize: 10,
          medicineId: medicine.id,
        })
      ).data[0].id,
    ).toBe(supplier.id);
  });
});
