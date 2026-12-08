import type {
  FacilityDTO,
  MedicineDTO,
  ProcurementRecommendationDTO,
} from "@/contracts/dto";
import type { PurchaseOrderDTO, SupplierDTO } from "@/contracts/core";
import type {
  CanonicalRoleCode,
  DataProvenance,
  ForecastDataQuality,
  MedicineCriticality,
} from "@/components/shared/types";

export interface ProcurementActorScope {
  userId: string;
  roles: CanonicalRoleCode[];
  facilityIds: string[];
  isAdmin: boolean;
  scenarioAsOf: string;
}

export type ProcurementOrderStage =
  | "PROPOSED"
  | "APPROVED"
  | "DISPATCHED"
  | "RECEIVED";

export type ProcurementRecommendationReviewStatus =
  | "RECOMMENDED"
  | "DRAFTED"
  | "SUBMITTED"
  | "ORDERED"
  | "DISMISSED";

export interface InboundOrderReference {
  id: string;
  referenceCode: string;
  status: "APPROVED" | "ORDERED";
  quantityRemaining: number;
  expectedArrivalAt: string | null;
  supplierName: string;
}

export interface InboundTransferReference {
  id: string;
  referenceCode: string;
  status: "RESERVED" | "DISPATCHED" | "IN_TRANSIT" | "PARTIALLY_RECEIVED";
  quantityRemaining: number;
  expectedArrivalAt: string | null;
  originLabel: string;
}

export interface UnconfirmedPipelineReference {
  id: string;
  referenceCode: string;
  sourceType: "TRANSFER" | "PURCHASE_ORDER";
  status: "PROPOSED" | "PENDING_APPROVAL" | "DRAFT" | "SUBMITTED";
  quantity: number;
  note: string;
}

export interface SupplierOfferOption {
  supplierId: string;
  supplierCode: string;
  supplierName: string;
  tier?: string;
  status: string;
  leadTimeDays: number;
  minimumOrderQuantity: number;
  packSize: number;
  unitCostMinor: number;
  currency: "INR" | string;
  isRecommendedDefault?: boolean;
}

export interface ProcurementExplanationView {
  provider: "DETERMINISTIC_TEMPLATE" | "AI_GROUNDED" | "UNAVAILABLE";
  text: string;
  facts: Record<string, string | number | boolean | null>;
  generatedAt: string;
}

export interface ProcurementRejectionRecord {
  category: string;
  reason: string;
  rejectedAt: string;
  rejectedByUserId: string;
}

/**
 * Wraps the canonical `ProcurementRecommendationDTO` without modifying shared
 * contracts, pairing backend calculation values with operational display metadata.
 */
export interface ProcurementRecommendationRecord {
  id: string;
  code: string;
  facility: FacilityDTO;
  medicine: MedicineDTO;
  recommendation: ProcurementRecommendationDTO;
  averageDailyUsage: number | null;
  dataQuality: ForecastDataQuality;
  daysOfSupply: number | null;
  projectedStockAtLeadTime: number | null;
  projectedStockoutAt: string | null;
  safetyStockBreachAt: string | null;
  suggestedProcurementDate: string | null;
  targetStockQuantity: number | null;
  netNeedQuantity: number | null;
  confirmedIncomingOrdersQuantity: number;
  approvedIncomingTransfersQuantity: number;
  confirmedIncomingOrders: InboundOrderReference[];
  approvedIncomingTransfers: InboundTransferReference[];
  unapprovedTransfersQuantity: number;
  unapprovedTransfers: UnconfirmedPipelineReference[];
  unapprovedOrdersQuantity: number;
  unapprovedOrders: UnconfirmedPipelineReference[];
  supplierLeadTimeDays: number | null;
  supplierOptions: SupplierOfferOption[];
  reviewStatus: ProcurementRecommendationReviewStatus;
  linkedPurchaseOrderId?: string | null;
  rejectionNote?: ProcurementRejectionRecord;
  explanation: ProcurementExplanationView;
  asOf: string;
  provenance: DataProvenance;
  dataSource: "api" | "mock_preview";
}

export interface ProcurementRecommendationsPayload {
  asOf: string;
  currency: string;
  recommendations: ProcurementRecommendationRecord[];
  dataSource: "api" | "mock_preview";
  endpointStatusNote?: string;
}

export interface PurchaseOrderLineView {
  id: string;
  medicineId: string;
  medicine: MedicineDTO | null;
  quantityOrdered: number;
  quantityReceived: number;
  remainingQuantity: number;
  unitCostMinor: number;
  packSizeSnapshot: number;
  lineSubtotalMinor: number;
}

export interface PurchaseOrderViewRecord {
  order: PurchaseOrderDTO;
  code: string;
  stage: ProcurementOrderStage;
  isConfirmedInbound: boolean;
  facility: FacilityDTO | null;
  supplier: SupplierDTO | null;
  totalOrdered: number;
  totalReceived: number;
  totalRemaining: number;
  lines: PurchaseOrderLineView[];
}

export interface ProcurementFilterState {
  facilityId: string | null;
  medicineId: string | null;
  reasonCode: string | "ALL";
  reviewStatus: ProcurementRecommendationReviewStatus | "ALL";
  criticality: MedicineCriticality | "ALL";
  searchQuery: string;
}

export interface PurchaseOrderFilterState {
  facilityId: string | null;
  stage: ProcurementOrderStage | "ALL";
  rawStatus: PurchaseOrderDTO["status"] | "ALL";
  supplierId: string | null;
  searchQuery: string;
}

export interface ProcurementDetailResolution {
  kind: "purchase_order" | "recommendation";
  purchaseOrder?: PurchaseOrderViewRecord;
  recommendation?: ProcurementRecommendationRecord;
  relatedStockContext?: {
    usableAvailableQuantity: number;
    safetyStockQuantity: number;
    averageDailyUsage: number | null;
    dataQuality: ForecastDataQuality;
    projectedStockoutAt: string | null;
    confirmedIncomingOrdersQuantity: number;
    approvedIncomingTransfersQuantity: number;
    unapprovedTransfersQuantity: number;
    unapprovedOrdersQuantity: number;
    unapprovedItems: UnconfirmedPipelineReference[];
  } | null;
  asOf: string;
  dataSource: "api" | "mock_preview";
  endpointStatusNote?: string;
}

export type {
  FacilityDTO,
  MedicineDTO,
  ProcurementRecommendationDTO,
  PurchaseOrderDTO,
  SupplierDTO,
};
