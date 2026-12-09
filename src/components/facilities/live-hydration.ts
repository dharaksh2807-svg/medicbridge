import type { DashboardDatasetSnapshot } from "@/components/dashboard/types";
import {
  fetchExpiryIntelligence,
} from "@/components/intelligence/api-client";
import { fetchStockoutRisks } from "@/components/intelligence/stockout/api-client";
import {
  fetchFacilityInventory,
  fetchMedicines,
} from "@/components/inventory/api-client";
import { fetchTransfers } from "@/components/transfers/api-client";
import type { MedicineDTO } from "@/contracts/dto";
import type { ExpiryBatchItem, StockoutRiskItem } from "@/contracts/intelligence";
import type {
  FacilityDirectoryRecord,
  FacilityDTO,
  FacilityExpiryAlert,
  FacilityMedicineStockRow,
  FacilityOperationalDetail,
  FacilityShortageAlert,
  FacilityTransferRow,
  LedgerEntryDTO,
  PrincipalViewScope,
} from "./types";

export interface DirectoryLiveMetricsMap {
  byFacilityId: Record<
    string,
    DashboardDatasetSnapshot["facilityHealth"][number]
  >;
}

export async function fetchExecutiveDirectoryHealth(
  facilityId?: string | null,
): Promise<DirectoryLiveMetricsMap | null> {
  try {
    const query = new URLSearchParams({
      horizonDays: "14",
      criticality: "ALL",
    });
    if (facilityId) query.set("facilityId", facilityId);
    const response = await fetch(`/api/v1/dashboard/executive?${query}`, {
      cache: "no-store",
    });
    if (!response.ok) return null;
    const json = (await response.json()) as {
      data?: DashboardDatasetSnapshot;
    };
    const healthList = json?.data?.facilityHealth;
    if (!Array.isArray(healthList)) return null;
    const byFacilityId: DirectoryLiveMetricsMap["byFacilityId"] = {};
    for (const row of healthList) {
      if (row?.facility?.id) {
        byFacilityId[row.facility.id] = row;
      }
    }
    return { byFacilityId };
  } catch {
    return null;
  }
}

export function buildDirectoryRecordFromMetadata(
  facility: FacilityDTO,
  scope: PrincipalViewScope,
  metricsState: "loading" | "unavailable" | "restricted" = "loading",
): FacilityDirectoryRecord {
  const isInUserScope =
    scope.globalScope || scope.facilityIds.includes(facility.id);
  return {
    facility,
    region: facility.address ?? "Region unrecorded",
    timezone: facility.timezone ?? "UTC",
    healthStatus: "HEALTHY",
    healthScore: -1,
    storageUtilizationPct: -1,
    stockedMedicineCount: 0,
    totalPhysicalUnits: 0,
    totalUsableUnits: 0,
    criticalShortageCount: 0,
    highShortageCount: 0,
    expiringBatchCount: 0,
    expiredBatchCount: 0,
    surplusSkuCount: 0,
    surplusTotalUnits: 0,
    pendingIncomingCount: 0,
    pendingOutgoingCount: 0,
    minDaysOfSupply: null,
    hasColdChain: facility.storageCapabilities.some((cap) =>
      cap.toUpperCase().includes("COLD"),
    ),
    isInUserScope,
    corridors: [],
    metricsState: isInUserScope ? metricsState : "restricted",
    surplusMetricsAvailable: false,
  };
}

export async function fetchFacilityLedgerFromApi(facilityId: string): Promise<{
  entries: LedgerEntryDTO[] | null;
  live: boolean;
  forbidden: boolean;
}> {
  try {
    const response = await fetch(
      `/api/v1/facilities/${encodeURIComponent(facilityId)}/ledger?page=1&pageSize=10`,
      { cache: "no-store" },
    );
    if (response.status === 403 || response.status === 401) {
      return { entries: null, live: true, forbidden: true };
    }
    if (!response.ok) {
      return { entries: null, live: false, forbidden: false };
    }
    const payload = (await response.json()) as { data?: LedgerEntryDTO[] };
    return {
      entries: Array.isArray(payload.data) ? payload.data : [],
      live: true,
      forbidden: false,
    };
  } catch {
    return { entries: null, live: false, forbidden: false };
  }
}

