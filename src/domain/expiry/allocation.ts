import { z } from "zod";
import { evaluateBatchEligibility } from "./eligibility";
import { sortEligibleBatchesFEFO } from "./fefo";
import type {
  FefoAllocationInput,
  FefoAllocationLine,
  FefoAllocationResult,
} from "./types";

export function allocateBatchesFEFO(
  input: FefoAllocationInput,
): FefoAllocationResult {
  z.iso.date().parse(input.asOfFacilityDate);

  if (
    !Number.isSafeInteger(input.requestedQuantity) ||
    input.requestedQuantity < 0
  ) {
    throw new Error(
      `requestedQuantity must be a non-negative integer, received: ${input.requestedQuantity}`,
    );
  }

  const evaluated = input.batches.map((batch) =>
    evaluateBatchEligibility(batch, input.asOfFacilityDate),
  );

  const eligibleSorted = sortEligibleBatchesFEFO(
    evaluated.filter((e) => e.isEligible),
  );
  const excludedBatchIds = evaluated
    .filter((e) => !e.isEligible)
    .map((e) => e.batch.id);

  const totalPhysicalQuantity = input.batches.reduce(
    (sum, b) => sum + b.physicalQuantity,
    0,
  );
  const totalReservedQuantity = input.batches.reduce(
    (sum, b) => sum + b.reservedQuantity,
    0,
  );
  const totalQuarantinedQuantity = input.batches.reduce(
    (sum, b) => sum + b.quarantinedQuantity,
    0,
  );
  const totalExpiredBucketQuantity = input.batches.reduce(
    (sum, b) => sum + b.expiredQuantity,
    0,
  );
  const totalUsableAvailable = eligibleSorted.reduce(
    (sum, e) => sum + e.authoritativeUsableQuantity,
    0,
  );

  let remainingToAllocate = input.requestedQuantity;
  const allocations: FefoAllocationLine[] = [];

  for (let i = 0; i < eligibleSorted.length; i++) {
    if (remainingToAllocate <= 0) break;

    const item = eligibleSorted[i];
    const usable = item.authoritativeUsableQuantity;
    const allocatedQuantity = Math.min(usable, remainingToAllocate);
    const remainingUsableAfterAllocation = usable - allocatedQuantity;

    allocations.push({
      batchId: item.batch.id,
      batchNumber: item.batch.batchNumber,
      expiryDate: item.batch.expiryDate,
      fefoRank: i + 1,
      usableBeforeAllocation: usable,
      allocatedQuantity,
      remainingUsableAfterAllocation,
      isPartialBatchAllocation: allocatedQuantity < usable,
    });

    remainingToAllocate -= allocatedQuantity;
  }

  const totalAllocatedQuantity = input.requestedQuantity - remainingToAllocate;

  return {
    asOfFacilityDate: input.asOfFacilityDate,
    requestedQuantity: input.requestedQuantity,
    totalUsableAvailable,
    totalAllocatedQuantity,
    shortfallQuantity: remainingToAllocate,
    isFulfilled: remainingToAllocate === 0,
    allocations,
    excludedBatchIds,
    reconciliation: {
      totalPhysicalQuantity,
      totalReservedQuantity,
      totalQuarantinedQuantity,
      totalExpiredBucketQuantity,
      totalUsableBeforeAllocation: totalUsableAvailable,
      totalUsableAfterAllocation: totalUsableAvailable - totalAllocatedQuantity,
    },
  };
}
