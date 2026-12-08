/**
 * MediBridge — Phase 4D: Procurement Recommendation Engine Orchestrator.
 *
 * Pure, deterministic TypeScript module producing the approved
 * `ProcurementRecommendationDTO` alongside complete demand, safety-stock,
 * target-stock, supply-accounting, delivery-projection, order-sizing,
 * cost-estimation, and structured reason breakdowns.
 *
 * Never accesses Prisma, never mutates inventory, and never reads wall-clock
 * time implicitly.
 */

import type { ProcurementRecommendationDTO } from "@/contracts/dto";
import {
  assessForecastDataQuality,
  assertFiniteNumber,
  assertNonNegative,
  calculateAverageDailyUsage,
  calculateForecastDemand,
  resolveAsOfTimestamp,
  roundTo,
} from "@/domain/forecasting";
import { resolveProcurementConfig } from "./config";
import {
  calculateOrderSizing,
  calculateSafetyStock,
  calculateTargetStock,
  estimatePurchaseCost,
  projectInventoryAtDelivery,
} from "./order-sizing";
import { assembleProcurementReasons } from "./reason-codes";
import { selectSupplierOffer } from "./supplier-selection";
import { accountConfirmedSupplyAndTransfers } from "./supply-accounting";
import type {
  ProcurementDemandSummary,
  ProcurementEngineInput,
  ProcurementEngineOutput,
  ProcurementStatus,
  ResolvedProcurementConfig,
} from "./types";

function resolveDemandSummary(
  input: ProcurementEngineInput,
  asOf: string,
  coverageHorizonDays: number,
  config: ResolvedProcurementConfig,
): ProcurementDemandSummary {
  if (input.consumptionHistory !== undefined) {
    const adu = calculateAverageDailyUsage(input.consumptionHistory);
    const forecastDemand = calculateForecastDemand(input.consumptionHistory, {
      asOf,
      method: config.forecastMethod,
      horizonDays: Math.max(1, coverageHorizonDays),
      rollingWindowDays: config.rollingWindowDays,
      smoothingAlpha: config.smoothingAlpha,
      smoothingInitWindow: config.smoothingInitWindow,
    });
    const quality = assessForecastDataQuality(input.consumptionHistory, {
      forecastDailyDemand: forecastDemand.forecastDailyDemand,
      method: config.forecastMethod,
      rollingWindowDays: config.rollingWindowDays,
      smoothingAlpha: config.smoothingAlpha,
      expectedHistoryDays: config.expectedHistoryDays,
      sufficientHistoryDays: config.sufficientHistoryDays,
      limitedHistoryDays: config.limitedHistoryDays,
    });

    return {
      source: "CONSUMPTION_HISTORY",
      method: forecastDemand.method,
      averageDailyUsage: adu.averageDailyUsage,
      forecastDailyDemand: forecastDemand.forecastDailyDemand,
      dataQuality: quality.dataQuality,
      validDaysCount: quality.validDaysCount,
      missingDaysCount: quality.missingDaysCount,
      zeroConsumptionDaysCount: quality.zeroConsumptionDaysCount,
      isZeroDemand: forecastDemand.forecastDailyDemand <= 0,
      hasInsufficientHistory: quality.dataQuality === "INSUFFICIENT",
      averageDailyUsageDetail: adu,
      dataQualityDetail: quality,
      provenance: "ESTIMATED",
    };
  }

  if (input.precomputedForecast !== undefined) {
    const pf = input.precomputedForecast;
    assertNonNegative(
      pf.averageDailyUsage,
      "precomputedForecast.averageDailyUsage",
    );
    const aduVal = roundTo(pf.averageDailyUsage, 4);
    return {
      source: "PRECOMPUTED_FORECAST",
      method: pf.method,
      averageDailyUsage: aduVal,
      forecastDailyDemand: aduVal,
      dataQuality: pf.dataQuality,
      validDaysCount: 0,
      missingDaysCount: 0,
      zeroConsumptionDaysCount: 0,
      isZeroDemand: aduVal <= 0,
      hasInsufficientHistory: pf.dataQuality === "INSUFFICIENT",
      averageDailyUsageDetail: null,
      dataQualityDetail: null,
      provenance: "ESTIMATED",
    };
  }

  return {
    source: "NO_HISTORY",
    method: config.forecastMethod,
    averageDailyUsage: 0,
    forecastDailyDemand: 0,
    dataQuality: "INSUFFICIENT",
    validDaysCount: 0,
    missingDaysCount: 0,
    zeroConsumptionDaysCount: 0,
    isZeroDemand: true,
    hasInsufficientHistory: true,
    averageDailyUsageDetail: null,
    dataQualityDetail: null,
    provenance: "ESTIMATED",
  };
}

