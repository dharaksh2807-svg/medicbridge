import { describe, expect, it } from "vitest";
import {
  addDaysIsoDate,
  runForecastAndStockoutEngine,
  type DailyConsumptionObservation,
} from "@/domain/forecasting";
import {
  analyzeExpiryIntelligence,
  type ExpiryBatchInput,
} from "@/domain/expiry";
import {
  DEFAULT_EMERGENCY_PRIORITISATION_CONFIG,
  EmergencyConfigValidationError,
  createEmergencyPrioritisationConfig,
  evaluateDemandSurge,
  evaluateEmergencyPriority,
  prioritiseEmergencyQueue,
  type EmergencyPrioritisationInput,
} from "@/domain/emergency";

const SCENARIO_AS_OF = "2026-12-06T00:00:00.000Z";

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

function makeExpiryBatch(
  overrides: Partial<ExpiryBatchInput> = {},
): ExpiryBatchInput {
  const physical = overrides.physicalQuantity ?? 100;
  const reserved = overrides.reservedQuantity ?? 0;
  const quarantined = overrides.quarantinedQuantity ?? 0;
  const expired = overrides.expiredQuantity ?? 0;

  return {
    id: "00000000-0000-4000-8000-000000000901",
    facilityId: "00000000-0000-4000-8000-000000000100",
    medicineId: "00000000-0000-4000-8000-000000000200",
    batchNumber: "BN-2K-01",
    expiryDate: "2026-12-31",
    qualityStatus: "RELEASED",
    physicalQuantity: physical,
    reservedQuantity: reserved,
    quarantinedQuantity: quarantined,
    expiredQuantity: expired,
    usableAvailableQuantity: Math.max(
      0,
      physical - reserved - quarantined - expired,
    ),
    receivedAt: "2026-10-01T00:00:00.000Z",
    unitCostMinor: 1000,
    storageRequirements: ["AMBIENT"],
    handlingRestrictions: ["NONE"],
    provenance: "SIMULATED",
    ...overrides,
  };
}

function makeEmergencyInput(
  overrides: Partial<EmergencyPrioritisationInput> = {},
): EmergencyPrioritisationInput {
  return {
    itemId: "em-2k-default",
    facilityId: "DEMO-A",
    medicineId: "DEMO-X",
    asOf: SCENARIO_AS_OF,
    predictedStockoutAt: "2026-12-10T00:00:00.000Z",
    stockoutPredictionProvenance: "ESTIMATED",
    criticalityConfig: {
      criticality: "HIGH",
      configuredBy: "formulary-seed",
      provenance: "VERIFIED",
    },
    demandSurge: {
      baselineDailyUsage: 5,
      recentDailyUsage: 5,
      baselineStdDev: 0.5,
      provenance: "VERIFIED",
    },
    facilityServiceDependency: {
      serviceDependencyScore: 0.65,
      dependentUnits: ["INPATIENT_WARD"],
      hasTherapeuticSubstitute: true,
      isSingleSourceFacility: false,
      provenance: "VERIFIED",
    },
    projectedAvailableStock: 20,
    stockProvenance: "VERIFIED",
    safetyStockQuantity: 10,
    expectedReplenishment: [],
    requiredDeliveryDeadlineAt: "2026-12-09T23:00:00.000Z",
    deliverySafetyBufferMinutes: 60,
    deadlineProvenance: "ESTIMATED",
    ...overrides,
  };
}

