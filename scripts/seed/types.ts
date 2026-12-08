export type RoleCode =
  | "PLATFORM_ADMIN"
  | "FACILITY_MANAGER"
  | "INVENTORY_OFFICER"
  | "LOGISTICS_COORDINATOR"
  | "PROCUREMENT_OFFICER"
  | "AUDITOR";

export type Criticality = "CRITICAL" | "HIGH" | "NORMAL" | "LOW";

export type UrgencyTier = "CRITICAL_IMMINENT" | "HIGH" | "MODERATE" | "LOW";

export type TransferStatus =
  | "PROPOSED"
  | "PENDING_APPROVAL"
  | "RESERVED"
  | "DISPATCHED"
  | "IN_TRANSIT"
  | "PARTIALLY_RECEIVED"
  | "COMPLETED"
  | "REJECTED"
  | "CANCELLED"
  | "EXCEPTION";

export type PurchaseOrderStatus =
  | "DRAFT"
  | "SUBMITTED"
  | "APPROVED"
  | "ORDERED"
  | "RECEIVED";

export type LedgerEventType =
  | "RECEIPT"
  | "CONSUMPTION"
  | "ADJUSTMENT_IN"
  | "ADJUSTMENT_OUT"
  | "RESERVE"
  | "RELEASE_RESERVATION"
  | "QUARANTINE"
  | "RELEASE_QUARANTINE"
  | "EXPIRE"
  | "DISPATCH"
  | "TRANSFER_RECEIPT"
  | "WRITE_OFF";

export type JsonValue =
  | string
  | number
  | boolean
  | { [key: string]: JsonValue }
  | JsonValue[];

export type JsonObject = { [key: string]: JsonValue };

export type SeedRole = {
  id: string;
  code: RoleCode;
  name: string;
};

export type SeedUser = {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
};

export type SeedUserRole = {
  id: string;
  userId: string;
  roleId: string;
};

export type SeedFacilityMembership = {
  id: string;
  active: boolean;
  userId: string;
  facilityId: string;
};

export type SeedFacility = {
  id: string;
  code: string;
  name: string;
  type: string;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  timezone: string;
  status: string;
  storageCapabilities: string[];
  createdAt: Date;
  updatedAt: Date;
};

export type SeedMedicine = {
  id: string;
  canonicalCode: string;
  genericName: string;
  displayName: string;
  strength: string;
  dosageForm: string;
  unitOfMeasure: string;
  category: string;
  configuredCriticality: Criticality;
  storageRequirements: string[];
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
};

export type SeedSupplier = {
  id: string;
  code: string;
  name: string;
  leadTimeDays: number;
  minimumOrderQuantity: number;
  packSize: number;
  status: string;
  contactMetadata: JsonObject;
};

export type SeedSupplierMedicine = {
  id: string;
  supplierId: string;
  medicineId: string;
  leadTimeDays: number;
  minimumOrderQuantity: number;
  packSize: number;
  unitCostMinor: number;
  currency: string;
};

export type SeedTransportPricingProfile = {
  id: string;
  name: string;
  currency: string;
  fixedVehicleMinor: number;
  ratePerKmMinor: number;
  handlingCostMinor: number;
  specialHandlingMinor: number;
  coldChainCostMinor: number;
  supportsColdChain: boolean;
  maxUnitsPerTrip: number;
  maxColdChainTransitMinutes: number | null;
  source: string;
};

export type SeedRouteCache = {
  id: string;
  provider: string;
  distanceMeters: number;
  durationSeconds: number;
  retrievedAt: Date;
  expiresAt: Date;
  routeGeometry: JsonObject;
  originFacilityId: string;
  destinationFacilityId: string;
};

export type SeedMedicineBatch = {
  id: string;
  batchNumber: string;
  expiryDate: Date;
  receivedAt: Date;
  qualityStatus: string;
  storageStatus: string;
  physicalQuantity: number;
  reservedQuantity: number;
  quarantinedQuantity: number;
  expiredQuantity: number;
  version: number;
  createdAt: Date;
  updatedAt: Date;
  facilityId: string;
  medicineId: string;
};

export type SeedInventoryLedgerEntry = {
  id: string;
  eventType: LedgerEventType;
  physicalDelta: number;
  reservedDelta: number;
  quarantinedDelta: number;
  expiredDelta: number;
  referenceType: string;
  referenceId: string;
  reason: string;
  idempotencyKey: string;
  createdAt: Date;
  facilityId: string;
  medicineId: string;
  batchId: string;
  actorUserId: string;
};

export type SeedConsumptionRecord = {
  id: string;
  consumedOn: Date;
  quantity: number;
  source: string;
  confidence: number | null;
  createdAt: Date;
  facilityId: string;
  medicineId: string;
};

export type SeedStockPolicy = {
  id: string;
  safetyStockQuantity: number;
  reviewPeriodDays: number;
  forecastHorizonDays: number;
  donorReviewPeriodDays: number;
  criticalityOverride: Criticality | null;
  minRemainingShelfLifeDays: number | null;
  deliverySafetyBufferMinutes: number;
  serviceDependencyScore: number;
  updatedAt: Date;
  facilityId: string;
  medicineId: string;
};

