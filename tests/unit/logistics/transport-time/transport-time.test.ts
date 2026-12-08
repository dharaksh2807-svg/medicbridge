import { describe, it, expect } from "vitest";
import {
  DEFAULT_TRANSPORT_TIME_CONFIG,
  ESTIMATE_NON_GUARANTEE_DISCLAIMER,
  TransportTimeConfigValidationError,
  calculateDeadlineMarginMinutes,
  calculateDeliveryDeadline,
  calculateDispatchPreparationMinutes,
  calculateLoadingHandlingMinutes,
  calculateReceivingMinutes,
  calculateTotalEtaMinutes,
  calculateTransportTime,
  calculateTravelTime,
  createTransportTimeConfig,
  parseStrictTimestamp,
  type RouteEstimateInput,
  type TransportTimeInput,
} from "@/domain/logistics/transport-time";

/** Fixed deterministic evaluation clock matching MediBridge test conventions. */
const SCENARIO_AS_OF = "2026-12-06T08:00:00.000Z";

function makePrimaryRoute(
  overrides: Partial<RouteEstimateInput> = {},
): RouteEstimateInput {
  return {
    routeId: "route-osrm-primary",
    label: "Primary highway corridor",
    originFacilityId: "fac-donor-1",
    destinationFacilityId: "fac-recipient-1",
    straightLineDistanceKm: 42.5,
    roadDistanceKm: 58.2,
    travelDurationMinutes: 90,
    source: "OSRM",
    retrievedAt: "2026-12-06T07:30:00.000Z",
    ...overrides,
  };
}

function makeBaseInput(
  overrides: Partial<TransportTimeInput> = {},
): TransportTimeInput {
  return {
    asOf: SCENARIO_AS_OF,
    route: makePrimaryRoute(),
    // Stockout at +12h (20:00Z); default safety buffer 180 min => deadline 17:00Z
    predictedStockoutAt: "2026-12-06T20:00:00.000Z",
    safetyBufferMinutes: 180,
    ...overrides,
  };
}

