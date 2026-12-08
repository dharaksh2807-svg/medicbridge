/**
 * MediBridge — Phase 3B: Transportation Time Intelligence
 * Public barrel exports for `src/domain/logistics/transport-time`.
 */

export {
  DEFAULT_TRANSPORT_TIME_CONFIG,
  ESTIMATE_NON_GUARANTEE_DISCLAIMER,
  TransportTimeConfigValidationError,
  createTransportTimeConfig,
} from "./config";

export {
  MS_PER_MINUTE,
  addMinutesToEpoch,
  diffMinutes,
  isValidNonNegativeDuration,
  parseStrictTimestamp,
  resolveInjectedAsOf,
  roundTo,
} from "./time-utils";
export type {
  InvalidTimestamp,
  ParsedTimestamp,
  TimestampParseResult,
} from "./time-utils";

export {
  buildTransportTimeBreakdown,
  calculateDispatchPreparationMinutes,
  calculateLoadingHandlingMinutes,
  calculateReceivingMinutes,
  calculateTotalEtaMinutes,
  calculateTravelTime,
} from "./components";
export type {
  ComponentDurationResult,
  TravelTimeEvaluation,
} from "./components";

export {
  calculateDeadlineMarginMinutes,
  calculateDeliveryDeadline,
  evaluateDeliveryDeadline,
} from "./deadline";
export type {
  DeadlineCalculationParams,
  DeadlineEvaluationOutput,
} from "./deadline";

export { evaluateEtaConfidence } from "./confidence";
export type { ConfidenceEvaluationParams } from "./confidence";

export { calculateTransportTime, toTransportEstimateDTO } from "./engine";

export type {
  AlternativeRouteComparison,
  DeadlineEvaluationResult,
  DeliveryFeasibility,
  DispatchTimingResult,
  EtaConfidenceIndicator,
  EtaConfidenceLevel,
  EtaDataQuality,
  EtaProvenance,
  EvaluatedRouteOption,
  ExpectedArrivalWindow,
  LateDeliveryClassification,
  OperationalTimeOverrides,
  ReasonSeverity,
  RouteEstimateInput,
  RouteSource,
  ShipmentHandlingContext,
  TransportClock,
  TransportTimeBreakdown,
  TransportTimeConfig,
  TransportTimeInput,
  TransportTimeReasonCode,
  TransportTimeReasonCodeId,
  TransportTimeResult,
  TravelDurationRangeMinutes,
} from "./types";
