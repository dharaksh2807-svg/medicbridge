/**
 * MediBridge — Phase 3C: Transportation Cost Intelligence
 * Domain types, input contracts, breakdown models, variance comparison,
 * validation diagnostics, and cost-data quality indicators.
 *
 * Monetary Policy (IMPLEMENTATION_CONTRACT.md §7, ALGORITHMS.md §9 & §12 #9):
 * - All monetary amounts are represented as integer minor units (e.g. paise for INR,
 *   cents for USD/EUR) paired with an explicit ISO-4217 3-letter currency code.
 * - No real-world market prices are hardcoded; built-in profiles are explicitly
 *   labelled synthetic/simulated configurations.
 */

import type { CostEstimateDTO } from "@/contracts/dto";

export type CurrencyCode = string;

export type VehicleType =
  | "AMBIENT_LIGHT_VAN"
  | "COLD_CHAIN_VAN"
  | "REGIONAL_HEAVY_TRUCK"
  | "EXPRESS_COLD_COURIER"
  | "CUSTOM";

export type StorageRequirement =
  | "AMBIENT"
  | "CONTROLLED_AMBIENT"
  | "REFRIGERATED_2_8C"
  | "FROZEN_MINUS_20C"
  | "ULTRA_COLD_MINUS_70C";

export type CostDataProvenance =
  | "VERIFIED_QUOTE"
  | "CONFIGURED_SIMULATION"
  | "ESTIMATED"
  | "MANUAL_OVERRIDE"
  | "UNKNOWN";

export type TransportEligibilityStatus = "ELIGIBLE" | "INELIGIBLE";

export type CostQualityLevel =
  "HIGH" | "MEDIUM" | "LOW" | "INCOMPLETE" | "INVALID";

export type CostQualitySource =
  "VERIFIED_QUOTE" | "CONFIGURED_SIMULATION" | "HYBRID" | "INCOMPLETE";

export type CostComponentKey =
  | "FIXED_VEHICLE"
  | "DISTANCE"
  | "HANDLING"
  | "SPECIAL_HANDLING"
  | "COLD_CHAIN"
  | "ADDITIONAL";

export type ValidationSeverity = "ERROR" | "WARNING";

export type TransportCostReasonCode =
  | "MISSING_PRICING_PROFILE"
  | "MISSING_CURRENCY"
  | "INVALID_CURRENCY_FORMAT"
  | "CURRENCY_MISMATCH"
  | "MISSING_ROAD_DISTANCE"
  | "NEGATIVE_ROAD_DISTANCE"
  | "INVALID_ROAD_DISTANCE"
  | "MISSING_FIXED_VEHICLE_RATE"
  | "MISSING_RATE_PER_KM"
  | "MISSING_HANDLING_RATE"
  | "MISSING_SPECIAL_HANDLING_RATE"
  | "MISSING_COLD_CHAIN_RATE"
  | "NEGATIVE_RATE_OR_CHARGE"
  | "NON_INTEGER_MINOR_UNIT"
  | "INVALID_NUMERIC_VALUE"
  | "MISSING_DELIVERED_QUANTITY"
  | "NEGATIVE_DELIVERED_QUANTITY"
  | "ZERO_DELIVERED_QUANTITY"
  | "CAPPED_BY_VEHICLE_CAPACITY"
  | "INVALID_VEHICLE_CAPACITY"
  | "UNKNOWN_VEHICLE_TYPE"
  | "INELIGIBLE_TRANSPORT_PROFILE"
  | "INELIGIBLE_ROUTE_UNAVAILABLE"
  | "INELIGIBLE_COLD_CHAIN_UNSUPPORTED"
  | "INELIGIBLE_COLD_CHAIN_TRANSIT_EXCEEDED"
  | "INELIGIBLE_COLD_CHAIN_LIMIT_UNSPECIFIED"
  | "INELIGIBLE_COLD_CHAIN_DURATION_UNSPECIFIED"
  | "COLD_CHAIN_SURCHARGE_DERIVED_FROM_STORAGE"
  | "COLD_CHAIN_NOT_REQUIRED_SURCHARGE_ZEROED"
  | "COLD_CHAIN_VEHICLE_USED_FOR_AMBIENT"
  | "SPECIAL_HANDLING_NOT_REQUIRED_ZEROED"
  | "SYNTHETIC_PRICING_CONFIGURATION_USED"
  | "ESTIMATED_ROUTE_DISTANCE_USED"
  | "ACTUAL_COST_CURRENCY_MISMATCH"
  | "ACTUAL_COST_NEGATIVE_VALUE"
  | "ACTUAL_COST_UNAVAILABLE"
  | "ACTUAL_COST_WITHIN_TOLERANCE"
  | "ACTUAL_COST_OVER_BUDGET"
  | "ACTUAL_COST_UNDER_BUDGET";

