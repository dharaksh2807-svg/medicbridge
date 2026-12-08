/**
 * MediBridge — Phase 4F: What-If Simulation Engine Types.
 *
 * Pure, deterministic, isolated scenario simulation types.
 * Consumes approved shared DTOs from `@/contracts/dto` and forecasting types
 * from `@/domain/forecasting` without mutating production inventory or
 * modifying shared contracts / Prisma schema.
 */

import type {
  BatchDTO,
  FacilityDTO,
  ISODateTime,
  MedicineDTO,
  ProcurementRecommendationDTO,
  Quantity,
  RouteDTO,
  UUID,
} from "@/contracts/dto";
import type {
  DailyConsumptionObservation,
  ForecastEngineOutput,
  ForecastingConfig,
  IncomingSupplyReceipt,
  ISODate,
} from "@/domain/forecasting";

export const SIMULATION_RESULT_LABEL =
  "SIMULATED — HYPOTHETICAL WHAT-IF RESULT (NON-OPERATIONAL)" as const;

export type SimulationProvenance = "SIMULATED";

export type SimulationScenarioType =
  | "DEMAND_INCREASE"
  | "SUPPLIER_DELIVERY_DELAY"
  | "DONOR_FACILITY_UNAVAILABLE"
  | "BATCH_QUARANTINED"
  | "TRANSPORT_ROUTE_UNAVAILABLE"
  | "EMERGENCY_CONSUMPTION_INCREASE"
  | "TRANSFER_PARTIAL_RECEIPT";

export type StockoutRiskTier =
  | "ALREADY_STOCKED_OUT"
  | "CRITICAL_IMMINENT"
  | "HIGH"
  | "MODERATE"
  | "LOW"
  | "NONE";

export interface SimulationMetadata {
  readonly isSimulated: true;
  readonly provenance: SimulationProvenance;
  readonly label: typeof SIMULATION_RESULT_LABEL;
  readonly mutatesProductionInventory: false;
  readonly simulatedAt: ISODateTime;
  readonly scenarioTypes: readonly SimulationScenarioType[];
}

/**
 * Isolated batch representation in a simulation snapshot.
 */
export interface SimulationBatch extends BatchDTO {
  receivedAt?: ISODateTime | null;
  unitCostMinor?: number | null;
  storageRequirements?: readonly string[];
}

/**
 * Isolated facility representation in a simulation snapshot.
 */
export interface SimulationFacility extends FacilityDTO {
  /** Operational availability flag; defaults to true when status === "ACTIVE". */
  isAvailable?: boolean;
}

/**
 * Isolated medicine representation in a simulation snapshot.
 */
export interface SimulationMedicine extends MedicineDTO {
  /** Explicitly configured emergency flag; if omitted, CRITICAL medicines count as emergency. */
  isEmergencyMedicine?: boolean;
}

/**
 * Stock policy for a facility-medicine pair.
 */
export interface SimulationStockPolicy {
  facilityId: UUID;
  medicineId: UUID;
  safetyStockQuantity: Quantity;
  targetStockQuantity?: Quantity;
  reviewPeriodDays?: number;
  minRemainingShelfLifeAtArrivalDays?: number | null;
  donorReviewHorizonDays?: number;
  safetyBufferMinutes?: number;
}

/**
 * Isolated inbound supply receipt (purchase order or transfer).
 */
export interface SimulationInboundSupply extends IncomingSupplyReceipt {
  facilityId: UUID;
  medicineId: UUID;
  supplierId?: UUID | null;
  donorFacilityId?: UUID | null;
  status?: string;
}

/**
 * Isolated supplier-medicine catalog terms (matches SupplierMedicine).
 */
export interface SimulationSupplierMedicine {
  supplierId: UUID;
  supplierName?: string;
  medicineId: UUID;
  leadTimeDays: number;
  minimumOrderQuantity: Quantity;
  packSize: Quantity;
  unitCostMinor: number;
  currency: string;
  isPreferred?: boolean;
}

/**
 * Isolated transport pricing profile (matches TransportPricingProfile).
 */
