/**
 * MediBridge — Phase 3B: Transportation Time Intelligence
 * Pure calculators for:
 * 6. Expected arrival timestamp (and uncertainty window)
 * 7. Delivery deadline = Predicted stockout time - configured safety buffer
 * 8. Deadline margin = Delivery deadline - Expected arrival
 * 9. Late-delivery classification & canonical feasibility
 */

import type { ISODateTime } from "@/contracts/dto";
import type {
  DeadlineEvaluationResult,
  DeliveryFeasibility,
  ExpectedArrivalWindow,
  LateDeliveryClassification,
  ShipmentHandlingContext,
  TransportTimeBreakdown,
  TransportTimeConfig,
  TransportTimeReasonCode,
} from "./types";
import {
  addMinutesToEpoch,
  diffMinutes,
  isValidNonNegativeDuration,
  parseStrictTimestamp,
  roundTo,
} from "./time-utils";

export interface DeadlineCalculationParams {
  readonly asOfEpochMs: number | null;
  readonly effectiveDispatchEpochMs: number | null;
  readonly breakdown: TransportTimeBreakdown;
  readonly predictedStockoutAt: string | Date | null;
  readonly explicitDeliveryDeadlineAt?: string | Date | null;
  readonly safetyBufferMinutes: number | undefined;
  readonly isAlreadyStockedOut?: boolean;
  readonly handlingContext?: ShipmentHandlingContext;
  readonly config: TransportTimeConfig;
  readonly hasPriorBlockingInvalidInput: boolean;
}

export interface DeadlineEvaluationOutput {
  readonly deadline: DeadlineEvaluationResult;
  readonly reasons: readonly TransportTimeReasonCode[];
}

/**
 * 7. Pure helper: Delivery deadline = Predicted stockout time - configured safety buffer.
 */
export function calculateDeliveryDeadline(
  predictedStockoutEpochMs: number,
  safetyBufferMinutes: number,
): ISODateTime | null {
  if (
    !Number.isFinite(predictedStockoutEpochMs) ||
    !isValidNonNegativeDuration(safetyBufferMinutes)
  ) {
    return null;
  }
  return addMinutesToEpoch(predictedStockoutEpochMs, -safetyBufferMinutes);
}

/**
 * 8. Pure helper: Deadline margin = Delivery deadline - Expected arrival (minutes).
 */
export function calculateDeadlineMarginMinutes(
  deliveryDeadlineEpochMs: number,
  expectedArrivalEpochMs: number,
): number | null {
  if (
    !Number.isFinite(deliveryDeadlineEpochMs) ||
    !Number.isFinite(expectedArrivalEpochMs)
  ) {
    return null;
  }
  return diffMinutes(deliveryDeadlineEpochMs, expectedArrivalEpochMs);
}

/**
 * Evaluates expected arrival, delivery deadline, deadline margin, and
 * late-delivery classification deterministically.
 */
