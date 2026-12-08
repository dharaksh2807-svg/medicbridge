/**
 * MediBridge — Phase 4F: Pure Simulation State Evaluators.
 *
 * Deterministically evaluates an isolated `SimulationWorldSnapshot` for:
 * - Projected stock & stockout risk (delegating to `@/domain/forecasting`)
 * - Expiry exposure (FEFO sequential allocation per `docs/ALGORITHMS.md` §5)
 * - Donor eligibility (9 hard constraints + Phase 0C.2 amendments)
 * - Procurement requirements (ROP, target stock, MOQ, pack size per §4)
 */

import type {
  ProcurementRecommendationDTO,
  RouteDTO,
  UUID,
} from "@/contracts/dto";
import {
  runForecastAndStockoutEngine,
  type ForecastEngineOutput,
} from "@/domain/forecasting";
import {
  addMinutesToIsoTimestamp,
  computeBatchUsableQuantity,
  diffIsoDatesDays,
  makePairKey,
  makeRouteKey,
  resolveAsOfFacilityDate,
  roundTo,
} from "./state-isolation";
import type {
  DonorCandidateSimulationResult,
  DonorEligibilityEvaluation,
  ExpiryExposureEvaluation,
  FacilityMedicineEvaluation,
  NetworkEvaluationSummary,
  ProcurementRequirementEvaluation,
  SimulatedBatchExpiryDetail,
  SimulationBatch,
  SimulationFacility,
  SimulationInboundSupply,
  SimulationMedicine,
  SimulationStateEvaluation,
  SimulationStockPolicy,
  SimulationSupplierMedicine,
  SimulationTransportProfile,
  SimulationWorldSnapshot,
  StockoutRiskEvaluation,
  StockoutRiskTier,
} from "./types";

const DEFAULT_LEAD_TIME_DAYS = 5;
const DEFAULT_REVIEW_PERIOD_DAYS = 7;
const DEFAULT_DONOR_REVIEW_HORIZON_DAYS = 7;
const DEFAULT_SAFETY_STOCK_DAYS = 5;
const DEFAULT_SAFETY_BUFFER_MINUTES = 120;
const DEFAULT_DISPATCH_PREP_MINUTES = 30;
const DEFAULT_LOADING_HANDLING_MINUTES = 20;
const DEFAULT_RECEIVING_HANDLING_MINUTES = 20;

function classifyStockoutRisk(
  forecast: ForecastEngineOutput,
): StockoutRiskEvaluation {
  const { predictedStockout, safetyStockBreach, daysOfStockRemaining, dailyProjection } =
    forecast;

  let riskTier: StockoutRiskTier;
  if (predictedStockout.isCurrentlyStockedOut) {
    riskTier = "ALREADY_STOCKED_OUT";
  } else if (
    predictedStockout.daysUntilStockout !== null &&
    predictedStockout.daysUntilStockout <= 2
  ) {
    riskTier = "CRITICAL_IMMINENT";
  } else if (
    predictedStockout.daysUntilStockout !== null &&
    predictedStockout.daysUntilStockout <= 5
  ) {
    riskTier = "HIGH";
  } else if (
    predictedStockout.willStockoutWithinHorizon ||
    safetyStockBreach.willBreachWithinHorizon
  ) {
    riskTier = "MODERATE";
  } else if (
    daysOfStockRemaining.daysOfSupply !== null &&
    daysOfStockRemaining.daysOfSupply <= 14
  ) {
    riskTier = "LOW";
  } else {
    riskTier = "NONE";
  }

  const lastDay =
    dailyProjection.dailyProjections[
      dailyProjection.dailyProjections.length - 1
    ];

  return {
    riskTier,
    isCurrentlyStockedOut: predictedStockout.isCurrentlyStockedOut,
    willStockoutWithinHorizon: predictedStockout.willStockoutWithinHorizon,
    projectedStockoutAt: predictedStockout.projectedStockoutAt,
    daysUntilStockout: predictedStockout.daysUntilStockout,
    daysOfSupply: daysOfStockRemaining.daysOfSupply,
    safetyStockQuantity: safetyStockBreach.safetyStockQuantity,
    willBreachSafetyStock: safetyStockBreach.willBreachWithinHorizon,
    safetyStockBreachAt: safetyStockBreach.safetyStockBreachAt,
    minimumProjectedStock: predictedStockout.minimumProjectedStock,
    maximumProjectedDeficit: predictedStockout.maximumProjectedDeficit,
    projectedClosingStockAtHorizon: lastDay
      ? lastDay.closingStock
      : forecast.usableAvailableQuantity,
  };
}