export interface SimulationTransportProfile {
  id: UUID;
  name: string;
  currency: string;
  fixedVehicleMinor: number;
  ratePerKmMinor: number;
  handlingCostMinor: number;
  specialHandlingMinor: number;
  coldChainCostMinor: number;
  supportsColdChain: boolean;
  maxUnitsPerTrip: Quantity;
  maxColdChainTransitMinutes: number | null;
  dispatchPreparationMinutes?: number;
  loadingHandlingMinutes?: number;
  receivingHandlingMinutes?: number;
  source: "CONFIGURED_SIMULATION" | "QUOTE";
}

/**
 * Isolated per-facility, per-medicine demand history.
 */
export interface SimulationDemandSeries {
  facilityId: UUID;
  medicineId: UUID;
  consumptionHistory: DailyConsumptionObservation[];
}

/**
 * Complete serializable production snapshot passed into the simulation engine.
 * The engine deep-clones this snapshot and NEVER mutates the caller's object.
 */
export interface SimulationWorldSnapshot {
  /** Fixed injected clock timestamp (scenarioAsOf) for full determinism. */
  asOf: ISODateTime;
  /** Facility-local YYYY-MM-DD date used for expiry boundaries; derived from `asOf` if omitted. */
  asOfFacilityDate?: ISODate;
  facilities: SimulationFacility[];
  medicines: SimulationMedicine[];
  batches: SimulationBatch[];
  demandSeries: SimulationDemandSeries[];
  stockPolicies: SimulationStockPolicy[];
  inboundSupplies: SimulationInboundSupply[];
  routes: RouteDTO[];
  supplierMedicines: SimulationSupplierMedicine[];
  transportProfile?: SimulationTransportProfile;
  forecastingConfig?: ForecastingConfig;
}

// ---------------------------------------------------------------------------
// 7 What-If Scenario Definitions (Discriminated Union)
// ---------------------------------------------------------------------------

export interface DemandIncreaseScenario {
  type: "DEMAND_INCREASE";
  /** Multiplicative factor on daily demand. Default: 1.5 (+50%). */
  multiplier?: number;
  /** Optional facility filter; omit to apply to all facilities. */
  facilityIds?: readonly UUID[];
  /** Optional medicine filter; omit to apply to all medicines. */
  medicineIds?: readonly UUID[];
  label?: string;
}

export interface SupplierDeliveryDelayScenario {
  type: "SUPPLIER_DELIVERY_DELAY";
  /** Number of calendar days to delay matching supplier deliveries (> 0). */
  delayDays: number;
  /** Optional specific PO reference IDs to delay. */
  referenceIds?: readonly string[];
  /** Optional supplier filter. */
  supplierIds?: readonly UUID[];
  /** Optional recipient facility filter. */
  facilityIds?: readonly UUID[];
  /** Optional medicine filter. */
  medicineIds?: readonly UUID[];
  label?: string;
}

export interface DonorFacilityUnavailableScenario {
  type: "DONOR_FACILITY_UNAVAILABLE";
  /** One or more donor facility IDs becoming unavailable. */
  donorFacilityIds: readonly UUID[];
  /** Whether to also cancel unreceived confirmed inbound transfers from these donors. Default: true. */
  cancelUnreceivedTransfers?: boolean;
  label?: string;
}

export interface BatchQuarantinedScenario {
  type: "BATCH_QUARANTINED";
  /** Specific batch IDs to quarantine. */
  batchIds: readonly UUID[];
  /**
   * Optional partial quantity to quarantine per batch.
   * When omitted, the entire usable quantity is quarantined and qualityStatus becomes "QUARANTINED".
   */
  quarantineQuantity?: Quantity;
  reason?: string;
  label?: string;
}

export interface TransportRouteUnavailableScenario {
  type: "TRANSPORT_ROUTE_UNAVAILABLE";
  /** Directed or bidirectional facility pairs whose routes become unavailable. */
  routes: ReadonlyArray<{
    originFacilityId: UUID;
    destinationFacilityId: UUID;
    /** If true, disables both A->B and B->A. Default: true. */
    bidirectional?: boolean;
  }>;
  /** Whether to also mark confirmed transfers along disrupted routes as unconfirmed/delayed. Default: false. */
  haltActiveTransfersOnRoute?: boolean;
  label?: string;
}

