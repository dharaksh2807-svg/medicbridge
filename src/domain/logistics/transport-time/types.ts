/**
 * MediBridge — Phase 3B: Transportation Time Intelligence
 * Pure TypeScript domain contracts aligned with:
 * - docs/ALGORITHMS.md (§8 & §12 #7, #9)
 * - docs/IMPLEMENTATION_CONTRACT.md (§6 & §9)
 * - src/contracts/dto.ts (RouteDTO, TransportEstimateDTO)
 *
 * Design boundaries:
 * - Zero Prisma, Next.js, or network imports.
 * - All time-sensitive calculations use an injected `asOf` clock (no `Date.now()`).
 * - Never assumes an estimated ETA is a guaranteed delivery time (`isGuaranteed: false`).
 * - Never silently coerces missing route durations or invalid timestamps to zero.
 */

import type {
  ISODateTime,
  RouteDTO,
  TransportEstimateDTO,
} from "@/contracts/dto";

/** Route data source aligned with shared RouteDTO. */
export type RouteSource = RouteDTO["source"];

/** Canonical feasibility classification aligned with shared TransportEstimateDTO. */
export type DeliveryFeasibility = TransportEstimateDTO["feasibility"];

/** Granular late-delivery classification for operational triage. */
export type LateDeliveryClassification =
  | "ON_TIME_COMFORTABLE"
  | "ON_TIME_TIGHT"
  | "LATE_MODERATE"
  | "LATE_CRITICAL_POST_STOCKOUT"
  | "ALREADY_STOCKED_OUT_RESCUE"
  | "NO_STOCKOUT_DEADLINE"
  | "UNKNOWN";

/** ETA confidence band. */
export type EtaConfidenceLevel = "HIGH" | "MEDIUM" | "LOW" | "INSUFFICIENT";

/** Data-quality indicator aligned with forecasting domain conventions. */
export type EtaDataQuality = "SUFFICIENT" | "LIMITED" | "INSUFFICIENT";

/** Explicit provenance tag distinguishing live/provider estimates vs simulated fallbacks. */
export type EtaProvenance =
  | "PROVIDER_ESTIMATE"
  | "CACHED_ESTIMATE"
  | "SIMULATED_ESTIMATE"
  | "UNAVAILABLE";

/** Pure clock interface matching `src/server/clock.ts` without importing `server-only`. */
export interface TransportClock {
  now(): Date;
}

/** Structured reason code identifiers emitted by transport-time calculations. */
export type TransportTimeReasonCodeId =
  | "ESTIMATE_NOT_GUARANTEED"
  | "MISSING_ROUTE_DURATION"
  | "ROUTE_UNAVAILABLE"
  | "INVALID_ROUTE_DURATION"
  | "INVALID_AS_OF_TIMESTAMP"
  | "INVALID_DISPATCH_TIMESTAMP"
  | "INVALID_STOCKOUT_TIMESTAMP"
  | "INVALID_ROUTE_RETRIEVED_AT"
  | "INVALID_COMPONENT_DURATION"
  | "INVALID_SAFETY_BUFFER"
  | "INVALID_DISPATCH_DELAY"
  | "DISPATCH_DELAYED"
  | "ARRIVAL_AFTER_DELIVERY_DEADLINE"
  | "ARRIVAL_AFTER_PREDICTED_STOCKOUT"
  | "TIGHT_DEADLINE_MARGIN"
  | "ALREADY_STOCKED_OUT"
  | "NO_PREDICTED_STOCKOUT_DEADLINE"
  | "UNCERTAIN_TRAVEL_ESTIMATE"
  | "UNCERTAIN_ETA_DEADLINE_RISK"
  | "SIMULATED_ROUTE_FALLBACK"
  | "CACHED_ROUTE_PROVENANCE_UNKNOWN"
  | "STALE_ROUTE_CACHE"
  | "MISSING_ROUTE_RETRIEVED_AT"
  | "COLD_CHAIN_HANDLING_APPLIED"
  | "COLD_CHAIN_TRANSIT_LIMIT_EXCEEDED"
  | "COLD_CHAIN_TRANSIT_UNVERIFIED"
  | "ALTERNATIVE_ROUTE_SELECTED_PRIMARY_UNAVAILABLE"
  | "ALTERNATIVE_ROUTE_AVOIDS_LATE_DELIVERY"
  | "ALTERNATIVE_ROUTE_SELECTED_FASTER"
  | "PRIMARY_ROUTE_RETAINED"
  | "NO_FEASIBLE_ROUTE_AVAILABLE";

