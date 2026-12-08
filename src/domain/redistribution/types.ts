/**
 * MediBridge — Phase 3D: Donor Eligibility and Redistribution Ranking
 * Pure TypeScript domain contracts aligned with:
 * - docs/IMPLEMENTATION_CONTRACT.md (§2, §5, §6, §7, §9, §11)
 * - docs/ALGORITHMS.md (§7, §8, §9, §10, §11, §12)
 * - src/contracts/dto.ts
 *
 * Design boundaries:
 * - Zero Prisma, Next.js, database, or network imports.
 * - All time-sensitive calculations use an injected `asOf` ISO timestamp / clock.
 * - Hard constraints are strictly separated from and evaluated before weighted ranking.
 * - No opaque single AI score: every ranking factor, weight, and explanation code is explicit.
 */

import type {
  CostEstimateDTO,
  ISODateTime,
  Quantity,
  RouteDTO,
  TransportEstimateDTO,
  UUID,
} from "@/contracts/dto";

export type DataProvenance = "VERIFIED" | "ESTIMATED" | "SIMULATED";

/** Canonical UrgencyTier ordering from Prisma schema / IMPLEMENTATION_CONTRACT.md §6. */
export type UrgencyTier = "CRITICAL_IMMINENT" | "HIGH" | "MODERATE" | "LOW";

export type ForecastDataQuality = "SUFFICIENT" | "LIMITED" | "INSUFFICIENT";

/** ISO calendar date (YYYY-MM-DD) in facility-local timezone. */
export type ISODate = string;

export type SeverityLevel = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW" | "INFO";

export type FeasibilityStatus =
  | "FEASIBLE"
  | "PARTIAL_COVERAGE"
  | "REQUIRES_HUMAN_REVIEW"
  | "NO_FEASIBLE_DONOR"
  | "NO_NEED"
  | "INELIGIBLE_RECIPIENT";

export type CandidateFeasibilityStatus =
  "ELIGIBLE" | "ELIGIBLE_REQUIRES_HUMAN_REVIEW" | "REJECTED";

export type DeliveryFeasibilityStatus = TransportEstimateDTO["feasibility"]; // "ON_TIME" | "LATE" | "UNKNOWN"

export type RankingCompleteness = "COMPLETE" | "INCOMPLETE";

export type RejectionReasonCode =
  | "DONOR_EQUALS_RECIPIENT"
  | "DONOR_FACILITY_INACTIVE"
  | "DONOR_FACILITY_NOT_ELIGIBLE"
  | "RECIPIENT_FACILITY_INACTIVE"
  | "MEDICINE_INACTIVE"
  | "MEDICINE_IDENTITY_MISMATCH"
  | "STRENGTH_MISMATCH"
  | "DOSAGE_FORM_MISMATCH"
  | "NO_ELIGIBLE_BATCHES"
  | "ALL_BATCHES_EXPIRED"
  | "ALL_BATCHES_UNRELEASED_OR_QUARANTINED"
  | "INSUFFICIENT_POST_DELIVERY_SHELF_LIFE"
  | "INSUFFICIENT_DONOR_USABLE_INVENTORY"
  | "DONOR_SAFETY_STOCK_BREACH"
  | "CONFLICTING_RESERVATION_OVERSUBSCRIPTION"
  | "ZERO_TRANSFERABLE_QUANTITY"
  | "RECIPIENT_NO_TRANSFER_NEED"
  | "COLD_CHAIN_INCOMPATIBLE"
  | "COLD_CHAIN_MAX_TRANSIT_EXCEEDED"
  | "TRANSPORT_STORAGE_INCOMPATIBLE"
  | "RECIPIENT_STORAGE_INCOMPATIBLE"
  | "HANDLING_RESTRICTION_INCOMPATIBLE"
  | "TRANSPORT_ROUTE_UNAVAILABLE"
  | "TRANSPORT_ETA_UNAVAILABLE"
  | "INVALID_VEHICLE_CAPACITY"
  | "DELIVERY_DEADLINE_MISSED";