export async function fetchLiveFacilitiesDirectoryFromApi(): Promise<{
  facilities: FacilityDTO[];
  live: boolean;
  error?: string;
}> {
  try {
    const response = await fetch("/api/v1/facilities?page=1&pageSize=100", {
      cache: "no-store",
    });
    if (!response.ok) {
      return {
        facilities: [],
        live: false,
        error: `Facilities directory returned HTTP ${response.status}.`,
      };
    }
    const payload = (await response.json()) as { data?: FacilityDTO[] };
    if (Array.isArray(payload.data)) {
      return { facilities: payload.data, live: true };
    }
    return {
      facilities: [],
      live: false,
      error: "Facilities directory returned a malformed response.",
    };
  } catch {
    return {
      facilities: [],
      live: false,
      error: "Unable to reach the facilities directory service.",
    };
  }
}

export function applyLiveHealthToRecord(
  base: FacilityDirectoryRecord,
  liveRow: DashboardDatasetSnapshot["facilityHealth"][number] | undefined,
): FacilityDirectoryRecord {
  if (!base.isInUserScope) {
    return {
      ...base,
      metricsState: "restricted",
      surplusMetricsAvailable: false,
    };
  }
  if (!liveRow) return base;
  return {
    ...base,
    healthStatus: liveRow.healthStatus,
    healthScore: liveRow.healthScore ?? -1,
    storageUtilizationPct:
      liveRow.storageUtilizationPct ??
      (base.metricsState ? -1 : base.storageUtilizationPct),
    stockedMedicineCount: liveRow.stockedMedicineCount,
    totalPhysicalUnits: liveRow.totalPhysicalUnits,
    totalUsableUnits: liveRow.totalUsableUnits,
    criticalShortageCount: liveRow.criticalShortageCount,
    highShortageCount: liveRow.highShortageCount,
    expiringBatchCount: liveRow.expiringBatchCount,
    expiredBatchCount: liveRow.expiredBatchCount,
    surplusSkuCount: liveRow.surplusSkuCount ?? 0,
    surplusTotalUnits: liveRow.surplusTotalUnits ?? 0,
    pendingIncomingCount: liveRow.pendingIncomingCount,
    pendingOutgoingCount: liveRow.pendingOutgoingCount,
    minDaysOfSupply: liveRow.minDaysOfSupply,
    metricsState: "authoritative",
    surplusMetricsAvailable: liveRow.surplusTotalUnits !== null,
  };
}

function toShortageAlert(
  item: StockoutRiskItem,
  facilityCode: string,
): FacilityShortageAlert {
  const recommendedPath: FacilityShortageAlert["recommendedPath"] =
    item.recommendedMitigation === "REDISTRIBUTE"
      ? "REDISTRIBUTE"
      : item.recommendedMitigation === "PROCURE"
        ? "PROCURE"
        : "REVIEW";
  const urgencyTier =
    item.riskLevel === "CRITICAL"
      ? "CRITICAL_IMMINENT"
      : item.riskLevel === "HIGH"
        ? "HIGH"
        : item.riskLevel === "MODERATE"
          ? "MODERATE"
          : "LOW";

  const recipientNeedQuantity = Math.max(
    0,
    item.safetyStockQuantity -
      item.inventory.usableAvailableQuantity -
      item.confirmedInboundTotal,
  );

  return {
    id: item.id,
    facilityCode: item.facility.code || facilityCode,
    medicine: item.medicine,
    usableAvailableQuantity: item.inventory.usableAvailableQuantity,
    safetyStockQuantity: item.safetyStockQuantity,
    confirmedInboundQuantity: item.confirmedInboundTotal,
    openProposedQuantity: item.unconfirmedSupply.reduce(
      (sum, entry) => sum + entry.quantity,
      0,
    ),
    averageDailyUsage: item.averageDailyUsageDisplay ?? item.forecast.averageDailyUsage ?? 0,
    daysOfSupply: item.forecast.daysOfSupply,
    projectedStockoutAt: item.forecast.projectedStockoutAt,
    safetyStockBreachAt: item.forecast.safetyStockBreachAt,
    recipientNeedQuantity,
    urgencyTier,
    dataQuality: item.forecast.dataQuality,
    reasonCodes: item.forecast.reasonCodes,
    recommendedPath,
    recommendedSummary:
      item.aiAdvisoryNarrative ||
      `${item.conditionStatus.replaceAll("_", " ")} · ${item.recommendedMitigation.replaceAll("_", " ")}`,
    provenance: item.provenance,
  };
}