export type ReasonSeverity = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW" | "INFO";

export interface TransportTimeReasonCode {
  readonly code: TransportTimeReasonCodeId;
  readonly severity: ReasonSeverity;
  readonly summary: string;
  readonly metrics?: Readonly<Record<string, number | string | boolean | null>>;
}

/** Optional explicit travel duration uncertainty bounds (in minutes). */
export interface TravelDurationRangeMinutes {
  readonly minMinutes: number;
  readonly maxMinutes: number;
}

/**
 * Route travel input compatible with `RouteDTO` plus optional uncertainty metadata
 * and alternative-route identifiers.
 */
export interface RouteEstimateInput {
  readonly routeId?: string;
  readonly label?: string;
  readonly isAlternative?: boolean;
  readonly originFacilityId?: string;
  readonly destinationFacilityId?: string;
  readonly straightLineDistanceKm?: number | null;
  readonly roadDistanceKm?: number | null;
  /** Road travel duration in minutes, or null/undefined when unavailable. */
  readonly travelDurationMinutes: number | null | undefined;
  readonly source: RouteSource;
  readonly originalSource?: Exclude<
    RouteSource,
    "CACHE" | "UNAVAILABLE"
  > | null;
  /** Timestamp when route estimate was retrieved (ISO-8601 UTC or Date). */
  readonly retrievedAt?: string | Date | null;
  /**
   * Optional symmetric uncertainty fraction (e.g. 0.25 means -15% / +25% or ±25%
   * around point estimate, bounded deterministically).
   */
  readonly uncertaintyFactor?: number | null;
  /** Optional explicit optimistic/pessimistic travel duration range in minutes. */
  readonly travelDurationRangeMinutes?: TravelDurationRangeMinutes | null;
  /** Optional flag indicating known traffic/weather/road uncertainty. */
  readonly hasTrafficOrWeatherUncertainty?: boolean;
}

/** Optional operational overrides/parameters for preparation, loading, and receiving times. */
export interface OperationalTimeOverrides {
  /** Override base dispatch preparation minutes. */
  readonly dispatchPreparationMinutes?: number;
  /** Additional preparation minutes (e.g. regulatory sign-off, batch verification). */
  readonly extraPreparationMinutes?: number;
  /** Override base loading & handling minutes. */
  readonly loadingHandlingMinutes?: number;
  /** Additional handling minutes (e.g. special handling). */
  readonly extraHandlingMinutes?: number;
  /** Override base receiving & check-in minutes. */
  readonly receivingMinutes?: number;
  /** Additional receiving minutes (e.g. quality inspection). */
  readonly extraReceivingMinutes?: number;
}

/** Optional shipment handling characteristics that deterministically add handling time. */
export interface ShipmentHandlingContext {
  /** Number of units being transferred (used for optional quantity-scaled loading/receiving). */
  readonly quantityUnits?: number;
  /** Whether medicine requires cold-chain packing & verification. */
  readonly requiresColdChain?: boolean;
  /** Whether medicine requires special/controlled handling. */
  readonly requiresSpecialHandling?: boolean;
  /** Optional hard limit on total transit duration for cold-chain stability (minutes). */
  readonly maxColdChainTransitMinutes?: number | null;
}

