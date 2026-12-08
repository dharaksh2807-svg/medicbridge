/**
 * MediBridge — Phase 2F / 2K: Forecasting & Stockout Engine Types.
 *
 * Consumes approved shared DTOs from `@/contracts/dto` without modifying
 * any shared contract or Prisma schema.
 *
 * All algorithms are deterministic baselines for a hackathon prototype and
 * have NOT been validated against real clinical demand data.
 */

import type {
  ForecastDTO,
  InventoryPositionDTO,
  ISODateTime,
  Quantity,
  UUID,
} from "@/contracts/dto";

export type DataProvenance = "SIMULATED" | "ESTIMATED" | "VERIFIED";

export type ForecastMethod = ForecastDTO["method"]; // "ROLLING_AVERAGE" | "EXPONENTIAL_SMOOTHING"

export type ForecastDataQuality = ForecastDTO["dataQuality"]; // "SUFFICIENT" | "LIMITED" | "INSUFFICIENT"

export type ForecastUncertaintyLevel =
  "LOW" | "MEDIUM" | "HIGH" | "INSUFFICIENT_DATA";

export type DemandTrendDirection =
  "INCREASING" | "DECREASING" | "STABLE" | "INSUFFICIENT_DATA";

export type SeasonalityStatus =
  "INSUFFICIENT_DATA" | "NONE_DETECTED" | "WEEKLY_VARIATION_DETECTED";

/**
 * Pure clock interface matching `src/server/clock.ts` without importing `server-only`.
 */
export type ForecastingClock = {
  now(): Date;
};

/**
 * ISO calendar date in YYYY-MM-DD (UTC or facility-local calendar date).
 */
export type ISODate = string;

/**
 * Batch-level FEFO bucket used for mid-horizon expiry-aware daily projections
 * (IMPLEMENTATION_CONTRACT.md §6, ALGORITHMS.md §12 #2).
 */
export type ForecastBatchBucket = {
  batchId?: UUID;
  batchNumber?: string;
  usableQuantity: Quantity;
  expiryDate: ISODate;
  receivedAt?: ISODateTime | null;
  qualityStatus?: string;
};

/**
 * Historical daily consumption observation.
 * Missing calendar days are represented by omission (or `quantityConsumed: null`),
 * never silently coerced to zero.
 */
export type DailyConsumptionObservation = {
  date: ISODate;
  quantityConsumed: number | null;
  provenance?: DataProvenance;
};

/**
 * Confirmed inbound supply arriving on an expected date/timestamp.
 * Per IMPLEMENTATION_CONTRACT.md Section 5:
 * - Only confirmed transfers (RESERVED, DISPATCHED, IN_TRANSIT, PARTIALLY_RECEIVED)
 *   and approved/ordered POs should be passed with `isConfirmed: true`.
 * - Proposed transfers and draft/submitted POs (`isConfirmed: false`) are excluded.
 * - Unreceived supply is NEVER counted as on-hand stock.
 */
export type IncomingSupplyReceipt = {
  referenceId: string;
  sourceType: "TRANSFER" | "PURCHASE_ORDER";
  quantity: Quantity;
  expectedArrivalAt: ISODateTime;
  originalExpectedArrivalAt?: ISODateTime;
  expiryDate?: ISODate;
  isConfirmed: boolean;
  provenance?: DataProvenance;
};

export type ForecastingConfig = {
  /** Forecast method. Default: "ROLLING_AVERAGE" (per ALGORITHMS.md §2). */
  method?: ForecastMethod;
  /** Rolling average lookback window in valid days. Default: 7. */
  rollingWindowDays?: number;
  /** Exponential smoothing alpha in [0, 1]. Default: 0.3. */
  smoothingAlpha?: number;
  /** Number of initial valid observations averaged to seed SES forecast[0]. Default: 3. */
  smoothingInitWindow?: number;
  /** Daily projection horizon in days. Default: 14. */
  horizonDays?: number;
  /** Expected history window in days used to score coverage. Default: 14. */
  expectedHistoryDays?: number;
  /** Minimum valid observations for SUFFICIENT coverage. Default: 7. */
  sufficientHistoryDays?: number;
  /** Minimum valid observations for LIMITED coverage (below => INSUFFICIENT). Default: 3. */
  limitedHistoryDays?: number;
  /** Replenishment lead time in days for reorder point. Default: 5. */
  leadTimeDays?: number;
  /** Configured safety stock in base units. If omitted, derived as safetyStockDays * forecastDailyDemand. */
  safetyStockQuantity?: number;
  /** Fallback days of safety stock when safetyStockQuantity is not provided. Default: 5. */
  safetyStockDays?: number;
};

