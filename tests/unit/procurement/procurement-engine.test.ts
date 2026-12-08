import { describe, it, expect } from "vitest";
import type { InventoryPositionDTO } from "@/contracts/dto";
import {
  addDaysIsoDate,
  type DailyConsumptionObservation,
} from "@/domain/forecasting";
import {
  evaluateProcurementBatch,
  evaluateProcurementRecommendation,
  type ProcurementEngineInput,
  type SupplierMedicineOffer,
} from "@/domain/procurement";

const AS_OF = "2026-12-06T00:00:00.000Z";
const FACILITY_ID = "00000000-0000-4000-8000-000000000001";
const MEDICINE_ID = "00000000-0000-4000-8000-000000000101";
const SUPPLIER_A_ID = "00000000-0000-4000-8000-000000000201";
const SUPPLIER_B_ID = "00000000-0000-4000-8000-000000000202";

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

function makeStandardOffer(
  overrides: Partial<SupplierMedicineOffer> = {},
): SupplierMedicineOffer {
  return {
    supplierId: SUPPLIER_A_ID,
    supplierCode: "SUP-A",
    supplierName: "Apex Pharma Distributors",
    medicineId: MEDICINE_ID,
    supplierStatus: "ACTIVE",
    isAvailable: true,
    leadTimeDays: 5,
    minimumOrderQuantity: 50,
    packSize: 20,
    unitCostMinor: 1250, // INR 12.50 per base unit
    currency: "INR",
    costProvenance: "SIMULATED",
    ...overrides,
  };
}

