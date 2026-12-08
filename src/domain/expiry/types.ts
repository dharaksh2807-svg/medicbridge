import type { BatchDTO, Quantity, UUID } from "@/contracts/dto";

export type DataProvenance = "VERIFIED" | "ESTIMATED" | "SIMULATED";

export type ExpiryDayCountConvention = "INCLUSIVE";

export type ForecastDataQualityTag =
  "SUFFICIENT" | "LIMITED" | "INSUFFICIENT" | "UNSPECIFIED";

export type ExpiryRiskLevel =
  "EXPIRED" | "EXCLUDED" | "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";

export type RedistributionSuitabilityStatus =
  "SUITABLE" | "UNSUITABLE" | "UNKNOWN";

export type ExclusionReasonCode =
  | "EXPIRED"
  | "NOT_QUALITY_RELEASED"
  | "FULLY_QUARANTINED"
  | "FULLY_RESERVED"
  | "ZERO_USABLE_QUANTITY"
  | "INVALID_BUCKETS";

export type RiskExplanationCode =
  | "BATCH_EXPIRED"
  | "BATCH_NOT_RELEASED"
  | "BATCH_QUARANTINED_STOCK_EXCLUDED"
  | "BATCH_RESERVED_STOCK_EXCLUDED"
  | "BATCH_ZERO_USABLE_QUANTITY"
  | "ZERO_CONSUMPTION_RATE"
  | "PROJECTED_UNUSED_BEFORE_EXPIRY"
  | "SHORT_REMAINING_SHELF_LIFE"
  | "FEFO_QUEUE_DELAY_EXPOSURE"
  | "FULLY_CONSUMED_BEFORE_EXPIRY"
  | "EXPIRES_BEFORE_ARRIVAL"
  | "SHELF_LIFE_POLICY_MISSING"
  | "INSUFFICIENT_POST_DELIVERY_SHELF_LIFE"
  | "STORAGE_REQUIREMENT_MISMATCH"
  | "STORAGE_CAPABILITY_UNVERIFIED"
  | "COLD_CHAIN_TRANSIT_LIMIT_EXCEEDED"
  | "COLD_CHAIN_TRANSIT_UNVERIFIED"
  | "HANDLING_RESTRICTION_MISMATCH"
  | "HANDLING_CAPABILITY_UNVERIFIED"
  | "RECIPIENT_DEMAND_UNKNOWN"
  | "RECIPIENT_CANNOT_CONSUME_IN_TIME"
  | "SUITABLE_FOR_REDISTRIBUTION"
  | "FORECAST_DATA_QUALITY_LIMITED"
  | "FORECAST_DATA_QUALITY_INSUFFICIENT"
  | "FORECAST_DATA_QUALITY_UNSPECIFIED";

export type ExpiryBatchInput = BatchDTO & {
  receivedAt?: string | null;
  unitCostMinor?: number | null;
  storageRequirements?: readonly string[];
  handlingRestrictions?: readonly string[];
  /** Optional maximum permitted cold-chain transit duration in minutes (IMPLEMENTATION_CONTRACT.md §6). */
  maxColdChainTransitMinutes?: number | null;
  provenance?: DataProvenance;
};

export interface RedistributionContext {
  readonly expectedDeliveryDays: number;
  /** Exact arrival and recipient timezone take precedence over estimated calendar-day offsets. */
  readonly expectedArrivalAt?: string;
  readonly recipientTimezone?: string;
  /** Optional exact transport transit duration in minutes for cold-chain transit validation. */
  readonly expectedTransitMinutes?: number | null;
  readonly recipientDailyConsumptionRate: number | null;
  readonly minRemainingShelfLifeAtArrivalDays?: number | null;
  readonly recipientSupportedStorage?: readonly string[];
  readonly transportSupportedStorage?: readonly string[];
  readonly recipientHandlingCapabilities?: readonly string[];
  readonly transportHandlingCapabilities?: readonly string[];
}

export interface ExpiryPolicyConfig {
  readonly criticalShelfLifeDays: number;
  readonly highRiskShelfLifeDays: number;
  readonly mediumRiskShelfLifeDays: number;
  readonly minRedistributionQuantity: number;
  /**
   * Production policy counts the expiry date as one usable calendar day.
   * Exclusive counting is rejected at runtime, including untyped callers.
   */
  readonly expiryDayCountConvention: ExpiryDayCountConvention;
}

export const DEFAULT_EXPIRY_POLICY: ExpiryPolicyConfig = {
  criticalShelfLifeDays: 14,
  highRiskShelfLifeDays: 30,
  mediumRiskShelfLifeDays: 60,
  minRedistributionQuantity: 1,
  expiryDayCountConvention: "INCLUSIVE",
};

export interface RiskExplanation {
  readonly code: RiskExplanationCode;
  readonly severity: "INFO" | "WARNING" | "CRITICAL";
  readonly message: string;
  readonly metrics?: Readonly<Record<string, number | string | boolean>>;
}

export interface BatchEligibilityResult {
  readonly batch: ExpiryBatchInput;
  readonly isEligible: boolean;
  readonly isExpired: boolean;
  readonly daysUntilExpiry: number;
  readonly authoritativeUsableQuantity: Quantity;
  readonly exclusionReasons: readonly ExclusionReasonCode[];
}

