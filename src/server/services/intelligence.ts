import "server-only";
import { z } from "zod";
import type { InventoryPositionDTO } from "@/contracts/dto";
import {
  intelligenceQuerySchema,
  recalculateIntelligenceSchema,
  type IntelligenceCalculation,
  type IntelligenceQuery,
  type IntelligenceSnapshot,
} from "@/contracts/intelligence";
import {
  addDaysIsoDate,
  calculateAverageDailyUsage,
  calculateSampleStdDev,
  MIN_SURGE_BASELINE_DAYS,
  normalizeConsumptionHistory,
  runForecastAndStockoutEngine,
  type ForecastEngineInput,
} from "@/domain/forecasting";
import { analyzeExpiryIntelligence } from "@/domain/expiry";
import {
  evaluateEmergencyPriority,
  type EmergencyPrioritisationInput,
} from "@/domain/emergency";
import { requireScope } from "@/server/permissions/policy";
import { batchDTO, facilityDTO, medicineDTO } from "./dto";
import { getConfirmedInboundRemaining } from "./inbound";
import {
  dateOnly,
  exists,
  facilityDate,
  fail,
  readSnapshot,
  scopeFilter,
  type ServiceContext,
  type Tx,
} from "./context";

function groupByPair<T extends { facilityId: string; medicineId: string }>(
  rows: T[],
) {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const key = `${row.facilityId}:${row.medicineId}`;
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  return groups;
}

type Selection = z.infer<typeof recalculateIntelligenceSchema>;

