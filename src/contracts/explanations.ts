import { z } from "zod";
import { uuidSchema } from "./common";

export const explanationTypeSchema = z.enum([
  "STOCKOUT_PREDICTION",
  "EXPIRY_RISK",
  "DONOR_SELECTION",
  "REJECTED_DONOR",
  "EMERGENCY_PRIORITISATION",
  "PROCUREMENT",
  "DELIVERY_DELAY",
]);
export type ExplanationType = z.infer<typeof explanationTypeSchema>;

export const dataProvenanceSchema = z.enum(["VERIFIED", "ESTIMATED", "SIMULATED"]);
export type DataProvenance = z.infer<typeof dataProvenanceSchema>;

export const urgencyTierSchema = z.enum([
  "CRITICAL_IMMINENT",
  "HIGH",
  "MODERATE",
  "LOW",
]);
export type UrgencyTier = z.infer<typeof urgencyTierSchema>;

export const criticalitySchema = z.enum([
  "CRITICAL",
  "HIGH",
  "NORMAL",
  "LOW",
  "UNCONFIGURED",
]);

export const roleCodeSchema = z.enum([
  "PLATFORM_ADMIN",
  "FACILITY_MANAGER",
  "INVENTORY_OFFICER",
  "LOGISTICS_COORDINATOR",
  "PROCUREMENT_OFFICER",
  "AUDITOR",
]);
export type ExplanationRoleCode = z.infer<typeof roleCodeSchema>;

export const constraintItemSchema = z
  .object({
    code: z.string().min(1),
    category: z.enum([
      "ELIGIBILITY",
      "SAFETY_CONSTRAINT",
      "DONOR_SAFETY",
      "SHELF_LIFE",
      "COLD_CHAIN",
      "LOGISTICS",
      "CAPACITY",
      "PROCUREMENT",
      "DATA_QUALITY",
    ]),
    severity: z.enum(["INFO", "WARNING", "HIGH", "CRITICAL"]),
    summary: z.string().min(1),
    metrics: z
      .record(
        z.string(),
        z.union([z.number(), z.string(), z.boolean(), z.null()]),
      )
      .default({}),
  })
  .strict();
export type ConstraintItem = z.infer<typeof constraintItemSchema>;

export const recommendedActionCodeSchema = z.enum([
  "PROPOSE_TRANSFER_FOR_HUMAN_APPROVAL",
  "SUBMIT_TRANSFER_FOR_DONOR_APPROVAL",
  "REVIEW_AND_APPROVE_OR_REJECT_TRANSFER",
  "SELECT_ALTERNATIVE_DONOR",
  "INITIATE_PROCUREMENT_PROPOSAL",
  "SUBMIT_PURCHASE_ORDER_FOR_APPROVAL",
  "ESCALATE_IMMEDIATE_SHORTAGE_TO_MANAGER",
  "REVIEW_SHELF_LIFE_POLICY_MANUALLY",
  "COORDINATE_FEFO_REDISTRIBUTION_OR_CONSUMPTION",
  "REPLAN_OR_EXPEDITE_DELAYED_DELIVERY",
  "CONFIGURE_MISSING_MEDICINE_CRITICALITY",
  "MONITOR_INVENTORY_POSITION",
]);
export type RecommendedActionCode = z.infer<typeof recommendedActionCodeSchema>;

