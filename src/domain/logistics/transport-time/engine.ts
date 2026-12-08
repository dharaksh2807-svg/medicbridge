/**
 * MediBridge — Phase 3B: Transportation Time Intelligence
 * Main deterministic orchestration engine for single-route and alternative-route
 * transportation time, arrival, deadline margin, late-delivery classification,
 * and ETA confidence evaluation.
 */

import type { ISODateTime, TransportEstimateDTO } from "@/contracts/dto";
import {
  ESTIMATE_NON_GUARANTEE_DISCLAIMER,
  createTransportTimeConfig,
} from "./config";
import {
  buildTransportTimeBreakdown,
  calculateDispatchPreparationMinutes,
  calculateLoadingHandlingMinutes,
  calculateReceivingMinutes,
  calculateTravelTime,
} from "./components";
import { evaluateDeliveryDeadline } from "./deadline";
import { evaluateEtaConfidence } from "./confidence";
import {
  addMinutesToEpoch,
  diffMinutes,
  isValidNonNegativeDuration,
  parseStrictTimestamp,
  resolveInjectedAsOf,
  roundTo,
} from "./time-utils";
import type {
  AlternativeRouteComparison,
  DeadlineEvaluationResult,
  DeliveryFeasibility,
  DispatchTimingResult,
  EtaConfidenceIndicator,
  EvaluatedRouteOption,
  RouteEstimateInput,
  TransportTimeBreakdown,
  TransportTimeConfig,
  TransportTimeInput,
  TransportTimeReasonCode,
  TransportTimeReasonCodeId,
  TransportTimeResult,
} from "./types";

interface InternalDispatchResolution {
  readonly plannedDispatchEpochMs: number | null;
  readonly plannedDispatchIso: ISODateTime | null;
  readonly effectiveDispatchEpochMs: number | null;
  readonly effectiveDispatchIso: ISODateTime | null;
  readonly dispatchDelayMinutes: number;
  readonly isDispatchDelayed: boolean;
  readonly hasInvalidDispatchInput: boolean;
  readonly reasons: readonly TransportTimeReasonCode[];
}

interface SingleRouteEvaluation {
  readonly routeId: string;
  readonly label: string;
  readonly isAlternative: boolean;
  readonly breakdown: TransportTimeBreakdown;
  readonly deadline: DeadlineEvaluationResult;
  readonly confidenceIndicator: EtaConfidenceIndicator;
  readonly reasons: readonly TransportTimeReasonCode[];
}