/** All inventory, history, policy and inbound inputs share one repeatable-read snapshot. */
export async function getIntelligenceSnapshot(
  ctx: ServiceContext,
  query: IntelligenceQuery = {},
  selection: Selection = {},
  internal: { tx?: Tx; networkSummary?: boolean; facilityIds?: string[] } = {},
): Promise<IntelligenceSnapshot> {
  query = intelligenceQuerySchema.parse(query);
  selection = recalculateIntelligenceSchema.parse(selection);
  if (query.facilityId) requireScope(ctx.actor, query.facilityId);
  for (const id of selection.facilityIds ?? []) requireScope(ctx.actor, id);
  const now = ctx.clock.now();
  const asOf = now.toISOString();
  const load = async (tx: Tx) => {
    const [facilities, medicines] = await Promise.all([
      tx.facility.findMany({
        where: {
          id: selection.facilityIds
            ? { in: selection.facilityIds }
            : internal.facilityIds
              ? { in: internal.facilityIds }
              : internal.networkSummary
                ? undefined
                : scopeFilter(ctx, query.facilityId),
        },
        orderBy: { id: "asc" },
      }),
      tx.medicine.findMany({
        where: {
          id: selection.medicineIds
            ? { in: selection.medicineIds }
            : query.medicineId,
        },
        orderBy: { id: "asc" },
      }),
    ]);
    if (query.facilityId) exists(facilities[0] ?? null);
    if (query.medicineId) exists(medicines[0] ?? null);
    const facilityIds = facilities.map((f) => f.id);
    const medicineIds = medicines.map((m) => m.id);
    const result: IntelligenceSnapshot = {
      asOf,
      calculations: [],
      unavailable: [],
    };
    if (!facilityIds.length || !medicineIds.length) return result;
    const where = {
      facilityId: { in: facilityIds },
      medicineId: { in: medicineIds },
    };
    const historyStart = new Date(
      `${addDaysIsoDate(dateOnly(now), -91)}T00:00:00.000Z`,
    );
    const [batches, policies, history, inbound] = await Promise.all([
      tx.medicineBatch.findMany({
        where,
        orderBy: [{ expiryDate: "asc" }, { receivedAt: "asc" }, { id: "asc" }],
      }),
      tx.stockPolicy.findMany({ where }),
      tx.consumptionRecord.findMany({
        where: { ...where, consumedOn: { gte: historyStart } },
        orderBy: [{ consumedOn: "asc" }, { id: "asc" }],
      }),
      getConfirmedInboundRemaining(tx, facilityIds, query.medicineId),
    ]);
    const facilityById = new Map(facilities.map((f) => [f.id, f]));
    const medicineById = new Map(medicines.map((m) => [m.id, m]));
    const batchesByPair = groupByPair(batches);
    const historyByPair = groupByPair(history);
    const confirmedByPair = groupByPair(inbound.confirmed);
    const unconfirmedByPair = groupByPair(inbound.unconfirmed);
    const incompleteByPair = groupByPair(inbound.incomplete);
    const policyByPair = new Map(
      policies.map((p) => [`${p.facilityId}:${p.medicineId}`, p]),
    );
    const pairs = new Map<string, { facilityId: string; medicineId: string }>();
    for (const row of [
      ...batches,
      ...policies,
      ...history,
      ...inbound.confirmed,
      ...inbound.unconfirmed,
      ...inbound.incomplete,
    ]) {
      if (medicineById.has(row.medicineId))
        pairs.set(`${row.facilityId}:${row.medicineId}`, {
          facilityId: row.facilityId,
          medicineId: row.medicineId,
        });
    }
    if (query.facilityId && query.medicineId)
      pairs.set(`${query.facilityId}:${query.medicineId}`, {
        facilityId: query.facilityId,
        medicineId: query.medicineId,
      });

    for (const [key, pair] of [...pairs].sort(([a], [b]) =>
      a.localeCompare(b),
    )) {
      const facility = exists(facilityById.get(pair.facilityId) ?? null);
      const medicine = exists(medicineById.get(pair.medicineId) ?? null);
      const policy = policyByPair.get(key);
      const configurationErrors = [
        ...(!policy ? ["STOCK_POLICY_MISSING"] : []),
        ...(facility.status !== "ACTIVE" ? ["FACILITY_INACTIVE"] : []),
        ...(!medicine.active ? ["MEDICINE_INACTIVE"] : []),
      ];
      if (!policy || configurationErrors.length) {
        result.unavailable.push({ ...pair, reasonCodes: configurationErrors });
        continue;
      }
      const localDate = facilityDate(now, facility.timezone);
      const pairBatches = batchesByPair.get(key) ?? [];
      const batchDTOs = pairBatches.map((b) =>
        batchDTO(b, facility.timezone, now),
      );
      const confirmed = confirmedByPair.get(key) ?? [];
      const unconfirmed = unconfirmedByPair.get(key) ?? [];
      const inventory: InventoryPositionDTO = {
        ...pair,
        asOf,
        physicalQuantity: 0,
        reservedQuantity: 0,
        quarantinedQuantity: 0,
        expiredQuantity: 0,
        usableAvailableQuantity: 0,
        inTransitInboundQuantity: confirmed
          .filter((i) => i.sourceType === "TRANSFER" && i.status !== "RESERVED")
          .reduce((s, i) => s + i.quantityRemaining, 0),
      };
      for (const batch of batchDTOs) {
        for (const bucket of [
          "physicalQuantity",
          "reservedQuantity",
          "quarantinedQuantity",
          "expiredQuantity",
          "usableAvailableQuantity",
        ] as const)
          inventory[bucket] += batch[bucket];
      }
      const localHistoryStart = addDaysIsoDate(localDate, -90);
      const consumptionHistory = (historyByPair.get(key) ?? [])
        .filter((r) => dateOnly(r.consumedOn) >= localHistoryStart)
        .map((r) => ({
          date: dateOnly(r.consumedOn),
          quantityConsumed: r.quantity,
          provenance: "SIMULATED" as const,
        }));
      const forecastInput: ForecastEngineInput = {
        ...pair,
        asOf,
        facilityTimezone: facility.timezone,
        inventoryPosition: inventory,
        batches: pairBatches.map((b, i) => ({
          batchId: b.id,
          batchNumber: b.batchNumber,
          expiryDate: dateOnly(b.expiryDate),
          receivedAt: b.receivedAt.toISOString(),
          qualityStatus: b.qualityStatus,
          usableQuantity: batchDTOs[i].usableAvailableQuantity,
        })),
        consumptionHistory,
        incomingSupplies: confirmed
          .filter((i) => i.expectedArrivalAt !== null)
          .map((i) => ({
            referenceId: i.id,
            sourceType: i.sourceType,
            quantity: i.quantityRemaining,
            expectedArrivalAt: i.expectedArrivalAt!,
            expiryDate: i.expiryDate,
            isConfirmed: true,
            provenance: "SIMULATED",
          })),
        config: {
          horizonDays: query.horizonDays ?? policy.forecastHorizonDays,
          safetyStockQuantity: policy.safetyStockQuantity,
        },
      };
      const forecast = runForecastAndStockoutEngine(forecastInput);
      const expiry = analyzeExpiryIntelligence({
        asOfFacilityDate: localDate,
        batches: pairBatches.map((b, i) => ({
          ...batchDTOs[i],
          receivedAt: b.receivedAt.toISOString(),
          storageRequirements: medicine.storageRequirements,
          provenance: "SIMULATED",
        })),
        dailyConsumptionRate: forecast.forecastDemand.exactForecastDailyDemand,
        forecastDataQuality: forecast.forecast.dataQuality,
        forecastAssumptions: forecast.forecast.assumptions,
      });
      const observed = normalizeConsumptionHistory(
        consumptionHistory,
        localDate,
      ).validObservations;
      const baseline = observed.slice(0, -7);
      const hasBaseline = baseline.length >= MIN_SURGE_BASELINE_DAYS;
      const predictedAt = forecast.forecast.projectedStockoutAt;
      const deadline = predictedAt
        ? new Date(
            Date.parse(predictedAt) -
              policy.deliverySafetyBufferMinutes * 60_000,
          ).toISOString()
        : null;
      const emergencyInput: EmergencyPrioritisationInput = {
        ...pair,
        itemId: key,
        asOf,
        predictedStockoutAt: predictedAt,
        predictedStockoutIncludesConfirmedReplenishment: true,
        forecastDataQuality: forecast.forecast.dataQuality,
        stockoutPredictionProvenance: "ESTIMATED",
        criticalityConfig: {
          criticality:
            policy.criticalityOverride ?? medicine.configuredCriticality,
          isFacilityOverride: policy.criticalityOverride !== null,
          configuredBy: policy.criticalityOverride
            ? "StockPolicy.criticalityOverride"
            : "Medicine.configuredCriticality",
          provenance: "SIMULATED",
        },
        demandSurge: {
          baselineDailyUsage: hasBaseline
            ? calculateAverageDailyUsage(baseline).averageDailyUsage
            : 0,
          recentDailyUsage: forecast.rollingAverage.exactRollingAverage,
          baselineStdDev: hasBaseline
            ? (calculateSampleStdDev(baseline.map((r) => r.quantityConsumed)) ??
              undefined)
            : undefined,
          provenance: "SIMULATED",
        },
        facilityServiceDependency: {
          serviceDependencyScore: policy.serviceDependencyScore,
          hasTherapeuticSubstitute: false,
          provenance: "SIMULATED",
        },
        projectedAvailableStock: inventory.usableAvailableQuantity,
        stockProvenance: "SIMULATED",
        safetyStockQuantity: policy.safetyStockQuantity,
        expectedReplenishment: confirmed.map((i) => ({
          referenceId: i.id,
          sourceType: i.sourceType,
          status: i.status,
          remainingQuantity: i.quantityRemaining,
          expectedArrivalAt: i.expectedArrivalAt,
          provenance: "SIMULATED",
        })),
        requiredDeliveryDeadlineAt: deadline,
        deliverySafetyBufferMinutes: policy.deliverySafetyBufferMinutes,
        deadlineProvenance: "ESTIMATED",
      };
      const uncertaintyFlags = [
        ...forecast.forecast.reasonCodes,
        ...confirmed
          .filter((i) => !i.expectedArrivalAt)
          .map(() => "CONFIRMED_INBOUND_ETA_MISSING"),
        ...confirmed
          .filter((i) => !i.expiryDate)
          .map(() => "INBOUND_BATCH_EXPIRY_UNKNOWN"),
        ...unconfirmed.map(() => "UNCONFIRMED_INBOUND_EXCLUDED"),
        ...(incompleteByPair.get(key) ?? []).map((i) => i.code),
        "THERAPEUTIC_SUBSTITUTE_UNRECORDED_NO_MITIGATION",
      ];
      result.calculations.push({
        facility: facilityDTO(facility),
        medicine: medicineDTO(medicine),
        inventory,
        batches: batchDTOs,
        policy: {
          criticalityOverride: policy.criticalityOverride,
          safetyStockQuantity: policy.safetyStockQuantity,
          reviewPeriodDays: policy.reviewPeriodDays,
          forecastHorizonDays: policy.forecastHorizonDays,
          donorReviewPeriodDays: policy.donorReviewPeriodDays,
          minRemainingShelfLifeDays: policy.minRemainingShelfLifeDays,
          deliverySafetyBufferMinutes: policy.deliverySafetyBufferMinutes,
          serviceDependencyScore: policy.serviceDependencyScore,
        },
        forecastInput,
        forecast,
        expiry,
        emergencyInput,
        emergency: evaluateEmergencyPriority(emergencyInput),
        confirmedInbound: confirmed,
        unconfirmedInbound: unconfirmed,
        uncertaintyFlags: [...new Set(uncertaintyFlags)],
      });
    }
    return result;
  };
  return internal.tx ? load(internal.tx) : readSnapshot(ctx, load);
}

