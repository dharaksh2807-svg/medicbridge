/**
 * MediBridge — Phase 4F: Before vs. After Simulation Comparison.
 *
 * Computes deterministic, clearly labeled deltas between a baseline snapshot
 * evaluation and a hypothetical simulated evaluation.
 */

import { roundTo } from "./state-isolation";
import {
  SIMULATION_RESULT_LABEL,
  type FacilityMedicineDelta,
  type FacilityMedicineEvaluation,
  type NetworkSimulationSummaryDelta,
  type SimulationComparison,
  type SimulationStateEvaluation,
} from "./types";

function nullableDiff(
  after: number | null,
  before: number | null,
  decimals = 2,
): number | null {
  if (after === null || before === null) return null;
  return roundTo(after - before, decimals);
}

function compareItem(
  before: FacilityMedicineEvaluation,
  after: FacilityMedicineEvaluation,
): FacilityMedicineDelta {
  const beforeEligibleDonors = new Set(
    before.donorEligibility.candidates
      .filter((c) => c.feasible)
      .map((c) => c.donorFacilityId),
  );
  const afterEligibleDonors = new Set(
    after.donorEligibility.candidates
      .filter((c) => c.feasible)
      .map((c) => c.donorFacilityId),
  );

  const newlyIneligibleDonorIds = Array.from(beforeEligibleDonors)
    .filter((id) => !afterEligibleDonors.has(id))
    .sort();
  const newlyEligibleDonorIds = Array.from(afterEligibleDonors)
    .filter((id) => !beforeEligibleDonors.has(id))
    .sort();

  return {
    key: before.key,
    facilityId: before.facilityId,
    facilityName: before.facilityName,
    medicineId: before.medicineId,
    medicineName: before.medicineName,
    usableStockBefore: before.usableAvailableQuantity,
    usableStockAfter: after.usableAvailableQuantity,
    usableStockDelta: roundTo(
      after.usableAvailableQuantity - before.usableAvailableQuantity,
      2,
    ),
    forecastDailyDemandBefore: before.forecastDailyDemand,
    forecastDailyDemandAfter: after.forecastDailyDemand,
    forecastDailyDemandDelta: roundTo(
      after.forecastDailyDemand - before.forecastDailyDemand,
      4,
    ),
    daysOfSupplyBefore: before.stockoutRisk.daysOfSupply,
    daysOfSupplyAfter: after.stockoutRisk.daysOfSupply,
    daysOfSupplyDelta: nullableDiff(
      after.stockoutRisk.daysOfSupply,
      before.stockoutRisk.daysOfSupply,
      2,
    ),
    stockoutRiskBefore: before.stockoutRisk.riskTier,
    stockoutRiskAfter: after.stockoutRisk.riskTier,
    stockoutRiskChanged:
      before.stockoutRisk.riskTier !== after.stockoutRisk.riskTier,
    projectedStockoutAtBefore: before.stockoutRisk.projectedStockoutAt,
    projectedStockoutAtAfter: after.stockoutRisk.projectedStockoutAt,
    daysUntilStockoutBefore: before.stockoutRisk.daysUntilStockout,
    daysUntilStockoutAfter: after.stockoutRisk.daysUntilStockout,
    daysUntilStockoutDelta: nullableDiff(
      after.stockoutRisk.daysUntilStockout,
      before.stockoutRisk.daysUntilStockout,
      2,
    ),
    minimumProjectedStockBefore: before.stockoutRisk.minimumProjectedStock,
    minimumProjectedStockAfter: after.stockoutRisk.minimumProjectedStock,
    minimumProjectedStockDelta: roundTo(
      after.stockoutRisk.minimumProjectedStock -
        before.stockoutRisk.minimumProjectedStock,
      2,
    ),
    potentiallyUnusedExpiryBefore:
      before.expiryExposure.totalPotentiallyUnusedQuantity,
    potentiallyUnusedExpiryAfter:
      after.expiryExposure.totalPotentiallyUnusedQuantity,
    potentiallyUnusedExpiryDelta: roundTo(
      after.expiryExposure.totalPotentiallyUnusedQuantity -
        before.expiryExposure.totalPotentiallyUnusedQuantity,
      4,
    ),
    expiryExposureValueMinorBefore:
      before.expiryExposure.totalExpiryExposureValueMinor,
    expiryExposureValueMinorAfter:
      after.expiryExposure.totalExpiryExposureValueMinor,
    expiryExposureValueMinorDelta: nullableDiff(
      after.expiryExposure.totalExpiryExposureValueMinor,
      before.expiryExposure.totalExpiryExposureValueMinor,
      0,
    ),
    eligibleDonorCountBefore: before.donorEligibility.eligibleDonorCount,
    eligibleDonorCountAfter: after.donorEligibility.eligibleDonorCount,
    eligibleDonorCountDelta:
      after.donorEligibility.eligibleDonorCount -
      before.donorEligibility.eligibleDonorCount,
    newlyIneligibleDonorIds,
    newlyEligibleDonorIds,
    transferableDonorQtyBefore:
      before.donorEligibility.totalTransferableQuantityAcrossEligibleDonors,
    transferableDonorQtyAfter:
      after.donorEligibility.totalTransferableQuantityAcrossEligibleDonors,
    transferableDonorQtyDelta:
      after.donorEligibility.totalTransferableQuantityAcrossEligibleDonors -
      before.donorEligibility.totalTransferableQuantityAcrossEligibleDonors,
    suggestedProcurementQtyBefore:
      before.procurement.recommendation.suggestedOrderQuantity,
    suggestedProcurementQtyAfter:
      after.procurement.recommendation.suggestedOrderQuantity,
    suggestedProcurementQtyDelta:
      after.procurement.recommendation.suggestedOrderQuantity -
      before.procurement.recommendation.suggestedOrderQuantity,
    estimatedProcurementCostMinorBefore:
      before.procurement.recommendation.estimatedCostMinor,
    estimatedProcurementCostMinorAfter:
      after.procurement.recommendation.estimatedCostMinor,
    estimatedProcurementCostMinorDelta: nullableDiff(
      after.procurement.recommendation.estimatedCostMinor,
      before.procurement.recommendation.estimatedCostMinor,
      0,
    ),
  };
}

