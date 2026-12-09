import { z } from "zod";
import {
  facilityResponseSchema,
  medicineResponseSchema,
} from "./catalogue-responses";
import { inventoryPositionResponseSchema } from "./inventory-responses";
import type {
  StockoutRiskItem,
  StockoutDetailPayload,
  ExpiryIntelligencePayload,
  EmergencyIntelligencePayload,
} from "./intelligence";
import type { ForecastDTO } from "./dto";

const timestamp = z.iso.datetime({ offset: true });
const nullableTimestamp = timestamp.nullable();
const nullableNumber = z.number().nullable();
const method = z.enum(["ROLLING_AVERAGE", "EXPONENTIAL_SMOOTHING"]);
const quality = z.enum(["SUFFICIENT", "LIMITED", "INSUFFICIENT"]);

const forecastResponseSchema = z
  .object({
    facilityId: z.string(),
    medicineId: z.string(),
    method,
    averageDailyUsage: z.number(),
    projectedStockoutAt: nullableTimestamp,
    daysOfSupply: nullableNumber,
    safetyStockBreachAt: nullableTimestamp,
    horizonDays: z.number().int().positive(),
    dataQuality: quality,
    assumptions: z.array(z.string()),
    reasonCodes: z.array(z.string()),
  })
  .passthrough() satisfies z.ZodType<ForecastDTO>;

export const stockoutRiskItemResponseSchema = z
  .object({
    id: z.string(),
    effectiveCriticality: medicineResponseSchema.shape.criticality.optional(),
    projectedDaysUntilStockout: nullableNumber.optional(),
    facility: facilityResponseSchema,
    medicine: medicineResponseSchema,
    inventory: inventoryPositionResponseSchema,
    safetyStockQuantity: z.number(),
    deliverySafetyBufferMinutes: z.number(),
    forecast: forecastResponseSchema,
    averageDailyUsageDisplay: nullableNumber,
    riskLevel: z.enum(["CRITICAL", "HIGH", "MODERATE", "LOW"]),
    conditionStatus: z.enum([
      "ACTUAL_STOCKOUT",
      "PREDICTED_STOCKOUT",
      "SAFETY_STOCK_BREACH",
      "INSUFFICIENT_DATA",
      "HEALTHY",
    ]),
    dataCoverage: z
      .object({
        observedDays: z.number(),
        totalWindowDays: z.number(),
        missingDays: z.number(),
        summary: z.string(),
      })
      .passthrough(),
    confirmedInboundSupply: z.array(
      z
        .object({
          id: z.string(),
          referenceCode: z.string(),
          sourceType: z.enum(["TRANSFER", "PURCHASE_ORDER"]),
          status: z.enum([
            "RESERVED",
            "DISPATCHED",
            "IN_TRANSIT",
            "PARTIALLY_RECEIVED",
            "APPROVED",
            "ORDERED",
          ]),
          quantityRemaining: z.number(),
          expectedArrivalAt: nullableTimestamp,
          originLabel: z.string(),
        })
        .passthrough(),
    ),
    confirmedInboundTotal: z.number(),
    nextConfirmedArrivalAt: nullableTimestamp,
    unconfirmedSupply: z.array(
      z
        .object({
          id: z.string(),
          referenceCode: z.string(),
          sourceType: z.enum(["TRANSFER", "PURCHASE_ORDER"]),
          status: z.enum([
            "PROPOSED",
            "PENDING_APPROVAL",
            "DRAFT",
            "SUBMITTED",
          ]),
          quantity: z.number(),
          note: z.string(),
        })
        .passthrough(),
    ),
    deliveryDeadlineAt: nullableTimestamp,
    recommendedMitigation: z.enum([
      "REDISTRIBUTE",
      "PROCURE",
      "MONITOR",
      "COLLECT_DATA",
    ]),
    asOf: timestamp,
    provenance: z.enum(["VERIFIED", "ESTIMATED", "SIMULATED"]),
    isMockFixture: z.literal(false),
    aiAdvisoryNarrative: z.string(),
  })
  .passthrough() satisfies z.ZodType<StockoutRiskItem>;

