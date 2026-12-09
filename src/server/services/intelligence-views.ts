import "server-only";
import type {
  EmergencyAlertItem,
  EmergencyIntelligencePayload,
  ExpiryBatchItem,
  ExpiryIntelligencePayload,
  IntelligenceCalculation,
  IntelligenceQuery,
  ProductionStockoutDetail,
  StockoutRiskItem,
} from "@/contracts/intelligence";
import {
  addDaysIsoDate,
  normalizeConsumptionHistory,
  runForecastAndStockoutEngine,
} from "@/domain/forecasting";
import { comparePrioritisationResults } from "@/domain/emergency";
import {
  getIntelligenceCalculation,
  getIntelligenceSnapshot,
} from "./intelligence";
import type { ServiceContext } from "./context";

function stockoutItem(c: IntelligenceCalculation): StockoutRiskItem {
  const { forecast, inventory, policy, emergency } = c;
  const quality = forecast.dataQualityIndicator;
  const conditionStatus =
    inventory.usableAvailableQuantity === 0
      ? "ACTUAL_STOCKOUT"
      : forecast.forecast.dataQuality === "INSUFFICIENT"
        ? "INSUFFICIENT_DATA"
        : forecast.forecast.projectedStockoutAt
          ? "PREDICTED_STOCKOUT"
          : forecast.forecast.safetyStockBreachAt
            ? "SAFETY_STOCK_BREACH"
            : "HEALTHY";
  const futureArrivals = c.confirmedInbound
    .map((i) => i.expectedArrivalAt)
    .filter(
      (t): t is string =>
        t !== null && Date.parse(t) > Date.parse(forecast.asOf),
    )
    .sort();
  return {
    id: `${c.facility.id}:${c.medicine.id}`,
    effectiveCriticality: c.emergencyInput.criticalityConfig!.criticality,
    projectedDaysUntilStockout: forecast.predictedStockout.daysUntilStockout,
    facility: c.facility,
    medicine: c.medicine,
    inventory,
    safetyStockQuantity: policy.safetyStockQuantity,
    deliverySafetyBufferMinutes: policy.deliverySafetyBufferMinutes,
    forecast: forecast.forecast,
    averageDailyUsageDisplay:
      quality.dataQuality === "INSUFFICIENT" ||
      forecast.forecast.averageDailyUsage <= 0
        ? null
        : forecast.forecast.averageDailyUsage,
    riskLevel:
      emergency.eligibilityAndSafety.urgencyTier === "CRITICAL_IMMINENT"
        ? "CRITICAL"
        : emergency.eligibilityAndSafety.urgencyTier,
    conditionStatus,
    dataCoverage: {
      observedDays: quality.validDaysCount,
      totalWindowDays: Math.max(
        quality.expectedHistoryDays,
        quality.validDaysCount + quality.missingDaysCount,
      ),
      missingDays: quality.missingDaysCount,
      summary: `${quality.validDaysCount} observed days. Demand quality ${quality.dataQuality}.`,
    },
    confirmedInboundSupply: c.confirmedInbound,
    confirmedInboundTotal: c.confirmedInbound.reduce(
      (s, i) => s + i.quantityRemaining,
      0,
    ),
    nextConfirmedArrivalAt: futureArrivals[0] ?? null,
    unconfirmedSupply: c.unconfirmedInbound,
    deliveryDeadlineAt: c.emergencyInput.requiredDeliveryDeadlineAt as
      string | null,
    recommendedMitigation:
      quality.dataQuality === "INSUFFICIENT"
        ? "COLLECT_DATA"
        : conditionStatus === "HEALTHY"
          ? "MONITOR"
          : "REDISTRIBUTE",
    asOf: forecast.asOf,
    provenance: "ESTIMATED",
    isMockFixture: false,
    aiAdvisoryNarrative: `Deterministic estimate from persisted synthetic records. Recorded usable stock is ${inventory.usableAvailableQuantity} ${c.medicine.unitOfMeasure}, with configured safety stock ${policy.safetyStockQuantity}. ${c.uncertaintyFlags.join(". ")}. Operational review is required before action.`,
  };
}

