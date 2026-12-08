import { describe, expect, it } from "vitest";
import {
  allocateBatchesFEFO,
  analyzeExpiryIntelligence,
  type ExpiryBatchInput,
  type RedistributionContext,
} from "@/domain/expiry";

const AS_OF_DATE = "2026-12-01";

function makeBatch(
  overrides: Partial<ExpiryBatchInput> = {},
): ExpiryBatchInput {
  const physical = overrides.physicalQuantity ?? 100;
  const reserved = overrides.reservedQuantity ?? 0;
  const quarantined = overrides.quarantinedQuantity ?? 0;
  const expired = overrides.expiredQuantity ?? 0;

  return {
    id: "00000000-0000-4000-8000-000000000001",
    facilityId: "00000000-0000-4000-8000-000000000100",
    medicineId: "00000000-0000-4000-8000-000000000200",
    batchNumber: "BN-001",
    expiryDate: "2027-01-01",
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

describe("Phase 2G — Expiry Intelligence & FEFO Engine", () => {
  it("treats expiryDate < asOfFacilityDate as expired and expiryDate === asOfFacilityDate as usable today", () => {
    const batches = [
      makeBatch({
        id: "00000000-0000-4000-8000-000000000001",
        batchNumber: "BN-YESTERDAY",
        expiryDate: "2026-11-30",
        physicalQuantity: 50,
      }),
      makeBatch({
        id: "00000000-0000-4000-8000-000000000002",
        batchNumber: "BN-TODAY",
        expiryDate: AS_OF_DATE,
        physicalQuantity: 10,
      }),
      makeBatch({
        id: "00000000-0000-4000-8000-000000000003",
        batchNumber: "BN-TOMORROW",
        expiryDate: "2026-12-02",
        physicalQuantity: 40,
      }),
    ];

    const result = analyzeExpiryIntelligence({
      asOfFacilityDate: AS_OF_DATE,
      batches,
      dailyConsumptionRate: 10,
    });

    expect(result.summary.expiredBatchCount).toBe(1);
    expect(result.summary.eligibleBatchCount).toBe(2);
    expect(result.expiredBatches[0].batchNumber).toBe("BN-YESTERDAY");
    expect(result.fefoOrderedEligibleBatches[0].batchNumber).toBe("BN-TODAY");
    expect(result.fefoOrderedEligibleBatches[0].projectedConsumedQuantity).toBe(
      10,
    );
  });

  it("excludes non-RELEASED, fully quarantined, and fully reserved batches", () => {
    const batches = [
      makeBatch({
        id: "00000000-0000-4000-8000-000000000010",
        qualityStatus: "QUARANTINED",
      }),
      makeBatch({
        id: "00000000-0000-4000-8000-000000000011",
        qualityStatus: "HOLD",
      }),
      makeBatch({
        id: "00000000-0000-4000-8000-000000000012",
        physicalQuantity: 50,
        quarantinedQuantity: 50,
      }),
      makeBatch({
        id: "00000000-0000-4000-8000-000000000013",
        physicalQuantity: 50,
        reservedQuantity: 50,
      }),
      makeBatch({
        id: "00000000-0000-4000-8000-000000000014",
        physicalQuantity: 80,
        reservedQuantity: 20,
        quarantinedQuantity: 10,
      }),
    ];

    const result = analyzeExpiryIntelligence({
      asOfFacilityDate: AS_OF_DATE,
      batches,
      dailyConsumptionRate: 5,
    });

    expect(result.summary.eligibleBatchCount).toBe(1);
    expect(result.summary.excludedNonExpiredBatchCount).toBe(4);
    expect(result.fefoOrderedEligibleBatches[0].usableQuantity).toBe(50);
  });

  it("sorts equal expiry dates deterministically by receivedAt then stable batch id", () => {
    const sameExpiry = "2027-01-15";
    const batches = [
      makeBatch({
        id: "00000000-0000-4000-8000-000000000003",
        expiryDate: sameExpiry,
        receivedAt: "2026-10-10T00:00:00.000Z",
      }),
      makeBatch({
        id: "00000000-0000-4000-8000-000000000001",
        expiryDate: sameExpiry,
        receivedAt: "2026-10-01T00:00:00.000Z",
      }),
      makeBatch({
        id: "00000000-0000-4000-8000-000000000002",
        expiryDate: sameExpiry,
        receivedAt: "2026-10-10T00:00:00.000Z",
      }),
    ];

    const result = analyzeExpiryIntelligence({
      asOfFacilityDate: AS_OF_DATE,
      batches,
      dailyConsumptionRate: 10,
    });

    expect(result.fefoOrderedEligibleBatches.map((b) => b.batchId)).toEqual([
      "00000000-0000-4000-8000-000000000001",
      "00000000-0000-4000-8000-000000000002",
      "00000000-0000-4000-8000-000000000003",
    ]);
  });

  it("projects sequential FEFO consumption and identifies queue-delay expiry exposure", () => {
    const batches = [
      makeBatch({
        id: "00000000-0000-4000-8000-000000000022",
        batchNumber: "BN-B",
        expiryDate: "2026-12-15",
        physicalQuantity: 100,
        unitCostMinor: 2000,
      }),
      makeBatch({
        id: "00000000-0000-4000-8000-000000000021",
        batchNumber: "BN-A",
        expiryDate: "2026-12-10",
        physicalQuantity: 100,
        unitCostMinor: 1000,
      }),
    ];

    const result = analyzeExpiryIntelligence({
      asOfFacilityDate: AS_OF_DATE,
      batches,
      dailyConsumptionRate: 10,
    });

    const [first, second] = result.fefoOrderedEligibleBatches;
    expect(first.batchNumber).toBe("BN-A");
    expect(first.projectedConsumedQuantity).toBe(100);
    expect(first.potentiallyUnusedQuantity).toBe(0);

    expect(second.batchNumber).toBe("BN-B");
    expect(second.projectedConsumedQuantity).toBe(50);
    expect(second.potentiallyUnusedQuantity).toBe(50);
    expect(second.expiryExposureValueMinor).toBe(100_000);
    expect(
      second.explanations.some((e) => e.code === "FEFO_QUEUE_DELAY_EXPOSURE"),
    ).toBe(true);
  });

  it("emits SHELF_LIFE_POLICY_MISSING and returns UNKNOWN when recipient threshold is null", () => {
    const batch = makeBatch({
      expiryDate: "2026-12-31",
      physicalQuantity: 200,
    });

    const context: RedistributionContext = {
      expectedDeliveryDays: 2,
      recipientDailyConsumptionRate: 5,
      minRemainingShelfLifeAtArrivalDays: null,
    };

    const result = analyzeExpiryIntelligence({
      asOfFacilityDate: AS_OF_DATE,
      batches: [batch],
      dailyConsumptionRate: 2,
      redistributionContext: context,
    });

    const proj = result.fefoOrderedEligibleBatches[0];
    expect(proj.redistribution?.status).toBe("UNKNOWN");
    expect(proj.redistribution?.requiresHumanReview).toBe(true);
    expect(result.summary.humanReviewRequiredBatchIds).toEqual([batch.id]);
    expect(
      proj.explanations.some((e) => e.code === "SHELF_LIFE_POLICY_MISSING"),
    ).toBe(true);
  });

  it("blocks redistribution on insufficient shelf life, storage mismatch, or handling mismatch", () => {
    const batch = makeBatch({
      expiryDate: "2026-12-16",
      physicalQuantity: 100,
      storageRequirements: ["COLD_CHAIN_2_8C"],
      handlingRestrictions: ["CONTROLLED_SUBSTANCE"],
    });

    const context: RedistributionContext = {
      expectedDeliveryDays: 3,
      recipientDailyConsumptionRate: 10,
      minRemainingShelfLifeAtArrivalDays: 14,
      transportSupportedStorage: ["COLD_CHAIN_2_8C"],
      recipientSupportedStorage: ["AMBIENT"],
      transportHandlingCapabilities: ["CONTROLLED_SUBSTANCE"],
      recipientHandlingCapabilities: ["NONE"],
    };

    const result = analyzeExpiryIntelligence({
      asOfFacilityDate: AS_OF_DATE,
      batches: [batch],
      dailyConsumptionRate: 1,
      redistributionContext: context,
    });

    const blockers =
      result.fefoOrderedEligibleBatches[0].redistribution?.blockers.map(
        (b) => b.code,
      ) ?? [];
    expect(result.fefoOrderedEligibleBatches[0].redistribution?.status).toBe(
      "UNSUITABLE",
    );
    expect(blockers).toContain("INSUFFICIENT_POST_DELIVERY_SHELF_LIFE");
    expect(blockers).toContain("STORAGE_REQUIREMENT_MISMATCH");
    expect(blockers).toContain("HANDLING_RESTRICTION_MISMATCH");
  });

  it("allocates FEFO across multiple batches with partial allocation and reports shortfall on insufficient stock", () => {
    const batches = [
      makeBatch({
        id: "00000000-0000-4000-8000-000000000031",
        batchNumber: "BN-EARLY",
        expiryDate: "2026-12-10",
        physicalQuantity: 60,
        reservedQuantity: 10,
      }),
      makeBatch({
        id: "00000000-0000-4000-8000-000000000032",
        batchNumber: "BN-LATE",
        expiryDate: "2027-01-10",
        physicalQuantity: 80,
        quarantinedQuantity: 20,
      }),
      makeBatch({
        id: "00000000-0000-4000-8000-000000000033",
        batchNumber: "BN-EXPIRED",
        expiryDate: "2026-11-01",
        physicalQuantity: 100,
      }),
    ];

    const partial = allocateBatchesFEFO({
      asOfFacilityDate: AS_OF_DATE,
      batches,
      requestedQuantity: 70,
    });

    expect(partial.isFulfilled).toBe(true);
    expect(partial.totalAllocatedQuantity).toBe(70);
    expect(partial.shortfallQuantity).toBe(0);
    expect(partial.allocations).toHaveLength(2);
    expect(partial.allocations[0].allocatedQuantity).toBe(50);
    expect(partial.allocations[0].isPartialBatchAllocation).toBe(false);
    expect(partial.allocations[1].allocatedQuantity).toBe(20);
    expect(partial.allocations[1].isPartialBatchAllocation).toBe(true);
    expect(partial.reconciliation.totalUsableAfterAllocation).toBe(40);

    const insufficient = allocateBatchesFEFO({
      asOfFacilityDate: AS_OF_DATE,
      batches,
      requestedQuantity: 150,
    });

    expect(insufficient.isFulfilled).toBe(false);
    expect(insufficient.totalAllocatedQuantity).toBe(110);
    expect(insufficient.shortfallQuantity).toBe(40);
    expect(insufficient.reconciliation.totalUsableAfterAllocation).toBe(0);
  });
});
