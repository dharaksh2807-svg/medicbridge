import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import type { RoleCode } from "@/contracts/auth";
import type { TransferAction, TransferStatus } from "@/contracts/transfers";
import { fixedClock } from "@/server/clock";
import type { ServiceContext } from "@/server/services/context";
import {
  createTransfer,
  getTransfer,
  listTransfers,
  transitionTransfer,
} from "@/server/services/transfers";
import {
  receiveInventory,
  consumeInventory,
  quarantineBatch,
} from "@/server/services/inventory";
import { getConfirmedInboundRemaining } from "@/server/services/inbound";
import { listInventory } from "@/server/services/queries";
import { recommendationIdentity } from "@/server/services/redistribution";

const connection = process.env.TEST_DATABASE_URL;
const schema = connection
  ? new URL(connection).searchParams.get("schema")
  : null;
if (connection && !schema?.startsWith("medibridge_test_"))
  throw new Error(
    "Transfer mutation tests require the disposable integration schema.",
  );
const db = connection
  ? new PrismaClient({
      adapter: new PrismaPg(
        { connectionString: connection, max: 8 },
        { schema: schema! },
      ),
    })
  : null;
afterAll(async () => {
  await db?.$disconnect();
});
const now = "2026-12-06T00:00:00.000Z";
const key = () => randomUUID();
const op = () => ({ reason: "Synthetic transfer test", idempotencyKey: key() });
const receipt = (id: string, goodQuantity: number, damagedQuantity = 0) => ({
  ...op(),
  receiptReference: key(),
  verified: true,
  batchReceipts: [{ transferLineBatchId: id, goodQuantity, damagedQuantity }],
});
async function fixture(quantities = [25, 75]) {
  const data = await db!.$transaction(
    async (tx) => {
      const users = await Promise.all(
        ["requester", "approver"].map((name) =>
          tx.user.create({
            data: {
              name,
              email: `${key()}@test.invalid`,
              passwordHash: "not-a-login",
            },
          }),
        ),
      );
      const facilities = await Promise.all(
        ["donor", "recipient"].map((name) =>
          tx.facility.create({
            data: {
              code: key(),
              name: `Synthetic ${name}`,
              type: "TEST",
              timezone: "Asia/Kolkata",
              latitude: name === "donor" ? 19 : 19.01,
              longitude: 73,
              storageCapabilities: ["AMBIENT"],
            },
          }),
        ),
      );
      const medicine = await tx.medicine.create({
        data: {
          canonicalCode: key(),
          genericName: key(),
          displayName: "Synthetic transfer tablet",
          strength: "1mg",
          dosageForm: "TABLET",
          unitOfMeasure: "UNIT",
          category: "TEST",
          configuredCriticality: "NORMAL",
          storageRequirements: ["AMBIENT"],
        },
      });
      for (const [i, facility] of facilities.entries()) {
        await tx.stockPolicy.create({
          data: {
            facilityId: facility.id,
            medicineId: medicine.id,
            safetyStockQuantity: i === 0 ? 10 : 100,
            reviewPeriodDays: 7,
            forecastHorizonDays: 30,
            donorReviewPeriodDays: 7,
            minRemainingShelfLifeDays: 1,
            deliverySafetyBufferMinutes: 0,
            serviceDependencyScore: 0.5,
          },
        });
        await tx.consumptionRecord.createMany({
          data: Array.from({ length: 90 }, (_, day) => ({
            facilityId: facility.id,
            medicineId: medicine.id,
            consumedOn: new Date(Date.parse(now) - (day + 1) * 86400000),
            quantity: 1,
            source: "SYNTHETIC_TEST",
            createdAt: new Date(now),
          })),
        });
      }
      await tx.routeCache.create({
        data: {
          originFacilityId: facilities[0].id,
          destinationFacilityId: facilities[1].id,
          provider: "SIMULATED",
          distanceMeters: 10000,
          durationSeconds: 600,
          retrievedAt: new Date(now),
          expiresAt: new Date("2027-01-01"),
        },
      });
      return { users, facilities, medicine };
    },
    { timeout: 30000, maxWait: 10000 },
  );
  const [donor, recipient] = data.facilities;
  const [requester, approver] = data.users;
  const context = (
    roles: RoleCode[] = ["FACILITY_MANAGER"],
    actorId = approver.id,
    facilityIds = [donor.id, recipient.id],
    at = now,
  ): ServiceContext => ({
    db: db!,
    actor: { id: actorId, roles, facilityIds },
    clock: fixedClock(at),
    requestId: key(),
  });
  const requesterCtx = context(["INVENTORY_OFFICER"], requester.id);
  const manager = context();
  const receiver = context(["INVENTORY_OFFICER"], requester.id, [recipient.id]);
  const batches = [];
  for (const [i, quantity] of quantities.entries())
    batches.push(
      await receiveInventory(requesterCtx, {
        facilityId: donor.id,
        medicineId: data.medicine.id,
        batchNumber: `LOT-${i}`,
        expiryDate: `2027-0${i + 2}-01`,
        quantity,
        ...op(),
      }),
    );
  const proposal = (quantity = 40) => ({
    donorFacilityId: donor.id,
    recipientFacilityId: recipient.id,
    medicineId: data.medicine.id,
    proposedQuantity: quantity,
    ...op(),
  });
  const create = (quantity = 40) =>
    createTransfer(requesterCtx, proposal(quantity));
  const pending = async (quantity = 40) => {
    const t = await create(quantity);
    return transitionTransfer(requesterCtx, t.id, "submit", op());
  };
  const reserved = async (quantity = 40) => {
    const t = await pending(quantity);
    return transitionTransfer(manager, t.id, "approve", {
      approvedQuantity: quantity,
      ...op(),
    });
  };
  const dispatched = async (quantity = 40) => {
    const t = await reserved(quantity);
    return transitionTransfer(manager, t.id, "dispatch", op());
  };
  return {
    donor,
    recipient,
    medicine: data.medicine,
    requester,
    approver,
    context,
    requesterCtx,
    manager,
    receiver,
    batches,
    proposal,
    create,
    pending,
    reserved,
    dispatched,
  };
}
async function reconcile(f: Awaited<ReturnType<typeof fixture>>) {
  const batches = await db!.medicineBatch.findMany({
    where: { medicineId: f.medicine.id },
  });
  await Promise.all(
    batches.map(async (batch) => {
      const sum = (
        await db!.inventoryLedgerEntry.aggregate({
          where: { batchId: batch.id },
          _sum: {
            physicalDelta: true,
            reservedDelta: true,
            quarantinedDelta: true,
            expiredDelta: true,
          },
        })
      )._sum;
      expect([
        sum.physicalDelta ?? 0,
        sum.reservedDelta ?? 0,
        sum.quarantinedDelta ?? 0,
        sum.expiredDelta ?? 0,
      ]).toEqual([
        batch.physicalQuantity,
        batch.reservedQuantity,
        batch.quarantinedQuantity,
        batch.expiredQuantity,
      ]);
    }),
  );
}
async function noEffects(idempotencyKey: string) {
  const [record, ledgerCount, eventCount] = await Promise.all([
    db!.idempotencyRecord.findUnique({ where: { key: idempotencyKey } }),
    db!.inventoryLedgerEntry.count({ where: { idempotencyKey } }),
    db!.transferEvent.count({ where: { idempotencyKey } }),
  ]);
  expect(record).toBeNull();
  expect(ledgerCount).toBe(0);
  expect(eventCount).toBe(0);
}

