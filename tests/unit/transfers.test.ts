import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  transferActionSchema,
  transferApprovalSchema,
  transferReceiptSchema,
  transferExceptionSchema,
  transferStatusSchema,
} from "@/contracts/transfers";
import { requireTransferPermission } from "@/server/permissions/policy";
import { errorResponse } from "@/server/api/errors";
const key = randomUUID();
const receipt = {
  idempotencyKey: key,
  receiptReference: "DELIVERY-1",
  verified: true,
  batchReceipts: [
    { transferLineBatchId: randomUUID(), goodQuantity: 1, damagedQuantity: 0 },
  ],
};
describe("Phase 4A transfer boundaries", () => {
  it.each(["APPROVED", "RECEIVED"])(
    "does not introduce persisted %s",
    (status) =>
      expect(transferStatusSchema.safeParse(status).success).toBe(false),
  );
  it.each([
    { batchAllocations: [] },
    { dispatchedQuantity: 1 },
    { dispatchedAt: "2026-12-06T00:00:00Z" },
    { actorUserId: key },
    { availableStock: 100 },
    { status: "COMPLETED" },
    { expectedVersion: -1 },
  ])(
    "rejects client authority, stock and timestamp overrides: %j",
    (override) =>
      expect(
        transferActionSchema.safeParse({ idempotencyKey: key, ...override })
          .success,
      ).toBe(false),
  );
  it.each([0, -1, 1.5, 2147483648, NaN, Infinity, "1"])(
    "rejects invalid approval quantity %s",
    (approvedQuantity) =>
      expect(
        transferApprovalSchema.safeParse({
          idempotencyKey: key,
          approvedQuantity,
        }).success,
      ).toBe(false),
  );
  it("requires verified nonempty delivery identity and positive unique bounded lines", () => {
    for (const overrides of [
      { verified: false },
      { verified: undefined },
      { receiptReference: " " },
      { batchReceipts: [] },
      { batchReceipts: [receipt.batchReceipts[0], receipt.batchReceipts[0]] },
      { batchReceipts: [{ ...receipt.batchReceipts[0], goodQuantity: 0 }] },
      {
        batchReceipts: [
          {
            ...receipt.batchReceipts[0],
            goodQuantity: 2147483647,
            damagedQuantity: 1,
          },
        ],
      },
      {
        batchReceipts: [{ ...receipt.batchReceipts[0], recipientBatchId: key }],
      },
    ])
      expect(
        transferReceiptSchema.safeParse({ ...receipt, ...overrides }).success,
      ).toBe(false);
    expect(
      transferReceiptSchema.parse({
        ...receipt,
        receiptReference: " DELIVERY-1 ",
      }).receiptReference,
    ).toBe("DELIVERY-1");
  });
  it("requires a reason and distinct nonzero discrepancy lines", () => {
    const line = { transferLineBatchId: key, quantity: 1 };
    for (const body of [
      { idempotencyKey: key, discrepancies: [line] },
      { idempotencyKey: key, reason: "lost", discrepancies: [line, line] },
      {
        idempotencyKey: key,
        reason: "lost",
        discrepancies: [{ ...line, quantity: 0 }],
      },
    ])
      expect(transferExceptionSchema.safeParse(body).success).toBe(false);
  });
  it("does not let a requester who is now read-only cancel a proposal", () => {
    expect(() =>
      requireTransferPermission(
        { id: key, roles: ["AUDITOR"], facilityIds: ["donor"] },
        "cancel",
        {
          donorFacilityId: "donor",
          recipientFacilityId: "recipient",
          requestedById: key,
          status: "PROPOSED",
        },
      ),
    ).toThrow();
  });
  it.each(["40P01", "40001", "55P03"])(
    "maps PostgreSQL locking error %s without disclosing database details",
    async (code) => {
      const response = errorResponse({
        code: "P2010",
        meta: { code, message: "private database error" },
      });
      expect(response.status).toBe(409);
      const body = await response.json();
      expect(body.error.code).toBe("CONCURRENT_MODIFICATION");
      expect(JSON.stringify(body)).not.toContain("private database error");
    },
  );
});
