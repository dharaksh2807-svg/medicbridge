import { z } from "zod";

export const facilityResponseSchema = z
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

export const medicineResponseSchema = z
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