describe("Phase 2K — Core Intelligence Remediation Regression Suite", () => {
  describe("C-01: Mid-horizon FEFO batch expiry in forecasting projection", () => {
    it("Case A (SS-05): expires 44 remaining units on Day 4 (2026-12-10) and closes Day 7 at 37", () => {
      const history = buildHistory("2026-11-22", Array(14).fill(2));
      const result = runForecastAndStockoutEngine({
        facilityId: "00000000-0000-4000-8000-000000000001",
        medicineId: "00000000-0000-4000-8000-000000000101",
        asOf: SCENARIO_AS_OF,
        consumptionHistory: history,
        facilityTimezone: "Asia/Kolkata",
        batches: [
          {
            batchId: "00000000-0000-4000-8000-000000000011",
            batchNumber: "B-SHORT",
            usableQuantity: 50,
            expiryDate: "2026-12-09",
            qualityStatus: "RELEASED",
          },
          {
            batchId: "00000000-0000-4000-8000-000000000012",
            batchNumber: "B-LONG",
            usableQuantity: 45,
            expiryDate: "2027-06-01",
            qualityStatus: "RELEASED",
          },
        ],
        config: {
          horizonDays: 7,
          safetyStockQuantity: 30,
        },
      });

      expect(result.usableAvailableQuantity).toBe(95);
      expect(result.dailyProjection.dailyProjections[2].closingStock).toBe(89);
      expect(result.dailyProjection.dailyProjections[3].expiredQuantity).toBe(
        44,
      );
      expect(result.dailyProjection.dailyProjections[3].closingStock).toBe(43);
      expect(result.dailyProjection.dailyProjections[6].closingStock).toBe(37);
      expect(result.dailyProjection.totalExpiredWithinHorizon).toBe(44);
      expect(result.forecast.reasonCodes).toContain(
        "MID_HORIZON_BATCH_EXPIRY_PROJECTED",
      );
    });

    it("Case B: single expiring batch detects Day 4 stockout (2026-12-10T00:00:00.000Z)", () => {
      const history = buildHistory("2026-11-22", Array(14).fill(2));
      const result = runForecastAndStockoutEngine({
        facilityId: "00000000-0000-4000-8000-000000000001",
        medicineId: "00000000-0000-4000-8000-000000000102",
        asOf: SCENARIO_AS_OF,
        consumptionHistory: history,
        facilityTimezone: "Asia/Kolkata",
        batches: [
          {
            batchId: "00000000-0000-4000-8000-000000000013",
            batchNumber: "B-ONLY",
            usableQuantity: 50,
            expiryDate: "2026-12-09",
            qualityStatus: "RELEASED",
          },
        ],
        config: {
          horizonDays: 14,
          safetyStockQuantity: 10,
        },
      });

      expect(result.predictedStockout.willStockoutWithinHorizon).toBe(true);
      expect(result.predictedStockout.daysUntilStockout).toBe(4);
      expect(result.forecast.projectedStockoutAt).toBe(
        "2026-12-10T00:00:00.000Z",
      );
      expect(result.dailyProjection.totalExpiredWithinHorizon).toBe(44);
    });
  });

  describe("C-02: Overdue unreceived inbound excluded from timely replenishment", () => {
    it("excludes overdue PO (etaHours = -48h) and keeps item CRITICAL_IMMINENT and eligible", () => {
      const result = evaluateEmergencyPriority(
        makeEmergencyInput({
          itemId: "c02-overdue-po",
          predictedStockoutAt: "2026-12-07T00:00:00.000Z", // +24h
          projectedAvailableStock: 100,
          deliverySafetyBufferMinutes: 180,
          demandSurge: {
            baselineDailyUsage: 100,
            recentDailyUsage: 100,
            provenance: "VERIFIED",
          },
          expectedReplenishment: [
            {
              referenceId: "PO-OVERDUE-01",
              sourceType: "PURCHASE_ORDER",
              status: "ORDERED",
              remainingQuantity: 800,
              expectedArrivalAt: "2026-12-04T00:00:00.000Z", // -48h overdue
              provenance: "VERIFIED",
            },
          ],
        }),
      );

      expect(
        result.stockoutUrgency.replenishmentCoverage.confirmedTimelyQuantity,
      ).toBe(0);
      expect(
        result.stockoutUrgency.replenishmentCoverage.overdueUnreceivedQuantity,
      ).toBe(800);
      expect(
        result.stockoutUrgency.replenishmentCoverage.coversHorizonDeficit,
      ).toBe(false);
      expect(result.stockoutUrgency.effectiveStockoutHours).toBe(24);
      expect(result.eligibilityAndSafety.isEligibleForRedistribution).toBe(
        true,
      );
      expect(result.eligibilityAndSafety.urgencyTier).toBe("CRITICAL_IMMINENT");
      expect(result.escalationFlags.map((f) => f.code)).toContain(
        "OVERDUE_REPLENISHMENT_UNRECEIVED",
      );
    });
  });

  describe("C-03: Fail closed on omitted cold-chain/storage/handling capabilities", () => {
    it("fails closed (UNKNOWN, requiresHumanReview=true, recommendedQty=0) when capabilities are omitted", () => {
      const batch = makeExpiryBatch({
        expiryDate: "2026-12-31",
        physicalQuantity: 100,
        storageRequirements: ["COLD_CHAIN_2_8C"],
        handlingRestrictions: ["CONTROLLED_SUBSTANCE"],
      });

      const result = analyzeExpiryIntelligence({
        asOfFacilityDate: "2026-12-01",
        batches: [batch],
        dailyConsumptionRate: 1,
        redistributionContext: {
          expectedDeliveryDays: 2,
          recipientDailyConsumptionRate: 5,
          minRemainingShelfLifeAtArrivalDays: 10,
        },
      });

      const red = result.fefoOrderedEligibleBatches[0].redistribution!;
      expect(red.status).toBe("UNKNOWN");
      expect(red.requiresHumanReview).toBe(true);
      expect(red.recommendedRedistributionQuantity).toBe(0);
      expect(red.notes.map((n) => n.code)).toContain(
        "STORAGE_CAPABILITY_UNVERIFIED",
      );
      expect(red.notes.map((n) => n.code)).toContain(
        "HANDLING_CAPABILITY_UNVERIFIED",
      );
    });

    it("blocks cold-chain transfer when expectedTransitMinutes exceeds maxColdChainTransitMinutes", () => {
      const batch = makeExpiryBatch({
        expiryDate: "2026-12-31",
        physicalQuantity: 100,
        storageRequirements: ["COLD_CHAIN_2_8C"],
        handlingRestrictions: ["NONE"],
        maxColdChainTransitMinutes: 240,
      });

      const result = analyzeExpiryIntelligence({
        asOfFacilityDate: "2026-12-01",
        batches: [batch],
        dailyConsumptionRate: 1,
        redistributionContext: {
          expectedDeliveryDays: 1,
          expectedTransitMinutes: 300,
          recipientDailyConsumptionRate: 5,
          minRemainingShelfLifeAtArrivalDays: 10,
          transportSupportedStorage: ["COLD_CHAIN_2_8C"],
          recipientSupportedStorage: ["COLD_CHAIN_2_8C"],
        },
      });

      const red = result.fefoOrderedEligibleBatches[0].redistribution!;
      expect(red.status).toBe("UNSUITABLE");
      expect(red.recommendedRedistributionQuantity).toBe(0);
      expect(red.blockers.map((b) => b.code)).toContain(
        "COLD_CHAIN_TRANSIT_LIMIT_EXCEEDED",
      );
    });
  });

  describe("C-04: Unconditionally block batches expiring before arrival", () => {
    it("returns UNSUITABLE with maxRedistributableQuantity=0 even when shelf-life policy and recipient ADU are null", () => {
      const batch = makeExpiryBatch({
        expiryDate: "2026-12-08",
        physicalQuantity: 100,
      });

      const result = analyzeExpiryIntelligence({
        asOfFacilityDate: "2026-12-06",
        batches: [batch],
        dailyConsumptionRate: 2,
        redistributionContext: {
          expectedDeliveryDays: 5,
          recipientDailyConsumptionRate: null,
          minRemainingShelfLifeAtArrivalDays: null,
        },
      });

      const red = result.fefoOrderedEligibleBatches[0].redistribution!;
      expect(red.remainingShelfLifeAtArrivalDays).toBe(0);
      expect(red.status).toBe("UNSUITABLE");
      expect(red.maxRedistributableQuantity).toBe(0);
      expect(red.recommendedRedistributionQuantity).toBe(0);
      expect(red.blockers.map((b) => b.code)).toContain(
        "EXPIRES_BEFORE_ARRIVAL",
      );
    });
  });

  describe("H-01: Fractional ADU stockout precision (no cumulative 2-decimal drift)", () => {
    it("SF-04: 10 units at ADU 10/3 stocks out on Day 3 (2026-12-09), not Day 4", () => {
      const result = runForecastAndStockoutEngine({
        facilityId: "00000000-0000-4000-8000-000000000001",
        medicineId: "00000000-0000-4000-8000-000000000103",
        asOf: SCENARIO_AS_OF,
        usableAvailableQuantity: 10,
        consumptionHistory: buildHistory("2026-12-03", [3, 3, 4]),
        config: {
          rollingWindowDays: 3,
          horizonDays: 10,
          safetyStockQuantity: 2,
        },
      });

      expect(result.daysOfStockRemaining.daysOfSupply).toBe(3);
      expect(result.dailyProjection.dailyProjections[2].closingStock).toBe(0);
      expect(result.dailyProjection.dailyProjections[2].isStockout).toBe(true);
      expect(result.predictedStockout.daysUntilStockout).toBe(3);
      expect(result.forecast.projectedStockoutAt).toBe(
        "2026-12-09T00:00:00.000Z",
      );
    });

    it("7 units at ADU 7/3 also stocks out on Day 3 without phantom +0.01 stock", () => {
      const result = runForecastAndStockoutEngine({
        facilityId: "00000000-0000-4000-8000-000000000001",
        medicineId: "00000000-0000-4000-8000-000000000104",
        asOf: SCENARIO_AS_OF,
        usableAvailableQuantity: 7,
        consumptionHistory: buildHistory("2026-12-03", [2, 2, 3]),
        config: {
          rollingWindowDays: 3,
          horizonDays: 10,
          safetyStockQuantity: 1,
        },
      });

      expect(result.predictedStockout.daysUntilStockout).toBe(3);
      expect(result.dailyProjection.dailyProjections[2].closingStock).toBe(0);
    });
  });

  describe("H-02: Chronological timestamp-based inbound bucketing", () => {
    it("Case A: credits same-day future arrival (+18h) on Day 1 and includes in ROP lead time", () => {
      const result = runForecastAndStockoutEngine({
        facilityId: "00000000-0000-4000-8000-000000000001",
        medicineId: "00000000-0000-4000-8000-000000000105",
        asOf: SCENARIO_AS_OF,
        usableAvailableQuantity: 5,
        consumptionHistory: buildHistory("2026-11-22", Array(14).fill(5)),
        incomingSupplies: [
          {
            referenceId: "TRF-SAME-DAY-18H",
            sourceType: "TRANSFER",
            quantity: 12,
            expectedArrivalAt: "2026-12-06T18:00:00.000Z",
            isConfirmed: true,
          },
        ],
        config: { horizonDays: 5, leadTimeDays: 5, safetyStockQuantity: 5 },
      });

      expect(result.dailyProjection.overdueUnreceivedReferenceIds).toEqual([]);
      expect(
        result.dailyProjection.dailyProjections[0].confirmedIncomingQuantity,
      ).toBe(12);
      expect(result.dailyProjection.dailyProjections[0].closingStock).toBe(12);
      expect(result.reorderPoint.confirmedInboundWithinLeadTime).toBe(12);
    });

    it("Case B & C: does not credit Day 2 late arrivals (+47h59m or non-midnight +29h) on Day 1", () => {
      const caseB = runForecastAndStockoutEngine({
        facilityId: "00000000-0000-4000-8000-000000000001",
        medicineId: "00000000-0000-4000-8000-000000000106",
        asOf: SCENARIO_AS_OF,
        usableAvailableQuantity: 5,
        consumptionHistory: buildHistory("2026-11-22", Array(14).fill(5)),
        incomingSupplies: [
          {
            referenceId: "TRF-LATE-DAY2",
            sourceType: "TRANSFER",
            quantity: 20,
            expectedArrivalAt: "2026-12-07T23:59:00.000Z",
            isConfirmed: true,
          },
        ],
        config: { horizonDays: 5, safetyStockQuantity: 5 },
      });

      expect(
        caseB.dailyProjection.dailyProjections[0].confirmedIncomingQuantity,
      ).toBe(0);
      expect(caseB.dailyProjection.dailyProjections[0].isStockout).toBe(true);
      expect(
        caseB.dailyProjection.dailyProjections[1].confirmedIncomingQuantity,
      ).toBe(20);

      const caseC = runForecastAndStockoutEngine({
        facilityId: "00000000-0000-4000-8000-000000000001",
        medicineId: "00000000-0000-4000-8000-000000000107",
        asOf: "2026-12-06T18:00:00.000Z",
        usableAvailableQuantity: 5,
        consumptionHistory: buildHistory("2026-11-22", Array(14).fill(5)),
        incomingSupplies: [
          {
            referenceId: "TRF-AFTER-DAY1-CLOSE",
            sourceType: "TRANSFER",
            quantity: 20,
            expectedArrivalAt: "2026-12-07T23:00:00.000Z", // +29h -> Day 2
            isConfirmed: true,
          },
        ],
        config: { horizonDays: 5, safetyStockQuantity: 5 },
      });

      expect(
        caseC.dailyProjection.dailyProjections[0].confirmedIncomingQuantity,
      ).toBe(0);
      expect(
        caseC.dailyProjection.dailyProjections[1].confirmedIncomingQuantity,
      ).toBe(20);
    });
  });

  describe("H-03: asOf-anchored trailing missing days & minimum surge baseline", () => {
    it("detects 19 trailing missing days before asOf as stale INSUFFICIENT history", () => {
      const staleHistory = buildHistory("2026-11-10", Array(7).fill(10));
      const result = runForecastAndStockoutEngine({
        facilityId: "00000000-0000-4000-8000-000000000001",
        medicineId: "00000000-0000-4000-8000-000000000108",
        asOf: SCENARIO_AS_OF,
        usableAvailableQuantity: 50,
        consumptionHistory: staleHistory,
        config: { expectedHistoryDays: 14, rollingWindowDays: 7 },
      });

      expect(result.dataQualityIndicator.missingDaysCount).toBe(19);
      expect(result.forecast.dataQuality).toBe("INSUFFICIENT");
      expect(result.dataQualityIndicator.uncertaintyLevel).toBe(
        "INSUFFICIENT_DATA",
      );
      expect(result.forecast.reasonCodes).toContain("MISSING_CONSUMPTION_DAYS");
      expect(result.forecast.reasonCodes).toContain(
        "STALE_CONSUMPTION_HISTORY",
      );
    });

    it("returns null demandSurgeRatio when baseline has fewer than 3 observations", () => {
      const history = buildHistory(
        "2026-11-28",
        [1, 10, 10, 10, 10, 10, 10, 10],
      );
      const result = runForecastAndStockoutEngine({
        facilityId: "00000000-0000-4000-8000-000000000001",
        medicineId: "00000000-0000-4000-8000-000000000109",
        asOf: SCENARIO_AS_OF,
        usableAvailableQuantity: 50,
        consumptionHistory: history,
        config: { rollingWindowDays: 7 },
      });

      expect(result.dataQualityIndicator.demandSurgeRatio).toBeNull();
      expect(result.forecast.reasonCodes).not.toContain(
        "DEMAND_SURGE_DETECTED",
      );
    });
  });

  describe("H-04: Z-score-promoted EXTREME_SURGE score floor & UrgencyTier promotion", () => {
    it("scores >= 0.85 and promotes 2.5-day NORMAL item to CRITICAL_IMMINENT", () => {
      const surge = evaluateDemandSurge(
        {
          baselineDailyUsage: 100,
          recentDailyUsage: 160,
          baselineStdDev: 10,
          provenance: "VERIFIED",
        },
        DEFAULT_EMERGENCY_PRIORITISATION_CONFIG,
      );

      expect(surge.level).toBe("EXTREME_SURGE");
      expect(surge.zScore).toBe(6);
      expect(surge.score).toBe(0.85);

      const res = evaluateEmergencyPriority(
        makeEmergencyInput({
          itemId: "h04-zscore-extreme",
          predictedStockoutAt: "2026-12-08T12:00:00.000Z", // +60h = 2.5d
          criticalityConfig: { criticality: "NORMAL", provenance: "VERIFIED" },
          demandSurge: {
            baselineDailyUsage: 100,
            recentDailyUsage: 160,
            baselineStdDev: 10,
            provenance: "VERIFIED",
          },
        }),
      );

      expect(res.demandSurge.level).toBe("EXTREME_SURGE");
      expect(res.demandSurge.score).toBe(0.85);
      expect(res.eligibilityAndSafety.urgencyTier).toBe("CRITICAL_IMMINENT");
    });
  });

  describe("H-05: Delivery deadline margin calculation", () => {
    it("does not inflate score or trigger DELIVERY_WINDOW_CRITICAL on 4-day routine deadline", () => {
      const res = evaluateEmergencyPriority(makeEmergencyInput());

      expect(res.stockoutUrgency.deliveryDeadlineMarginMinutes).toBe(5700);
      expect(res.stockoutUrgency.score).toBe(0.7133);
      expect(res.stockoutUrgency.isDeliveryDeadlineBreached).toBe(false);
      expect(res.escalationFlags.map((f) => f.code)).not.toContain(
        "DELIVERY_WINDOW_CRITICAL",
      );
    });

    it("triggers DELIVERY_WINDOW_CRITICAL when remaining deadline window is <= 360 min", () => {
      const res = evaluateEmergencyPriority(
        makeEmergencyInput({
          itemId: "h05-tight-window",
          predictedStockoutAt: "2026-12-06T08:00:00.000Z", // +8h
          requiredDeliveryDeadlineAt: "2026-12-06T05:00:00.000Z", // +5h = 300 min
          deliverySafetyBufferMinutes: 180,
        }),
      );

      expect(res.stockoutUrgency.deliveryDeadlineMarginMinutes).toBe(300);
      expect(res.escalationFlags.map((f) => f.code)).toContain(
        "DELIVERY_WINDOW_CRITICAL",
      );
    });
  });

  describe("H-06: Inclusive donor/recipient expiry day-count convention", () => {
    it("uses the corrected SCN-03 expectation of 26 consumed and 64 unused", () => {
      const batch = makeExpiryBatch({
        batchNumber: "B-E-M03-01",
        expiryDate: "2026-12-18",
        physicalQuantity: 90,
      });

      const res = analyzeExpiryIntelligence({
        asOfFacilityDate: "2026-12-06",
        batches: [batch],
        dailyConsumptionRate: 2.0,
        policy: { expiryDayCountConvention: "INCLUSIVE" },
      });

      expect(res.fefoOrderedEligibleBatches[0].projectedConsumedQuantity).toBe(
        26,
      );
      expect(res.fefoOrderedEligibleBatches[0].potentiallyUnusedQuantity).toBe(
        64,
      );
    });

    it("uses identical day-count convention for donor and recipient on expiry day (daysUntilExpiry = 0)", () => {
      const batch = makeExpiryBatch({
        expiryDate: "2026-12-06",
        physicalQuantity: 10,
      });

      const inclusive = analyzeExpiryIntelligence({
        asOfFacilityDate: "2026-12-06",
        batches: [batch],
        dailyConsumptionRate: 5,
        policy: { expiryDayCountConvention: "INCLUSIVE" },
        redistributionContext: {
          expectedDeliveryDays: 0,
          recipientDailyConsumptionRate: 5,
          minRemainingShelfLifeAtArrivalDays: 0,
          transportSupportedStorage: ["AMBIENT"],
          recipientSupportedStorage: ["AMBIENT"],
        },
      });

      expect(
        inclusive.fefoOrderedEligibleBatches[0].projectedConsumedQuantity,
      ).toBe(5);
      expect(
        inclusive.fefoOrderedEligibleBatches[0].redistribution
          ?.recipientProjectedConsumableQuantity,
      ).toBe(5);
    });
  });

  describe("H-07: Missing service dependency & zero-baseline demand emit uncertainty flags", () => {
    it("applies conservative fallback and emits uncertainty flags instead of silent zero", () => {
      const res = evaluateEmergencyPriority(
        makeEmergencyInput({
          itemId: "h07-missing-config",
          facilityServiceDependency: {
            serviceDependencyScore: null,
            dependentUnits: [],
            hasTherapeuticSubstitute: false,
            provenance: "VERIFIED",
          },
          demandSurge: {
            baselineDailyUsage: 0,
            recentDailyUsage: 0,
            provenance: "VERIFIED",
          },
        }),
      );

      expect(res.serviceDisruptionRisk.isConfigured).toBe(false);
      expect(res.serviceDisruptionRisk.requiresManualConfiguration).toBe(true);
      expect(res.serviceDisruptionRisk.score).toBeGreaterThan(0);
      expect(res.escalationFlags.map((f) => f.code)).toContain(
        "MISSING_SERVICE_DEPENDENCY_CONFIGURATION",
      );
      expect(res.escalationFlags.map((f) => f.code)).toContain(
        "INSUFFICIENT_DEMAND_BASELINE",
      );
    });
  });

  describe("H-08: No double-counting of inbound supply & chronological multi-shipment chaining", () => {
    it("prevents double-counting when predictedStockoutIncludesConfirmedReplenishment is true", () => {
      const res = evaluateEmergencyPriority(
        makeEmergencyInput({
          itemId: "h08-no-double-count",
          predictedStockoutAt: "2026-12-09T00:00:00.000Z", // +72h (already includes 192 units)
          predictedStockoutIncludesConfirmedReplenishment: true,
          projectedAvailableStock: 96,
          demandSurge: {
            baselineDailyUsage: 96,
            recentDailyUsage: 96, // 4/hr
            provenance: "VERIFIED",
          },
          expectedReplenishment: [
            {
              referenceId: "TRF-INCLUDED-01",
              sourceType: "TRANSFER",
              status: "RESERVED",
              remainingQuantity: 192,
              expectedArrivalAt: "2026-12-06T12:00:00.000Z",
              provenance: "VERIFIED",
            },
          ],
        }),
      );

      expect(res.stockoutUrgency.effectiveStockoutHours).toBe(72);
      expect(res.reasonCodes.map((r) => r.code)).toContain(
        "REPLENISHMENT_ALREADY_INCLUDED_IN_FORECAST",
      );
    });

    it("chains multiple chronological confirmed shipments so Shipment 1 extends cutoff for Shipment 2", () => {
      const res = evaluateEmergencyPriority(
        makeEmergencyInput({
          itemId: "h08-chained",
          predictedStockoutAt: "2026-12-07T00:00:00.000Z", // +24h
          deliverySafetyBufferMinutes: 180, // 3h
          projectedAvailableStock: 96,
          demandSurge: {
            baselineDailyUsage: 96,
            recentDailyUsage: 96, // 4/hr
            provenance: "VERIFIED",
          },
          expectedReplenishment: [
            // Passed out of chronological order intentionally to verify sorting
            {
              referenceId: "TRF-SECOND-48H",
              sourceType: "TRANSFER",
              status: "IN_TRANSIT",
              remainingQuantity: 500, // +125h -> total 197h
              expectedArrivalAt: "2026-12-08T00:00:00.000Z", // +48h (<= 72-3=69h)
              provenance: "VERIFIED",
            },
            {
              referenceId: "TRF-FIRST-12H",
              sourceType: "TRANSFER",
              status: "RESERVED",
              remainingQuantity: 192, // +48h -> extends runway to 72h
              expectedArrivalAt: "2026-12-06T12:00:00.000Z", // +12h (<= 24-3=21h)
              provenance: "VERIFIED",
            },
          ],
        }),
      );

      expect(
        res.stockoutUrgency.replenishmentCoverage.confirmedTimelyQuantity,
      ).toBe(692);
      expect(
        res.stockoutUrgency.replenishmentCoverage.confirmedLateQuantity,
      ).toBe(0);
      expect(res.stockoutUrgency.effectiveStockoutHours).toBe(197);
    });
  });

  describe("M-01, M-02, M-03, M-04: Medium-severity correctness & data-quality propagation", () => {
    it("M-01: returns null heuristicDailyDemandBand when validDaysCount === 1", () => {
      const res = runForecastAndStockoutEngine({
        facilityId: "00000000-0000-4000-8000-000000000001",
        medicineId: "00000000-0000-4000-8000-000000000110",
        asOf: SCENARIO_AS_OF,
        usableAvailableQuantity: 50,
        consumptionHistory: [{ date: "2026-12-05", quantityConsumed: 10 }],
      });

      expect(res.dataQualityIndicator.dataQuality).toBe("INSUFFICIENT");
      expect(res.dataQualityIndicator.heuristicDailyDemandBand).toBeNull();
    });

    it("M-02: separates already-expired physical stock from future totalPotentiallyUnusedQuantity", () => {
      const expiredBatch = makeExpiryBatch({
        expiryDate: "2026-12-01",
        physicalQuantity: 50,
        quarantinedQuantity: 20,
        expiredQuantity: 30,
        unitCostMinor: 1000,
      });

      const res = analyzeExpiryIntelligence({
        asOfFacilityDate: "2026-12-06",
        batches: [expiredBatch],
        dailyConsumptionRate: 2,
      });

      expect(res.summary.totalPotentiallyUnusedQuantity).toBe(0);
      expect(res.summary.totalAlreadyExpiredQuantity).toBe(50);
      expect(res.summary.totalAlreadyExpiredValueMinor).toBe(50_000);
      expect(res.expiredBatches[0].potentiallyUnusedQuantity).toBe(0);
      expect(res.expiredBatches[0].alreadyExpiredQuantity).toBe(50);
    });

    it("M-03: rejects safetyOverrideImmediateHours > criticalOrSurgeImminentDays * 24 and preserves UrgencyTier ordering", () => {
      expect(() =>
        createEmergencyPrioritisationConfig({
          safetyOverrideImmediateHours: 96,
        }),
      ).toThrow(EmergencyConfigValidationError);

      expect(() =>
        createEmergencyPrioritisationConfig({
          safetyOverrideImmediateHours: Number.NaN,
        }),
      ).toThrow(EmergencyConfigValidationError);

      const queue = prioritiseEmergencyQueue([
        makeEmergencyInput({
          itemId: "high-4d",
          predictedStockoutAt: "2026-12-10T00:00:00.000Z", // +96h -> HIGH
          criticalityConfig: {
            criticality: "CRITICAL",
            provenance: "VERIFIED",
          },
        }),
        makeEmergencyInput({
          itemId: "stocked-out-high-crit",
          predictedStockoutAt: null,
          projectedAvailableStock: 0, // CRITICAL_IMMINENT
          criticalityConfig: { criticality: "HIGH", provenance: "VERIFIED" },
        }),
      ]);

      expect(queue.rankedQueue[0].itemId).toBe("stocked-out-high-crit");
      expect(queue.rankedQueue[1].itemId).toBe("high-4d");
    });

    it("M-04: propagates upstream ForecastDataQuality into Expiry and Emergency engines", () => {
      const expiry = analyzeExpiryIntelligence({
        asOfFacilityDate: "2026-12-06",
        batches: [makeExpiryBatch({ expiryDate: "2026-12-20" })],
        dailyConsumptionRate: 10,
        forecastDataQuality: "INSUFFICIENT",
        forecastAssumptions: ["Only 1 historical observation available."],
      });

      expect(expiry.summary.forecastDataQuality).toBe("INSUFFICIENT");
      expect(expiry.summary.uncertaintyFlags.map((f) => f.code)).toContain(
        "FORECAST_DATA_QUALITY_INSUFFICIENT",
      );
      expect(expiry.assumptions).toContain(
        "Only 1 historical observation available.",
      );

      const emergency = evaluateEmergencyPriority(
        makeEmergencyInput({
          itemId: "m04-low-quality",
          forecastDataQuality: "INSUFFICIENT",
        }),
      );

      expect(emergency.forecastDataQuality).toBe("INSUFFICIENT");
      expect(emergency.reasonCodes.map((r) => r.code)).toContain(
        "FORECAST_DATA_QUALITY_DEGRADED",
      );
      expect(emergency.escalationFlags.map((f) => f.code)).toContain(
        "FORECAST_DATA_QUALITY_LOW",
      );
    });
  });
});
