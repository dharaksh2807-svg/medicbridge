/**
 * MediBridge — Phase 4D: Procurement Recommendation Reason Codes.
 *
 * Builds deterministic, structured recommendation reasons matching the
 * auditability pattern used across MediBridge domain engines.
 */

import type {
  DeliveryInventoryProjection,
  OrderSizingResult,
  ProcurementDemandSummary,
  ProcurementReasonCategory,
  ProcurementReasonCodeId,
  ProcurementReasonSeverity,
  PurchaseCostEstimate,
  StructuredProcurementReason,
  SupplierSelectionResult,
  SupplyAccountingResult,
  TargetStockCalculation,
} from "./types";

export function buildProcurementReason(
  code: ProcurementReasonCodeId,
  category: ProcurementReasonCategory,
  severity: ProcurementReasonSeverity,
  summary: string,
  metrics: Readonly<Record<string, number | string | boolean | null>> = {},
): StructuredProcurementReason {
  return {
    code,
    category,
    severity,
    summary,
    metrics,
  };
}

export type AssembleProcurementReasonsInput = {
  usableAvailableQuantity: number;
  demand: ProcurementDemandSummary;
  targetStock: TargetStockCalculation;
  supplierSelection: SupplierSelectionResult;
  supplyAccounting: SupplyAccountingResult;
  deliveryProjection: DeliveryInventoryProjection;
  orderSizing: OrderSizingResult;
  costEstimate: PurchaseCostEstimate;
};

/**
 * Generates an ordered, deterministic list of structured reasons explaining
 * every driver, constraint, exclusion, and data-quality caveat behind the
 * procurement recommendation.
 */