export interface EmergencyConsumptionIncreaseScenario {
  type: "EMERGENCY_CONSUMPTION_INCREASE";
  /** Multiplicative surge factor for emergency medicines. Default: 2.0 (+100%). */
  multiplier?: number;
  /** Optional additional flat daily units added on top of multiplied demand. Default: 0. */
  additionalDailyUnits?: number;
  /** Which criticality tiers count as emergency medicines. Default: ["CRITICAL"]. */
  targetCriticalities?: ReadonlyArray<MedicineDTO["criticality"]>;
  /** Optional explicit medicine IDs (overrides criticality filter if provided). */
  medicineIds?: readonly UUID[];
  /** Optional facility filter. */
  facilityIds?: readonly UUID[];
  label?: string;
}

export interface TransferPartialReceiptScenario {
  type: "TRANSFER_PARTIAL_RECEIPT";
  /** Reference ID of the confirmed inbound TRANSFER being partially received. */
  transferReferenceId: string;
  /**
   * Good usable units actually received (integer >= 0 and <= original quantity).
   * Mutually exclusive with `receivedRatio`; if both provided, `receivedGoodQuantity` takes precedence.
   */
  receivedGoodQuantity?: Quantity;
  /** Fraction in [0, 1] of the transfer quantity received in good condition. */
  receivedRatio?: number;
  /** Optional damaged quantity recorded in discrepancy metadata. */
  damagedQuantity?: Quantity;
  label?: string;
}

export type SimulationScenarioInput =
  | DemandIncreaseScenario
  | SupplierDeliveryDelayScenario
  | DonorFacilityUnavailableScenario
  | BatchQuarantinedScenario
  | TransportRouteUnavailableScenario
  | EmergencyConsumptionIncreaseScenario
  | TransferPartialReceiptScenario;

export interface AppliedScenarioMutation {
  scenarioType: SimulationScenarioType;
  summary: string;
  affectedEntities: {
    facilityIds: UUID[];
    medicineIds: UUID[];
    batchIds: UUID[];
    referenceIds: string[];
    routeKeys: string[];
  };
}

// ---------------------------------------------------------------------------
// Evaluation Outputs (Baseline & Simulated)
// ---------------------------------------------------------------------------

export interface StockoutRiskEvaluation {
  riskTier: StockoutRiskTier;
  isCurrentlyStockedOut: boolean;
  willStockoutWithinHorizon: boolean;
  projectedStockoutAt: ISODateTime | null;
  daysUntilStockout: number | null;
  daysOfSupply: number | null;
  safetyStockQuantity: number;
  willBreachSafetyStock: boolean;
  safetyStockBreachAt: ISODateTime | null;
  minimumProjectedStock: number;
  maximumProjectedDeficit: number;
  projectedClosingStockAtHorizon: number;
}

export interface SimulatedBatchExpiryDetail {
  batchId: UUID;
  batchNumber: string;
  expiryDate: ISODate;
  qualityStatus: string;
  usableQuantity: Quantity;
  quarantinedQuantity: Quantity;
  daysUntilExpiry: number;
  isEligible: boolean;
  isExpired: boolean;
  fefoRank: number | null;
  projectedConsumedBeforeExpiry: number;
  potentiallyUnusedQuantity: number;
  expiryExposureValueMinor: number | null;
  exclusionReasons: string[];
}

export interface ExpiryExposureEvaluation {
  applicable: boolean;
  asOfFacilityDate: ISODate;
  totalBatchesEvaluated: number;
  eligibleBatchCount: number;
  expiredBatchCount: number;
  quarantinedBatchCount: number;
  totalPhysicalQuantity: Quantity;
  totalUsableQuantity: Quantity;
  totalQuarantinedQuantity: Quantity;
  totalPotentiallyUnusedQuantity: number;
  totalExpiryExposureValueMinor: number | null;
  batches: SimulatedBatchExpiryDetail[];
}

export interface DonorCandidateSimulationResult {
  donorFacilityId: UUID;
  donorFacilityName: string;
  feasible: boolean;
  rejectionCodes: string[];
  reasonCodes: string[];
  donorUsableQuantity: Quantity;
  donorSafetyStockQuantity: Quantity;
  donorSurplusQuantity: Quantity;
  recipientProjectedNeedAtArrival: Quantity;
  transferableQuantity: Quantity;
  routeSource: RouteDTO["source"];
  roadDistanceKm: number | null;
  totalEtaMinutes: number | null;
  expectedArrivalAt: ISODateTime | null;
  deadlineMarginMinutes: number | null;
  etaFeasibility: "ON_TIME" | "LATE" | "UNKNOWN";
  estimatedTransportCostMinor: number | null;
  currency: string | null;
  costProvenance: "SIMULATED" | "QUOTE" | "INCOMPLETE";
}