export async function listStockoutIntelligence(
  ctx: ServiceContext,
  query: IntelligenceQuery,
) {
  const snapshot = await getIntelligenceSnapshot(ctx, query);
  const data = snapshot.calculations
    .map((c) => ({ ...c.forecast.forecast, ...stockoutItem(c) }))
    .filter((i) => !query.priority || i.riskLevel === query.priority);
  return { data, asOf: snapshot.asOf, unavailable: snapshot.unavailable };
}

export async function stockoutIntelligenceDetail(
  ctx: ServiceContext,
  facilityId: string,
  medicineId: string,
  horizonDays?: number,
): Promise<ProductionStockoutDetail> {
  const c = await getIntelligenceCalculation(
    ctx,
    facilityId,
    medicineId,
    horizonDays,
  );
  const insufficient = c.forecast.forecast.dataQuality === "INSUFFICIENT";
  const alternate = runForecastAndStockoutEngine({
    ...c.forecastInput,
    config: { ...c.forecastInput.config, method: "EXPONENTIAL_SMOOTHING" },
  });
  const localDate = c.expiry.summary.asOfFacilityDate;
  const observations = new Map(
    normalizeConsumptionHistory(
      c.forecastInput.consumptionHistory,
      localDate,
    ).validObservations.map((p) => [p.date, p.quantityConsumed]),
  );
  return {
    ...stockoutItem(c),
    calculation: c,
    historicalConsumption: Array.from({ length: 90 }, (_, i) => {
      const date = addDaysIsoDate(localDate, i - 90);
      const quantity = observations.get(date) ?? null;
      return {
        date,
        dayOffset: i - 90,
        quantity,
        observed: quantity !== null,
        source: "PERSISTED_SYNTHETIC_CONSUMPTION",
        confidence: null,
      };
    }),
    forecastSeries: c.forecast.forecastDemand.dailyDemand.map((p, i) => ({
      date: p.date,
      dayOffset: p.dayOffset,
      rollingAverageDemand: insufficient ? null : p.expectedDemand,
      exponentialSmoothingDemand: insufficient
        ? null
        : alternate.forecastDemand.dailyDemand[i].expectedDemand,
      activeForecastDemand: insufficient ? null : p.expectedDemand,
    })),
    projectedInventorySeries: c.forecast.dailyProjection.dailyProjections.map(
      (p) => ({
        date: p.date,
        dayOffset: p.dayOffset,
        projectedUsableStock: insufficient ? null : p.closingStock,
        confirmedIncomingUnits: p.confirmedIncomingQuantity,
        incomingReferences: p.confirmedIncomingReferenceIds,
        safetyStockThreshold: c.policy.safetyStockQuantity,
        forecastedDemand: insufficient ? null : p.forecastDemand,
        isSafetyBreach: p.isSafetyStockBreached,
        isStockoutDay: p.isStockout,
      }),
    ),
    methodVariants: {
      ROLLING_AVERAGE: {
        method: "ROLLING_AVERAGE",
        label: "Rolling average",
        lookbackDays: c.forecast.rollingAverage.requestedWindowDays,
        averageDailyUsage: insufficient
          ? null
          : c.forecast.forecast.averageDailyUsage,
        daysOfSupply: c.forecast.forecast.daysOfSupply,
        projectedStockoutAt: c.forecast.forecast.projectedStockoutAt,
        safetyStockBreachAt: c.forecast.forecast.safetyStockBreachAt,
        assumptions: c.forecast.forecast.assumptions,
        reasonCodes: c.forecast.forecast.reasonCodes,
      },
      EXPONENTIAL_SMOOTHING: {
        method: "EXPONENTIAL_SMOOTHING",
        label: "Exponential smoothing",
        lookbackDays: alternate.exponentialSmoothing.sampleSize,
        alpha: alternate.exponentialSmoothing.alpha,
        averageDailyUsage: insufficient
          ? null
          : alternate.forecast.averageDailyUsage,
        daysOfSupply: alternate.forecast.daysOfSupply,
        projectedStockoutAt: alternate.forecast.projectedStockoutAt,
        safetyStockBreachAt: alternate.forecast.safetyStockBreachAt,
        assumptions: alternate.forecast.assumptions,
        reasonCodes: alternate.forecast.reasonCodes,
      },
    },
  };
}