export type ExplanationCodeId =
  | RejectionReasonCode
  | "COLD_CHAIN_TRANSIT_UNVERIFIED"
  | "STORAGE_CAPABILITY_UNVERIFIED"
  | "HANDLING_CAPABILITY_UNVERIFIED"
  | "OVERDUE_INBOUND_EXCLUDED"
  | "DONOR_ELIGIBLE"
  | "ALREADY_STOCKED_OUT"
  | "STOCKOUT_RESCUE_ETA_RANKING"
  | "DONOR_DEMAND_DATA_LIMITED"
  | "RECIPIENT_DEMAND_UNKNOWN"
  | "SHELF_LIFE_POLICY_MISSING"
  | "CAPPED_BY_VEHICLE_CAPACITY"
  | "CAPPED_BY_RECIPIENT_SHELF_LIFE_CONSUMPTION"
  | "CAPPED_BY_DONOR_PROJECTED_SAFETY_STOCK"
  | "ACCOUNTED_FOR_EXISTING_RESERVATIONS"
  | "PARTIAL_NEED_COVERAGE"
  | "FULL_NEED_COVERAGE"
  | "TRANSPORT_COST_INCOMPLETE"
  | "RANKING_INCOMPLETE_MISSING_CRITERIA"
  | "UNCONFIRMED_INBOUND_EXCLUDED"
  | "BATCH_EXPIRED_EXCLUDED"
  | "BATCH_NOT_QUALITY_RELEASED_EXCLUDED"
  | "BATCH_INVALID_BUCKETS_EXCLUDED"
  | "BATCH_INSUFFICIENT_SHELF_LIFE_EXCLUDED"
  | "MULTI_RECIPIENT_CONTENTION_ADJUSTED";

export type ExplanationCategory =
  | "FACILITY"
  | "MEDICINE_COMPATIBILITY"
  | "BATCH_QUALITY_EXPIRY"
  | "INVENTORY_SAFETY_STOCK"
  | "RESERVATION"
  | "RECIPIENT_NEED"
  | "TRANSPORT_COLD_CHAIN"
  | "DELIVERY_DEADLINE"
  | "COST"
  | "RANKING";

export interface StructuredExplanation {
  readonly code: ExplanationCodeId;
  readonly category: ExplanationCategory;
  readonly severity: SeverityLevel;
  readonly message: string;
  readonly metrics?: Readonly<Record<string, number | string | boolean | null>>;
}

export interface StructuredRejection {
  readonly code: RejectionReasonCode;
  readonly category: ExplanationCategory;
  readonly message: string;
  readonly metrics?: Readonly<Record<string, number | string | boolean | null>>;
}

export interface FacilityProfile {
  readonly id: UUID;
  readonly code: string;
  readonly name: string;
  readonly type: string;
  readonly status: string;
  readonly active?: boolean;
  readonly eligibleAsDonor?: boolean;
  readonly latitude: number | null;
  readonly longitude: number | null;
  readonly timezone: string;
  readonly storageCapabilities: readonly string[];
  readonly handlingCapabilities?: readonly string[];
}

export interface MedicineSpecification {
  readonly id: UUID;
  readonly canonicalCode: string;
  readonly genericName: string;
  readonly displayName: string;
  readonly strength: string;
  readonly dosageForm: string;
  readonly unitOfMeasure: string;
  readonly category?: string;
  readonly criticality?: "CRITICAL" | "HIGH" | "NORMAL" | "LOW";
  readonly storageRequirements: readonly string[];
  readonly handlingRestrictions?: readonly string[];
  readonly maxColdChainTransitMinutes?: number | null;
  readonly active: boolean;
}

export interface DonorBatchInput {
  readonly id: UUID;
  readonly facilityId: UUID;
  readonly medicineId: UUID;
  readonly batchNumber: string;
  readonly expiryDate: ISODate;
  readonly receivedAt?: ISODateTime | null;
  readonly qualityStatus: string;
  readonly storageStatus?: string;
  readonly physicalQuantity: Quantity;
  readonly reservedQuantity: Quantity;
  readonly quarantinedQuantity: Quantity;
  readonly expiredQuantity: Quantity;
  readonly usableAvailableQuantity?: Quantity;
  /** Optional batch-level medicine metadata for explicit verification when batches carry specs. */
  readonly medicineSpec?: MedicineSpecification;
}

/**
 * Confirmed inbound supply arriving at a facility (transfers in RESERVED/DISPATCHED/
 * IN_TRANSIT/PARTIALLY_RECEIVED or POs in APPROVED/ORDERED).
 * Unconfirmed items (`isConfirmed: false`) are excluded from stock projections.
 */
export interface ConfirmedInboundLine {
  readonly referenceId: string;
  readonly sourceType: "TRANSFER" | "PURCHASE_ORDER";
  readonly remainingQuantity: Quantity;
  readonly expectedArrivalAt: ISODateTime;
  readonly isConfirmed: boolean;
  readonly expiryDate?: ISODate;
}