export function evaluateProcurementRecommendation(
  input: ProcurementEngineInput,
): ProcurementEngineOutput {
  const asOf = resolveAsOfTimestamp(
    input.asOf ?? input.inventoryPosition?.asOf,
    input.clock,
  );

  // Strictly use usableAvailableQuantity (never add inTransitInboundQuantity to on-hand)
  const rawUsable =
    input.inventoryPosition !== undefined
      ? input.inventoryPosition.usableAvailableQuantity
      : input.usableAvailableQuantity;

  if (rawUsable === undefined) {
    throw new Error(
      "Either `inventoryPosition` or `usableAvailableQuantity` must be provided.",
    );
  }
  assertFiniteNumber(rawUsable, "usableAvailableQuantity");
  const usableAvailableQuantity = roundTo(rawUsable, 2);

  const config = resolveProcurementConfig(input.config);

  const reviewPeriodDays =
    input.stockPolicy?.reviewPeriodDays !== undefined &&
    input.stockPolicy.reviewPeriodDays !== null
      ? input.stockPolicy.reviewPeriodDays
      : config.defaultReviewPeriodDays;

  if (!Number.isInteger(reviewPeriodDays) || reviewPeriodDays < 0) {
    throw new Error(
      `stockPolicy.reviewPeriodDays must be a non-negative integer, received ${reviewPeriodDays}.`,
    );
  }

  // Requirement 3: Select supplier and resolve effective lead time
  const supplierSelection = selectSupplierOffer(
    input.medicineId,
    input.supplierOffers,
    config,
  );

  // Requirement 1: Calculate average daily usage and demand quality
  const demand = resolveDemandSummary(
    input,
    asOf,
    supplierSelection.effectiveLeadTimeDays + reviewPeriodDays,
    config,
  );

  // Requirement 5: Calculate safety stock
  const safetyStock = calculateSafetyStock({
    configuredSafetyStockQuantity: input.stockPolicy?.safetyStockQuantity,
    forecastDailyDemand: demand.forecastDailyDemand,
    defaultSafetyStockDays: config.defaultSafetyStockDays,
  });

  // Requirements 2, 3, 4: Calculate target stock accounting for lead time, review period & safety stock
  const targetStock = calculateTargetStock({
    forecastDailyDemand: demand.forecastDailyDemand,
    leadTimeDays: supplierSelection.effectiveLeadTimeDays,
    reviewPeriodDays,
    safetyStockQuantity: safetyStock.safetyStockQuantity,
    targetStockOverride: input.stockPolicy?.targetStockOverride,
  });

  // Requirements 7 & 8: Account for confirmed POs and approved transfers without double-counting
  const supplyAccounting = accountConfirmedSupplyAndTransfers({
    asOf,
    leadTimeDays: supplierSelection.effectiveLeadTimeDays,
    reviewPeriodDays,
    purchaseOrders: input.purchaseOrders,
    transfers: input.transfers,
  });

  // Requirement 6: Project inventory at delivery time
  const deliveryProjection = projectInventoryAtDelivery({
    asOf,
    usableAvailableQuantity,
    forecastDailyDemand: demand.forecastDailyDemand,
    leadTimeDays: supplierSelection.effectiveLeadTimeDays,
    safetyStockQuantity: safetyStock.safetyStockQuantity,
    accountedItems: supplyAccounting.accountedItems,
  });

  // Requirements 9 & 10: Calculate residual purchase quantity and apply MOQ / pack-size constraints
  const suppressOrder = demand.isZeroDemand && !config.allowOrderOnZeroDemand;
  const orderSizing = calculateOrderSizing({
    targetStockAtDelivery: targetStock.targetStockAtDelivery,
    projectedStockAtDelivery: deliveryProjection.projectedStockAtDelivery,
    confirmedInboundDuringReviewPeriod:
      supplyAccounting.confirmedInboundDuringReviewPeriod,
    minimumOrderQuantity: supplierSelection.effectiveMinimumOrderQuantity,
    packSize: supplierSelection.effectivePackSize,
    suppressOrder,
  });

  // Requirement 11: Estimate purchase cost in integer minor units
  const costEstimate = estimatePurchaseCost({
    suggestedOrderQuantity: orderSizing.suggestedOrderQuantity,
    selectedOffer: supplierSelection.selectedOffer,
    effectivePackSize: supplierSelection.effectivePackSize,
  });

  // Requirement 12: Generate structured recommendation reasons
  const structuredReasons = assembleProcurementReasons({
    usableAvailableQuantity,
    demand,
    targetStock,
    supplierSelection,
    supplyAccounting,
    deliveryProjection,
    orderSizing,
    costEstimate,
  });

  const requiresHumanReview =
    supplierSelection.status !== "SELECTED" ||
    demand.hasInsufficientHistory ||
    orderSizing.orderSuppressed ||
    (orderSizing.suggestedOrderQuantity > 0 &&
      costEstimate.provenance === "INCOMPLETE") ||
    supplyAccounting.overdueUnreceivedReferenceIds.length > 0 ||
    supplyAccounting.confirmedMissingEtaReferenceIds.length > 0;

  let status: ProcurementStatus;
  if (
    supplierSelection.status === "UNAVAILABLE" &&
    (orderSizing.residualPurchaseQuantity > 0 ||
      orderSizing.suggestedOrderQuantity > 0)
  ) {
    status = "SUPPLIER_UNAVAILABLE";
  } else if (orderSizing.suggestedOrderQuantity > 0) {
    status = requiresHumanReview ? "REVIEW_REQUIRED" : "ORDER_RECOMMENDED";
  } else if (
    requiresHumanReview &&
    (orderSizing.orderSuppressed ||
      demand.hasInsufficientHistory ||
      supplierSelection.status === "UNAVAILABLE")
  ) {
    status = "REVIEW_REQUIRED";
  } else {
    status = "NO_ORDER_NEEDED";
  }

  const assumptions: string[] = [
    "All procurement calculations are deterministic prototype baselines and are not clinically validated.",
    "Opening inventory uses usableAvailableQuantity only; unreceived inbound supply is never counted as physical on-hand stock.",
    "Only APPROVED/ORDERED purchase orders and RESERVED/DISPATCHED/IN_TRANSIT/PARTIALLY_RECEIVED incoming transfers with valid future ETAs are counted as confirmed supply.",
    "Proposed or pending-approval transfers and draft/submitted purchase orders are excluded from guaranteed supply.",
    "Outgoing committed transfers are already deducted from usableAvailableQuantity and are not double-deducted.",
    "MOQ and pack-size constraints are applied only when residual purchase need is strictly positive.",
    costEstimate.provenance === "SIMULATED"
      ? "Purchase cost estimates use simulated integer minor-unit supplier pricing."
      : costEstimate.provenance === "INCOMPLETE"
        ? "Purchase cost is marked INCOMPLETE because active supplier pricing or currency is unavailable."
        : `Purchase cost estimates use ${costEstimate.provenance.toLowerCase()} integer minor-unit supplier pricing.`,
  ];

  const recommendation: ProcurementRecommendationDTO = {
    facilityId: input.facilityId,
    medicineId: input.medicineId,
    usableAvailableQuantity,
    projectedDemandDuringLeadTime: targetStock.demandDuringLeadTime,
    confirmedInboundQuantity:
      supplyAccounting.totalConfirmedInboundWithinHorizon,
    safetyStockQuantity: safetyStock.safetyStockQuantity,
    suggestedOrderQuantity: orderSizing.suggestedOrderQuantity,
    supplierId: supplierSelection.supplierId,
    estimatedCostMinor: costEstimate.estimatedCostMinor,
    currency: costEstimate.currency,
    reasonCodes: structuredReasons.map((r) => r.code),
  };

  return {
    recommendation,
    status,
    requiresHumanReview,
    asOf,
    usableAvailableQuantity,
    demand,
    safetyStock,
    targetStock,
    supplierSelection,
    supplyAccounting,
    deliveryProjection,
    orderSizing,
    costEstimate,
    structuredReasons,
    assumptions,
  };
}

