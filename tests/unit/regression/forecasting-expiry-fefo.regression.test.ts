import { describe, expect, it } from "vitest";
import {
  calculateExponentialSmoothing,
  calculateReorderPoint,
  runForecastAndStockoutEngine,
  type DailyConsumptionObservation,
} from "@/domain/forecasting";
import {
  allocateBatchesFEFO,
  analyzeExpiryIntelligence,
  evaluateBatchEligibility,
  type ExpiryBatchInput,
} from "@/domain/expiry";
import { usableQuantity } from "@/domain/inventory/quantities";

const AS_OF = "2026-12-07T08:00:00.000Z";
const AS_OF_DATE = "2026-12-07";

const FAC_1 = "10000000-0000-4000-8000-000000000001";
const MED_1 = "20000000-0000-4000-8000-000000000001";

function constantHistory(
  dailyQty: number,
  days = 7,
): DailyConsumptionObservation[] {
  return Array.from({ length: days }, (_, idx) => {
    const day = 30 - (days - 1) + idx;
    const date =
      day <= 30
        ? `2026-11-${String(day).padStart(2, "0")}`
        : `2026-12-${String(day - 30).padStart(2, "0")}`;
    return { date, quantityConsumed: dailyQty };
  });
}

function makeBatch(overrides: Partial<ExpiryBatchInput> = {}): ExpiryBatchInput {
  return {
    id: "30000000-0000-4000-8000-000000000001",
    facilityId: FAC_1,
    medicineId: MED_1,
    batchNumber: "B-001",
    expiryDate: "2026-12-20",
    qualityStatus: "RELEASED",
    physicalQuantity: 100,
    reservedQuantity: 0,
    quarantinedQuantity: 0,
    expiredQuantity: 0,
    usableAvailableQuantity: 100,
    receivedAt: "2026-11-01T08:00:00.000Z",
    unitCostMinor: 10000,
    storageRequirements: ["AMBIENT"],
    handlingRestrictions: [],
    ...overrides,
  };
}

