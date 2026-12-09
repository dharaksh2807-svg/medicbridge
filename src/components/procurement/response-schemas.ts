import { z } from "zod";
import type { SupplierOfferOption } from "./types";

export { facilityResponseSchema, medicineResponseSchema } from "@/contracts/catalogue-responses";

export const supplierOptionSchema: z.ZodType<SupplierOfferOption> = z.object({
  supplierId: z.string(),
  supplierCode: z.string(),
  supplierName: z.string(),
  tier: z.string().optional(),
  status: z.string(),
  leadTimeDays: z.number().int().nonnegative(),
  minimumOrderQuantity: z.number().int().positive(),
  packSize: z.number().int().positive(),
  unitCostMinor: z.number().int().nonnegative(),
  currency: z.string(),
  isRecommendedDefault: z.boolean().optional(),
});

export { scalarFactsSchema } from "@/contracts/common";