function evaluateExpiryExposureForPair(
  batches: readonly SimulationBatch[],
  dailyConsumptionRate: number,
  asOfFacilityDate: string,
): ExpiryExposureEvaluation {
  if (batches.length === 0) {
    return {
      applicable: false,
      asOfFacilityDate,
      totalBatchesEvaluated: 0,
      eligibleBatchCount: 0,
      expiredBatchCount: 0,
      quarantinedBatchCount: 0,
      totalPhysicalQuantity: 0,
      totalUsableQuantity: 0,
      totalQuarantinedQuantity: 0,
      totalPotentiallyUnusedQuantity: 0,
      totalExpiryExposureValueMinor: null,
      batches: [],
    };
  }

  type ClassifiedBatch = {
    batch: SimulationBatch;
    daysUntilExpiry: number;
    isExpired: boolean;
    usableQuantity: number;
    isEligible: boolean;
    exclusionReasons: string[];
  };

  const classified: ClassifiedBatch[] = batches.map((batch) => {
    const daysUntilExpiry = diffIsoDatesDays(batch.expiryDate, asOfFacilityDate);
    const isExpired = batch.expiryDate < asOfFacilityDate;
    const usableQuantity = computeBatchUsableQuantity(batch, asOfFacilityDate);
    const exclusionReasons: string[] = [];

    if (isExpired) exclusionReasons.push("EXPIRED");
    if (batch.qualityStatus !== "RELEASED") {
      exclusionReasons.push("NOT_QUALITY_RELEASED");
    }
    if (
      !isExpired &&
      batch.qualityStatus === "RELEASED" &&
      usableQuantity === 0
    ) {
      if (
        batch.physicalQuantity > 0 &&
        batch.quarantinedQuantity >= batch.physicalQuantity
      ) {
        exclusionReasons.push("FULLY_QUARANTINED");
      } else {
        exclusionReasons.push("ZERO_USABLE_QUANTITY");
      }
    }

    return {
      batch,
      daysUntilExpiry,
      isExpired,
      usableQuantity,
      isEligible: exclusionReasons.length === 0 && usableQuantity > 0,
      exclusionReasons,
    };
  });

  // Deterministic FEFO sort: expiryDate asc, receivedAt asc, batch id asc
  const eligible = classified
    .filter((c) => c.isEligible)
    .sort((a, b) => {
      if (a.batch.expiryDate !== b.batch.expiryDate) {
        return a.batch.expiryDate < b.batch.expiryDate ? -1 : 1;
      }
      const aRec = a.batch.receivedAt ?? "";
      const bRec = b.batch.receivedAt ?? "";
      if (aRec !== bRec) {
        return aRec < bRec ? -1 : 1;
      }
      return a.batch.id < b.batch.id ? -1 : a.batch.id > b.batch.id ? 1 : 0;
    });

  const ineligible = classified
    .filter((c) => !c.isEligible)
    .sort((a, b) => (a.batch.id < b.batch.id ? -1 : a.batch.id > b.batch.id ? 1 : 0));

  // Sequential FEFO consumption projection (matching src/domain/expiry/projection.ts)
  let elapsedDaysConsumed = 0;
  const details: SimulatedBatchExpiryDetail[] = [];

  eligible.forEach((entry, idx) => {
    const windowDays = entry.daysUntilExpiry + 1; // inclusive of expiry day
    const remainingWindowDays = Math.max(0, windowDays - elapsedDaysConsumed);
    const maxConsumableInWindow =
      dailyConsumptionRate > 0 ? remainingWindowDays * dailyConsumptionRate : 0;
    const projectedConsumed = roundTo(
      Math.min(entry.usableQuantity, maxConsumableInWindow),
      4,
    );
    const potentiallyUnused = roundTo(
      Math.max(0, entry.usableQuantity - projectedConsumed),
      4,
    );
    if (dailyConsumptionRate > 0 && projectedConsumed > 0) {
      elapsedDaysConsumed += projectedConsumed / dailyConsumptionRate;
    }

    const unitCost = entry.batch.unitCostMinor;
    const exposureValueMinor =
      unitCost !== undefined && unitCost !== null
        ? Math.round(potentiallyUnused * unitCost)
        : null;

    details.push({
      batchId: entry.batch.id,
      batchNumber: entry.batch.batchNumber,
      expiryDate: entry.batch.expiryDate,
      qualityStatus: entry.batch.qualityStatus,
      usableQuantity: entry.usableQuantity,
      quarantinedQuantity: entry.batch.quarantinedQuantity,
      daysUntilExpiry: entry.daysUntilExpiry,
      isEligible: true,
      isExpired: false,
      fefoRank: idx + 1,
      projectedConsumedBeforeExpiry: projectedConsumed,
      potentiallyUnusedQuantity: potentiallyUnused,
      expiryExposureValueMinor: exposureValueMinor,
      exclusionReasons: [],
    });
  });

  for (const entry of ineligible) {
    // Expired physical stock is already lost; quarantined non-expired stock is tracked separately
    const expiredUnused = entry.isExpired
      ? Math.max(0, entry.batch.physicalQuantity - entry.batch.quarantinedQuantity)
      : 0;
    const unitCost = entry.batch.unitCostMinor;
    const exposureValueMinor =
      unitCost !== undefined && unitCost !== null
        ? Math.round(expiredUnused * unitCost)
        : null;

    details.push({
      batchId: entry.batch.id,
      batchNumber: entry.batch.batchNumber,
      expiryDate: entry.batch.expiryDate,
      qualityStatus: entry.batch.qualityStatus,
      usableQuantity: 0,
      quarantinedQuantity: entry.batch.quarantinedQuantity,
      daysUntilExpiry: entry.daysUntilExpiry,
      isEligible: false,
      isExpired: entry.isExpired,
      fefoRank: null,
      projectedConsumedBeforeExpiry: 0,
      potentiallyUnusedQuantity: expiredUnused,
      expiryExposureValueMinor: exposureValueMinor,
      exclusionReasons: entry.exclusionReasons,
    });
  }

  const totalPhysicalQuantity = batches.reduce(
    (s, b) => s + b.physicalQuantity,
    0,
  );
  const totalUsableQuantity = details.reduce((s, d) => s + d.usableQuantity, 0);
  const totalQuarantinedQuantity = batches.reduce(
    (s, b) => s + b.quarantinedQuantity,
    0,
  );
  const totalPotentiallyUnusedQuantity = roundTo(
    details.reduce((s, d) => s + d.potentiallyUnusedQuantity, 0),
    4,
  );
  const valuedDetails = details.filter(
    (d) => d.expiryExposureValueMinor !== null,
  );
  const totalExpiryExposureValueMinor =
    valuedDetails.length > 0
      ? valuedDetails.reduce(
          (s, d) => s + (d.expiryExposureValueMinor ?? 0),
          0,
        )
      : null;

  return {
    applicable: true,
    asOfFacilityDate,
    totalBatchesEvaluated: batches.length,
    eligibleBatchCount: eligible.length,
    expiredBatchCount: classified.filter((c) => c.isExpired).length,
    quarantinedBatchCount: batches.filter(
      (b) => b.quarantinedQuantity > 0 || b.qualityStatus === "QUARANTINED",
    ).length,
    totalPhysicalQuantity,
    totalUsableQuantity,
    totalQuarantinedQuantity,
    totalPotentiallyUnusedQuantity,
    totalExpiryExposureValueMinor,
    batches: details,
  };
}