function resolveDispatchTiming(
  input: TransportTimeInput,
  asOfEpochMs: number | null,
  asOfIso: ISODateTime | null,
): InternalDispatchResolution {
  const reasons: TransportTimeReasonCode[] = [];
  let hasInvalidDispatchInput = false;

  // Planned dispatch defaults to asOf
  let plannedDispatchEpochMs: number | null = asOfEpochMs;
  let plannedDispatchIso: ISODateTime | null = asOfIso;

  if (input.plannedDispatchAt !== undefined) {
    const parsedPlanned = parseStrictTimestamp(input.plannedDispatchAt);
    if (!parsedPlanned.valid) {
      hasInvalidDispatchInput = true;
      plannedDispatchEpochMs = null;
      plannedDispatchIso = null;
      reasons.push({
        code: "INVALID_DISPATCH_TIMESTAMP",
        severity: "HIGH",
        summary: `Planned dispatch timestamp is invalid: ${parsedPlanned.reason}`,
      });
    } else {
      plannedDispatchEpochMs = parsedPlanned.epochMs;
      plannedDispatchIso = parsedPlanned.iso;
    }
  }

  // Optional actual/scheduled dispatch timestamp
  let scheduledEpochMs: number | null = null;
  if (
    input.actualOrScheduledDispatchAt !== undefined &&
    input.actualOrScheduledDispatchAt !== null
  ) {
    const parsedScheduled = parseStrictTimestamp(
      input.actualOrScheduledDispatchAt,
    );
    if (!parsedScheduled.valid) {
      hasInvalidDispatchInput = true;
      reasons.push({
        code: "INVALID_DISPATCH_TIMESTAMP",
        severity: "HIGH",
        summary: `Actual/scheduled dispatch timestamp is invalid: ${parsedScheduled.reason}`,
      });
    } else {
      scheduledEpochMs = parsedScheduled.epochMs;
    }
  }

  // Optional explicit delay minutes
  let explicitDelayMinutes = 0;
  if (input.dispatchDelayMinutes !== undefined) {
    if (!isValidNonNegativeDuration(input.dispatchDelayMinutes)) {
      hasInvalidDispatchInput = true;
      reasons.push({
        code: "INVALID_DISPATCH_DELAY",
        severity: "HIGH",
        summary: "Dispatch delay minutes must be a non-negative finite number.",
        metrics: {
          rawDispatchDelayMinutes: Number.isFinite(input.dispatchDelayMinutes)
            ? input.dispatchDelayMinutes
            : null,
        },
      });
    } else {
      explicitDelayMinutes = roundTo(input.dispatchDelayMinutes, 2);
    }
  }

  if (hasInvalidDispatchInput || plannedDispatchEpochMs === null) {
    return {
      plannedDispatchEpochMs,
      plannedDispatchIso,
      effectiveDispatchEpochMs: null,
      effectiveDispatchIso: null,
      dispatchDelayMinutes: explicitDelayMinutes,
      isDispatchDelayed: explicitDelayMinutes > 0,
      hasInvalidDispatchInput: true,
      reasons,
    };
  }

  const scheduleShiftMinutes =
    scheduledEpochMs !== null && scheduledEpochMs > plannedDispatchEpochMs
      ? diffMinutes(scheduledEpochMs, plannedDispatchEpochMs)
      : 0;

  const baseEffectiveMs =
    scheduledEpochMs !== null && scheduledEpochMs > plannedDispatchEpochMs
      ? scheduledEpochMs
      : plannedDispatchEpochMs;

  const effectiveDispatchIso = addMinutesToEpoch(
    baseEffectiveMs,
    explicitDelayMinutes,
  );
  const effectiveDispatchEpochMs =
    effectiveDispatchIso === null ? null : Date.parse(effectiveDispatchIso);

  const totalDispatchDelayMinutes = roundTo(
    scheduleShiftMinutes + explicitDelayMinutes,
    2,
  );
  const isDispatchDelayed = totalDispatchDelayMinutes > 0;

  if (isDispatchDelayed) {
    reasons.push({
      code: "DISPATCH_DELAYED",
      severity: "MEDIUM",
      summary: `Dispatch is delayed by ${totalDispatchDelayMinutes} minutes (planned ${plannedDispatchIso}, effective ${effectiveDispatchIso}).`,
      metrics: {
        dispatchDelayMinutes: totalDispatchDelayMinutes,
        scheduleShiftMinutes,
        explicitDelayMinutes,
      },
    });
  }

  return {
    plannedDispatchEpochMs,
    plannedDispatchIso,
    effectiveDispatchEpochMs,
    effectiveDispatchIso,
    dispatchDelayMinutes: totalDispatchDelayMinutes,
    isDispatchDelayed,
    hasInvalidDispatchInput: effectiveDispatchEpochMs === null,
    reasons,
  };
}

function feasibilityRank(feasibility: DeliveryFeasibility): number {
  switch (feasibility) {
    case "ON_TIME":
      return 0;
    case "LATE":
      return 1;
    case "UNKNOWN":
    default:
      return 2;
  }
}

/**
 * Deterministic comparator for selecting the best route among primary and alternatives.
 * Priority:
 * 1. Cold-chain transit limit satisfied
 * 2. Feasibility (ON_TIME > LATE > UNKNOWN)
 * 3. Lower totalEtaMinutes
 * 4. Higher confidenceScore
 * 5. Primary before alternative
 * 6. Lexical routeId
 */