export interface TransportCostValidationIssue {
  code: TransportCostReasonCode;
  severity: ValidationSeverity;
  field: string;
  message: string;
}

/**
 * Pricing configuration for a vehicle / transport profile.
 * Matches Prisma `TransportPricingProfile` and seed `TransportProfileSpec`
 * while adding explicit vehicle taxonomy, synthetic labelling, and eligibility flags.
 */
export interface TransportPricingProfileInput {
  id: string;
  name: string;
  vehicleType: VehicleType;
  currency: CurrencyCode;
  /** Fixed base charge per trip in integer minor units. */
  fixedVehicleMinor: number | null | undefined;
  /** Variable distance charge per kilometre in integer minor units. */
  ratePerKmMinor: number | null | undefined;
  /** Base loading/unloading handling charge in integer minor units. */
  handlingCostMinor: number | null | undefined;
  /** Surcharge for fragile/controlled/hazardous special handling in integer minor units. */
  specialHandlingMinor: number | null | undefined;
  /** Cold-chain refrigeration surcharge in integer minor units. */
  coldChainCostMinor: number | null | undefined;
  supportsColdChain: boolean;
  /** Maximum medicine units that fit in a single trip. */
  maxUnitsPerTrip: number;
  /** Hard maximum transit duration (minutes) for cold-chain integrity. */
  maxColdChainTransitMinutes: number | null;
  /** Explicit provenance label; built-in profiles are always CONFIGURED_SIMULATION. */
  source: CostDataProvenance;
  /** Explicit flag marking synthetic/non-market pricing configurations. */
  isSynthetic: boolean;
  /** Optional hard eligibility switch (e.g. vehicle out of service or restricted). */
  isEligible?: boolean;
  ineligibilityReason?: string | null;
}

export interface AdditionalChargeInput {
  code: string;
  label: string;
  amountMinor: number;
  currency: CurrencyCode;
  category?: "TOLL" | "ESCORT" | "WAITING" | "PERMIT" | "INSURANCE" | "OTHER";
  provenance?: CostDataProvenance;
}

export interface ActualTransportCostInput {
  currency: CurrencyCode;
  /** Recorded total actual cost in integer minor units. */
  totalCostMinor: number;
  /** Optional itemized actuals for component-level variance analysis. */
  components?: Partial<Record<CostComponentKey, number>>;
  /** Optional actual delivered quantity (falls back to input deliveredQuantity). */
  actualDeliveredQuantity?: number | null;
  recordedAt?: string | null;
  invoiceReference?: string | null;
  provenance?: CostDataProvenance;
}