function toExpiryAlert(
  item: ExpiryBatchItem,
  facilityCode: string,
): FacilityExpiryAlert {
  const exposureStatus: FacilityExpiryAlert["exposureStatus"] =
    item.daysUntilExpiry < 0 || item.expiryWindow === "EXPIRED"
      ? "EXPIRED"
      : item.daysUntilExpiry <= 15
        ? "IMMINENT"
        : item.daysUntilExpiry <= 30
          ? "NEAR_TERM"
          : "WATCH";

  const recommendedAction: FacilityExpiryAlert["recommendedAction"] =
    item.recommendedAction === "QUARANTINE_OR_WRITE_OFF"
      ? "QUARANTINE_OR_WRITEOFF"
      : item.recommendedAction === "REDISTRIBUTE_SURPLUS"
        ? "REDISTRIBUTE_SURPLUS"
        : item.recommendedAction === "PRIORITIZE_FEFO"
          ? "PRIORITIZE_FEFO"
          : "MONITOR";

  return {
    id: item.batchId,
    facilityCode: item.facilityCode || facilityCode,
    batch: {
      id: item.batchId,
      facilityId: item.facilityId,
      medicineId: item.medicineId,
      batchNumber: item.batchNumber,
      expiryDate: item.expiryDate,
      qualityStatus: item.qualityStatus,
      physicalQuantity: item.physicalQuantity,
      reservedQuantity: item.reservedQuantity,
      quarantinedQuantity: item.quarantinedQuantity,
      expiredQuantity: item.expiredQuantity,
      usableAvailableQuantity: item.usableAvailableQuantity,
    },
    medicine: {
      id: item.medicineId,
      canonicalCode: item.canonicalCode,
      genericName: item.medicineDisplayName,
      displayName: item.medicineDisplayName,
      strength: item.strength,
      dosageForm: item.dosageForm,
      unitOfMeasure: item.unitOfMeasure,
      category: "CLINICAL",
      criticality: item.criticality,
      storageRequirements: item.storageRequirements,
    },
    daysToExpiry: item.daysUntilExpiry,
    fefoRank: item.fefoOrder ?? 1,
    projectedLocalConsumption: item.projectedConsumedBeforeExpiry ?? 0,
    potentiallyUnusedQuantity: item.potentiallyUnusedQuantity ?? 0,
    exposureStatus,
    recommendedAction,
    provenance: "ESTIMATED",
  };
}

export async function fetchLiveFacilityDetailPatch(params: {
  facilityId: string;
  facilityCode: string;
  baseSummary: FacilityDirectoryRecord;
  principalScope: PrincipalViewScope;
}): Promise<
  (Partial<
    Pick<
      FacilityOperationalDetail,
      "summary" | "stockSummary" | "activeShortages" | "expiryAlerts" | "transfers"
    >
  > & { partialWarnings?: string[] }) | null
