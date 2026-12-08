/**
 * MediBridge — Phase 4D: Procurement Recommendation Engine Types.
 *
 * Pure deterministic domain types consuming approved shared DTOs from
 * `@/contracts/dto` and `@/contracts/transfers` without accessing Prisma
 * or modifying any shared contract or API route.
 */

import type {
  ForecastDTO,
  InventoryPositionDTO,
  ISODateTime,
  ProcurementRecommendationDTO,
  Quantity,
  UUID,
} from "@/contracts/dto";
import type { TransferStatus } from "@/contracts/transfers";
import type {
  AverageDailyUsageResult,
  DailyConsumptionObservation,
  DataProvenance,
  ForecastDataQuality,
  ForecastDataQualityResult,
  ForecastingClock,
  ForecastMethod,
  ISODate,
} from "@/domain/forecasting";

export type PurchaseOrderStatus =
  | "DRAFT"
  | "SUBMITTED"
  | "APPROVED"
  | "ORDERED"
  | "RECEIVED";

export type SupplierSelectionStrategy = "LOWEST_COST" | "FASTEST_LEAD_TIME";

export type CostProvenance = "SIMULATED" | "QUOTED" | "VERIFIED" | "INCOMPLETE";

export type ProcurementStatus =
  | "ORDER_RECOMMENDED"
  | "NO_ORDER_NEEDED"
  | "REVIEW_REQUIRED"
  | "SUPPLIER_UNAVAILABLE";

export type ProcurementReasonCategory =
  | "DEMAND"
  | "INVENTORY"
  | "SUPPLY"
  | "SUPPLIER"
  | "ORDER_SIZING"
  | "COST"
  | "DATA_QUALITY";

export type ProcurementReasonSeverity = "INFO" | "WARNING" | "CRITICAL";

export type ProcurementReasonCodeId =
  | "ORDER_RECOMMENDED_BELOW_TARGET"
  | "SUFFICIENT_STOCK_NO_ORDER"
  | "CURRENTLY_STOCKED_OUT"
  | "PROJECTED_STOCKOUT_BEFORE_DELIVERY"
  | "PROJECTED_SAFETY_STOCK_BREACH_BEFORE_DELIVERY"
  | "CONFIRMED_PO_SUPPLY_ACCOUNTED"
  | "APPROVED_INCOMING_TRANSFER_ACCOUNTED"
  | "UNAPPROVED_TRANSFERS_EXCLUDED"
  | "UNCONFIRMED_PURCHASE_ORDERS_EXCLUDED"
  | "OVERDUE_UNRECEIVED_SUPPLY_EXCLUDED"
  | "CONFIRMED_SUPPLY_MISSING_ETA"
  | "DUPLICATE_SUPPLY_DEDUPLICATED"
  | "OUTGOING_TRANSFER_ALREADY_REFLECTED_IN_USABLE"
  | "MOQ_CONSTRAINT_APPLIED"
  | "PACK_SIZE_ROUNDING_APPLIED"
  | "NO_AVAILABLE_SUPPLIER"
  | "SUPPLIER_INACTIVE_OR_INCOMPATIBLE"
  | "SUPPLIER_LEAD_TIME_MISSING"
  | "SUPPLIER_COST_DATA_MISSING"
  | "ZERO_DEMAND_HISTORY"
  | "SAFETY_STOCK_BELOW_THRESHOLD_WITH_ZERO_DEMAND"
  | "LIMITED_FORECAST_HISTORY"
  | "INSUFFICIENT_FORECAST_HISTORY";

export type StructuredProcurementReason = {
  code: ProcurementReasonCodeId;
  category: ProcurementReasonCategory;
  severity: ProcurementReasonSeverity;
  summary: string;
  metrics: Readonly<Record<string, number | string | boolean | null>>;
};

/**
 * Supplier medicine offer corresponding to `Supplier` + `SupplierMedicine` in schema.
 * Nullable fields allow explicit handling of missing lead times or incomplete pricing.
 */
