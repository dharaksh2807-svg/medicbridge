import {
  addMinutes,
  haversineDistanceKm,
  isoDate,
  utcDay,
  type Criticality,
  type SeedConsumptionRecord,
  type SeedFacility,
  type SeedMedicine,
  type SeedMedicineBatch,
  type SeedRouteCache,
  type SeedStockPolicy,
  type SeedTransportPricingProfile,
  type UrgencyTier,
} from "../../scripts/seed/index";
import {
  diffDaysIsoDate,
  extractFacilityDateFromTimestamp,
} from "../../src/domain/forecasting/date-utils";

export function batchUsableQuantity(
  batch: SeedMedicineBatch,
  asOfFacilityDate: string,
): number {
  const expiryStr = isoDate(batch.expiryDate);
  if (batch.qualityStatus !== "RELEASED" || expiryStr < asOfFacilityDate) {
    return 0;
  }
  return Math.max(
    0,
    batch.physicalQuantity -
      batch.reservedQuantity -
      batch.quarantinedQuantity -
      batch.expiredQuantity,
  );
}

export function sortBatchesFefo(
  batches: SeedMedicineBatch[],
): SeedMedicineBatch[] {
  return [...batches].sort((a, b) => {
    const exp = isoDate(a.expiryDate).localeCompare(isoDate(b.expiryDate));
    if (exp !== 0) return exp;
    const rec = a.receivedAt.getTime() - b.receivedAt.getTime();
    if (rec !== 0) return rec;
    return a.id.localeCompare(b.id);
  });
}

export function computeRollingAdu(
  records: SeedConsumptionRecord[],
  lastNDays?: number,
): { adu: number; observations: number } {
  const slice = lastNDays !== undefined ? records.slice(-lastNDays) : records;
  if (slice.length === 0) return { adu: 0, observations: 0 };
  const total = slice.reduce((acc, r) => acc + r.quantity, 0);
  return { adu: total / slice.length, observations: slice.length };
}

export function projectDailyInventory(params: {
  batches: SeedMedicineBatch[];
  adu: number;
  safetyStockQuantity: number;
  asOf: Date;
  horizonDays: number;
  facilityTimezone: string;
  confirmedInboundByDayOffset?: Map<number, number>;
}): {
  initialUsable: number;
  daysOfSupply: number | null;
  safetyStockBreachAt: string | null;
  projectedStockoutAt: string | null;
  dailyEndStock: number[];
} {
  const asOfDate = extractFacilityDateFromTimestamp(
    params.asOf.toISOString(),
    params.facilityTimezone,
  );
  const buckets = sortBatchesFefo(params.batches)
    .map((b) => ({
      expiryStr: isoDate(b.expiryDate),
      qty: batchUsableQuantity(b, asOfDate),
    }))
    .filter((b) => b.qty > 0);

  const initialUsable = buckets.reduce((acc, b) => acc + b.qty, 0);
  const daysOfSupply = params.adu > 0 ? initialUsable / params.adu : null;

  let safetyStockBreachAt: string | null =
    initialUsable < params.safetyStockQuantity
      ? params.asOf.toISOString()
      : null;
  let projectedStockoutAt: string | null =
    initialUsable <= 0 ? params.asOf.toISOString() : null;

  const dailyEndStock: number[] = [];
  let nonBatchBuffer = 0;

  for (let d = 1; d <= params.horizonDays; d++) {
    const dayDate = utcDay(params.asOf, d);
    const dayStr = extractFacilityDateFromTimestamp(
      dayDate.toISOString(),
      params.facilityTimezone,
    );

    // Expire buckets where expiryDate < projectionDay
    for (const bucket of buckets) {
      if (bucket.expiryStr < dayStr) {
        bucket.qty = 0;
      }
    }

    const inbound = params.confirmedInboundByDayOffset?.get(d) ?? 0;
    nonBatchBuffer += inbound;

    let remainingDemand = params.adu;
    for (const bucket of buckets) {
      if (remainingDemand <= 0) break;
      const take = Math.min(bucket.qty, remainingDemand);
      bucket.qty -= take;
      remainingDemand -= take;
    }
    if (remainingDemand > 0 && nonBatchBuffer > 0) {
      const take = Math.min(nonBatchBuffer, remainingDemand);
      nonBatchBuffer -= take;
      remainingDemand -= take;
    }

    const totalRemaining =
      buckets.reduce((acc, b) => acc + b.qty, 0) +
      nonBatchBuffer -
      remainingDemand;
    dailyEndStock.push(totalRemaining);

    if (
      safetyStockBreachAt === null &&
      totalRemaining < params.safetyStockQuantity
    ) {
      safetyStockBreachAt = dayDate.toISOString();
    }
    if (projectedStockoutAt === null && totalRemaining <= 0) {
      projectedStockoutAt = dayDate.toISOString();
    }
  }

  return {
    initialUsable,
    daysOfSupply,
    safetyStockBreachAt,
    projectedStockoutAt,
    dailyEndStock,
  };
}

