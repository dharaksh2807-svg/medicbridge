import { describe, expect, it } from "vitest";
import {
  addDaysIsoDate,
  runForecastAndStockoutEngine,
  type ForecastEngineInput,
} from "@/domain/forecasting";
import {
  analyzeExpiryIntelligence,
  type ExpiryBatchInput,
} from "@/domain/expiry";

function forecastInput(): ForecastEngineInput {
  return {
    facilityId: "00000000-0000-4000-8000-000000000001",
    medicineId: "00000000-0000-4000-8000-000000000002",
    asOf: "2026-12-06T00:00:00.000Z",
    facilityTimezone: "Asia/Kolkata",
    consumptionHistory: Array.from({ length: 14 }, (_, day) => ({
      date: addDaysIsoDate("2026-11-22", day),
      quantityConsumed: 2,
    })),
    batches: [{ usableQuantity: 10, expiryDate: "2027-01-01" }],
    config: { horizonDays: 3, safetyStockQuantity: 0 },
  };
}

describe("Phase 2K integration review counterexamples", () => {
  const coldBatch: ExpiryBatchInput = {
    id: "00000000-0000-4000-8000-000000000003",
    facilityId: "00000000-0000-4000-8000-000000000001",
    medicineId: "00000000-0000-4000-8000-000000000002",
    batchNumber: "REVIEW-COLD",
    expiryDate: "2026-12-31",
    qualityStatus: "RELEASED",
    physicalQuantity: 100,
    reservedQuantity: 0,
    quarantinedQuantity: 0,
    expiredQuantity: 0,
    usableAvailableQuantity: 100,
    storageRequirements: ["COLD_CHAIN"],
  };
  const coldContext = {
    expectedDeliveryDays: 1,
    expectedTransitMinutes: 60,
    recipientDailyConsumptionRate: 5,
    minRemainingShelfLifeAtArrivalDays: 1,
    recipientSupportedStorage: ["COLD_CHAIN"],
    transportSupportedStorage: ["COLD_CHAIN"],
  };

  it("H-06 counts consumption on the facility-local expiry date", () => {
    const result = analyzeExpiryIntelligence({
      asOfFacilityDate: "2026-12-06",
      batches: [{ ...coldBatch, expiryDate: "2026-12-06" }],
      dailyConsumptionRate: 5,
    });
    expect(result.fefoOrderedEligibleBatches[0].projectedConsumedQuantity).toBe(
      5,
    );
  });

  it.each([
    ["2026-12-06T18:29:59.000Z", "SUITABLE", 1, 5],
    ["2026-12-06T18:30:00.000Z", "UNSUITABLE", 0, 0],
  ])(
    "H-06 validates arrival %s at the Kolkata expiry boundary",
    (expectedArrivalAt, status, remainingDays, quantity) => {
      const result = analyzeExpiryIntelligence({
        asOfFacilityDate: "2026-12-06",
        batches: [
          {
            ...coldBatch,
            expiryDate: "2026-12-06",
            storageRequirements: ["AMBIENT"],
          },
        ],
        dailyConsumptionRate: 0,
        redistributionContext: {
          ...coldContext,
          recipientSupportedStorage: ["AMBIENT"],
          transportSupportedStorage: ["AMBIENT"],
          expectedArrivalAt,
          recipientTimezone: "Asia/Kolkata",
        },
      });
      const assessment = result.fefoOrderedEligibleBatches[0].redistribution!;
      expect(assessment.status).toBe(status);
      expect(assessment.remainingShelfLifeAtArrivalDays).toBe(remainingDays);
      expect(assessment.recipientProjectedConsumableQuantity).toBe(quantity);
      expect(assessment.recommendedRedistributionQuantity).toBe(quantity);
    },
  );

  it.each([
    ["America/Los_Angeles", "SUITABLE", 1],
    ["Asia/Kolkata", "UNSUITABLE", 0],
  ])(
    "H-06 uses the recipient calendar date in %s for the same UTC arrival",
    (recipientTimezone, status, remainingDays) => {
      const result = analyzeExpiryIntelligence({
        asOfFacilityDate: "2026-12-06",
        batches: [
          {
            ...coldBatch,
            expiryDate: "2026-12-06",
            storageRequirements: ["AMBIENT"],
          },
        ],
        dailyConsumptionRate: 0,
        redistributionContext: {
          ...coldContext,
          recipientSupportedStorage: ["AMBIENT"],
          transportSupportedStorage: ["AMBIENT"],
          expectedArrivalAt: "2026-12-06T20:00:00.000Z",
          recipientTimezone,
        },
      });
      const assessment = result.fefoOrderedEligibleBatches[0].redistribution!;
      expect(assessment.status).toBe(status);
      expect(assessment.remainingShelfLifeAtArrivalDays).toBe(remainingDays);
      expect(assessment.recipientProjectedConsumableQuantity).toBe(
        remainingDays * 5,
      );
    },
  );

  it("H-06 rejects an exclusive policy supplied by an untyped caller", () => {
    expect(() =>
      analyzeExpiryIntelligence({
        asOfFacilityDate: "2026-12-06",
        batches: [coldBatch],
        dailyConsumptionRate: 1,
        policy: JSON.parse('{"expiryDayCountConvention":"EXCLUSIVE"}'),
      }),
    ).toThrow();
  });

  it("H-06 preserves the resolved EF-06 fixture's five usable calendar days", () => {
    const result = analyzeExpiryIntelligence({
      asOfFacilityDate: "2026-12-06",
      batches: [
        {
          ...coldBatch,
          physicalQuantity: 30,
          usableAvailableQuantity: 30,
          expiryDate: "2026-12-10",
        },
      ],
      dailyConsumptionRate: 5,
    });
    expect(result.fefoOrderedEligibleBatches[0].projectedConsumedQuantity).toBe(
      25,
    );
    expect(result.fefoOrderedEligibleBatches[0].potentiallyUnusedQuantity).toBe(
      5,
    );
  });

  it("H-06 forecasts consumption on expiry day and expires the residual the following day", () => {
    const result = runForecastAndStockoutEngine({
      ...forecastInput(),
      batches: [{ usableQuantity: 10, expiryDate: "2026-12-07" }],
    });
    expect(result.dailyProjection.dailyProjections[0]).toMatchObject({
      expiredQuantity: 0,
      closingStock: 8,
    });
    expect(result.dailyProjection.dailyProjections[1]).toMatchObject({
      expiredQuantity: 8,
      closingStock: -2,
    });
  });

  it("C-01 requires the facility timezone with actual batch buckets", () => {
    expect(() =>
      runForecastAndStockoutEngine({
        ...forecastInput(),
        facilityTimezone: undefined,
      }),
    ).toThrow(/facility timezone/);
  });

  it("C-03 requires review for a cold-chain transfer with no transit limit", () => {
    const result = analyzeExpiryIntelligence({
      asOfFacilityDate: "2026-12-06",
      batches: [coldBatch],
      dailyConsumptionRate: 1,
      redistributionContext: coldContext,
    });
    const assessment = result.fefoOrderedEligibleBatches[0].redistribution!;
    expect(assessment.status).toBe("UNKNOWN");
    expect(assessment.recommendedRedistributionQuantity).toBe(0);
    expect(assessment.notes.map((note) => note.code)).toContain(
      "COLD_CHAIN_TRANSIT_UNVERIFIED",
    );
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, -1])(
    "C-03 rejects invalid transit duration %s",
    (expectedTransitMinutes) => {
      expect(() =>
        analyzeExpiryIntelligence({
          asOfFacilityDate: "2026-12-06",
          batches: [{ ...coldBatch, maxColdChainTransitMinutes: 240 }],
          dailyConsumptionRate: 1,
          redistributionContext: { ...coldContext, expectedTransitMinutes },
        }),
      ).toThrow();
    },
  );

  it("C-01 excludes incoming expired stock before satisfying backlog or demand", () => {
    const result = runForecastAndStockoutEngine({
      ...forecastInput(),
      batches: [],
      incomingSupplies: [
        {
          referenceId: "expired-on-arrival",
          sourceType: "TRANSFER",
          quantity: 10,
          expectedArrivalAt: "2026-12-07T12:00:00.000Z",
          expiryDate: "2026-12-06",
          isConfirmed: true,
        },
      ],
    });

    expect(result.dailyProjection.dailyProjections[1]).toMatchObject({
      expiredQuantity: 10,
      closingStock: -4,
      isStockout: true,
    });
    expect(result.dailyProjection.totalExpiredWithinHorizon).toBe(10);
  });

  it("C-01 evaluates batch DATE boundaries in the facility timezone", () => {
    const result = runForecastAndStockoutEngine({
      ...forecastInput(),
      asOf: "2026-12-06T20:00:00.000Z", // Dec 7 in Kolkata
      facilityTimezone: "Asia/Kolkata",
      batches: [
        { usableQuantity: 50, expiryDate: "2026-12-06" },
        { usableQuantity: 10, expiryDate: "2026-12-07" },
      ],
    });

    expect(result.usableAvailableQuantity).toBe(10);
    expect(result.dailyProjection.dailyProjections[0].expiredQuantity).toBe(10);
    expect(result.dailyProjection.totalExpiredWithinHorizon).toBe(10);
  });

  it("C-01 labels scalar-only forecasts as lacking batch expiry data", () => {
    const result = runForecastAndStockoutEngine({
      ...forecastInput(),
      batches: undefined,
      usableAvailableQuantity: 10,
    });
    expect(result.forecast.reasonCodes).toContain(
      "BATCH_EXPIRY_DATA_NOT_SUPPLIED",
    );
  });

  it("H-03 excludes future observations from demand and flags the exclusion", () => {
    const input = forecastInput();
    const result = runForecastAndStockoutEngine({
      ...input,
      consumptionHistory: [
        ...input.consumptionHistory,
        { date: "2026-12-06", quantityConsumed: 1000 },
        { date: "2026-12-07", quantityConsumed: 1000 },
      ],
    });
    expect(result.forecast.averageDailyUsage).toBe(2);
    expect(result.forecast.reasonCodes).toContain(
      "FUTURE_CONSUMPTION_DATES_EXCLUDED",
    );
  });

  it("H-03 explicit missing rows cannot hide stale history", () => {
    const result = runForecastAndStockoutEngine({
      ...forecastInput(),
      consumptionHistory: [
        ...Array.from({ length: 7 }, (_, day) => ({
          date: addDaysIsoDate("2026-11-10", day),
          quantityConsumed: 2,
        })),
        { date: "2026-12-05", quantityConsumed: null },
      ],
    });
    expect(result.dataQualityIndicator.missingDaysCount).toBe(19);
    expect(result.forecast.dataQuality).toBe("INSUFFICIENT");
    expect(result.forecast.reasonCodes).toContain("STALE_CONSUMPTION_HISTORY");
  });
});