export const explanationFactBundleSchema = z
  .object({
    schemaVersion: z.literal("1.0"),
    explanationType: explanationTypeSchema,
    asOf: z.iso.datetime(),

    // 1. Recommendation ID (plus optional transfer / PO correlation)
    recommendationId: uuidSchema.nullable(),
    transferId: uuidSchema.nullable().default(null),
    transferCode: z.string().nullable().default(null),
    purchaseOrderId: uuidSchema.nullable().default(null),

    // 2. Recipient facility
    recipientFacility: z
      .object({
        id: uuidSchema,
        code: z.string().min(1),
        name: z.string().min(1),
        type: z.string().min(1),
        timezone: z.string().min(1),
        storageCapabilities: z.array(z.string()),
      })
      .strict(),

    // 3. Donor facility (null for non-transfer scenarios)
    donorFacility: z
      .object({
        id: uuidSchema,
        code: z.string().min(1),
        name: z.string().min(1),
        type: z.string().min(1),
        status: z.string().min(1),
        storageCapabilities: z.array(z.string()),
      })
      .strict()
      .nullable(),

    // 4. Medicine and batch
    medicineAndBatch: z
      .object({
        medicineId: uuidSchema,
        canonicalCode: z.string().min(1),
        displayName: z.string().min(1),
        genericName: z.string().min(1),
        strength: z.string().min(1),
        dosageForm: z.string().min(1),
        unitOfMeasure: z.string().min(1),
        configuredCriticality: criticalitySchema,
        storageRequirements: z.array(z.string()),
        batches: z.array(
          z
            .object({
              batchId: uuidSchema,
              batchNumber: z.string().min(1),
              expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
              qualityStatus: z.string().min(1),
              usableQuantity: z.number().int().nonnegative(),
              allocatedQuantity: z.number().int().nonnegative().nullable(),
              fefoRank: z.number().int().positive().nullable(),
            })
            .strict(),
        ),
      })
      .strict(),

    // 5. Shortage cause
    shortageCause: z
      .object({
        primaryCause: z.enum([
          "ALREADY_STOCKED_OUT",
          "DEMAND_SURGE",
          "BASELINE_DEPLETION",
          "REPLENISHMENT_DELAYED",
          "UNCONFIRMED_SUPPLY_EXCLUDED",
          "EXPIRY_DRIVEN_LOSS",
          "REORDER_POINT_BREACH",
          "NO_ACTIVE_SHORTAGE",
          "UNKNOWN_INSUFFICIENT_DATA",
        ]),
        urgencyTier: urgencyTierSchema.nullable(),
        priorityScore: z.number().min(0).max(1).nullable(),
        demandSurgeRatio: z.number().nonnegative().nullable(),
        reasonCodes: z.array(z.string()),
      })
      .strict(),

    // 6. Stockout prediction
    // Null operational fields mean redacted for a donor-only transfer viewer.
    stockoutPrediction: z
      .object({
        usableAvailableQuantity: z.number().int().nonnegative().nullable(),
        confirmedInboundQuantity: z.number().int().nonnegative().nullable(),
        openProposedQuantity: z.number().int().nonnegative().nullable().default(0),
        averageDailyUsage: z.number().nonnegative().nullable(),
        forecastMethod: z
          .enum(["ROLLING_AVERAGE", "EXPONENTIAL_SMOOTHING"])
          .nullable(),
        daysOfSupply: z.number().nonnegative().nullable(),
        isCurrentlyStockedOut: z.boolean().nullable(),
        willStockoutWithinHorizon: z.boolean().nullable(),
        projectedStockoutAt: z.iso.datetime().nullable(),
        daysUntilStockout: z.number().nonnegative().nullable(),
        safetyStockQuantity: z.number().int().nonnegative().nullable(),
        safetyStockBreachAt: z.iso.datetime().nullable(),
        horizonDays: z.number().int().positive().nullable(),
        dataQuality: z.enum(["SUFFICIENT", "LIMITED", "INSUFFICIENT"]),
        uncertaintyLevel: z.enum(["LOW", "MEDIUM", "HIGH", "INSUFFICIENT_DATA"]),
        clinicalValidationStatus: z.literal("UNVALIDATED_PROTOTYPE_BASELINE"),
        provenance: dataProvenanceSchema,
      })
      .strict(),

    // 7. Transfer quantity (or procurement suggested order quantity)
    transferQuantity: z
      .object({
        requiredQuantityAtArrival: z.number().int().nonnegative().nullable(),
        transferableQuantity: z.number().int().nonnegative().nullable(),
        recommendedTransferQuantity: z.number().int().nonnegative().nullable(),
        cappedByVehicleCapacity: z.boolean().default(false),
        maxUnitsPerTrip: z.number().int().positive().nullable().default(null),
        suggestedOrderQuantity: z.number().int().nonnegative().nullable().default(null),
        supplierName: z.string().nullable().default(null),
        supplierLeadTimeDays: z.number().int().nonnegative().nullable().default(null),
        minimumOrderQuantity: z.number().int().positive().nullable().default(null),
        packSize: z.number().int().positive().nullable().default(null),
        unitOfMeasure: z.string().min(1),
      })
      .strict(),

    // 8. Donor safety information (RBAC-redacted for non-members)
    donorSafetyInformation: z
      .object({
        donorSafetyStockQuantity: z.number().int().nonnegative().nullable(),
        donorReviewPeriodDays: z.number().int().positive().nullable(),
        donorMinProjectedStockOverHorizon: z.number().nullable(),
        donorPostTransferResidualStock: z.number().nullable(),
        donorSafetyProtected: z.boolean(),
        donorDemandDataLimited: z.boolean(),
        visibilityTier: z.enum([
          "AGGREGATED_CANDIDATE_SUMMARY",
          "SCOPED_FACILITY_DETAIL",
        ]),
        provenance: dataProvenanceSchema,
      })
      .strict()
      .nullable(),

    // 9. Expiry information
    expiryInformation: z
      .object({
        asOfFacilityDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        earliestBatchExpiryDate: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .nullable(),
        daysUntilExpiry: z.number().int().nullable(),
        remainingShelfLifeAtArrivalDays: z.number().int().nullable(),
        minRemainingShelfLifePolicyDays: z.number().int().nonnegative().nullable(),
        shelfLifePolicyMissing: z.boolean().nullable(),
        potentiallyUnusedQuantity: z.number().nonnegative().nullable(),
        expiryExposureValueMinor: z.number().int().nonnegative().nullable(),
        expiryRiskLevel: z
          .enum(["EXPIRED", "EXCLUDED", "CRITICAL", "HIGH", "MEDIUM", "LOW"])
          .nullable(),
        redistributionSuitability: z
          .enum(["SUITABLE", "UNSUITABLE", "UNKNOWN"])
          .nullable(),
        requiresHumanReview: z.boolean(),
      })
      .strict(),

    // 10. Distance
    distance: z
      .object({
        straightLineDistanceKm: z.number().nonnegative().nullable(),
        roadDistanceKm: z.number().nonnegative().nullable(),
        routeSource: z.enum([
          "OSRM",
          "OTHER_PROVIDER",
          "CACHE",
          "SIMULATED",
          "UNAVAILABLE",
        ]),
        retrievedAt: z.iso.datetime().nullable(),
        provenance: dataProvenanceSchema,
      })
      .strict()
      .nullable(),

    // 11. ETA
    eta: z
      .object({
        preparationMinutes: z.number().nonnegative().nullable(),
        handlingMinutes: z.number().nonnegative().nullable(),
        travelMinutes: z.number().nonnegative().nullable(),
        receivingMinutes: z.number().nonnegative().nullable(),
        totalEtaMinutes: z.number().nonnegative().nullable(),
        expectedArrivalAt: z.iso.datetime().nullable(),
        originalExpectedArrivalAt: z.iso.datetime().nullable().default(null),
        delayMinutes: z.number().int().nullable().default(null),
        isEstimate: z.literal(true),
        provenance: dataProvenanceSchema,
      })
      .strict()
      .nullable(),

    // 12. Delivery deadline
    deliveryDeadline: z
      .object({
        deliveryDeadlineAt: z.iso.datetime().nullable(),
        deliverySafetyBufferMinutes: z.number().int().nonnegative().nullable(),
        deadlineMarginMinutes: z.number().nullable(),
        feasibility: z.enum(["ON_TIME", "LATE", "UNKNOWN"]),
        isAlreadyStockedOutRescue: z.boolean().default(false),
      })
      .strict()
      .nullable(),

    // 13. Transportation cost (integer minor units, INR default)
    transportationCost: z
      .object({
        currency: z.string().length(3),
        fixedVehicleMinor: z.number().int().nonnegative().nullable(),
        distanceCostMinor: z.number().int().nonnegative().nullable(),
        handlingCostMinor: z.number().int().nonnegative().nullable(),
        specialHandlingMinor: z.number().int().nonnegative().nullable(),
        coldChainCostMinor: z.number().int().nonnegative().nullable(),
        totalCostMinor: z.number().int().nonnegative().nullable(),
        costPerUnitMinor: z.number().int().nonnegative().nullable(),
        source: z.enum(["CONFIGURED_SIMULATION", "QUOTE", "INCOMPLETE"]),
        provenance: dataProvenanceSchema,
      })
      .strict()
      .nullable(),

    // 14 & 15. Constraints passed and failed
    constraintsPassed: z.array(constraintItemSchema),
    constraintsFailed: z.array(constraintItemSchema),

    // 16. Recommended next action (advisory only; never auto-executes)
    recommendedNextAction: z
      .object({
        actionCode: recommendedActionCodeSchema,
        summary: z.string().min(1),
        requiredRoles: z.array(roleCodeSchema).min(1),
        requiresHumanApproval: z.literal(true),
        isAutomatedExecutionPermitted: z.literal(false),
      })
      .strict(),

    // Mandatory uncertainty & provenance disclosure metadata
    uncertaintyAndProvenance: z
      .object({
        hasSimulatedData: z.boolean(),
        hasEstimatedData: z.boolean(),
        missingFields: z.array(z.string()),
        mandatoryDisclosures: z.array(z.string()),
      })
      .strict(),
  })
  .strict();