describe("Phase 5D Regression — Forecasting Boundaries", () => {
  it("prevents stockout when confirmed incoming receipt arrives exactly on the projected stockout day", () => {
    // On-hand = 30, ADU = 10/day -> without receipt, Day 3 closingStock = 0 (stockout).
    // Confirmed receipt of 50 arriving on Day 3 (2026-12-10) raises Day 3 closingStock to 50.
    const result = runForecastAndStockoutEngine({
      facilityId: FAC_1,
      medicineId: MED_1,
      usableAvailableQuantity: 30,
      asOf: AS_OF,
      consumptionHistory: constantHistory(10, 7),
      incomingSupplies: [
        {
          referenceId: "TRF-EXACT-DAY3",
          sourceType: "TRANSFER",
          quantity: 50,
          expectedArrivalAt: "2026-12-10T08:00:00.000Z",
          isConfirmed: true,
        },
      ],
      config: { horizonDays: 7, safetyStockQuantity: 15 },
    });

    const day3 = result.dailyProjection.dailyProjections[2];
    expect(day3.dayOffset).toBe(3);
    expect(day3.confirmedIncomingQuantity).toBe(50);
    expect(day3.closingStock).toBe(50);
    expect(day3.isStockout).toBe(false);
    expect(result.predictedStockout.willStockoutWithinHorizon).toBe(false);
  });

  it("treats stock reaching exact safetyStockQuantity as NOT breached, and safetyStockQuantity - 1 as breached", () => {
    // On-hand = 50, ADU = 10/day, safetyStock = 30:
    // Day 1: 40 (ok), Day 2: 30 (exact safetyStock -> NOT breached), Day 3: 20 (< 30 -> breached!)
    const result = runForecastAndStockoutEngine({
      facilityId: FAC_1,
      medicineId: MED_1,
      usableAvailableQuantity: 50,
      asOf: AS_OF,
      consumptionHistory: constantHistory(10, 7),
      config: { horizonDays: 7, safetyStockQuantity: 30 },
    });

    expect(result.dailyProjection.dailyProjections[1].closingStock).toBe(30);
    expect(
      result.dailyProjection.dailyProjections[1].isSafetyStockBreached,
    ).toBe(false);
    expect(result.dailyProjection.dailyProjections[2].closingStock).toBe(20);
    expect(
      result.dailyProjection.dailyProjections[2].isSafetyStockBreached,
    ).toBe(true);
    expect(result.safetyStockBreach.daysUntilSafetyStockBreach).toBe(3);
  });

  it("excludes overdue unreceived confirmed receipts and unconfirmed drafts from projected stock", () => {
    const result = runForecastAndStockoutEngine({
      facilityId: FAC_1,
      medicineId: MED_1,
      usableAvailableQuantity: 20,
      asOf: AS_OF,
      consumptionHistory: constantHistory(10, 7),
      incomingSupplies: [
        {
          referenceId: "PO-OVERDUE",
          sourceType: "PURCHASE_ORDER",
          quantity: 100,
          expectedArrivalAt: "2026-12-06T12:00:00.000Z", // before asOf
          isConfirmed: true,
        },
        {
          referenceId: "PO-DRAFT",
          sourceType: "PURCHASE_ORDER",
          quantity: 100,
          expectedArrivalAt: "2026-12-08T12:00:00.000Z",
          isConfirmed: false,
        },
      ],
      config: { horizonDays: 5, safetyStockQuantity: 10 },
    });

    expect(result.dailyProjection.overdueUnreceivedReferenceIds).toEqual([
      "PO-OVERDUE",
    ]);
    expect(result.dailyProjection.excludedUnconfirmedReferenceIds).toEqual([
      "PO-DRAFT",
    ]);
    // Neither receipt is credited, so 20 / 10 = stockout on Day 2
    expect(result.predictedStockout.daysUntilStockout).toBe(2);
    expect(result.forecast.reasonCodes).toContain(
      "OVERDUE_UNRECEIVED_INBOUND_EXCLUDED",
    );
    expect(result.forecast.reasonCodes).toContain(
      "UNCONFIRMED_INBOUND_EXCLUDED",
    );
  });

  it("handles exponential smoothing boundary values alpha=0 and alpha=1 deterministically", () => {
    const history: DailyConsumptionObservation[] = [
      { date: "2026-12-01", quantityConsumed: 10 },
      { date: "2026-12-02", quantityConsumed: 20 },
      { date: "2026-12-03", quantityConsumed: 30 },
      { date: "2026-12-04", quantityConsumed: 50 },
    ];

    // alpha = 0 -> forecast stays pinned to initialForecast (mean of first 3 = 20)
    const sesZero = calculateExponentialSmoothing(history, 0, 3);
    expect(sesZero.initialForecast).toBe(20);
    expect(sesZero.smoothedDailyDemand).toBe(20);

    // alpha = 1 -> next forecast equals last actual observation (50)
    const sesOne = calculateExponentialSmoothing(history, 1, 3);
    expect(sesOne.smoothedDailyDemand).toBe(50);
  });

  it("handles single observation (INSUFFICIENT) and zero usable stock (DEPLETED) without NaN or Infinity", () => {
    const result = runForecastAndStockoutEngine({
      facilityId: FAC_1,
      medicineId: MED_1,
      usableAvailableQuantity: 0,
      asOf: AS_OF,
      consumptionHistory: [{ date: "2026-12-06", quantityConsumed: 12 }],
      config: { horizonDays: 7, safetyStockQuantity: 20 },
    });

    expect(result.dataQualityIndicator.dataQuality).toBe("INSUFFICIENT");
    expect(result.dataQualityIndicator.standardDeviation).toBeNull();
    expect(result.daysOfStockRemaining.status).toBe("DEPLETED");
    expect(result.daysOfStockRemaining.daysOfSupply).toBe(0);
    expect(result.predictedStockout.isCurrentlyStockedOut).toBe(true);
    expect(result.forecast.reasonCodes).toContain("ALREADY_STOCKED_OUT");
  });

  it("credits confirmed inbound within lead time in calculateReorderPoint and excludes post-lead-time inbound", () => {
    const rop = calculateReorderPoint({
      asOf: AS_OF,
      usableAvailableQuantity: 40,
      forecastDailyDemand: 10,
      safetyStockQuantity: 30,
      leadTimeDays: 5, // ROP = 50 + 30 = 80
      incomingSupplies: [
        {
          referenceId: "PO-IN-LT",
          sourceType: "PURCHASE_ORDER",
          quantity: 45,
          expectedArrivalAt: "2026-12-11T08:00:00.000Z", // Day 4 <= 5
          isConfirmed: true,
        },
        {
          referenceId: "PO-AFTER-LT",
          sourceType: "PURCHASE_ORDER",
          quantity: 100,
          expectedArrivalAt: "2026-12-15T08:00:00.000Z", // Day 8 > 5
          isConfirmed: true,
        },
      ],
    });

    expect(rop.reorderPointQuantity).toBe(80);
    expect(rop.confirmedInboundWithinLeadTime).toBe(45);
    expect(rop.effectiveInventoryPosition).toBe(85);
    expect(rop.shouldReorderOnHandOnly).toBe(true);
    expect(rop.shouldReorderWithConfirmedInbound).toBe(false);
    expect(rop.netReorderGap).toBe(0);
  });
});