function compareEvaluatedRoutes(
  a: SingleRouteEvaluation,
  b: SingleRouteEvaluation,
): number {
  const aColdChainFail =
    a.deadline.exceedsColdChainTransitLimit === true ? 1 : 0;
  const bColdChainFail =
    b.deadline.exceedsColdChainTransitLimit === true ? 1 : 0;
  if (aColdChainFail !== bColdChainFail) {
    return aColdChainFail - bColdChainFail;
  }

  const aFeas = feasibilityRank(a.deadline.feasibility);
  const bFeas = feasibilityRank(b.deadline.feasibility);
  if (aFeas !== bFeas) {
    return aFeas - bFeas;
  }

  const aEta = a.breakdown.totalEtaMinutes ?? Number.POSITIVE_INFINITY;
  const bEta = b.breakdown.totalEtaMinutes ?? Number.POSITIVE_INFINITY;
  if (aEta !== bEta) {
    return aEta - bEta;
  }

  if (
    a.confidenceIndicator.confidenceScore !==
    b.confidenceIndicator.confidenceScore
  ) {
    return (
      b.confidenceIndicator.confidenceScore -
      a.confidenceIndicator.confidenceScore
    );
  }

  if (a.isAlternative !== b.isAlternative) {
    return a.isAlternative ? 1 : -1;
  }

  return a.routeId.localeCompare(b.routeId);
}

function toRouteSummary(
  evalResult: SingleRouteEvaluation,
): EvaluatedRouteOption {
  return {
    routeId: evalResult.routeId,
    label: evalResult.label,
    isAlternative: evalResult.isAlternative,
    source: evalResult.confidenceIndicator.routeSource,
    travelMinutes: evalResult.breakdown.travelMinutes,
    totalEtaMinutes: evalResult.breakdown.totalEtaMinutes,
    expectedArrivalAt: evalResult.deadline.expectedArrivalAt,
    deadlineMarginMinutes: evalResult.deadline.deadlineMarginMinutes,
    feasibility: evalResult.deadline.feasibility,
    lateDeliveryClassification: evalResult.deadline.lateDeliveryClassification,
    confidence: evalResult.confidenceIndicator.confidence,
    confidenceScore: evalResult.confidenceIndicator.confidenceScore,
    isTravelUncertain: evalResult.breakdown.isTravelUncertain,
    exceedsColdChainTransitLimit:
      evalResult.deadline.exceedsColdChainTransitLimit,
  };
}

