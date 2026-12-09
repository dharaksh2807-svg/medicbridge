import { z } from "zod";
import { uuidSchema } from "./common";
import {
  facilityResponseSchema,
  medicineResponseSchema,
} from "./catalogue-responses";
import type { RecommendationDTO } from "./dto";
import type {
  RedistributionRecommendationRecord,
  RedistributionListPayload,
} from "./redistribution-views";
import type { LogisticsNetworkPayload } from "./logistics-views";
import { transferResponseSchema } from "./transfer-responses";
const nullableNumber = z.number().nullable();
const provenance = z.enum(["VERIFIED", "ESTIMATED", "SIMULATED"]);
const urgencyTier = z.enum(["CRITICAL_IMMINENT", "HIGH", "MODERATE", "LOW"]);
const waypoints = z.array(z.tuple([z.number(), z.number()]));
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
    originalSource: z
      .enum(["OSRM", "OTHER_PROVIDER", "SIMULATED"])
      .nullable()
      .optional(),
    waypoints: waypoints.optional(),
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
    expiresAt: z.string().nullable(),
    recipientFacility: facility,
    medicine,
    recipientContext: z
      .object({
        usableAvailableQuantity: z.number(),
        safetyStockQuantity: z.number(),
        confirmedInboundQuantity: z.number(),
        openProposedQuantity: z.number(),
        openProposedReference: z.string().nullable().optional(),
        averageDailyUsage: nullableNumber,
        daysOfSupply: nullableNumber,
        safetyStockBreachAt: z.string().nullable(),
        deliverySafetyBufferMinutes: z.number(),
        deliveryDeadlineAt: z.string().nullable(),
        minRemainingShelfLifeDays: nullableNumber,
        alreadyStockedOut: z.boolean(),
        recipientTargetCoverDays: z.number(),
        dataQuality: z.enum(["SUFFICIENT", "LIMITED", "INSUFFICIENT"]),
      })
      .passthrough(),
    candidateDetails: z.record(
      z.string(),
      z
        .object({
          donorFacilityId: uuidSchema,
          donorUsableQuantity: z.number(),
          donorSafetyStockQuantity: z.number(),
          donorSevenDayDemand: nullableNumber,
          donorDemandDataLimited: z.boolean(),
          donorPostTransferUsable: z.number(),
          donorDaysOfSupplyBefore: nullableNumber,
          donorDaysOfSupplyAfter: nullableNumber,
          recipientDaysOfSupplyBefore: nullableNumber,
          recipientDaysOfSupplyAfter: nullableNumber,
          remainingShelfLifeDaysAtArrival: nullableNumber,
          shelfLifeEligible: z.boolean().nullable(),
          coldChainCompatible: z.boolean(),
          maxColdChainTransitMinutes: nullableNumber,
          transportProfileKey: z.string(),
          transportProfileName: z.string(),
          maxUnitsPerTrip: z.number(),
          cappedByVehicleCapacity: z.boolean(),
          detourRatio: nullableNumber,
          routeNotes: z.string().nullable(),
          expiryRescueUnits: nullableNumber.optional(),
          batchDetails: z.array(
            z
              .object({
                batchId: z.string(),
                batchNumber: z.string(),
                expiryDate: z.string(),
                quantity: z.number(),
                daysUntilExpiryAtAsOf: z.number(),
                remainingShelfLifeDaysAtArrival: nullableNumber,
                shelfLifeEligible: z.boolean().nullable(),
                qualityStatus: z.string(),
              })
              .passthrough(),
          ),
          rankFactorLabels: z.array(
            z
              .object({
                key: z.string(),
                label: z.string(),
                valueDisplay: z.string(),
                weightDisplay: z.string().optional(),
              })
              .passthrough(),
          ),
          rejectionExplanations: z.array(z.string()),
        })
        .passthrough(),
    ),
    explanation: z
      .object({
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
        errorMessage: z.string().optional(),
      })
      .passthrough(),
    dataSource: z.literal("api"),
    operationsAvailable: z.boolean(),
    safety: z
      .object({
        requiresHumanReview: z.boolean(),
        feasibilityStatus: z.string(),
        uncertaintyFlags: z.array(z.string()),
      })
      .passthrough()
      .optional(),
    submittedTransfer: z
      .object({
        transfer: transferResponseSchema,
        submittedAt: z.string(),
        requestedById: z.string(),
        idempotencyKey: z.string(),
        reason: z.string(),
        isMockPreview: z.boolean(),
      })
      .passthrough()
      .optional(),
    rejectionRecord: z
      .object({
        reason: z.string(),
        category: z.string(),
        rejectedAt: z.string(),
        rejectedByUserId: z.string(),
        isMockPreview: z.boolean(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough() satisfies z.ZodType<RedistributionRecommendationRecord>;
export const redistributionResponseSchema = z
  .object({
    asOf: z.string(),
    currency: z.string(),
    routingHealth: z.enum(["OSRM_LIVE", "SIMULATED_FALLBACK", "UNAVAILABLE"]),
    recommendations: z.array(recommendationRecordSchema),
    dataSource: z.literal("api"),
  })
  .passthrough() satisfies z.ZodType<RedistributionListPayload>;

const corridorResponseSchema = z
  .object({
    id: z.string(),
    originFacilityId: z.string(),
    destinationFacilityId: z.string(),
    originCode: z.string(),
    destinationCode: z.string(),
    straightLineDistanceKm: nullableNumber,
    roadDistanceKm: nullableNumber,
    travelDurationMinutes: nullableNumber,
    source: routeResponseSchema.shape.source,
    retrievedAt: z.string().nullable(),
    notes: z.string(),
    waypoints,
  })
  .passthrough();
export const logisticsNetworkResponseSchema = z
  .object({
    asOf: z.string(),
    currency: z.string(),
    dataSource: z.literal("api"),
    facilities: z.array(
      z
        .object({
          facility,
          coordinatesValid: z.boolean(),
          region: z.string(),
          timezone: z.string(),
          worstSeverity: z.enum([
            "CRITICAL_IMMINENT",
            "HIGH",
            "MODERATE",
            "LOW",
            "NONE",
          ]),
          shortageCount: z.number(),
          surplusMedicineCount: z.number(),
          surplusTotalUnits: z.number(),
          pendingInboundCount: z.number(),
          pendingOutboundCount: z.number(),
          hasColdChain: z.boolean(),
          isInUserScope: z.boolean(),
          isMetroCluster: z.boolean(),
          markerShape: z.enum(["hospital", "clinic", "care_centre", "depot"]),
          activeShortageIds: z.array(z.string()),
          surplusHighlights: z.array(
            z
              .object({
                medicineId: z.string(),
                canonicalCode: z.string(),
                displayName: z.string(),
                availableSurplus: z.number(),
                unitOfMeasure: z.string(),
              })
              .passthrough(),
          ),
        })
        .passthrough(),
    ),
    shortages: z.array(
      z
        .object({
          recommendation: recommendationRecordSchema.shape.recommendation,
          scenarioCode: z.string(),
          recipientCode: z.string(),
          recipientName: z.string(),
          recipientRegion: z.string(),
          medicine,
          usableAvailableQuantity: z.number(),
          safetyStockQuantity: z.number(),
          confirmedInboundQuantity: z.number(),
          openProposedQuantity: z.number(),
          averageDailyUsage: z.number(),
          daysOfSupply: nullableNumber,
          deliveryDeadlineAt: z.string().nullable(),
          deliverySafetyBufferMinutes: z.number(),
          minRemainingShelfLifeDays: nullableNumber,
          summaryNote: z.string(),
          provenance,
          candidates: z.array(
            z
              .object({
                candidate,
                donorCode: z.string(),
                donorName: z.string(),
                donorRegion: z.string(),
                donorPostTransferUsable: z.number(),
                donorSafetyStock: z.number(),
                donorDaysOfSupplyAfter: nullableNumber,
                coldChainCompatible: z.boolean(),
                capacityCapped: z.boolean(),
                maxUnitsPerTrip: z.number(),
                transportProfileKey: z.string(),
                transportProfileName: z.string(),
                waypoints,
                batchNumbers: z.record(z.string(), z.string()),
                reasonSummary: z.string(),
                provenance,
              })
              .passthrough(),
          ),
        })
        .passthrough(),
    ),
    activeTransfers: z.array(
      z
        .object({
          transfer: transferResponseSchema,
          donorCode: z.string(),
          donorName: z.string(),
          recipientCode: z.string(),
          recipientName: z.string(),
          medicineCode: z.string(),
          medicineName: z.string(),
          unitOfMeasure: z.string(),
          priority: urgencyTier,
          roadDistanceKm: nullableNumber,
          straightLineDistanceKm: nullableNumber,
          etaMinutes: nullableNumber,
          routeSource: routeResponseSchema.shape.source,
          waypoints,
          provenance,
        })
        .passthrough(),
    ),
    corridors: z.array(corridorResponseSchema),
    transportProfiles: z.array(
      z
        .object({
          id: z.string(),
          key: z.string(),
          name: z.string(),
          currency: z.string(),
          fixedVehicleMinor: z.number(),
          ratePerKmMinor: z.number(),
          handlingCostMinor: z.number(),
          specialHandlingMinor: z.number(),
          coldChainCostMinor: z.number(),
          supportsColdChain: z.boolean(),
          maxUnitsPerTrip: z.number(),
          maxColdChainTransitMinutes: nullableNumber,
          speedMultiplier: z.number(),
          source: z.literal("CONFIGURED_SIMULATION"),
        })
        .passthrough(),
    ),
    routingHealth: z.enum(["OSRM_LIVE", "SIMULATED_FALLBACK", "UNAVAILABLE"]),
  })
  .passthrough() satisfies z.ZodType<LogisticsNetworkPayload>;