export async function getIntelligenceCalculation(
  ctx: ServiceContext,
  facilityId: string,
  medicineId: string,
  horizonDays?: number,
): Promise<IntelligenceCalculation> {
  const snapshot = await getIntelligenceSnapshot(ctx, {
    facilityId,
    medicineId,
    horizonDays,
  });
  if (snapshot.unavailable.length)
    fail(
      422,
      "INTELLIGENCE_UNAVAILABLE",
      snapshot.unavailable[0].reasonCodes.join(", "),
    );
  return exists(snapshot.calculations[0] ?? null);
}

export async function recalculateIntelligence(
  ctx: ServiceContext,
  body: unknown,
) {
  if (
    !ctx.actor.roles.some(
      (r) => r === "PLATFORM_ADMIN" || r === "FACILITY_MANAGER",
    )
  )
    fail(
      403,
      "FORBIDDEN",
      "Recalculation requires a facility manager or platform administrator.",
    );
  const selection = recalculateIntelligenceSchema.parse(body);
  const snapshot = await getIntelligenceSnapshot(ctx, {}, selection);
  return {
    jobStatus: "COMPLETED",
    calculatedAt: snapshot.asOf,
    calculatedCount: snapshot.calculations.length,
    unavailable: snapshot.unavailable,
  };
}
