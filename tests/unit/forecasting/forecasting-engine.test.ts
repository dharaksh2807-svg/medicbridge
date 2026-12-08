import { describe, it, expect } from "vitest";
import type { InventoryPositionDTO } from "@/contracts/dto";
import {
  addDaysIsoDate,
  runForecastAndStockoutEngine,
  type DailyConsumptionObservation,
  type ForecastEngineInput,
} from "@/domain/forecasting";

function buildHistory(
  startDate: string,
  quantities: Array<number | null>,
): DailyConsumptionObservation[] {
  return quantities.map((qty, idx) => ({
    date: addDaysIsoDate(startDate, idx),
    quantityConsumed: qty,
    provenance: "SIMULATED",
  }));
}

describe("Phase 2F — Forecasting and Stockout Engine", () => {
  it("Scenario 1: Normal demand with InventoryPositionDTO and timely confirmed supply", () => {
    const history = buildHistory("2026-11-22", [
      10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10,
    ]);

    const inventoryPosition: InventoryPositionDTO = {
      facilityId: "00000000-0000-4000-8000-000000000001",
      medicineId: "00000000-0000-4000-8000-000000000101",
      physicalQuantity: 120,
      reservedQuantity: 10,
      quarantinedQuantity: 10,
      expiredQuantity: 0,
      usableAvailableQuantity: 100,
      inTransitInboundQuantity: 60, // Unreceived; must NEVER be added to on-hand stock
      asOf: "2026-12-06T00:00:00.000Z",
    };

    const result = runForecastAndStockoutEngine({
      facilityId: inventoryPosition.facilityId,
      medicineId: inventoryPosition.medicineId,
      inventoryPosition,
      consumptionHistory: history,
      incomingSupplies: [
        {
          referenceId: "trf-confirmed-01",
          sourceType: "TRANSFER",
          quantity: 60,
          expectedArrivalAt: "2026-12-12T00:00:00.000Z", // Day 6
          isConfirmed: true,
          provenance: "SIMULATED",
        },
      ],
      config: {
        method: "ROLLING_AVERAGE",
        rollingWindowDays: 7,
        smoothingAlpha: 0.3,
        horizonDays: 10,
        leadTimeDays: 5,
        safetyStockQuantity: 50,
      },
    });

    expect(result.forecast.method).toBe("ROLLING_AVERAGE");
    expect(result.forecast.averageDailyUsage).toBe(10);
    expect(result.forecast.daysOfSupply).toBe(10);
    expect(result.forecast.projectedStockoutAt).toBeNull();
    expect(result.forecast.safetyStockBreachAt).toBeNull();
    expect(result.forecast.dataQuality).toBe("SUFFICIENT");

    expect(result.averageDailyUsage.averageDailyUsage).toBe(10);
    expect(result.rollingAverage.rollingAverage).toBe(10);
    expect(result.exponentialSmoothing.smoothedDailyDemand).toBe(10);
    expect(result.forecastDemand.totalForecastDemand).toBe(100);
    expect(result.dailyProjection.dailyProjections[4].closingStock).toBe(50);
    expect(result.dailyProjection.dailyProjections[5].closingStock).toBe(100);
    expect(result.dailyProjection.dailyProjections[9].closingStock).toBe(60);
    expect(result.reorderPoint.reorderPointQuantity).toBe(100);
    expect(result.reorderPoint.confirmedInboundWithinLeadTime).toBe(0);
    expect(result.reorderPoint.shouldReorderOnHandOnly).toBe(true);
    expect(result.dataQualityIndicator.uncertaintyLevel).toBe("LOW");
    expect(result.dataQualityIndicator.dataQualityScore).toBe(100);
    expect(result.dataQualityIndicator.demandTrend).toBe("STABLE");
    expect(result.dataQualityIndicator.demandSurgeRatio).toBe(1);
    expect(result.dataQualityIndicator.seasonalityStatus).toBe(
      "INSUFFICIENT_DATA",
    );
  });

  it("Scenario 2: Demand spikes elevate SES forecast and flag HIGH uncertainty", () => {
    const history = buildHistory("2026-11-22", [
      10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 45, 50,
    ]);

    const result = runForecastAndStockoutEngine({
      facilityId: "00000000-0000-4000-8000-000000000001",
      medicineId: "00000000-0000-4000-8000-000000000102",
      asOf: "2026-12-06T00:00:00.000Z",
      usableAvailableQuantity: 120,
      consumptionHistory: history,
      config: {
        method: "EXPONENTIAL_SMOOTHING",
        rollingWindowDays: 7,
        smoothingAlpha: 0.3,
        smoothingInitWindow: 3,
        horizonDays: 7,
        leadTimeDays: 4,
        safetyStockQuantity: 60,
      },
    });

    expect(result.averageDailyUsage.averageDailyUsage).toBe(15.3571);
    expect(result.rollingAverage.rollingAverage).toBe(20.7143);
    expect(result.exponentialSmoothing.initialForecast).toBe(10);
    expect(result.exponentialSmoothing.smoothedDailyDemand).toBe(29.35);
    expect(result.forecast.averageDailyUsage).toBe(29.35);
    expect(result.forecast.daysOfSupply).toBe(4.09);

    expect(result.forecast.safetyStockBreachAt).toBe(
      "2026-12-09T00:00:00.000Z",
    );
    expect(result.forecast.projectedStockoutAt).toBe(
      "2026-12-11T00:00:00.000Z",
    );
    expect(result.safetyStockBreach.bufferDaysBeforeStockout).toBe(2);
    expect(result.predictedStockout.projectedDeficitAtStockout).toBe(26.75);

    expect(result.reorderPoint.reorderPointQuantity).toBe(177.4);
    expect(result.reorderPoint.netReorderGap).toBe(57.4);

    expect(result.dataQualityIndicator.hasDemandSpike).toBe(true);
    expect(result.dataQualityIndicator.spikeDates).toEqual([
      "2026-12-04",
      "2026-12-05",
    ]);
    expect(result.dataQualityIndicator.demandTrend).toBe("INCREASING");
    expect(result.dataQualityIndicator.demandSurgeRatio).toBe(2.0714);
    expect(result.dataQualityIndicator.uncertaintyLevel).toBe("HIGH");
    expect(result.forecast.reasonCodes).toContain("DEMAND_SPIKE_DETECTED");
    expect(result.forecast.reasonCodes).toContain("DEMAND_SURGE_DETECTED");
    expect(result.forecast.reasonCodes).toContain("HIGH_DEMAND_VOLATILITY");
  });

  it("Scenario 3: Zero consumption returns null daysOfSupply and no false stockout", () => {
    const history = buildHistory("2026-11-22", [
      0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    ]);

    const result = runForecastAndStockoutEngine({
      facilityId: "00000000-0000-4000-8000-000000000002",
      medicineId: "00000000-0000-4000-8000-000000000103",
      asOf: "2026-12-06T00:00:00.000Z",
      usableAvailableQuantity: 40,
      consumptionHistory: history,
      config: {
        horizonDays: 14,
        safetyStockQuantity: 10,
        leadTimeDays: 5,
      },
    });

    expect(result.forecast.averageDailyUsage).toBe(0);
    expect(result.forecast.daysOfSupply).toBeNull();
    expect(result.daysOfStockRemaining.status).toBe("UNKNOWN_ZERO_DEMAND");
    expect(result.forecast.projectedStockoutAt).toBeNull();
    expect(result.forecast.safetyStockBreachAt).toBeNull();
    expect(result.dailyProjection.dailyProjections[13].closingStock).toBe(40);
    expect(result.reorderPoint.reorderPointQuantity).toBe(10);
    expect(result.reorderPoint.shouldReorderOnHandOnly).toBe(false);
    expect(result.dataQualityIndicator.uncertaintyLevel).toBe("HIGH");
    expect(result.dataQualityIndicator.demandSurgeRatio).toBeNull();
    expect(result.forecast.reasonCodes).toContain("ZERO_CONSUMPTION_HISTORY");
  });

  it("Scenario 4: Low historical data and missing days produce LIMITED / INSUFFICIENT quality", () => {
    const limitedHistory = buildHistory("2026-12-02", [8, 10, null, 12]);

    const limitedResult = runForecastAndStockoutEngine({
      facilityId: "00000000-0000-4000-8000-000000000003",
      medicineId: "00000000-0000-4000-8000-000000000104",
      asOf: "2026-12-06T00:00:00.000Z",
      usableAvailableQuantity: 60,
      consumptionHistory: limitedHistory,
      config: {
        method: "ROLLING_AVERAGE",
        rollingWindowDays: 7,
        horizonDays: 10,
        expectedHistoryDays: 14,
        sufficientHistoryDays: 7,
        limitedHistoryDays: 3,
        safetyStockDays: 4,
      },
    });

    expect(limitedResult.averageDailyUsage.averageDailyUsage).toBe(10);
    expect(limitedResult.averageDailyUsage.validDaysCount).toBe(3);
    expect(limitedResult.averageDailyUsage.missingDaysCount).toBe(1);
    expect(limitedResult.forecast.dataQuality).toBe("LIMITED");
    expect(limitedResult.dataQualityIndicator.demandTrend).toBe(
      "INSUFFICIENT_DATA",
    );
    expect(limitedResult.forecast.reasonCodes).toContain(
      "LOW_HISTORICAL_SAMPLE_SIZE",
    );
    expect(limitedResult.forecast.reasonCodes).toContain(
      "MISSING_CONSUMPTION_DAYS",
    );

    const insufficientResult = runForecastAndStockoutEngine({
      facilityId: "00000000-0000-4000-8000-000000000003",
      medicineId: "00000000-0000-4000-8000-000000000104",
      asOf: "2026-12-06T00:00:00.000Z",
      usableAvailableQuantity: 60,
      consumptionHistory: buildHistory("2026-12-04", [8, 12]),
      config: {
        expectedHistoryDays: 14,
        sufficientHistoryDays: 7,
        limitedHistoryDays: 3,
      },
    });

    expect(insufficientResult.forecast.dataQuality).toBe("INSUFFICIENT");
    expect(insufficientResult.dataQualityIndicator.uncertaintyLevel).toBe(
      "INSUFFICIENT_DATA",
    );
    expect(insufficientResult.forecast.reasonCodes).toContain(
      "INSUFFICIENT_HISTORICAL_DATA",
    );
  });

  it("Scenario 5: Delayed incoming supply causes temporary stockout and never counts unreceived stock as on-hand", () => {
    const history = buildHistory("2026-11-22", [
      10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10,
    ]);

    const result = runForecastAndStockoutEngine({
      facilityId: "00000000-0000-4000-8000-000000000004",
      medicineId: "00000000-0000-4000-8000-000000000105",
      asOf: "2026-12-06T00:00:00.000Z",
      usableAvailableQuantity: 50,
      consumptionHistory: history,
      incomingSupplies: [
        {
          referenceId: "po-delayed-confirmed",
          sourceType: "PURCHASE_ORDER",
          quantity: 100,
          originalExpectedArrivalAt: "2026-12-09T00:00:00.000Z",
          expectedArrivalAt: "2026-12-13T00:00:00.000Z",
          isConfirmed: true,
          provenance: "SIMULATED",
        },
        {
          referenceId: "trf-overdue-unreceived",
          sourceType: "TRANSFER",
          quantity: 40,
          expectedArrivalAt: "2026-12-06T00:00:00.000Z",
          isConfirmed: true,
          provenance: "SIMULATED",
        },
        {
          referenceId: "po-draft-unconfirmed",
          sourceType: "PURCHASE_ORDER",
          quantity: 80,
          expectedArrivalAt: "2026-12-08T00:00:00.000Z",
          isConfirmed: false,
          provenance: "SIMULATED",
        },
      ],
      config: {
        horizonDays: 8,
        leadTimeDays: 5,
        safetyStockQuantity: 30,
      },
    });

    expect(result.forecast.daysOfSupply).toBe(5);
    expect(result.dailyProjection.overdueUnreceivedReferenceIds).toEqual([
      "trf-overdue-unreceived",
    ]);
    expect(result.dailyProjection.excludedUnconfirmedReferenceIds).toEqual([
      "po-draft-unconfirmed",
    ]);

    expect(result.forecast.safetyStockBreachAt).toBe(
      "2026-12-09T00:00:00.000Z",
    );
    expect(result.forecast.projectedStockoutAt).toBe(
      "2026-12-11T00:00:00.000Z",
    );
    expect(result.safetyStockBreach.bufferDaysBeforeStockout).toBe(2);
    expect(result.predictedStockout.minimumProjectedStock).toBe(-10);
    expect(result.predictedStockout.maximumProjectedDeficit).toBe(10);
    expect(result.dailyProjection.dailyProjections[5].closingStock).toBe(-10);
    expect(result.dailyProjection.dailyProjections[6].closingStock).toBe(80);
    expect(result.dailyProjection.dailyProjections[6].isStockout).toBe(false);

    expect(result.reorderPoint.reorderPointQuantity).toBe(80);
    expect(result.reorderPoint.confirmedInboundWithinLeadTime).toBe(0);
    expect(result.reorderPoint.netReorderGap).toBe(30);
  });

  it("Scenario 6: Negative projected stock tracks cumulative deficit and separates immediate breach from stockout", () => {
    const history = buildHistory("2026-11-22", [
      15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15,
    ]);

    const result = runForecastAndStockoutEngine({
      facilityId: "00000000-0000-4000-8000-000000000005",
      medicineId: "00000000-0000-4000-8000-000000000106",
      asOf: "2026-12-06T00:00:00.000Z",
      usableAvailableQuantity: 25,
      consumptionHistory: history,
      incomingSupplies: [],
      config: {
        horizonDays: 7,
        leadTimeDays: 5,
        safetyStockQuantity: 45,
      },
    });

    expect(result.forecast.daysOfSupply).toBe(1.67);
    expect(result.safetyStockBreach.isCurrentlyBelowSafetyStock).toBe(true);
    expect(result.forecast.safetyStockBreachAt).toBe(
      "2026-12-06T00:00:00.000Z",
    );
    expect(result.predictedStockout.isCurrentlyStockedOut).toBe(false);
    expect(result.forecast.projectedStockoutAt).toBe(
      "2026-12-08T00:00:00.000Z",
    );
    expect(result.safetyStockBreach.bufferDaysBeforeStockout).toBe(2);

    const closing = result.dailyProjection.dailyProjections.map(
      (p) => p.closingStock,
    );
    expect(closing).toEqual([10, -5, -20, -35, -50, -65, -80]);
    expect(result.predictedStockout.minimumProjectedStock).toBe(-80);
    expect(result.predictedStockout.maximumProjectedDeficit).toBe(80);
    expect(result.reorderPoint.reorderPointQuantity).toBe(120);
    expect(result.reorderPoint.netReorderGap).toBe(95);
  });

  it("Scenario 7: Matches official EXPECTED_OUTPUTS.md fixtures (SCN-FLAGSHIP-DEMO & SCN-01-IMMINENT-STOCKOUT)", () => {
    const flagship = runForecastAndStockoutEngine({
      facilityId: "00000000-0000-4000-8000-000000000010",
      medicineId: "00000000-0000-4000-8000-000000000210",
      clock: { now: () => new Date("2026-12-06T00:00:00.000Z") },
      usableAvailableQuantity: 20,
      consumptionHistory: buildHistory("2026-11-22", [
        5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5,
      ]),
      config: {
        horizonDays: 14,
        safetyStockQuantity: 10,
      },
    });

    expect(flagship.forecast.averageDailyUsage).toBe(5);
    expect(flagship.forecast.daysOfSupply).toBe(4);
    expect(flagship.forecast.safetyStockBreachAt).toBe(
      "2026-12-09T00:00:00.000Z",
    );
    expect(flagship.forecast.projectedStockoutAt).toBe(
      "2026-12-10T00:00:00.000Z",
    );
    expect(flagship.forecast.dataQuality).toBe("SUFFICIENT");

    const scn01Input: ForecastEngineInput = {
      facilityId: "00000000-0000-4000-8000-000000000010",
      medicineId: "00000000-0000-4000-8000-000000000202",
      asOf: "2026-12-06T00:00:00.000Z",
      usableAvailableQuantity: 12,
      consumptionHistory: buildHistory("2026-11-22", [
        8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8,
      ]),
      incomingSupplies: [
        {
          referenceId: "PO-DRAFT-01",
          sourceType: "PURCHASE_ORDER",
          quantity: 100,
          expectedArrivalAt: "2026-12-07T00:00:00.000Z",
          isConfirmed: false,
        },
      ],
      config: {
        horizonDays: 14,
        safetyStockQuantity: 24,
      },
    };
    const scn01 = runForecastAndStockoutEngine(scn01Input);

    expect(scn01.forecast.averageDailyUsage).toBe(8);
    expect(scn01.forecast.daysOfSupply).toBe(1.5);
    expect(scn01.forecast.safetyStockBreachAt).toBe(
      "2026-12-06T00:00:00.000Z",
    );
    expect(scn01.forecast.projectedStockoutAt).toBe(
      "2026-12-08T00:00:00.000Z",
    );
    expect(scn01.dailyProjection.excludedUnconfirmedReferenceIds).toEqual([
      "PO-DRAFT-01",
    ]);
  });

  it("Scenario 8: Emergency demand surge (SCN-06-EMERGENCY-DEMAND-INCREASE) computes 4.0x demandSurgeRatio", () => {
    // 83 baseline days at 4/day + 7 surge days at 16/day (90 days total)
    const quantities = [
      ...Array.from({ length: 83 }, () => 4),
      ...Array.from({ length: 7 }, () => 16),
    ];
    const history = buildHistory("2026-09-07", quantities);

    const result = runForecastAndStockoutEngine({
      facilityId: "00000000-0000-4000-8000-000000000016",
      medicineId: "00000000-0000-4000-8000-000000000207",
      asOf: "2026-12-06T00:00:00.000Z",
      usableAvailableQuantity: 32,
      consumptionHistory: history,
      incomingSupplies: [
        {
          referenceId: "PO-SUBMITTED-01",
          sourceType: "PURCHASE_ORDER",
          quantity: 100,
          expectedArrivalAt: "2026-12-07T00:00:00.000Z",
          isConfirmed: false,
        },
      ],
      config: {
        method: "ROLLING_AVERAGE",
        rollingWindowDays: 7,
        horizonDays: 14,
        safetyStockQuantity: 30,
      },
    });

    expect(result.forecast.averageDailyUsage).toBe(16);
    expect(result.forecast.daysOfSupply).toBe(2);
    expect(result.forecast.safetyStockBreachAt).toBe(
      "2026-12-07T00:00:00.000Z",
    );
    expect(result.forecast.projectedStockoutAt).toBe(
      "2026-12-08T00:00:00.000Z",
    );
    expect(result.dataQualityIndicator.demandSurgeRatio).toBe(4);
    expect(result.dataQualityIndicator.demandTrend).toBe("INCREASING");
    expect(result.dataQualityIndicator.seasonalityStatus).toBe("NONE_DETECTED");
    expect(result.forecast.reasonCodes).toContain("DEMAND_SURGE_DETECTED");
  });
});
