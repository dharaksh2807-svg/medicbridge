/**
 * MediBridge — Phase 2H / 2K: Emergency Prioritisation Engine
 * Pure TypeScript domain contracts aligned with:
 * - docs/IMPLEMENTATION_CONTRACT.md (binding Phase 1 baseline)
 * - docs/ALGORITHMS.md (§6 & §12 #8, #9)
 * - prisma/schema.prisma (Criticality, UrgencyTier, StockPolicy, Transfer/PO statuses)
 *
 * Design boundaries:
 * - Zero Prisma, Next.js, or network imports.
 * - All time-sensitive calculations use an injected `asOf` clock (no `Date.now()`).
 * - Explicitly distinguishes VERIFIED, ESTIMATED, and SIMULATED data provenance.
 * - Never infers clinical criticality using an LLM.
 * - Never claims to predict individual patient outcomes.
 */

export type DataProvenance = "VERIFIED" | "ESTIMATED" | "SIMULATED";

export type ForecastDataQualityTag =
  | "SUFFICIENT"
  | "LIMITED"
  | "INSUFFICIENT"
  | "UNSPECIFIED";

/** Canonical Prisma `Criticality` enum values. */
export type Criticality = "CRITICAL" | "HIGH" | "NORMAL" | "LOW";

/** Domain criticality classification including explicit unconfigured state. */
export type ResolvedCriticality = Criticality | "UNCONFIGURED";

/** Canonical Prisma `UrgencyTier` enum values (binding lexicographic order). */
export type UrgencyTier = "CRITICAL_IMMINENT" | "HIGH" | "MODERATE" | "LOW";

export type StockoutUrgencyBand =
  | "ALREADY_STOCKED_OUT"
  | "IMMINENT"
  | "HIGH"
  | "MODERATE"
  | "LOW"
  | "STABLE";

export type DemandSurgeLevel =
  | "EXTREME_SURGE"
  | "HIGH_SURGE"
  | "MODERATE_SURGE"
  | "NONE"
  | "INSUFFICIENT_BASELINE";

export type ServiceDisruptionRiskLevel =
  | "CRITICAL"
  | "HIGH"
  | "MODERATE"
  | "LOW"
  | "MINIMAL";

export type FacilityServiceUnit =
  | "EMERGENCY_DEPARTMENT"
  | "INTENSIVE_CARE"
  | "SURGICAL_THEATRE"
  | "MATERNITY"
  | "DIALYSIS"
  | "INPATIENT_WARD"
  | "COLD_CHAIN_IMMUNIZATION"
  | "OUTPATIENT_CLINIC";

/**
 * Canonical inbound supply source statuses per IMPLEMENTATION_CONTRACT.md §5:
 * - Confirmed transfers: RESERVED, DISPATCHED, IN_TRANSIT, PARTIALLY_RECEIVED
 * - Confirmed POs: APPROVED, ORDERED
 * - Unconfirmed/excluded: PROPOSED, PENDING_APPROVAL, DRAFT, SUBMITTED,
 *   REJECTED, CANCELLED, EXCEPTION, COMPLETED, RECEIVED
 */
export type ReplenishmentSourceType = "TRANSFER" | "PURCHASE_ORDER";

export type ReplenishmentStatus =
  | "RESERVED"
  | "DISPATCHED"
  | "IN_TRANSIT"
  | "PARTIALLY_RECEIVED"
  | "PROPOSED"
  | "PENDING_APPROVAL"
  | "APPROVED"
  | "ORDERED"
  | "DRAFT"
  | "SUBMITTED"
  | "REJECTED"
  | "CANCELLED"
  | "EXCEPTION"
  | "COMPLETED"
  | "RECEIVED";

export type EligibilityStatus =
  | "ELIGIBLE"
  | "ELIGIBLE_REQUIRES_MANUAL_REVIEW"
  | "INELIGIBLE_NO_SHORTAGE"
  | "INELIGIBLE_COVERED_BY_CONFIRMED_SUPPLY";

export type SafetyOverrideLevel = "NONE" | "SAFETY_OVERRIDE_IMMEDIATE";