export type ForecastEngineInput = {
  facilityId: UUID;
  medicineId: UUID;
  /**
   * Optional InventoryPositionDTO from `@/contracts/dto`. When provided,
   * `usableAvailableQuantity` is used as opening on-hand stock (never `inTransitInboundQuantity`).
   */
  inventoryPosition?: InventoryPositionDTO;
  /**
   * Direct usable on-hand quantity (used when `inventoryPosition` is not provided).
   * Must NEVER include unreceived inbound supply.
   */
  usableAvailableQuantity?: Quantity;
  /**
   * Optional FEFO batch buckets enabling mid-horizon batch expiry modeling
   * (`expiryDay < projectionDay` per IMPLEMENTATION_CONTRACT.md §6).
   */
  batches?: readonly ForecastBatchBucket[];
  /** Required with batch data. Scalar-only legacy callers default to UTC. */
  facilityTimezone?: string;
  /** Fixed ISO timestamp (`scenarioAsOf`) or injected clock. Required for determinism. */
  asOf?: ISODateTime;
  clock?: ForecastingClock;
  /** Daily consumption observations (missing dates omitted or null). */
  consumptionHistory: readonly DailyConsumptionObservation[];
  /** Unreceived incoming transfers or POs. */
  incomingSupplies?: readonly IncomingSupplyReceipt[];
  /** Optional algorithm configuration overrides. */
  config?: ForecastingConfig;
};

export type NormalizedConsumptionSeries = {
  validObservations: Array<{ date: ISODate; quantityConsumed: number }>;
  explicitMissingDates: ISODate[];
  inferredMissingDaysCount: number;
  trailingMissingDaysCount: number;
  excludedFutureDatesCount: number;
  totalMissingDaysCount: number;
  zeroConsumptionDaysCount: number;
  validDaysCount: number;
  calendarSpanDays: number;
};

export type AverageDailyUsageResult = {
  averageDailyUsage: number;
  totalConsumed: number;
  validDaysCount: number;
  missingDaysCount: number;
  zeroConsumptionDaysCount: number;
  provenance: DataProvenance;
};

export type RollingAverageResult = {
  rollingAverage: number;
  exactRollingAverage: number;
  requestedWindowDays: number;
  effectiveWindowDays: number;
  windowTotalConsumed: number;
  provenance: DataProvenance;
};

export type ExponentialSmoothingPoint = {
  date: ISODate;
  actual: number;
  forecast: number;
};

export type ExponentialSmoothingResult = {
  smoothedDailyDemand: number;
  exactSmoothedDailyDemand: number;
  alpha: number;
  initialForecast: number;
  sampleSize: number;
  series: ExponentialSmoothingPoint[];
  provenance: DataProvenance;
};

export type DailyForecastDemandPoint = {
  dayOffset: number;
  date: ISODate;
  timestamp: ISODateTime;
  expectedDemand: number;
  /** Full-precision demand used internally to prevent cumulative fractional rounding drift. */
  exactExpectedDemand?: number;
};

export type ForecastDemandResult = {
  method: ForecastMethod;
  forecastDailyDemand: number;
  exactForecastDailyDemand: number;
  horizonDays: number;
  totalForecastDemand: number;
  dailyDemand: DailyForecastDemandPoint[];
  provenance: DataProvenance;
  clinicalValidationStatus: "UNVALIDATED_PROTOTYPE_BASELINE";
};

export type DaysOfStockRemainingResult = {
  usableAvailableQuantityUsed: number;
  forecastDailyDemandUsed: number;
  /** Null when forecastDailyDemand <= 0 and usableAvailableQuantity > 0 (unknown/not predicted). */
  daysOfSupply: number | null;
  status: "DEPLETED" | "FINITE_COVER" | "UNKNOWN_ZERO_DEMAND";
  provenance: DataProvenance;
};

export type DailyProjectedInventoryPoint = {
  dayOffset: number;
  date: ISODate;
  timestamp: ISODateTime;
  openingStock: number;
  expiredQuantity: number;
  confirmedIncomingQuantity: number;
  confirmedIncomingReferenceIds: string[];
  forecastDemand: number;
  /** End-of-day projected stock; may be negative to represent cumulative stockout deficit. */
  closingStock: number;
  /** Non-negative shortfall magnitude when closingStock < 0. */
  projectedDeficit: number;
  isSafetyStockBreached: boolean;
  isStockout: boolean;
};

