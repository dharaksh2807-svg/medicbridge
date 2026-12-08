import { z } from "zod";
import {
  uuidSchema,
  positiveQuantitySchema,
  reasonSchema,
  idempotencyKeySchema,
  quantitySchema,
  paginationSchema,
} from "./common";
import type { TransferDTO } from "./dto";
export const transferStatusSchema = z.enum([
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
]);
export type TransferStatus = z.infer<typeof transferStatusSchema>;
export const transferProposalSchema = z
  .object({
    recommendationId: uuidSchema.optional(),
    donorFacilityId: uuidSchema,
    recipientFacilityId: uuidSchema,
    medicineId: uuidSchema,
    proposedQuantity: positiveQuantitySchema,
    requiredBy: z.iso.datetime().optional(),
    reason: reasonSchema,
    idempotencyKey: idempotencyKeySchema,
  })
  .strict()
  .refine(
    (x) => x.donorFacilityId !== x.recipientFacilityId,
    "Donor and recipient must differ",
  );

export const transferActionSchema = z
  .object({
    idempotencyKey: idempotencyKeySchema,
    expectedVersion: quantitySchema.optional(),
    reason: reasonSchema.optional(),
    note: reasonSchema.optional(),
  })
  .strict();
export const transferReasonSchema = transferActionSchema.extend({
  reason: reasonSchema,
});
export const transferApprovalSchema = transferActionSchema.extend({
  approvedQuantity: positiveQuantitySchema,
});
export const transferExtensionSchema = transferReasonSchema.extend({
  reservationExpiresAt: z.iso.datetime(),
});
const receiptLineSchema = z
  .object({
    transferLineBatchId: uuidSchema,
    goodQuantity: quantitySchema,
    damagedQuantity: quantitySchema,
  })
  .strict()
  .refine(
    (l) =>
      l.goodQuantity + l.damagedQuantity > 0 &&
      l.goodQuantity + l.damagedQuantity <= 2147483647,
    "Invalid receipt total",
  );
export const transferReceiptSchema = transferActionSchema.extend({
  receiptReference: z.string().trim().min(1).max(128),
  verified: z.literal(true),
  batchReceipts: z
    .array(receiptLineSchema)
    .min(1)
    .max(1000)
    .refine(
      (lines) =>
        new Set(lines.map((l) => l.transferLineBatchId)).size === lines.length,
      "Duplicate line",
    ),
});
export const transferExceptionSchema = transferReasonSchema.extend({
  discrepancies: z
    .array(
      z
        .object({
          transferLineBatchId: uuidSchema,
          quantity: positiveQuantitySchema,
        })
        .strict(),
    )
    .min(1)
    .max(1000)
    .refine(
      (lines) =>
        new Set(lines.map((l) => l.transferLineBatchId)).size === lines.length,
      "Duplicate line",
    ),
});
export const transferListSchema = paginationSchema
  .extend({
    facilityId: uuidSchema.optional(),
    status: transferStatusSchema.optional(),
  })
  .strict();
export type TransferAction =
  | "submit"
  | "approve"
  | "reject"
  | "cancel"
  | "dispatch"
  | "in-transit"
  | "extend-reservation"
  | "receive"
  | "close-exception";
export type TransferDetailDTO = TransferDTO & {
  status: TransferStatus;
  version: number;
  requestedById: string;
  approvedById: string | null;
  dispatchedById: string | null;
  receivedById: string | null;
  approvedAt: string | null;
  reservationExpiresAt: string | null;
  createdAt: string;
  updatedAt: string;
  receivedGoodQuantity: number;
  receivedDamagedQuantity: number;
  discrepancyQuantity: number;
  inTransitQuantity: number;
  dataSource: "SYNTHETIC_OPERATION";
  lines: Array<{
    id: string;
    donorBatchId: string | null;
    recipientBatchId: string | null;
    batchNumberSnapshot: string;
    batchExpirySnapshot: string;
    allocatedQuantity: number;
    dispatchedQuantity: number;
    receivedGoodQuantity: number;
    receivedDamagedQuantity: number;
    discrepancyQuantity: number;
    inTransitQuantity: number;
  }>;
  events: Array<{
    id: string;
    fromStatus: TransferStatus | null;
    toStatus: TransferStatus;
    actorUserId: string;
    note: string | null;
    receiptReference: string | null;
    createdAt: string;
  }>;
};