/** Configurable parameters for transportation time intelligence. */
export interface TransportTimeConfig {
  /** Base dispatch preparation time in minutes (default 30). */
  readonly baseDispatchPreparationMinutes: number;
  /** Base loading and handling time in minutes (default 20). */
  readonly baseLoadingHandlingMinutes: number;
  /** Base receiving and intake verification time in minutes (default 20). */
  readonly baseReceivingMinutes: number;
  /** Additional preparation time for cold-chain conditioning/packing (default 15). */
  readonly coldChainPreparationMinutes: number;
  /** Additional loading/handling time for cold-chain loading (default 10). */
  readonly coldChainHandlingMinutes: number;
  /** Additional receiving time for cold-chain temperature verification (default 10). */
  readonly coldChainReceivingMinutes: number;
  /** Additional handling time for special/controlled medicines (default 10). */
  readonly specialHandlingMinutes: number;
  /** Extra loading minutes per `quantityBlockUnits` transferred (default 5 per 500 units, capped). */
  readonly loadingMinutesPerQuantityBlock: number;
  /** Extra receiving minutes per `quantityBlockUnits` transferred (default 5 per 500 units, capped). */
  readonly receivingMinutesPerQuantityBlock: number;
  /** Unit block size for quantity scaling (default 500). */
  readonly quantityBlockUnits: number;
  /** Maximum quantity-scaled loading/receiving overhead in minutes (default 60). */
  readonly maxQuantityScaledMinutes: number;
  /** Default delivery safety buffer before predicted stockout in minutes (default 180 = 3h). */
  readonly defaultSafetyBufferMinutes: number;
  /** Margin threshold in minutes below which an ON_TIME delivery is classified ON_TIME_TIGHT (default 120 = 2h). */
  readonly tightDeadlineMarginMinutes: number;
  /** Maximum age in minutes for CACHE route before being flagged stale (default 360 = 6h). */
  readonly maxRouteCacheAgeMinutes: number;
  /** Default symmetric uncertainty factor applied to SIMULATED routes (default 0.25). */
  readonly simulatedRouteUncertaintyFactor: number;
  /** Default symmetric uncertainty factor applied to stale CACHE routes (default 0.20). */
  readonly staleCacheUncertaintyFactor: number;
  /** Default symmetric uncertainty factor applied when traffic/weather uncertainty is flagged (default 0.20). */
  readonly trafficUncertaintyFactor: number;
  /** Default baseline uncertainty factor for fresh provider routes (default 0.10). */
  readonly providerBaselineUncertaintyFactor: number;
  /** Uncertainty spread ratio ((max - min) / point) above which travel is flagged UNCERTAIN_TRAVEL_ESTIMATE (default 0.30). */
  readonly uncertainSpreadThreshold: number;
}

/** Primary input for `calculateTransportTime`. */
export interface TransportTimeInput {
  /** Injected evaluation clock timestamp (ISO-8601 UTC or Date). Required unless `clock` is provided. */
  readonly asOf?: string | Date;
  /** Optional injected clock (fallback if `asOf` is omitted; never uses wall-clock Date.now()). */
  readonly clock?: TransportClock;
  /**
   * Planned baseline dispatch start timestamp (ISO-8601 UTC or Date).
   * Defaults to `asOf` when omitted.
   */
  readonly plannedDispatchAt?: string | Date;
  /**
   * Actual or rescheduled dispatch timestamp (ISO-8601 UTC or Date) if dispatch is delayed.
   * When later than `plannedDispatchAt`, delay is derived automatically.
   */
  readonly actualOrScheduledDispatchAt?: string | Date | null;
  /**
   * Explicit dispatch delay in minutes added to the effective dispatch start.
   * Must be >= 0.
   */
  readonly dispatchDelayMinutes?: number;
  /** Primary route travel estimate. */
  readonly route: RouteEstimateInput | null | undefined;
  /** Optional alternative routes to evaluate and compare against primary route. */
  readonly alternativeRoutes?: readonly RouteEstimateInput[];
  /**
   * Predicted recipient stockout timestamp (ISO-8601 UTC or Date), or `null` if
   * no stockout is predicted within the planning horizon.
   */
  readonly predictedStockoutAt: string | Date | null;
  readonly explicitDeliveryDeadlineAt?: string | Date | null;
  /**
   * Configured delivery safety buffer in minutes (`StockPolicy.deliverySafetyBufferMinutes`).
   * Defaults to `config.defaultSafetyBufferMinutes` when omitted.
   */
  readonly safetyBufferMinutes?: number;
  /** Explicit flag when recipient usable stock is already zero (`ALREADY_STOCKED_OUT`). */
  readonly isAlreadyStockedOut?: boolean;
  /** Optional overrides for preparation, loading/handling, and receiving times. */
  readonly operationalOverrides?: OperationalTimeOverrides;
  /** Optional shipment handling characteristics (cold-chain, quantity, special handling). */
  readonly handlingContext?: ShipmentHandlingContext;
  /** Optional configuration overrides. */
  readonly config?: Partial<TransportTimeConfig>;
}