export type SupplierMedicineOffer = {
  supplierId: UUID;
  supplierCode?: string;
  supplierName?: string;
  medicineId: UUID;
  /** Supplier status; only "ACTIVE" suppliers are eligible. */
  supplierStatus: string;
  /** Whether this specific medicine offer is currently available. Defaults to true. */
  isAvailable?: boolean;
  /** Supplier lead time in days. Null/undefined triggers fallback + SUPPLIER_LEAD_TIME_MISSING. */
  leadTimeDays: number | null;
  /** Minimum order quantity in base units. Defaults to 1 if omitted/null. */
  minimumOrderQuantity: number | null;
  /** Pack size in base units (order must be an exact multiple). Defaults to 1 if omitted/null. */
  packSize: number | null;
  /** Unit cost in integer minor units (e.g. paise for INR). Null marks cost INCOMPLETE. */
  unitCostMinor: number | null;
  /** 3-letter ISO currency code (e.g. "INR"). Null marks cost INCOMPLETE. */
  currency: string | null;
  /** Provenance label; per IMPLEMENTATION_CONTRACT.md §7 demo rates are SIMULATED. */
  costProvenance?: Exclude<CostProvenance, "INCOMPLETE">;
};

/**
 * Purchase order line commitment for a facility/medicine.
 * Per IMPLEMENTATION_CONTRACT.md §5:
 * - Only `APPROVED` and `ORDERED` POs are confirmed incoming supply.
 * - Remaining quantity = max(0, quantityOrdered - quantityReceived).
 * - `DRAFT`, `SUBMITTED` are excluded (unconfirmed).
 * - `RECEIVED` is excluded (already reflected in physical inventory; prevents double-counting).
 */
export type PurchaseOrderCommitment = {
  purchaseOrderId: string;
  lineId?: string;
  facilityId?: UUID;
  medicineId?: UUID;
  status: PurchaseOrderStatus;
  quantityOrdered: Quantity;
  quantityReceived?: Quantity;
  expectedDeliveryAt: ISODateTime | null;
  provenance?: DataProvenance;
};

/**
 * Transfer commitment for a facility/medicine.
 * Per IMPLEMENTATION_CONTRACT.md §4 & §5:
 * - Canonical approved/confirmed statuses are `RESERVED`, `DISPATCHED`, `IN_TRANSIT`, `PARTIALLY_RECEIVED`.
 * - `PROPOSED` and `PENDING_APPROVAL` are NOT guaranteed supply (informational only).
 * - `COMPLETED`, `REJECTED`, `CANCELLED`, `EXCEPTION` contribute 0 remaining inbound.
 * - Outgoing `RESERVED` / `DISPATCHED` transfers (where this facility is the donor) are ALREADY
 *   deducted from `usableAvailableQuantity` (`reservedQuantity` / `physicalQuantity`) and must
 *   NOT be subtracted a second time.
 */
export type TransferCommitment = {
  transferId: string;
  transferCode?: string;
  direction: "INCOMING" | "OUTGOING";
  status: TransferStatus;
  proposedQuantity: Quantity;
  approvedQuantity?: Quantity | null;
  dispatchedQuantity?: Quantity | null;
  receivedGoodQuantity?: Quantity;
  receivedDamagedQuantity?: Quantity;
  discrepancyQuantity?: Quantity;
  expectedArrivalAt: ISODateTime | null;
  provenance?: DataProvenance;
};

/**
 * Stock policy inputs matching `StockPolicy` model fields.
 */
export type ProcurementStockPolicy = {
  /** Configured safety stock quantity in base units. If omitted, derived from safetyStockDays * ADU. */
  safetyStockQuantity?: number | null;
  /** Review period in days between procurement cycles. */
  reviewPeriodDays?: number | null;
  /** Optional explicit target stock override (rare; defaults to leadTimeDemand + reviewDemand + safetyStock). */
  targetStockOverride?: number | null;
};

