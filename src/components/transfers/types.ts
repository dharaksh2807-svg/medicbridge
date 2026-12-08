import type {
  FacilityDTO,
  MedicineDTO,
  TransferDTO,
  TransferLineBatchDTO,
} from "@/contracts/dto";
import type { TransferStatus } from "@/contracts/transfers";
import type {
  CanonicalRoleCode,
  RouteSource,
  SemanticTone,
  UrgencyTier,
} from "@/components/shared/types";
import type { RedistributionRecommendationRecord } from "@/components/redistribution/types";

export interface TransferActorScope {
  userId: string;
  roles: CanonicalRoleCode[];
  facilityIds: string[];
  isAdmin: boolean;
  scenarioAsOf: string;
}

export interface TransferEventView {
  id: string;
  transferId: string;
  fromStatus: TransferStatus | null;
  toStatus: TransferStatus;
  actorUserId: string;
  actorName?: string | null;
  actorRoleLabel?: string | null;
  note: string | null;
  metadata: Record<string, unknown> | null;
  idempotencyKey: string;
  createdAt: string;
}

export interface TransferRouteSnapshotView {
  straightLineDistanceKm: number | null;
  roadDistanceKm: number | null;
  travelDurationMinutes: number | null;
  source: RouteSource;
  originalSource?: "OSRM" | "OTHER_PROVIDER" | "SIMULATED" | null;
  retrievedAt: string | null;
  syntheticLabel?: string | null;
}

export interface TransferCostSnapshotView {
  currency: string;
  fixedVehicleMinor: number | null;
  distanceCostMinor: number | null;
  handlingCostMinor: number | null;
  specialHandlingMinor: number | null;
  coldChainCostMinor: number | null;
  totalCostMinor: number | null;
  costPerUnitMinor: number | null;
  source: "CONFIGURED_SIMULATION" | "QUOTE" | "INCOMPLETE" | string;
  syntheticLabel?: string | null;
}

export interface TransferRecommendationSummary {
  id: string;
  code?: string | null;
  priority?: UrgencyTier | null;
  requiredQuantity?: number | null;
  predictedStockoutAt?: string | null;
  reasonCodes: string[];
  explanationText?: string | null;
  explanationProvider?: string | null;
  donorTransferableQuantity?: number | null;
  candidateCount?: number | null;
  expectedArrivalAt?: string | null;
  deliveryDeadlineAt?: string | null;
  deadlineMarginMinutes?: number | null;
}

export interface TransferRecordView {
  transfer: TransferDTO;
  priority: UrgencyTier;
  version: number;
  createdAt: string;
  updatedAt: string;
  approvedAt: string | null;
  reservationExpiresAt: string | null;
  recommendationId: string | null;
  requestedById: string;
  approvedById: string | null;
  dispatchedById: string | null;
  receivedById: string | null;
  requestedByName?: string | null;
  approvedByName?: string | null;
  dispatchedByName?: string | null;
  receivedByName?: string | null;
  donorFacility: FacilityDTO;
  recipientFacility: FacilityDTO;
  medicine: MedicineDTO;
  lineBatches: TransferLineBatchDTO[];
  events: TransferEventView[];
  routeSnapshot: TransferRouteSnapshotView | null;
  costSnapshot: TransferCostSnapshotView | null;
  recommendationSummary: TransferRecommendationSummary | null;
  rejectionReason: string | null;
}

export interface TransferListPayload {
  transfers: TransferRecordView[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
  };
  asOf: string;
  currency: string;
  dataSource: "api";
}

export interface TransferDetailPayload {
  transfer: TransferRecordView;
  recommendationDetail?: RedistributionRecommendationRecord | null;
  asOf: string;
  dataSource: "api";
}

export interface TransferActionPermissions {
  canSubmit: boolean;
  canApprove: boolean;
  canReject: boolean;
  canDispatch: boolean;
  canReceive: boolean;
  canCancel: boolean;
  canCloseException: boolean;
  isRequester: boolean;
  isReservationExpired: boolean;
  reasons: {
    submit: string;
    approve: string;
    reject: string;
    dispatch: string;
    receive: string;
    cancel: string;
    closeException: string;
  };
}

export interface TransferAxisStatusMeta {
  label: string;
  tone: SemanticTone;
  detail: string;
  isExpired?: boolean;
}

export interface TransferReceiptStatusMeta extends TransferAxisStatusMeta {
  receivedGoodQuantity: number;
  receivedDamagedQuantity: number;
  discrepancyQuantity: number;
  dispatchedOrApprovedQuantity: number;
  remainingUnreceivedQuantity: number;
  isPartialDelivery: boolean;
}

export type TransferQueueTab =
  | "ALL"
  | "PENDING_APPROVAL"
  | "RESERVED"
  | "IN_TRANSIT"
  | "PARTIALLY_RECEIVED"
  | "COMPLETED"
  | "CLOSED_OR_REJECTED";

export type ApprovalQueueTab =
  | "PENDING_APPROVAL"
  | "PROPOSED"
  | "DECISION_HISTORY"
  | "REJECTED";

export type FacilityScopeRoleFilter = "ALL" | "DONOR" | "RECIPIENT";

export interface TransferFilterState {
  tab: TransferQueueTab;
  priority: UrgencyTier | "ALL";
  facilityId: string | null;
  facilityRole: FacilityScopeRoleFilter;
  searchQuery: string;
}

export type {
  FacilityDTO,
  MedicineDTO,
  TransferDTO,
  TransferLineBatchDTO,
  TransferStatus,
  UrgencyTier,
};
