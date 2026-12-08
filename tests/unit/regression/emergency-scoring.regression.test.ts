import { describe, expect, it } from "vitest";
import {
  createEmergencyPrioritisationConfig,
  EmergencyConfigValidationError,
  evaluateEmergencyPriority,
  prioritiseEmergencyQueue,
  type EmergencyPrioritisationInput,
} from "@/domain/emergency";

const AS_OF = "2026-12-07T08:00:00.000Z";
const FAC_A = "10000000-0000-4000-8000-000000000001";
const MED_A = "20000000-0000-4000-8000-000000000001";

function hoursFromAsOf(hours: number): string {
  return new Date(Date.parse(AS_OF) + hours * 3_600_000).toISOString();
}

function makeEmergencyInput(
  overrides: Partial<EmergencyPrioritisationInput> = {},
): EmergencyPrioritisationInput {
  return {
    itemId: "item-1",
    facilityId: FAC_A,
    medicineId: MED_A,
    asOf: AS_OF,
    predictedStockoutAt: hoursFromAsOf(96), // 4 days -> HIGH
    stockoutPredictionProvenance: "ESTIMATED",
    criticalityConfig: {
      criticality: "HIGH",
      provenance: "VERIFIED",
    },
    demandSurge: {
      baselineDailyUsage: 10,
      recentDailyUsage: 10,
      provenance: "ESTIMATED",
    },
    facilityServiceDependency: {
      serviceDependencyScore: 0.6,
      dependentUnits: ["INPATIENT_WARD"],
      hasTherapeuticSubstitute: true,
      provenance: "VERIFIED",
    },
    projectedAvailableStock: 40,
    stockProvenance: "VERIFIED",
    safetyStockQuantity: 50,
    expectedReplenishment: [],
    requiredDeliveryDeadlineAt: null,
    deadlineProvenance: "ESTIMATED",
    ...overrides,
  };
}

describe("Phase 5D Regression — Emergency Scoring Boundaries", () => {
  it("classifies exact stockout urgency threshold boundaries (48h CRITICAL_IMMINENT, 49h HIGH, 120h HIGH, 121h MODERATE)", () => {
    const at48h = evaluateEmergencyPriority(
      makeEmergencyInput({
        itemId: "at-48h",
        predictedStockoutAt: hoursFromAsOf(48),
        criticalityConfig: { criticality: "NORMAL", provenance: "VERIFIED" },
      }),
    );
    const at49h = evaluateEmergencyPriority(
      makeEmergencyInput({
        itemId: "at-49h",
        predictedStockoutAt: hoursFromAsOf(49),
        criticalityConfig: { criticality: "NORMAL", provenance: "VERIFIED" },
      }),
    );
    const at120h = evaluateEmergencyPriority(
      makeEmergencyInput({
        itemId: "at-120h",
        predictedStockoutAt: hoursFromAsOf(120),
        criticalityConfig: { criticality: "NORMAL", provenance: "VERIFIED" },
      }),
    );
    const at121h = evaluateEmergencyPriority(
      makeEmergencyInput({
        itemId: "at-121h",
        predictedStockoutAt: hoursFromAsOf(121),
        criticalityConfig: { criticality: "NORMAL", provenance: "VERIFIED" },
      }),
    );

    expect(at48h.eligibilityAndSafety.urgencyTier).toBe("CRITICAL_IMMINENT");
    expect(at49h.eligibilityAndSafety.urgencyTier).toBe("HIGH");
    expect(at120h.eligibilityAndSafety.urgencyTier).toBe("HIGH");
    expect(at121h.eligibilityAndSafety.urgencyTier).toBe("MODERATE");
  });

  it("clamps weighted priority score strictly within [0, 1] even under extreme 10x demand surge", () => {
    const extreme = evaluateEmergencyPriority(
      makeEmergencyInput({
        itemId: "extreme-surge",
        projectedAvailableStock: 0,
        predictedStockoutAt: AS_OF,
        criticalityConfig: { criticality: "CRITICAL", provenance: "VERIFIED" },
        demandSurge: {
          baselineDailyUsage: 5,
          recentDailyUsage: 50, // 10x surge
          baselineStdDev: 1,
          consecutiveElevatedDays: 7,
          provenance: "ESTIMATED",
        },
        facilityServiceDependency: {
          serviceDependencyScore: 1.0,
          dependentUnits: ["EMERGENCY_DEPARTMENT", "INTENSIVE_CARE"],
          hasTherapeuticSubstitute: false,
          isSingleSourceFacility: true,
          provenance: "VERIFIED",
        },
      }),
    );

    expect(extreme.eligibilityAndSafety.urgencyTier).toBe("CRITICAL_IMMINENT");
    expect(extreme.priorityScore.totalScore).toBeGreaterThanOrEqual(0);
    expect(extreme.priorityScore.totalScore).toBeLessThanOrEqual(1);
  });

  it("ranks same-tier items by descending weighted priorityScore and respects custom weights summing to 1.0", () => {
    const highServiceItem = makeEmergencyInput({
      itemId: "high-service",
      predictedStockoutAt: hoursFromAsOf(96), // HIGH
      criticalityConfig: { criticality: "NORMAL", provenance: "VERIFIED" },
      facilityServiceDependency: {
        serviceDependencyScore: 0.95,
        dependentUnits: ["INTENSIVE_CARE"],
        hasTherapeuticSubstitute: false,
        provenance: "VERIFIED",
      },
    });
    const highCritItem = makeEmergencyInput({
      itemId: "high-crit",
      predictedStockoutAt: hoursFromAsOf(96), // HIGH
      criticalityConfig: { criticality: "CRITICAL", provenance: "VERIFIED" },
      facilityServiceDependency: {
        serviceDependencyScore: 0.1,
        dependentUnits: ["OUTPATIENT_CLINIC"],
        hasTherapeuticSubstitute: true,
        provenance: "VERIFIED",
      },
    });

    const serviceHeavyConfig = createEmergencyPrioritisationConfig({
      weights: {
        stockoutUrgency: 0.1,
        medicineCriticality: 0.1,
        demandSurge: 0.1,
        serviceDependency: 0.7,
      },
    });
    const critHeavyConfig = createEmergencyPrioritisationConfig({
      weights: {
        stockoutUrgency: 0.1,
        medicineCriticality: 0.7,
        demandSurge: 0.1,
        serviceDependency: 0.1,
      },
    });

    const queueServiceHeavy = prioritiseEmergencyQueue(
      [highCritItem, highServiceItem],
      serviceHeavyConfig,
    );
    const queueCritHeavy = prioritiseEmergencyQueue(
      [highCritItem, highServiceItem],
      critHeavyConfig,
    );

    expect(queueServiceHeavy.rankedQueue[0].itemId).toBe("high-service");
    expect(queueCritHeavy.rankedQueue[0].itemId).toBe("high-crit");
  });

  it("rejects invalid negative weights or weights not summing to 1.0", () => {
    expect(() =>
      createEmergencyPrioritisationConfig({
        weights: {
          stockoutUrgency: -0.1,
          medicineCriticality: 0.5,
          demandSurge: 0.3,
          serviceDependency: 0.3,
        },
      }),
    ).toThrow(EmergencyConfigValidationError);

    expect(() =>
      createEmergencyPrioritisationConfig({
        weights: {
          stockoutUrgency: 0.4,
          medicineCriticality: 0.4,
          demandSurge: 0.4,
          serviceDependency: 0.4,
        },
      }),
    ).toThrow(EmergencyConfigValidationError);
  });
});
