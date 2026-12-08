import { z } from "zod";
import { uuidSchema } from "./common";

export const recommendationQuerySchema = z.strictObject({
  facilityId: uuidSchema.optional(),
  medicineId: uuidSchema.optional(),
  status: z.enum(["OPEN", "SUBMITTED_FOR_APPROVAL", "REJECTED", "EXPIRED"]).optional(),
  pricingProfileId: uuidSchema.optional(),
});
export const recommendationRequestSchema = z.strictObject({
  recipientFacilityId: uuidSchema,
  medicineId: uuidSchema,
  requiredQuantity: z.number().int().positive().max(2147483647).optional(),
  requiredBy: z.iso.datetime().optional(),
  maxCandidates: z.number().int().min(1).max(50).optional(),
  pricingProfileId: uuidSchema.optional(),
});
// Transport inputs are resolved server-side. Client-supplied route/cost facts are rejected.
export const logisticsRequestSchema = z.strictObject({
  originFacilityId: uuidSchema,
  destinationFacilityId: uuidSchema,
  medicineId: uuidSchema.optional(),
  pricingProfileId: uuidSchema.optional(),
  departureAt: z.iso.datetime().optional(),
});
export const explanationRequestSchema = z.strictObject({ recommendationId: uuidSchema });
export const emptyRequestSchema = z.strictObject({});
export const revalidationRequestSchema = z.strictObject({
  donorFacilityId: uuidSchema,
  proposedQuantity: z.number().int().positive().max(2147483647),
});