export interface TransportCostInput {
  /** Optional identifier for tracing a specific candidate or transfer evaluation. */
  evaluationId?: string;
  /** Expected currency for the cost evaluation (ISO-4217 uppercase 3-letter code). */
  currency: CurrencyCode | null | undefined;
  /** Road distance in kilometres (must be non-negative; straight-line Haversine should be flagged). */
  roadDistanceKm: number | null | undefined;
  roadDistanceProvenance?: CostDataProvenance;
  /** Delivered (or planned transferable) medicine units. */
  deliveredQuantity: number | null | undefined;
  /** Pricing configuration / rate card for the chosen vehicle. */
  pricingProfile: TransportPricingProfileInput | null | undefined;
  /** Optional explicit overrides for individual rate components (integer minor units). */
  rateOverrides?: {
    fixedVehicleMinor?: number | null;
    ratePerKmMinor?: number | null;
    handlingCostMinor?: number | null;
    specialHandlingMinor?: number | null;
    coldChainCostMinor?: number | null;
    provenance?: CostDataProvenance;
  };
  /** Whether special handling (controlled substance, fragile, hazardous) is required. */
  requiresSpecialHandling?: boolean;
  /**
   * Explicit cold-chain requirement flag. When omitted, derived server-side
   * from `storageRequirement` per IMPLEMENTATION_CONTRACT.md §6.
   */
  requiresColdChain?: boolean;
  /** Medicine storage requirement used to derive cold-chain obligation. */
  storageRequirement?: StorageRequirement;
  /** Estimated transit time in minutes (checked against maxColdChainTransitMinutes). */
  estimatedTransitMinutes?: number | null;
  /** Hard transport/route feasibility signal from upstream routing/ETA engine. */
  routeFeasible?: boolean;
  /** Optional itemized additional charges (tolls, permits, waiting time, etc.). */
  additionalCharges?: readonly AdditionalChargeInput[];
  /** Optional actual recorded cost for estimated-vs-actual variance comparison. */
  actualCost?: ActualTransportCostInput | null;
}

export interface DistanceCostResult {
  roadDistanceKm: number | null;
  ratePerKmMinor: number | null;
  amountMinor: number | null;
  exactAmountMinor: number | null;
  provenance: CostDataProvenance;
}

export interface FixedTripChargesResult {
  fixedVehicleMinor: number | null;
  handlingCostMinor: number | null;
  subtotalMinor: number | null;
  tripsRequired: number | null;
  effectiveUnitsPerTrip: number | null;
  cappedByVehicleCapacity: boolean;
  provenance: CostDataProvenance;
}

export interface SpecialHandlingCostResult {
  required: boolean;
  applied: boolean;
  rateMinor: number | null;
  amountMinor: number | null;
  provenance: CostDataProvenance;
}

export interface ColdChainCostResult {
  required: boolean;
  derivedFromStorageRequirement: boolean;
  storageRequirement: StorageRequirement | null;
  vehicleSupportsColdChain: boolean | null;
  estimatedTransitMinutes: number | null;
  maxColdChainTransitMinutes: number | null;
  transitWithinLimit: boolean | null;
  applied: boolean;
  rateMinor: number | null;
  amountMinor: number | null;
  provenance: CostDataProvenance;
}

export interface AdditionalChargesResult {
  items: ReadonlyArray<{
    code: string;
    label: string;
    amountMinor: number;
    currency: CurrencyCode;
    category: NonNullable<AdditionalChargeInput["category"]>;
    provenance: CostDataProvenance;
  }>;
  totalMinor: number | null;
}

export interface UnitCostResult {
  deliveredQuantity: number | null;
  /** Rounded cost per unit in minor units, or null if quantity <= 0 or total cost unavailable. */
  costPerUnitMinor: number | null;
  /** Unrounded (4-decimal) minor-unit cost per unit for high-precision comparisons. */
  exactCostPerUnitMinor: number | null;
  /** Formatted major-unit string if computable, else null. */
  formattedCostPerUnit: string | null;
  reason:
    | "COMPUTED"
    | "ZERO_QUANTITY"
    | "NEGATIVE_QUANTITY"
    | "MISSING_QUANTITY"
    | "TOTAL_COST_UNAVAILABLE";
}

export interface CostBreakdownItem {
  key: CostComponentKey;
  label: string;
  amountMinor: number | null;
  sharePercent: number | null;
  applied: boolean;
  provenance: CostDataProvenance;
  notes?: string;
}

export interface CostBreakdown {
  currency: CurrencyCode | null;
  minorUnitDecimals: number;
  items: readonly CostBreakdownItem[];
  totalCostMinor: number | null;
  formattedTotalCost: string | null;
}

export type CostVarianceDirection =
  "OVER_BUDGET" | "UNDER_BUDGET" | "ON_BUDGET" | "UNCOMPARABLE";

