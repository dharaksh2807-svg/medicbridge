import { z } from "zod";
import { quantitySchema, uuidSchema } from "./common";
import type { ConsumptionDTO } from "./core";
import type { BatchDTO, InventoryPositionDTO, LedgerEntryDTO } from "./dto";

export const batchResponseSchema = z
  .object({
    id: uuidSchema,
    facilityId: uuidSchema,
    medicineId: uuidSchema,
    batchNumber: z.string(),
    expiryDate: z.iso.date(),
    qualityStatus: z.string(),
    physicalQuantity: quantitySchema,
    reservedQuantity: quantitySchema,
    quarantinedQuantity: quantitySchema,
    expiredQuantity: quantitySchema,
    usableAvailableQuantity: quantitySchema,
  })
  .passthrough() satisfies z.ZodType<BatchDTO>;

export const inventoryPositionResponseSchema = z
  .object({
    facilityId: uuidSchema,
    medicineId: uuidSchema,
    physicalQuantity: z.number().int().nonnegative(),
    reservedQuantity: z.number().int().nonnegative(),
    quarantinedQuantity: z.number().int().nonnegative(),
    expiredQuantity: z.number().int().nonnegative(),
    usableAvailableQuantity: z.number().int().nonnegative(),
    inTransitInboundQuantity: z.number().int().nonnegative(),
    asOf: z.iso.datetime({ offset: true }),
  })
  .passthrough() satisfies z.ZodType<InventoryPositionDTO>;

export const ledgerEntryResponseSchema = z
  .object({
    id: uuidSchema,
    batchId: uuidSchema,
    medicineId: uuidSchema,
    eventType: z.string(),
    physicalDelta: z.number().int(),
    reservedDelta: z.number().int(),
    quarantinedDelta: z.number().int(),
    expiredDelta: z.number().int(),
    reason: z.string(),
    referenceType: z.string(),
    referenceId: z.string(),
    actorUserId: z.string(),
    createdAt: z.iso.datetime({ offset: true }),
  })
  .passthrough() satisfies z.ZodType<LedgerEntryDTO>;

export const consumptionResponseSchema = z
  .object({
    id: uuidSchema,
    facilityId: uuidSchema,
    medicineId: uuidSchema,
    consumedOn: z.iso.date(),
    quantity: quantitySchema,
    source: z.string(),
    confidence: z.number().nullable(),
  })
  .passthrough() satisfies z.ZodType<ConsumptionDTO>;