export function estimateExpiryExposure(params: {
  batches: SeedMedicineBatch[];
  adu: number;
  asOf: Date;
  withinDays: number;
  facilityTimezone: string;
}): Array<{
  batchNumber: string;
  expiryDate: string;
  daysUntilExpiry: number;
  usableQuantity: number;
  projectedConsumedBeforeExpiry: number;
  potentiallyUnused: number;
}> {
  const asOfDate = extractFacilityDateFromTimestamp(
    params.asOf.toISOString(),
    params.facilityTimezone,
  );
  const fefo = sortBatchesFefo(params.batches).filter(
    (b) => batchUsableQuantity(b, asOfDate) > 0,
  );

  let cumulativeConsumedCapacityUsed = 0;
  const results = [];

  for (const b of fefo) {
    const usable = batchUsableQuantity(b, asOfDate);
    const daysUntilExpiry = diffDaysIsoDate(asOfDate, isoDate(b.expiryDate));
    const totalWindowDemand = Math.max(0, (daysUntilExpiry + 1) * params.adu);
    const allocatableDemand = Math.max(
      0,
      totalWindowDemand - cumulativeConsumedCapacityUsed,
    );
    const consumedFromBatch = Math.min(usable, allocatableDemand);
    cumulativeConsumedCapacityUsed += consumedFromBatch;
    const potentiallyUnused = Math.max(0, usable - consumedFromBatch);

    if (daysUntilExpiry <= params.withinDays) {
      results.push({
        batchNumber: b.batchNumber,
        expiryDate: isoDate(b.expiryDate),
        daysUntilExpiry,
        usableQuantity: usable,
        projectedConsumedBeforeExpiry: consumedFromBatch,
        potentiallyUnused,
      });
    }
  }

  return results;
}

export function classifyUrgencyTier(params: {
  daysOfSupply: number | null;
  criticality: Criticality;
  demandSurgeRatio: number;
}): UrgencyTier {
  if (
    params.daysOfSupply !== null &&
    (params.daysOfSupply <= 2 ||
      (params.criticality === "CRITICAL" && params.daysOfSupply <= 3) ||
      (params.demandSurgeRatio >= 2.0 && params.daysOfSupply <= 3))
  ) {
    return "CRITICAL_IMMINENT";
  }
  if (params.daysOfSupply !== null && params.daysOfSupply <= 5) {
    return "HIGH";
  }
  if (params.daysOfSupply !== null && params.daysOfSupply <= 10) {
    return "MODERATE";
  }
  return "LOW";
}

