/**
 * MediBridge — Phase 3D: Donor Eligibility and Redistribution Ranking
 * Public barrel exports for `src/domain/redistribution/`.
 */

export {
  DEFAULT_RANKING_WEIGHTS,
  DEFAULT_REDISTRIBUTION_CONFIG,
  RANKING_FACTOR_KEYS,
  RedistributionConfigValidationError,
  createRedistributionConfig,
  type PartialRedistributionConfig,
} from "./config";

export {
  isColdChainToken,
  isFacilityActive,
  medicineRequiresColdChain,
  normalizeStrength,
  normalizeToken,
  validateFacilityEligibility,
  validateMedicineCompatibility,
  validateStorageAndHandlingCompatibility,
} from "./compatibility";

export {
  allocateTransferableBatchesFEFO,
  computeAuthoritativeUsableQuantity,
  daysBetweenIsoDates,
  evaluateDonorInventoryAndSurplus,
  evaluateRecipientNeedAtArrival,
  extractUtcIsoDate,
  isValidBatchBuckets,
  parseIsoDateUtcMs,
  type BatchAllocationOutcome,
  type DonorInventoryAssessment,
  type EligibleBatchCandidate,
} from "./inventory-surplus";

export {
  calculateHaversineDistanceKm,
  calculateTransportCost,
  evaluateTransportAndDeadline,
  type TransportDeadlineAssessment,
} from "./transport";

export { rankEligibleDonors } from "./ranking";

export {
  evaluateMultiRecipientRedistribution,
  evaluateRedistributionForRecipient,
} from "./engine";

export type {
  BatchAllocationPlan,
  CandidateDonorInput,
  CandidateFeasibilityStatus,
  ConfirmedInboundLine,
  DataProvenance,
  DeliveryFeasibilityStatus,
  DonorBatchInput,
  DonorEvaluationResult,
  DonorInventoryEvaluation,
  ExcludedDonorBatch,
  ExistingReservationInput,
  ExplanationCategory,
  ExplanationCodeId,
  FacilityProfile,
  FeasibilityStatus,
  ForecastDataQuality,
  ISODate,
  MedicineSpecification,
  MultiRecipientAllocationAssignment,
  MultiRecipientRedistributionInput,
  MultiRecipientRedistributionResult,
  RankingCompleteness,
  RankingFactorBreakdown,
  RankingFactorKey,
  RankingWeights,
  RecipientNeedEvaluation,
  RecipientRedistributionInput,
  RecipientRedistributionResult,
  RecipientRequirementInput,
  RedistributionConfig,
  RejectionReasonCode,
  RouteInput,
  SeverityLevel,
  StructuredExplanation,
  StructuredRejection,
  TransportPricingProfileInput,
  TransportTimingInput,
  UrgencyTier,
} from "./types";