export interface DonorEligibilityEvaluation {
  recipientFacilityId: UUID;
  medicineId: UUID;
  requiredQuantity: Quantity;
  eligibleDonorCount: number;
  ineligibleDonorCount: number;
  totalTransferableQuantityAcrossEligibleDonors: Quantity;
  bestDonorFacilityId: UUID | null;
  candidates: DonorCandidateSimulationResult[];
}

export interface ProcurementRequirementEvaluation {
  recommendation: ProcurementRecommendationDTO;
  reorderPointQuantity: number;
  targetStockQuantity: number;
  projectedStockAtReceipt: number;
  netNeedQuantity: number;
  leadTimeDays: number;
  minimumOrderQuantity: Quantity | null;
  packSize: Quantity | null;
  orderRequired: boolean;
  costProvenance: "SIMULATED" | "INCOMPLETE";
}

export interface FacilityMedicineEvaluation {
  key: string; // `${facilityId}::${medicineId}`
  facilityId: UUID;
  facilityName: string;
  medicineId: UUID;
  medicineName: string;
  medicineCriticality: MedicineDTO["criticality"];
  usableAvailableQuantity: Quantity;
  confirmedInboundQuantity: Quantity;
  forecastDailyDemand: number;
  forecast: ForecastEngineOutput;
  stockoutRisk: StockoutRiskEvaluation;
  expiryExposure: ExpiryExposureEvaluation;
  donorEligibility: DonorEligibilityEvaluation;
  procurement: ProcurementRequirementEvaluation;
}

export interface NetworkEvaluationSummary {
  totalFacilityMedicinePairs: number;
  totalUsableStock: Quantity;
  totalQuarantinedStock: Quantity;
  totalConfirmedInbound: Quantity;
  stockedOutPairCount: number;
  projectedStockoutPairCount: number;
  safetyStockBreachPairCount: number;
  totalPotentiallyUnusedExpiryUnits: number;
  totalExpiryExposureValueMinor: number | null;
  totalEligibleDonorLinks: number;
  totalTransferableDonorUnits: Quantity;
  procurementOrdersRequiredCount: number;
  totalSuggestedProcurementUnits: Quantity;
  totalEstimatedProcurementCostMinor: number | null;
}

export interface SimulationStateEvaluation {
  isSimulated: boolean;
  provenance: "BASELINE_SNAPSHOT" | SimulationProvenance;
  asOf: ISODateTime;
  asOfFacilityDate: ISODate;
  items: FacilityMedicineEvaluation[];
  summary: NetworkEvaluationSummary;
}

// ---------------------------------------------------------------------------
// Before vs. After Comparison
// ---------------------------------------------------------------------------

export interface FacilityMedicineDelta {
  key: string;
  facilityId: UUID;
  facilityName: string;
  medicineId: UUID;
  medicineName: string;
  usableStockBefore: Quantity;
  usableStockAfter: Quantity;
  usableStockDelta: number;
  forecastDailyDemandBefore: number;
  forecastDailyDemandAfter: number;
  forecastDailyDemandDelta: number;
  daysOfSupplyBefore: number | null;
  daysOfSupplyAfter: number | null;
  daysOfSupplyDelta: number | null;
  stockoutRiskBefore: StockoutRiskTier;
  stockoutRiskAfter: StockoutRiskTier;
  stockoutRiskChanged: boolean;
  projectedStockoutAtBefore: ISODateTime | null;
  projectedStockoutAtAfter: ISODateTime | null;
  daysUntilStockoutBefore: number | null;
  daysUntilStockoutAfter: number | null;
  daysUntilStockoutDelta: number | null;
  minimumProjectedStockBefore: number;
  minimumProjectedStockAfter: number;
  minimumProjectedStockDelta: number;
  potentiallyUnusedExpiryBefore: number;
  potentiallyUnusedExpiryAfter: number;
  potentiallyUnusedExpiryDelta: number;
  expiryExposureValueMinorBefore: number | null;
  expiryExposureValueMinorAfter: number | null;
  expiryExposureValueMinorDelta: number | null;
  eligibleDonorCountBefore: number;
  eligibleDonorCountAfter: number;
  eligibleDonorCountDelta: number;
  newlyIneligibleDonorIds: UUID[];
  newlyEligibleDonorIds: UUID[];
  transferableDonorQtyBefore: Quantity;
  transferableDonorQtyAfter: Quantity;
  transferableDonorQtyDelta: number;
  suggestedProcurementQtyBefore: Quantity;
  suggestedProcurementQtyAfter: Quantity;
  suggestedProcurementQtyDelta: number;
  estimatedProcurementCostMinorBefore: number | null;
  estimatedProcurementCostMinorAfter: number | null;
  estimatedProcurementCostMinorDelta: number | null;
}