/** Detailed breakdown of the four ETA components and total ETA. */
export interface TransportTimeBreakdown {
  /** 1. Dispatch preparation time (minutes). */
  readonly dispatchPreparationMinutes: number;
  /** 2. Loading and handling time (minutes). */
  readonly loadingHandlingMinutes: number;
  /** 3. Road travel time (minutes), or null when route duration is missing/invalid. */
  readonly travelMinutes: number | null;
  /** 4. Receiving and intake time (minutes). */
  readonly receivingMinutes: number;
  /**
   * 5. Total estimated delivery time = Preparation + Travel + Handling + Receiving (minutes),
   * or null when travelMinutes is unavailable or any component is invalid.
   */
  readonly totalEtaMinutes: number | null;
  /** Optimistic lower bound of total ETA in minutes, or null when ETA is unavailable. */
  readonly minTotalEtaMinutes: number | null;
  /** Pessimistic upper bound of total ETA in minutes, or null when ETA is unavailable. */
  readonly maxTotalEtaMinutes: number | null;
  /** Travel-only uncertainty range in minutes, or null when travel duration is unavailable. */
  readonly travelRangeMinutes: TravelDurationRangeMinutes | null;
  /** Travel uncertainty spread ratio: (maxTravel - minTravel) / travelMinutes, or null. */
  readonly travelUncertaintySpreadRatio: number | null;
  /** Whether travel estimate is flagged as uncertain. */
  readonly isTravelUncertain: boolean;
}

/** Dispatch timing and delay analysis. */
export interface DispatchTimingResult {
  readonly plannedDispatchAt: ISODateTime | null;
  readonly effectiveDispatchAt: ISODateTime | null;
  readonly dispatchDelayMinutes: number;
  readonly isDispatchDelayed: boolean;
  /** Total elapsed minutes from plannedDispatchAt to expectedArrivalAt (delay + totalEta). */
  readonly totalElapsedFromPlannedDispatchMinutes: number | null;
}

/** Expected arrival range (non-guaranteed estimate). */
export interface ExpectedArrivalWindow {
  readonly earliestAt: ISODateTime | null;
  readonly pointEstimateAt: ISODateTime | null;
  readonly latestAt: ISODateTime | null;
}

/** Deadline, margin, and late-delivery classification result. */
export interface DeadlineEvaluationResult {
  /** 6. Expected arrival timestamp (point estimate, ISO-8601 UTC), or null. */
  readonly expectedArrivalAt: ISODateTime | null;
  /** Expected arrival window reflecting travel uncertainty bounds. */
  readonly expectedArrivalWindow: ExpectedArrivalWindow;
  /** Predicted stockout timestamp normalized to ISO-8601 UTC, or null. */
  readonly predictedStockoutAt: ISODateTime | null;
  /** Configured safety buffer applied in minutes. */
  readonly safetyBufferMinutes: number | null;
  /** 7. Delivery deadline = predictedStockoutAt - safetyBufferMinutes (ISO-8601 UTC), or null. */
  readonly deliveryDeadlineAt: ISODateTime | null;
  /** 8. Deadline margin = deliveryDeadlineAt - expectedArrivalAt (minutes), or null. */
  readonly deadlineMarginMinutes: number | null;
  /** Pessimistic deadline margin using latestAt arrival bound (minutes), or null. */
  readonly pessimisticDeadlineMarginMinutes: number | null;
  /** Minutes late (positive when deadlineMarginMinutes < 0, 0 when on time, null when unknown). */
  readonly lateByMinutes: number | null;
  /** Whether point-estimate arrival is strictly after deliveryDeadlineAt. */
  readonly isLate: boolean | null;
  /** Whether point-estimate arrival is strictly after predictedStockoutAt. */
  readonly arrivesAfterPredictedStockout: boolean | null;
  /** Whether point estimate is on time but pessimistic bound breaches deadline. */
  readonly hasUncertainDeadlineRisk: boolean;
  /** Canonical 3-value feasibility aligned with TransportEstimateDTO. */
  readonly feasibility: DeliveryFeasibility;
  /** 9. Granular late-delivery classification. */
  readonly lateDeliveryClassification: LateDeliveryClassification;
  /** Cold-chain transit limit check (null if no maxColdChainTransitMinutes configured). */
  readonly exceedsColdChainTransitLimit: boolean | null;
}