describe("Phase 5D Regression — Batch Expiry Boundaries", () => {
  it("enforces exact yesterday / today / tomorrow expiry boundary on facility-local date", () => {
    const yesterday = makeBatch({
      id: "30000000-0000-4000-8000-000000000010",
      batchNumber: "EXP-YESTERDAY",
      expiryDate: "2026-12-06",
      physicalQuantity: 50,
      usableAvailableQuantity: 50,
    });
    const today = makeBatch({
      id: "30000000-0000-4000-8000-000000000011",
      batchNumber: "EXP-TODAY",
      expiryDate: "2026-12-07",
      physicalQuantity: 50,
      usableAvailableQuantity: 50,
    });
    const tomorrow = makeBatch({
      id: "30000000-0000-4000-8000-000000000012",
      batchNumber: "EXP-TOMORROW",
      expiryDate: "2026-12-08",
      physicalQuantity: 50,
      usableAvailableQuantity: 50,
    });

    const evalY = evaluateBatchEligibility(yesterday, AS_OF_DATE);
    const evalT = evaluateBatchEligibility(today, AS_OF_DATE);
    const evalM = evaluateBatchEligibility(tomorrow, AS_OF_DATE);

    expect(evalY.isExpired).toBe(true);
    expect(evalY.isEligible).toBe(false);
    expect(evalY.authoritativeUsableQuantity).toBe(0);
    expect(evalY.daysUntilExpiry).toBe(-1);

    expect(evalT.isExpired).toBe(false);
    expect(evalT.isEligible).toBe(true);
    expect(evalT.authoritativeUsableQuantity).toBe(50);
    expect(evalT.daysUntilExpiry).toBe(0);

    expect(evalM.isExpired).toBe(false);
    expect(evalM.isEligible).toBe(true);
    expect(evalM.authoritativeUsableQuantity).toBe(50);
    expect(evalM.daysUntilExpiry).toBe(1);
  });

  it("marks 100% of usable stock as potentially unused when dailyConsumptionRate is zero and preserves null exposure value when cost is absent", () => {
    const output = analyzeExpiryIntelligence({
      asOfFacilityDate: AS_OF_DATE,
      dailyConsumptionRate: 0,
      batches: [
        makeBatch({
          physicalQuantity: 80,
          usableAvailableQuantity: 80,
          unitCostMinor: null,
        }),
      ],
    });

    expect(output.summary.totalPotentiallyUnusedQuantity).toBe(80);
    expect(output.summary.totalExpiryExposureValueMinor).toBeNull();
    expect(
      output.fefoOrderedEligibleBatches[0].explanations.map((e) => e.code),
    ).toContain("ZERO_CONSUMPTION_RATE");
  });

  it("excludes all non-RELEASED quality statuses and rejects invalid overflowing blocked buckets", () => {
    for (const status of ["HOLD", "QUARANTINED", "REJECTED"]) {
      const res = evaluateBatchEligibility(
        makeBatch({ qualityStatus: status }),
        AS_OF_DATE,
      );
      expect(res.isEligible).toBe(false);
      expect(res.authoritativeUsableQuantity).toBe(0);
      expect(res.exclusionReasons).toContain("NOT_QUALITY_RELEASED");
    }

    const brokenBatch = makeBatch({
      physicalQuantity: 50,
      reservedQuantity: 30,
      quarantinedQuantity: 25,
      expiredQuantity: 0,
    });
    const evalBroken = evaluateBatchEligibility(brokenBatch, AS_OF_DATE);
    expect(evalBroken.isEligible).toBe(false);
    expect(evalBroken.exclusionReasons).toContain("INVALID_BUCKETS");

    expect(() => usableQuantity(brokenBatch, AS_OF_DATE)).toThrow();
  });
});