export interface ComponentVarianceItem {
  key: CostComponentKey;
  estimatedMinor: number | null;
  actualMinor: number | null;
  varianceMinor: number | null;
  variancePercent: number | null;
}

export interface EstimatedVsActualComparison {
  comparable: boolean;
  currency: CurrencyCode | null;
  estimatedTotalMinor: number | null;
  actualTotalMinor: number | null;
  /** `actualTotalMinor - estimatedTotalMinor` (positive = over budget, negative = under budget). */
  varianceMinor: number | null;
  /** Percentage variance relative to estimated total (`(variance / estimated) * 100`). */
  variancePercent: number | null;
  direction: CostVarianceDirection;
  withinTolerance: boolean | null;
  tolerancePercent: number;
  toleranceMinor: number;
  actualCostPerUnitMinor: number | null;
  unitCostVarianceMinor: number | null;
  componentVariances: readonly ComponentVarianceItem[];
  reasonCodes: readonly TransportCostReasonCode[];
}

export interface CostDataQualityIndicator {
  level: CostQualityLevel;
  /** Deterministic quality score in [0, 1]. */
  score: number;
  source: CostQualitySource;
  dtoSource: CostEstimateDTO["source"];
  isSyntheticPricing: boolean;
  isComplete: boolean;
  missingFields: readonly string[];
  warnings: readonly string[];
  reasonCodes: readonly TransportCostReasonCode[];
}

export interface TransportCostConfig {
  /** Allowed relative variance (%) before flagging OVER_BUDGET/UNDER_BUDGET outside tolerance. */
  varianceTolerancePercent: number;
  /** Allowed absolute minor-unit variance floor before flagging outside tolerance. */
  varianceToleranceMinor: number;
  /**
   * When true, a cold-chain shipment using a vehicle whose `maxColdChainTransitMinutes`
   * is null is treated as ineligible.
   */
  requireColdChainTransitLimit: boolean;
  /**
   * When true, `deliveredQuantity > maxUnitsPerTrip` emits `CAPPED_BY_VEHICLE_CAPACITY`
   * and evaluates cost for the capped single-trip quantity (per IMPLEMENTATION_CONTRACT.md §6)
   * while reporting `tripsRequired` for full delivery visibility.
   */
  capUnitCostQuantityAtVehicleCapacity: boolean;
  /** Supported currency minor-unit decimal precisions (defaults to 2 for standard ISO currencies). */
  currencyMinorUnitDecimals: Readonly<Record<string, number>>;
}

export interface TransportCostEvaluationResult {
  evaluationId: string | null;
  eligible: boolean;
  eligibilityStatus: TransportEligibilityStatus;
  ineligibilityReasons: readonly TransportCostReasonCode[];
  currency: CurrencyCode | null;
  vehicleType: VehicleType | null;
  pricingProfileId: string | null;
  pricingProfileName: string | null;
  isSyntheticPricing: boolean;
  distanceCost: DistanceCostResult;
  fixedTripCharges: FixedTripChargesResult;
  specialHandling: SpecialHandlingCostResult;
  coldChain: ColdChainCostResult;
  additionalCharges: AdditionalChargesResult;
  /** Total estimated cost in integer minor units, or null when incomplete/invalid/ineligible. */
  totalEstimatedCostMinor: number | null;
  unitCost: UnitCostResult;
  breakdown: CostBreakdown;
  actualComparison: EstimatedVsActualComparison | null;
  dataQuality: CostDataQualityIndicator;
  validationIssues: readonly TransportCostValidationIssue[];
  reasonCodes: readonly TransportCostReasonCode[];
  /** DTO-compatible projection aligned with `src/contracts/dto.ts` (`CostEstimateDTO`). */
  dto: CostEstimateDTO;
}

export interface TransportCostComparisonResult {
  options: readonly TransportCostEvaluationResult[];
  cheapestEligibleOption: TransportCostEvaluationResult | null;
  lowestUnitCostEligibleOption: TransportCostEvaluationResult | null;
  eligibleCount: number;
  ineligibleCount: number;
}