export interface NetworkSimulationSummaryDelta {
  totalUsableStockDelta: number;
  totalQuarantinedStockDelta: number;
  totalConfirmedInboundDelta: number;
  stockedOutPairCountDelta: number;
  projectedStockoutPairCountDelta: number;
  safetyStockBreachPairCountDelta: number;
  totalPotentiallyUnusedExpiryUnitsDelta: number;
  totalExpiryExposureValueMinorDelta: number | null;
  totalEligibleDonorLinksDelta: number;
  totalTransferableDonorUnitsDelta: number;
  procurementOrdersRequiredCountDelta: number;
  totalSuggestedProcurementUnitsDelta: number;
  totalEstimatedProcurementCostMinorDelta: number | null;
}

export interface SimulationComparison {
  isSimulated: true;
  provenance: SimulationProvenance;
  label: typeof SIMULATION_RESULT_LABEL;
  networkDelta: NetworkSimulationSummaryDelta;
  itemDeltas: FacilityMedicineDelta[];
  impactedItemKeys: string[];
}

// ---------------------------------------------------------------------------
// Engine Request, Result, and Separate Storage Contracts
// ---------------------------------------------------------------------------

export interface SimulationRunRequest {
  /** Optional deterministic run ID; generated deterministically if omitted. */
  runId?: string;
  name: string;
  createdById?: UUID;
  /** Read-only production snapshot; cloned internally and never mutated. */
  baselineSnapshot: SimulationWorldSnapshot;
  /** One or more hypothetical scenarios to apply in sequence. */
  scenarios: readonly SimulationScenarioInput[];
}

export interface SimulationRunResult {
  runId: string;
  name: string;
  status: "COMPLETED";
  metadata: SimulationMetadata;
  scenarios: readonly SimulationScenarioInput[];
  appliedMutations: readonly AppliedScenarioMutation[];
  baseline: SimulationStateEvaluation;
  simulated: SimulationStateEvaluation;
  comparison: SimulationComparison;
  assumptions: readonly string[];
}

/**
 * Stored separately from results to keep simulation inputs immutable and auditable.
 */
export interface SimulationInputRecord {
  runId: string;
  name: string;
  scenarioTypes: readonly SimulationScenarioType[];
  createdById: UUID | null;
  createdAt: ISODateTime;
  isSimulated: true;
  provenance: SimulationProvenance;
  label: typeof SIMULATION_RESULT_LABEL;
  baselineSnapshot: SimulationWorldSnapshot;
  scenarios: readonly SimulationScenarioInput[];
}

/**
 * Stored separately from inputs.
 */
export interface SimulationResultRecord {
  runId: string;
  name: string;
  scenarioTypes: readonly SimulationScenarioType[];
  status: "COMPLETED";
  createdAt: ISODateTime;
  isSimulated: true;
  provenance: SimulationProvenance;
  label: typeof SIMULATION_RESULT_LABEL;
  result: SimulationRunResult;
}

/**
 * Isolated storage contract keeping simulation inputs and results in separate collections
 * and completely decoupled from operational inventory tables.
 */
export interface SimulationStore {
  saveInput(record: SimulationInputRecord): void;
  saveResult(record: SimulationResultRecord): void;
  getInput(runId: string): SimulationInputRecord | null;
  getResult(runId: string): SimulationResultRecord | null;
  listRunIds(): string[];
  listInputs(): SimulationInputRecord[];
  listResults(): SimulationResultRecord[];
}
