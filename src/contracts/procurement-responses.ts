import { z } from "zod";
import { quantitySchema, uuidSchema } from "./common";
import type { PurchaseOrderDTO, SupplierDTO } from "./core";
import type { ProcurementRecommendationDTO } from "./dto";

export const procurementRecommendationResponseSchema = z
  .object({
    facilityId: uuidSchema,
    medicineId: uuidSchema,
    usableAvailableQuantity: z.number().int().nonnegative(),
    projectedDemandDuringLeadTime: z.number().nonnegative(),
    confirmedInboundQuantity: z.number().int().nonnegative(),
    safetyStockQuantity: quantitySchema,
    suggestedOrderQuantity: quantitySchema,
    supplierId: uuidSchema.nullable(),
    estimatedCostMinor: z.number().int().nonnegative().nullable(),
    currency: z.string().nullable(),
    reasonCodes: z.array(z.string()),
  })
  .passthrough() satisfies z.ZodType<ProcurementRecommendationDTO>;

export const purchaseOrderResponseSchema = z
  .object({
    id: uuidSchema,
    facilityId: uuidSchema,
    supplierId: uuidSchema,
    status: z.enum(["DRAFT", "SUBMITTED", "APPROVED", "ORDERED", "RECEIVED"]),
    currency: z.string(),
    subtotalMinor: quantitySchema,
    createdById: z.string().min(1),
    approvedById: z.string().nullable(),
    expectedDeliveryAt: z.iso.datetime({ offset: true }).nullable(),
    orderedAt: z.iso.datetime({ offset: true }).nullable(),
    lines: z.array(
      z
        .object({
          id: z.string().min(1),
          medicineId: uuidSchema,
          quantityOrdered: quantitySchema,
          quantityReceived: quantitySchema,
          unitCostMinor: quantitySchema,
          packSizeSnapshot: quantitySchema.positive(),
        })
        .passthrough(),
    ),
    provenance: z.literal("SYNTHETIC"),
  })
  .passthrough() satisfies z.ZodType<PurchaseOrderDTO>;

export const supplierResponseSchema = z
  .object({
    id: uuidSchema,
    code: z.string(),
    name: z.string(),
    leadTimeDays: quantitySchema,
    minimumOrderQuantity: quantitySchema.positive(),
    packSize: quantitySchema.positive(),
    status: z.string(),
    contactMetadata: z.unknown(),
    medicines: z.array(
      z
        .object({
          medicineId: uuidSchema,
          leadTimeDays: quantitySchema,
          minimumOrderQuantity: quantitySchema.positive(),
          packSize: quantitySchema.positive(),
          unitCostMinor: quantitySchema,
          currency: z.literal("INR"),
        })
        .passthrough(),
    ),
    provenance: z.literal("SYNTHETIC"),
  })
  .passthrough() satisfies z.ZodType<SupplierDTO>;