function isColdChainRequired(medicine: SimulationMedicine): boolean {
  return medicine.storageRequirements.some((req) =>
    req.toUpperCase().includes("COLD"),
  );
}

function evaluateDonorEligibilityForPair(params: {
  recipient: SimulationFacility;
  medicine: SimulationMedicine;
  recipientForecast: ForecastEngineOutput;
  recipientPolicy?: SimulationStockPolicy;
  allFacilities: readonly SimulationFacility[];
  batchesByPair: ReadonlyMap<string, SimulationBatch[]>;
  forecastsByPair: ReadonlyMap<string, ForecastEngineOutput>;
  policiesByPair: ReadonlyMap<string, SimulationStockPolicy>;
  routeMap: ReadonlyMap<string, RouteDTO>;
  transportProfile?: SimulationTransportProfile;
  asOf: string;
  asOfFacilityDate: string;
}): DonorEligibilityEvaluation {
  const {
    recipient,
    medicine,
    recipientForecast,
    recipientPolicy,
    allFacilities,
    batchesByPair,
    forecastsByPair,
    policiesByPair,
    routeMap,
    transportProfile,
    asOf,
    asOfFacilityDate,
  } = params;

  const recipientSafetyStock =
    recipientPolicy?.safetyStockQuantity ??
    recipientForecast.safetyStockBreach.safetyStockQuantity;
  const recipientLeadTime =
    recipientForecast.reorderPoint.leadTimeDays ?? DEFAULT_LEAD_TIME_DAYS;
  const recipientReviewDays =
    recipientPolicy?.reviewPeriodDays ?? DEFAULT_REVIEW_PERIOD_DAYS;
  const recipientTargetStock =
    recipientPolicy?.targetStockQuantity ??
    Math.ceil(
      recipientSafetyStock +
        recipientForecast.forecastDemand.forecastDailyDemand *
          (recipientLeadTime + recipientReviewDays),
    );

  const baselineNeed = Math.max(
    0,
    Math.ceil(recipientTargetStock - recipientForecast.usableAvailableQuantity),
  );

  const requiresColdChain = isColdChainRequired(medicine);
  const safetyBufferMinutes =
    recipientPolicy?.safetyBufferMinutes ?? DEFAULT_SAFETY_BUFFER_MINUTES;
  const isAlreadyStockedOut =
    recipientForecast.predictedStockout.isCurrentlyStockedOut;

  const candidates: DonorCandidateSimulationResult[] = [];

  const sortedDonors = [...allFacilities]
    .filter((f) => f.id !== recipient.id)
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  for (const donor of sortedDonors) {
    const rejectionCodes: string[] = [];
    const reasonCodes: string[] = [];

    const donorPairKey = makePairKey(donor.id, medicine.id);
    const donorBatches = batchesByPair.get(donorPairKey) ?? [];
    const donorForecast = forecastsByPair.get(donorPairKey);
    const donorPolicy = policiesByPair.get(donorPairKey);

    const donorUsable = donorBatches.reduce(
      (sum, b) => sum + computeBatchUsableQuantity(b, asOfFacilityDate),
      0,
    );

    const donorSafetyStock =
      donorPolicy?.safetyStockQuantity ??
      donorForecast?.safetyStockBreach.safetyStockQuantity ??
      0;

    // 1. Facility active & available
    const donorIsActive =
      donor.status === "ACTIVE" && donor.isAvailable !== false;
    if (!donorIsActive) {
      rejectionCodes.push("DONOR_FACILITY_UNAVAILABLE");
    }

    // 2. Storage & cold-chain compatibility
    for (const req of medicine.storageRequirements) {
      if (!recipient.storageCapabilities.includes(req)) {
        rejectionCodes.push("RECIPIENT_STORAGE_INCOMPATIBLE");
        break;
      }
    }
    if (
      requiresColdChain &&
      transportProfile &&
      !transportProfile.supportsColdChain
    ) {
      rejectionCodes.push("TRANSPORT_COLD_CHAIN_UNSUPPORTED");
    }

    // 3. Route & ETA feasibility
    const route = routeMap.get(makeRouteKey(donor.id, recipient.id));
    const routeSource: RouteDTO["source"] = route?.source ?? "UNAVAILABLE";
    const roadDistanceKm = route?.roadDistanceKm ?? null;
    const travelDurationMinutes = route?.travelDurationMinutes ?? null;

    let totalEtaMinutes: number | null = null;
    let expectedArrivalAt: string | null = null;
    let deadlineMarginMinutes: number | null = null;
    let etaFeasibility: "ON_TIME" | "LATE" | "UNKNOWN" = "UNKNOWN";

    if (
      !route ||
      routeSource === "UNAVAILABLE" ||
      roadDistanceKm === null ||
      travelDurationMinutes === null
    ) {
      rejectionCodes.push("ROUTE_UNAVAILABLE");
    } else {
      const prep =
        transportProfile?.dispatchPreparationMinutes ??
        DEFAULT_DISPATCH_PREP_MINUTES;
      const loading =
        transportProfile?.loadingHandlingMinutes ??
        DEFAULT_LOADING_HANDLING_MINUTES;
      const receiving =
        transportProfile?.receivingHandlingMinutes ??
        DEFAULT_RECEIVING_HANDLING_MINUTES;

      totalEtaMinutes = roundTo(
        prep + loading + travelDurationMinutes + receiving,
        2,
      );
      expectedArrivalAt = addMinutesToIsoTimestamp(asOf, totalEtaMinutes);

      // Cold-chain max transit check (Phase 0C.2 §7)
      if (
        requiresColdChain &&
        transportProfile?.maxColdChainTransitMinutes !== null &&
        transportProfile?.maxColdChainTransitMinutes !== undefined &&
        travelDurationMinutes > transportProfile.maxColdChainTransitMinutes
      ) {
        rejectionCodes.push("COLD_CHAIN_TRANSIT_LIMIT_EXCEEDED");
      }

      if (isAlreadyStockedOut) {
        // Phase 0C.2 §5: Stockout rescue — do not reject all donors as LATE
        reasonCodes.push("ALREADY_STOCKED_OUT");
        etaFeasibility = "ON_TIME";
      } else if (recipientForecast.predictedStockout.projectedStockoutAt) {
        const deadlineMs =
          Date.parse(recipientForecast.predictedStockout.projectedStockoutAt) -
          safetyBufferMinutes * 60_000;
        const arrivalMs = Date.parse(expectedArrivalAt);
        deadlineMarginMinutes = roundTo((deadlineMs - arrivalMs) / 60_000, 2);
        if (deadlineMarginMinutes >= 0) {
          etaFeasibility = "ON_TIME";
        } else {
          etaFeasibility = "LATE";
          rejectionCodes.push("ETA_EXCEEDS_STOCKOUT_DEADLINE");
        }
      } else {
        // Null stockout date is not an invented deadline (Phase 0C.2 §5)
        etaFeasibility = "ON_TIME";
      }
    }

    // 4. Donor surplus over donor review horizon (Phase 0C.2 §3)
    const reviewHorizonDays =
      donorPolicy?.donorReviewHorizonDays ?? DEFAULT_DONOR_REVIEW_HORIZON_DAYS;
    let donorSurplus = 0;

    if (
      !donorForecast ||
      donorForecast.dataQualityIndicator.dataQuality === "INSUFFICIENT"
    ) {
      donorSurplus = Math.max(0, Math.floor(donorUsable - donorSafetyStock));
      reasonCodes.push("DONOR_DEMAND_DATA_LIMITED");
    } else {
      const horizonSlice = donorForecast.dailyProjection.dailyProjections.slice(
        0,
        reviewHorizonDays,
      );
      const minProjectedOverHorizon =
        horizonSlice.length > 0
          ? Math.min(
              donorUsable,
              ...horizonSlice.map((p) => p.closingStock),
            )
          : donorUsable;
      donorSurplus = Math.max(
        0,
        Math.floor(minProjectedOverHorizon - donorSafetyStock),
      );
    }

    // 5. Shelf-life & usable batch check at expected arrival (Phase 0C.2 §6)
    const arrivalDate = expectedArrivalAt
      ? expectedArrivalAt.slice(0, 10)
      : asOfFacilityDate;
    const minShelfLifeDays =
      recipientPolicy?.minRemainingShelfLifeAtArrivalDays ?? null;
    if (minShelfLifeDays === null) {
      reasonCodes.push("SHELF_LIFE_POLICY_MISSING");
    }

    const recipientAdu = recipientForecast.forecastDemand.forecastDailyDemand;
    if (recipientAdu <= 0) {
      reasonCodes.push("RECIPIENT_DEMAND_UNKNOWN");
    }

    let shelfLifeEligibleUnits = 0;
    for (const batch of donorBatches) {
      const usable = computeBatchUsableQuantity(batch, asOfFacilityDate);
      if (usable <= 0) continue;

      const remainingAtArrival = diffIsoDatesDays(batch.expiryDate, arrivalDate);
      if (remainingAtArrival < 0) continue;
      if (minShelfLifeDays !== null && remainingAtArrival < minShelfLifeDays) {
        continue;
      }

      const demandCapped =
        recipientAdu > 0
          ? Math.min(usable, Math.floor((remainingAtArrival + 1) * recipientAdu))
          : usable;
      shelfLifeEligibleUnits += Math.max(0, demandCapped);
    }

    const effectiveDonorSurplus = Math.min(donorSurplus, shelfLifeEligibleUnits);
    if (effectiveDonorSurplus <= 0) {
      if (donorUsable <= 0) {
        rejectionCodes.push("NO_USABLE_DONOR_STOCK");
      } else if (donorSurplus <= 0) {
        rejectionCodes.push("NO_DONOR_SURPLUS_ABOVE_SAFETY_STOCK");
      } else {
        rejectionCodes.push("INSUFFICIENT_BATCH_SHELF_LIFE");
      }
    }

    // 6. Recipient projected need at arrival (Phase 0C.2 §4)
    let recipientProjectedAtArrival = recipientForecast.usableAvailableQuantity;
    if (expectedArrivalAt) {
      const arrivalDayOffset = Math.max(
        0,
        diffIsoDatesDays(arrivalDate, asOfFacilityDate),
      );
      const dayPoint =
        recipientForecast.dailyProjection.dailyProjections.find(
          (p) => p.dayOffset === arrivalDayOffset,
        );
      if (dayPoint) {
        recipientProjectedAtArrival = dayPoint.closingStock;
      }
    }
    const recipientNeedAtArrival = Math.max(
      0,
      Math.ceil(recipientTargetStock - recipientProjectedAtArrival),
    );

    // 7. Transferable quantity & vehicle capacity cap
    let transferableQuantity =
      rejectionCodes.length === 0
        ? Math.min(effectiveDonorSurplus, recipientNeedAtArrival)
        : 0;

    if (
      transferableQuantity > 0 &&
      transportProfile &&
      transferableQuantity > transportProfile.maxUnitsPerTrip
    ) {
      transferableQuantity = transportProfile.maxUnitsPerTrip;
      reasonCodes.push("CAPPED_BY_VEHICLE_CAPACITY");
    }

    const feasible = rejectionCodes.length === 0 && transferableQuantity > 0;
    if (rejectionCodes.length === 0 && recipientNeedAtArrival === 0) {
      reasonCodes.push("NO_RECIPIENT_DEFICIT_AT_ARRIVAL");
    }

    // 8. Simulated transport cost (INR minor units)
    let estimatedTransportCostMinor: number | null = null;
    let currency: string | null = null;
    let costProvenance: "SIMULATED" | "QUOTE" | "INCOMPLETE" = "INCOMPLETE";

    if (transportProfile && roadDistanceKm !== null && transferableQuantity > 0) {
      const distanceCost = Math.round(
        roadDistanceKm * transportProfile.ratePerKmMinor,
      );
      const coldChainCost = requiresColdChain
        ? transportProfile.coldChainCostMinor
        : 0;
      estimatedTransportCostMinor =
        transportProfile.fixedVehicleMinor +
        distanceCost +
        transportProfile.handlingCostMinor +
        transportProfile.specialHandlingMinor +
        coldChainCost;
      currency = transportProfile.currency;
      costProvenance =
        transportProfile.source === "QUOTE" ? "QUOTE" : "SIMULATED";
    }

    candidates.push({
      donorFacilityId: donor.id,
      donorFacilityName: donor.name,
      feasible,
      rejectionCodes,
      reasonCodes,
      donorUsableQuantity: donorUsable,
      donorSafetyStockQuantity: roundTo(donorSafetyStock, 2),
      donorSurplusQuantity: effectiveDonorSurplus,
      recipientProjectedNeedAtArrival: recipientNeedAtArrival,
      transferableQuantity,
      routeSource,
      roadDistanceKm,
      totalEtaMinutes,
      expectedArrivalAt,
      deadlineMarginMinutes,
      etaFeasibility,
      estimatedTransportCostMinor,
      currency,
      costProvenance,
    });
  }

  // Deterministic ranking of feasible donors: ETA asc, then transferableQuantity desc, then ID asc
  const feasibleCandidates = candidates
    .filter((c) => c.feasible)
    .sort((a, b) => {
      const etaA = a.totalEtaMinutes ?? Number.POSITIVE_INFINITY;
      const etaB = b.totalEtaMinutes ?? Number.POSITIVE_INFINITY;
      if (etaA !== etaB) return etaA - etaB;
      if (b.transferableQuantity !== a.transferableQuantity) {
        return b.transferableQuantity - a.transferableQuantity;
      }
      return a.donorFacilityId < b.donorFacilityId ? -1 : 1;
    });

  return {
    recipientFacilityId: recipient.id,
    medicineId: medicine.id,
    requiredQuantity: baselineNeed,
    eligibleDonorCount: feasibleCandidates.length,
    ineligibleDonorCount: candidates.length - feasibleCandidates.length,
    totalTransferableQuantityAcrossEligibleDonors: feasibleCandidates.reduce(
      (s, c) => s + c.transferableQuantity,
      0,
    ),
    bestDonorFacilityId: feasibleCandidates[0]?.donorFacilityId ?? null,
    candidates,
  };
}