function evaluateSingleRoute(
  route: RouteEstimateInput | null | undefined,
  routeId: string,
  label: string,
  isAlternative: boolean,
  input: TransportTimeInput,
  asOfEpochMs: number | null,
  dispatchResolution: InternalDispatchResolution,
  hasInvalidAsOf: boolean,
  config: TransportTimeConfig,
): SingleRouteEvaluation {
  const prep = calculateDispatchPreparationMinutes(
    input.handlingContext,
    input.operationalOverrides,
    config,
  );
  const handling = calculateLoadingHandlingMinutes(
    input.handlingContext,
    input.operationalOverrides,
    config,
  );
  const receiving = calculateReceivingMinutes(
    input.handlingContext,
    input.operationalOverrides,
    config,
  );
  const travel = calculateTravelTime(route, asOfEpochMs, config);

  const breakdown = buildTransportTimeBreakdown(
    prep,
    handling,
    travel,
    receiving,
  );

  const hasPriorBlockingInvalidInput =
    hasInvalidAsOf ||
    dispatchResolution.hasInvalidDispatchInput ||
    !prep.valid ||
    !handling.valid ||
    !receiving.valid;

  const deadlineEval = evaluateDeliveryDeadline({
    asOfEpochMs,
    effectiveDispatchEpochMs: dispatchResolution.effectiveDispatchEpochMs,
    breakdown,
    predictedStockoutAt: input.predictedStockoutAt,
    explicitDeliveryDeadlineAt: input.explicitDeliveryDeadlineAt,
    safetyBufferMinutes: input.safetyBufferMinutes,
    isAlreadyStockedOut: input.isAlreadyStockedOut,
    handlingContext: input.handlingContext,
    config,
    hasPriorBlockingInvalidInput,
  });

  const confidenceIndicator = evaluateEtaConfidence({
    travel,
    breakdown,
    isDispatchDelayed: dispatchResolution.isDispatchDelayed,
    hasBlockingInvalidInput:
      hasPriorBlockingInvalidInput ||
      deadlineEval.deadline.feasibility === "UNKNOWN",
    config,
  });

  const reasons: TransportTimeReasonCode[] = [
    ...prep.reasons,
    ...handling.reasons,
    ...receiving.reasons,
    ...travel.reasons,
    ...deadlineEval.reasons,
  ];

  if (input.handlingContext?.requiresColdChain) {
    reasons.push({
      code: "COLD_CHAIN_HANDLING_APPLIED",
      severity: "INFO",
      summary:
        "Cold-chain preparation, loading, and temperature-verification handling durations were applied.",
      metrics: {
        dispatchPreparationMinutes: breakdown.dispatchPreparationMinutes,
        loadingHandlingMinutes: breakdown.loadingHandlingMinutes,
        receivingMinutes: breakdown.receivingMinutes,
      },
    });
  }

  return {
    routeId,
    label,
    isAlternative,
    breakdown,
    deadline: deadlineEval.deadline,
    confidenceIndicator,
    reasons,
  };
}

/**
 * Projects a domain `TransportTimeResult` (or breakdown + deadline) onto the
 * shared `TransportEstimateDTO` contract (`src/contracts/dto.ts`).
 */
export function toTransportEstimateDTO(
  breakdown: TransportTimeBreakdown,
  deadline: DeadlineEvaluationResult,
): TransportEstimateDTO {
  return {
    preparationMinutes: breakdown.dispatchPreparationMinutes,
    handlingMinutes: breakdown.loadingHandlingMinutes,
    travelMinutes: breakdown.travelMinutes ?? 0,
    receivingMinutes: breakdown.receivingMinutes,
    totalEtaMinutes: breakdown.totalEtaMinutes,
    expectedArrivalAt: deadline.expectedArrivalAt,
    deliveryDeadlineAt: deadline.deliveryDeadlineAt,
    deadlineMarginMinutes: deadline.deadlineMarginMinutes,
    feasibility: deadline.feasibility,
  };
}

/**
 * Main Phase 3B entry point.
 * Calculates all 10 transportation time intelligence outputs deterministically,
 * handles missing route durations, invalid timestamps, delayed dispatch,
 * alternative routes, arrival after deadline, and uncertain travel estimates.
 */