/** 10. ETA confidence and data-quality indicator. */
export interface EtaConfidenceIndicator {
  readonly confidence: EtaConfidenceLevel;
  readonly dataQuality: EtaDataQuality;
  /** Deterministic score in [0, 1]. */
  readonly confidenceScore: number;
  readonly provenance: EtaProvenance;
  readonly routeSource: RouteSource;
  readonly routeRetrievedAt: ISODateTime | null;
  readonly routeAgeMinutes: number | null;
  readonly isRouteCacheStale: boolean;
  readonly factors: readonly string[];
}

/** Summary of a single evaluated route candidate (primary or alternative). */
export interface EvaluatedRouteOption {
  readonly routeId: string;
  readonly label: string;
  readonly isAlternative: boolean;
  readonly source: RouteSource;
  readonly travelMinutes: number | null;
  readonly totalEtaMinutes: number | null;
  readonly expectedArrivalAt: ISODateTime | null;
  readonly deadlineMarginMinutes: number | null;
  readonly feasibility: DeliveryFeasibility;
  readonly lateDeliveryClassification: LateDeliveryClassification;
  readonly confidence: EtaConfidenceLevel;
  readonly confidenceScore: number;
  readonly isTravelUncertain: boolean;
  readonly exceedsColdChainTransitLimit: boolean | null;
}

/** Alternative route comparison and selection summary. */
export interface AlternativeRouteComparison {
  readonly evaluatedCount: number;
  readonly selectedRouteId: string;
  readonly selectedIsAlternative: boolean;
  readonly selectionReasonCode: TransportTimeReasonCodeId;
  readonly primaryRouteSummary: EvaluatedRouteOption;
  readonly alternativeSummaries: readonly EvaluatedRouteOption[];
  /** Minutes saved by selected alternative compared to primary (positive if faster, null if incomparable). */
  readonly timeSavedMinutesVsPrimary: number | null;
}

/** Complete output of `calculateTransportTime`. */
export interface TransportTimeResult {
  /** Evaluation timestamp from injected clock (ISO-8601 UTC), or null if invalid. */
  readonly calculatedAt: ISODateTime | null;
  /** Explicit non-guarantee invariant: estimated ETAs are NEVER guaranteed delivery times. */
  readonly isGuaranteed: false;
  readonly estimateDisclaimer: string;
  /** Selected route metadata. */
  readonly selectedRouteId: string;
  readonly selectedRouteSource: RouteSource;
  readonly selectedRouteRetrievedAt: ISODateTime | null;
  /** 1–5. Component & total ETA breakdown. */
  readonly breakdown: TransportTimeBreakdown;
  /** Dispatch baseline & delay analysis. */
  readonly dispatch: DispatchTimingResult;
  /** 6–9. Arrival, deadline, margin, feasibility, and late-delivery classification. */
  readonly deadline: DeadlineEvaluationResult;
  /** 10. Confidence and data-quality indicator. */
  readonly confidenceIndicator: EtaConfidenceIndicator;
  /** Alternative route comparison (populated whenever alternativeRoutes are provided). */
  readonly routeComparison: AlternativeRouteComparison | null;
  /** Shared contract DTO projection (ready for API/redistribution integration). */
  readonly transportEstimateDto: TransportEstimateDTO;
  /** Structured reason codes explaining every adjustment, risk, and fallback. */
  readonly reasonCodes: readonly TransportTimeReasonCode[];
  /** Explicit assumptions documented for auditability. */
  readonly assumptions: readonly string[];
}