/**
 * Existing outbound reservation or pending commitment against a donor facility
 * (and optionally a specific batch) not yet reflected in `batch.reservedQuantity`.
 */
export interface ExistingReservationInput {
  readonly transferId: string;
  readonly donorFacilityId: UUID;
  readonly medicineId: UUID;
  readonly donorBatchId?: UUID | null;
  readonly reservedQuantity: Quantity;
  readonly status: "RESERVED" | "PENDING_APPROVAL" | "PROPOSED";
  /**
   * Only committed reservations (`RESERVED`) reduce available transferable stock.
   * `PROPOSED` / `PENDING_APPROVAL` are tracked as informational unless
   * `reservePendingApprovals` is explicitly enabled in config.
   */
  readonly expiresAt?: ISODateTime | null;
}

export interface RouteInput {
  readonly originFacilityId: UUID;
  readonly destinationFacilityId: UUID;
  readonly roadDistanceKm: number | null;
  readonly travelDurationMinutes: number | null;
  readonly source: RouteDTO["source"];
  readonly originalSource?: Exclude<
    RouteDTO["source"],
    "CACHE" | "UNAVAILABLE"
  > | null;
  readonly retrievedAt: ISODateTime | null;
}

export interface TransportTimingInput {
  readonly dispatchPreparationMinutes: number;
  readonly loadingHandlingMinutes: number;
  readonly receivingHandlingMinutes: number;
  /** Optional explicit departure timestamp; defaults to evaluation `asOf`. */
  readonly departureAt?: ISODateTime | null;
}

export interface TransportPricingProfileInput {
  readonly id: string;
  readonly name: string;
  readonly currency: string;
  readonly fixedVehicleMinor: number;
  readonly ratePerKmMinor: number;
  readonly handlingCostMinor: number;
  readonly specialHandlingMinor: number;
  readonly coldChainCostMinor: number;
  readonly supportsColdChain: boolean;
  readonly supportedStorageCapabilities?: readonly string[];
  readonly supportedHandlingCapabilities?: readonly string[];
  readonly maxUnitsPerTrip: number;
  readonly maxColdChainTransitMinutes?: number | null;
  readonly source: CostEstimateDTO["source"];
}

export interface RecipientRequirementInput {
  readonly facility: FacilityProfile;
  readonly medicine: MedicineSpecification;
  /** Current usable on-hand stock at recipient (non-expired, non-reserved, non-quarantined). */
  readonly currentUsableStock: Quantity;
  /** Production snapshots carry authoritative FEFO buckets, including an empty inventory. */
  readonly batches?: readonly import("../forecasting").ForecastBatchBucket[];
  /** Target stock level (e.g., lead-time + review-period demand + safety stock). */
  readonly targetStockQuantity: Quantity;
  /** Configured safety stock at recipient. */
  readonly safetyStockQuantity: Quantity;
  /** Recipient average daily usage (units/day); null or <= 0 if unknown. */
  readonly averageDailyUsage: number | null;
  readonly demandDataQuality?: ForecastDataQuality;
  /** Confirmed inbound receipts arriving at recipient. */
  readonly confirmedInbound?: readonly ConfirmedInboundLine[];
  /** Informational open proposed transfer quantity (never subtracted from need). */
  readonly openProposedQuantity?: Quantity;
  /** Predicted stockout timestamp (UTC ISO), or null if no stockout predicted. */
  readonly predictedStockoutAt: ISODateTime | null;
  /** Optional explicit required-by deadline (overrides predictedStockoutAt - safetyBuffer if earlier). */
  readonly explicitDeliveryDeadlineAt?: ISODateTime | null;
  /** Configured delivery safety buffer in minutes (StockPolicy.deliverySafetyBufferMinutes). */
  readonly deliverySafetyBufferMinutes: number;
  /**
   * Minimum remaining shelf life in days at expected arrival (StockPolicy.minRemainingShelfLifeDays).
   * If null/undefined, emits SHELF_LIFE_POLICY_MISSING and requires human review.
   */
  readonly minRemainingShelfLifeDays: number | null;
  /** Recipient urgency tier (used in multi-recipient prioritization). */
  readonly urgencyTier?: UrgencyTier;
  /** Optional tie-break priority score in [0, 1] from Emergency Prioritisation Engine. */
  readonly emergencyPriorityScore?: number;
  /** Whether delivery deadline is a mandatory hard constraint (default: true). */
  readonly deadlineMandatory?: boolean;
  /** Facility-local calendar date (YYYY-MM-DD) for expiry comparisons; falls back to asOf UTC date. */
  readonly asOfFacilityDate?: ISODate;
}

