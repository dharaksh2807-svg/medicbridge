// Baseline DTOs from API_CONTRACTS.md with binding Phase 0C.2 amendments.
export type UUID = string;
export type ISODateTime = string;
export type Quantity = number; // integer base units unless medicine says otherwise

export type FacilityDTO = {
  id: UUID;
  code: string;
  name: string;
  type: string;
  status: string;
  latitude: number | null;
  longitude: number | null;
  address: string | null;
  storageCapabilities: string[];
  timezone?: string;
};

export type MedicineDTO = {
  id: UUID;
  canonicalCode: string;
  genericName: string;
  displayName: string;
  strength: string;
  dosageForm: string;
  unitOfMeasure: string;
  category: string;
  criticality: "CRITICAL" | "HIGH" | "NORMAL" | "LOW";
  storageRequirements: string[];
  active?: boolean;
};

export type InventoryPositionDTO = {
  facilityId: UUID;
  medicineId: UUID;
  physicalQuantity: Quantity;
  reservedQuantity: Quantity;
  quarantinedQuantity: Quantity;
  expiredQuantity: Quantity;
  usableAvailableQuantity: Quantity;
  inTransitInboundQuantity: Quantity;
  asOf: ISODateTime;
};

export type BatchDTO = {
  id: UUID;
  facilityId: UUID;
  medicineId: UUID;
  batchNumber: string;
  expiryDate: string;
  qualityStatus: string;
  physicalQuantity: Quantity;
  reservedQuantity: Quantity;
  quarantinedQuantity: Quantity;
  expiredQuantity: Quantity;
  usableAvailableQuantity: Quantity;
};

export type ForecastDTO = {
  facilityId: UUID;
  medicineId: UUID;
  method: "ROLLING_AVERAGE" | "EXPONENTIAL_SMOOTHING";
  averageDailyUsage: number;
  projectedStockoutAt: ISODateTime | null;
  daysOfSupply: number | null;
  safetyStockBreachAt: ISODateTime | null;
  horizonDays: number;
  dataQuality: "SUFFICIENT" | "LIMITED" | "INSUFFICIENT";
  assumptions: string[];
  reasonCodes: string[];
};

export type RouteDTO = {
  originFacilityId: UUID;
  destinationFacilityId: UUID;
  straightLineDistanceKm: number | null;
  roadDistanceKm: number | null;
  travelDurationMinutes: number | null;
  source: "OSRM" | "OTHER_PROVIDER" | "CACHE" | "SIMULATED" | "UNAVAILABLE";
  /** Original provider kind survives cache reads. Omission means unknown provenance. */
  originalSource?: "OSRM" | "OTHER_PROVIDER" | "SIMULATED" | null;
  retrievedAt: ISODateTime | null;
};

export type TransportEstimateDTO = {
  preparationMinutes: number;
  handlingMinutes: number;
  travelMinutes: number;
  receivingMinutes: number;
  totalEtaMinutes: number | null;
  expectedArrivalAt: ISODateTime | null;
  deliveryDeadlineAt: ISODateTime | null;
  deadlineMarginMinutes: number | null;
  feasibility: "ON_TIME" | "LATE" | "UNKNOWN";
};

export type CostEstimateDTO = {
  currency: string;
  fixedVehicleMinor: number;
  distanceCostMinor: number;
  handlingCostMinor: number;
  specialHandlingMinor: number;
  coldChainCostMinor: number;
  totalCostMinor: number | null;
  costPerUnitMinor: number | null;
  source: "CONFIGURED_SIMULATION" | "QUOTE" | "INCOMPLETE";
};

export type DonorCandidateDTO = {
  donorFacility: FacilityDTO;
  feasible: boolean;
  rejectionCodes: string[];
  transferableQuantity: Quantity;
  batchAllocations: Array<{
    batchId: UUID;
    quantity: Quantity;
    expiryDate: string;
  }>;
  route: RouteDTO;
  transport: TransportEstimateDTO;
  cost: CostEstimateDTO;
  rankScore: number | null;
  rankFactors: Record<string, number | string>;
};

export type RecommendationDTO = {
  id: UUID;
  recipientFacilityId: UUID;
  medicineId: UUID;
  requiredQuantity: Quantity;
  predictedStockoutAt: ISODateTime | null;
  priority: "CRITICAL_IMMINENT" | "HIGH" | "MODERATE" | "LOW";
  reasonCodes: string[];
  candidates: DonorCandidateDTO[];
  createdAt: ISODateTime;
};

export type TransferDTO = {
  id: UUID;
  code: string;
  donorFacilityId: UUID;
  recipientFacilityId: UUID;
  medicineId: UUID;
  status: import("./transfer-status").TransferStatus;
  proposedQuantity: Quantity;
  approvedQuantity: Quantity | null;
  dispatchedQuantity: Quantity | null;
  receivedQuantity: Quantity;
  requiredBy: ISODateTime | null;
  estimatedArrivalAt: ISODateTime | null;
};

export type ProcurementRecommendationDTO = {
  facilityId: UUID;
  medicineId: UUID;
  usableAvailableQuantity: Quantity;
  projectedDemandDuringLeadTime: Quantity;
  confirmedInboundQuantity: Quantity;
  safetyStockQuantity: Quantity;
  suggestedOrderQuantity: Quantity;
  supplierId: UUID | null;
  estimatedCostMinor: number | null;
  currency: string | null;
  reasonCodes: string[];
};

export type TransferLineBatchDTO = {
  id: UUID;
  transferId: UUID;
  donorBatchId: UUID;
  recipientBatchId: UUID | null;
  batchNumberSnapshot: string;
  batchExpirySnapshot: string;
  allocatedQuantity: Quantity;
  dispatchedQuantity: Quantity;
  receivedGoodQuantity: Quantity;
  receivedDamagedQuantity: Quantity;
  discrepancyQuantity: Quantity;
};
export type LedgerEntryDTO = {
  id: UUID;
  batchId: UUID;
  medicineId: UUID;
  eventType: string;
  physicalDelta: number;
  reservedDelta: number;
  quarantinedDelta: number;
  expiredDelta: number;
  reason: string;
  referenceType: string;
  referenceId: string;
  actorUserId: UUID;
  createdAt: ISODateTime;
};
