import { z } from "zod";
import {
  paginationSchema,
  uuidSchema,
  quantitySchema,
  positiveQuantitySchema,
  reasonSchema,
  idempotencyKeySchema,
} from "./common";

const text = z.string().trim().min(1).max(200);
const strings = z.array(text).max(30);
export const mutationFields = {
  reason: reasonSchema,
  idempotencyKey: idempotencyKeySchema,
};
export const statusSchema = z.enum(["ACTIVE", "INACTIVE"]);
export const criticalitySchema = z.enum(["CRITICAL", "HIGH", "NORMAL", "LOW"]);
export const listSchema = paginationSchema
  .extend({ q: z.string().trim().max(200).optional() })
  .strict();
export const facilityListSchema = listSchema.extend({
  type: text.optional(),
  status: statusSchema.optional(),
});
export const medicineListSchema = listSchema.extend({
  category: text.optional(),
  criticality: criticalitySchema.optional(),
});
export const inventoryListSchema = listSchema.extend({
  medicineId: uuidSchema.optional(),
});
export const supplierListSchema = listSchema.extend({
  status: statusSchema.optional(),
  medicineId: uuidSchema.optional(),
});
export const facilityFields = z
  .object({
    code: text,
    name: text,
    type: text,
    address: z.string().trim().max(1000).nullable().optional(),
    latitude: z.number().min(-90).max(90).nullable().optional(),
    longitude: z.number().min(-180).max(180).nullable().optional(),
    timezone: text.refine((s) => {
      try {
        new Intl.DateTimeFormat("en", { timeZone: s });
        return true;
      } catch {
        return false;
      }
    }, "Invalid timezone"),
    storageCapabilities: strings,
    status: statusSchema,
  })
  .strict();
export const facilityCreateSchema = facilityFields.extend({
  timezone: facilityFields.shape.timezone.default("UTC"),
  storageCapabilities: strings.default([]),
  status: statusSchema.default("ACTIVE"),
  ...mutationFields,
});
export const facilityUpdateSchema = facilityFields
  .partial()
  .extend(mutationFields)
  .refine(hasChanges, "No changes supplied");
function hasChanges(v: object) {
  return Object.keys(v).some((k) => !["reason", "idempotencyKey"].includes(k));
}
export const medicineFields = z
  .object({
    canonicalCode: text,
    genericName: text,
    displayName: text,
    strength: text,
    dosageForm: text,
    unitOfMeasure: text,
    category: text,
    criticality: criticalitySchema,
    storageRequirements: strings,
    active: z.boolean(),
  })
  .strict();
export const medicineCreateSchema = medicineFields.extend({
  storageRequirements: strings.default([]),
  active: z.boolean().default(true),
  ...mutationFields,
});
export const medicineUpdateSchema = medicineFields
  .partial()
  .extend(mutationFields)
  .refine(hasChanges, "No changes supplied");
const supplierMedicineSchema = z
  .object({
    medicineId: uuidSchema,
    leadTimeDays: quantitySchema,
    minimumOrderQuantity: positiveQuantitySchema,
    packSize: positiveQuantitySchema,
    unitCostMinor: quantitySchema,
    currency: z.literal("INR"),
  })
  .strict();
export const supplierFields = z
  .object({
    code: text,
    name: text,
    leadTimeDays: quantitySchema,
    minimumOrderQuantity: positiveQuantitySchema,
    packSize: positiveQuantitySchema,
    status: statusSchema,
    contactMetadata: z
      .object({
        email: z.email().optional(),
        phone: text.optional(),
        address: text.optional(),
      })
      .strict()
      .optional(),
    medicines: z
      .array(supplierMedicineSchema)
      .max(100)
      .refine(
        (v) => new Set(v.map((x) => x.medicineId)).size === v.length,
        "Duplicate medicine",
      ),
  })
  .strict();
export const supplierCreateSchema = supplierFields.extend({
  status: statusSchema.default("ACTIVE"),
  medicines: supplierFields.shape.medicines.default([]),
  ...mutationFields,
});
export const supplierUpdateSchema = supplierFields
  .partial()
  .extend(mutationFields)
  .refine(hasChanges, "No changes supplied");
export const consumptionSchema = z
  .object({
    facilityId: uuidSchema,
    medicineId: uuidSchema,
    batchAllocations: z
      .array(
        z
          .object({ batchId: uuidSchema, quantity: positiveQuantitySchema })
          .strict(),
      )
      .min(1)
      .max(100)
      .refine(
        (v) => new Set(v.map((x) => x.batchId)).size === v.length,
        "Duplicate batch",
      )
      .refine(
        (v) => v.reduce((n, x) => n + x.quantity, 0) <= 2147483647,
        "Quantity overflow",
      ),
    consumedAt: z.iso.datetime({ offset: true }),
    ...mutationFields,
  })
  .strict();
export const adjustmentSchema = z
  .object({
    facilityId: uuidSchema,
    batchId: uuidSchema,
    quantityDelta: z
      .number()
      .int()
      .min(-2147483647)
      .max(2147483647)
      .refine((n) => n !== 0),
    ...mutationFields,
  })
  .strict();