const STATUS_PRIORITY_RANK: Record<ProcurementStatus, number> = {
  SUPPLIER_UNAVAILABLE: 0,
  ORDER_RECOMMENDED: 1,
  REVIEW_REQUIRED: 2,
  NO_ORDER_NEEDED: 3,
};

/**
 * Evaluates a batch of procurement inputs and returns results sorted
 * deterministically by actionability, delivery-window stockout risk,
 * suggested order quantity descending, and stable facility/medicine IDs.
 */
export function evaluateProcurementBatch(
  inputs: readonly ProcurementEngineInput[],
): ProcurementEngineOutput[] {
  const results = inputs.map((item) => evaluateProcurementRecommendation(item));
  return results.sort((a, b) => {
    const statusCmp =
      STATUS_PRIORITY_RANK[a.status] - STATUS_PRIORITY_RANK[b.status];
    if (statusCmp !== 0) return statusCmp;

    const stockoutCmp =
      Number(b.deliveryProjection.willStockoutBeforeDelivery) -
      Number(a.deliveryProjection.willStockoutBeforeDelivery);
    if (stockoutCmp !== 0) return stockoutCmp;

    const qtyCmp =
      b.orderSizing.suggestedOrderQuantity -
      a.orderSizing.suggestedOrderQuantity;
    if (qtyCmp !== 0) return qtyCmp;

    const facCmp = a.recommendation.facilityId.localeCompare(
      b.recommendation.facilityId,
    );
    if (facCmp !== 0) return facCmp;

    return a.recommendation.medicineId.localeCompare(
      b.recommendation.medicineId,
    );
  });
}