function roundUpToPackSize(quantity: number, packSize: number): number {
  if (quantity <= 0) return 0;
  const safePack = Math.max(1, Math.floor(packSize));
  return Math.ceil(quantity / safePack) * safePack;
}

function evaluateProcurementForPair(params: {
  facilityId: UUID;
  medicineId: UUID;
  forecast: ForecastEngineOutput;
  policy?: SimulationStockPolicy;
  supplierMedicines: readonly SimulationSupplierMedicine[];
  confirmedInbound: readonly SimulationInboundSupply[];
  asOf: string;
}): ProcurementRequirementEvaluation {
  const {
    facilityId,
    medicineId,
    forecast,
    policy,
    supplierMedicines,
    confirmedInbound,
    asOf,
  } = params;

  // Deterministic supplier selection: preferred first, then shortest lead time, then lowest unit cost, then supplierId asc
  const matchingSuppliers = supplierMedicines
    .filter((sm) => sm.medicineId === medicineId)
    .sort((a, b) => {
      const prefDiff = Number(Boolean(b.isPreferred)) - Number(Boolean(a.isPreferred));
      if (prefDiff !== 0) return prefDiff;
      if (a.leadTimeDays !== b.leadTimeDays) return a.leadTimeDays - b.leadTimeDays;
      if (a.unitCostMinor !== b.unitCostMinor) return a.unitCostMinor - b.unitCostMinor;
      return a.supplierId < b.supplierId ? -1 : 1;
    });

  const chosenSupplier = matchingSuppliers[0] ?? null;
  const leadTimeDays =
    chosenSupplier?.leadTimeDays ??
    forecast.reorderPoint.leadTimeDays ??
    DEFAULT_LEAD_TIME_DAYS;
  const reviewPeriodDays = policy?.reviewPeriodDays ?? DEFAULT_REVIEW_PERIOD_DAYS;
  const dailyDemand = forecast.forecastDemand.forecastDailyDemand;
  const safetyStockQuantity =
    policy?.safetyStockQuantity ?? forecast.safetyStockBreach.safetyStockQuantity;

  const projectedDemandDuringLeadTime = roundTo(dailyDemand * leadTimeDays, 2);
  const reorderPointQuantity = roundTo(
    projectedDemandDuringLeadTime + safetyStockQuantity,
    2,
  );
  const targetStockQuantity =
    policy?.targetStockQuantity !== undefined
      ? policy.targetStockQuantity
      : roundTo(
          projectedDemandDuringLeadTime +
            dailyDemand * reviewPeriodDays +
            safetyStockQuantity,
          2,
        );

  // Confirmed inbound arriving within lead time (after asOf)
  const asOfMs = Date.parse(asOf);
  const leadTimeCutoffMs = asOfMs + leadTimeDays * 86_400_000;
  const confirmedInboundWithinLeadTime = confirmedInbound
    .filter((s) => {
      if (!s.isConfirmed) return false;
      const arrivalMs = Date.parse(s.expectedArrivalAt);
      return arrivalMs > asOfMs && arrivalMs <= leadTimeCutoffMs;
    })
    .reduce((sum, s) => sum + s.quantity, 0);

  // Projected stock at receipt = onHand + confirmedInboundWithinLeadTime - leadTimeDemand
  const projectedStockAtReceipt = roundTo(
    forecast.usableAvailableQuantity +
      confirmedInboundWithinLeadTime -
      projectedDemandDuringLeadTime,
    2,
  );

  // Reorder trigger: effective position <= ROP OR netNeed > 0
  const effectivePosition =
    forecast.usableAvailableQuantity + confirmedInboundWithinLeadTime;
  const netNeedQuantity = roundTo(
    Math.max(0, targetStockQuantity - projectedStockAtReceipt),
    2,
  );

  const reasonCodes: string[] = [];
  let suggestedOrderQuantity = 0;

  // Per docs/ALGORITHMS.md §4: apply MOQ only when netNeed > 0
  if (netNeedQuantity > 0 && effectivePosition <= reorderPointQuantity) {
    const moq = chosenSupplier?.minimumOrderQuantity ?? 1;
    const packSize = chosenSupplier?.packSize ?? 1;
    suggestedOrderQuantity = roundUpToPackSize(
      Math.max(moq, Math.ceil(netNeedQuantity)),
      packSize,
    );
    reasonCodes.push("BELOW_REORDER_POINT");
    if (chosenSupplier && suggestedOrderQuantity > Math.ceil(netNeedQuantity)) {
      reasonCodes.push("ADJUSTED_FOR_MOQ_OR_PACK_SIZE");
    }
  } else if (netNeedQuantity > 0 && forecast.predictedStockout.willStockoutWithinHorizon) {
    const moq = chosenSupplier?.minimumOrderQuantity ?? 1;
    const packSize = chosenSupplier?.packSize ?? 1;
    suggestedOrderQuantity = roundUpToPackSize(
      Math.max(moq, Math.ceil(netNeedQuantity)),
      packSize,
    );
    reasonCodes.push("PROJECTED_STOCKOUT_WITHIN_HORIZON");
  } else {
    reasonCodes.push("NO_PROCUREMENT_REQUIRED");
  }

  if (!chosenSupplier) {
    reasonCodes.push("NO_SUPPLIER_CATALOG_CONFIGURED");
  }

  const estimatedCostMinor =
    chosenSupplier && suggestedOrderQuantity > 0
      ? suggestedOrderQuantity * chosenSupplier.unitCostMinor
      : chosenSupplier
        ? 0
        : null;

  const recommendation: ProcurementRecommendationDTO = {
    facilityId,
    medicineId,
    usableAvailableQuantity: forecast.usableAvailableQuantity,
    projectedDemandDuringLeadTime: Math.ceil(projectedDemandDuringLeadTime),
    confirmedInboundQuantity: confirmedInboundWithinLeadTime,
    safetyStockQuantity: Math.ceil(safetyStockQuantity),
    suggestedOrderQuantity,
    supplierId: chosenSupplier?.supplierId ?? null,
    estimatedCostMinor,
    currency: chosenSupplier?.currency ?? null,
    reasonCodes,
  };

  return {
    recommendation,
    reorderPointQuantity,
    targetStockQuantity,
    projectedStockAtReceipt,
    netNeedQuantity,
    leadTimeDays,
    minimumOrderQuantity: chosenSupplier?.minimumOrderQuantity ?? null,
    packSize: chosenSupplier?.packSize ?? null,
    orderRequired: suggestedOrderQuantity > 0,
    costProvenance: chosenSupplier ? "SIMULATED" : "INCOMPLETE",
  };
}

