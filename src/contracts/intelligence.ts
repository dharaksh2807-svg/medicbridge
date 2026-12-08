import { z } from "zod";
import { uuidSchema } from "./common";
import type { RoleCode as CanonicalRoleCode } from "./auth";
import type {
  FacilityDTO,
  ForecastDTO,
  InventoryPositionDTO,
  MedicineDTO,
  TransferDTO,
} from "./dto";
import type {
  ForecastEngineInput,
  ForecastEngineOutput,
  DataProvenance,
} from "@/domain/forecasting";
import type { ExpiryEngineOutput } from "@/domain/expiry";
import type {
  EmergencyPrioritisationInput,
  EmergencyPrioritisationResult,
} from "@/domain/emergency";

type ForecastHorizonDays = 7 | 14 | 30;
type ForecastDataQuality = ForecastDTO["dataQuality"];
type MedicineCriticality = MedicineDTO["criticality"];
type UrgencyTier = "CRITICAL_IMMINENT" | "HIGH" | "MODERATE" | "LOW";
type RouteSource =
  "OSRM" | "OTHER_PROVIDER" | "CACHE" | "SIMULATED" | "UNAVAILABLE";

export type StockoutRiskLevel = "CRITICAL" | "HIGH" | "MODERATE" | "LOW";

export type StockoutConditionStatus =
  | "ACTUAL_STOCKOUT"
  | "PREDICTED_STOCKOUT"
  | "SAFETY_STOCK_BREACH"
  | "INSUFFICIENT_DATA"
  | "HEALTHY";

export type ForecastMethod = ForecastDTO["method"];

export type MitigationActionType =
  "REDISTRIBUTE" | "PROCURE" | "MONITOR" | "COLLECT_DATA";

export interface HistoricalConsumptionPoint {
  date: string;
  dayOffset: number;
  quantity: number | null;
  observed: boolean;
  source: string;
  confidence: number | null;
}

export interface ForecastSeriesPoint {
  date: string;
  dayOffset: number;
  rollingAverageDemand: number | null;
  exponentialSmoothingDemand: number | null;
  activeForecastDemand: number | null;
}

export interface ProjectedInventoryPoint {
  date: string;
  dayOffset: number;
  projectedUsableStock: number | null;
  confirmedIncomingUnits: number;
  incomingReferences: string[];
  safetyStockThreshold: number;
  forecastedDemand: number | null;
  isSafetyBreach: boolean;
  isStockoutDay: boolean;
}

export interface ConfirmedInboundItem {
  id: string;
  referenceCode: string;
  sourceType: "TRANSFER" | "PURCHASE_ORDER";
  status:
    | "RESERVED"
    | "DISPATCHED"
    | "IN_TRANSIT"
    | "PARTIALLY_RECEIVED"
    | "APPROVED"
    | "ORDERED";
  quantityRemaining: number;
  expectedArrivalAt: string | null;
  originLabel: string;
}

export interface UnconfirmedInboundItem {
  id: string;
  referenceCode: string;
  sourceType: "TRANSFER" | "PURCHASE_ORDER";
  status: "PROPOSED" | "PENDING_APPROVAL" | "DRAFT" | "SUBMITTED";
  quantity: number;
  note: string;
}

export interface ForecastMethodVariant {
  method: ForecastMethod;
  label: string;
  lookbackDays: number;
  alpha?: number;
  averageDailyUsage: number | null;
  daysOfSupply: number | null;
  projectedStockoutAt: string | null;
  safetyStockBreachAt: string | null;
  assumptions: string[];
  reasonCodes: string[];
}

export interface DataCoverageMetrics {
  observedDays: number;
  totalWindowDays: number;
  missingDays: number;
  summary: string;
}

export interface StockoutRiskItem {
  id: string;
  effectiveCriticality?: MedicineDTO["criticality"];
  projectedDaysUntilStockout?: number | null;
  facility: FacilityDTO;
  medicine: MedicineDTO;
  inventory: InventoryPositionDTO;
  safetyStockQuantity: number;
  deliverySafetyBufferMinutes: number;
  forecast: ForecastDTO;
  /** Null when insufficient forecasting data or ADU <= 0 so UI never renders fake 0/day. */
  averageDailyUsageDisplay: number | null;
  riskLevel: StockoutRiskLevel;
  conditionStatus: StockoutConditionStatus;
  dataCoverage: DataCoverageMetrics;
  confirmedInboundSupply: ConfirmedInboundItem[];
  confirmedInboundTotal: number;
  nextConfirmedArrivalAt: string | null;
  unconfirmedSupply: UnconfirmedInboundItem[];
  deliveryDeadlineAt: string | null;
  recommendedMitigation: MitigationActionType;
  asOf: string;
  provenance: DataProvenance;
  isMockFixture: boolean;
  aiAdvisoryNarrative: string;
}