export type ProcurementConfig = {
  /** Demand forecast method when consumptionHistory is supplied. Default: "ROLLING_AVERAGE". */
  forecastMethod?: ForecastMethod;
  /** Rolling average lookback window in valid days. Default: 7. */
  rollingWindowDays?: number;
  /** Exponential smoothing alpha in [0, 1]. Default: 0.3. */
  smoothingAlpha?: number;
  /** Initial window for exponential smoothing seed. Default: 3. */
  smoothingInitWindow?: number;
  /** Expected history window in days for data quality scoring. Default: 14. */
  expectedHistoryDays?: number;
  /** Minimum valid days for SUFFICIENT data quality. Default: 7. */
  sufficientHistoryDays?: number;
  /** Minimum valid days for LIMITED data quality. Default: 3. */
  limitedHistoryDays?: number;
  /** Fallback supplier lead time in days when supplier lead time is missing or no supplier is available. Default: 5. */
  fallbackLeadTimeDays?: number;
  /** Default review period in days when StockPolicy.reviewPeriodDays is not provided. Default: 7. */
  defaultReviewPeriodDays?: number;
  /** Fallback safety stock days when StockPolicy.safetyStockQuantity is not provided. Default: 5. */
  defaultSafetyStockDays?: number;
  /** Supplier selection priority among eligible active offers. Default: "LOWEST_COST". */
  supplierSelectionStrategy?: SupplierSelectionStrategy;
  /** Preferred supplier ID if active and compatible. */
  preferredSupplierId?: UUID | null;
  /**
   * Whether to still recommend a restock order when ADU === 0 and stock is below configured safety stock.
   * Default: false (avoids automatic ordering on zero-demand items; emits REVIEW_REQUIRED instead).
   */
  allowOrderOnZeroDemand?: boolean;
};

export type ResolvedProcurementConfig = {
  forecastMethod: ForecastMethod;
  rollingWindowDays: number;
  smoothingAlpha: number;
  smoothingInitWindow: number;
  expectedHistoryDays: number;
  sufficientHistoryDays: number;
  limitedHistoryDays: number;
  fallbackLeadTimeDays: number;
  defaultReviewPeriodDays: number;
  defaultSafetyStockDays: number;
  supplierSelectionStrategy: SupplierSelectionStrategy;
  preferredSupplierId: UUID | null;
  allowOrderOnZeroDemand: boolean;
};

export type ProcurementEngineInput = {
  facilityId: UUID;
  medicineId: UUID;
  /**
   * Optional InventoryPositionDTO from `@/contracts/dto`.
   * Strictly uses `usableAvailableQuantity` as opening on-hand stock
   * (NEVER adds `inTransitInboundQuantity` to on-hand).
   */
  inventoryPosition?: InventoryPositionDTO;
  /**
   * Direct usable on-hand stock (used when `inventoryPosition` is omitted).
   * Must represent usable stock only (physical - reserved - quarantined - expired).
   */
  usableAvailableQuantity?: Quantity;
  /** Fixed ISO timestamp (`scenarioAsOf`) or injected clock. Required for determinism. */
  asOf?: ISODateTime;
  clock?: ForecastingClock;
  /** Historical daily consumption observations (missing days omitted or null). */
  consumptionHistory?: readonly DailyConsumptionObservation[];
  /**
   * Optional pre-computed ForecastDTO from Phase 2F forecasting engine.
   * Used when `consumptionHistory` is omitted; if both are provided, `consumptionHistory`
   * is evaluated directly for full transparency.
   */
  precomputedForecast?: ForecastDTO;
  /** Facility/medicine stock policy parameters. */
  stockPolicy?: ProcurementStockPolicy;
  /** Candidate supplier medicine offers. */
  supplierOffers?: readonly SupplierMedicineOffer[];
  /** Purchase order commitments for this facility and medicine. */
  purchaseOrders?: readonly PurchaseOrderCommitment[];
  /** Transfer commitments (incoming and/or outgoing) for this facility and medicine. */
  transfers?: readonly TransferCommitment[];
  /** Optional configuration overrides. */
  config?: ProcurementConfig;
};