export interface CandidateDonorInput {
  readonly facility: FacilityProfile;
  /** Medicine specification held by donor (validated against recipient medicine). */
  readonly medicine: MedicineSpecification;
  readonly batches: readonly DonorBatchInput[];
  /** Donor configured safety stock (protected over donorReviewPeriodDays). */
  readonly safetyStockQuantity: Quantity;
  /** Donor review horizon in days (default 7 per IMPLEMENTATION_CONTRACT.md §6). */
  readonly donorReviewPeriodDays?: number;
  /** Donor average daily usage (units/day); null if unknown. */
  readonly averageDailyUsage: number | null;
  readonly demandDataQuality: ForecastDataQuality;
  /** Donor confirmed inbound receipts during review horizon. */
  readonly confirmedInbound?: readonly ConfirmedInboundLine[];
  /** Existing reservations not already deducted from batch.reservedQuantity. */
  readonly existingReservations?: readonly ExistingReservationInput[];
  /** Facility-local calendar date (YYYY-MM-DD) for donor expiry checks. */
  readonly asOfFacilityDate?: ISODate;
  /** Route from this donor to the recipient (null if unavailable). */
  readonly route: RouteInput | null;
  /** Dispatch/loading/receiving timing parameters for this donor route. */
  readonly transportTiming?: TransportTimingInput | null;
  /** Transport pricing & capability profile for this donor route (null if unavailable). */
  readonly transportProfile: TransportPricingProfileInput | null;
}

export type RankingFactorKey =
  | "deadlineMargin"
  | "eta"
  | "costPerUnit"
  | "roadDistance"
  | "donorResidualStockSafety"
  | "expirySuitability";

export type RankingWeights = Readonly<Record<RankingFactorKey, number>>;

export interface RankingFactorBreakdown {
  readonly factor: RankingFactorKey;
  readonly available: boolean;
  readonly rawValue: number | null;
  readonly unit: string;
  /** Normalized score in [0, 1] where 1.0 is best among feasible candidates, or null if unavailable. */
  readonly normalizedScore: number | null;
  /** Configured weight in [0, 1]. */
  readonly configuredWeight: number;
  /** Effective weight after re-normalizing across available factors when some criteria are missing. */
  readonly effectiveWeight: number;
  /** `normalizedScore * effectiveWeight` (0 if unavailable). */
  readonly weightedContribution: number;
  readonly rationale: string;
}

export interface BatchAllocationPlan {
  readonly batchId: UUID;
  readonly batchNumber: string;
  readonly expiryDate: ISODate;
  readonly fefoRank: number;
  readonly usableBeforeAllocation: Quantity;
  readonly allocatedQuantity: Quantity;
  readonly remainingShelfLifeAtArrivalDays: number;
  readonly cappedByRecipientConsumption: boolean;
}

export interface ExcludedDonorBatch {
  readonly batchId: UUID;
  readonly batchNumber: string;
  readonly expiryDate: ISODate;
  readonly reasonCode: ExplanationCodeId;
  readonly message: string;
}

export interface DonorInventoryEvaluation {
  readonly totalPhysicalQuantity: Quantity;
  readonly totalReservedQuantity: Quantity;
  readonly totalQuarantinedQuantity: Quantity;
  readonly totalExpiredQuantity: Quantity;
  readonly totalUsableAvailable: Quantity;
  readonly externalCommittedReservations: Quantity;
  readonly effectiveUsableAfterExternalReservations: Quantity;
  readonly donorSafetyStock: Quantity;
  readonly donorReviewPeriodDays: number;
  readonly minProjectedDonorStockOverHorizon: Quantity;
  readonly usedInsufficientDemandFallback: boolean;
  readonly donorSurplusQuantity: Quantity;
  readonly postTransferMinProjectedStock: Quantity;
  readonly postTransferSafetyBufferRatio: number;
}

export interface RecipientNeedEvaluation {
  readonly currentUsableStock: Quantity;
  readonly targetStockQuantity: Quantity;
  readonly projectedStockAtArrival: Quantity;
  readonly recipientNeedQuantity: Quantity;
  readonly alreadyStockedOut: boolean;
  readonly openProposedQuantity: Quantity;
  readonly arrivalDaysFromAsOf: number;
}

