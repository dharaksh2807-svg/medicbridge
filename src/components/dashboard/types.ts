import type { ProcurementRecommendationDTO } from "@/contracts/dto";
import type {
  CanonicalRoleCode,
  CanonicalTransferStatus,
  DataProvenance,
  ForecastHorizonDays,
  MedicineCriticality,
  UrgencyTier,
} from "@/components/shared/types";
import type {
  FacilityDirectoryRecord,
  FacilityTransferRow,
} from "@/components/facilities/types";

export interface DashboardAssignedFacility {
  id: string;
  code: string;
  name: string;
}

export interface DashboardKpiSummary {
  totalFacilities: number;
  totalMedicines: number;
  trackedBatches: number;
  criticalShortageCount: number;
  highShortageCount: number;
  expiryRiskCount: number;
  expiredBatchCount: number;
  pendingTransferCount: number;
  awaitingApprovalTransferCount: number;
  inTransitTransferCount: number;
  procurementAlertCount: number;
}

export interface StockoutTrendPoint {
  dayOffset: number;
  date: string;
  label: string;
  criticalShortages: number;
  safetyBreaches: number;
  coveredByInbound: number;
}

export interface ExpiryDistributionBucket {
  id: "EXPIRED" | "IMMINENT_15" | "NEAR_30" | "WATCH_90" | "LONG_DATED";
  label: string;
  shortLabel: string;
  batchCount: number;
  unitCount: number;
  potentiallyUnusedUnits: number;
  colorHex: string;
  provenance: DataProvenance;
}

export interface ProcurementAlertItem {
  id: string;
  facilityId: string;
  facilityCode: string;
  facilityName: string;
  medicineCode: string;
  medicineName: string;
  criticality: MedicineCriticality;
  triggerReason:
    | "REPLENISHMENT_NEEDED"
    | "UNCOVERED_SURGE_GAP"
    | "DRAFT_PO_EXCLUDED"
    | "SUBMITTED_PO_PENDING"
    | "DEADLINE_BREACH_RISK";
  recommendation: ProcurementRecommendationDTO;
  summary: string;
  provenance: DataProvenance;
}

export type ActivityCategory =
  "INVENTORY" | "TRANSFER" | "PROCUREMENT" | "ALERT";

export interface DashboardActivityItem {
  id: string;
  category: ActivityCategory;
  facilityId: string;
  facilityCode: string;
  title: string;
  detail: string;
  actorLabel: string;
  timestampLabel: string;
  isoTimestamp: string;
  transferStatus?: CanonicalTransferStatus;
  urgency?: UrgencyTier;
  provenance: DataProvenance;
}

export interface DashboardDatasetSnapshot {
  unavailableCalculationCount?: number;
  kpis: DashboardKpiSummary;
  facilityHealth: Array<
    Omit<
      FacilityDirectoryRecord,
      | "healthScore"
      | "storageUtilizationPct"
      | "surplusSkuCount"
      | "surplusTotalUnits"
    > & {
      healthScore: number | null;
      storageUtilizationPct: number | null;
      surplusSkuCount: number | null;
      surplusTotalUnits: number | null;
      hasSufficientDemandData?: boolean;
    }
  >;
  stockoutTrend: StockoutTrendPoint[];
  expiryDistribution: ExpiryDistributionBucket[];
  procurementAlerts: ProcurementAlertItem[];
  activeTransfers: FacilityTransferRow[];
  recentActivity: DashboardActivityItem[];
  topCriticalHighlights: Array<{
    facilityId: string;
    facilityCode: string;
    medicineCode: string;
    medicineName: string;
    daysOfSupply: number;
  }>;
}

export interface DashboardFilterParams {
  globalScope: boolean;
  assignedFacilityIds: string[];
  selectedFacilityId: string | null;
  horizonDays: ForecastHorizonDays;
  criticality: "ALL" | MedicineCriticality;
  roles: CanonicalRoleCode[];
}