export type SeverityLevel = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW" | "INFO";

export type ReasonCategory =
  | "ELIGIBILITY"
  | "SAFETY_CONSTRAINT"
  | "URGENCY"
  | "CRITICALITY"
  | "DEMAND_SURGE"
  | "SERVICE_RISK"
  | "REPLENISHMENT"
  | "DATA_PROVENANCE";

export type ReasonCodeId =
  | "ELIGIBLE_SHORTAGE_DETECTED"
  | "INELIGIBLE_STABLE_INVENTORY"
  | "INELIGIBLE_COVERED_BY_CONFIRMED_SUPPLY"
  | "SAFETY_OVERRIDE_IMMEDIATE_CRITICAL_STOCKOUT"
  | "SAFETY_MANUAL_REVIEW_MISSING_CRITICALITY"
  | "SAFETY_DEADLINE_BREACHED"
  | "ALREADY_STOCKED_OUT"
  | "STOCKOUT_IMMINENT"
  | "STOCKOUT_HIGH"
  | "STOCKOUT_MODERATE"
  | "STOCKOUT_LOW"
  | "STOCKOUT_STABLE"
  | "STOCKOUT_MITIGATED_BY_CONFIRMED_SUPPLY"
  | "STOCKOUT_PARTIALLY_EXTENDED_BY_CONFIRMED_SUPPLY"
  | "REPLENISHMENT_ARRIVES_AFTER_STOCKOUT"
  | "REPLENISHMENT_OVERDUE_UNRECEIVED_EXCLUDED"
  | "REPLENISHMENT_ALREADY_INCLUDED_IN_FORECAST"
  | "REPLENISHMENT_UNCONFIRMED_EXCLUDED"
  | "SURGE_EXTREME"
  | "SURGE_HIGH"
  | "SURGE_MODERATE"
  | "SURGE_NONE"
  | "SURGE_INSUFFICIENT_BASELINE"
  | "CRITICALITY_EXPLICITLY_CONFIGURED"
  | "CRITICALITY_MISSING_CONSERVATIVE_FALLBACK"
  | "SERVICE_RISK_CRITICAL_NO_SUBSTITUTE"
  | "SERVICE_RISK_HIGH"
  | "SERVICE_RISK_MODERATE"
  | "SERVICE_RISK_LOW_OR_MINIMAL"
  | "SERVICE_DEPENDENCY_MISSING_CONSERVATIVE_FALLBACK"
  | "FORECAST_DATA_QUALITY_DEGRADED"
  | "PROVENANCE_CONTAINS_SIMULATED_OR_ESTIMATED_DATA";

export type EscalationFlagCode =
  | "IMMEDIATE_STOCKOUT_EMERGENCY"
  | "DELIVERY_WINDOW_CRITICAL"
  | "DEMAND_SURGE_ALERT"
  | "CRITICAL_SERVICE_CONTINUITY_RISK"
  | "MISSING_CRITICALITY_CONFIGURATION"
  | "MISSING_SERVICE_DEPENDENCY_CONFIGURATION"
  | "INSUFFICIENT_DEMAND_BASELINE"
  | "FORECAST_DATA_QUALITY_LOW"
  | "OVERDUE_REPLENISHMENT_UNRECEIVED"
  | "UNCONFIRMED_REPLENISHMENT_EXCLUDED"
  | "REPLENISHMENT_ARRIVES_TOO_LATE"
  | "SIMULATED_OR_ESTIMATED_INPUTS";

export interface StructuredReasonCode {
  readonly code: ReasonCodeId;
  readonly category: ReasonCategory;
  readonly severity: SeverityLevel;
  readonly summary: string;
  readonly metrics: Readonly<Record<string, number | string | boolean | null>>;
}

export interface EscalationFlag {
  readonly code: EscalationFlagCode;
  readonly severity: SeverityLevel;
  readonly requiresImmediateAction: boolean;
  readonly summary: string;
  readonly recommendedOperationalAction: string;
}

/**
 * Explicit medicine criticality configuration (from Medicine.configuredCriticality
 * and optional StockPolicy.criticalityOverride). Never inferred by an LLM.
 */