export function calculateTransportTime(
  input: TransportTimeInput,
): TransportTimeResult {
  const config = createTransportTimeConfig(input.config);
  const topReasons: TransportTimeReasonCode[] = [];

  // 1. Resolve injected clock (never Date.now())
  const asOfParsed = resolveInjectedAsOf(input.asOf, input.clock);
  const hasInvalidAsOf = !asOfParsed.valid;
  const asOfEpochMs = asOfParsed.valid ? asOfParsed.epochMs : null;
  const asOfIso = asOfParsed.valid ? asOfParsed.iso : null;

  if (!asOfParsed.valid) {
    topReasons.push({
      code: "INVALID_AS_OF_TIMESTAMP",
      severity: "HIGH",
      summary: `Evaluation clock (asOf) is invalid: ${asOfParsed.reason}`,
    });
  }

  // 2. Resolve dispatch baseline and delay
  const dispatchResolution = resolveDispatchTiming(input, asOfEpochMs, asOfIso);
  topReasons.push(...dispatchResolution.reasons);

  // 3. Evaluate primary route
  const primaryRouteId = input.route?.routeId ?? "primary-route";
  const primaryLabel = input.route?.label ?? "Primary route";
  const primaryEval = evaluateSingleRoute(
    input.route,
    primaryRouteId,
    primaryLabel,
    false,
    input,
    asOfEpochMs,
    dispatchResolution,
    hasInvalidAsOf,
    config,
  );

  // 4. Evaluate alternative routes if provided
  let selectedEval = primaryEval;
  let routeComparison: AlternativeRouteComparison | null = null;

  if (input.alternativeRoutes && input.alternativeRoutes.length > 0) {
    const alternativeEvals = input.alternativeRoutes.map((altRoute, index) =>
      evaluateSingleRoute(
        altRoute,
        altRoute.routeId ?? `alternative-route-${index + 1}`,
        altRoute.label ?? `Alternative route ${index + 1}`,
        true,
        input,
        asOfEpochMs,
        dispatchResolution,
        hasInvalidAsOf,
        config,
      ),
    );

    const allCandidates = [primaryEval, ...alternativeEvals];
    const sorted = [...allCandidates].sort(compareEvaluatedRoutes);
    selectedEval = sorted[0];

    let selectionReasonCode: TransportTimeReasonCodeId;
    let selectionSummary: string;

    if (selectedEval.breakdown.totalEtaMinutes === null) {
      selectionReasonCode = "NO_FEASIBLE_ROUTE_AVAILABLE";
      selectionSummary =
        "Neither the primary route nor any alternative route has a valid travel duration.";
    } else if (!selectedEval.isAlternative) {
      selectionReasonCode = "PRIMARY_ROUTE_RETAINED";
      selectionSummary = `Primary route (${primaryEval.routeId}) retained as the optimal option.`;
    } else if (primaryEval.breakdown.totalEtaMinutes === null) {
      selectionReasonCode = "ALTERNATIVE_ROUTE_SELECTED_PRIMARY_UNAVAILABLE";
      selectionSummary = `Selected alternative route (${selectedEval.routeId}) because primary route duration is unavailable.`;
    } else if (
      (primaryEval.deadline.feasibility === "LATE" ||
        primaryEval.deadline.exceedsColdChainTransitLimit === true) &&
      selectedEval.deadline.feasibility === "ON_TIME" &&
      selectedEval.deadline.exceedsColdChainTransitLimit !== true
    ) {
      selectionReasonCode = "ALTERNATIVE_ROUTE_AVOIDS_LATE_DELIVERY";
      selectionSummary = `Selected alternative route (${selectedEval.routeId}) because it meets delivery/cold-chain constraints while primary route does not.`;
    } else {
      selectionReasonCode = "ALTERNATIVE_ROUTE_SELECTED_FASTER";
      selectionSummary = `Selected alternative route (${selectedEval.routeId}) with shorter estimated delivery time (${selectedEval.breakdown.totalEtaMinutes} min vs primary ${primaryEval.breakdown.totalEtaMinutes} min).`;
    }

    topReasons.push({
      code: selectionReasonCode,
      severity:
        selectionReasonCode === "NO_FEASIBLE_ROUTE_AVAILABLE" ? "HIGH" : "INFO",
      summary: selectionSummary,
      metrics: {
        selectedRouteId: selectedEval.routeId,
        primaryTotalEtaMinutes: primaryEval.breakdown.totalEtaMinutes,
        selectedTotalEtaMinutes: selectedEval.breakdown.totalEtaMinutes,
      },
    });

    const timeSavedMinutesVsPrimary =
      primaryEval.breakdown.totalEtaMinutes !== null &&
      selectedEval.breakdown.totalEtaMinutes !== null
        ? roundTo(
            primaryEval.breakdown.totalEtaMinutes -
              selectedEval.breakdown.totalEtaMinutes,
            2,
          )
        : null;

    routeComparison = {
      evaluatedCount: allCandidates.length,
      selectedRouteId: selectedEval.routeId,
      selectedIsAlternative: selectedEval.isAlternative,
      selectionReasonCode,
      primaryRouteSummary: toRouteSummary(primaryEval),
      alternativeSummaries: alternativeEvals.map(toRouteSummary),
      timeSavedMinutesVsPrimary,
    };
  }

  // 5. Build dispatch timing summary with selected total ETA
  const totalElapsedFromPlannedDispatchMinutes =
    selectedEval.breakdown.totalEtaMinutes !== null &&
    !dispatchResolution.hasInvalidDispatchInput
      ? roundTo(
          dispatchResolution.dispatchDelayMinutes +
            selectedEval.breakdown.totalEtaMinutes,
          2,
        )
      : null;

  const dispatch: DispatchTimingResult = {
    plannedDispatchAt: dispatchResolution.plannedDispatchIso,
    effectiveDispatchAt: dispatchResolution.effectiveDispatchIso,
    dispatchDelayMinutes: dispatchResolution.dispatchDelayMinutes,
    isDispatchDelayed: dispatchResolution.isDispatchDelayed,
    totalElapsedFromPlannedDispatchMinutes,
  };

  // 6. Always append explicit non-guarantee reason code
  const reasonCodes: TransportTimeReasonCode[] = [
    ...topReasons,
    ...selectedEval.reasons,
    {
      code: "ESTIMATE_NOT_GUARANTEED",
      severity: "INFO",
      summary: ESTIMATE_NON_GUARANTEE_DISCLAIMER,
      metrics: {
        isGuaranteed: false,
        routeSource: selectedEval.confidenceIndicator.routeSource,
      },
    },
  ];

  // 7. Document explicit operational assumptions
  const assumptions: string[] = [
    "Total ETA = dispatchPreparationMinutes + loadingHandlingMinutes + travelMinutes + receivingMinutes.",
    "Delivery deadline = predictedStockoutAt - configured safetyBufferMinutes.",
    "Deadline margin = deliveryDeadlineAt - expectedArrivalAt (positive or zero indicates ON_TIME; negative indicates LATE).",
    ESTIMATE_NON_GUARANTEE_DISCLAIMER,
    `All timestamps are evaluated in UTC against injected clock (${asOfIso ?? "INVALID_CLOCK"}) without wall-clock Date.now().`,
  ];

  if (dispatch.isDispatchDelayed) {
    assumptions.push(
      `Dispatch delay of ${dispatch.dispatchDelayMinutes} minutes shifts effective departure from ${dispatch.plannedDispatchAt} to ${dispatch.effectiveDispatchAt}.`,
    );
  }
  if (selectedEval.confidenceIndicator.routeSource === "SIMULATED") {
    assumptions.push(
      "Travel duration is sourced from a deterministic simulated fallback and has wider uncertainty bounds than live routing.",
    );
  }

  return {
    calculatedAt: asOfIso,
    isGuaranteed: false,
    estimateDisclaimer: ESTIMATE_NON_GUARANTEE_DISCLAIMER,
    selectedRouteId: selectedEval.routeId,
    selectedRouteSource: selectedEval.confidenceIndicator.routeSource,
    selectedRouteRetrievedAt: selectedEval.confidenceIndicator.routeRetrievedAt,
    breakdown: selectedEval.breakdown,
    dispatch,
    deadline: selectedEval.deadline,
    confidenceIndicator: selectedEval.confidenceIndicator,
    routeComparison,
    transportEstimateDto: toTransportEstimateDTO(
      selectedEval.breakdown,
      selectedEval.deadline,
    ),
    reasonCodes,
    assumptions,
  };
}