export function evaluateDonorCandidate(params: {
  asOf: Date;
  medicine: SeedMedicine;
  recipient: SeedFacility;
  recipientPolicy: SeedStockPolicy;
  recipientAdu: number;
  recipientProjectedStockoutAt: string | null;
  recipientNeedAtArrival: number;
  recipientInitialUsable: number;
  donor: SeedFacility;
  donorBatches: SeedMedicineBatch[];
  donorPolicy: SeedStockPolicy;
  donorAdu: number;
  donorHasSufficientHistory: boolean;
  route: SeedRouteCache;
  profile: SeedTransportPricingProfile;
  handlingTimings: {
    preparationMinutes: number;
    handlingMinutes: number;
    receivingMinutes: number;
  };
}): {
  feasible: boolean;
  rejectionCodes: string[];
  reasonCodes: string[];
  donorSurplus: number;
  transferableQuantity: number;
  batchAllocations: Array<{
    batchNumber: string;
    quantity: number;
    expiryDate: string;
    remainingShelfLifeDaysAtArrival: number;
  }>;
  straightLineDistanceKm: number;
  roadDistanceKm: number;
  travelMinutes: number;
  totalEtaMinutes: number;
  expectedArrivalAt: string;
  deliveryDeadlineAt: string | null;
  deadlineMarginMinutes: number | null;
  feasibility: "ON_TIME" | "LATE" | "UNKNOWN";
  costEstimate: {
    currency: string;
    fixedVehicleMinor: number;
    distanceCostMinor: number;
    handlingCostMinor: number;
    specialHandlingMinor: number;
    coldChainCostMinor: number;
    totalCostMinor: number;
    costPerUnitMinor: number | null;
    source: "CONFIGURED_SIMULATION";
  };
} {
  const rejectionCodes: string[] = [];
  const reasonCodes: string[] = [];

  const straightLineDistanceKm = Number(
    haversineDistanceKm(
      params.donor.latitude!,
      params.donor.longitude!,
      params.recipient.latitude!,
      params.recipient.longitude!,
    ).toFixed(3),
  );
  const roadDistanceKm = Number(
    (params.route.distanceMeters / 1000).toFixed(2),
  );
  const travelMinutes = Math.round(params.route.durationSeconds / 60);
  const totalEtaMinutes =
    params.handlingTimings.preparationMinutes +
    params.handlingTimings.handlingMinutes +
    travelMinutes +
    params.handlingTimings.receivingMinutes;
  const expectedArrivalAtDate = addMinutes(params.asOf, totalEtaMinutes);
  const arrivalDateStr = extractFacilityDateFromTimestamp(
    expectedArrivalAtDate.toISOString(),
    params.recipient.timezone,
  );

  let deliveryDeadlineAt: string | null = null;
  let deadlineMarginMinutes: number | null = null;
  let feasibility: "ON_TIME" | "LATE" | "UNKNOWN" = "ON_TIME";

  if (params.recipientProjectedStockoutAt !== null) {
    const stockoutDate = new Date(params.recipientProjectedStockoutAt);
    const deadlineDate = addMinutes(
      stockoutDate,
      -params.recipientPolicy.deliverySafetyBufferMinutes,
    );
    deliveryDeadlineAt = deadlineDate.toISOString();
    deadlineMarginMinutes = Math.round(
      (deadlineDate.getTime() - expectedArrivalAtDate.getTime()) / 60_000,
    );
    feasibility = deadlineMarginMinutes >= 0 ? "ON_TIME" : "LATE";
  }

  if (params.recipientInitialUsable === 0) {
    reasonCodes.push("ALREADY_STOCKED_OUT");
  } else if (feasibility === "LATE") {
    rejectionCodes.push("DEADLINE_MISSED");
  }

  const requiresColdChain =
    params.medicine.storageRequirements.includes("COLD_CHAIN");
  if (requiresColdChain) {
    if (!params.donor.storageCapabilities.includes("COLD_CHAIN")) {
      rejectionCodes.push("DONOR_STORAGE_INCOMPATIBLE");
    }
    if (!params.recipient.storageCapabilities.includes("COLD_CHAIN")) {
      rejectionCodes.push("RECIPIENT_STORAGE_INCOMPATIBLE");
    }
    if (!params.profile.supportsColdChain) {
      rejectionCodes.push("VEHICLE_COLD_CHAIN_UNSUPPORTED");
    }
    if (
      params.profile.maxColdChainTransitMinutes !== null &&
      totalEtaMinutes > params.profile.maxColdChainTransitMinutes
    ) {
      rejectionCodes.push("COLD_CHAIN_TRANSIT_LIMIT_EXCEEDED");
    }
  }

  // Donor safety stock projection over donorReviewPeriodDays
  let donorSurplus = 0;
  if (params.donorHasSufficientHistory) {
    const donorProj = projectDailyInventory({
      batches: params.donorBatches,
      adu: params.donorAdu,
      safetyStockQuantity: params.donorPolicy.safetyStockQuantity,
      asOf: params.asOf,
      horizonDays: params.donorPolicy.donorReviewPeriodDays,
      facilityTimezone: params.donor.timezone,
    });
    const minProjected = Math.min(
      donorProj.initialUsable,
      ...donorProj.dailyEndStock,
    );
    donorSurplus = Math.max(
      0,
      Math.floor(minProjected - params.donorPolicy.safetyStockQuantity),
    );
  } else {
    reasonCodes.push("DONOR_DEMAND_DATA_LIMITED");
    const asOfDate = isoDate(params.asOf);
    const usable = params.donorBatches.reduce(
      (acc, b) => acc + batchUsableQuantity(b, asOfDate),
      0,
    );
    donorSurplus = Math.max(0, usable - params.donorPolicy.safetyStockQuantity);
  }

  if (donorSurplus <= 0) {
    rejectionCodes.push("INSUFFICIENT_SURPLUS_ABOVE_SAFETY_STOCK");
  }

  // FEFO batch eligibility & shelf-life check at arrival
  const minShelf = params.recipientPolicy.minRemainingShelfLifeDays;
  if (minShelf === null) {
    reasonCodes.push("SHELF_LIFE_POLICY_MISSING");
  }
  if (params.recipientAdu <= 0) {
    reasonCodes.push("RECIPIENT_DEMAND_UNKNOWN");
  }

  const fefoBatches = sortBatchesFefo(params.donorBatches);
  let remainingToAllocate = Math.min(
    donorSurplus,
    params.recipientNeedAtArrival,
  );
  let sawTooShortShelfLife = false;

  if (remainingToAllocate > params.profile.maxUnitsPerTrip) {
    remainingToAllocate = params.profile.maxUnitsPerTrip;
    reasonCodes.push("CAPPED_BY_VEHICLE_CAPACITY");
  }

  const batchAllocations: Array<{
    batchNumber: string;
    quantity: number;
    expiryDate: string;
    remainingShelfLifeDaysAtArrival: number;
  }> = [];

  for (const b of fefoBatches) {
    if (remainingToAllocate <= 0) break;
    const usable = batchUsableQuantity(b, arrivalDateStr);
    if (usable <= 0) continue;

    const remainingShelfLifeDaysAtArrival =
      diffDaysIsoDate(arrivalDateStr, isoDate(b.expiryDate)) + 1;

    if (minShelf !== null && remainingShelfLifeDaysAtArrival < minShelf) {
      sawTooShortShelfLife = true;
      continue;
    }

    const demandShelfCap =
      params.recipientAdu > 0
        ? Math.floor(remainingShelfLifeDaysAtArrival * params.recipientAdu)
        : usable;
    const batchMax = Math.min(usable, demandShelfCap, remainingToAllocate);
    if (batchMax <= 0) continue;

    batchAllocations.push({
      batchNumber: b.batchNumber,
      quantity: batchMax,
      expiryDate: isoDate(b.expiryDate),
      remainingShelfLifeDaysAtArrival,
    });
    remainingToAllocate -= batchMax;
  }

  const transferableQuantity = batchAllocations.reduce(
    (acc, a) => acc + a.quantity,
    0,
  );
  if (sawTooShortShelfLife && transferableQuantity === 0) {
    rejectionCodes.unshift("INSUFFICIENT_SHELF_LIFE");
  } else if (sawTooShortShelfLife) {
    reasonCodes.push("INSUFFICIENT_SHELF_LIFE");
  }

  const distanceCostMinor = Math.round(
    roadDistanceKm * params.profile.ratePerKmMinor,
  );
  const coldChainCostMinor = requiresColdChain
    ? params.profile.coldChainCostMinor
    : 0;
  const totalCostMinor =
    params.profile.fixedVehicleMinor +
    distanceCostMinor +
    params.profile.handlingCostMinor +
    params.profile.specialHandlingMinor +
    coldChainCostMinor;
  const costPerUnitMinor =
    transferableQuantity > 0
      ? Math.round(totalCostMinor / transferableQuantity)
      : null;

  const feasible = rejectionCodes.length === 0 && transferableQuantity > 0;

  return {
    feasible,
    rejectionCodes,
    reasonCodes,
    donorSurplus,
    transferableQuantity,
    batchAllocations,
    straightLineDistanceKm,
    roadDistanceKm,
    travelMinutes,
    totalEtaMinutes,
    expectedArrivalAt: expectedArrivalAtDate.toISOString(),
    deliveryDeadlineAt,
    deadlineMarginMinutes,
    feasibility,
    costEstimate: {
      currency: params.profile.currency,
      fixedVehicleMinor: params.profile.fixedVehicleMinor,
      distanceCostMinor,
      handlingCostMinor: params.profile.handlingCostMinor,
      specialHandlingMinor: params.profile.specialHandlingMinor,
      coldChainCostMinor,
      totalCostMinor,
      costPerUnitMinor,
      source: "CONFIGURED_SIMULATION",
    },
  };
}