describe.skipIf(!db)("Phase 4A PostgreSQL transfer lifecycle", () => {
  it("runs every normal transition, FEFO multi-batch reservation, partial/damaged receipt and ledger/inbound reconciliation", async () => {
    const f = await fixture();
    const create = f.proposal();
    let t = await createTransfer(f.requesterCtx, create);
    expect(t.status).toBe("PROPOSED");
    expect((await createTransfer(f.requesterCtx, create)).id).toBe(t.id);
    const submit = op();
    t = await transitionTransfer(f.requesterCtx, t.id, "submit", submit);
    expect(t.status).toBe("PENDING_APPROVAL");
    const approval = { approvedQuantity: 40, ...op() };
    t = await transitionTransfer(f.manager, t.id, "approve", approval);
    expect(t).toMatchObject({
      status: "RESERVED",
      approvedQuantity: 40,
      inTransitQuantity: 0,
      reservationExpiresAt: "2026-12-08T00:00:00.000Z",
    });
    expect(
      t.lines.find((l) => l.batchNumberSnapshot === "LOT-0")?.allocatedQuantity,
    ).toBe(25);
    expect(
      t.lines.find((l) => l.batchNumberSnapshot === "LOT-1")?.allocatedQuantity,
    ).toBe(15);
    expect(
      (
        await getConfirmedInboundRemaining(db!, [f.recipient.id], f.medicine.id)
      ).confirmed.reduce((n, l) => n + l.quantityRemaining, 0),
    ).toBe(40);
    const dispatch = op();
    t = await transitionTransfer(f.manager, t.id, "dispatch", dispatch);
    expect(t).toMatchObject({
      status: "DISPATCHED",
      dispatchedQuantity: 40,
      inTransitQuantity: 40,
    });
    expect(
      await db!.medicineBatch.count({
        where: { facilityId: f.recipient.id, medicineId: f.medicine.id },
      }),
    ).toBe(0);
    expect(
      (
        await listInventory(f.receiver, f.recipient.id, {
          page: 1,
          pageSize: 25,
        })
      ).data.find((p) => p.medicineId === f.medicine.id)
        ?.inTransitInboundQuantity,
    ).toBe(40);
    t = await transitionTransfer(f.manager, t.id, "in-transit", op());
    expect(t.status).toBe("IN_TRANSIT");
    const first = receipt(t.lines[0].id, 5, 2);
    t = await transitionTransfer(f.receiver, t.id, "receive", first);
    expect(t).toMatchObject({
      status: "PARTIALLY_RECEIVED",
      receivedQuantity: 7,
      receivedGoodQuantity: 5,
      receivedDamagedQuantity: 2,
      inTransitQuantity: 33,
    });
    const final = {
      ...op(),
      receiptReference: key(),
      verified: true,
      batchReceipts: t.lines
        .filter((l) => l.inTransitQuantity)
        .map((l) => ({
          transferLineBatchId: l.id,
          goodQuantity: l.inTransitQuantity,
          damagedQuantity: 0,
        })),
    };
    t = await transitionTransfer(f.receiver, t.id, "receive", final);
    expect(t).toMatchObject({
      status: "COMPLETED",
      receivedQuantity: 40,
      receivedGoodQuantity: 38,
      receivedDamagedQuantity: 2,
      inTransitQuantity: 0,
    });
    for (const [ctx, action, input] of [
      [f.requesterCtx, "submit", submit],
      [f.manager, "approve", approval],
      [f.manager, "dispatch", dispatch],
      [f.receiver, "receive", first],
      [f.receiver, "receive", final],
    ] as const)
      expect((await transitionTransfer(ctx, t.id, action, input)).status).toBe(
        "COMPLETED",
      );
    expect(t.events.map((e) => e.toStatus)).toEqual([
      "PROPOSED",
      "PENDING_APPROVAL",
      "RESERVED",
      "DISPATCHED",
      "IN_TRANSIT",
      "PARTIALLY_RECEIVED",
      "COMPLETED",
    ]);
    expect(await db!.auditEvent.count({ where: { entityId: t.id } })).toBe(14);
    expect(
      (await getConfirmedInboundRemaining(db!, [f.recipient.id], f.medicine.id))
        .confirmed,
    ).toEqual([]);
    const inventory = (
      await listInventory(f.receiver, f.recipient.id, { page: 1, pageSize: 25 })
    ).data.find((p) => p.medicineId === f.medicine.id)!;
    expect(inventory).toMatchObject({
      physicalQuantity: 40,
      quarantinedQuantity: 2,
      usableAvailableQuantity: 38,
      inTransitInboundQuantity: 0,
    });
    await reconcile(f);
  }, 360000);

  it.each(["PROPOSED", "PENDING_APPROVAL", "RESERVED"] as const)(
    "cancels %s atomically and exact retries do not release twice",
    async (status) => {
      const f = await fixture();
      const t = await (status === "PROPOSED"
        ? f.create()
        : status === "PENDING_APPROVAL"
          ? f.pending()
          : f.reserved());
      const input = op();
      const ctx = status === "RESERVED" ? f.manager : f.requesterCtx;
      expect(
        (await transitionTransfer(ctx, t.id, "cancel", input)).status,
      ).toBe("CANCELLED");
      expect(
        (await transitionTransfer(ctx, t.id, "cancel", input)).status,
      ).toBe("CANCELLED");
      expect(
        (
          await db!.medicineBatch.aggregate({
            where: { medicineId: f.medicine.id },
            _sum: { reservedQuantity: true },
          })
        )._sum.reservedQuantity,
      ).toBe(0);
      expect(
        await db!.inventoryLedgerEntry.count({
          where: {
            idempotencyKey: input.idempotencyKey,
            eventType: "RELEASE_RESERVATION",
          },
        }),
      ).toBe(status === "RESERVED" ? 2 : 0);
      expect(
        (
          await getConfirmedInboundRemaining(
            db!,
            [f.recipient.id],
            f.medicine.id,
          )
        ).confirmed,
      ).toEqual([]);
      await reconcile(f);
    },
  );
  it("rejects a pending proposal with audit, no inventory movement and idempotent replay", async () => {
    const f = await fixture();
    const t = await f.pending();
    const input = op();
    expect(
      (await transitionTransfer(f.manager, t.id, "reject", input)).status,
    ).toBe("REJECTED");
    expect(
      (await transitionTransfer(f.manager, t.id, "reject", input)).status,
    ).toBe("REJECTED");
    expect(
      await db!.inventoryLedgerEntry.count({ where: { referenceId: t.id } }),
    ).toBe(0);
    expect(
      await db!.auditEvent.count({
        where: { entityId: t.id, action: "TRANSFER_REJECT" },
      }),
    ).toBe(2);
  });
  it("enforces self-approval/rejection, role union, donor/recipient scope and read-only roles on every action", async () => {
    const f = await fixture();
    let t = await f.pending();
    for (const action of ["approve", "reject"] as const) {
      const input =
        action === "approve" ? { approvedQuantity: 40, ...op() } : op();
      for (const ctx of [
        f.context(["PLATFORM_ADMIN"], f.requester.id, []),
        f.context(["INVENTORY_OFFICER"]),
        f.context(["FACILITY_MANAGER"], f.approver.id, [f.recipient.id]),
        f.context(["AUDITOR"]),
      ])
        await expect(
          transitionTransfer(ctx, t.id, action, input),
        ).rejects.toMatchObject({ status: 403 });
    }
    await expect(
      createTransfer(f.context(["AUDITOR"]), f.proposal()),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      createTransfer(
        f.context(["INVENTORY_OFFICER"], f.requester.id, []),
        f.proposal(),
      ),
    ).rejects.toMatchObject({ status: 403 });
    t = await transitionTransfer(
      f.context(["AUDITOR", "FACILITY_MANAGER"]),
      t.id,
      "approve",
      { approvedQuantity: 40, ...op() },
    );
    for (const action of ["cancel", "dispatch", "extend-reservation"] as const)
      await expect(
        transitionTransfer(f.context(["AUDITOR"]), t.id, action, {
          ...op(),
          ...(action === "extend-reservation"
            ? { reservationExpiresAt: "2026-12-09T00:00:00Z" }
            : {}),
        }),
      ).rejects.toMatchObject({ status: 403 });
    await expect(
      transitionTransfer(f.requesterCtx, t.id, "cancel", op()),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      transitionTransfer(
        f.context(["LOGISTICS_COORDINATOR"], f.approver.id, [f.recipient.id]),
        t.id,
        "dispatch",
        op(),
      ),
    ).rejects.toMatchObject({ status: 403 });
    t = await transitionTransfer(
      f.context(["LOGISTICS_COORDINATOR"], f.approver.id, [f.donor.id]),
      t.id,
      "dispatch",
      op(),
    );
    for (const ctx of [
      f.context(["AUDITOR"]),
      f.context(["INVENTORY_OFFICER"], f.approver.id, [f.donor.id]),
    ])
      await expect(
        transitionTransfer(ctx, t.id, "receive", receipt(t.lines[0].id, 1)),
      ).rejects.toMatchObject({ status: 403 });
    await expect(
      transitionTransfer(f.context(["AUDITOR"]), t.id, "in-transit", op()),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      transitionTransfer(
        f.context(["INVENTORY_OFFICER"]),
        t.id,
        "close-exception",
        {
          ...op(),
          discrepancies: t.lines.map((l) => ({
            transferLineBatchId: l.id,
            quantity: l.inTransitQuantity,
          })),
        },
      ),
    ).rejects.toMatchObject({ status: 403 });
  }, 360000);
  it("scopes list/detail and redacts raw foreign batch IDs while exposing shipment lines", async () => {
    const f = await fixture();
    const t = await f.reserved();
    const view = await getTransfer(f.receiver, t.id);
    expect(view.lines.every((l) => l.donorBatchId === null)).toBe(true);
    expect(view.lines.every((l) => l.batchNumberSnapshot && l.id)).toBe(true);
    const outsider = f.context(["AUDITOR"], f.approver.id, []);
    await expect(getTransfer(outsider, t.id)).rejects.toMatchObject({
      status: 403,
    });
    await expect(
      listTransfers(outsider, { facilityId: f.donor.id }),
    ).rejects.toMatchObject({ status: 403 });
    expect((await listTransfers(outsider, {})).pagination.total).toBe(0);
    expect(
      (await listTransfers(f.receiver, { status: "RESERVED", pageSize: 1 }))
        .data[0].id,
    ).toBe(t.id);
    expect(
      (
        await getTransfer(
          f.context(["PLATFORM_ADMIN"], f.approver.id, []),
          t.id,
        )
      ).lines[0].donorBatchId,
    ).not.toBeNull();
  });
  it("rechecks stale stock and failed approval rolls back idempotency, ledger and events", async () => {
    const f = await fixture([60]);
    const t = await f.pending(40);
    await consumeInventory(f.requesterCtx, {
      facilityId: f.donor.id,
      medicineId: f.medicine.id,
      consumedAt: now,
      batchAllocations: [{ batchId: f.batches[0].id, quantity: 30 }],
      ...op(),
    });
    const input = { approvedQuantity: 40, ...op() };
    await expect(
      transitionTransfer(f.manager, t.id, "approve", input),
    ).rejects.toMatchObject({ status: 409, code: "INSUFFICIENT_STOCK" });
    await noEffects(input.idempotencyKey);
    expect((await getTransfer(f.manager, t.id)).status).toBe(
      "PENDING_APPROVAL",
    );
    await reconcile(f);
  });
  it("serializes concurrent approvals without oversubscribing stock or recipient need", async () => {
    const f = await fixture([60]);
    const a = await f.pending(30);
    const b = await f.pending(30);
    const results = await Promise.allSettled(
      [a, b].map((t) =>
        transitionTransfer(f.manager, t.id, "approve", {
          approvedQuantity: 30,
          ...op(),
        }),
      ),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find((r) => r.status === "rejected")).toMatchObject({
      reason: { code: "INSUFFICIENT_STOCK" },
    });
    expect(
      (
        await db!.medicineBatch.findUniqueOrThrow({
          where: { id: f.batches[0].id },
        })
      ).reservedQuantity,
    ).toBe(30);
    await reconcile(f);
  });
  it("serializes independent donors contending for one recipient need", async () => {
    const f = await fixture([500]);
    await db!.stockPolicy.update({
      where: {
        facilityId_medicineId: {
          facilityId: f.recipient.id,
          medicineId: f.medicine.id,
        },
      },
      data: { safetyStockQuantity: 25 },
    });
    const a = await f.pending(25);
    const secondDonor = await db!.facility.create({
      data: {
        code: key(),
        name: "Synthetic competing donor",
        type: "TEST",
        timezone: "Asia/Kolkata",
        latitude: 19.02,
        longitude: 73,
        storageCapabilities: ["AMBIENT"],
      },
    });
    await db!.stockPolicy.create({
      data: {
        facilityId: secondDonor.id,
        medicineId: f.medicine.id,
        safetyStockQuantity: 10,
        reviewPeriodDays: 7,
        forecastHorizonDays: 30,
        donorReviewPeriodDays: 7,
        minRemainingShelfLifeDays: 1,
        deliverySafetyBufferMinutes: 0,
        serviceDependencyScore: 0.5,
      },
    });
    await db!.routeCache.create({
      data: {
        originFacilityId: secondDonor.id,
        destinationFacilityId: f.recipient.id,
        provider: "SIMULATED",
        distanceMeters: 10000,
        durationSeconds: 600,
        retrievedAt: new Date(now),
        expiresAt: new Date("2027-01-01"),
      },
    });
    const admin = f.context(["PLATFORM_ADMIN"]);
    await receiveInventory(admin, {
      facilityId: secondDonor.id,
      medicineId: f.medicine.id,
      batchNumber: "SECOND-DONOR",
      expiryDate: "2027-02-01",
      quantity: 500,
      ...op(),
    });
    const proposed = await createTransfer(f.requesterCtx, {
      ...f.proposal(25),
      donorFacilityId: secondDonor.id,
    });
    const b = await transitionTransfer(
      f.requesterCtx,
      proposed.id,
      "submit",
      op(),
    );
    const results = await Promise.allSettled(
      [a, b].map((t) =>
        transitionTransfer(admin, t.id, "approve", {
          approvedQuantity: 25,
          ...op(),
        }),
      ),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find((r) => r.status === "rejected")).toMatchObject({
      reason: { code: "INSUFFICIENT_STOCK" },
    });
  });
  it("prevents double dispatch under concurrent same-key and new-key requests", async () => {
    const f = await fixture();
    const t = await f.reserved();
    const input = op();
    const retries = await Promise.all([
      transitionTransfer(f.manager, t.id, "dispatch", input),
      transitionTransfer(f.manager, t.id, "dispatch", input),
    ]);
    expect(retries.every((t) => t.dispatchedQuantity === 40)).toBe(true);
    await expect(
      transitionTransfer(f.manager, t.id, "dispatch", op()),
    ).rejects.toMatchObject({ code: "INVALID_STATE_TRANSITION" });
    expect(
      await db!.inventoryLedgerEntry.count({
        where: { referenceId: t.id, eventType: "DISPATCH" },
      }),
    ).toBe(2);
    await reconcile(f);
  });
  it("serializes approval against consumption and dispatch against cancellation", async () => {
    const f = await fixture([60]);
    const t = await f.pending(40);
    const results = await Promise.allSettled([
      transitionTransfer(f.manager, t.id, "approve", {
        approvedQuantity: 40,
        ...op(),
      }),
      consumeInventory(f.requesterCtx, {
        facilityId: f.donor.id,
        medicineId: f.medicine.id,
        consumedAt: now,
        batchAllocations: [{ batchId: f.batches[0].id, quantity: 30 }],
        ...op(),
      }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const g = await fixture();
    const reserved = await g.reserved();
    const race = await Promise.allSettled([
      transitionTransfer(g.manager, reserved.id, "cancel", op()),
      transitionTransfer(g.manager, reserved.id, "dispatch", op()),
    ]);
    expect(race.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    await reconcile(f);
    await reconcile(g);
  });
  it("requires verification, rejects duplicate receipt references across keys, overreceipt and foreign/duplicate lines", async () => {
    const f = await fixture();
    const t = await f.dispatched();
    const line = t.lines[0];
    const input = receipt(line.id, 5);
    await expect(
      transitionTransfer(f.receiver, t.id, "receive", {
        ...input,
        verified: false,
      }),
    ).rejects.toThrow();
    await expect(
      transitionTransfer(f.receiver, t.id, "receive", {
        ...input,
        batchReceipts: [input.batchReceipts[0], input.batchReceipts[0]],
      }),
    ).rejects.toThrow();
    await expect(
      transitionTransfer(f.receiver, t.id, "receive", receipt(key(), 1)),
    ).rejects.toMatchObject({ code: "TRANSFER_LINE_MISMATCH" });
    await expect(
      transitionTransfer(
        f.receiver,
        t.id,
        "receive",
        receipt(line.id, line.dispatchedQuantity + 1),
      ),
    ).rejects.toMatchObject({ code: "EXCESS_RECEIPT" });
    const results = await Promise.all([
      transitionTransfer(f.receiver, t.id, "receive", input),
      transitionTransfer(f.receiver, t.id, "receive", input),
    ]);
    expect(results.every((r) => r.receivedQuantity === 5)).toBe(true);
    await expect(
      transitionTransfer(f.receiver, t.id, "receive", { ...input, ...op() }),
    ).rejects.toMatchObject({ code: "DUPLICATE_RECEIPT" });
    expect(
      await db!.transferEvent.count({
        where: { transferId: t.id, receiptReference: input.receiptReference },
      }),
    ).toBe(1);
    await reconcile(f);
  });
  it("prevents concurrent receipts exceeding dispatched units and duplicate delivery references", async () => {
    const f = await fixture([100]);
    const t = await f.dispatched(20);
    const line = t.lines[0];
    const results = await Promise.allSettled(
      [receipt(line.id, 15), receipt(line.id, 15)].map((r) =>
        transitionTransfer(f.receiver, t.id, "receive", r),
      ),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find((r) => r.status === "rejected")).toMatchObject({
      reason: { code: "EXCESS_RECEIPT" },
    });
    const input = receipt(line.id, 1);
    const duplicates = await Promise.allSettled(
      [input, { ...input, ...op() }].map((r) =>
        transitionTransfer(f.receiver, t.id, "receive", r),
      ),
    );
    expect(duplicates.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(duplicates.find((r) => r.status === "rejected")).toMatchObject({
      reason: { code: "DUPLICATE_RECEIPT" },
    });
    await reconcile(f);
  });
  it("rolls back all recipient batches and counters on a later batch expiry mismatch", async () => {
    const f = await fixture();
    const t = await f.dispatched();
    await receiveInventory(f.receiver, {
      facilityId: f.recipient.id,
      medicineId: f.medicine.id,
      batchNumber: "LOT-1",
      expiryDate: "2028-01-01",
      quantity: 1,
      ...op(),
    });
    const input = {
      ...op(),
      receiptReference: key(),
      verified: true,
      batchReceipts: t.lines.map((l) => ({
        transferLineBatchId: l.id,
        goodQuantity: l.dispatchedQuantity,
        damagedQuantity: 0,
      })),
    };
    await expect(
      transitionTransfer(f.receiver, t.id, "receive", input),
    ).rejects.toMatchObject({ code: "BATCH_EXPIRY_MISMATCH" });
    await noEffects(input.idempotencyKey);
    expect(
      await db!.medicineBatch.count({
        where: {
          facilityId: f.recipient.id,
          medicineId: f.medicine.id,
          batchNumber: "LOT-0",
        },
      }),
    ).toBe(0);
    expect((await getTransfer(f.manager, t.id)).receivedQuantity).toBe(0);
    await reconcile(f);
  });
  it("merges concurrent shipments into one recipient batch identity without lost updates", async () => {
    const f = await fixture([150]);
    const a = await f.dispatched(20);
    const b = await f.dispatched(20);
    await Promise.all(
      [a, b].map((t) =>
        transitionTransfer(
          f.receiver,
          t.id,
          "receive",
          receipt(t.lines[0].id, 20),
        ),
      ),
    );
    const batches = await db!.medicineBatch.findMany({
      where: { facilityId: f.recipient.id, medicineId: f.medicine.id },
    });
    expect(batches).toHaveLength(1);
    expect(batches[0].physicalQuantity).toBe(40);
    await reconcile(f);
  });
  it.each(["DISPATCHED", "IN_TRANSIT", "PARTIALLY_RECEIVED"] as const)(
    "closes remaining discrepancies from %s without inventing recipient stock",
    async (source) => {
      const f = await fixture([100]);
      let t = await f.dispatched(20);
      if (source === "IN_TRANSIT")
        t = await transitionTransfer(f.manager, t.id, "in-transit", op());
      if (source === "PARTIALLY_RECEIVED")
        t = await transitionTransfer(
          f.receiver,
          t.id,
          "receive",
          receipt(t.lines[0].id, 4, 1),
        );
      await expect(
        transitionTransfer(f.manager, t.id, "close-exception", {
          ...op(),
          discrepancies: [{ transferLineBatchId: t.lines[0].id, quantity: 1 }],
        }),
      ).rejects.toMatchObject({ code: "DISCREPANCY_MISMATCH" });
      const input = {
        ...op(),
        discrepancies: t.lines.map((l) => ({
          transferLineBatchId: l.id,
          quantity: l.inTransitQuantity,
        })),
      };
      t = await transitionTransfer(f.manager, t.id, "close-exception", input);
      expect(t).toMatchObject({
        status: "EXCEPTION",
        inTransitQuantity: 0,
        discrepancyQuantity: source === "PARTIALLY_RECEIVED" ? 15 : 20,
      });
      expect(
        (await transitionTransfer(f.manager, t.id, "close-exception", input))
          .status,
      ).toBe("EXCEPTION");
      expect(
        (
          await getConfirmedInboundRemaining(
            db!,
            [f.recipient.id],
            f.medicine.id,
          )
        ).confirmed,
      ).toEqual([]);
      expect(
        (
          await db!.medicineBatch.aggregate({
            where: { facilityId: f.recipient.id, medicineId: f.medicine.id },
            _sum: { physicalQuantity: true },
          })
        )._sum.physicalQuantity ?? 0,
      ).toBe(source === "PARTIALLY_RECEIVED" ? 5 : 0);
      await reconcile(f);
    },
  );
  it("honors fixed reservation expiry, required-by cap and authorized explicit extension", async () => {
    const f = await fixture();
    let capped = await createTransfer(f.requesterCtx, {
      ...f.proposal(),
      requiredBy: "2026-12-06T12:00:00Z",
    });
    await transitionTransfer(f.requesterCtx, capped.id, "submit", op());
    capped = await transitionTransfer(f.manager, capped.id, "approve", {
      approvedQuantity: 40,
      ...op(),
    });
    expect(capped.reservationExpiresAt).toBe("2026-12-06T12:00:00.000Z");
    const cappedAtExpiry = f.context(
      ["FACILITY_MANAGER"],
      f.approver.id,
      [f.donor.id],
      capped.reservationExpiresAt!,
    );
    await expect(
      transitionTransfer(cappedAtExpiry, capped.id, "dispatch", op()),
    ).rejects.toMatchObject({ code: "RESERVATION_EXPIRED" });
    const pastReqBy = { ...op(), reservationExpiresAt: "2026-12-09T00:00:00Z" };
    await expect(
      transitionTransfer(cappedAtExpiry, capped.id, "extend-reservation", pastReqBy),
    ).rejects.toMatchObject({ status: 422 });
    await noEffects(pastReqBy.idempotencyKey);

    let t = await createTransfer(f.requesterCtx, {
      ...f.proposal(),
      requiredBy: "2026-12-10T00:00:00Z",
    });
    await transitionTransfer(f.requesterCtx, t.id, "submit", op());
    t = await transitionTransfer(f.manager, t.id, "approve", {
      approvedQuantity: 40,
      ...op(),
    });
    expect(t.reservationExpiresAt).toBe("2026-12-08T00:00:00.000Z");
    const later = f.context(
      ["FACILITY_MANAGER"],
      f.approver.id,
      [f.donor.id],
      t.reservationExpiresAt!,
    );
    await expect(
      transitionTransfer(later, t.id, "dispatch", op()),
    ).rejects.toMatchObject({ code: "RESERVATION_EXPIRED" });
    await expect(
      transitionTransfer(
        f.context(["FACILITY_MANAGER"], f.approver.id, [f.recipient.id]),
        t.id,
        "extend-reservation",
        { ...op(), reservationExpiresAt: "2026-12-09T00:00:00Z" },
      ),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      transitionTransfer(later, t.id, "extend-reservation", {
        ...op(),
        reservationExpiresAt: t.reservationExpiresAt,
      }),
    ).rejects.toMatchObject({ status: 422 });
    const input = { ...op(), reservationExpiresAt: "2026-12-09T00:00:00Z" };
    expect(
      (await transitionTransfer(later, t.id, "extend-reservation", input))
        .status,
    ).toBe("RESERVED");
    expect(
      (await transitionTransfer(later, t.id, "extend-reservation", input))
        .reservationExpiresAt,
    ).toBe("2026-12-09T00:00:00.000Z");
    const approvedArrivalMs = Date.parse(t.estimatedArrivalAt!);
    const dispatchedAtLater = await transitionTransfer(
      later,
      t.id,
      "dispatch",
      op(),
    );
    expect(dispatchedAtLater.status).toBe("DISPATCHED");
    expect(Date.parse(dispatchedAtLater.estimatedArrivalAt!)).toBe(
      Date.parse(t.reservationExpiresAt!) +
        (approvedArrivalMs - Date.parse(t.approvedAt!)),
    );
    await reconcile(f);
  });
  it("shifts delayed dispatch ETA and rejects when post-arrival shelf life falls below policy", async () => {
    const f = await fixture([2, 75]);
    await db!.stockPolicy.update({
      where: {
        facilityId_medicineId: {
          facilityId: f.recipient.id,
          medicineId: f.medicine.id,
        },
      },
      data: { minRemainingShelfLifeDays: 2 },
    });
    await db!.medicineBatch.update({
      where: { id: f.batches[0].id },
      data: { expiryDate: new Date("2026-12-07T00:00:00.000Z") },
    });
    const t = await f.reserved(2);
    const delayed = f.context(
      ["FACILITY_MANAGER"],
      f.approver.id,
      [f.donor.id],
      "2026-12-07T00:00:00.000Z",
    );
    const input = op();
    await expect(
      transitionTransfer(delayed, t.id, "dispatch", input),
    ).rejects.toMatchObject({ code: "BATCH_INELIGIBLE" });
    await noEffects(input.idempotencyKey);
    expect((await getTransfer(f.manager, t.id)).status).toBe("RESERVED");
    await reconcile(f);
  });
  it("rechecks quality/expiry at dispatch and does not consume reserved stock when ineligible", async () => {
    const f = await fixture();
    const t = await f.reserved();
    await db!.medicineBatch.update({
      where: { id: f.batches[0].id },
      data: { qualityStatus: "PENDING" },
    });
    const input = op();
    await expect(
      transitionTransfer(f.manager, t.id, "dispatch", input),
    ).rejects.toMatchObject({ code: "BATCH_INELIGIBLE" });
    await noEffects(input.idempotencyKey);
    expect((await getTransfer(f.manager, t.id)).status).toBe("RESERVED");
    await transitionTransfer(f.manager, t.id, "cancel", op());
    await reconcile(f);
  });
  it("rejects stale versions, changed payloads, actions and actors without reapplying effects", async () => {
    const f = await fixture();
    const t = await f.pending();
    const input = { approvedQuantity: 40, expectedVersion: t.version, ...op() };
    await transitionTransfer(f.manager, t.id, "approve", input);
    await expect(
      transitionTransfer(f.manager, t.id, "approve", {
        ...input,
        approvedQuantity: 20,
      }),
    ).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
    await expect(
      transitionTransfer(
        f.context(["PLATFORM_ADMIN"], f.requester.id),
        t.id,
        "approve",
        input,
      ),
    ).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
    await expect(
      transitionTransfer(f.manager, t.id, "dispatch", {
        ...op(),
        idempotencyKey: input.idempotencyKey,
      }),
    ).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
    await expect(
      transitionTransfer(f.manager, t.id, "dispatch", {
        ...op(),
        expectedVersion: t.version,
      }),
    ).rejects.toMatchObject({ code: "CONCURRENT_MODIFICATION" });
    expect(
      (await transitionTransfer(f.manager, t.id, "approve", input)).status,
    ).toBe("RESERVED");
    await expect(
      transitionTransfer(f.context(["AUDITOR"]), t.id, "approve", input),
    ).rejects.toMatchObject({ status: 403 });
  });
  it("rejects frontend stock overrides, missing policy, excessive approval and persists valid advisory recommendation identity", async () => {
    const f = await fixture();
    await expect(
      createTransfer(f.requesterCtx, { ...f.proposal(), approvedQuantity: 1 }),
    ).rejects.toThrow();
    await expect(
      createTransfer(f.requesterCtx, f.proposal(500)),
    ).rejects.toMatchObject({ code: "INSUFFICIENT_STOCK" });
    await expect(
      createTransfer(f.requesterCtx, {
        ...f.proposal(),
        recommendationId: key(),
      }),
    ).rejects.toMatchObject({ code: "RECOMMENDATION_MISMATCH" });
    let t = await createTransfer(f.requesterCtx, {
      ...f.proposal(),
      recommendationId: recommendationIdentity(f.recipient.id, f.medicine.id),
    });
    t = await transitionTransfer(f.requesterCtx, t.id, "submit", op());
    await expect(
      transitionTransfer(f.manager, t.id, "approve", {
        ...op(),
        approvedQuantity: 41,
      }),
    ).rejects.toMatchObject({ status: 422 });
    await db!.stockPolicy.update({
      where: {
        facilityId_medicineId: {
          facilityId: f.recipient.id,
          medicineId: f.medicine.id,
        },
      },
      data: { minRemainingShelfLifeDays: null },
    });
    await expect(
      transitionTransfer(f.manager, t.id, "approve", {
        ...op(),
        approvedQuantity: 40,
      }),
    ).rejects.toMatchObject({ code: "HUMAN_REVIEW_REQUIRED" });
  });
  it("protects reservations from quarantine and validates a smaller independent approval", async () => {
    const f = await fixture([100]);
    const t = await f.pending(40);
    const reserved = await transitionTransfer(f.manager, t.id, "approve", {
      ...op(),
      approvedQuantity: 20,
    });
    expect(reserved.lines[0].allocatedQuantity).toBe(20);
    await expect(
      quarantineBatch(f.requesterCtx, f.batches[0].id, {
        ...op(),
        quantity: 90,
      }),
    ).rejects.toMatchObject({ code: "INSUFFICIENT_STOCK" });
    await reconcile(f);
  });
  it("rejects every disallowed state/action pair, including all terminal states", async () => {
    const f = await fixture();
    const allowed: Record<TransferAction, TransferStatus[]> = {
      submit: ["PROPOSED"],
      approve: ["PENDING_APPROVAL"],
      reject: ["PENDING_APPROVAL"],
      cancel: ["PROPOSED", "PENDING_APPROVAL", "RESERVED"],
      dispatch: ["RESERVED"],
      "in-transit": ["DISPATCHED"],
      "extend-reservation": ["RESERVED"],
      receive: ["DISPATCHED", "IN_TRANSIT", "PARTIALLY_RECEIVED"],
      "close-exception": ["DISPATCHED", "IN_TRANSIT", "PARTIALLY_RECEIVED"],
    };
    for (const status of [
      "PROPOSED",
      "PENDING_APPROVAL",
      "RESERVED",
      "DISPATCHED",
      "IN_TRANSIT",
      "PARTIALLY_RECEIVED",
      "COMPLETED",
      "REJECTED",
      "CANCELLED",
      "EXCEPTION",
    ] as TransferStatus[]) {
      const t = await db!.transfer.create({
        data: {
          code: key(),
          status,
          donorFacilityId: f.donor.id,
          recipientFacilityId: f.recipient.id,
          medicineId: f.medicine.id,
          proposedQuantity: 1,
          requestedById: f.requester.id,
          priority: "LOW",
        },
      });
      for (const action of Object.keys(allowed) as TransferAction[]) {
        if (allowed[action].includes(status)) continue;
        const input =
          action === "approve"
            ? { ...op(), approvedQuantity: 1 }
            : action === "receive"
              ? receipt(key(), 1)
              : action === "close-exception"
                ? {
                    ...op(),
                    discrepancies: [
                      { transferLineBatchId: key(), quantity: 1 },
                    ],
                  }
                : action === "extend-reservation"
                  ? { ...op(), reservationExpiresAt: "2026-12-09T00:00:00Z" }
                  : op();
        await expect(
          transitionTransfer(f.manager, t.id, action, input),
          `${status}/${action}`,
        ).rejects.toMatchObject({ code: "INVALID_STATE_TRANSITION" });
        await noEffects(input.idempotencyKey);
      }
    }
  }, 360000);
});