export type SeedPurchaseOrder = {
  id: string;
  status: PurchaseOrderStatus;
  orderedAt: Date | null;
  expectedDeliveryAt: Date | null;
  currency: string;
  subtotalMinor: number;
  createdAt: Date;
  updatedAt: Date;
  facilityId: string;
  supplierId: string;
  createdById: string;
  approvedById: string | null;
};

export type SeedPurchaseOrderLine = {
  id: string;
  quantityOrdered: number;
  quantityReceived: number;
  unitCostMinor: number;
  packSizeSnapshot: number;
  purchaseOrderId: string;
  medicineId: string;
};

export type SeedTransfer = {
  id: string;
  code: string;
  status: TransferStatus;
  proposedQuantity: number;
  approvedQuantity: number | null;
  dispatchedQuantity: number | null;
  receivedQuantity: number;
  requiredBy: Date | null;
  estimatedArrivalAt: Date | null;
  approvedAt: Date | null;
  reservationExpiresAt: Date | null;
  routeSnapshot: JsonObject | undefined;
  costSnapshot: JsonObject | undefined;
  priority: UrgencyTier;
  version: number;
  createdAt: Date;
  updatedAt: Date;
  donorFacilityId: string;
  recipientFacilityId: string;
  medicineId: string;
  recommendationId: string | null;
  requestedById: string;
  approvedById: string | null;
  dispatchedById: string | null;
  receivedById: string | null;
};

export type SeedTransferLineBatch = {
  id: string;
  batchNumberSnapshot: string;
  batchExpirySnapshot: Date;
  allocatedQuantity: number;
  dispatchedQuantity: number;
  receivedGoodQuantity: number;
  receivedDamagedQuantity: number;
  discrepancyQuantity: number;
  transferId: string;
  donorBatchId: string;
  recipientBatchId: string | null;
};

export type SeedTransferEvent = {
  id: string;
  fromStatus: TransferStatus | null;
  toStatus: TransferStatus;
  note: string | null;
  metadata: JsonObject | undefined;
  idempotencyKey: string;
  createdAt: Date;
  transferId: string;
  actorUserId: string;
};

export type SeedRecommendation = {
  id: string;
  status: string;
  predictedStockoutAt: Date | null;
  requiredQuantity: number;
  priorityScore: number;
  reasonCodes: string[];
  inputSnapshot: JsonObject;
  createdAt: Date;
  expiresAt: Date | null;
  facilityId: string;
  medicineId: string;
};

export type SeedRecommendationCandidate = {
  id: string;
  feasible: boolean;
  rejectionCodes: string[];
  transferableQuantity: number;
  geographicDistanceKm: number | null;
  roadDistanceKm: number | null;
  etaMinutes: number | null;
  deadlineMarginMinutes: number | null;
  estimatedCostMinor: number | null;
  currency: string | null;
  rankScore: number | null;
  routeSource: string | null;
  calculationSnapshot: JsonObject;
  recommendationId: string;
  donorFacilityId: string;
};

export type SeedSimulationRun = {
  id: string;
  name: string;
  scenarioType: string;
  inputSnapshot: JsonObject;
  outputSnapshot: JsonObject;
  status: string;
  createdAt: Date;
  createdById: string;
};

export type SeedDecisionExplanation = {
  id: string;
  provider: string;
  text: string;
  facts: JsonObject;
  createdAt: Date;
  recommendationId: string | null;
  transferId: string | null;
};

export type SeedAuditEvent = {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  reason: string;
  metadata: JsonObject | undefined;
  requestId: string;
  createdAt: Date;
  actorUserId: string | null;
  facilityId: string | null;
};

export type SeedIdempotencyRecord = {
  key: string;
  action: string;
  entityType: string;
  entityId: string;
  requestHash: string;
  createdAt: Date;
};

export type SyntheticDataset = {
  scenarioAsOf: string;
  seedVersion: string;
  syntheticLabel: string;
  roles: SeedRole[];
  facilities: SeedFacility[];
  users: SeedUser[];
  userRoles: SeedUserRole[];
  facilityMemberships: SeedFacilityMembership[];
  medicines: SeedMedicine[];
  suppliers: SeedSupplier[];
  supplierMedicines: SeedSupplierMedicine[];
  transportPricingProfiles: SeedTransportPricingProfile[];
  routeCache: SeedRouteCache[];
  stockPolicies: SeedStockPolicy[];
  medicineBatches: SeedMedicineBatch[];
  inventoryLedgerEntries: SeedInventoryLedgerEntry[];
  consumptionRecords: SeedConsumptionRecord[];
  purchaseOrders: SeedPurchaseOrder[];
  purchaseOrderLines: SeedPurchaseOrderLine[];
  recommendations: SeedRecommendation[];
  recommendationCandidates: SeedRecommendationCandidate[];
  transfers: SeedTransfer[];
  transferLineBatches: SeedTransferLineBatch[];
  transferEvents: SeedTransferEvent[];
  simulationRuns: SeedSimulationRun[];
  decisionExplanations: SeedDecisionExplanation[];
  auditEvents: SeedAuditEvent[];
};