export const stockoutListResponseSchema = z
  .object({
    data: z.array(stockoutRiskItemResponseSchema),
    asOf: timestamp.optional(),
    unavailable: z.array(z.unknown()).optional(),
  })
  .passthrough();

const methodVariantResponseSchema = z
  .object({
    method,
    label: z.string(),
    lookbackDays: z.number(),
    alpha: z.number().optional(),
    averageDailyUsage: nullableNumber,
    daysOfSupply: nullableNumber,
    projectedStockoutAt: nullableTimestamp,
    safetyStockBreachAt: nullableTimestamp,
    assumptions: z.array(z.string()),
    reasonCodes: z.array(z.string()),
  })
  .passthrough();

export const stockoutDetailResponseSchema =
  stockoutRiskItemResponseSchema.extend({
    historicalConsumption: z.array(
      z
        .object({
          date: z.string(),
          dayOffset: z.number(),
          quantity: nullableNumber,
          observed: z.boolean(),
          source: z.string(),
          confidence: nullableNumber,
        })
        .passthrough(),
    ),
    forecastSeries: z.array(
      z
        .object({
          date: z.string(),
          dayOffset: z.number(),
          rollingAverageDemand: nullableNumber,
          exponentialSmoothingDemand: nullableNumber,
          activeForecastDemand: nullableNumber,
        })
        .passthrough(),
    ),
    projectedInventorySeries: z.array(
      z
        .object({
          date: z.string(),
          dayOffset: z.number(),
          projectedUsableStock: nullableNumber,
          confirmedIncomingUnits: z.number(),
          incomingReferences: z.array(z.string()),
          safetyStockThreshold: z.number(),
          forecastedDemand: nullableNumber,
          isSafetyBreach: z.boolean(),
          isStockoutDay: z.boolean(),
        })
        .passthrough(),
    ),
    methodVariants: z
      .object({
        ROLLING_AVERAGE: methodVariantResponseSchema,
        EXPONENTIAL_SMOOTHING: methodVariantResponseSchema,
      })
      .passthrough(),
  }) satisfies z.ZodType<StockoutDetailPayload>;

export const recalculationResponseSchema = z
  .object({
    jobStatus: z.literal("COMPLETED"),
    calculatedAt: timestamp,
  })
  .passthrough();

const provenance = z.enum(["VERIFIED", "ESTIMATED", "SIMULATED"]);
const urgencyTier = z.enum(["CRITICAL_IMMINENT", "HIGH", "MODERATE", "LOW"]);
const routeSource = z.enum([
  "OSRM",
  "OTHER_PROVIDER",
  "CACHE",
  "SIMULATED",
  "UNAVAILABLE",
]);
const unavailable = z
  .array(
    z
      .object({
        facilityId: z.string(),
        medicineId: z.string(),
        reasonCodes: z.array(z.string()),
      })
      .passthrough(),
  )
  .optional();
const payloadFields = {
  asOf: timestamp,
  currency: z.string(),
  dataSource: z.literal("api"),
  unavailable,
  endpointStatusNote: z.string().optional(),
};