function expiryItems(c: IntelligenceCalculation): ExpiryBatchItem[] {
  const byId = new Map(c.forecastInput.batches!.map((b) => [b.batchId, b]));
  const limited = c.forecast.forecast.dataQuality === "INSUFFICIENT";
  return c.expiry.allBatches.map((p) => ({
    batchId: p.batchId,
    batchNumber: p.batchNumber,
    facilityId: c.facility.id,
    facilityCode: c.facility.code,
    facilityName: c.facility.name,
    facilityTimezone: c.facility.timezone!,
    medicineId: c.medicine.id,
    canonicalCode: c.medicine.canonicalCode,
    medicineDisplayName: c.medicine.displayName,
    strength: c.medicine.strength,
    dosageForm: c.medicine.dosageForm,
    unitOfMeasure: c.medicine.unitOfMeasure,
    criticality: c.emergencyInput.criticalityConfig!.criticality,
    storageRequirements: c.medicine.storageRequirements,
    expiryDate: p.expiryDate,
    receivedAt: byId.get(p.batchId)?.receivedAt ?? "",
    daysUntilExpiry: p.daysUntilExpiry,
    expiryWindow:
      p.daysUntilExpiry < 0
        ? "EXPIRED"
        : p.daysUntilExpiry <= 7
          ? "7D"
          : p.daysUntilExpiry <= 15
            ? "15D"
            : p.daysUntilExpiry <= 30
              ? "30D"
              : p.daysUntilExpiry <= 60
                ? "60D"
                : "BEYOND_60D",
    qualityStatus: p.qualityStatus,
    physicalQuantity: p.physicalQuantity,
    reservedQuantity: p.reservedQuantity,
    quarantinedQuantity: p.quarantinedQuantity,
    expiredQuantity: p.expiredQuantity,
    usableAvailableQuantity: p.usableQuantity,
    fefoOrder: p.fefoRank,
    fefoEligibilityStatus: p.isExpired
      ? "EXPIRED"
      : p.isEligible
        ? "ELIGIBLE"
        : p.quarantinedQuantity > 0
          ? "QUARANTINED"
          : p.qualityStatus !== "RELEASED"
            ? "PENDING_QC"
            : "DEPLETED",
    fefoViolationFlag: false,
    fefoViolationReason:
      "Issue-allocation history is unavailable for FEFO compliance auditing.",
    averageDailyUsage: limited ? null : c.forecast.forecast.averageDailyUsage,
    dataQuality: c.forecast.forecast.dataQuality,
    projectedConsumedBeforeExpiry:
      limited && p.isEligible ? null : p.projectedConsumedQuantity,
    potentiallyUnusedQuantity:
      limited && p.isEligible ? null : p.potentiallyUnusedQuantity,
    unitCostMinor: null,
    estimatedWastageCostMinor: null,
    currency: "INR",
    costProvenance: "INCOMPLETE",
    shelfLifePolicyMissing: c.policy.minRemainingShelfLifeDays === null,
    potentialRecipients: [],
    recommendedAction: p.isExpired
      ? "QUARANTINE_OR_WRITE_OFF"
      : c.policy.minRemainingShelfLifeDays === null
        ? "HUMAN_REVIEW_POLICY"
        : p.potentiallyUnusedQuantity > 0
          ? "PRIORITIZE_FEFO"
          : "MONITOR",
    assumptions: [
      ...c.expiry.assumptions,
      "Batch valuation and donor-recipient transport eligibility are unavailable. No transfer quantity is recommended.",
    ],
    reasonCodes: [
      ...p.explanations.map((e) => e.code),
      ...c.uncertaintyFlags,
      "BATCH_COST_UNAVAILABLE",
      "FEFO_COMPLIANCE_AUDIT_UNAVAILABLE",
      "RECIPIENT_MATCHING_UNAVAILABLE",
    ],
  }));
}