export interface MedicineCriticalityConfig {
  readonly criticality: Criticality;
  readonly isFacilityOverride?: boolean;
  readonly configuredBy?: string;
  readonly provenance: DataProvenance;
}

export interface DemandSurgeInput {
  /** Historical baseline average daily usage (units/day). */
  readonly baselineDailyUsage: number;
  /** Recent/current average daily usage (units/day). */
  readonly recentDailyUsage: number;
  /** Optional historical standard deviation (units/day). */
  readonly baselineStdDev?: number;
  /** Optional count of consecutive days with elevated usage. */
  readonly consecutiveElevatedDays?: number;
  readonly provenance: DataProvenance;
}

export interface FacilityServiceDependencyInput {
  /**
   * Explicitly configured operational service dependency score in [0, 1]
   * (maps directly to StockPolicy.serviceDependencyScore).
   */
  readonly serviceDependencyScore?: number | null;
  /** Optional list of operational facility units relying on this medicine. */
  readonly dependentUnits?: readonly FacilityServiceUnit[];
  /** Whether an approved therapeutic substitute is currently available on site. */
  readonly hasTherapeuticSubstitute: boolean;
  /** Whether this facility is a sole/primary regional access point. */
  readonly isSingleSourceFacility?: boolean;
  readonly provenance: DataProvenance;
}

export interface ExpectedReplenishmentItem {
  readonly referenceId: string;
  readonly sourceType: ReplenishmentSourceType;
  readonly status: ReplenishmentStatus;
  /** Remaining undelivered quantity (computed via confirmed inbound rules). */
  readonly remainingQuantity: number;
  /** Expected arrival timestamp (ISO-8601 UTC string or Date). */
  readonly expectedArrivalAt: string | Date | null;
  readonly provenance: DataProvenance;
}

export interface EmergencyPrioritisationInput {
  readonly itemId: string;
  readonly facilityId: string;
  readonly medicineId: string;
  /** Injected evaluation clock (e.g. fixed `scenarioAsOf`). Never uses wall-clock time. */
  readonly asOf: string | Date;
  /**
   * Predicted stockout timestamp (ISO-8601 UTC string or Date), or `null` if no
   * stockout is predicted within the planning horizon.
   */
  readonly predictedStockoutAt: string | Date | null;
  /**
   * Set to `true` when `predictedStockoutAt` already incorporates confirmed inbound
   * replenishment (e.g. directly from `ForecastDTO.projectedStockoutAt`), preventing
   * double-counting of `expectedReplenishment` (Phase 2K H-08). Default: `false`.
   */
  readonly predictedStockoutIncludesConfirmedReplenishment?: boolean;
  readonly stockoutPredictionProvenance: DataProvenance;
  /** Optional upstream `ForecastDTO.dataQuality` propagated into uncertainty flags (Phase 2K M-04). */
  readonly forecastDataQuality?: "SUFFICIENT" | "LIMITED" | "INSUFFICIENT";
  /** Explicit criticality configuration, or `null`/`undefined` when missing. */
  readonly criticalityConfig: MedicineCriticalityConfig | null | undefined;
  readonly demandSurge: DemandSurgeInput;
  readonly facilityServiceDependency: FacilityServiceDependencyInput;
  /** Projected usable available stock (non-expired, non-reserved, non-quarantined). */
  readonly projectedAvailableStock: number;
  readonly stockProvenance: DataProvenance;
  /** Optional StockPolicy safety stock quantity for context/auditing. */
  readonly safetyStockQuantity?: number;
  /** Expected incoming replenishment (transfers and purchase orders). */
  readonly expectedReplenishment: readonly ExpectedReplenishmentItem[];
  /**
   * Required delivery deadline timestamp (ISO-8601 UTC string or Date),
   * or `null` if no explicit deadline is set.
   */
  readonly requiredDeliveryDeadlineAt: string | Date | null;
  /** Optional StockPolicy.deliverySafetyBufferMinutes (defaults to config). */
  readonly deliverySafetyBufferMinutes?: number;
  readonly deadlineProvenance: DataProvenance;
}