export type DailyInventoryProjectionResult = {
  asOf: ISODateTime;
  openingUsableStock: number;
  horizonDays: number;
  dailyProjections: DailyProjectedInventoryPoint[];
  /** Total units expired mid-horizon across FEFO buckets when `batches` are supplied. */
  totalExpiredWithinHorizon: number;
  /** Confirmed receipts with expectedArrivalAt <= asOf (still unreceived; never added to on-hand). */
  overdueUnreceivedReferenceIds: string[];
  /** Unconfirmed receipts (proposed transfers, draft/submitted POs) excluded from projection. */
  excludedUnconfirmedReferenceIds: string[];
  provenance: DataProvenance;
};

export type PredictedStockoutResult = {
  isCurrentlyStockedOut: boolean;
  willStockoutWithinHorizon: boolean;
  projectedStockoutAt: ISODateTime | null;
  daysUntilStockout: number | null;
  projectedDeficitAtStockout: number;
  minimumProjectedStock: number;
  minimumProjectedStockAt: ISODateTime | null;
  maximumProjectedDeficit: number;
  provenance: DataProvenance;
};

export type SafetyStockBreachResult = {
  safetyStockQuantity: number;
  safetyStockSource: "CONFIGURED_QUANTITY" | "DERIVED_FROM_DAYS";
  isCurrentlyBelowSafetyStock: boolean;
  willBreachWithinHorizon: boolean;
  safetyStockBreachAt: ISODateTime | null;
  daysUntilSafetyStockBreach: number | null;
  stockAtBreach: number | null;
  /** Days between safety-stock breach and predicted stockout when both occur. */
  bufferDaysBeforeStockout: number | null;
  provenance: DataProvenance;
};

export type ReorderPointResult = {
  reorderPointQuantity: number;
  leadTimeDays: number;
  forecastDemandDuringLeadTime: number;
  safetyStockQuantity: number;
  usableAvailableQuantity: number;
  confirmedInboundWithinLeadTime: number;
  effectiveInventoryPosition: number;
  shouldReorderOnHandOnly: boolean;
  shouldReorderWithConfirmedInbound: boolean;
  netReorderGap: number;
  provenance: DataProvenance;
};

export type ForecastDataQualityResult = {
  dataQuality: ForecastDataQuality;
  uncertaintyLevel: ForecastUncertaintyLevel;
  dataQualityScore: number;
  validDaysCount: number;
  expectedHistoryDays: number;
  coverageRatio: number;
  missingDaysCount: number;
  zeroConsumptionDaysCount: number;
  standardDeviation: number | null;
  coefficientOfVariation: number | null;
  hasDemandSpike: boolean;
  spikeDates: ISODate[];
  /** Deterministic linear trend over valid observations (requires >= 7 valid days). */
  demandTrend: DemandTrendDirection;
  trendSlopePerDay: number | null;
  /** Ratio of recent rolling window mean to prior baseline mean (for 2H Emergency Prioritisation). */
  demandSurgeRatio: number | null;
  /** Day-of-week seasonality check (requires >= 28 valid days; never inferred below threshold). */
  seasonalityStatus: SeasonalityStatus;
  /** Null when sample size < 2 (insufficient data to estimate variance). */
  heuristicDailyDemandBand: {
    lower: number;
    upper: number;
  } | null;
  reasonCodes: string[];
  assumptions: string[];
  clinicalValidationStatus: "UNVALIDATED_PROTOTYPE_BASELINE";
  provenance: DataProvenance;
};

export type ForecastEngineOutput = {
  /** Approved shared DTO from `@/contracts/dto`. */
  forecast: ForecastDTO;
  asOf: ISODateTime;
  usableAvailableQuantity: number;
  averageDailyUsage: AverageDailyUsageResult;
  rollingAverage: RollingAverageResult;
  exponentialSmoothing: ExponentialSmoothingResult;
  forecastDemand: ForecastDemandResult;
  daysOfStockRemaining: DaysOfStockRemainingResult;
  dailyProjection: DailyInventoryProjectionResult;
  predictedStockout: PredictedStockoutResult;
  safetyStockBreach: SafetyStockBreachResult;
  reorderPoint: ReorderPointResult;
  dataQualityIndicator: ForecastDataQualityResult;
};