export const quarantineSchema = z
  .object({ quantity: positiveQuantitySchema, ...mutationFields })
  .strict();
export const ledgerQuerySchema = paginationSchema
  .extend({
    medicineId: uuidSchema.optional(),
    batchId: uuidSchema.optional(),
    eventType: z
      .enum([
        "RECEIPT",
        "CONSUMPTION",
        "ADJUSTMENT_IN",
        "ADJUSTMENT_OUT",
        "RESERVE",
        "RELEASE_RESERVATION",
        "QUARANTINE",
        "RELEASE_QUARANTINE",
        "EXPIRE",
        "DISPATCH",
        "TRANSFER_RECEIPT",
        "WRITE_OFF",
      ])
      .optional(),
    from: z.iso.datetime({ offset: true }).optional(),
    to: z.iso.datetime({ offset: true }).optional(),
  })
  .strict()
  .refine(
    (v) => !v.from || !v.to || Date.parse(v.from) <= Date.parse(v.to),
    "Invalid date range",
  );
export const consumptionQuerySchema = paginationSchema
  .extend({
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    granularity: z.literal("day").default("day"),
  })
  .strict()
  .refine((v) => !v.from || !v.to || v.from <= v.to, "Invalid date range");
export const purchaseOrderListSchema = listSchema.extend({
  facilityId: uuidSchema.optional(),
  supplierId: uuidSchema.optional(),
  status: z
    .enum(["DRAFT", "SUBMITTED", "APPROVED", "ORDERED", "RECEIVED"])
    .optional(),
});
export const purchaseOrderCreateSchema = z
  .object({
    facilityId: uuidSchema,
    supplierId: uuidSchema,
    currency: z.literal("INR"),
    expectedDeliveryAt: z.iso.datetime({ offset: true }).optional(),
    lines: z
      .array(
        z
          .object({
            medicineId: uuidSchema,
            quantity: positiveQuantitySchema,
            unitCostMinor: quantitySchema,
          })
          .strict(),
      )
      .min(1)
      .max(100)
      .refine(
        (v) => new Set(v.map((x) => x.medicineId)).size === v.length,
        "Duplicate medicine",
      )
      .refine(
        (v) =>
          v.reduce(
            (n, x) => n + BigInt(x.quantity) * BigInt(x.unitCostMinor),
            0n,
          ) <= 2147483647n,
        "Subtotal overflow",
      ),
    ...mutationFields,
  })
  .strict();
export const purchaseOrderActionSchema = z.object(mutationFields).strict();
export const purchaseOrderReceiptSchema = z
  .object({
    lines: z
      .array(
        z
          .object({
            lineId: uuidSchema,
            quantity: positiveQuantitySchema,
            batchNumber: z.string().trim().min(1).max(100),
            expiryDate: z.iso.date(),
          })
          .strict(),
      )
      .min(1)
      .max(100)
      .refine(
        (v) => new Set(v.map((x) => x.lineId)).size === v.length,
        "Duplicate PO line",
      ),
    ...mutationFields,
  })
  .strict();
export const dashboardQuerySchema = z
  .object({ facilityId: uuidSchema.optional() })
  .strict();

export type SupplierDTO = {
  id: string;
  code: string;
  name: string;
  leadTimeDays: number;
  minimumOrderQuantity: number;
  packSize: number;
  status: string;
  contactMetadata: unknown;
  medicines: Array<z.infer<typeof supplierMedicineSchema>>;
  provenance: "SYNTHETIC";
};
export type ConsumptionDTO = {
  id: string;
  facilityId: string;
  medicineId: string;
  consumedOn: string;
  quantity: number;
  source: string;
  confidence: number | null;
};
export type ConsumptionDayDTO = {
  consumedOn: string;
  quantity: number;
  recordCount: number;
};
export type PurchaseOrderDTO = {
  id: string;
  facilityId: string;
  supplierId: string;
  status: "DRAFT" | "SUBMITTED" | "APPROVED" | "ORDERED" | "RECEIVED";
  currency: string;
  subtotalMinor: number;
  createdById: string;
  approvedById: string | null;
  expectedDeliveryAt: string | null;
  orderedAt: string | null;
  lines: Array<{
    id: string;
    medicineId: string;
    quantityOrdered: number;
    quantityReceived: number;
    unitCostMinor: number;
    packSizeSnapshot: number;
  }>;
  provenance: "SYNTHETIC";
};
export type DashboardDTO = {
  asOf: string;
  provenance: "SYNTHETIC";
  facilityIds: string[];
  facilityCount: number;
  medicineCount: number;
  batchCount: number;
  physicalQuantity: number;
  reservedQuantity: number;
  quarantinedQuantity: number;
  expiredQuantity: number;
  usableAvailableQuantity: number;
  inTransitInboundQuantity: number;
  recordedConsumptionQuantity: number;
  purchaseOrders: Record<PurchaseOrderDTO["status"], number>;
  intelligenceStatus: "NOT_IMPLEMENTED";
};