/**
 * Deterministically evaluates an entire `SimulationWorldSnapshot` across all
 * `(facilityId, medicineId)` pairs present in the snapshot.
 */
export function evaluateSimulationWorld(
  snapshot: SimulationWorldSnapshot,
  provenance: "BASELINE_SNAPSHOT" | "SIMULATED",
): SimulationStateEvaluation {
  const asOfFacilityDate = resolveAsOfFacilityDate(
    snapshot.asOf,
    snapshot.asOfFacilityDate,
  );

  const facilityMap = new Map<string, SimulationFacility>();
  for (const f of snapshot.facilities) facilityMap.set(f.id, f);

  const medicineMap = new Map<string, SimulationMedicine>();
  for (const m of snapshot.medicines) medicineMap.set(m.id, m);

  const batchesByPair = new Map<string, SimulationBatch[]>();
  for (const b of snapshot.batches) {
    const key = makePairKey(b.facilityId, b.medicineId);
    const list = batchesByPair.get(key) ?? [];
    list.push(b);
    batchesByPair.set(key, list);
  }

  const demandByPair = new Map<string, SimulationWorldSnapshot["demandSeries"][number]>();
  for (const d of snapshot.demandSeries) {
    demandByPair.set(makePairKey(d.facilityId, d.medicineId), d);
  }

  const policiesByPair = new Map<string, SimulationStockPolicy>();
  for (const p of snapshot.stockPolicies) {
    policiesByPair.set(makePairKey(p.facilityId, p.medicineId), p);
  }

  const inboundByPair = new Map<string, SimulationInboundSupply[]>();
  for (const s of snapshot.inboundSupplies) {
    const key = makePairKey(s.facilityId, s.medicineId);
    const list = inboundByPair.get(key) ?? [];
    list.push(s);
    inboundByPair.set(key, list);
  }

  const routeMap = new Map<string, RouteDTO>();
  for (const r of snapshot.routes) {
    routeMap.set(makeRouteKey(r.originFacilityId, r.destinationFacilityId), r);
  }

  // Collect all active (facilityId, medicineId) pairs deterministically
  const pairKeys = new Set<string>();
  for (const key of batchesByPair.keys()) pairKeys.add(key);
  for (const key of demandByPair.keys()) pairKeys.add(key);
  for (const key of policiesByPair.keys()) pairKeys.add(key);
  for (const key of inboundByPair.keys()) pairKeys.add(key);

  const sortedPairKeys = Array.from(pairKeys).sort();

  // Pass 1: Run forecasting & stockout engine for every pair
  const forecastsByPair = new Map<string, ForecastEngineOutput>();
  const usableByPair = new Map<string, number>();

  for (const key of sortedPairKeys) {
    const [facilityId, medicineId] = key.split("::");
    const pairBatches = batchesByPair.get(key) ?? [];
    const usable = pairBatches.reduce(
      (sum, b) => sum + computeBatchUsableQuantity(b, asOfFacilityDate),
      0,
    );
    usableByPair.set(key, usable);

    const demand = demandByPair.get(key);
    const policy = policiesByPair.get(key);
    const inbound = inboundByPair.get(key) ?? [];

    const matchingSupplier = snapshot.supplierMedicines.find(
      (sm) => sm.medicineId === medicineId,
    );

    const forecastOutput = runForecastAndStockoutEngine({
      facilityId,
      medicineId,
      usableAvailableQuantity: usable,
      asOf: snapshot.asOf,
      consumptionHistory: demand?.consumptionHistory ?? [],
      incomingSupplies: inbound,
      config: {
        ...snapshot.forecastingConfig,
        leadTimeDays:
          matchingSupplier?.leadTimeDays ??
          snapshot.forecastingConfig?.leadTimeDays ??
          DEFAULT_LEAD_TIME_DAYS,
        safetyStockQuantity: policy?.safetyStockQuantity,
        safetyStockDays:
          snapshot.forecastingConfig?.safetyStockDays ??
          DEFAULT_SAFETY_STOCK_DAYS,
      },
    });
    forecastsByPair.set(key, forecastOutput);
  }

  // Pass 2: Evaluate stockout risk, expiry exposure, donor eligibility, and procurement
  const items: FacilityMedicineEvaluation[] = [];

  for (const key of sortedPairKeys) {
    const [facilityId, medicineId] = key.split("::");
    const facility = facilityMap.get(facilityId);
    const medicine = medicineMap.get(medicineId);
    const forecast = forecastsByPair.get(key);
    if (!facility || !medicine || !forecast) continue;

    const pairBatches = batchesByPair.get(key) ?? [];
    const pairInbound = inboundByPair.get(key) ?? [];
    const policy = policiesByPair.get(key);
    const usableAvailableQuantity = usableByPair.get(key) ?? 0;

    const confirmedInboundQuantity = pairInbound
      .filter((s) => s.isConfirmed && Date.parse(s.expectedArrivalAt) > Date.parse(snapshot.asOf))
      .reduce((sum, s) => sum + s.quantity, 0);

    const stockoutRisk = classifyStockoutRisk(forecast);
    const expiryExposure = evaluateExpiryExposureForPair(
      pairBatches,
      forecast.forecastDemand.forecastDailyDemand,
      asOfFacilityDate,
    );
    const donorEligibility = evaluateDonorEligibilityForPair({
      recipient: facility,
      medicine,
      recipientForecast: forecast,
      recipientPolicy: policy,
      allFacilities: snapshot.facilities,
      batchesByPair,
      forecastsByPair,
      policiesByPair,
      routeMap,
      transportProfile: snapshot.transportProfile,
      asOf: snapshot.asOf,
      asOfFacilityDate,
    });
    const procurement = evaluateProcurementForPair({
      facilityId,
      medicineId,
      forecast,
      policy,
      supplierMedicines: snapshot.supplierMedicines,
      confirmedInbound: pairInbound,
      asOf: snapshot.asOf,
    });

    items.push({
      key,
      facilityId,
      facilityName: facility.name,
      medicineId,
      medicineName: medicine.displayName,
      medicineCriticality: medicine.criticality,
      usableAvailableQuantity,
      confirmedInboundQuantity,
      forecastDailyDemand: forecast.forecastDemand.forecastDailyDemand,
      forecast,
      stockoutRisk,
      expiryExposure,
      donorEligibility,
      procurement,
    });
  }

  // Network summary aggregation
  const expiryValuedItems = items.filter(
    (i) => i.expiryExposure.totalExpiryExposureValueMinor !== null,
  );
  const procurementValuedItems = items.filter(
    (i) => i.procurement.recommendation.estimatedCostMinor !== null,
  );

  const summary: NetworkEvaluationSummary = {
    totalFacilityMedicinePairs: items.length,
    totalUsableStock: items.reduce((s, i) => s + i.usableAvailableQuantity, 0),
    totalQuarantinedStock: items.reduce(
      (s, i) => s + i.expiryExposure.totalQuarantinedQuantity,
      0,
    ),
    totalConfirmedInbound: items.reduce(
      (s, i) => s + i.confirmedInboundQuantity,
      0,
    ),
    stockedOutPairCount: items.filter(
      (i) => i.stockoutRisk.isCurrentlyStockedOut,
    ).length,
    projectedStockoutPairCount: items.filter(
      (i) => i.stockoutRisk.willStockoutWithinHorizon,
    ).length,
    safetyStockBreachPairCount: items.filter(
      (i) => i.stockoutRisk.willBreachSafetyStock,
    ).length,
    totalPotentiallyUnusedExpiryUnits: roundTo(
      items.reduce(
        (s, i) => s + i.expiryExposure.totalPotentiallyUnusedQuantity,
        0,
      ),
      4,
    ),
    totalExpiryExposureValueMinor:
      expiryValuedItems.length > 0
        ? expiryValuedItems.reduce(
            (s, i) => s + (i.expiryExposure.totalExpiryExposureValueMinor ?? 0),
            0,
          )
        : null,
    totalEligibleDonorLinks: items.reduce(
      (s, i) => s + i.donorEligibility.eligibleDonorCount,
      0,
    ),
    totalTransferableDonorUnits: items.reduce(
      (s, i) =>
        s + i.donorEligibility.totalTransferableQuantityAcrossEligibleDonors,
      0,
    ),
    procurementOrdersRequiredCount: items.filter(
      (i) => i.procurement.orderRequired,
    ).length,
    totalSuggestedProcurementUnits: items.reduce(
      (s, i) => s + i.procurement.recommendation.suggestedOrderQuantity,
      0,
    ),
    totalEstimatedProcurementCostMinor:
      procurementValuedItems.length > 0
        ? procurementValuedItems.reduce(
            (s, i) =>
              s + (i.procurement.recommendation.estimatedCostMinor ?? 0),
            0,
          )
        : null,
  };

  return {
    isSimulated: provenance === "SIMULATED",
    provenance,
    asOf: snapshot.asOf,
    asOfFacilityDate,
    items,
    summary,
  };
}