export const expiryIntelligenceResponseSchema = z
  .object({
    ...payloadFields,
    batches: z.array(
      z
        .object({
          batchId: z.string(),
          batchNumber: z.string(),
          facilityId: z.string(),
          facilityCode: z.string(),
          facilityName: z.string(),
          facilityTimezone: z.string(),
          medicineId: z.string(),
          canonicalCode: z.string(),
          medicineDisplayName: z.string(),
          strength: z.string(),
          dosageForm: z.string(),
          unitOfMeasure: z.string(),
          criticality: medicineResponseSchema.shape.criticality,
          storageRequirements: z.array(z.string()),
          expiryDate: z.iso.date(),
          receivedAt: timestamp,
          daysUntilExpiry: z.number(),
          expiryWindow: z.enum([
            "EXPIRED",
            "7D",
            "15D",
            "30D",
            "60D",
            "BEYOND_60D",
          ]),
          qualityStatus: z.string(),
          physicalQuantity: z.number(),
          reservedQuantity: z.number(),
          quarantinedQuantity: z.number(),
          expiredQuantity: z.number(),
          usableAvailableQuantity: z.number(),
          fefoOrder: nullableNumber,
          fefoEligibilityStatus: z.enum([
            "ELIGIBLE",
            "EXPIRED",
            "QUARANTINED",
            "PENDING_QC",
            "DEPLETED",
          ]),
          fefoViolationFlag: z.boolean(),
          fefoViolationReason: z.string().nullable(),
          averageDailyUsage: nullableNumber,
          dataQuality: quality,
          projectedConsumedBeforeExpiry: nullableNumber,
          potentiallyUnusedQuantity: nullableNumber,
          unitCostMinor: nullableNumber,
          estimatedWastageCostMinor: nullableNumber,
          currency: z.string(),
          costProvenance: z.enum([
            "CONFIGURED_SIMULATION",
            "QUOTE",
            "INCOMPLETE",
          ]),
          shelfLifePolicyMissing: z.boolean(),
          potentialRecipients: z.array(
            z
              .object({
                facilityId: z.string(),
                facilityCode: z.string(),
                facilityName: z.string(),
                storageCompatible: z.boolean(),
                minRemainingShelfLifeDays: nullableNumber,
                remainingShelfLifeDaysAtArrival: nullableNumber,
                shelfLifeEligible: z.boolean().nullable(),
                recipientNeedQuantity: z.number(),
                recipientDaysOfSupply: nullableNumber,
                recipientUrgencyTier: urgencyTier,
                straightLineDistanceKm: nullableNumber,
                roadDistanceKm: nullableNumber,
                etaMinutes: nullableNumber,
                estimatedCostMinor: nullableNumber,
                currency: z.string(),
                routeSource,
                feasibilityNote: z.string(),
              })
              .passthrough(),
          ),
          recommendedAction: z.enum([
            "REDISTRIBUTE_SURPLUS",
            "PRIORITIZE_FEFO",
            "QUARANTINE_OR_WRITE_OFF",
            "HUMAN_REVIEW_POLICY",
            "MONITOR",
          ]),
          assumptions: z.array(z.string()),
          reasonCodes: z.array(z.string()),
        })
        .passthrough(),
    ),
    horizonSummaries: z.array(
      z
        .object({
          withinDays: z.union([
            z.literal(7),
            z.literal(15),
            z.literal(30),
            z.literal(60),
          ]),
          batchCount: z.number(),
          usableUnits: z.number(),
          potentiallyUnusedUnits: nullableNumber,
          estimatedWastageCostMinor: nullableNumber,
          currency: z.string(),
        })
        .passthrough(),
    ),
    hasMissingConsumptionFallback: z.boolean(),
  })
  .passthrough() satisfies z.ZodType<ExpiryIntelligencePayload>;