export type ProcurementDemandSummary = {
  source: "CONSUMPTION_HISTORY" | "PRECOMPUTED_FORECAST" | "NO_HISTORY";
  method: ForecastMethod;
  /** Raw mean across all valid consumption days (or precomputed ADU). */
  averageDailyUsage: number;
  /** Forecast daily demand rate used for target stock and delivery projection. */
  forecastDailyDemand: number;
  dataQuality: ForecastDataQuality;
  validDaysCount: number;
  missingDaysCount: number;
  zeroConsumptionDaysCount: number;
  isZeroDemand: boolean;
  hasInsufficientHistory: boolean;
  averageDailyUsageDetail: AverageDailyUsageResult | null;
  dataQualityDetail: ForecastDataQualityResult | null;
  provenance: DataProvenance;
};

export type SafetyStockCalculation = {
  safetyStockQuantity: number;
  source: "CONFIGURED_QUANTITY" | "DERIVED_FROM_DAYS";
  safetyStockDaysUsed: number | null;
  provenance: DataProvenance;
};

export type TargetStockCalculation = {
  leadTimeDays: number;
  reviewPeriodDays: number;
  totalCoverageDays: number;
  demandDuringLeadTime: number;
  demandDuringReviewPeriod: number;
  safetyStockQuantity: number;
  reorderPointQuantity: number;
  /** Order-up-to target stock = demandDuringLeadTime + demandDuringReviewPeriod + safetyStock (or override). */
  targetStockQuantity: number;
  /** Required stock at delivery time to cover review period + safety stock. */
  targetStockAtDelivery: number;
  isOverridden: boolean;
  provenance: DataProvenance;
};

export type AccountedSupplyItem = {
  canonicalKey: string;
  sourceType: "PURCHASE_ORDER" | "TRANSFER";
  referenceId: string;
  status: string;
  remainingQuantity: number;
  expectedArrivalAt: ISODateTime | null;
  arrivalDate: ISODate | null;
  window:
    | "BY_DELIVERY"
    | "DURING_REVIEW_PERIOD"
    | "AFTER_HORIZON"
    | "OVERDUE_UNRECEIVED"
    | "MISSING_ETA";
};

export type SupplyAccountingResult = {
  /** Confirmed POs + approved incoming transfers arriving in (asOfDate, deliveryDate]. */
  confirmedInboundByDelivery: number;
  confirmedPoInboundByDelivery: number;
  approvedTransferInboundByDelivery: number;
  /** Confirmed POs + approved incoming transfers arriving in (deliveryDate, deliveryDate + reviewPeriodDays]. */
  confirmedInboundDuringReviewPeriod: number;
  confirmedPoInboundDuringReviewPeriod: number;
  approvedTransferInboundDuringReviewPeriod: number;
  /** Total confirmed inbound counted once across the entire (asOfDate, deliveryDate + reviewPeriodDays] horizon. */
  totalConfirmedInboundWithinHorizon: number;
  /** Confirmed inbound arriving after the review horizon (informational; not netted against current cycle). */
  confirmedInboundAfterHorizon: number;
  /** Confirmed inbound with expectedArrivalAt <= asOf (excluded from on-hand; flagged). */
  overdueUnreceivedQuantity: number;
  overdueUnreceivedReferenceIds: string[];
  /** Confirmed inbound missing expectedArrivalAt (excluded from guaranteed projection; flagged). */
  confirmedMissingEtaQuantity: number;
  confirmedMissingEtaReferenceIds: string[];
  /** Unapproved incoming transfers (PROPOSED / PENDING_APPROVAL); informational ONLY, NEVER counted as supply. */
  openProposedIncomingTransferQuantity: number;
  excludedUnapprovedTransferIds: string[];
  /** Unconfirmed POs (DRAFT / SUBMITTED); excluded from guaranteed supply. */
  excludedUnconfirmedPoQuantity: number;
  excludedUnconfirmedPoIds: string[];
  /** Completed/cancelled/rejected/exception items excluded cleanly (prevents double-counting received stock). */
  excludedTerminalReferenceIds: string[];
  /** Duplicate supply entries removed by canonical key to prevent double-counting. */
  deduplicatedReferenceKeys: string[];
  /** Outgoing RESERVED/DISPATCHED transfers already reflected in usableAvailableQuantity (never double-deducted). */
  outgoingCommittedTransferQuantity: number;
  outgoingCommittedTransferIds: string[];
  accountedItems: AccountedSupplyItem[];
};