export interface StockoutUrgencyThresholds {
  /** Days of cover at or below which any medicine is CRITICAL_IMMINENT (default 2d = 48h). */
  readonly imminentDays: number;
  /** Days of cover at or below which CRITICAL or surging (>=2x) medicines are CRITICAL_IMMINENT (default 3d = 72h). */
  readonly criticalOrSurgeImminentDays: number;
  /** Days of cover at or below which urgency is HIGH (default 5d = 120h). */
  readonly highDays: number;
  /** Days of cover at or below which urgency is MODERATE (default 10d = 240h). */
  readonly moderateDays: number;
  /** Days of cover at or below which shortage is LOW (vs STABLE beyond; default 14d = 336h). */
  readonly lowDays: number;
  /** Default delivery/replenishment safety buffer in minutes (default 180 min = 3h). */
  readonly defaultDeliverySafetyBufferMinutes: number;
  /** Horizon in days over which confirmed timely supply must cover to mark item covered (default 7d). */
  readonly coverageHorizonDays: number;
  /** Tight delivery window margin in minutes for escalation (default 360 min = 6h). */
  readonly tightDeadlineMarginMinutes: number;
}

export interface DemandSurgeThresholds {
  readonly moderateRatio: number;
  readonly highRatio: number;
  readonly extremeRatio: number;
  readonly highZScore: number;
  readonly extremeZScore: number;
}

export interface PriorityWeights {
  readonly stockoutUrgency: number;
  readonly medicineCriticality: number;
  readonly demandSurge: number;
  readonly serviceDependency: number;
}

export interface EmergencyPrioritisationConfig {
  readonly stockoutThresholds: StockoutUrgencyThresholds;
  readonly demandSurgeThresholds: DemandSurgeThresholds;
  /** Normalized [0, 1] scores for each explicit Criticality tier. */
  readonly criticalityScores: Readonly<Record<Criticality, number>>;
  /** Deterministic conservative [0, 1] fallback score when criticality config is missing. */
  readonly missingCriticalityFallbackScore: number;
  /** Deterministic conservative [0, 1] fallback score when service dependency config is missing (Phase 2K H-07). */
  readonly missingServiceDependencyFallbackScore: number;
  /** Normalized [0, 1] weights for optional facility service units. */
  readonly serviceUnitWeights: Readonly<Record<FacilityServiceUnit, number>>;
  /** Multiplier applied when a therapeutic substitute is available (0 < f <= 1). */
  readonly substituteMitigationFactor: number;
  /** Additive [0, 1] bonus for single-source regional access facilities. */
  readonly singleSourceBonus: number;
  /** Configurable factor weights summing to 1.0 (±1e-6). */
  readonly weights: PriorityWeights;
  /** Confirmed transfer statuses counted as reliable inbound (IMPLEMENTATION_CONTRACT.md §5). */
  readonly confirmedTransferStatuses: readonly ReplenishmentStatus[];
  /** Confirmed PO statuses counted as reliable inbound (IMPLEMENTATION_CONTRACT.md §5). */
  readonly confirmedPurchaseOrderStatuses: readonly ReplenishmentStatus[];
  /** Max hours until stockout for CRITICAL medicine to trigger hard safety override (must be <= criticalOrSurgeImminentDays * 24). */
  readonly safetyOverrideImmediateHours: number;
}

export interface ReplenishmentCoverageSummary {
  readonly confirmedTimelyQuantity: number;
  readonly confirmedLateQuantity: number;
  readonly overdueUnreceivedQuantity: number;
  readonly unconfirmedExcludedQuantity: number;
  readonly coversHorizonDeficit: boolean;
  readonly earliestConfirmedArrivalHours: number | null;
  readonly effectiveStockoutHours: number | null;
}