export function assembleProcurementReasons(
  input: AssembleProcurementReasonsInput,
): StructuredProcurementReason[] {
  const reasons: StructuredProcurementReason[] = [];
  const {
    usableAvailableQuantity,
    demand,
    targetStock,
    supplierSelection,
    supplyAccounting,
    deliveryProjection,
    orderSizing,
    costEstimate,
  } = input;

  // 1. Primary recommendation outcome
  if (orderSizing.suggestedOrderQuantity > 0) {
    reasons.push(
      buildProcurementReason(
        "ORDER_RECOMMENDED_BELOW_TARGET",
        "ORDER_SIZING",
        deliveryProjection.willStockoutBeforeDelivery ? "CRITICAL" : "INFO",
        `Recommended ordering ${orderSizing.suggestedOrderQuantity} units to restore projected inventory at delivery (${deliveryProjection.projectedStockAtDelivery}) to target stock at delivery (${targetStock.targetStockAtDelivery}).`,
        {
          suggestedOrderQuantity: orderSizing.suggestedOrderQuantity,
          residualPurchaseQuantity: orderSizing.residualPurchaseQuantity,
          projectedStockAtDelivery: deliveryProjection.projectedStockAtDelivery,
          targetStockQuantity: targetStock.targetStockQuantity,
          targetStockAtDelivery: targetStock.targetStockAtDelivery,
        },
      ),
    );
  } else if (!orderSizing.orderSuppressed) {
    reasons.push(
      buildProcurementReason(
        "SUFFICIENT_STOCK_NO_ORDER",
        "INVENTORY",
        "INFO",
        `Projected stock at delivery (${deliveryProjection.projectedStockAtDelivery}) plus confirmed review-period inbound (${supplyAccounting.confirmedInboundDuringReviewPeriod}) covers target stock at delivery (${targetStock.targetStockAtDelivery}).`,
        {
          projectedStockAtDelivery: deliveryProjection.projectedStockAtDelivery,
          confirmedInboundDuringReviewPeriod:
            supplyAccounting.confirmedInboundDuringReviewPeriod,
          targetStockAtDelivery: targetStock.targetStockAtDelivery,
        },
      ),
    );
  }

  // 2. Inventory and delivery-window risk signals
  if (usableAvailableQuantity <= 0) {
    reasons.push(
      buildProcurementReason(
        "CURRENTLY_STOCKED_OUT",
        "INVENTORY",
        "CRITICAL",
        "Facility currently has zero usable on-hand stock.",
        { usableAvailableQuantity },
      ),
    );
  } else if (deliveryProjection.willStockoutBeforeDelivery) {
    reasons.push(
      buildProcurementReason(
        "PROJECTED_STOCKOUT_BEFORE_DELIVERY",
        "INVENTORY",
        "CRITICAL",
        `Projected usable inventory depletes on day ${deliveryProjection.firstStockoutDayOffset} before expected supplier delivery on day ${deliveryProjection.leadTimeDays}.`,
        {
          firstStockoutDayOffset: deliveryProjection.firstStockoutDayOffset,
          leadTimeDays: deliveryProjection.leadTimeDays,
          projectedDeficitAtDelivery:
            deliveryProjection.projectedDeficitAtDelivery,
        },
      ),
    );
  } else if (deliveryProjection.willBreachSafetyStockBeforeDelivery) {
    reasons.push(
      buildProcurementReason(
        "PROJECTED_SAFETY_STOCK_BREACH_BEFORE_DELIVERY",
        "INVENTORY",
        "WARNING",
        `Projected usable inventory falls below safety stock (${targetStock.safetyStockQuantity}) on day ${deliveryProjection.firstSafetyStockBreachDayOffset} before expected delivery.`,
        {
          firstSafetyStockBreachDayOffset:
            deliveryProjection.firstSafetyStockBreachDayOffset,
          safetyStockQuantity: targetStock.safetyStockQuantity,
          leadTimeDays: deliveryProjection.leadTimeDays,
        },
      ),
    );
  }

  // 3. Confirmed supply & anti-double-counting reasons
  const totalConfirmedPo =
    supplyAccounting.confirmedPoInboundByDelivery +
    supplyAccounting.confirmedPoInboundDuringReviewPeriod;
  if (totalConfirmedPo > 0) {
    reasons.push(
      buildProcurementReason(
        "CONFIRMED_PO_SUPPLY_ACCOUNTED",
        "SUPPLY",
        "INFO",
        `Accounted for ${totalConfirmedPo} units of confirmed APPROVED/ORDERED purchase orders within the procurement horizon.`,
        {
          byDelivery: supplyAccounting.confirmedPoInboundByDelivery,
          duringReviewPeriod:
            supplyAccounting.confirmedPoInboundDuringReviewPeriod,
          totalConfirmedPo,
        },
      ),
    );
  }

  const totalApprovedTransfers =
    supplyAccounting.approvedTransferInboundByDelivery +
    supplyAccounting.approvedTransferInboundDuringReviewPeriod;
  if (totalApprovedTransfers > 0) {
    reasons.push(
      buildProcurementReason(
        "APPROVED_INCOMING_TRANSFER_ACCOUNTED",
        "SUPPLY",
        "INFO",
        `Accounted for ${totalApprovedTransfers} units of approved/in-transit incoming transfers within the procurement horizon.`,
        {
          byDelivery: supplyAccounting.approvedTransferInboundByDelivery,
          duringReviewPeriod:
            supplyAccounting.approvedTransferInboundDuringReviewPeriod,
          totalApprovedTransfers,
        },
      ),
    );
  }

  if (supplyAccounting.excludedUnapprovedTransferIds.length > 0) {
    reasons.push(
      buildProcurementReason(
        "UNAPPROVED_TRANSFERS_EXCLUDED",
        "SUPPLY",
        "INFO",
        `Excluded ${supplyAccounting.openProposedIncomingTransferQuantity} units across ${supplyAccounting.excludedUnapprovedTransferIds.length} proposed/pending transfer(s) because unapproved transfers are not guaranteed supply.`,
        {
          excludedCount: supplyAccounting.excludedUnapprovedTransferIds.length,
          openProposedIncomingTransferQuantity:
            supplyAccounting.openProposedIncomingTransferQuantity,
        },
      ),
    );
  }

  if (supplyAccounting.excludedUnconfirmedPoIds.length > 0) {
    reasons.push(
      buildProcurementReason(
        "UNCONFIRMED_PURCHASE_ORDERS_EXCLUDED",
        "SUPPLY",
        "INFO",
        `Excluded ${supplyAccounting.excludedUnconfirmedPoQuantity} units across ${supplyAccounting.excludedUnconfirmedPoIds.length} draft/submitted purchase order(s) from guaranteed supply.`,
        {
          excludedCount: supplyAccounting.excludedUnconfirmedPoIds.length,
          excludedUnconfirmedPoQuantity:
            supplyAccounting.excludedUnconfirmedPoQuantity,
        },
      ),
    );
  }

  if (supplyAccounting.overdueUnreceivedReferenceIds.length > 0) {
    reasons.push(
      buildProcurementReason(
        "OVERDUE_UNRECEIVED_SUPPLY_EXCLUDED",
        "SUPPLY",
        "WARNING",
        `Excluded ${supplyAccounting.overdueUnreceivedQuantity} units across ${supplyAccounting.overdueUnreceivedReferenceIds.length} overdue unreceived supply record(s); unreceived supply is never counted as on-hand stock.`,
        {
          overdueCount: supplyAccounting.overdueUnreceivedReferenceIds.length,
          overdueUnreceivedQuantity: supplyAccounting.overdueUnreceivedQuantity,
        },
      ),
    );
  }

  if (supplyAccounting.confirmedMissingEtaReferenceIds.length > 0) {
    reasons.push(
      buildProcurementReason(
        "CONFIRMED_SUPPLY_MISSING_ETA",
        "SUPPLY",
        "WARNING",
        `Excluded ${supplyAccounting.confirmedMissingEtaQuantity} units across ${supplyAccounting.confirmedMissingEtaReferenceIds.length} confirmed supply record(s) lacking an expected arrival timestamp.`,
        {
          missingEtaCount:
            supplyAccounting.confirmedMissingEtaReferenceIds.length,
          confirmedMissingEtaQuantity:
            supplyAccounting.confirmedMissingEtaQuantity,
        },
      ),
    );
  }

  if (supplyAccounting.deduplicatedReferenceKeys.length > 0) {
    reasons.push(
      buildProcurementReason(
        "DUPLICATE_SUPPLY_DEDUPLICATED",
        "SUPPLY",
        "WARNING",
        `Deduplicated ${supplyAccounting.deduplicatedReferenceKeys.length} repeated supply commitment reference(s) to prevent double-counting.`,
        {
          deduplicatedCount: supplyAccounting.deduplicatedReferenceKeys.length,
        },
      ),
    );
  }

  if (supplyAccounting.outgoingCommittedTransferIds.length > 0) {
    reasons.push(
      buildProcurementReason(
        "OUTGOING_TRANSFER_ALREADY_REFLECTED_IN_USABLE",
        "SUPPLY",
        "INFO",
        `Did not re-deduct ${supplyAccounting.outgoingCommittedTransferQuantity} units across ${supplyAccounting.outgoingCommittedTransferIds.length} outgoing committed transfer(s) because reserved/dispatched stock is already excluded from usableAvailableQuantity.`,
        {
          outgoingCount: supplyAccounting.outgoingCommittedTransferIds.length,
          outgoingCommittedTransferQuantity:
            supplyAccounting.outgoingCommittedTransferQuantity,
        },
      ),
    );
  }

  // 4. Order sizing constraints (MOQ and pack size)
  if (orderSizing.minimumOrderQuantityApplied) {
    reasons.push(
      buildProcurementReason(
        "MOQ_CONSTRAINT_APPLIED",
        "ORDER_SIZING",
        "INFO",
        `Increased order quantity from residual need (${orderSizing.residualPurchaseQuantity}) to satisfy supplier minimum order quantity (${orderSizing.minimumOrderQuantity}).`,
        {
          residualPurchaseQuantity: orderSizing.residualPurchaseQuantity,
          minimumOrderQuantity: orderSizing.minimumOrderQuantity,
          suggestedOrderQuantity: orderSizing.suggestedOrderQuantity,
        },
      ),
    );
  }

  if (orderSizing.packSizeRoundingApplied) {
    reasons.push(
      buildProcurementReason(
        "PACK_SIZE_ROUNDING_APPLIED",
        "ORDER_SIZING",
        "INFO",
        `Rounded order quantity up to ${orderSizing.suggestedOrderQuantity} units (${orderSizing.packCount} packs of ${orderSizing.packSize}).`,
        {
          packSize: orderSizing.packSize,
          packCount: orderSizing.packCount,
          suggestedOrderQuantity: orderSizing.suggestedOrderQuantity,
          constraintExcessQuantity: orderSizing.constraintExcessQuantity,
        },
      ),
    );
  }

  // 5. Supplier availability, lead time, and cost
  if (supplierSelection.status === "UNAVAILABLE") {
    reasons.push(
      buildProcurementReason(
        "NO_AVAILABLE_SUPPLIER",
        "SUPPLIER",
        "CRITICAL",
        `No active compatible supplier offer found; used fallback lead time of ${supplierSelection.effectiveLeadTimeDays} days and left cost incomplete.`,
        {
          fallbackLeadTimeDays: supplierSelection.effectiveLeadTimeDays,
          rejectedOfferCount: supplierSelection.rejectedOffers.length,
        },
      ),
    );
  }

  if (supplierSelection.rejectedOffers.length > 0) {
    reasons.push(
      buildProcurementReason(
        "SUPPLIER_INACTIVE_OR_INCOMPATIBLE",
        "SUPPLIER",
        "INFO",
        `Skipped ${supplierSelection.rejectedOffers.length} inactive, unavailable, or medicine-mismatched supplier offer(s).`,
        {
          rejectedOfferCount: supplierSelection.rejectedOffers.length,
          eligibleOfferCount: supplierSelection.eligibleOfferCount,
        },
      ),
    );
  }

  if (supplierSelection.status === "SELECTED_MISSING_LEAD_TIME") {
    reasons.push(
      buildProcurementReason(
        "SUPPLIER_LEAD_TIME_MISSING",
        "SUPPLIER",
        "WARNING",
        `Selected supplier offer is missing lead time; applied fallback lead time of ${supplierSelection.effectiveLeadTimeDays} days. Human review required.`,
        {
          supplierId: supplierSelection.supplierId,
          fallbackLeadTimeDays: supplierSelection.effectiveLeadTimeDays,
        },
      ),
    );
  }

  if (costEstimate.provenance === "INCOMPLETE") {
    reasons.push(
      buildProcurementReason(
        "SUPPLIER_COST_DATA_MISSING",
        "COST",
        "WARNING",
        "Purchase cost cannot be estimated because supplier unit cost or currency is missing.",
        {
          supplierId: supplierSelection.supplierId,
          suggestedOrderQuantity: orderSizing.suggestedOrderQuantity,
        },
      ),
    );
  }

  // 6. Demand & forecast data quality
  if (demand.isZeroDemand) {
    reasons.push(
      buildProcurementReason(
        "ZERO_DEMAND_HISTORY",
        "DEMAND",
        "WARNING",
        "Average daily usage is zero; demand-driven replenishment cannot be projected.",
        {
          validDaysCount: demand.validDaysCount,
          zeroConsumptionDaysCount: demand.zeroConsumptionDaysCount,
        },
      ),
    );
    if (orderSizing.orderSuppressed && orderSizing.rawResidualNeed > 0) {
      reasons.push(
        buildProcurementReason(
          "SAFETY_STOCK_BELOW_THRESHOLD_WITH_ZERO_DEMAND",
          "INVENTORY",
          "WARNING",
          `Usable stock plus confirmed inbound is ${orderSizing.residualPurchaseQuantity} units below configured safety stock (${targetStock.safetyStockQuantity}), but automatic ordering is suppressed while demand is zero.`,
          {
            residualBelowSafetyStock: orderSizing.residualPurchaseQuantity,
            safetyStockQuantity: targetStock.safetyStockQuantity,
          },
        ),
      );
    }
  }

  if (demand.dataQuality === "INSUFFICIENT") {
    reasons.push(
      buildProcurementReason(
        "INSUFFICIENT_FORECAST_HISTORY",
        "DATA_QUALITY",
        "WARNING",
        `Forecast history has only ${demand.validDaysCount} valid observation day(s); recommendation requires human review.`,
        {
          validDaysCount: demand.validDaysCount,
          missingDaysCount: demand.missingDaysCount,
          dataQuality: demand.dataQuality,
        },
      ),
    );
  } else if (demand.dataQuality === "LIMITED") {
    reasons.push(
      buildProcurementReason(
        "LIMITED_FORECAST_HISTORY",
        "DATA_QUALITY",
        "WARNING",
        `Forecast history has limited coverage (${demand.validDaysCount} valid day(s), ${demand.missingDaysCount} missing day(s)).`,
        {
          validDaysCount: demand.validDaysCount,
          missingDaysCount: demand.missingDaysCount,
          dataQuality: demand.dataQuality,
        },
      ),
    );
  }

  return reasons;
}