function isItemImpacted(delta: FacilityMedicineDelta): boolean {
  return (
    delta.usableStockDelta !== 0 ||
    delta.forecastDailyDemandDelta !== 0 ||
    delta.stockoutRiskChanged ||
    delta.projectedStockoutAtBefore !== delta.projectedStockoutAtAfter ||
    delta.minimumProjectedStockDelta !== 0 ||
    delta.potentiallyUnusedExpiryDelta !== 0 ||
    delta.eligibleDonorCountDelta !== 0 ||
    delta.transferableDonorQtyDelta !== 0 ||
    delta.suggestedProcurementQtyDelta !== 0 ||
    delta.newlyIneligibleDonorIds.length > 0 ||
    delta.newlyEligibleDonorIds.length > 0
  );
}

/**
 * Compares baseline and simulated evaluations item-by-item and network-wide.
 */
export function compareSimulationStates(
  baseline: SimulationStateEvaluation,
  simulated: SimulationStateEvaluation,
): SimulationComparison {
  const afterByKey = new Map<string, FacilityMedicineEvaluation>();
  for (const item of simulated.items) {
    afterByKey.set(item.key, item);
  }

  const itemDeltas: FacilityMedicineDelta[] = [];
  for (const beforeItem of baseline.items) {
    const afterItem = afterByKey.get(beforeItem.key);
    if (!afterItem) continue;
    itemDeltas.push(compareItem(beforeItem, afterItem));
  }

  const b = baseline.summary;
  const s = simulated.summary;

  const networkDelta: NetworkSimulationSummaryDelta = {
    totalUsableStockDelta: s.totalUsableStock - b.totalUsableStock,
    totalQuarantinedStockDelta:
      s.totalQuarantinedStock - b.totalQuarantinedStock,
    totalConfirmedInboundDelta:
      s.totalConfirmedInbound - b.totalConfirmedInbound,
    stockedOutPairCountDelta: s.stockedOutPairCount - b.stockedOutPairCount,
    projectedStockoutPairCountDelta:
      s.projectedStockoutPairCount - b.projectedStockoutPairCount,
    safetyStockBreachPairCountDelta:
      s.safetyStockBreachPairCount - b.safetyStockBreachPairCount,
    totalPotentiallyUnusedExpiryUnitsDelta: roundTo(
      s.totalPotentiallyUnusedExpiryUnits - b.totalPotentiallyUnusedExpiryUnits,
      4,
    ),
    totalExpiryExposureValueMinorDelta: nullableDiff(
      s.totalExpiryExposureValueMinor,
      b.totalExpiryExposureValueMinor,
      0,
    ),
    totalEligibleDonorLinksDelta:
      s.totalEligibleDonorLinks - b.totalEligibleDonorLinks,
    totalTransferableDonorUnitsDelta:
      s.totalTransferableDonorUnits - b.totalTransferableDonorUnits,
    procurementOrdersRequiredCountDelta:
      s.procurementOrdersRequiredCount - b.procurementOrdersRequiredCount,
    totalSuggestedProcurementUnitsDelta:
      s.totalSuggestedProcurementUnits - b.totalSuggestedProcurementUnits,
    totalEstimatedProcurementCostMinorDelta: nullableDiff(
      s.totalEstimatedProcurementCostMinor,
      b.totalEstimatedProcurementCostMinor,
      0,
    ),
  };

  return {
    isSimulated: true,
    provenance: "SIMULATED",
    label: SIMULATION_RESULT_LABEL,
    networkDelta,
    itemDeltas,
    impactedItemKeys: itemDeltas.filter(isItemImpacted).map((d) => d.key),
  };
}
