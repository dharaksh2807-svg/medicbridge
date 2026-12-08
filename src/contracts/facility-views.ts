import type {
  BatchDTO,
  CostEstimateDTO,
  FacilityDTO,
  ForecastDTO,
  InventoryPositionDTO,
  LedgerEntryDTO,
  MedicineDTO,
  ProcurementRecommendationDTO,
  RouteDTO,
  TransferDTO,
} from "@/contracts/dto";
import type {
  CanonicalRoleCode,
  CanonicalTransferStatus,
  DataProvenance,
  ForecastDataQuality,
  ForecastHorizonDays,
  MedicineCriticality,
  SemanticTone,
  ShellFacilitySummary,
  UrgencyTier,
} from "@/contracts/display";

export type {
  BatchDTO,
  CanonicalRoleCode,
  CanonicalTransferStatus,
  CostEstimateDTO,
  DataProvenance,
  FacilityDTO,
  ForecastDataQuality,
  ForecastDTO,
  ForecastHorizonDays,
  InventoryPositionDTO,
  LedgerEntryDTO,
  MedicineCriticality,
  MedicineDTO,
  ProcurementRecommendationDTO,
  RouteDTO,
  SemanticTone,
  ShellFacilitySummary,
  TransferDTO,
  UrgencyTier,
};

export type FacilityHealthStatus =
  "CRITICAL" | "AT_RISK" | "SURPLUS" | "HEALTHY";

export interface FacilityCorridorSummary {
  partnerCode: string;
  partnerName: string;
  direction: "INBOUND_DONOR" | "OUTBOUND_RECIPIENT";
  straightLineDistanceKm: number;
  roadDistanceKm: number;
  etaMinutes: number;
  source: RouteDTO["source"];
  supportsColdChain: boolean;
}

export interface FacilityMedicineStockRow {
  medicine: MedicineDTO;
  position: InventoryPositionDTO;
  safetyStockQuantity: number;
  averageDailyUsage: number;
  daysOfSupply: number | null;
  dataQuality: ForecastDataQuality;
  projectedStockoutAt: string | null;
  safetyStockBreachAt: string | null;
  openProposedQuantity: number;
  urgencyTier: UrgencyTier;
  surplusAvailableQuantity: number;
  expiringSoonQuantity: number;
  stockStatus: "SHORTAGE" | "EXPIRY_RISK" | "SURPLUS" | "HEALTHY";
  batches: BatchDTO[];
}

export interface FacilityShortageAlert {
  id: string;
  facilityCode: string;
  medicine: MedicineDTO;
  usableAvailableQuantity: number;
  safetyStockQuantity: number;
  confirmedInboundQuantity: number;
  openProposedQuantity: number;
  averageDailyUsage: number;
  daysOfSupply: number | null;
  projectedStockoutAt: string | null;
  safetyStockBreachAt: string | null;
  recipientNeedQuantity: number;
  urgencyTier: UrgencyTier;
  dataQuality: ForecastDataQuality;
  reasonCodes: string[];
  recommendedPath: "REDISTRIBUTE" | "PROCURE" | "REVIEW";
  recommendedSummary: string;
  donorCandidateCode?: string;
  donorCandidateName?: string;
  estimatedEtaMinutes?: number | null;
  estimatedCostMinor?: number | null;
  provenance: DataProvenance;
}

export interface FacilityExpiryAlert {
  id: string;
  facilityCode: string;
  batch: BatchDTO;
  medicine: MedicineDTO;
  daysToExpiry: number;
  fefoRank: number;
  projectedLocalConsumption: number;
  potentiallyUnusedQuantity: number;
  exposureStatus: "EXPIRED" | "IMMINENT" | "NEAR_TERM" | "WATCH";
  recommendedAction:
    | "QUARANTINE_OR_WRITEOFF"
    | "REDISTRIBUTE_SURPLUS"
    | "PRIORITIZE_FEFO"
    | "MONITOR";
  provenance: DataProvenance;
}

export interface DailyConsumptionPoint {
  date: string;
  label: string;
  quantity: number | null;
  baselineAdu: number;
  isMissing?: boolean;
  isSurge?: boolean;
}

export interface FacilityConsumptionSeries {
  medicineId: string;
  medicineCode: string;
  medicineName: string;
  unitOfMeasure: string;
  method: ForecastDTO["method"];
  averageDailyUsage: number;
  baselineAdu: number;
  surgeRatio: number | null;
  dataQuality: ForecastDataQuality;
  notes: string;
  points: DailyConsumptionPoint[];
}

export interface FacilityTransferRow {
  transfer: TransferDTO;
  direction: "INCOMING" | "OUTGOING";
  donorFacilityCode: string;
  donorFacilityName: string;
  recipientFacilityCode: string;
  recipientFacilityName: string;
  medicineCode: string;
  medicineName: string;
  unitOfMeasure: string;
  priority: UrgencyTier;
  reservationExpiresAt: string | null;
  roadDistanceKm: number | null;
  estimatedCostMinor: number | null;
  currency: string;
  routeSource: RouteDTO["source"];
  provenance: DataProvenance;
}

export interface FacilityDirectoryRecord {
  facility: FacilityDTO;
  region: string;
  timezone: string;
  healthStatus: FacilityHealthStatus;
  healthScore: number;
  storageUtilizationPct: number;
  stockedMedicineCount: number;
  totalPhysicalUnits: number;
  totalUsableUnits: number;
  criticalShortageCount: number;
  highShortageCount: number;
  expiringBatchCount: number;
  expiredBatchCount: number;
  surplusSkuCount: number;
  surplusTotalUnits: number;
  pendingIncomingCount: number;
  pendingOutgoingCount: number;
  minDaysOfSupply: number | null;
  hasColdChain: boolean;
  isInUserScope: boolean;
  corridors: FacilityCorridorSummary[];
  metricsState?: "authoritative" | "loading" | "unavailable" | "restricted";
  surplusMetricsAvailable?: boolean;
}

export interface FacilityOperationalDetail {
  summary: FacilityDirectoryRecord;
  stockSummary: FacilityMedicineStockRow[];
  activeShortages: FacilityShortageAlert[];
  expiryAlerts: FacilityExpiryAlert[];
  consumptionSeries: FacilityConsumptionSeries[];
  transfers: FacilityTransferRow[];
  recentLedger: LedgerEntryDTO[];
}

export interface PrincipalViewScope {
  roles: CanonicalRoleCode[];
  facilityIds: string[];
  globalScope: boolean;
}

export type FacilityDetailTab =
  "overview" | "stock" | "shortages" | "expiry" | "consumption" | "transfers";