export async function listExpiryIntelligence(
  ctx: ServiceContext,
  query: IntelligenceQuery,
): Promise<ExpiryIntelligencePayload> {
  const snapshot = await getIntelligenceSnapshot(ctx, query);
  const allBatches = snapshot.calculations.flatMap(expiryItems);
  const batches = allBatches.filter(
    (b) =>
      query.withinDays === undefined || b.daysUntilExpiry <= query.withinDays,
  );
  return {
    asOf: snapshot.asOf,
    currency: "INR",
    batches,
    dataSource: "api",
    unavailable: snapshot.unavailable,
    endpointStatusNote: `Calculated from persisted synthetic inventory. ${snapshot.unavailable.length} facility-medicine pairs unavailable. Batch valuation and recipient matching are unavailable.`,
    hasMissingConsumptionFallback: batches.some(
      (b) => b.dataQuality !== "SUFFICIENT",
    ),
    horizonSummaries: ([7, 15, 30, 60] as const).map((withinDays) => {
      const matching = allBatches.filter(
        (b) => b.daysUntilExpiry >= 0 && b.daysUntilExpiry <= withinDays,
      );
      return {
        withinDays,
        batchCount: matching.length,
        usableUnits: matching.reduce(
          (s, b) => s + b.usableAvailableQuantity,
          0,
        ),
        potentiallyUnusedUnits: matching.some(
          (b) => b.potentiallyUnusedQuantity === null,
        )
          ? null
          : matching.reduce(
              (s, b) => s + (b.potentiallyUnusedQuantity ?? 0),
              0,
            ),
        estimatedWastageCostMinor: null,
        currency: "INR",
      };
    }),
  };
}