describe("Phase 4D — Procurement Recommendation Engine", () => {
  it("Scenario 1: Standard replenishment with target stock, delivery projection, pack-size rounding, and INR cost", () => {
    // 14 valid days at 10 units/day => ADU = 10
    const history = buildHistory("2026-11-22", [
      10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10,
    ]);

    const result = evaluateProcurementRecommendation({
      facilityId: FACILITY_ID,
      medicineId: MEDICINE_ID,
      asOf: AS_OF,
      usableAvailableQuantity: 80,
      consumptionHistory: history,
      stockPolicy: {
        safetyStockQuantity: 50,
        reviewPeriodDays: 7,
      },
      supplierOffers: [makeStandardOffer()],
    });

    // Lead time = 5d => demandDuringLeadTime = 50
    // Review period = 7d => demandDuringReviewPeriod = 70
    // Safety stock = 50
    // targetStock = 50 + 70 + 50 = 170; targetStockAtDelivery = 70 + 50 = 120
    // projectedStockAtDelivery = 80 - 50 = 30
    // rawResidualNeed = 120 - 30 = 90 => residualPurchaseQuantity = 90
    // MOQ = 50 (not binding), packSize = 20 => ceil(90/20)*20 = 100 (5 packs)
    // Cost = 100 * 1250 = 125000 minor units (INR 1,250.00)
    expect(result.status).toBe("ORDER_RECOMMENDED");
    expect(result.requiresHumanReview).toBe(false);
    expect(result.demand.averageDailyUsage).toBe(10);
    expect(result.demand.forecastDailyDemand).toBe(10);
    expect(result.demand.dataQuality).toBe("SUFFICIENT");

    expect(result.safetyStock.safetyStockQuantity).toBe(50);
    expect(result.safetyStock.source).toBe("CONFIGURED_QUANTITY");

    expect(result.targetStock.demandDuringLeadTime).toBe(50);
    expect(result.targetStock.demandDuringReviewPeriod).toBe(70);
    expect(result.targetStock.reorderPointQuantity).toBe(100);
    expect(result.targetStock.targetStockQuantity).toBe(170);
    expect(result.targetStock.targetStockAtDelivery).toBe(120);

    expect(result.deliveryProjection.expectedDeliveryDate).toBe("2026-12-11");
    expect(result.deliveryProjection.projectedStockAtDelivery).toBe(30);
    expect(result.deliveryProjection.willStockoutBeforeDelivery).toBe(false);
    expect(result.deliveryProjection.willBreachSafetyStockBeforeDelivery).toBe(true);
    expect(result.deliveryProjection.firstSafetyStockBreachDayOffset).toBe(4);

    expect(result.orderSizing.rawResidualNeed).toBe(90);
    expect(result.orderSizing.residualPurchaseQuantity).toBe(90);
    expect(result.orderSizing.minimumOrderQuantityApplied).toBe(false);
    expect(result.orderSizing.packSizeRoundingApplied).toBe(true);
    expect(result.orderSizing.packCount).toBe(5);
    expect(result.orderSizing.suggestedOrderQuantity).toBe(100);
    expect(result.orderSizing.constraintExcessQuantity).toBe(10);

    expect(result.costEstimate.unitCostMinor).toBe(1250);
    expect(result.costEstimate.packCostMinor).toBe(25000);
    expect(result.costEstimate.estimatedCostMinor).toBe(125000);
    expect(result.costEstimate.currency).toBe("INR");
    expect(result.costEstimate.provenance).toBe("SIMULATED");

    // Approved shared DTO fields
    expect(result.recommendation).toEqual({
      facilityId: FACILITY_ID,
      medicineId: MEDICINE_ID,
      usableAvailableQuantity: 80,
      projectedDemandDuringLeadTime: 50,
      confirmedInboundQuantity: 0,
      safetyStockQuantity: 50,
      suggestedOrderQuantity: 100,
      supplierId: SUPPLIER_A_ID,
      estimatedCostMinor: 125000,
      currency: "INR",
      reasonCodes: [
        "ORDER_RECOMMENDED_BELOW_TARGET",
        "PROJECTED_SAFETY_STOCK_BREACH_BEFORE_DELIVERY",
        "PACK_SIZE_ROUNDING_APPLIED",
      ],
    });
  });

  it("Scenario 2: MOQ constraint binds on positive residual need and rounds up to pack-size multiple", () => {
    const history = buildHistory("2026-11-22", [
      10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10,
    ]);

    // targetStock = 170; usable = 155 => residualNeed = 15
    // MOQ = 55, packSize = 20 => afterMoq = 55 => ceil(55/20)*20 = 60
    const result = evaluateProcurementRecommendation({
      facilityId: FACILITY_ID,
      medicineId: MEDICINE_ID,
      asOf: AS_OF,
      usableAvailableQuantity: 155,
      consumptionHistory: history,
      stockPolicy: { safetyStockQuantity: 50, reviewPeriodDays: 7 },
      supplierOffers: [
        makeStandardOffer({ minimumOrderQuantity: 55, packSize: 20 }),
      ],
    });

    expect(result.status).toBe("ORDER_RECOMMENDED");
    expect(result.orderSizing.residualPurchaseQuantity).toBe(15);
    expect(result.orderSizing.minimumOrderQuantityApplied).toBe(true);
    expect(result.orderSizing.packSizeRoundingApplied).toBe(true);
    expect(result.orderSizing.suggestedOrderQuantity).toBe(60);
    expect(result.orderSizing.packCount).toBe(3);
    expect(result.orderSizing.constraintExcessQuantity).toBe(45);
    expect(result.costEstimate.estimatedCostMinor).toBe(75000);
    expect(result.recommendation.reasonCodes).toContain("MOQ_CONSTRAINT_APPLIED");
    expect(result.recommendation.reasonCodes).toContain("PACK_SIZE_ROUNDING_APPLIED");
  });

  it("Scenario 3: Sufficient stock does NOT trigger MOQ (suggestedOrderQuantity = 0)", () => {
    const history = buildHistory("2026-11-22", [
      10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10,
    ]);

    // targetStock = 170; usable = 200 => rawResidualNeed = -30 => residual = 0
    const result = evaluateProcurementRecommendation({
      facilityId: FACILITY_ID,
      medicineId: MEDICINE_ID,
      asOf: AS_OF,
      usableAvailableQuantity: 200,
      consumptionHistory: history,
      stockPolicy: { safetyStockQuantity: 50, reviewPeriodDays: 7 },
      supplierOffers: [makeStandardOffer({ minimumOrderQuantity: 100, packSize: 25 })],
    });

    expect(result.status).toBe("NO_ORDER_NEEDED");
    expect(result.orderSizing.rawResidualNeed).toBe(-30);
    expect(result.orderSizing.residualPurchaseQuantity).toBe(0);
    expect(result.orderSizing.suggestedOrderQuantity).toBe(0);
    expect(result.orderSizing.minimumOrderQuantityApplied).toBe(false);
    expect(result.orderSizing.packSizeRoundingApplied).toBe(false);
    expect(result.costEstimate.estimatedCostMinor).toBe(0);
    expect(result.costEstimate.currency).toBe("INR");
    expect(result.recommendation.reasonCodes).toEqual(["SUFFICIENT_STOCK_NO_ORDER"]);
  });

  it("Scenario 4: Confirmed POs and approved incoming transfers across delivery and review windows", () => {
    const history = buildHistory("2026-11-22", [
      10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10,
    ]);

    // targetStock = 170 (lead 50 + review 70 + safety 50); targetAtDelivery = 120
    // usable = 40
    // Confirmed PO-1 (ORDERED): ordered 60, received 20 => remaining 40 arriving Day 3 (2026-12-09, BY_DELIVERY)
    // Approved Transfer TRF-1 (PARTIALLY_RECEIVED): dispatched 50, receivedGood 10, damaged 5, discrepancy 5 => remaining 30 arriving Day 8 (2026-12-14, DURING_REVIEW_PERIOD)
    // Projected stock at delivery (Day 5) = 40 + 40 - 50 = 30
    // Raw residual = 120 - 30 - 30 = 60 => residual = 60 => packSize 20 => suggested = 60
    const result = evaluateProcurementRecommendation({
      facilityId: FACILITY_ID,
      medicineId: MEDICINE_ID,
      asOf: AS_OF,
      usableAvailableQuantity: 40,
      consumptionHistory: history,
      stockPolicy: { safetyStockQuantity: 50, reviewPeriodDays: 7 },
      supplierOffers: [makeStandardOffer({ minimumOrderQuantity: 40, packSize: 20 })],
      purchaseOrders: [
        {
          purchaseOrderId: "po-001",
          lineId: "line-1",
          status: "ORDERED",
          quantityOrdered: 60,
          quantityReceived: 20,
          expectedDeliveryAt: "2026-12-09T00:00:00.000Z", // Day 3
        },
      ],
      transfers: [
        {
          transferId: "trf-001",
          transferCode: "TRF-001",
          direction: "INCOMING",
          status: "PARTIALLY_RECEIVED",
          proposedQuantity: 50,
          approvedQuantity: 50,
          dispatchedQuantity: 50,
          receivedGoodQuantity: 10,
          receivedDamagedQuantity: 5,
          discrepancyQuantity: 5,
          expectedArrivalAt: "2026-12-14T00:00:00.000Z", // Day 8 (within review period Day 6..12)
        },
      ],
    });

    expect(result.supplyAccounting.confirmedPoInboundByDelivery).toBe(40);
    expect(result.supplyAccounting.approvedTransferInboundDuringReviewPeriod).toBe(30);
    expect(result.supplyAccounting.totalConfirmedInboundWithinHorizon).toBe(70);
    expect(result.deliveryProjection.projectedStockAtDelivery).toBe(30);
    expect(result.orderSizing.residualPurchaseQuantity).toBe(60);
    expect(result.orderSizing.suggestedOrderQuantity).toBe(60);
    expect(result.recommendation.confirmedInboundQuantity).toBe(70);
    expect(result.recommendation.reasonCodes).toContain("CONFIRMED_PO_SUPPLY_ACCOUNTED");
    expect(result.recommendation.reasonCodes).toContain("APPROVED_INCOMING_TRANSFER_ACCOUNTED");
  });

  it("Scenario 5: Proposed/pending transfers and draft/submitted POs are NOT treated as guaranteed supply", () => {
    const history = buildHistory("2026-11-22", [
      10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10,
    ]);

    const result = evaluateProcurementRecommendation({
      facilityId: FACILITY_ID,
      medicineId: MEDICINE_ID,
      asOf: AS_OF,
      usableAvailableQuantity: 50,
      consumptionHistory: history,
      stockPolicy: { safetyStockQuantity: 50, reviewPeriodDays: 7 },
      supplierOffers: [makeStandardOffer({ minimumOrderQuantity: 20, packSize: 10 })],
      purchaseOrders: [
        {
          purchaseOrderId: "po-draft",
          status: "DRAFT",
          quantityOrdered: 100,
          expectedDeliveryAt: "2026-12-08T00:00:00.000Z",
        },
        {
          purchaseOrderId: "po-submitted",
          status: "SUBMITTED",
          quantityOrdered: 50,
          expectedDeliveryAt: "2026-12-09T00:00:00.000Z",
        },
      ],
      transfers: [
        {
          transferId: "trf-prop",
          direction: "INCOMING",
          status: "PROPOSED",
          proposedQuantity: 80,
          expectedArrivalAt: "2026-12-08T00:00:00.000Z",
        },
        {
          transferId: "trf-pend",
          direction: "INCOMING",
          status: "PENDING_APPROVAL",
          proposedQuantity: 40,
          expectedArrivalAt: "2026-12-09T00:00:00.000Z",
        },
      ],
    });

    // None of the unconfirmed supply should reduce the order
    // targetStock = 170; usable = 50 => residual = 120
    expect(result.supplyAccounting.totalConfirmedInboundWithinHorizon).toBe(0);
    expect(result.supplyAccounting.openProposedIncomingTransferQuantity).toBe(120);
    expect(result.supplyAccounting.excludedUnapprovedTransferIds).toEqual([
      "trf-prop",
      "trf-pend",
    ]);
    expect(result.supplyAccounting.excludedUnconfirmedPoQuantity).toBe(150);
    expect(result.supplyAccounting.excludedUnconfirmedPoIds).toEqual([
      "po-draft",
      "po-submitted",
    ]);
    expect(result.deliveryProjection.projectedStockAtDelivery).toBe(0);
    expect(result.orderSizing.residualPurchaseQuantity).toBe(120);
    expect(result.orderSizing.suggestedOrderQuantity).toBe(120);
    expect(result.recommendation.reasonCodes).toContain("UNAPPROVED_TRANSFERS_EXCLUDED");
    expect(result.recommendation.reasonCodes).toContain("UNCONFIRMED_PURCHASE_ORDERS_EXCLUDED");
  });

  it("Scenario 6: Anti-double-counting — deduplicates repeated refs, excludes received/completed, ignores inTransitInboundQuantity, and does not re-deduct outgoing transfers", () => {
    const history = buildHistory("2026-11-22", [
      10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10,
    ]);

    const inventoryPosition: InventoryPositionDTO = {
      facilityId: FACILITY_ID,
      medicineId: MEDICINE_ID,
      physicalQuantity: 110,
      reservedQuantity: 30, // Already reflects outgoing RESERVED transfer
      quarantinedQuantity: 10,
      expiredQuantity: 0,
      usableAvailableQuantity: 70,
      inTransitInboundQuantity: 50, // Informational; must NEVER be added to on-hand
      asOf: AS_OF,
    };

    const result = evaluateProcurementRecommendation({
      facilityId: FACILITY_ID,
      medicineId: MEDICINE_ID,
      inventoryPosition,
      consumptionHistory: history,
      stockPolicy: { safetyStockQuantity: 50, reviewPeriodDays: 7 },
      supplierOffers: [makeStandardOffer({ minimumOrderQuantity: 10, packSize: 10 })],
      purchaseOrders: [
        {
          purchaseOrderId: "po-dup",
          lineId: "l1",
          status: "APPROVED",
          quantityOrdered: 30,
          expectedDeliveryAt: "2026-12-09T00:00:00.000Z",
        },
        // Duplicate of the exact same PO line
        {
          purchaseOrderId: "po-dup",
          lineId: "l1",
          status: "APPROVED",
          quantityOrdered: 30,
          expectedDeliveryAt: "2026-12-09T00:00:00.000Z",
        },
        // Already RECEIVED PO (in physicalQuantity already)
        {
          purchaseOrderId: "po-rcvd",
          status: "RECEIVED",
          quantityOrdered: 100,
          quantityReceived: 100,
          expectedDeliveryAt: "2026-12-05T00:00:00.000Z",
        },
      ],
      transfers: [
        // Outgoing RESERVED transfer — already in reservedQuantity = 30
        {
          transferId: "trf-out-1",
          direction: "OUTGOING",
          status: "RESERVED",
          proposedQuantity: 30,
          approvedQuantity: 30,
          expectedArrivalAt: "2026-12-08T00:00:00.000Z",
        },
        // Incoming COMPLETED transfer — already in physicalQuantity
        {
          transferId: "trf-done",
          direction: "INCOMING",
          status: "COMPLETED",
          proposedQuantity: 50,
          approvedQuantity: 50,
          dispatchedQuantity: 50,
          receivedGoodQuantity: 50,
          expectedArrivalAt: "2026-12-05T00:00:00.000Z",
        },
      ],
    });

    // usable = 70, confirmedInbound = 30 (only counted once!), targetStock = 170
    // projectedAtDelivery = 70 + 30 - 50 = 50; residual = 120 - 50 = 70
    expect(result.usableAvailableQuantity).toBe(70);
    expect(result.supplyAccounting.totalConfirmedInboundWithinHorizon).toBe(30);
    expect(result.supplyAccounting.deduplicatedReferenceKeys).toEqual(["PO:po-dup:l1"]);
    expect(result.supplyAccounting.outgoingCommittedTransferQuantity).toBe(30);
    expect(result.supplyAccounting.outgoingCommittedTransferIds).toEqual(["trf-out-1"]);
    expect(result.deliveryProjection.projectedStockAtDelivery).toBe(50);
    expect(result.orderSizing.residualPurchaseQuantity).toBe(70);
    expect(result.orderSizing.suggestedOrderQuantity).toBe(70);
    expect(result.recommendation.reasonCodes).toContain("DUPLICATE_SUPPLY_DEDUPLICATED");
    expect(result.recommendation.reasonCodes).toContain(
      "OUTGOING_TRANSFER_ALREADY_REFLECTED_IN_USABLE",
    );
  });

  it("Scenario 7: Overdue unreceived supply and confirmed supply missing ETA are excluded and flagged", () => {
    const history = buildHistory("2026-11-22", [
      10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10,
    ]);

    const result = evaluateProcurementRecommendation({
      facilityId: FACILITY_ID,
      medicineId: MEDICINE_ID,
      asOf: AS_OF,
      usableAvailableQuantity: 60,
      consumptionHistory: history,
      stockPolicy: { safetyStockQuantity: 50, reviewPeriodDays: 7 },
      supplierOffers: [makeStandardOffer({ minimumOrderQuantity: 10, packSize: 10 })],
      purchaseOrders: [
        {
          purchaseOrderId: "po-overdue",
          status: "ORDERED",
          quantityOrdered: 40,
          expectedDeliveryAt: "2026-12-05T00:00:00.000Z", // <= asOf
        },
        {
          purchaseOrderId: "po-no-eta",
          status: "APPROVED",
          quantityOrdered: 25,
          expectedDeliveryAt: null,
        },
      ],
    });

    expect(result.supplyAccounting.totalConfirmedInboundWithinHorizon).toBe(0);
    expect(result.supplyAccounting.overdueUnreceivedQuantity).toBe(40);
    expect(result.supplyAccounting.overdueUnreceivedReferenceIds).toEqual(["po-overdue"]);
    expect(result.supplyAccounting.confirmedMissingEtaQuantity).toBe(25);
    expect(result.supplyAccounting.confirmedMissingEtaReferenceIds).toEqual(["po-no-eta"]);
    expect(result.requiresHumanReview).toBe(true);
    expect(result.status).toBe("REVIEW_REQUIRED");
    expect(result.orderSizing.suggestedOrderQuantity).toBe(110);
    expect(result.recommendation.reasonCodes).toContain("OVERDUE_UNRECEIVED_SUPPLY_EXCLUDED");
    expect(result.recommendation.reasonCodes).toContain("CONFIRMED_SUPPLY_MISSING_ETA");
  });

  it("Scenario 8: Missing supplier lead time falls back to config.fallbackLeadTimeDays and requires review", () => {
    const history = buildHistory("2026-11-22", [
      10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10,
    ]);

    const result = evaluateProcurementRecommendation({
      facilityId: FACILITY_ID,
      medicineId: MEDICINE_ID,
      asOf: AS_OF,
      usableAvailableQuantity: 60,
      consumptionHistory: history,
      stockPolicy: { safetyStockQuantity: 50, reviewPeriodDays: 7 },
      supplierOffers: [
        makeStandardOffer({
          leadTimeDays: null,
          minimumOrderQuantity: 20,
          packSize: 10,
        }),
      ],
      config: { fallbackLeadTimeDays: 6 },
    });

    // fallbackLeadTimeDays = 6 => leadDemand = 60, reviewDemand = 70, safety = 50 => target = 180
    // projectedAtDelivery = 60 - 60 = 0; residual = 120 - 0 = 120
    expect(result.supplierSelection.status).toBe("SELECTED_MISSING_LEAD_TIME");
    expect(result.supplierSelection.leadTimeSource).toBe("FALLBACK_CONFIG");
    expect(result.supplierSelection.effectiveLeadTimeDays).toBe(6);
    expect(result.targetStock.targetStockQuantity).toBe(180);
    expect(result.orderSizing.suggestedOrderQuantity).toBe(120);
    expect(result.requiresHumanReview).toBe(true);
    expect(result.status).toBe("REVIEW_REQUIRED");
    expect(result.recommendation.reasonCodes).toContain("SUPPLIER_LEAD_TIME_MISSING");
  });

  it("Scenario 9: Unavailable suppliers produce SUPPLIER_UNAVAILABLE with null supplierId and INCOMPLETE cost", () => {
    const history = buildHistory("2026-11-22", [
      10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10,
    ]);

    const result = evaluateProcurementRecommendation({
      facilityId: FACILITY_ID,
      medicineId: MEDICINE_ID,
      asOf: AS_OF,
      usableAvailableQuantity: 40,
      consumptionHistory: history,
      stockPolicy: { safetyStockQuantity: 50, reviewPeriodDays: 7 },
      supplierOffers: [
        makeStandardOffer({ supplierId: SUPPLIER_A_ID, supplierStatus: "INACTIVE" }),
        makeStandardOffer({
          supplierId: SUPPLIER_B_ID,
          medicineId: "00000000-0000-4000-8000-000000000999",
        }),
      ],
    });

    expect(result.status).toBe("SUPPLIER_UNAVAILABLE");
    expect(result.requiresHumanReview).toBe(true);
    expect(result.supplierSelection.status).toBe("UNAVAILABLE");
    expect(result.supplierSelection.supplierId).toBeNull();
    expect(result.supplierSelection.rejectedOffers).toHaveLength(2);
    expect(result.recommendation.supplierId).toBeNull();
    expect(result.costEstimate.estimatedCostMinor).toBeNull();
    expect(result.costEstimate.currency).toBeNull();
    expect(result.costEstimate.provenance).toBe("INCOMPLETE");
    // Still calculates residual need using fallback lead time (5d): target 170 - usable 40 = 130
    expect(result.orderSizing.residualPurchaseQuantity).toBe(130);
    expect(result.orderSizing.suggestedOrderQuantity).toBe(130);
    expect(result.recommendation.reasonCodes).toContain("NO_AVAILABLE_SUPPLIER");
    expect(result.recommendation.reasonCodes).toContain("SUPPLIER_COST_DATA_MISSING");
  });

  it("Scenario 10: Zero demand suppresses auto-ordering by default and flags review when below safety stock", () => {
    const zeroHistory = buildHistory("2026-11-22", [
      0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    ]);

    const suppressed = evaluateProcurementRecommendation({
      facilityId: FACILITY_ID,
      medicineId: MEDICINE_ID,
      asOf: AS_OF,
      usableAvailableQuantity: 20,
      consumptionHistory: zeroHistory,
      stockPolicy: { safetyStockQuantity: 50, reviewPeriodDays: 7 },
      supplierOffers: [makeStandardOffer()],
    });

    expect(suppressed.demand.isZeroDemand).toBe(true);
    expect(suppressed.demand.averageDailyUsage).toBe(0);
    expect(suppressed.orderSizing.residualPurchaseQuantity).toBe(30);
    expect(suppressed.orderSizing.orderSuppressed).toBe(true);
    expect(suppressed.orderSizing.suggestedOrderQuantity).toBe(0);
    expect(suppressed.requiresHumanReview).toBe(true);
    expect(suppressed.status).toBe("REVIEW_REQUIRED");
    expect(suppressed.recommendation.reasonCodes).toContain("ZERO_DEMAND_HISTORY");
    expect(suppressed.recommendation.reasonCodes).toContain(
      "SAFETY_STOCK_BELOW_THRESHOLD_WITH_ZERO_DEMAND",
    );

    // When allowOrderOnZeroDemand is explicitly enabled, restocks to configured safety stock
    const allowed = evaluateProcurementRecommendation({
      facilityId: FACILITY_ID,
      medicineId: MEDICINE_ID,
      asOf: AS_OF,
      usableAvailableQuantity: 20,
      consumptionHistory: zeroHistory,
      stockPolicy: { safetyStockQuantity: 50, reviewPeriodDays: 7 },
      supplierOffers: [makeStandardOffer({ minimumOrderQuantity: 20, packSize: 10 })],
      config: { allowOrderOnZeroDemand: true },
    });

    expect(allowed.orderSizing.orderSuppressed).toBe(false);
    expect(allowed.orderSizing.suggestedOrderQuantity).toBe(30);
    expect(allowed.status).toBe("ORDER_RECOMMENDED");
  });

  it("Scenario 11: Insufficient forecast history flags INSUFFICIENT_FORECAST_HISTORY and requires human review", () => {
    // Only 2 valid days (below default limitedHistoryDays = 3), with missing days excluded (not zero-filled)
    const sparseHistory = buildHistory("2026-12-01", [15, null, null, 25]);

    const result = evaluateProcurementRecommendation({
      facilityId: FACILITY_ID,
      medicineId: MEDICINE_ID,
      asOf: AS_OF,
      usableAvailableQuantity: 50,
      consumptionHistory: sparseHistory,
      stockPolicy: { safetyStockQuantity: 60, reviewPeriodDays: 7 },
      supplierOffers: [makeStandardOffer({ minimumOrderQuantity: 20, packSize: 10 })],
    });

    // ADU = (15 + 25) / 2 = 20 (missing days NOT treated as zero)
    // target = 20*5 + 20*7 + 60 = 300; projectedAtDelivery = 50 - 100 = -50; residual = 200 - (-50) = 250
    expect(result.demand.averageDailyUsage).toBe(20);
    expect(result.demand.validDaysCount).toBe(2);
    expect(result.demand.missingDaysCount).toBe(2);
    expect(result.demand.dataQuality).toBe("INSUFFICIENT");
    expect(result.demand.hasInsufficientHistory).toBe(true);
    expect(result.requiresHumanReview).toBe(true);
    expect(result.status).toBe("REVIEW_REQUIRED");
    expect(result.orderSizing.suggestedOrderQuantity).toBe(250);
    expect(result.deliveryProjection.willStockoutBeforeDelivery).toBe(true);
    expect(result.deliveryProjection.firstStockoutDayOffset).toBe(3);
    expect(result.recommendation.reasonCodes).toContain("INSUFFICIENT_FORECAST_HISTORY");
    expect(result.recommendation.reasonCodes).toContain("PROJECTED_STOCKOUT_BEFORE_DELIVERY");
  });

  it("Scenario 12: Derived safety stock, supplier selection strategy, determinism, and batch sorting", () => {
    const history = buildHistory("2026-11-22", [
      10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10,
    ]);

    const slowCheap = makeStandardOffer({
      supplierId: SUPPLIER_A_ID,
      leadTimeDays: 7,
      unitCostMinor: 1000,
      minimumOrderQuantity: 20,
      packSize: 10,
    });
    const fastPricier = makeStandardOffer({
      supplierId: SUPPLIER_B_ID,
      leadTimeDays: 3,
      unitCostMinor: 1400,
      minimumOrderQuantity: 20,
      packSize: 10,
    });

    const baseInput: ProcurementEngineInput = {
      facilityId: FACILITY_ID,
      medicineId: MEDICINE_ID,
      asOf: AS_OF,
      usableAvailableQuantity: 50,
      consumptionHistory: history,
      // No safetyStockQuantity => derived from defaultSafetyStockDays (5) * 10 = 50
      supplierOffers: [fastPricier, slowCheap],
    };

    const run1 = evaluateProcurementRecommendation(baseInput);
    const run2 = evaluateProcurementRecommendation(baseInput);
    expect(run1).toEqual(run2); // Strict determinism

    // Default LOWEST_COST picks slowCheap (SUPPLIER_A_ID)
    expect(run1.supplierSelection.supplierId).toBe(SUPPLIER_A_ID);
    expect(run1.safetyStock.source).toBe("DERIVED_FROM_DAYS");
    expect(run1.safetyStock.safetyStockQuantity).toBe(50);

    // FASTEST_LEAD_TIME picks fastPricier (SUPPLIER_B_ID)
    const fastest = evaluateProcurementRecommendation({
      ...baseInput,
      config: { supplierSelectionStrategy: "FASTEST_LEAD_TIME" },
    });
    expect(fastest.supplierSelection.supplierId).toBe(SUPPLIER_B_ID);
    expect(fastest.targetStock.leadTimeDays).toBe(3);

    // Batch evaluation sorts SUPPLIER_UNAVAILABLE -> ORDER_RECOMMENDED -> NO_ORDER_NEEDED
    const batch = evaluateProcurementBatch([
      { ...baseInput, usableAvailableQuantity: 500 }, // NO_ORDER_NEEDED
      { ...baseInput, supplierOffers: [] }, // SUPPLIER_UNAVAILABLE
      baseInput, // ORDER_RECOMMENDED
    ]);
    expect(batch.map((r) => r.status)).toEqual([
      "SUPPLIER_UNAVAILABLE",
      "ORDER_RECOMMENDED",
      "NO_ORDER_NEEDED",
    ]);
  });
});