describe("Phase 3B — Transportation Time Intelligence", () => {
  describe("1–5. Component durations and Total ETA formula", () => {
    it("calculates baseline preparation, loading/handling, travel, receiving, and Total ETA = Prep + Travel + Handling + Receiving", () => {
      const result = calculateTransportTime(makeBaseInput());

      expect(result.breakdown.dispatchPreparationMinutes).toBe(30);
      expect(result.breakdown.loadingHandlingMinutes).toBe(20);
      expect(result.breakdown.travelMinutes).toBe(90);
      expect(result.breakdown.receivingMinutes).toBe(20);
      // 30 + 90 + 20 + 20 = 160 minutes
      expect(result.breakdown.totalEtaMinutes).toBe(160);

      // DTO projection aligns with shared TransportEstimateDTO
      expect(result.transportEstimateDto).toEqual({
        preparationMinutes: 30,
        handlingMinutes: 20,
        travelMinutes: 90,
        receivingMinutes: 20,
        totalEtaMinutes: 160,
        expectedArrivalAt: "2026-12-06T10:40:00.000Z",
        deliveryDeadlineAt: "2026-12-06T17:00:00.000Z",
        deadlineMarginMinutes: 380,
        feasibility: "ON_TIME",
      });
    });

    it("adds cold-chain, special handling, and capped quantity-scaled overhead deterministically", () => {
      const config = createTransportTimeConfig();
      const context = {
        quantityUnits: 1200, // floor(1200/500) = 2 blocks => +10 min load, +10 min receive
        requiresColdChain: true, // +15 prep, +10 load, +10 receive
        requiresSpecialHandling: true, // +10 load
      };

      const prep = calculateDispatchPreparationMinutes(
        context,
        undefined,
        config,
      );
      const handling = calculateLoadingHandlingMinutes(
        context,
        undefined,
        config,
      );
      const receiving = calculateReceivingMinutes(context, undefined, config);

      expect(prep.minutes).toBe(45); // 30 + 15
      expect(handling.minutes).toBe(50); // 20 + 10 + 10 + 10
      expect(receiving.minutes).toBe(40); // 20 + 10 + 10
      expect(
        calculateTotalEtaMinutes(
          prep.minutes,
          handling.minutes,
          100,
          receiving.minutes,
        ),
      ).toBe(235);

      const full = calculateTransportTime(
        makeBaseInput({
          handlingContext: context,
          route: makePrimaryRoute({ travelDurationMinutes: 100 }),
        }),
      );
      expect(full.breakdown.totalEtaMinutes).toBe(235);
      expect(
        full.reasonCodes.some((r) => r.code === "COLD_CHAIN_HANDLING_APPLIED"),
      ).toBe(true);
    });

    it("caps quantity-scaled loading and receiving overhead at maxQuantityScaledMinutes", () => {
      const config = createTransportTimeConfig();
      const hugeContext = { quantityUnits: 100_000 };
      const handling = calculateLoadingHandlingMinutes(
        hugeContext,
        undefined,
        config,
      );
      const receiving = calculateReceivingMinutes(
        hugeContext,
        undefined,
        config,
      );

      expect(handling.minutes).toBe(
        config.baseLoadingHandlingMinutes + config.maxQuantityScaledMinutes,
      );
      expect(receiving.minutes).toBe(
        config.baseReceivingMinutes + config.maxQuantityScaledMinutes,
      );
    });

    it("supports explicit operational time overrides and additive extra minutes", () => {
      const result = calculateTransportTime(
        makeBaseInput({
          operationalOverrides: {
            dispatchPreparationMinutes: 40,
            extraPreparationMinutes: 5,
            loadingHandlingMinutes: 25,
            extraHandlingMinutes: 5,
            receivingMinutes: 15,
            extraReceivingMinutes: 10,
          },
          route: makePrimaryRoute({ travelDurationMinutes: 60 }),
        }),
      );

      expect(result.breakdown.dispatchPreparationMinutes).toBe(45);
      expect(result.breakdown.loadingHandlingMinutes).toBe(30);
      expect(result.breakdown.travelMinutes).toBe(60);
      expect(result.breakdown.receivingMinutes).toBe(25);
      expect(result.breakdown.totalEtaMinutes).toBe(160);
    });

    it("rejects negative or non-finite component overrides cleanly without throwing", () => {
      const result = calculateTransportTime(
        makeBaseInput({
          operationalOverrides: {
            dispatchPreparationMinutes: -10,
          },
        }),
      );

      expect(result.breakdown.totalEtaMinutes).toBeNull();
      expect(result.deadline.feasibility).toBe("UNKNOWN");
      expect(result.deadline.lateDeliveryClassification).toBe("UNKNOWN");
      expect(
        result.reasonCodes.some((r) => r.code === "INVALID_COMPONENT_DURATION"),
      ).toBe(true);
    });
  });

  describe("6–9. Expected arrival, delivery deadline, deadline margin, and late-delivery classification", () => {
    it("computes Delivery deadline = Predicted stockout - safety buffer and Deadline margin = Deadline - Expected arrival", () => {
      const stockoutMs = Date.parse("2026-12-06T20:00:00.000Z");
      const deadlineIso = calculateDeliveryDeadline(stockoutMs, 180);
      expect(deadlineIso).toBe("2026-12-06T17:00:00.000Z");

      const arrivalMs = Date.parse("2026-12-06T10:40:00.000Z");
      const margin = calculateDeadlineMarginMinutes(
        Date.parse(deadlineIso!),
        arrivalMs,
      );
      expect(margin).toBe(380);

      const result = calculateTransportTime(makeBaseInput());
      expect(result.deadline.expectedArrivalAt).toBe(
        "2026-12-06T10:40:00.000Z",
      );
      expect(result.deadline.deliveryDeadlineAt).toBe(
        "2026-12-06T17:00:00.000Z",
      );
      expect(result.deadline.deadlineMarginMinutes).toBe(380);
      expect(result.deadline.feasibility).toBe("ON_TIME");
      expect(result.deadline.lateDeliveryClassification).toBe(
        "ON_TIME_COMFORTABLE",
      );
      expect(result.deadline.isLate).toBe(false);
      expect(result.deadline.lateByMinutes).toBe(0);
    });

    it("classifies exact zero deadline margin (arrival === deadline) as ON_TIME_TIGHT", () => {
      // Total ETA = 160 min => arrival 10:40Z; stockout 13:40Z - 180 min buffer = deadline 10:40Z
      const result = calculateTransportTime(
        makeBaseInput({
          predictedStockoutAt: "2026-12-06T13:40:00.000Z",
          safetyBufferMinutes: 180,
        }),
      );

      expect(result.deadline.deadlineMarginMinutes).toBe(0);
      expect(result.deadline.feasibility).toBe("ON_TIME");
      expect(result.deadline.lateDeliveryClassification).toBe("ON_TIME_TIGHT");
      expect(result.deadline.isLate).toBe(false);
      expect(
        result.reasonCodes.some((r) => r.code === "TIGHT_DEADLINE_MARGIN"),
      ).toBe(true);
    });

    it("classifies arrival after deadline but before predicted stockout as LATE_MODERATE", () => {
      // Total ETA = 160 min => arrival 10:40Z; stockout 12:00Z - 180 min buffer = deadline 09:00Z
      // Margin = -100 min, but 10:40Z <= 12:00Z stockout
      const result = calculateTransportTime(
        makeBaseInput({
          predictedStockoutAt: "2026-12-06T12:00:00.000Z",
          safetyBufferMinutes: 180,
        }),
      );

      expect(result.deadline.deliveryDeadlineAt).toBe(
        "2026-12-06T09:00:00.000Z",
      );
      expect(result.deadline.expectedArrivalAt).toBe(
        "2026-12-06T10:40:00.000Z",
      );
      expect(result.deadline.deadlineMarginMinutes).toBe(-100);
      expect(result.deadline.lateByMinutes).toBe(100);
      expect(result.deadline.isLate).toBe(true);
      expect(result.deadline.arrivesAfterPredictedStockout).toBe(false);
      expect(result.deadline.feasibility).toBe("LATE");
      expect(result.deadline.lateDeliveryClassification).toBe("LATE_MODERATE");
      expect(
        result.reasonCodes.some(
          (r) => r.code === "ARRIVAL_AFTER_DELIVERY_DEADLINE",
        ),
      ).toBe(true);
      expect(
        result.reasonCodes.some(
          (r) => r.code === "ARRIVAL_AFTER_PREDICTED_STOCKOUT",
        ),
      ).toBe(false);
    });

    it("classifies arrival strictly after predicted stockout as LATE_CRITICAL_POST_STOCKOUT", () => {
      // Total ETA = 160 min => arrival 10:40Z; stockout 10:00Z (40 min earlier!)
      const result = calculateTransportTime(
        makeBaseInput({
          predictedStockoutAt: "2026-12-06T10:00:00.000Z",
          safetyBufferMinutes: 60, // deadline 09:00Z
        }),
      );

      expect(result.deadline.deadlineMarginMinutes).toBe(-100);
      expect(result.deadline.arrivesAfterPredictedStockout).toBe(true);
      expect(result.deadline.feasibility).toBe("LATE");
      expect(result.deadline.lateDeliveryClassification).toBe(
        "LATE_CRITICAL_POST_STOCKOUT",
      );
      expect(
        result.reasonCodes.some(
          (r) => r.code === "ARRIVAL_AFTER_PREDICTED_STOCKOUT",
        ),
      ).toBe(true);
    });

    it("handles ALREADY_STOCKED_OUT rescue mode without fabricating a deadline", () => {
      const result = calculateTransportTime(
        makeBaseInput({
          predictedStockoutAt: "2026-12-06T07:00:00.000Z", // already passed relative to 08:00Z
          isAlreadyStockedOut: true,
        }),
      );

      expect(result.deadline.lateDeliveryClassification).toBe(
        "ALREADY_STOCKED_OUT_RESCUE",
      );
      expect(
        result.reasonCodes.some((r) => r.code === "ALREADY_STOCKED_OUT"),
      ).toBe(true);
      expect(result.breakdown.totalEtaMinutes).toBe(160);
    });

    it("returns ON_TIME / NO_STOCKOUT_DEADLINE when predictedStockoutAt is null and all other inputs are valid", () => {
      const result = calculateTransportTime(
        makeBaseInput({
          predictedStockoutAt: null,
        }),
      );

      expect(result.deadline.deliveryDeadlineAt).toBeNull();
      expect(result.deadline.deadlineMarginMinutes).toBeNull();
      expect(result.deadline.feasibility).toBe("ON_TIME");
      expect(result.deadline.lateDeliveryClassification).toBe(
        "NO_STOCKOUT_DEADLINE",
      );
      expect(
        result.reasonCodes.some(
          (r) => r.code === "NO_PREDICTED_STOCKOUT_DEADLINE",
        ),
      ).toBe(true);
    });

    it("flags COLD_CHAIN_TRANSIT_LIMIT_EXCEEDED when total ETA exceeds maxColdChainTransitMinutes", () => {
      const result = calculateTransportTime(
        makeBaseInput({
          handlingContext: {
            requiresColdChain: true,
            maxColdChainTransitMinutes: 180,
          },
          // Prep 45 + Handle 30 + Receive 30 + Travel 120 = 225 min > 180 min
          route: makePrimaryRoute({ travelDurationMinutes: 120 }),
        }),
      );

      expect(result.breakdown.totalEtaMinutes).toBe(225);
      expect(result.deadline.exceedsColdChainTransitLimit).toBe(true);
      expect(
        result.reasonCodes.some(
          (r) => r.code === "COLD_CHAIN_TRANSIT_LIMIT_EXCEEDED",
        ),
      ).toBe(true);
    });
  });

  describe("10. ETA confidence, data-quality indicator, and non-guarantee invariant", () => {
    it("always marks ETA as non-guaranteed (isGuaranteed === false) with explicit disclaimer", () => {
      const result = calculateTransportTime(makeBaseInput());

      expect(result.isGuaranteed).toBe(false);
      expect(result.estimateDisclaimer).toBe(ESTIMATE_NON_GUARANTEE_DISCLAIMER);
      expect(
        result.reasonCodes.some((r) => r.code === "ESTIMATE_NOT_GUARANTEED"),
      ).toBe(true);
    });

    it("scores fresh OSRM route as HIGH / SUFFICIENT and SIMULATED route as LOW / LIMITED", () => {
      const osrmResult = calculateTransportTime(makeBaseInput());
      expect(osrmResult.confidenceIndicator.confidence).toBe("HIGH");
      expect(osrmResult.confidenceIndicator.dataQuality).toBe("SUFFICIENT");
      expect(osrmResult.confidenceIndicator.provenance).toBe(
        "PROVIDER_ESTIMATE",
      );
      expect(osrmResult.confidenceIndicator.confidenceScore).toBe(0.9);

      const simulatedResult = calculateTransportTime(
        makeBaseInput({
          route: makePrimaryRoute({
            source: "SIMULATED",
            retrievedAt: SCENARIO_AS_OF,
          }),
        }),
      );
      expect(simulatedResult.confidenceIndicator.provenance).toBe(
        "SIMULATED_ESTIMATE",
      );
      expect(simulatedResult.confidenceIndicator.dataQuality).toBe("LIMITED");
      expect(simulatedResult.confidenceIndicator.confidence).toBe("LOW");
      expect(simulatedResult.confidenceIndicator.confidenceScore).toBeLessThan(
        osrmResult.confidenceIndicator.confidenceScore,
      );
      expect(
        simulatedResult.reasonCodes.some(
          (r) => r.code === "SIMULATED_ROUTE_FALLBACK",
        ),
      ).toBe(true);
    });

    it("penalizes stale CACHE routes older than maxRouteCacheAgeMinutes", () => {
      const staleResult = calculateTransportTime(
        makeBaseInput({
          route: makePrimaryRoute({
            source: "CACHE",
            // 10 hours old (> 360 min threshold)
            retrievedAt: "2026-12-05T22:00:00.000Z",
          }),
        }),
      );

      expect(staleResult.confidenceIndicator.isRouteCacheStale).toBe(true);
      expect(staleResult.confidenceIndicator.routeAgeMinutes).toBe(600);
      expect(staleResult.breakdown.isTravelUncertain).toBe(true);
      expect(staleResult.confidenceIndicator.dataQuality).toBe("LIMITED");
      expect(
        staleResult.reasonCodes.some((r) => r.code === "STALE_ROUTE_CACHE"),
      ).toBe(true);
    });
  });

  describe("Edge cases: missing route duration, invalid timestamps, delayed dispatch, alternative routes, uncertain travel", () => {
    it("handles missing route duration (null, undefined, UNAVAILABLE, negative, NaN) without coercing to zero", () => {
      const missingNull = calculateTransportTime(
        makeBaseInput({
          route: makePrimaryRoute({ travelDurationMinutes: null }),
        }),
      );
      expect(missingNull.breakdown.travelMinutes).toBeNull();
      expect(missingNull.breakdown.totalEtaMinutes).toBeNull();
      expect(missingNull.deadline.expectedArrivalAt).toBeNull();
      expect(missingNull.deadline.deadlineMarginMinutes).toBeNull();
      expect(missingNull.deadline.feasibility).toBe("UNKNOWN");
      expect(missingNull.deadline.lateDeliveryClassification).toBe("UNKNOWN");
      expect(missingNull.confidenceIndicator.confidence).toBe("INSUFFICIENT");
      expect(missingNull.confidenceIndicator.dataQuality).toBe("INSUFFICIENT");
      expect(
        missingNull.reasonCodes.some((r) => r.code === "MISSING_ROUTE_DURATION"),
      ).toBe(true);

      const unavailable = calculateTransportTime(
        makeBaseInput({
          route: makePrimaryRoute({
            source: "UNAVAILABLE",
            travelDurationMinutes: 45,
          }),
        }),
      );
      expect(unavailable.breakdown.travelMinutes).toBeNull();
      expect(unavailable.breakdown.totalEtaMinutes).toBeNull();
      expect(unavailable.deadline.feasibility).toBe("UNKNOWN");
      expect(
        unavailable.reasonCodes.some((r) => r.code === "ROUTE_UNAVAILABLE"),
      ).toBe(true);

      const negative = calculateTransportTime(
        makeBaseInput({
          route: makePrimaryRoute({ travelDurationMinutes: -15 }),
        }),
      );
      expect(negative.breakdown.travelMinutes).toBeNull();
      expect(negative.deadline.feasibility).toBe("UNKNOWN");
      expect(
        negative.reasonCodes.some((r) => r.code === "INVALID_ROUTE_DURATION"),
      ).toBe(true);

      const nanDuration = calculateTravelTime(
        makePrimaryRoute({ travelDurationMinutes: Number.NaN }),
        Date.parse(SCENARIO_AS_OF),
        DEFAULT_TRANSPORT_TIME_CONFIG,
      );
      expect(nanDuration.travelMinutes).toBeNull();
    });

    it("handles invalid timestamps (garbage, missing timezone, Feb 30 rollover, Invalid Date) deterministically", () => {
      expect(parseStrictTimestamp("not-a-timestamp").valid).toBe(false);
      expect(parseStrictTimestamp("2026-12-06T08:00:00").valid).toBe(false);
      expect(parseStrictTimestamp("2026-02-30T08:00:00.000Z").valid).toBe(false);
      expect(parseStrictTimestamp(new Date("invalid")).valid).toBe(false);

      const badAsOf = calculateTransportTime(
        makeBaseInput({ asOf: "invalid-date" }),
      );
      expect(badAsOf.calculatedAt).toBeNull();
      expect(badAsOf.deadline.feasibility).toBe("UNKNOWN");
      expect(badAsOf.confidenceIndicator.confidence).toBe("INSUFFICIENT");
      expect(
        badAsOf.reasonCodes.some((r) => r.code === "INVALID_AS_OF_TIMESTAMP"),
      ).toBe(true);

      const badStockout = calculateTransportTime(
        makeBaseInput({ predictedStockoutAt: "2026-02-30T10:00:00.000Z" }),
      );
      expect(badStockout.deadline.deliveryDeadlineAt).toBeNull();
      expect(badStockout.deadline.feasibility).toBe("UNKNOWN");
      expect(
        badStockout.reasonCodes.some(
          (r) => r.code === "INVALID_STOCKOUT_TIMESTAMP",
        ),
      ).toBe(true);

      const badDispatch = calculateTransportTime(
        makeBaseInput({ plannedDispatchAt: "2026-12-06 08:00:00" }),
      );
      expect(badDispatch.deadline.expectedArrivalAt).toBeNull();
      expect(badDispatch.deadline.feasibility).toBe("UNKNOWN");
      expect(
        badDispatch.reasonCodes.some(
          (r) => r.code === "INVALID_DISPATCH_TIMESTAMP",
        ),
      ).toBe(true);
    });

    it("handles delayed dispatch (explicit delay and shifted schedule) and detects flip from ON_TIME to LATE", () => {
      // Without delay: arrival 10:40Z, deadline 12:00Z => +80 min ON_TIME
      const onTimeBase = calculateTransportTime(
        makeBaseInput({
          predictedStockoutAt: "2026-12-06T15:00:00.000Z", // deadline 12:00Z
          safetyBufferMinutes: 180,
        }),
      );
      expect(onTimeBase.deadline.feasibility).toBe("ON_TIME");
      expect(onTimeBase.deadline.deadlineMarginMinutes).toBe(80);

      // Delayed by 120 min (60 min schedule shift + 60 min explicit delay) => effective dispatch 10:00Z, arrival 12:40Z => -40 min LATE
      const delayed = calculateTransportTime(
        makeBaseInput({
          plannedDispatchAt: "2026-12-06T08:00:00.000Z",
          actualOrScheduledDispatchAt: "2026-12-06T09:00:00.000Z",
          dispatchDelayMinutes: 60,
          predictedStockoutAt: "2026-12-06T15:00:00.000Z", // deadline 12:00Z
          safetyBufferMinutes: 180,
        }),
      );

      expect(delayed.dispatch.isDispatchDelayed).toBe(true);
      expect(delayed.dispatch.dispatchDelayMinutes).toBe(120);
      expect(delayed.dispatch.effectiveDispatchAt).toBe(
        "2026-12-06T10:00:00.000Z",
      );
      expect(delayed.breakdown.totalEtaMinutes).toBe(160);
      expect(delayed.dispatch.totalElapsedFromPlannedDispatchMinutes).toBe(280);
      expect(delayed.deadline.expectedArrivalAt).toBe(
        "2026-12-06T12:40:00.000Z",
      );
      expect(delayed.deadline.deadlineMarginMinutes).toBe(-40);
      expect(delayed.deadline.feasibility).toBe("LATE");
      expect(delayed.deadline.lateDeliveryClassification).toBe("LATE_MODERATE");
      expect(
        delayed.reasonCodes.some((r) => r.code === "DISPATCH_DELAYED"),
      ).toBe(true);
    });

    it("rejects negative dispatchDelayMinutes cleanly", () => {
      const result = calculateTransportTime(
        makeBaseInput({ dispatchDelayMinutes: -30 }),
      );
      expect(result.deadline.feasibility).toBe("UNKNOWN");
      expect(
        result.reasonCodes.some((r) => r.code === "INVALID_DISPATCH_DELAY"),
      ).toBe(true);
    });

    it("selects an alternative route when primary route duration is missing/unavailable", () => {
      const result = calculateTransportTime(
        makeBaseInput({
          route: makePrimaryRoute({
            routeId: "primary-missing",
            source: "UNAVAILABLE",
            travelDurationMinutes: null,
          }),
          alternativeRoutes: [
            makePrimaryRoute({
              routeId: "alt-expressway",
              label: "Expressway detour",
              travelDurationMinutes: 110,
              source: "OSRM",
            }),
          ],
        }),
      );

      expect(result.selectedRouteId).toBe("alt-expressway");
      expect(result.breakdown.travelMinutes).toBe(110);
      expect(result.breakdown.totalEtaMinutes).toBe(180);
      expect(result.deadline.feasibility).toBe("ON_TIME");
      expect(result.routeComparison?.selectedIsAlternative).toBe(true);
      expect(result.routeComparison?.selectionReasonCode).toBe(
        "ALTERNATIVE_ROUTE_SELECTED_PRIMARY_UNAVAILABLE",
      );
    });

    it("selects an alternative route that avoids late delivery when primary route is LATE", () => {
      // Deadline: 11:00Z (stockout 14:00Z - 180 min)
      // Primary: travel 150 + 70 fixed = 220 min => 11:40Z (LATE by 40 min)
      // Alt: travel 90 + 70 fixed = 160 min => 10:40Z (ON_TIME by +20 min)
      const result = calculateTransportTime(
        makeBaseInput({
          predictedStockoutAt: "2026-12-06T14:00:00.000Z",
          safetyBufferMinutes: 180,
          route: makePrimaryRoute({
            routeId: "primary-congested",
            travelDurationMinutes: 150,
          }),
          alternativeRoutes: [
            makePrimaryRoute({
              routeId: "alt-bypass",
              travelDurationMinutes: 90,
            }),
          ],
        }),
      );

      expect(result.selectedRouteId).toBe("alt-bypass");
      expect(result.deadline.feasibility).toBe("ON_TIME");
      expect(result.routeComparison?.selectionReasonCode).toBe(
        "ALTERNATIVE_ROUTE_AVOIDS_LATE_DELIVERY",
      );
      expect(result.routeComparison?.timeSavedMinutesVsPrimary).toBe(60);
    });

    it("retains primary route when it is already optimal or tied with an alternative", () => {
      const result = calculateTransportTime(
        makeBaseInput({
          route: makePrimaryRoute({
            routeId: "primary-best",
            travelDurationMinutes: 80,
          }),
          alternativeRoutes: [
            makePrimaryRoute({
              routeId: "alt-slower",
              travelDurationMinutes: 105,
            }),
            makePrimaryRoute({
              routeId: "alt-tie",
              travelDurationMinutes: 80,
            }),
          ],
        }),
      );

      expect(result.selectedRouteId).toBe("primary-best");
      expect(result.routeComparison?.selectedIsAlternative).toBe(false);
      expect(result.routeComparison?.selectionReasonCode).toBe(
        "PRIMARY_ROUTE_RETAINED",
      );
    });

    it("handles uncertain travel estimates and flags UNCERTAIN_ETA_DEADLINE_RISK when upper bound breaches deadline", () => {
      // Fixed = 70 min, travel point = 100 min => total 170 min (arrival 10:50Z)
      // Explicit travel range [80, 160] => maxTotalEta = 230 min (latestAt 11:50Z)
      // Deadline = 11:20Z (stockout 14:20Z - 180 min) => point margin +30 min, pessimistic margin -30 min
      const result = calculateTransportTime(
        makeBaseInput({
          predictedStockoutAt: "2026-12-06T14:20:00.000Z",
          safetyBufferMinutes: 180,
          route: makePrimaryRoute({
            travelDurationMinutes: 100,
            travelDurationRangeMinutes: { minMinutes: 80, maxMinutes: 160 },
            hasTrafficOrWeatherUncertainty: true,
          }),
        }),
      );

      expect(result.breakdown.isTravelUncertain).toBe(true);
      expect(result.breakdown.minTotalEtaMinutes).toBe(150);
      expect(result.breakdown.maxTotalEtaMinutes).toBe(230);
      expect(result.deadline.expectedArrivalWindow).toEqual({
        earliestAt: "2026-12-06T10:30:00.000Z",
        pointEstimateAt: "2026-12-06T10:50:00.000Z",
        latestAt: "2026-12-06T11:50:00.000Z",
      });
      expect(result.deadline.deadlineMarginMinutes).toBe(30);
      expect(result.deadline.pessimisticDeadlineMarginMinutes).toBe(-30);
      expect(result.deadline.hasUncertainDeadlineRisk).toBe(true);
      expect(result.deadline.feasibility).toBe("ON_TIME");
      expect(result.deadline.lateDeliveryClassification).toBe("ON_TIME_TIGHT");
      expect(
        result.reasonCodes.some((r) => r.code === "UNCERTAIN_TRAVEL_ESTIMATE"),
      ).toBe(true);
      expect(
        result.reasonCodes.some((r) => r.code === "UNCERTAIN_ETA_DEADLINE_RISK"),
      ).toBe(true);
    });
  });

  describe("Determinism, injected clock, and config validation", () => {
    it("produces byte-identical outputs across repeated runs and supports injected clock", () => {
      const fixedClock = { now: () => new Date(SCENARIO_AS_OF) };
      const runA = calculateTransportTime(
        makeBaseInput({ asOf: undefined, clock: fixedClock }),
      );
      const runB = calculateTransportTime(
        makeBaseInput({ asOf: SCENARIO_AS_OF }),
      );

      expect(runA).toEqual(runB);
    });

    it("throws TransportTimeConfigValidationError on invalid configuration parameters", () => {
      expect(() =>
        createTransportTimeConfig({ baseDispatchPreparationMinutes: -5 }),
      ).toThrow(TransportTimeConfigValidationError);
      expect(() =>
        createTransportTimeConfig({ quantityBlockUnits: 0 }),
      ).toThrow(TransportTimeConfigValidationError);
      expect(() =>
        createTransportTimeConfig({ simulatedRouteUncertaintyFactor: 1.5 }),
      ).toThrow(TransportTimeConfigValidationError);
    });
  });
});