export interface DonorEvaluationResult {
  readonly donorFacilityId: UUID;
  readonly donorFacilityCode: string;
  readonly donorFacilityName: string;
  readonly feasible: boolean;
  readonly feasibilityStatus: CandidateFeasibilityStatus;
  readonly requiresHumanReview: boolean;
  readonly transferQuantity: Quantity;
  readonly cappedByVehicleCapacity: boolean;
  readonly recipientNeed: RecipientNeedEvaluation | null;
  readonly donorInventory: DonorInventoryEvaluation | null;
  readonly batchAllocations: readonly BatchAllocationPlan[];
  readonly excludedBatches: readonly ExcludedDonorBatch[];
  readonly route: RouteDTO;
  readonly transport: TransportEstimateDTO;
  readonly cost: CostEstimateDTO;
  /** 1-based rank among feasible donors; null for rejected donors. */
  readonly rankPosition: number | null;
  /** Transparent weighted composite score in [0, 1]; null for rejected donors. */
  readonly rankScore: number | null;
  readonly rankingCompleteness: RankingCompleteness | null;
  readonly rankingFactors: readonly RankingFactorBreakdown[];
  readonly rejections: readonly StructuredRejection[];
  readonly rejectionCodes: readonly RejectionReasonCode[];
  readonly explanations: readonly StructuredExplanation[];
  readonly explanationCodes: readonly ExplanationCodeId[];
}

export interface RedistributionConfig {
  readonly weights: RankingWeights;
  readonly defaultDonorReviewPeriodDays: number;
  readonly defaultDispatchPreparationMinutes: number;
  readonly defaultLoadingHandlingMinutes: number;
  readonly defaultReceivingHandlingMinutes: number;
  /** Minimum transfer quantity to recommend a transfer (default 1). */
  readonly minTransferQuantity: number;
  /** Whether PENDING_APPROVAL reservations also reduce donor available stock (default false). */
  readonly deductPendingApprovalReservations: boolean;
}

export interface RecipientRedistributionInput {
  /** Injected deterministic clock timestamp (UTC ISO-8601). Never uses wall-clock Date.now(). */
  readonly asOf: ISODateTime;
  readonly recipient: RecipientRequirementInput;
  readonly candidateDonors: readonly CandidateDonorInput[];
}

export interface RecipientRedistributionResult {
  readonly asOf: ISODateTime;
  readonly recipientFacilityId: UUID;
  readonly recipientFacilityCode: string;
  readonly medicineId: UUID;
  readonly medicineCanonicalCode: string;
  readonly feasibilityStatus: FeasibilityStatus;
  readonly alreadyStockedOut: boolean;
  readonly stockoutRescueMode: boolean;
  readonly requiresHumanReview: boolean;
  readonly baselineRecipientNeedQuantity: Quantity;
  readonly bestTransferQuantity: Quantity;
  readonly totalAvailableTransferQuantityAcrossEligibleDonors: Quantity;
  readonly eligibleDonors: readonly DonorEvaluationResult[];
  readonly rejectedDonors: readonly DonorEvaluationResult[];
  readonly rankingWeightsUsed: RankingWeights;
  readonly explanationCodes: readonly ExplanationCodeId[];
  readonly explanations: readonly StructuredExplanation[];
  readonly assumptions: readonly string[];
}

export interface MultiRecipientRedistributionInput {
  readonly asOf: ISODateTime;
  readonly recipients: readonly RecipientRequirementInput[];
  readonly donorPool: readonly CandidateDonorInput[];
  /**
   * Optional route/transport lookup keyed by `${donorFacilityId}->${recipientFacilityId}`.
   * Falls back to `donor.route` / `donor.transportProfile` when omitted.
   */
  readonly routeMatrix?: Readonly<Record<string, RouteInput | null>>;
  readonly transportProfileMatrix?: Readonly<
    Record<string, TransportPricingProfileInput | null>
  >;
  readonly transportTimingMatrix?: Readonly<
    Record<string, TransportTimingInput | null>
  >;
}

export interface MultiRecipientAllocationAssignment {
  readonly recipientFacilityId: UUID;
  readonly medicineId: UUID;
  readonly urgencyTier: UrgencyTier;
  readonly emergencyPriorityScore: number;
  readonly result: RecipientRedistributionResult;
  readonly selectedDonorFacilityId: UUID | null;
  readonly allocatedTransferQuantity: Quantity;
  readonly remainingUnmetNeedQuantity: Quantity;
}

export interface MultiRecipientRedistributionResult {
  readonly asOf: ISODateTime;
  readonly assignments: readonly MultiRecipientAllocationAssignment[];
  readonly remainingDonorBatchUsable: Readonly<Record<UUID, Quantity>>;
  readonly explanationCodes: readonly ExplanationCodeId[];
}