function emergencyItem(c: IntelligenceCalculation): EmergencyAlertItem {
  const e = c.emergency;
  const limited = c.forecast.forecast.dataQuality === "INSUFFICIENT";
  return {
    id: `${c.facility.id}:${c.medicine.id}`,
    facilityId: c.facility.id,
    facilityCode: c.facility.code,
    facilityName: c.facility.name,
    medicineId: c.medicine.id,
    canonicalCode: c.medicine.canonicalCode,
    medicineDisplayName: c.medicine.displayName,
    strength: c.medicine.strength,
    dosageForm: c.medicine.dosageForm,
    unitOfMeasure: c.medicine.unitOfMeasure,
    storageRequirements: c.medicine.storageRequirements,
    usableAvailableQuantity: c.inventory.usableAvailableQuantity,
    safetyStockQuantity: c.policy.safetyStockQuantity,
    confirmedInboundQuantity: c.confirmedInbound.reduce(
      (s, i) => s + i.quantityRemaining,
      0,
    ),
    openProposedQuantity: c.unconfirmedInbound
      .filter((i) => i.sourceType === "TRANSFER")
      .reduce((s, i) => s + i.quantity, 0),
    recipientNeedAtArrival: null,
    averageDailyUsage: limited ? null : c.forecast.forecast.averageDailyUsage,
    baselineDailyUsage:
      e.demandSurge.level === "INSUFFICIENT_BASELINE"
        ? null
        : c.emergencyInput.demandSurge.baselineDailyUsage,
    forecastMethod: c.forecast.forecast.method,
    dataQuality: c.forecast.forecast.dataQuality,
    stockoutEtaAt: c.forecast.forecast.projectedStockoutAt,
    daysOfSupply: e.stockoutUrgency.effectiveDaysOfSupply,
    hoursToStockout: e.stockoutUrgency.effectiveStockoutHours,
    safetyStockBreachAt: c.forecast.forecast.safetyStockBreachAt,
    medicineCriticality: c.emergencyInput.criticalityConfig!.criticality,
    criticalitySource: "CONFIGURED_POLICY",
    criticalityClassificationLabel: `Persisted ${c.emergencyInput.criticalityConfig!.configuredBy}`,
    demandSurgeRatio: e.demandSurge.surgeRatio,
    demandSurgeClassification:
      e.demandSurge.level === "INSUFFICIENT_BASELINE"
        ? "INSUFFICIENT_HISTORY"
        : e.demandSurge.level === "EXTREME_SURGE"
          ? "CRITICAL_SURGE"
          : e.demandSurge.level === "NONE"
            ? "STABLE"
            : "ELEVATED_SURGE",
    serviceDependencyScore: c.policy.serviceDependencyScore,
    serviceDisruptionRisk:
      e.serviceDisruptionRisk.level === "CRITICAL" ||
      e.serviceDisruptionRisk.level === "HIGH"
        ? "HIGH_DISRUPTION_RISK"
        : e.serviceDisruptionRisk.level === "MODERATE"
          ? "MODERATE_DISRUPTION_RISK"
          : "LOW_DISRUPTION_RISK",
    serviceDisruptionLabel: `Estimated ${e.serviceDisruptionRisk.level.toLowerCase()} service continuity risk. Substitute availability is unrecorded, so no mitigation is credited.`,
    deliverySafetyBufferMinutes: c.policy.deliverySafetyBufferMinutes,
    deliveryDeadlineAt: c.emergencyInput.requiredDeliveryDeadlineAt as
      string | null,
    minutesUntilDeadline:
      e.stockoutUrgency.deliveryDeadlineHours === null
        ? null
        : e.stockoutUrgency.deliveryDeadlineHours * 60,
    urgencyTier: e.eligibilityAndSafety.urgencyTier,
    urgencyClassificationSource: "DETERMINISTIC_ESTIMATE",
    urgencyScore: e.priorityScore.totalScore,
    scoreFactors: e.priorityScore.breakdown.map((f) => ({
      key: f.factor,
      label: f.factor,
      rawValueDisplay: String(f.rawScore),
      normalizedValue: f.rawScore,
      weight: f.weight,
      weightedContribution: f.weightedContribution,
      dataStatus: limited ? "MISSING" : "CONFIGURED",
      provenance: "ESTIMATED",
      explanation:
        "Contribution from the authoritative emergency engine using persisted synthetic inputs and explicit configuration. Review the accompanying uncertainty flags.",
    })),
    recommendedResponse: {
      actionType: "HUMAN_REVIEW_REQUIRED",
      headline: "Review calculated operational risk",
      detail:
        "Verify inventory and demand before action. Donor eligibility, arrival need and transport feasibility are unavailable in this intelligence response.",
      primaryHref: `/intelligence/stockouts?facilityId=${c.facility.id}&medicineId=${c.medicine.id}`,
      primaryLabel: "Review forecast",
    },
    donorCandidates: [],
    reasonCodes: e.reasonCodes.map((r) => r.code),
    uncertaintyFlags: [
      ...c.uncertaintyFlags,
      ...e.escalationFlags.map((f) => f.code),
      "DONOR_ELIGIBILITY_AND_ARRIVAL_NEED_UNAVAILABLE",
    ],
    assumptions: c.forecast.forecast.assumptions,
    clinicalDisclaimer:
      "Estimated operational priority from persisted synthetic data. No clinical patient outcomes are inferred.",
  };
}

export async function listEmergencyIntelligence(
  ctx: ServiceContext,
  query: IntelligenceQuery,
): Promise<EmergencyIntelligencePayload> {
  const snapshot = await getIntelligenceSnapshot(ctx, query);
  const alerts = [...snapshot.calculations]
    .sort((a, b) => comparePrioritisationResults(a.emergency, b.emergency))
    .map((c, index) => ({ ...emergencyItem(c), priorityRank: index + 1 }))
    .filter((a) => !query.priority || a.urgencyTier === query.priority);
  return {
    asOf: snapshot.asOf,
    currency: "INR",
    alerts,
    routingHealth: "UNAVAILABLE",
    dataSource: "api",
    unavailable: snapshot.unavailable,
    endpointStatusNote: `Calculated from persisted synthetic records. ${snapshot.unavailable.length} facility-medicine pairs unavailable. Donor matching and routing are unavailable.`,
  };
}