export type ExplanationFactBundle = z.infer<typeof explanationFactBundleSchema>;

export const explanationProviderKindSchema = z.enum([
  "DETERMINISTIC_TEMPLATE",
  "GEMINI_API",
  "DETERMINISTIC_FALLBACK",
]);
export type ExplanationProviderKind = z.infer<typeof explanationProviderKindSchema>;

export const explanationOutputSchema = z
  .object({
    explanationType: explanationTypeSchema,
    recommendationId: uuidSchema.nullable(),
    provider: explanationProviderKindSchema,
    modelId: z.string().nullable(),
    fallbackUsed: z.boolean(),
    fallbackReason: z.string().nullable(),
    headline: z.string().min(1),
    summary: z.string().min(1),
    keyFactors: z.array(z.string()),
    constraintsSummary: z
      .object({
        passed: z.array(z.string()),
        failed: z.array(z.string()),
      })
      .strict(),
    uncertaintyDisclosures: z.array(z.string()),
    recommendedNextAction: z.string().min(1),
    advisoryNotice: z.string().min(1),
    citedFactKeys: z.array(z.string()),
    generatedAt: z.iso.datetime(),
  })
  .strict();

export type ExplanationOutput = z.infer<typeof explanationOutputSchema>;

export const createExplanationRequestSchema = z
  .object({
    mode: z.enum(["AUTO", "DETERMINISTIC_ONLY"]).default("AUTO"),
    factBundle: explanationFactBundleSchema,
  })
  .strict();

export type CreateExplanationRequest = z.infer<typeof createExplanationRequestSchema>;