export function evaluateDeliveryDeadline(
  params: DeadlineCalculationParams,
): DeadlineEvaluationOutput {
  const {
    asOfEpochMs,
    effectiveDispatchEpochMs,
    breakdown,
    predictedStockoutAt,
    explicitDeliveryDeadlineAt,
    safetyBufferMinutes,
    isAlreadyStockedOut = false,
    handlingContext,
    config,
    hasPriorBlockingInvalidInput,
  } = params;

  const reasons: TransportTimeReasonCode[] = [];

  // 1. Validate safety buffer
  const resolvedSafetyBuffer =
    safetyBufferMinutes !== undefined
      ? safetyBufferMinutes
      : config.defaultSafetyBufferMinutes;
  const safetyBufferValid = isValidNonNegativeDuration(resolvedSafetyBuffer);

  if (!safetyBufferValid) {
    reasons.push({
      code: "INVALID_SAFETY_BUFFER",
      severity: "HIGH",
      summary:
        "Configured safety buffer must be a non-negative finite number of minutes.",
      metrics: {
        rawSafetyBufferMinutes: Number.isFinite(resolvedSafetyBuffer)
          ? resolvedSafetyBuffer
          : null,
      },
    });
  }

  // 2. Validate predicted stockout timestamp (null is allowed: no predicted stockout)
  let stockoutEpochMs: number | null = null;
  let stockoutIso: ISODateTime | null = null;
  let stockoutInvalid = false;

  if (predictedStockoutAt !== null && predictedStockoutAt !== undefined) {
    const parsedStockout = parseStrictTimestamp(predictedStockoutAt);
    if (!parsedStockout.valid) {
      stockoutInvalid = true;
      reasons.push({
        code: "INVALID_STOCKOUT_TIMESTAMP",
        severity: "HIGH",
        summary: `Predicted stockout timestamp is invalid: ${parsedStockout.reason}`,
      });
    } else {
      stockoutEpochMs = parsedStockout.epochMs;
      stockoutIso = parsedStockout.iso;
    }
  }

  // 3. Calculate delivery deadline = predictedStockoutAt - safetyBufferMinutes
  let deliveryDeadlineEpochMs: number | null = null;
  let deliveryDeadlineAt: ISODateTime | null = null;

  if (stockoutEpochMs !== null && safetyBufferValid) {
    deliveryDeadlineAt = addMinutesToEpoch(
      stockoutEpochMs,
      -resolvedSafetyBuffer,
    );
    deliveryDeadlineEpochMs =
      deliveryDeadlineAt === null ? null : Date.parse(deliveryDeadlineAt);
  }

  if (explicitDeliveryDeadlineAt != null) {
    const explicit = parseStrictTimestamp(explicitDeliveryDeadlineAt);
    if (!explicit.valid) {
      stockoutInvalid = true;
      reasons.push({
        code: "INVALID_STOCKOUT_TIMESTAMP",
        severity: "HIGH",
        summary: "Explicit delivery deadline is invalid.",
      });
    } else {
      deliveryDeadlineEpochMs =
        deliveryDeadlineEpochMs === null
          ? explicit.epochMs
          : Math.min(deliveryDeadlineEpochMs, explicit.epochMs);
      deliveryDeadlineAt = new Date(deliveryDeadlineEpochMs).toISOString();
    }
  }

  // 4. Calculate expected arrival timestamp and uncertainty window
  let expectedArrivalEpochMs: number | null = null;
  let expectedArrivalAt: ISODateTime | null = null;
  let earliestAt: ISODateTime | null = null;
  let latestEpochMs: number | null = null;
  let latestAt: ISODateTime | null = null;

  if (
    !hasPriorBlockingInvalidInput &&
    effectiveDispatchEpochMs !== null &&
    breakdown.totalEtaMinutes !== null
  ) {
    expectedArrivalAt = addMinutesToEpoch(
      effectiveDispatchEpochMs,
      breakdown.totalEtaMinutes,
    );
    expectedArrivalEpochMs =
      expectedArrivalAt === null ? null : Date.parse(expectedArrivalAt);

    if (breakdown.minTotalEtaMinutes !== null) {
      earliestAt = addMinutesToEpoch(
        effectiveDispatchEpochMs,
        breakdown.minTotalEtaMinutes,
      );
    }
    if (breakdown.maxTotalEtaMinutes !== null) {
      latestAt = addMinutesToEpoch(
        effectiveDispatchEpochMs,
        breakdown.maxTotalEtaMinutes,
      );
      latestEpochMs = latestAt === null ? null : Date.parse(latestAt);
    }
  }

  const expectedArrivalWindow: ExpectedArrivalWindow = {
    earliestAt,
    pointEstimateAt: expectedArrivalAt,
    latestAt,
  };

  // 5. Cold-chain transit duration limit check (IMPLEMENTATION_CONTRACT.md §6)
  let exceedsColdChainTransitLimit: boolean | null = null;
  if (
    handlingContext?.requiresColdChain &&
    handlingContext.maxColdChainTransitMinutes !== undefined &&
    handlingContext.maxColdChainTransitMinutes !== null &&
    isValidNonNegativeDuration(handlingContext.maxColdChainTransitMinutes) &&
    breakdown.totalEtaMinutes !== null
  ) {
    exceedsColdChainTransitLimit =
      breakdown.totalEtaMinutes > handlingContext.maxColdChainTransitMinutes;
    if (exceedsColdChainTransitLimit) {
      reasons.push({
        code: "COLD_CHAIN_TRANSIT_LIMIT_EXCEEDED",
        severity: "CRITICAL",
        summary: `Estimated total delivery duration (${breakdown.totalEtaMinutes} min) exceeds max cold-chain transit limit (${handlingContext.maxColdChainTransitMinutes} min).`,
        metrics: {
          totalEtaMinutes: breakdown.totalEtaMinutes,
          maxColdChainTransitMinutes:
            handlingContext.maxColdChainTransitMinutes,
        },
      });
    }
  }

  if (
    handlingContext?.requiresColdChain &&
    exceedsColdChainTransitLimit === null
  ) {
    reasons.push({
      code: "COLD_CHAIN_TRANSIT_UNVERIFIED",
      severity: "HIGH",
      summary:
        "Cold-chain duration or limit is missing or invalid. Human review is required.",
    });
  }

  // 6. Compute deadline margin and pessimistic margin
  const deadlineMarginMinutes =
    deliveryDeadlineEpochMs !== null && expectedArrivalEpochMs !== null
      ? calculateDeadlineMarginMinutes(
          deliveryDeadlineEpochMs,
          expectedArrivalEpochMs,
        )
      : null;

  const pessimisticDeadlineMarginMinutes =
    deliveryDeadlineEpochMs !== null && latestEpochMs !== null
      ? calculateDeadlineMarginMinutes(deliveryDeadlineEpochMs, latestEpochMs)
      : null;

  // 7. Determine late-delivery classification & canonical feasibility
  const blockingInvalid =
    hasPriorBlockingInvalidInput ||
    asOfEpochMs === null ||
    effectiveDispatchEpochMs === null ||
    !safetyBufferValid ||
    stockoutInvalid ||
    (stockoutEpochMs !== null && deliveryDeadlineAt === null) ||
    breakdown.totalEtaMinutes === null ||
    expectedArrivalEpochMs === null;

  if (blockingInvalid || expectedArrivalEpochMs === null) {
    return {
      deadline: {
        expectedArrivalAt,
        expectedArrivalWindow,
        predictedStockoutAt: stockoutIso,
        safetyBufferMinutes: safetyBufferValid ? resolvedSafetyBuffer : null,
        deliveryDeadlineAt,
        deadlineMarginMinutes,
        pessimisticDeadlineMarginMinutes,
        lateByMinutes: null,
        isLate: null,
        arrivesAfterPredictedStockout: null,
        hasUncertainDeadlineRisk: false,
        feasibility: "UNKNOWN",
        lateDeliveryClassification: "UNKNOWN",
        exceedsColdChainTransitLimit,
      },
      reasons,
    };
  }

  const stockedOutNow =
    isAlreadyStockedOut ||
    (stockoutEpochMs !== null && stockoutEpochMs <= asOfEpochMs);

  if (stockedOutNow) {
    reasons.push({
      code: "ALREADY_STOCKED_OUT",
      severity: "CRITICAL",
      summary:
        "Recipient facility is already stocked out; prioritize minimum-ETA rescue delivery rather than rejecting solely on elapsed deadline.",
      metrics: {
        totalEtaMinutes: breakdown.totalEtaMinutes,
        deadlineMarginMinutes,
      },
    });

    const isLate =
      deadlineMarginMinutes !== null ? deadlineMarginMinutes < 0 : false;
    const lateByMinutes =
      deadlineMarginMinutes !== null && deadlineMarginMinutes < 0
        ? roundTo(Math.abs(deadlineMarginMinutes), 2)
        : 0;
    const arrivesAfterPredictedStockout =
      stockoutEpochMs !== null
        ? expectedArrivalEpochMs > stockoutEpochMs
        : true;

    return {
      deadline: {
        expectedArrivalAt,
        expectedArrivalWindow,
        predictedStockoutAt: stockoutIso,
        safetyBufferMinutes: resolvedSafetyBuffer,
        deliveryDeadlineAt,
        deadlineMarginMinutes,
        pessimisticDeadlineMarginMinutes,
        lateByMinutes,
        isLate,
        arrivesAfterPredictedStockout,
        hasUncertainDeadlineRisk:
          pessimisticDeadlineMarginMinutes !== null &&
          pessimisticDeadlineMarginMinutes < 0,
        feasibility: isLate ? "LATE" : "ON_TIME",
        lateDeliveryClassification: "ALREADY_STOCKED_OUT_RESCUE",
        exceedsColdChainTransitLimit,
      },
      reasons,
    };
  }

  // No predicted stockout within planning horizon (IMPLEMENTATION_CONTRACT.md §6)
  if (deliveryDeadlineEpochMs === null) {
    reasons.push({
      code: "NO_PREDICTED_STOCKOUT_DEADLINE",
      severity: "INFO",
      summary:
        "No predicted stockout timestamp is set; ETA is computed without a stockout delivery deadline.",
      metrics: {
        totalEtaMinutes: breakdown.totalEtaMinutes,
      },
    });

    return {
      deadline: {
        expectedArrivalAt,
        expectedArrivalWindow,
        predictedStockoutAt: null,
        safetyBufferMinutes: resolvedSafetyBuffer,
        deliveryDeadlineAt: null,
        deadlineMarginMinutes: null,
        pessimisticDeadlineMarginMinutes: null,
        lateByMinutes: 0,
        isLate: false,
        arrivesAfterPredictedStockout: false,
        hasUncertainDeadlineRisk: false,
        feasibility: "ON_TIME",
        lateDeliveryClassification: "NO_STOCKOUT_DEADLINE",
        exceedsColdChainTransitLimit,
      },
      reasons,
    };
  }

  // Standard deadline evaluation (deadlineMarginMinutes is guaranteed non-null)
  const margin = deadlineMarginMinutes as number;
  const arrivesAfterPredictedStockout =
    stockoutEpochMs !== null && expectedArrivalEpochMs > stockoutEpochMs;

  if (margin < 0) {
    const lateByMinutes = roundTo(Math.abs(margin), 2);
    reasons.push({
      code: "ARRIVAL_AFTER_DELIVERY_DEADLINE",
      severity: arrivesAfterPredictedStockout ? "CRITICAL" : "HIGH",
      summary: `Expected arrival (${expectedArrivalAt}) is ${lateByMinutes} minutes after delivery deadline (${deliveryDeadlineAt}).`,
      metrics: {
        deadlineMarginMinutes: margin,
        lateByMinutes,
      },
    });

    let lateDeliveryClassification: LateDeliveryClassification =
      "LATE_MODERATE";
    if (arrivesAfterPredictedStockout && stockoutEpochMs !== null) {
      lateDeliveryClassification = "LATE_CRITICAL_POST_STOCKOUT";
      const minutesAfterStockout = diffMinutes(
        expectedArrivalEpochMs,
        stockoutEpochMs,
      );
      reasons.push({
        code: "ARRIVAL_AFTER_PREDICTED_STOCKOUT",
        severity: "CRITICAL",
        summary: `Expected arrival (${expectedArrivalAt}) is ${minutesAfterStockout} minutes after predicted stockout (${stockoutIso}).`,
        metrics: { minutesAfterStockout },
      });
    }

    return {
      deadline: {
        expectedArrivalAt,
        expectedArrivalWindow,
        predictedStockoutAt: stockoutIso,
        safetyBufferMinutes: resolvedSafetyBuffer,
        deliveryDeadlineAt,
        deadlineMarginMinutes: margin,
        pessimisticDeadlineMarginMinutes,
        lateByMinutes,
        isLate: true,
        arrivesAfterPredictedStockout,
        hasUncertainDeadlineRisk: true,
        feasibility: "LATE",
        lateDeliveryClassification,
        exceedsColdChainTransitLimit,
      },
      reasons,
    };
  }

  // Point estimate is ON_TIME (margin >= 0)
  const hasUncertainDeadlineRisk =
    pessimisticDeadlineMarginMinutes !== null &&
    pessimisticDeadlineMarginMinutes < 0;

  if (hasUncertainDeadlineRisk) {
    reasons.push({
      code: "UNCERTAIN_ETA_DEADLINE_RISK",
      severity: "MEDIUM",
      summary: `Point-estimate ETA is on time (+${margin} min margin), but pessimistic upper-bound arrival (${latestAt}) breaches delivery deadline by ${roundTo(Math.abs(pessimisticDeadlineMarginMinutes as number), 2)} min.`,
      metrics: {
        deadlineMarginMinutes: margin,
        pessimisticDeadlineMarginMinutes,
      },
    });
  }

  const isTightMargin = margin < config.tightDeadlineMarginMinutes;
  if (isTightMargin) {
    reasons.push({
      code: "TIGHT_DEADLINE_MARGIN",
      severity: "MEDIUM",
      summary: `Deadline margin (+${margin} min) is below tight-margin threshold (${config.tightDeadlineMarginMinutes} min).`,
      metrics: {
        deadlineMarginMinutes: margin,
        tightDeadlineMarginMinutes: config.tightDeadlineMarginMinutes,
      },
    });
  }

  const feasibility: DeliveryFeasibility = "ON_TIME";
  const lateDeliveryClassification: LateDeliveryClassification =
    isTightMargin || hasUncertainDeadlineRisk
      ? "ON_TIME_TIGHT"
      : "ON_TIME_COMFORTABLE";

  return {
    deadline: {
      expectedArrivalAt,
      expectedArrivalWindow,
      predictedStockoutAt: stockoutIso,
      safetyBufferMinutes: resolvedSafetyBuffer,
      deliveryDeadlineAt,
      deadlineMarginMinutes: margin,
      pessimisticDeadlineMarginMinutes,
      lateByMinutes: 0,
      isLate: false,
      arrivesAfterPredictedStockout: false,
      hasUncertainDeadlineRisk,
      feasibility,
      lateDeliveryClassification,
      exceedsColdChainTransitLimit,
    },
    reasons,
  };
}