export const emergencyIntelligenceResponseSchema = z
  .object({
    ...payloadFields,
    routingHealth: z.enum(["OSRM_LIVE", "SIMULATED_FALLBACK", "UNAVAILABLE"]),
    alerts: z.array(
      z
        .object({
          id: z.string(),
          priorityRank: z.number().optional(),
          facilityId: z.string(),
          facilityCode: z.string(),
          facilityName: z.string(),
          medicineId: z.string(),
          canonicalCode: z.string(),
          medicineDisplayName: z.string(),
          strength: z.string(),
          dosageForm: z.string(),
          unitOfMeasure: z.string(),
          storageRequirements: z.array(z.string()),
          usableAvailableQuantity: z.number(),
          safetyStockQuantity: z.number(),
          confirmedInboundQuantity: z.number(),
          openProposedQuantity: z.number(),
          recipientNeedAtArrival: nullableNumber,
          averageDailyUsage: nullableNumber,
          baselineDailyUsage: nullableNumber,
          forecastMethod: method,
          dataQuality: quality,
          stockoutEtaAt: nullableTimestamp,
          daysOfSupply: nullableNumber,
          hoursToStockout: nullableNumber,
          safetyStockBreachAt: nullableTimestamp,
          medicineCriticality: medicineResponseSchema.shape.criticality,
          criticalitySource: z.enum([
            "CONFIGURED_POLICY",
            "SIMULATED_FALLBACK",
          ]),
          criticalityClassificationLabel: z.string(),
          demandSurgeRatio: nullableNumber,
          demandSurgeClassification: z.enum([
            "CRITICAL_SURGE",
            "ELEVATED_SURGE",
            "STABLE",
            "INSUFFICIENT_HISTORY",
          ]),
          serviceDependencyScore: nullableNumber,
          serviceDisruptionRisk: z.enum([
            "HIGH_DISRUPTION_RISK",
            "MODERATE_DISRUPTION_RISK",
            "LOW_DISRUPTION_RISK",
            "SIMULATED_UNKNOWN",
          ]),
          serviceDisruptionLabel: z.string(),
          deliverySafetyBufferMinutes: z.number(),
          deliveryDeadlineAt: nullableTimestamp,
          minutesUntilDeadline: nullableNumber,
          urgencyTier,
          urgencyClassificationSource: z.enum([
            "DETERMINISTIC_SIMULATED",
            "DETERMINISTIC_ESTIMATE",
            "SIMULATED_FALLBACK",
          ]),
          urgencyScore: z.number(),
          scoreFactors: z.array(
            z
              .object({
                key: z.enum([
                  "stockoutUrgency",
                  "medicineCriticality",
                  "demandSurge",
                  "serviceDependency",
                ]),
                label: z.string(),
                rawValueDisplay: z.string(),
                normalizedValue: z.number(),
                weight: z.number(),
                weightedContribution: z.number(),
                dataStatus: z.enum([
                  "OBSERVED",
                  "CONFIGURED",
                  "SIMULATED_FALLBACK",
                  "MISSING",
                ]),
                provenance,
                explanation: z.string(),
              })
              .passthrough(),
          ),
          recommendedResponse: z
            .object({
              actionType: z.enum([
                "FAST_TRACK_REDISTRIBUTION",
                "SPLIT_REDISTRIBUTION_AND_PROCURE",
                "ESCALATE_EXTERNAL_PROCUREMENT",
                "HUMAN_REVIEW_REQUIRED",
              ]),
              headline: z.string(),
              detail: z.string(),
              primaryHref: z.string(),
              primaryLabel: z.string(),
              secondaryHref: z.string().optional(),
              secondaryLabel: z.string().optional(),
            })
            .passthrough(),
          donorCandidates: z.array(
            z
              .object({
                donorFacilityId: z.string(),
                donorFacilityCode: z.string(),
                donorFacilityName: z.string(),
                feasible: z.boolean(),
                rejectionCodes: z.array(z.string()),
                transferableQuantity: z.number(),
                straightLineDistanceKm: nullableNumber,
                roadDistanceKm: nullableNumber,
                etaMinutes: nullableNumber,
                expectedArrivalAt: nullableTimestamp,
                deadlineMarginMinutes: nullableNumber,
                feasibility: z.enum(["ON_TIME", "LATE", "UNKNOWN"]),
                estimatedCostMinor: nullableNumber,
                currency: z.string(),
                routeSource,
                batchAllocations: z.array(
                  z
                    .object({
                      batchId: z.string(),
                      batchNumber: z.string(),
                      quantity: z.number(),
                      expiryDate: z.iso.date(),
                    })
                    .passthrough(),
                ),
              })
              .passthrough(),
          ),
          reasonCodes: z.array(z.string()),
          uncertaintyFlags: z.array(z.string()),
          assumptions: z.array(z.string()),
          clinicalDisclaimer: z.string(),
        })
        .passthrough(),
    ),
  })
  .passthrough() satisfies z.ZodType<EmergencyIntelligencePayload>;