export type DailyDeliveryProjectionPoint = {
  dayOffset: number;
  date: ISODate;
  timestamp: ISODateTime;
  openingStock: number;
  confirmedIncomingQuantity: number;
  confirmedIncomingReferenceIds: string[];
  forecastDemand: number;
  closingStock: number;
  isSafetyStockBreached: boolean;
  isStockout: boolean;
};

export type DeliveryInventoryProjection = {
  asOf: ISODateTime;
  expectedDeliveryAt: ISODateTime;
  expectedDeliveryDate: ISODate;
  leadTimeDays: number;
  openingUsableStock: number;
  confirmedInboundByDelivery: number;
  projectedDemandDuringLeadTime: number;
  /** Exact projected inventory at delivery time (may be negative if a deficit accrues before delivery). */
  projectedStockAtDelivery: number;
  /** Non-negative shortfall magnitude if projectedStockAtDelivery < 0. */
  projectedDeficitAtDelivery: number;
  willStockoutBeforeDelivery: boolean;
  firstStockoutDayOffset: number | null;
  willBreachSafetyStockBeforeDelivery: boolean;
  firstSafetyStockBreachDayOffset: number | null;
  dailyProjections: DailyDeliveryProjectionPoint[];
  provenance: DataProvenance;
};

export type SupplierSelectionResult = {
  status: "SELECTED" | "SELECTED_MISSING_LEAD_TIME" | "UNAVAILABLE";
  selectedOffer: SupplierMedicineOffer | null;
  supplierId: UUID | null;
  effectiveLeadTimeDays: number;
  leadTimeSource: "SUPPLIER_OFFER" | "FALLBACK_CONFIG";
  effectiveMinimumOrderQuantity: number;
  effectivePackSize: number;
  eligibleOfferCount: number;
  rejectedOffers: Array<{
    supplierId: UUID;
    reason: "INACTIVE_SUPPLIER" | "MEDICINE_MISMATCH" | "OFFER_UNAVAILABLE";
  }>;
};

export type OrderSizingResult = {
  /** Unrounded residual need = targetStockAtDelivery - projectedStockAtDelivery - confirmedInboundDuringReviewPeriod. */
  rawResidualNeed: number;
  /** Integer base-unit residual purchase need = max(0, ceil(rawResidualNeed)). */
  residualPurchaseQuantity: Quantity;
  /** Final recommended order quantity after MOQ and pack-size rounding (0 when residual need is 0 or suppressed). */
  suggestedOrderQuantity: Quantity;
  minimumOrderQuantityApplied: boolean;
  packSizeRoundingApplied: boolean;
  minimumOrderQuantity: number;
  packSize: number;
  packCount: number;
  /** Additional units above residualPurchaseQuantity due to MOQ/pack-size constraints. */
  constraintExcessQuantity: number;
  /** True when order was suppressed (e.g. zero demand without allowOrderOnZeroDemand). */
  orderSuppressed: boolean;
};

export type PurchaseCostEstimate = {
  unitCostMinor: number | null;
  packCostMinor: number | null;
  estimatedCostMinor: number | null;
  currency: string | null;
  provenance: CostProvenance;
};

export type ProcurementEngineOutput = {
  /** Approved shared DTO from `@/contracts/dto`. */
  recommendation: ProcurementRecommendationDTO;
  status: ProcurementStatus;
  requiresHumanReview: boolean;
  asOf: ISODateTime;
  usableAvailableQuantity: Quantity;
  demand: ProcurementDemandSummary;
  safetyStock: SafetyStockCalculation;
  targetStock: TargetStockCalculation;
  supplierSelection: SupplierSelectionResult;
  supplyAccounting: SupplyAccountingResult;
  deliveryProjection: DeliveryInventoryProjection;
  orderSizing: OrderSizingResult;
  costEstimate: PurchaseCostEstimate;
  structuredReasons: StructuredProcurementReason[];
  assumptions: string[];
};
