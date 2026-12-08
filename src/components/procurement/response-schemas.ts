import { z } from "zod";
import type { FacilityDTO, MedicineDTO } from "@/contracts/dto";
import type { SupplierOfferOption } from "./types";

export const facilityResponseSchema: z.ZodType<FacilityDTO> = z
  .object({
    id: z.string(),
    code: z.string(),
    name: z.string(),
    type: z.string(),
    status: z.string(),
    latitude: z.number().nullable(),
    longitude: z.number().nullable(),
    address: z.string().nullable(),
    storageCapabilities: z.array(z.string()),
    timezone: z.string().optional(),
  })
  .passthrough();

export const medicineResponseSchema: z.ZodType<MedicineDTO> = z
  .object({
    id: z.string(),
    canonicalCode: z.string(),
    genericName: z.string(),
    displayName: z.string(),
    strength: z.string(),
    dosageForm: z.string(),
    unitOfMeasure: z.string(),
    category: z.string(),
    criticality: z.enum(["CRITICAL", "HIGH", "NORMAL", "LOW"]),
    storageRequirements: z.array(z.string()),
    active: z.boolean().optional(),
  })
  .passthrough();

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

export const scalarFactsSchema = z.record(
  z.string(),
  z.union([z.string(), z.number(), z.boolean(), z.null()]),
);