export interface StockoutDetailPayload extends StockoutRiskItem {
  historicalConsumption: HistoricalConsumptionPoint[];
  forecastSeries: ForecastSeriesPoint[];
  projectedInventorySeries: ProjectedInventoryPoint[];
  methodVariants: Record<ForecastMethod, ForecastMethodVariant>;
}

export interface StockoutFiltersState {
  facilityId: string | null;
  medicineId: string | null;
  priority: StockoutRiskLevel | "ALL";
  conditionStatus: StockoutConditionStatus | "ALL";
  horizon: ForecastHorizonDays;
  query: string;
}

export interface StockoutQueryMetadata {
  source: "LIVE_API" | "MOCK_PREVIEW";
  asOf: string;
  totalCount: number;
  notice?: string;
}

export type ExpiryWindowDays = 7 | 15 | 30 | 60;
export type ExpiryWindowFilter = ExpiryWindowDays | "expired" | "all";

export interface ActorScopeContext {
  userId: string;
  roles: CanonicalRoleCode[];
  facilityIds: string[];
  isAdmin: boolean;
  scenarioAsOf: string;
}

export interface PotentialRecipientFacility {
  facilityId: string;
  facilityCode: string;
  facilityName: string;
  storageCompatible: boolean;
  minRemainingShelfLifeDays: number | null;
  remainingShelfLifeDaysAtArrival: number | null;
  /** Null when recipient shelf-life policy is missing and requires human review. */
  shelfLifeEligible: boolean | null;
  recipientNeedQuantity: number;
  recipientDaysOfSupply: number | null;
  recipientUrgencyTier: UrgencyTier;
  straightLineDistanceKm: number | null;
  roadDistanceKm: number | null;
  etaMinutes: number | null;
  estimatedCostMinor: number | null;
  currency: string;
  routeSource: RouteSource;
  feasibilityNote: string;
}

export interface ExpiryBatchItem {
  batchId: string;
  batchNumber: string;
  facilityId: string;
  facilityCode: string;
  facilityName: string;
  facilityTimezone: string;
  medicineId: string;
  canonicalCode: string;
  medicineDisplayName: string;
  strength: string;
  dosageForm: string;
  unitOfMeasure: string;
  criticality: MedicineCriticality;
  storageRequirements: string[];
  expiryDate: string;
  receivedAt: string;
  daysUntilExpiry: number;
  expiryWindow: "EXPIRED" | "7D" | "15D" | "30D" | "60D" | "BEYOND_60D";
  qualityStatus: string;
  physicalQuantity: number;
  reservedQuantity: number;
  quarantinedQuantity: number;
  expiredQuantity: number;
  usableAvailableQuantity: number;
  /** 1-based FEFO rank among eligible released batches for this facility+medicine; null if ineligible. */
  fefoOrder: number | null;
  fefoEligibilityStatus:
    "ELIGIBLE" | "EXPIRED" | "QUARANTINED" | "PENDING_QC" | "DEPLETED";
  fefoViolationFlag: boolean;
  fefoViolationReason: string | null;
  averageDailyUsage: number | null;
  dataQuality: ForecastDataQuality;
  projectedConsumedBeforeExpiry: number | null;
  potentiallyUnusedQuantity: number | null;
  unitCostMinor: number | null;
  estimatedWastageCostMinor: number | null;
  currency: string;
  costProvenance: "CONFIGURED_SIMULATION" | "QUOTE" | "INCOMPLETE";
  shelfLifePolicyMissing: boolean;
  potentialRecipients: PotentialRecipientFacility[];
  recommendedAction:
    | "REDISTRIBUTE_SURPLUS"
    | "PRIORITIZE_FEFO"
    | "QUARANTINE_OR_WRITE_OFF"
    | "HUMAN_REVIEW_POLICY"
    | "MONITOR";
  assumptions: string[];
  reasonCodes: string[];
}

