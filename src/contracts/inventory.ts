import { z } from "zod";
import {
  quantitySchema,
  positiveQuantitySchema,
  uuidSchema,
  reasonSchema,
  idempotencyKeySchema,
} from "./common";
export const bucketsSchema = z
  .object({
    physicalQuantity: quantitySchema,
    reservedQuantity: quantitySchema,
    quarantinedQuantity: quantitySchema,
    expiredQuantity: quantitySchema,
  })
  .refine(
    (b) =>
      b.reservedQuantity + b.quarantinedQuantity + b.expiredQuantity <=
      b.physicalQuantity,
    "Blocked buckets exceed physical stock",
  );
export type InventoryBuckets = z.infer<typeof bucketsSchema>;
export const receiptSchema = z
  .object({
    facilityId: uuidSchema,
    medicineId: uuidSchema,
    batchNumber: z.string().trim().min(1).max(100),
    expiryDate: z.iso.date(),
    quantity: positiveQuantitySchema,
    reason: reasonSchema,
    idempotencyKey: idempotencyKeySchema,
  })
  .strict();
export const transferReceiptSchema = z
  .object({
    batchReceipts: z
      .array(
        z
          .object({
            transferLineBatchId: uuidSchema,
            goodQuantity: quantitySchema,
            damagedQuantity: quantitySchema,
          })
          .strict()
          .refine((x) => x.goodQuantity + x.damagedQuantity > 0),
      )
      .min(1)
      .max(100),
    reason: reasonSchema,
    idempotencyKey: idempotencyKeySchema,
  })
  .strict()
  .refine(
    (x) =>
      new Set(x.batchReceipts.map((r) => r.transferLineBatchId)).size ===
      x.batchReceipts.length,
    "Duplicate shipment line",
  );