describe("Phase 5D Regression — FEFO & Batch Redistribution Boundaries", () => {
  it("breaks equal expiryDate and equal receivedAt ties deterministically by ascending batch id", () => {
    const bHighId = makeBatch({
      id: "30000000-0000-4000-8000-000000000099",
      batchNumber: "TIE-Z",
      expiryDate: "2026-12-20",
      receivedAt: "2026-11-10T08:00:00.000Z",
      physicalQuantity: 25,
      usableAvailableQuantity: 25,
    });
    const bLowId = makeBatch({
      id: "30000000-0000-4000-8000-000000000001",
      batchNumber: "TIE-A",
      expiryDate: "2026-12-20",
      receivedAt: "2026-11-10T08:00:00.000Z",
      physicalQuantity: 25,
      usableAvailableQuantity: 25,
    });

    const alloc = allocateBatchesFEFO({
      asOfFacilityDate: AS_OF_DATE,
      batches: [bHighId, bLowId],
      requestedQuantity: 30,
    });

    expect(alloc.isFulfilled).toBe(true);
    expect(alloc.shortfallQuantity).toBe(0);
    expect(alloc.allocations).toHaveLength(2);
    expect(alloc.allocations[0].batchId).toBe(bLowId.id);
    expect(alloc.allocations[0].allocatedQuantity).toBe(25);
    expect(alloc.allocations[0].isPartialBatchAllocation).toBe(false);
    expect(alloc.allocations[1].batchId).toBe(bHighId.id);
    expect(alloc.allocations[1].allocatedQuantity).toBe(5);
    expect(alloc.allocations[1].isPartialBatchAllocation).toBe(true);
    expect(
      alloc.reconciliation.totalUsableBeforeAllocation -
        alloc.totalAllocatedQuantity,
    ).toBe(alloc.reconciliation.totalUsableAfterAllocation);
  });

  it("handles zero requestedQuantity cleanly with zero allocations and full fulfillment", () => {
    const alloc = allocateBatchesFEFO({
      asOfFacilityDate: AS_OF_DATE,
      batches: [makeBatch({ physicalQuantity: 40, usableAvailableQuantity: 40 })],
      requestedQuantity: 0,
    });

    expect(alloc.isFulfilled).toBe(true);
    expect(alloc.totalAllocatedQuantity).toBe(0);
    expect(alloc.shortfallQuantity).toBe(0);
    expect(alloc.allocations).toHaveLength(0);
    expect(alloc.reconciliation.totalUsableAfterAllocation).toBe(40);
  });

  it("enforces exact minRemainingShelfLifeAtArrivalDays boundary and RECIPIENT_DEMAND_UNKNOWN in redistribution", () => {
    // Batch expires 2026-12-22 (15 days from 2026-12-07). Delivery takes 5 days -> 10 days remaining at arrival.
    const batch = makeBatch({
      expiryDate: "2026-12-22",
      physicalQuantity: 100,
      usableAvailableQuantity: 100,
    });

    const exactOk = analyzeExpiryIntelligence({
      asOfFacilityDate: AS_OF_DATE,
      dailyConsumptionRate: 2,
      batches: [batch],
      redistributionContext: {
        expectedDeliveryDays: 5,
        recipientDailyConsumptionRate: 5,
        minRemainingShelfLifeAtArrivalDays: 11, // exact inclusive match (16 - 5 = 11) -> SUITABLE
        recipientSupportedStorage: ["AMBIENT"],
        transportSupportedStorage: ["AMBIENT"],
      },
    });
    expect(exactOk.fefoOrderedEligibleBatches[0].redistribution?.status).toBe(
      "SUITABLE",
    );

    const oneDayShort = analyzeExpiryIntelligence({
      asOfFacilityDate: AS_OF_DATE,
      dailyConsumptionRate: 2,
      batches: [batch],
      redistributionContext: {
        expectedDeliveryDays: 5,
        recipientDailyConsumptionRate: 5,
        minRemainingShelfLifeAtArrivalDays: 12, // 11 inclusive < 12 -> UNSUITABLE
        recipientSupportedStorage: ["AMBIENT"],
        transportSupportedStorage: ["AMBIENT"],
      },
    });
    expect(
      oneDayShort.fefoOrderedEligibleBatches[0].redistribution?.status,
    ).toBe("UNSUITABLE");

    const unknownDemand = analyzeExpiryIntelligence({
      asOfFacilityDate: AS_OF_DATE,
      dailyConsumptionRate: 2,
      batches: [batch],
      redistributionContext: {
        expectedDeliveryDays: 5,
        recipientDailyConsumptionRate: 0,
        minRemainingShelfLifeAtArrivalDays: 10,
        recipientSupportedStorage: ["AMBIENT"],
        transportSupportedStorage: ["AMBIENT"],
      },
    });
    const notes =
      unknownDemand.fefoOrderedEligibleBatches[0].redistribution?.notes.map(
        (n) => n.code,
      ) ?? [];
    expect(notes).toContain("RECIPIENT_DEMAND_UNKNOWN");
  });
});
