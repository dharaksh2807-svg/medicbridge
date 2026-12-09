import { z } from "zod";
import { quantitySchema, uuidSchema } from "./common";
import { transferStatusSchema } from "./transfer-status";
import type { TransferDTO } from "./dto";

const lineResponseSchema = z
  .object({
    id: z.string().min(1),
    // Donor identifiers may be redacted by facility scope.
    donorBatchId: z.string().nullable().optional(),
    recipientBatchId: z.string().nullable().optional(),
    allocatedQuantity: quantitySchema.optional(),
    quantity: quantitySchema.optional(),
    dispatchedQuantity: quantitySchema,
    receivedGoodQuantity: quantitySchema,
    receivedDamagedQuantity: quantitySchema,
    discrepancyQuantity: quantitySchema,
  })
  .passthrough();
const eventResponseSchema = z
  .object({
    id: z.string().min(1),
    fromStatus: transferStatusSchema.nullable().optional(),
    toStatus: transferStatusSchema,
    createdAt: z.iso.datetime({ offset: true }),
  })
  .passthrough();
const enrichmentFields = {
  lineBatches: z.array(lineResponseSchema).optional(),
  lines: z.array(lineResponseSchema).optional(),
  batches: z.array(lineResponseSchema).optional(),
  transferLineBatches: z.array(lineResponseSchema).optional(),
  transferLineBatch_transfer: z.array(lineResponseSchema).optional(),
  events: z.array(eventResponseSchema).optional(),
  timeline: z.array(eventResponseSchema).optional(),
  transferEvents: z.array(eventResponseSchema).optional(),
  transferEvent_transfer: z.array(eventResponseSchema).optional(),
};

/** The canonical DTO is required even when optional display enrichment is absent. */
export const transferResponseSchema = z
  .object({
    id: uuidSchema,
    code: z.string().min(1),
    donorFacilityId: uuidSchema,
    recipientFacilityId: uuidSchema,
    medicineId: uuidSchema,
    status: transferStatusSchema,
    proposedQuantity: quantitySchema,
    approvedQuantity: quantitySchema.nullable(),
    dispatchedQuantity: quantitySchema.nullable(),
    receivedQuantity: quantitySchema,
    requiredBy: z.iso.datetime({ offset: true }).nullable(),
    estimatedArrivalAt: z.iso.datetime({ offset: true }).nullable(),
    ...enrichmentFields,
  })
  .passthrough() satisfies z.ZodType<TransferDTO>;

// Existing callers accept both a DTO and a view containing the DTO under `transfer`.
export const transferRecordResponseSchema = z.union([
  transferResponseSchema.extend({ transfer: z.null().optional() }),
  z
    .object({ transfer: transferResponseSchema, ...enrichmentFields })
    .passthrough(),
]);