export interface ExpiryHorizonSummary {
  withinDays: ExpiryWindowDays;
  batchCount: number;
  usableUnits: number;
  potentiallyUnusedUnits: number | null;
  estimatedWastageCostMinor: number | null;
  currency: string;
}

export interface ExpiryIntelligencePayload {
  asOf: string;
  currency: string;
  batches: ExpiryBatchItem[];
  horizonSummaries: ExpiryHorizonSummary[];
  hasMissingConsumptionFallback: boolean;
  dataSource: "api" | "simulated_fallback";
  endpointStatusNote?: string;
  unavailable?: IntelligenceUnavailable[];
}

export interface UrgencyScoreFactor {
  key:
    | "stockoutUrgency"
    | "medicineCriticality"
    | "demandSurge"
    | "serviceDependency";
  label: string;
  rawValueDisplay: string;
  /** Normalized factor in [0, 1]. */
  normalizedValue: number;
  /** Configured weight in [0, 1]; weights sum to 1.0. */
  weight: number;
  /** Exact weighted contribution = normalizedValue * weight. */
  weightedContribution: number;
  dataStatus: "OBSERVED" | "CONFIGURED" | "SIMULATED_FALLBACK" | "MISSING";
  provenance: DataProvenance;
  explanation: string;
}

export interface EmergencyDonorPreview {
  donorFacilityId: string;
  donorFacilityCode: string;
  donorFacilityName: string;
  feasible: boolean;
  rejectionCodes: string[];
  transferableQuantity: number;
  straightLineDistanceKm: number | null;
  roadDistanceKm: number | null;
  etaMinutes: number | null;
  expectedArrivalAt: string | null;
  deadlineMarginMinutes: number | null;
  feasibility: "ON_TIME" | "LATE" | "UNKNOWN";
  estimatedCostMinor: number | null;
  currency: string;
  routeSource: RouteSource;
  batchAllocations: Array<{
    batchId: string;
    batchNumber: string;
    quantity: number;
    expiryDate: string;
  }>;
}

export type EmergencyResponseType =
  | "FAST_TRACK_REDISTRIBUTION"
  | "SPLIT_REDISTRIBUTION_AND_PROCURE"
  | "ESCALATE_EXTERNAL_PROCUREMENT"
  | "HUMAN_REVIEW_REQUIRED";

export interface EmergencyRecommendedResponse {
  actionType: EmergencyResponseType;
  headline: string;
  detail: string;
  primaryHref: string;
  primaryLabel: string;
  secondaryHref?: string;
  secondaryLabel?: string;
}

export interface EmergencyAlertItem {
  id: string;
  /** Canonical queue order calculated by the server's emergency comparator. */
  priorityRank?: number;
  facilityId: string;
  facilityCode: string;
  facilityName: string;
  medicineId: string;
  canonicalCode: string;
  medicineDisplayName: string;
  strength: string;
  dosageForm: string;
  unitOfMeasure: string;
  storageRequirements: string[];
  usableAvailableQuantity: number;
  safetyStockQuantity: number;
  confirmedInboundQuantity: number;
  openProposedQuantity: number;
  recipientNeedAtArrival: number | null;
  averageDailyUsage: number | null;
  baselineDailyUsage: number | null;
  forecastMethod: "ROLLING_AVERAGE" | "EXPONENTIAL_SMOOTHING";
  dataQuality: ForecastDataQuality;
  stockoutEtaAt: string | null;
  daysOfSupply: number | null;
  hoursToStockout: number | null;
  safetyStockBreachAt: string | null;
  medicineCriticality: MedicineCriticality;
  criticalitySource: "CONFIGURED_POLICY" | "SIMULATED_FALLBACK";
  criticalityClassificationLabel: string;
  demandSurgeRatio: number | null;
  demandSurgeClassification:
    "CRITICAL_SURGE" | "ELEVATED_SURGE" | "STABLE" | "INSUFFICIENT_HISTORY";
  serviceDependencyScore: number | null;
  serviceDisruptionRisk:
    | "HIGH_DISRUPTION_RISK"
    | "MODERATE_DISRUPTION_RISK"
    | "LOW_DISRUPTION_RISK"
    | "SIMULATED_UNKNOWN";
  serviceDisruptionLabel: string;
  deliverySafetyBufferMinutes: number;
  deliveryDeadlineAt: string | null;
  minutesUntilDeadline: number | null;
  urgencyTier: UrgencyTier;
  urgencyClassificationSource:
    "DETERMINISTIC_SIMULATED" | "DETERMINISTIC_ESTIMATE" | "SIMULATED_FALLBACK";
  urgencyScore: number;
  scoreFactors: UrgencyScoreFactor[];
  recommendedResponse: EmergencyRecommendedResponse;
  donorCandidates: EmergencyDonorPreview[];
  reasonCodes: string[];
  uncertaintyFlags: string[];
  assumptions: string[];
  clinicalDisclaimer: string;
}