export interface StockoutUrgencyResult {
  readonly rawStockoutHours: number | null;
  readonly effectiveStockoutHours: number | null;
  readonly effectiveDaysOfSupply: number | null;
  readonly rawBand: StockoutUrgencyBand;
  readonly effectiveBand: StockoutUrgencyBand;
  /** Normalized [0, 1] stockout urgency score. */
  readonly score: number;
  readonly deliveryDeadlineHours: number | null;
  readonly deliveryDeadlineMarginMinutes: number | null;
  readonly isDeliveryDeadlineBreached: boolean;
  readonly replenishmentCoverage: ReplenishmentCoverageSummary;
  readonly reasons: readonly StructuredReasonCode[];
}

export interface DemandSurgeResult {
  readonly level: DemandSurgeLevel;
  readonly surgeRatio: number | null;
  readonly dailyDelta: number;
  readonly zScore: number | null;
  /** Normalized [0, 1] demand surge score. */
  readonly score: number;
  readonly reasons: readonly StructuredReasonCode[];
}

export interface CriticalityClassificationResult {
  readonly criticality: ResolvedCriticality;
  readonly isConfigured: boolean;
  /** Normalized [0, 1] criticality score. */
  readonly score: number;
  readonly requiresManualConfiguration: boolean;
  readonly reasons: readonly StructuredReasonCode[];
}

export interface ServiceDisruptionRiskResult {
  /** Strictly operational scope — never predicts individual patient outcomes. */
  readonly scope: "FACILITY_SERVICE_CONTINUITY";
  readonly level: ServiceDisruptionRiskLevel;
  /** Normalized [0, 1] facility service disruption risk score. */
  readonly score: number;
  readonly isConfigured: boolean;
  readonly requiresManualConfiguration: boolean;
  readonly highestImpactUnit: FacilityServiceUnit | null;
  readonly hasTherapeuticSubstitute: boolean;
  readonly reasons: readonly StructuredReasonCode[];
}

export interface EligibilityAndSafetyResult {
  readonly eligibilityStatus: EligibilityStatus;
  readonly isEligibleForRedistribution: boolean;
  readonly urgencyTier: UrgencyTier;
  readonly safetyOverride: SafetyOverrideLevel;
  readonly requiresManualReview: boolean;
  readonly hardConstraintsTriggered: readonly ReasonCodeId[];
  readonly reasons: readonly StructuredReasonCode[];
}

export interface WeightedScoreComponent {
  readonly factor: keyof PriorityWeights;
  readonly rawScore: number;
  readonly weight: number;
  readonly weightedContribution: number;
}

export interface WeightedPriorityScoreResult {
  /** Clamped deterministic tie-breaker score in [0, 1] per IMPLEMENTATION_CONTRACT.md §6. */
  readonly totalScore: number;
  readonly breakdown: readonly WeightedScoreComponent[];
}

export interface DataProvenanceSummary {
  readonly hasSimulatedData: boolean;
  readonly hasEstimatedData: boolean;
  readonly allInputsVerified: boolean;
  readonly inputProvenances: Readonly<Record<string, DataProvenance>>;
}

export interface EmergencyPrioritisationResult {
  readonly itemId: string;
  readonly facilityId: string;
  readonly medicineId: string;
  readonly asOfIso: string;
  readonly forecastDataQuality: ForecastDataQualityTag;
  /** Stage 1: Hard eligibility, canonical urgencyTier, and safety constraints. */
  readonly eligibilityAndSafety: EligibilityAndSafetyResult;
  /** Stage 2: Clamped [0, 1] weighted tie-breaker score (strictly after Stage 1). */
  readonly priorityScore: WeightedPriorityScoreResult;
  /** Individual deterministic factor assessments. */
  readonly stockoutUrgency: StockoutUrgencyResult;
  readonly demandSurge: DemandSurgeResult;
  readonly criticality: CriticalityClassificationResult;
  readonly serviceDisruptionRisk: ServiceDisruptionRiskResult;
  /** Actionable operational escalation flags. */
  readonly escalationFlags: readonly EscalationFlag[];
  /** Consolidated human-readable structured reason codes. */
  readonly reasonCodes: readonly StructuredReasonCode[];
  /** Provenance audit trail distinguishing VERIFIED, ESTIMATED, and SIMULATED inputs. */
  readonly provenanceSummary: DataProvenanceSummary;
}
