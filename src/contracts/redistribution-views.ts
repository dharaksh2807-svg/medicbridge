import type {
  CostEstimateDTO,
  DonorCandidateDTO,
  FacilityDTO,
  MedicineDTO,
  RecommendationDTO,
  RouteDTO,
  TransferDTO,
  TransportEstimateDTO,
} from "@/contracts/dto";
import type { TransferStatus } from "@/contracts/transfers";
import type {
  CanonicalRoleCode,
  ForecastDataQuality,
  UrgencyTier,
} from "@/contracts/display";

export interface RedistributionActorScope {
  userId: string;
  roles: CanonicalRoleCode[];
  facilityIds: string[];
  isAdmin: boolean;
  isEvaluator?: boolean;
  scenarioAsOf: string;
}

export type RecommendationReviewStatus =
  "OPEN" | "SUBMITTED_FOR_APPROVAL" | "REJECTED" | "EXPIRED";

export interface RecipientOperationalContext {
  usableAvailableQuantity: number;
  safetyStockQuantity: number;
  confirmedInboundQuantity: number;
  /** Informational only per IMPLEMENTATION_CONTRACT.md §11 — never counted as confirmed inbound. */
  openProposedQuantity: number;
  openProposedReference?: string | null;
  averageDailyUsage: number | null;
  daysOfSupply: number | null;
  dataQuality: ForecastDataQuality;
  safetyStockBreachAt: string | null;
  deliverySafetyBufferMinutes: number;
  deliveryDeadlineAt: string | null;
  /** Null emits SHELF_LIFE_POLICY_MISSING and requires human review. */
  minRemainingShelfLifeDays: number | null;
  alreadyStockedOut: boolean;
  recipientTargetCoverDays: number;
}

export interface CandidateBatchDisplayInfo {
  batchId: string;
  batchNumber: string;
  expiryDate: string;
  quantity: number;
  daysUntilExpiryAtAsOf: number;
  remainingShelfLifeDaysAtArrival: number | null;
  shelfLifeEligible: boolean | null;
  qualityStatus: "RELEASED" | string;
}

export interface RankFactorDisplay {
  key: string;
  label: string;
  valueDisplay: string;
  weightDisplay?: string;
}

export interface CandidateDisplayDetails {
  donorFacilityId: string;
  donorUsableQuantity: number;
  donorSafetyStockQuantity: number;
  donorSevenDayDemand: number | null;
  donorDemandDataLimited: boolean;
  donorPostTransferUsable: number;
  donorDaysOfSupplyBefore: number | null;
  donorDaysOfSupplyAfter: number | null;
  recipientDaysOfSupplyBefore: number | null;
  recipientDaysOfSupplyAfter: number | null;
  batchDetails: CandidateBatchDisplayInfo[];
  remainingShelfLifeDaysAtArrival: number | null;
  /** Null indicates missing recipient shelf-life policy (human review required). */
  shelfLifeEligible: boolean | null;
  coldChainCompatible: boolean;
  maxColdChainTransitMinutes: number | null;
  transportProfileKey: string;
  transportProfileName: string;
  maxUnitsPerTrip: number;
  cappedByVehicleCapacity: boolean;
  detourRatio: number | null;
  routeNotes: string | null;
  rejectionExplanations: string[];
  rankFactorLabels: RankFactorDisplay[];
  expiryRescueUnits?: number | null;
}

export interface RecommendationExplanationView {
  provider: "DETERMINISTIC_TEMPLATE" | "AI_GROUNDED" | "UNAVAILABLE";
  text: string;
  facts: Record<string, unknown>;
  generatedAt: string;
  errorMessage?: string;
}

export interface SubmittedTransferRecord {
  transfer: TransferDTO;
  submittedAt: string;
  requestedById: string;
  idempotencyKey: string;
  reason: string;
  isMockPreview: boolean;
}

export interface RejectedRecommendationRecord {
  reason: string;
  category: string;
  rejectedAt: string;
  rejectedByUserId: string;
  isMockPreview: boolean;
}

/**
 * Wraps the canonical backend `RecommendationDTO` without altering or inventing
 * shared contract shapes, pairing it with display metadata for Phase 3F UI routes.
 */
export interface RedistributionRecommendationRecord {
  recommendation: RecommendationDTO;
  code: string;
  status: RecommendationReviewStatus;
  expiresAt: string | null;
  recipientFacility: FacilityDTO;
  medicine: MedicineDTO;
  recipientContext: RecipientOperationalContext;
  candidateDetails: Record<string, CandidateDisplayDetails>;
  explanation: RecommendationExplanationView;
  submittedTransfer?: SubmittedTransferRecord;
  rejectionRecord?: RejectedRecommendationRecord;
  dataSource: "api" | "mock_preview";
  operationsAvailable?: boolean;
  safety?: {
    requiresHumanReview: boolean;
    feasibilityStatus: string;
    uncertaintyFlags: string[];
  };
}

export interface RedistributionListPayload {
  asOf: string;
  currency: string;
  routingHealth: "OSRM_LIVE" | "SIMULATED_FALLBACK" | "UNAVAILABLE";
  recommendations: RedistributionRecommendationRecord[];
  dataSource: "api" | "mock_preview";
  unavailable?: Array<{
    facilityId: string;
    medicineId: string;
    reasonCodes: string[];
  }>;
  endpointStatusNote?: string;
}

export interface RedistributionDetailPayload {
  asOf: string;
  currency: string;
  routingHealth: "OSRM_LIVE" | "SIMULATED_FALLBACK" | "UNAVAILABLE";
  record: RedistributionRecommendationRecord;
  dataSource: "api" | "mock_preview";
  unavailable?: Array<{
    facilityId: string;
    medicineId: string;
    reasonCodes: string[];
  }>;
  endpointStatusNote?: string;
}

export interface SubmitForApprovalResult {
  status: "submitted" | "endpoint_unavailable";
  transfer: TransferDTO;
  idempotencyKey: string;
  reason: string;
  message: string;
}

export interface RejectRecommendationResult {
  status: "transfer_rejected" | "local_preview_rejected";
  transfer?: TransferDTO;
  rejectionRecord: RejectedRecommendationRecord;
  message: string;
}

export type FeasibilityFilterMode =
  "ALL" | "FEASIBLE_ONLY" | "ESCALATION_OR_CONSTRAINED";

export interface RedistributionFilterState {
  facilityId: string | null;
  recipientFacilityId: string | null;
  medicineId: string | null;
  donorBatchId: string | null;
  priority: UrgencyTier | "ALL";
  feasibility: FeasibilityFilterMode;
  status: RecommendationReviewStatus | "ALL";
  coldChainOnly: boolean;
  searchQuery: string;
}

export type {
  CostEstimateDTO,
  DonorCandidateDTO,
  FacilityDTO,
  MedicineDTO,
  RecommendationDTO,
  RouteDTO,
  TransferDTO,
  TransferStatus,
  TransportEstimateDTO,
};