> {
  const { facilityId, facilityCode, baseSummary, principalScope } = params;
  const actorScope = {
    userId: "",
    roles: principalScope.roles,
    facilityIds: principalScope.facilityIds,
    isAdmin: principalScope.globalScope,
    scenarioAsOf: "2026-12-06T00:00:00.000Z",
  };

  const [execRes, invRes, medRes, stockoutRes, expiryRes, trfRes] =
    await Promise.allSettled([
      fetchExecutiveDirectoryHealth(facilityId),
      fetchFacilityInventory(facilityId, { page: 1, pageSize: 100 }),
      fetchMedicines({ page: 1, pageSize: 100 }),
      fetchStockoutRisks(
        {
          facilityId,
          medicineId: null,
          priority: "ALL",
          conditionStatus: "ALL",
          horizon: 14,
          query: "",
        },
        [],
        { allowMockFallback: false },
      ),
      fetchExpiryIntelligence({
        scope: actorScope,
        facilityId,
        withinDays: 60,
        allowMockFallback: false,
      }),
      fetchTransfers({ facilityId, page: 1, pageSize: 50 }),
    ]);

  const partialWarnings: string[] = [];
  const patch: Partial<
    Pick<
      FacilityOperationalDetail,
      "summary" | "stockSummary" | "activeShortages" | "expiryAlerts" | "transfers"
    >
  > & { partialWarnings?: string[] } = {};

  if (execRes.status === "fulfilled" && execRes.value) {
    const liveRow = execRes.value.byFacilityId[facilityId];
    if (liveRow) {
      patch.summary = applyLiveHealthToRecord(baseSummary, liveRow);
    }
  } else {
    partialWarnings.push("executive health");
  }

  const medicinesById = new Map<string, MedicineDTO>();
  if (medRes.status === "fulfilled" && medRes.value.ok) {
    for (const m of medRes.value.data.data) {
      medicinesById.set(m.id, m);
    }
  } else {
    partialWarnings.push("medicine catalogue");
  }

  const stockoutByMedicineId = new Map<string, StockoutRiskItem>();
  if (stockoutRes.status === "fulfilled") {
    for (const item of stockoutRes.value.items) {
      stockoutByMedicineId.set(item.medicine.id, item);
      if (!medicinesById.has(item.medicine.id)) {
        medicinesById.set(item.medicine.id, item.medicine);
      }
    }
    patch.activeShortages = stockoutRes.value.items
      .filter(
        (item) =>
          item.riskLevel === "CRITICAL" ||
          item.riskLevel === "HIGH" ||
          item.conditionStatus === "ACTUAL_STOCKOUT" ||
          item.conditionStatus === "PREDICTED_STOCKOUT" ||
          item.conditionStatus === "SAFETY_STOCK_BREACH",
      )
      .map((item) => toShortageAlert(item, facilityCode));
  } else {
    partialWarnings.push("stockout intelligence");
  }

  const expiryByMedicineId = new Map<string, FacilityExpiryAlert[]>();
  if (expiryRes.status === "fulfilled") {
    const alerts = expiryRes.value.batches
      .filter((b) => b.daysUntilExpiry <= 60)
      .map((b) => toExpiryAlert(b, facilityCode));
    patch.expiryAlerts = alerts;
    for (const alert of alerts) {
      const list = expiryByMedicineId.get(alert.medicine.id) ?? [];
      list.push(alert);
      expiryByMedicineId.set(alert.medicine.id, list);
    }
  } else {
    partialWarnings.push("expiry intelligence");
  }

  if (invRes.status === "fulfilled" && invRes.value.ok) {
    const positions = invRes.value.data.data;
    const stockRows: FacilityMedicineStockRow[] = [];
    for (const pos of positions) {
      const med = medicinesById.get(pos.medicineId);
      if (!med) continue;
      const risk = stockoutByMedicineId.get(pos.medicineId);
      const medExpiryAlerts = expiryByMedicineId.get(pos.medicineId) ?? [];
      const expiringSoonQuantity = medExpiryAlerts
        .filter((a) => a.daysToExpiry >= 0 && a.daysToExpiry <= 30)
        .reduce((sum, a) => sum + a.batch.usableAvailableQuantity, 0);

      const hasShortage =
        risk !== undefined &&
        (risk.riskLevel === "CRITICAL" ||
          risk.riskLevel === "HIGH" ||
          risk.conditionStatus === "ACTUAL_STOCKOUT" ||
          risk.conditionStatus === "PREDICTED_STOCKOUT" ||
          risk.conditionStatus === "SAFETY_STOCK_BREACH");
      const safetyFloor = risk?.safetyStockQuantity ?? 0;
      const stockStatus: FacilityMedicineStockRow["stockStatus"] = hasShortage
        ? "SHORTAGE"
        : expiringSoonQuantity > 0
          ? "EXPIRY_RISK"
          : pos.usableAvailableQuantity > safetyFloor * 1.5 &&
              pos.usableAvailableQuantity > 0
            ? "SURPLUS"
            : "HEALTHY";

      stockRows.push({
        medicine: med,
        position: pos,
        safetyStockQuantity: safetyFloor,
        averageDailyUsage:
          risk?.averageDailyUsageDisplay ?? risk?.forecast.averageDailyUsage ?? 0,
        daysOfSupply: risk?.forecast.daysOfSupply ?? null,
        dataQuality: risk?.forecast.dataQuality ?? "INSUFFICIENT",
        projectedStockoutAt: risk?.forecast.projectedStockoutAt ?? null,
        safetyStockBreachAt: risk?.forecast.safetyStockBreachAt ?? null,
        openProposedQuantity: risk
          ? risk.unconfirmedSupply.reduce((sum, entry) => sum + entry.quantity, 0)
          : 0,
        urgencyTier:
          risk?.riskLevel === "CRITICAL"
            ? "CRITICAL_IMMINENT"
            : risk?.riskLevel === "HIGH"
              ? "HIGH"
              : risk?.riskLevel === "MODERATE"
                ? "MODERATE"
                : "LOW",
        surplusAvailableQuantity: Math.max(
          0,
          pos.usableAvailableQuantity - safetyFloor,
        ),
        expiringSoonQuantity,
        stockStatus,
        batches: medExpiryAlerts.map((a) => a.batch),
      });
    }
    patch.stockSummary = stockRows;
  } else {
    partialWarnings.push("inventory positions");
  }

  if (trfRes.status === "fulfilled") {
    const trfRows: FacilityTransferRow[] = trfRes.value.transfers.map((rec) => {
      const t = rec.transfer;
      const isIncoming = t.recipientFacilityId === facilityId;
      return {
        transfer: t,
        direction: isIncoming ? "INCOMING" : "OUTGOING",
        donorFacilityCode: rec.donorFacility.code,
        donorFacilityName: rec.donorFacility.name,
        recipientFacilityCode: rec.recipientFacility.code,
        recipientFacilityName: rec.recipientFacility.name,
        medicineCode: rec.medicine.canonicalCode,
        medicineName: rec.medicine.displayName,
        unitOfMeasure: rec.medicine.unitOfMeasure,
        priority: rec.priority,
        reservationExpiresAt: rec.reservationExpiresAt,
        roadDistanceKm: rec.routeSnapshot?.roadDistanceKm ?? null,
        estimatedCostMinor: rec.costSnapshot?.totalCostMinor ?? null,
        currency: rec.costSnapshot?.currency ?? "INR",
        routeSource: rec.routeSnapshot?.source ?? "UNAVAILABLE",
        provenance: "VERIFIED",
      };
    });
    patch.transfers = trfRows;
  } else {
    partialWarnings.push("transfers");
  }

  const hasData = Object.keys(patch).length > 0;
  if (!hasData) return null;
  if (partialWarnings.length > 0) {
    patch.partialWarnings = partialWarnings;
  }
  return patch;
}
