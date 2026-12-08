import { describe, it, expect } from "vitest";
import {
  DEFAULT_EMERGENCY_PRIORITISATION_CONFIG,
  EmergencyConfigValidationError,
  createEmergencyPrioritisationConfig,
  evaluateDemandSurge,
  evaluateEmergencyPriority,
  prioritiseEmergencyQueue,
  type EmergencyPrioritisationInput,
} from "@/domain/emergency";

/** Fixed deterministic clock matching tests/fixtures/EXPECTED_OUTPUTS.md */
const SCENARIO_AS_OF = "2026-12-06T00:00:00.000Z";

function makeBaseInput(
  overrides: Partial<EmergencyPrioritisationInput> = {},
): EmergencyPrioritisationInput {
  return {
    itemId: "item-default",
    facilityId: "DEMO-A",
    medicineId: "DEMO-X",
    asOf: SCENARIO_AS_OF,
    predictedStockoutAt: "2026-12-10T00:00:00.000Z", // +96h (4 days)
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

describe("Phase 2H — Emergency Prioritisation Engine", () => {
  describe("1. Emergency shortages & repo scenario alignment", () => {
    it("matches SCN-01-IMMINENT-STOCKOUT: CRITICAL medicine with 48h stockout and DRAFT PO excluded", () => {
      const input = makeBaseInput({
        itemId: "scn-01-ceftriaxone",
        facilityId: "DEMO-A",
        medicineId: "SYN-MED-02",
        predictedStockoutAt: "2026-12-08T00:00:00.000Z", // +48h (2.0d)
        projectedAvailableStock: 12,
        criticalityConfig: {
          criticality: "CRITICAL",
          provenance: "VERIFIED",
        },
        demandSurge: {
          baselineDailyUsage: 8,
          recentDailyUsage: 8,
          provenance: "VERIFIED",
        },
        facilityServiceDependency: {
          serviceDependencyScore: 0.95,
          dependentUnits: ["INTENSIVE_CARE", "EMERGENCY_DEPARTMENT"],
          hasTherapeuticSubstitute: false,
          isSingleSourceFacility: true,
          provenance: "VERIFIED",
        },
        expectedReplenishment: [
          {
            referenceId: "PO-DRAFT-01",
            sourceType: "PURCHASE_ORDER",
            status: "DRAFT",
            remainingQuantity: 100,
            expectedArrivalAt: "2026-12-07T00:00:00.000Z",
            provenance: "SIMULATED",
          },
        ],
        requiredDeliveryDeadlineAt: "2026-12-07T21:00:00.000Z",
        deliverySafetyBufferMinutes: 180,
      });

      const result = evaluateEmergencyPriority(input);

      expect(result.eligibilityAndSafety.eligibilityStatus).toBe("ELIGIBLE");
      expect(result.eligibilityAndSafety.urgencyTier).toBe("CRITICAL_IMMINENT");
      expect(result.eligibilityAndSafety.safetyOverride).toBe(
        "SAFETY_OVERRIDE_IMMEDIATE",
      );
      expect(
        result.stockoutUrgency.replenishmentCoverage.confirmedTimelyQuantity,
      ).toBe(0);
      expect(
        result.stockoutUrgency.replenishmentCoverage.unconfirmedExcludedQuantity,
      ).toBe(100);
      expect(result.serviceDisruptionRisk.scope).toBe(
        "FACILITY_SERVICE_CONTINUITY",
      );
      expect(result.serviceDisruptionRisk.level).toBe("CRITICAL");
      expect(result.priorityScore.totalScore).toBeGreaterThanOrEqual(0.75);
      expect(result.priorityScore.totalScore).toBeLessThanOrEqual(1);

      const flags = result.escalationFlags.map((f) => f.code);
      expect(flags).toContain("IMMEDIATE_STOCKOUT_EMERGENCY");
      expect(flags).toContain("CRITICAL_SERVICE_CONTINUITY_RISK");
      expect(flags).toContain("UNCONFIRMED_REPLENISHMENT_EXCLUDED");
    });

    it("matches SCN-FLAGSHIP-DEMO: HIGH medicine with 4-day stockout classifies as HIGH urgencyTier", () => {
      const result = evaluateEmergencyPriority(makeBaseInput());

      expect(result.eligibilityAndSafety.eligibilityStatus).toBe("ELIGIBLE");
      expect(result.eligibilityAndSafety.urgencyTier).toBe("HIGH");
      expect(result.eligibilityAndSafety.safetyOverride).toBe("NONE");
      expect(result.stockoutUrgency.effectiveDaysOfSupply).toBe(4);
    });

    it("forces ALREADY_STOCKED_OUT and SAFETY_OVERRIDE_IMMEDIATE when usable stock is zero", () => {
      const result = evaluateEmergencyPriority(
        makeBaseInput({
          itemId: "already-depleted",
          predictedStockoutAt: null,
          projectedAvailableStock: 0,
          criticalityConfig: { criticality: "CRITICAL", provenance: "VERIFIED" },
        }),
      );

      expect(result.stockoutUrgency.effectiveBand).toBe("ALREADY_STOCKED_OUT");
      expect(result.stockoutUrgency.score).toBe(1);
      expect(result.eligibilityAndSafety.urgencyTier).toBe("CRITICAL_IMMINENT");
      expect(result.eligibilityAndSafety.safetyOverride).toBe(
        "SAFETY_OVERRIDE_IMMEDIATE",
      );
      expect(result.reasonCodes.map((r) => r.code)).toContain(
        "ALREADY_STOCKED_OUT",
      );
    });

    it("detects delivery deadline breach when stockout occurs before required delivery deadline", () => {
      const result = evaluateEmergencyPriority(
        makeBaseInput({
          itemId: "deadline-breached",
          predictedStockoutAt: "2026-12-06T12:00:00.000Z", // +12h
          requiredDeliveryDeadlineAt: "2026-12-06T18:00:00.000Z", // +18h
          criticalityConfig: { criticality: "CRITICAL", provenance: "VERIFIED" },
        }),
      );

      expect(result.stockoutUrgency.isDeliveryDeadlineBreached).toBe(true);
      expect(result.eligibilityAndSafety.hardConstraintsTriggered).toContain(
        "SAFETY_DEADLINE_BREACHED",
      );
      expect(result.escalationFlags.map((f) => f.code)).toContain(
        "DELIVERY_WINDOW_CRITICAL",
      );
    });
  });

  describe("2. Routine shortages", () => {
    it("scores low-criticality outpatient shortage with 12-day cover as LOW with zero emergency flags", () => {
      const result = evaluateEmergencyPriority(
        makeBaseInput({
          itemId: "routine-shortage",
          predictedStockoutAt: "2026-12-18T00:00:00.000Z", // +12d
          projectedAvailableStock: 1200,
          requiredDeliveryDeadlineAt: "2026-12-16T00:00:00.000Z",
          stockoutPredictionProvenance: "VERIFIED",
          deadlineProvenance: "VERIFIED",
          criticalityConfig: {
            criticality: "LOW",
            provenance: "VERIFIED",
          },
          demandSurge: {
            baselineDailyUsage: 100,
            recentDailyUsage: 100,
            provenance: "VERIFIED",
          },
          facilityServiceDependency: {
            serviceDependencyScore: 0.25,
            dependentUnits: ["OUTPATIENT_CLINIC"],
            hasTherapeuticSubstitute: true,
            isSingleSourceFacility: false,
            provenance: "VERIFIED",
          },
        }),
      );

      expect(result.eligibilityAndSafety.eligibilityStatus).toBe("ELIGIBLE");
      expect(result.eligibilityAndSafety.urgencyTier).toBe("LOW");
      expect(result.eligibilityAndSafety.safetyOverride).toBe("NONE");
      expect(result.stockoutUrgency.effectiveBand).toBe("LOW");
      expect(result.demandSurge.level).toBe("NONE");
      expect(result.priorityScore.totalScore).toBeLessThan(0.25);
      expect(result.escalationFlags).toHaveLength(0);
      expect(result.provenanceSummary.allInputsVerified).toBe(true);
    });
  });

  describe("3. Demand spikes", () => {
    it("matches SCN-06-EMERGENCY-DEMAND-INCREASE: 4.0x surge on CRITICAL medicine triggers CRITICAL_IMMINENT and DEMAND_SURGE_ALERT", () => {
      const result = evaluateEmergencyPriority(
        makeBaseInput({
          itemId: "scn-06-norepinephrine",
          facilityId: "DEMO-F",
          medicineId: "SYN-MED-07",
          predictedStockoutAt: "2026-12-08T00:00:00.000Z", // +48h (2d)
          projectedAvailableStock: 32,
          criticalityConfig: {
            criticality: "CRITICAL",
            provenance: "VERIFIED",
          },
          demandSurge: {
            baselineDailyUsage: 4,
            recentDailyUsage: 16, // 4.0x surge
            consecutiveElevatedDays: 7,
            provenance: "ESTIMATED",
          },
          expectedReplenishment: [
            {
              referenceId: "PO-SUBMITTED-01",
              sourceType: "PURCHASE_ORDER",
              status: "SUBMITTED",
              remainingQuantity: 100,
              expectedArrivalAt: "2026-12-07T00:00:00.000Z",
              provenance: "SIMULATED",
            },
          ],
        }),
      );

      expect(result.demandSurge.level).toBe("EXTREME_SURGE");
      expect(result.demandSurge.surgeRatio).toBe(4);
      expect(result.demandSurge.score).toBe(1);
      expect(result.eligibilityAndSafety.urgencyTier).toBe("CRITICAL_IMMINENT");
      expect(result.escalationFlags.map((f) => f.code)).toContain(
        "DEMAND_SURGE_ALERT",
      );
      expect(result.escalationFlags.map((f) => f.code)).toContain(
        "UNCONFIRMED_REPLENISHMENT_EXCLUDED",
      );
    });

    it("detects moderate surge, z-score elevation, and zero-baseline emerging demand", () => {
      const cfg = DEFAULT_EMERGENCY_PRIORITISATION_CONFIG;

      const moderate = evaluateDemandSurge(
        {
          baselineDailyUsage: 100,
          recentDailyUsage: 135,
          provenance: "ESTIMATED",
        },
        cfg,
      );
      expect(moderate.level).toBe("MODERATE_SURGE");

      const highByZScore = evaluateDemandSurge(
        {
          baselineDailyUsage: 100,
          recentDailyUsage: 140, // 1.4x (< 1.6x) but z = 4.0 >= 2.0
          baselineStdDev: 10,
          provenance: "ESTIMATED",
        },
        cfg,
      );
      expect(highByZScore.level).toBe("HIGH_SURGE");
      expect(highByZScore.zScore).toBe(4);

      const zeroBaseline = evaluateDemandSurge(
        {
          baselineDailyUsage: 0,
          recentDailyUsage: 25,
          provenance: "SIMULATED",
        },
        cfg,
      );
      expect(zeroBaseline.level).toBe("INSUFFICIENT_BASELINE");
      expect(zeroBaseline.surgeRatio).toBeNull();
      expect(zeroBaseline.score).toBe(0.5);
    });
  });

  describe("4. Missing criticality data", () => {
    it("applies deterministic conservative fallback without LLM inference and requires manual review", () => {
      const result = evaluateEmergencyPriority(
        makeBaseInput({
          itemId: "missing-criticality",
          predictedStockoutAt: "2026-12-07T12:00:00.000Z", // +36h
          criticalityConfig: null,
        }),
      );

      expect(result.criticality.criticality).toBe("UNCONFIGURED");
      expect(result.criticality.isConfigured).toBe(false);
      expect(result.criticality.requiresManualConfiguration).toBe(true);
      expect(result.criticality.score).toBe(
        DEFAULT_EMERGENCY_PRIORITISATION_CONFIG.missingCriticalityFallbackScore,
      );
      expect(result.eligibilityAndSafety.eligibilityStatus).toBe(
        "ELIGIBLE_REQUIRES_MANUAL_REVIEW",
      );
      expect(result.eligibilityAndSafety.requiresManualReview).toBe(true);
      expect(result.eligibilityAndSafety.safetyOverride).toBe("NONE");
      expect(result.eligibilityAndSafety.hardConstraintsTriggered).toContain(
        "SAFETY_MANUAL_REVIEW_MISSING_CRITICALITY",
      );
      expect(result.escalationFlags.map((f) => f.code)).toContain(
        "MISSING_CRITICALITY_CONFIGURATION",
      );
      expect(result.reasonCodes.map((r) => r.code)).toContain(
        "CRITICALITY_MISSING_CONSERVATIVE_FALLBACK",
      );
    });
  });

  describe("5. Incoming supply (confirmed vs late vs unconfirmed vs partial)", () => {
    it("marks item ineligible when confirmed timely transfer covers the 7-day horizon", () => {
      const result = evaluateEmergencyPriority(
        makeBaseInput({
          itemId: "covered-by-in-transit",
          predictedStockoutAt: "2026-12-07T00:00:00.000Z", // +24h
          projectedAvailableStock: 100,
          requiredDeliveryDeadlineAt: "2026-12-07T00:00:00.000Z",
          demandSurge: {
            baselineDailyUsage: 100,
            recentDailyUsage: 100, // 4.167/hr
            provenance: "VERIFIED",
          },
          expectedReplenishment: [
            {
              referenceId: "TRF-IN-TRANSIT-01",
              sourceType: "TRANSFER",
              status: "IN_TRANSIT",
              remainingQuantity: 800, // +192h -> effective 216h (9d >= 7d)
              expectedArrivalAt: "2026-12-06T12:00:00.000Z", // +12h <= 24h - 1h
              provenance: "VERIFIED",
            },
          ],
        }),
      );

      expect(
        result.stockoutUrgency.replenishmentCoverage.coversHorizonDeficit,
      ).toBe(true);
      expect(result.eligibilityAndSafety.eligibilityStatus).toBe(
        "INELIGIBLE_COVERED_BY_CONFIRMED_SUPPLY",
      );
      expect(result.eligibilityAndSafety.isEligibleForRedistribution).toBe(
        false,
      );
      expect(result.eligibilityAndSafety.urgencyTier).toBe("LOW");
      expect(result.escalationFlags.map((f) => f.code)).not.toContain(
        "IMMEDIATE_STOCKOUT_EMERGENCY",
      );
    });

    it("does not mitigate urgency when confirmed supply arrives after stockout cutoff and emits REPLENISHMENT_ARRIVES_TOO_LATE", () => {
      const result = evaluateEmergencyPriority(
        makeBaseInput({
          itemId: "late-confirmed-po",
          predictedStockoutAt: "2026-12-06T16:00:00.000Z", // +16h
          deliverySafetyBufferMinutes: 180, // cutoff +13h
          expectedReplenishment: [
            {
              referenceId: "PO-ORDERED-01",
              sourceType: "PURCHASE_ORDER",
              status: "ORDERED",
              remainingQuantity: 500,
              expectedArrivalAt: "2026-12-06T20:00:00.000Z", // +20h > +13h
              provenance: "VERIFIED",
            },
          ],
        }),
      );

      expect(result.stockoutUrgency.effectiveStockoutHours).toBe(16);
      expect(
        result.stockoutUrgency.replenishmentCoverage.confirmedLateQuantity,
      ).toBe(500);
      expect(result.eligibilityAndSafety.isEligibleForRedistribution).toBe(true);
      expect(result.escalationFlags.map((f) => f.code)).toContain(
        "REPLENISHMENT_ARRIVES_TOO_LATE",
      );
    });

    it("extends runway partially without falsely marking covered when confirmed timely supply is small", () => {
      const result = evaluateEmergencyPriority(
        makeBaseInput({
          itemId: "partial-confirmed-transfer",
          predictedStockoutAt: "2026-12-06T24:00:00.000Z".replace(
            "06T24",
            "07T00",
          ), // +24h
          projectedAvailableStock: 96,
          demandSurge: {
            baselineDailyUsage: 96,
            recentDailyUsage: 96, // 4/hr
            provenance: "VERIFIED",
          },
          expectedReplenishment: [
            {
              referenceId: "TRF-RESERVED-01",
              sourceType: "TRANSFER",
              status: "RESERVED",
              remainingQuantity: 192, // +48h -> effective 72h (3d < 7d horizon)
              expectedArrivalAt: "2026-12-06T12:00:00.000Z",
              provenance: "VERIFIED",
            },
          ],
        }),
      );

      expect(result.stockoutUrgency.effectiveStockoutHours).toBe(72);
      expect(
        result.stockoutUrgency.replenishmentCoverage.coversHorizonDeficit,
      ).toBe(false);
      expect(result.eligibilityAndSafety.isEligibleForRedistribution).toBe(true);
      expect(result.reasonCodes.map((r) => r.code)).toContain(
        "STOCKOUT_PARTIALLY_EXTENDED_BY_CONFIRMED_SUPPLY",
      );
    });
  });

  describe("6. Hard constraints & lexicographic UrgencyTier ordering separated from weighted score", () => {
    it("orders CRITICAL_IMMINENT ahead of HIGH even when HIGH has a higher weighted [0,1] score, and puts ineligible items last", () => {
      const customConfig = createEmergencyPrioritisationConfig({
        weights: {
          stockoutUrgency: 0.2,
          medicineCriticality: 0.15,
          demandSurge: 0.55,
          serviceDependency: 0.1,
        },
      });

      const criticalImminentLowerWeighted = makeBaseInput({
        itemId: "a-critical-imminent",
        predictedStockoutAt: "2026-12-07T00:00:00.000Z", // +24h -> CRITICAL_IMMINENT + SAFETY_OVERRIDE_IMMEDIATE
        criticalityConfig: { criticality: "CRITICAL", provenance: "VERIFIED" },
        demandSurge: {
          baselineDailyUsage: 100,
          recentDailyUsage: 100, // 0 surge score
          provenance: "VERIFIED",
        },
        facilityServiceDependency: {
          serviceDependencyScore: 0.3,
          hasTherapeuticSubstitute: true,
          provenance: "VERIFIED",
        },
      });

      const highTierHigherWeighted = makeBaseInput({
        itemId: "b-high-tier-high-weighted",
        predictedStockoutAt: "2026-12-10T00:00:00.000Z", // +96h (4d) -> HIGH tier
        criticalityConfig: { criticality: "HIGH", provenance: "VERIFIED" },
        demandSurge: {
          baselineDailyUsage: 100,
          recentDailyUsage: 300, // extreme surge -> 1.0 * 0.55 = 0.55 alone
          consecutiveElevatedDays: 5,
          provenance: "VERIFIED",
        },
        facilityServiceDependency: {
          serviceDependencyScore: 1.0,
          dependentUnits: ["INTENSIVE_CARE"],
          hasTherapeuticSubstitute: false,
          provenance: "VERIFIED",
        },
      });

      const coveredIneligible = makeBaseInput({
        itemId: "c-covered-ineligible",
        predictedStockoutAt: "2026-12-07T00:00:00.000Z",
        criticalityConfig: { criticality: "CRITICAL", provenance: "VERIFIED" },
        demandSurge: {
          baselineDailyUsage: 100,
          recentDailyUsage: 250,
          provenance: "VERIFIED",
        },
        expectedReplenishment: [
          {
            referenceId: "TRF-COVER-01",
            sourceType: "TRANSFER",
            status: "DISPATCHED",
            remainingQuantity: 3000,
            expectedArrivalAt: "2026-12-06T06:00:00.000Z",
            provenance: "VERIFIED",
          },
        ],
      });

      const queue = prioritiseEmergencyQueue(
        [coveredIneligible, highTierHigherWeighted, criticalImminentLowerWeighted],
        customConfig,
      );

      expect(queue.rankedQueue.map((r) => r.itemId)).toEqual([
        "a-critical-imminent",
        "b-high-tier-high-weighted",
        "c-covered-ineligible",
      ]);
      // Confirm weighted score alone would have inverted the order, proving Stage 1 governs Stage 2
      expect(queue.rankedQueue[1].priorityScore.totalScore).toBeGreaterThan(
        queue.rankedQueue[0].priorityScore.totalScore,
      );
      expect(queue.safetyOverrides).toHaveLength(1);
      expect(queue.eligibleItems).toHaveLength(2);
      expect(queue.ineligibleItems).toHaveLength(1);
    });
  });

  describe("7. Configuration validation", () => {
    it("rejects weights that do not sum to 1.0 and invalid day thresholds", () => {
      expect(() =>
        createEmergencyPrioritisationConfig({
          weights: {
            stockoutUrgency: 0.5,
            medicineCriticality: 0.5,
            demandSurge: 0.2,
            serviceDependency: 0.1,
          },
        }),
      ).toThrow(EmergencyConfigValidationError);

      expect(() =>
        createEmergencyPrioritisationConfig({
          stockoutThresholds: {
            imminentDays: 6,
            highDays: 5,
          },
        }),
      ).toThrow(EmergencyConfigValidationError);
    });
  });
});