export interface EmergencyIntelligencePayload {
  asOf: string;
  currency: string;
  alerts: EmergencyAlertItem[];
  routingHealth: "OSRM_LIVE" | "SIMULATED_FALLBACK" | "UNAVAILABLE";
  dataSource: "api" | "simulated_fallback";
  endpointStatusNote?: string;
  unavailable?: IntelligenceUnavailable[];
}

export interface RedistributionProposalSubmissionResult {
  status: "created" | "endpoint_unavailable";
  transfer?: TransferDTO;
  message: string;
}

export const intelligenceQuerySchema = z.strictObject({
  facilityId: uuidSchema.optional(),
  medicineId: uuidSchema.optional(),
  horizonDays: z.coerce.number().int().min(1).max(90).optional(),
  priority: z
    .enum(["CRITICAL", "CRITICAL_IMMINENT", "HIGH", "MODERATE", "LOW"])
    .optional(),
  withinDays: z.coerce.number().int().min(0).max(365).optional(),
});
export type IntelligenceQuery = z.infer<typeof intelligenceQuerySchema>;
export const stockoutQuerySchema = intelligenceQuerySchema
  .omit({ withinDays: true })
  .extend({
    priority: z.enum(["CRITICAL", "HIGH", "MODERATE", "LOW"]).optional(),
  });
export const stockoutDetailQuerySchema = intelligenceQuerySchema.pick({
  horizonDays: true,
});
export const expiryQuerySchema = intelligenceQuerySchema.pick({
  facilityId: true,
  medicineId: true,
  withinDays: true,
});
export const emergencyQuerySchema = intelligenceQuerySchema
  .omit({ withinDays: true })
  .extend({
    priority: z
      .enum(["CRITICAL_IMMINENT", "HIGH", "MODERATE", "LOW"])
      .optional(),
  });
export const recalculateIntelligenceSchema = z.strictObject({
  facilityIds: z.array(uuidSchema).min(1).max(100).optional(),
  medicineIds: z.array(uuidSchema).min(1).max(100).optional(),
});
export interface IntelligenceUnavailable {
  facilityId: string;
  medicineId: string;
  reasonCodes: string[];
}
export interface IntelligenceCalculation {
  facility: FacilityDTO;
  medicine: MedicineDTO;
  inventory: InventoryPositionDTO;
  batches: import("./dto").BatchDTO[];
  policy: {
    criticalityOverride: MedicineDTO["criticality"] | null;
    safetyStockQuantity: number;
    reviewPeriodDays: number;
    forecastHorizonDays: number;
    donorReviewPeriodDays: number;
    minRemainingShelfLifeDays: number | null;
    deliverySafetyBufferMinutes: number;
    serviceDependencyScore: number;
  };
  forecastInput: ForecastEngineInput;
  forecast: ForecastEngineOutput;
  expiry: ExpiryEngineOutput;
  emergencyInput: EmergencyPrioritisationInput;
  emergency: EmergencyPrioritisationResult;
  confirmedInbound: ProductionInboundItem[];
  unconfirmedInbound: UnconfirmedInboundItem[];
  uncertaintyFlags: string[];
}
export interface ProductionInboundItem extends ConfirmedInboundItem {
  facilityId: string;
  medicineId: string;
  expiryDate?: string;
}
export interface IntelligenceSnapshot {
  asOf: string;
  calculations: IntelligenceCalculation[];
  unavailable: IntelligenceUnavailable[];
}
export type ProductionStockoutDetail = StockoutDetailPayload & {
  calculation: IntelligenceCalculation;
};