export interface RedistributionAssessment {
  readonly status: RedistributionSuitabilityStatus;
  readonly requiresHumanReview: boolean;
  /** Inclusive usable calendar days in the recipient timezone. Zero after expiry. */
  readonly remainingShelfLifeAtArrivalDays: number;
  readonly recipientProjectedConsumableQuantity: number | null;
  readonly maxRedistributableQuantity: Quantity;
  readonly recommendedRedistributionQuantity: Quantity;
  readonly blockers: readonly RiskExplanation[];
  readonly notes: readonly RiskExplanation[];
}

export interface BatchExpiryProjection {
  readonly batchId: UUID;
  readonly batchNumber: string;
  readonly medicineId: UUID;
  readonly facilityId: UUID;
  readonly expiryDate: string;
  readonly qualityStatus: string;
  readonly physicalQuantity: Quantity;
  readonly reservedQuantity: Quantity;
  readonly quarantinedQuantity: Quantity;
  readonly expiredQuantity: Quantity;
  readonly usableQuantity: Quantity;
  readonly daysUntilExpiry: number;
  readonly isEligible: boolean;
  readonly isExpired: boolean;
  readonly fefoRank: number | null;
  readonly exclusionReasons: readonly ExclusionReasonCode[];
  readonly projectedConsumedQuantity: number;
  /** Future expiry exposure strictly for eligible usable stock (Phase 2K M-02). */
  readonly potentiallyUnusedQuantity: number;
  /** Physical quantity already past expiryDate (reported separately from potentiallyUnusedQuantity). */
  readonly alreadyExpiredQuantity: Quantity;
  readonly expiryExposureRatio: number;
  readonly expiryExposureValueMinor: number | null;
  readonly riskLevel: ExpiryRiskLevel;
  readonly redistribution: RedistributionAssessment | null;
  readonly explanations: readonly RiskExplanation[];
}

export interface ExpiryEngineInput {
  readonly asOfFacilityDate: string;
  readonly batches: readonly ExpiryBatchInput[];
  readonly dailyConsumptionRate: number;
  readonly redistributionContext?: RedistributionContext;
  readonly policy?: Partial<ExpiryPolicyConfig>;
  /** Upstream ForecastDTO.dataQuality propagated into expiry estimates (Phase 2K M-04). */
  readonly forecastDataQuality?: "SUFFICIENT" | "LIMITED" | "INSUFFICIENT";
  /** Optional upstream forecast assumptions to carry into the expiry report. */
  readonly forecastAssumptions?: readonly string[];
}

export interface ExpiryIntelligenceSummary {
  readonly asOfFacilityDate: string;
  readonly totalBatchesEvaluated: number;
  readonly eligibleBatchCount: number;
  readonly expiredBatchCount: number;
  readonly excludedNonExpiredBatchCount: number;
  readonly totalPhysicalQuantity: Quantity;
  readonly totalReservedQuantity: Quantity;
  readonly totalQuarantinedQuantity: Quantity;
  readonly totalExpiredBucketQuantity: Quantity;
  readonly totalUsableQuantity: Quantity;
  readonly totalProjectedConsumedQuantity: number;
  /** Future potentially-unused usable stock across eligible batches only (Phase 2K M-02). */
  readonly totalPotentiallyUnusedQuantity: number;
  /** Already-expired physical stock reported separately from future exposure (Phase 2K M-02). */
  readonly totalAlreadyExpiredQuantity: Quantity;
  readonly totalExpiryExposureValueMinor: number | null;
  readonly totalAlreadyExpiredValueMinor: number | null;
  readonly forecastDataQuality: ForecastDataQualityTag;
  readonly uncertaintyFlags: readonly RiskExplanation[];
  readonly redistributionCandidateBatchIds: readonly UUID[];
  readonly humanReviewRequiredBatchIds: readonly UUID[];
  readonly totalRecommendedRedistributionQuantity: Quantity;
}

export interface ExpiryEngineOutput {
  readonly summary: ExpiryIntelligenceSummary;
  readonly fefoOrderedEligibleBatches: readonly BatchExpiryProjection[];
  readonly expiredBatches: readonly BatchExpiryProjection[];
  readonly excludedBatches: readonly BatchExpiryProjection[];
  readonly allBatches: readonly BatchExpiryProjection[];
  readonly assumptions: readonly string[];
}

export interface FefoAllocationLine {
  readonly batchId: UUID;
  readonly batchNumber: string;
  readonly expiryDate: string;
  readonly fefoRank: number;
  readonly usableBeforeAllocation: Quantity;
  readonly allocatedQuantity: Quantity;
  readonly remainingUsableAfterAllocation: Quantity;
  readonly isPartialBatchAllocation: boolean;
}

export interface FefoAllocationInput {
  readonly asOfFacilityDate: string;
  readonly batches: readonly ExpiryBatchInput[];
  readonly requestedQuantity: Quantity;
}

export interface FefoAllocationResult {
  readonly asOfFacilityDate: string;
  readonly requestedQuantity: Quantity;
  readonly totalUsableAvailable: Quantity;
  readonly totalAllocatedQuantity: Quantity;
  readonly shortfallQuantity: Quantity;
  readonly isFulfilled: boolean;
  readonly allocations: readonly FefoAllocationLine[];
  readonly excludedBatchIds: readonly UUID[];
  readonly reconciliation: {
    readonly totalPhysicalQuantity: Quantity;
    readonly totalReservedQuantity: Quantity;
    readonly totalQuarantinedQuantity: Quantity;
    readonly totalExpiredBucketQuantity: Quantity;
    readonly totalUsableBeforeAllocation: Quantity;
    readonly totalUsableAfterAllocation: Quantity;
  };
}
