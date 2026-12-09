import { z } from "zod";
import { uuidSchema } from "./common";
import {
  facilityResponseSchema,
  medicineResponseSchema,
} from "./catalogue-responses";
import type { RecommendationDTO } from "./dto";
const nullableNumber = z.number().nullable();
const facility = facilityResponseSchema.extend({ id: uuidSchema });
const medicine = medicineResponseSchema.extend({ id: uuidSchema });
export const routeResponseSchema = z
  .object({
    originFacilityId: uuidSchema,
    destinationFacilityId: uuidSchema,
    source: z.enum([
      "OSRM",
      "OTHER_PROVIDER",
      "CACHE",
      "SIMULATED",
      "UNAVAILABLE",
    ]),
    straightLineDistanceKm: nullableNumber,
    roadDistanceKm: nullableNumber,
    travelDurationMinutes: nullableNumber,
    retrievedAt: z.string().nullable(),
  })
  .passthrough();
const candidate = z
  .object({
    donorFacility: facility,
    feasible: z.boolean(),
    rejectionCodes: z.array(z.string()),
    transferableQuantity: z.number().int().nonnegative(),
    batchAllocations: z.array(
      z.object({
        batchId: uuidSchema,
        quantity: z.number(),
        expiryDate: z.string(),
      }),
    ),
    route: routeResponseSchema,
    transport: z
      .object({
        preparationMinutes: z.number(),
        handlingMinutes: z.number(),
        travelMinutes: z.number(),
        receivingMinutes: z.number(),
        deadlineMarginMinutes: nullableNumber,
        totalEtaMinutes: nullableNumber,
        expectedArrivalAt: z.string().nullable(),
        deliveryDeadlineAt: z.string().nullable(),
        feasibility: z.enum(["ON_TIME", "LATE", "UNKNOWN"]),
      })
      .passthrough(),
    cost: z
      .object({
        currency: z.string(),
        fixedVehicleMinor: z.number(),
        distanceCostMinor: z.number(),
        handlingCostMinor: z.number(),
        specialHandlingMinor: z.number(),
        coldChainCostMinor: z.number(),
        totalCostMinor: nullableNumber,
        costPerUnitMinor: nullableNumber,
        source: z.enum(["CONFIGURED_SIMULATION", "QUOTE", "INCOMPLETE"]),
      })
      .passthrough(),
    rankScore: nullableNumber,
    rankFactors: z.record(z.string(), z.union([z.string(), z.number()])),
  })
  .passthrough();
export const recommendationDtoSchema = z
  .object({
    id: uuidSchema,
    recipientFacilityId: uuidSchema,
    medicineId: uuidSchema,
    requiredQuantity: z.number().int().nonnegative(),
    predictedStockoutAt: z.string().nullable().default(null),
    priority: z.enum(["CRITICAL_IMMINENT", "HIGH", "MODERATE", "LOW"]),
    reasonCodes: z.array(z.string()),
    candidates: z.array(candidate),
    createdAt: z.string(),
  })
  .passthrough() satisfies z.ZodType<RecommendationDTO>;
export const recommendationRecordSchema = z
  .object({
    recommendation: recommendationDtoSchema,
    code: z.string(),
    status: z.enum(["OPEN", "SUBMITTED_FOR_APPROVAL", "REJECTED", "EXPIRED"]),
    recipientFacility: facility,
    medicine,
    recipientContext: z
      .object({
        usableAvailableQuantity: z.number(),
        safetyStockQuantity: z.number(),
        averageDailyUsage: nullableNumber,
        minRemainingShelfLifeDays: nullableNumber,
        dataQuality: z.enum(["SUFFICIENT", "LIMITED", "INSUFFICIENT"]),
      })
      .passthrough(),
    candidateDetails: z.record(
      z.string(),
      z
        .object({
          donorFacilityId: uuidSchema,
          batchDetails: z.array(z.unknown()),
          rankFactorLabels: z.array(z.unknown()),
          rejectionExplanations: z.array(z.string()),
        })
        .passthrough(),
    ),
    explanation: z.object({
      provider: z.enum([
        "DETERMINISTIC_TEMPLATE",
        "AI_GROUNDED",
        "UNAVAILABLE",
      ]),
      text: z.string(),
      facts: z.record(
        z.string(),
        z.union([z.string(), z.number(), z.boolean(), z.null()]),
      ),
      generatedAt: z.string(),
    }),
    dataSource: z.literal("api"),
    operationsAvailable: z.boolean(),
  })
  .passthrough();
export const redistributionResponseSchema = z
  .object({
    asOf: z.string(),
    currency: z.string(),
    routingHealth: z.enum(["OSRM_LIVE", "SIMULATED_FALLBACK", "UNAVAILABLE"]),
    recommendations: z.array(recommendationRecordSchema),
    dataSource: z.literal("api"),
  })
  .passthrough();
export const logisticsNetworkResponseSchema = z
  .object({
    asOf: z.string(),
    currency: z.string(),
    dataSource: z.literal("api"),
    facilities: z.array(
      z.object({ facility, coordinatesValid: z.boolean() }).passthrough(),
    ),
    shortages: z.array(
      z
        .object({
          recommendation: recommendationRecordSchema.shape.recommendation,
          candidates: z.array(z.object({ candidate }).passthrough()),
        })
        .passthrough(),
    ),
    activeTransfers: z.array(z.unknown()),
    corridors: z.array(z.unknown()),
    transportProfiles: z.array(z.unknown()),
    routingHealth: z.enum(["OSRM_LIVE", "SIMULATED_FALLBACK", "UNAVAILABLE"]),
  })
  .passthrough();
