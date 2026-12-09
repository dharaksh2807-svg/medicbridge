import "server-only";
import type { Principal } from "@/contracts/auth";
import { addDaysIsoDate } from "@/domain/forecasting";
import { getClock } from "@/server/clock";
import { getDb } from "@/server/db/client";
import { dateOnly, facilityDate, type ServiceContext } from "@/server/services/context";
import { facilityDTO, medicineDTO } from "@/server/services/dto";
import { executiveDashboard } from "@/server/services/executive-dashboard";
import { getIntelligenceSnapshot } from "@/server/services/intelligence";
import { listInventory, listLedger } from "@/server/services/queries";
import { listTransfers } from "@/server/services/transfers";
import type { DirectoryLiveMetricsMap } from "./live-hydration";
import type {
  FacilityConsumptionSeries,
  FacilityCorridorSummary,
  FacilityDirectoryRecord,
  FacilityDTO,
  FacilityExpiryAlert,
  FacilityMedicineStockRow,
  FacilityOperationalDetail,
  FacilityShortageAlert,
  FacilityTransferRow,
} from "./types";

/**
 * Loads active facility directory metadata on the server when PostgreSQL is
 * available, falling back to undefined during unbacked SSR unit renders.
 */
export async function loadActiveFacilitiesSafe(): Promise<
  FacilityDTO[] | undefined
> {
  try {
    return await getDb().facility.findMany({
      where: { status: "ACTIVE" },
      select: {
        id: true,
        code: true,
        name: true,
        type: true,
        status: true,
        latitude: true,
        longitude: true,
        address: true,
        storageCapabilities: true,
        timezone: true,
      },
      orderBy: { code: "asc" },
    });
  } catch {
    return undefined;
  }
}

/**
 * Loads scoped authoritative facility health metrics on the server for /facilities SSR.
 * Returns null during unbacked SSR unit renders without falling back to mocks.
 */
export async function loadDirectoryHealthSafe(
  actor: Principal,
): Promise<DirectoryLiveMetricsMap | null> {
  try {
    const db = getDb();
    if (!db || typeof db.$transaction !== "function") {
      return null;
    }
    const snapshot = await executiveDashboard(
      {
        actor,
        db,
        clock: getClock(),
        requestId: "facilities-directory-ssr",
      },
      { horizonDays: 14, criticality: "ALL" },
    );
    const byFacilityId: DirectoryLiveMetricsMap["byFacilityId"] = {};
    for (const row of snapshot.facilityHealth) {
      if (row?.facility?.id) {
        byFacilityId[row.facility.id] = row;
      }
    }
    return { byFacilityId };
  } catch {
    return null;
  }
}

function haversineKm(
  lat1: number | null,
  lon1: number | null,
  lat2: number | null,
  lon2: number | null,
): number | null {
  if (lat1 === null || lon1 === null || lat2 === null || lon2 === null) {
    return null;
  }
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const r = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Number((2 * r * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(2));
}

function parseSnapshotNumber(
  snapshot: unknown,
  key: string,
): number | null {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) {
    return null;
  }
  const val = (snapshot as Record<string, unknown>)[key];
  return typeof val === "number" && Number.isFinite(val) ? val : null;
}

function parseSnapshotSource(
  snapshot: unknown,
): FacilityTransferRow["routeSource"] {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) {
    return "UNAVAILABLE";
  }
  const src = (snapshot as Record<string, unknown>).source;
  if (
    src === "OSRM" ||
    src === "OTHER_PROVIDER" ||
    src === "CACHE" ||
    src === "SIMULATED" ||
    src === "UNAVAILABLE"
  ) {
    return src;
  }
  return "UNAVAILABLE";
}

function parseSnapshotCurrency(snapshot: unknown): string {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) {
    return "INR";
  }
  const cur = (snapshot as Record<string, unknown>).currency;
  return typeof cur === "string" && cur.length > 0 ? cur : "INR";
}

/**
 * Loads scoped authoritative operational detail for /facilities/[id] SSR.
 * Out-of-scope facilities never query operational tables and return null.
 * Unbacked unit renders gracefully return null instead of mock metrics.
 */
export async function loadFacilityDetailSafe(
  actor: Principal,
  facilityIdOrCode: string,
): Promise<FacilityOperationalDetail | null> {
  try {
    const db = getDb();
    if (!db || typeof db.$transaction !== "function") {
      return null;
    }
    const allFacilities = await db.facility.findMany({
      where: { status: "ACTIVE" },
      orderBy: { code: "asc" },
    });
    const normalized = facilityIdOrCode.trim();
    const matched = allFacilities.find(
      (f) =>
        f.id === normalized ||
        f.code.toUpperCase() === normalized.toUpperCase(),
    );
    if (!matched) return null;

    const isInUserScope =
      actor.roles.includes("PLATFORM_ADMIN") ||
      actor.facilityIds.includes(matched.id);
    if (!isInUserScope) return null;

    const ctx: ServiceContext = {
      actor,
      db,
      clock: getClock(),
      requestId: "facility-detail-ssr",
    };

    const [
      execSnapshot,
      intelligence,
      inventoryPage,
      ledgerPage,
      transferPage,
      medicines,
      routeRows,
    ] = await Promise.all([
      executiveDashboard(ctx, {
        facilityId: matched.id,
        horizonDays: 14,
        criticality: "ALL",
      }),
      getIntelligenceSnapshot(ctx, {
        facilityId: matched.id,
        horizonDays: 30,
      }),
      listInventory(ctx, matched.id, { page: 1, pageSize: 100 }),
      listLedger(ctx, matched.id, { page: 1, pageSize: 10 }),
      listTransfers(ctx, { facilityId: matched.id, page: 1, pageSize: 50 }),
      db.medicine.findMany({ where: { active: true } }),
      db.routeCache.findMany({
        where: {
          OR: [
            { originFacilityId: matched.id },
            { destinationFacilityId: matched.id },
          ],
        },
        orderBy: [{ retrievedAt: "desc" }],
        take: 10,
      }),
    ]);

    const facilityById = new Map(allFacilities.map((f) => [f.id, f]));
    const medicineById = new Map(medicines.map((m) => [m.id, medicineDTO(m)]));
    const calcByMedicineId = new Map(
      intelligence.calculations.map((c) => [c.medicine.id, c]),
    );

    const transferIds = transferPage.data.map((t) => t.id);
    const transferMetaRows = transferIds.length
      ? await db.transfer.findMany({
          where: { id: { in: transferIds } },
          select: {
            id: true,
            priority: true,
            routeSnapshot: true,
            costSnapshot: true,
          },
        })
      : [];
    const transferMetaById = new Map(
      transferMetaRows.map((row) => [row.id, row]),
    );

    const activeTransfers: FacilityTransferRow[] = transferPage.data.map(
      (t) => {
        const donor = facilityById.get(t.donorFacilityId);
        const recipient = facilityById.get(t.recipientFacilityId);
        const med = medicineById.get(t.medicineId);
        const meta = transferMetaById.get(t.id);
        return {
          transfer: t,
          direction:
            t.recipientFacilityId === matched.id ? "INCOMING" : "OUTGOING",
          donorFacilityCode: donor?.code ?? "DONOR",
          donorFacilityName: donor?.name ?? "Donor Facility",
          recipientFacilityCode: recipient?.code ?? "RECIPIENT",
          recipientFacilityName: recipient?.name ?? "Recipient Facility",
          medicineCode: med?.canonicalCode ?? "MED",
          medicineName: med?.displayName ?? "Medicine",
          unitOfMeasure: med?.unitOfMeasure ?? "UNIT",
          priority: meta?.priority ?? "MODERATE",
          reservationExpiresAt: t.reservationExpiresAt,
          roadDistanceKm: parseSnapshotNumber(
            meta?.routeSnapshot,
            "roadDistanceKm",
          ),
          estimatedCostMinor: parseSnapshotNumber(
            meta?.costSnapshot,
            "totalCostMinor",
          ),
          currency: parseSnapshotCurrency(meta?.costSnapshot),
          routeSource: parseSnapshotSource(meta?.routeSnapshot),
          provenance: "VERIFIED",
        };
      },
    );

    const expiryAlerts: FacilityExpiryAlert[] = [];
    const expiryByMedicineId = new Map<string, FacilityExpiryAlert[]>();
    for (const calc of intelligence.calculations) {
      const medExpiryAlerts = calc.expiry.allBatches
        .filter((b) => b.daysUntilExpiry <= 60)
        .map((b, idx): FacilityExpiryAlert => {
          const exposureStatus: FacilityExpiryAlert["exposureStatus"] =
            b.daysUntilExpiry < 0 || b.isExpired
              ? "EXPIRED"
              : b.daysUntilExpiry <= 15
                ? "IMMINENT"
                : b.daysUntilExpiry <= 30
                  ? "NEAR_TERM"
                  : "WATCH";
          const recommendedAction: FacilityExpiryAlert["recommendedAction"] =
            b.daysUntilExpiry < 0
              ? "QUARANTINE_OR_WRITEOFF"
              : b.potentiallyUnusedQuantity > 0
                ? "REDISTRIBUTE_SURPLUS"
                : b.daysUntilExpiry <= 30
                  ? "PRIORITIZE_FEFO"
                  : "MONITOR";
          return {
            id: b.batchId,
            facilityCode: matched.code,
            batch: {
              id: b.batchId,
              facilityId: matched.id,
              medicineId: calc.medicine.id,
              batchNumber: b.batchNumber,
              expiryDate: b.expiryDate,
              qualityStatus: b.qualityStatus,
              physicalQuantity: b.physicalQuantity,
              reservedQuantity: b.reservedQuantity,
              quarantinedQuantity: b.quarantinedQuantity,
              expiredQuantity: b.expiredQuantity,
              usableAvailableQuantity: b.usableQuantity,
            },
            medicine: calc.medicine,
            daysToExpiry: b.daysUntilExpiry,
            fefoRank: idx + 1,
            projectedLocalConsumption: b.projectedConsumedQuantity,
            potentiallyUnusedQuantity: b.potentiallyUnusedQuantity,
            exposureStatus,
            recommendedAction,
            provenance: "ESTIMATED",
          };
        });
      if (medExpiryAlerts.length > 0) {
        expiryByMedicineId.set(calc.medicine.id, medExpiryAlerts);
        expiryAlerts.push(...medExpiryAlerts);
      }
    }

    const activeShortages: FacilityShortageAlert[] = intelligence.calculations
      .filter((calc) => {
        const tier = calc.emergency.eligibilityAndSafety.urgencyTier;
        const breached =
          calc.inventory.usableAvailableQuantity <
            calc.policy.safetyStockQuantity ||
          calc.forecast.forecast.projectedStockoutAt !== null;
        return tier === "CRITICAL_IMMINENT" || tier === "HIGH" || breached;
      })
      .map((calc) => {
        const confirmedInbound = calc.confirmedInbound.reduce(
          (sum, item) => sum + item.quantityRemaining,
          0,
        );
        const openProposed = calc.unconfirmedInbound.reduce(
          (sum, item) => sum + item.quantity,
          0,
        );
        const needQty = Math.max(
          0,
          calc.policy.safetyStockQuantity -
            calc.inventory.usableAvailableQuantity -
            confirmedInbound,
        );
        const tier = calc.emergency.eligibilityAndSafety.urgencyTier;
        return {
          id: `${matched.id}:${calc.medicine.id}`,
          facilityCode: matched.code,
          medicine: calc.medicine,
          usableAvailableQuantity: calc.inventory.usableAvailableQuantity,
          safetyStockQuantity: calc.policy.safetyStockQuantity,
          confirmedInboundQuantity: confirmedInbound,
          openProposedQuantity: openProposed,
          averageDailyUsage:
            calc.forecast.forecastDemand.exactForecastDailyDemand,
          daysOfSupply: calc.forecast.forecast.daysOfSupply,
          projectedStockoutAt: calc.forecast.forecast.projectedStockoutAt,
          safetyStockBreachAt: calc.forecast.forecast.safetyStockBreachAt,
          recipientNeedQuantity: needQty,
          urgencyTier: tier,
          dataQuality: calc.forecast.forecast.dataQuality,
          reasonCodes: calc.forecast.forecast.reasonCodes,
          recommendedPath: needQty > 0 ? "REDISTRIBUTE" : "REVIEW",
          recommendedSummary: `${tier.replaceAll("_", " ")} · ${calc.forecast.forecast.reasonCodes.join(", ") || "Safety threshold monitoring"}`,
          provenance: "ESTIMATED",
        };
      });

    const stockSummary: FacilityMedicineStockRow[] = inventoryPage.data
      .map((pos): FacilityMedicineStockRow | null => {
        const calc = calcByMedicineId.get(pos.medicineId);
        const med = calc?.medicine ?? medicineById.get(pos.medicineId);
        if (!med) return null;
        const medAlerts = expiryByMedicineId.get(pos.medicineId) ?? [];
        const expiringSoonQuantity = medAlerts
          .filter((a) => a.daysToExpiry >= 0 && a.daysToExpiry <= 30)
          .reduce((sum, a) => sum + a.batch.usableAvailableQuantity, 0);
        const safetyFloor = calc?.policy.safetyStockQuantity ?? 0;
        const isShortage = activeShortages.some(
          (s) => s.medicine.id === pos.medicineId,
        );
        const stockStatus: FacilityMedicineStockRow["stockStatus"] = isShortage
          ? "SHORTAGE"
          : expiringSoonQuantity > 0
            ? "EXPIRY_RISK"
            : pos.usableAvailableQuantity > safetyFloor * 1.5 &&
                pos.usableAvailableQuantity > 0
              ? "SURPLUS"
              : "HEALTHY";
        return {
          medicine: med,
          position: pos,
          safetyStockQuantity: safetyFloor,
          averageDailyUsage:
            calc?.forecast.forecastDemand.exactForecastDailyDemand ?? 0,
          daysOfSupply: calc?.forecast.forecast.daysOfSupply ?? null,
          dataQuality: calc?.forecast.forecast.dataQuality ?? "INSUFFICIENT",
          projectedStockoutAt:
            calc?.forecast.forecast.projectedStockoutAt ?? null,
          safetyStockBreachAt:
            calc?.forecast.forecast.safetyStockBreachAt ?? null,
          openProposedQuantity: calc
            ? calc.unconfirmedInbound.reduce((s, item) => s + item.quantity, 0)
            : 0,
          urgencyTier:
            calc?.emergency.eligibilityAndSafety.urgencyTier ?? "LOW",
          surplusAvailableQuantity: Math.max(
            0,
            pos.usableAvailableQuantity - safetyFloor,
          ),
          expiringSoonQuantity,
          stockStatus,
          batches: calc?.batches ?? [],
        };
      })
      .filter((row): row is FacilityMedicineStockRow => row !== null);

    const localAsOfDate = facilityDate(
      new Date(intelligence.asOf),
      matched.timezone,
    );
    const consumptionSeries: FacilityConsumptionSeries[] =
      intelligence.calculations.map((calc) => {
        const historyByDate = new Map(
          calc.forecastInput.consumptionHistory.map((h) => [
            h.date,
            h.quantityConsumed,
          ]),
        );
        const adu = calc.forecast.forecastDemand.exactForecastDailyDemand;
        const baselineAdu = calc.emergencyInput.demandSurge.baselineDailyUsage;
        const surgeRatio =
          baselineAdu > 0 && adu > 0 ? Number((adu / baselineAdu).toFixed(2)) : null;
        const points = Array.from({ length: 30 }, (_, idx) => {
          const d = addDaysIsoDate(localAsOfDate, idx - 30);
          const qty = historyByDate.get(d) ?? null;
          return {
            date: d,
            label: d.slice(5),
            quantity: qty,
            baselineAdu,
            isMissing: qty === null,
            isSurge: qty !== null && baselineAdu > 0 && qty > baselineAdu * 1.5,
          };
        });
        return {
          medicineId: calc.medicine.id,
          medicineCode: calc.medicine.canonicalCode,
          medicineName: calc.medicine.displayName,
          unitOfMeasure: calc.medicine.unitOfMeasure,
          method: calc.forecast.forecast.method,
          averageDailyUsage: adu,
          baselineAdu,
          surgeRatio,
          dataQuality: calc.forecast.forecast.dataQuality,
          notes: `Persisted daily consumption baseline (${adu.toFixed(1)} ${calc.medicine.unitOfMeasure.toLowerCase()}/day).`,
          points,
        };
      });

    const corridors: FacilityCorridorSummary[] = [];
    const seenCorridors = new Set<string>();
    for (const r of routeRows) {
      const isInbound = r.destinationFacilityId === matched.id;
      const partnerId = isInbound
        ? r.originFacilityId
        : r.destinationFacilityId;
      const partner = facilityById.get(partnerId);
      if (!partner) continue;
      const direction = isInbound ? "INBOUND_DONOR" : "OUTBOUND_RECIPIENT";
      const key = `${partner.code}:${direction}`;
      if (seenCorridors.has(key)) continue;
      seenCorridors.add(key);
      const straightKm =
        haversineKm(
          matched.latitude,
          matched.longitude,
          partner.latitude,
          partner.longitude,
        ) ?? Number((r.distanceMeters / 1000).toFixed(2));
      corridors.push({
        partnerCode: partner.code,
        partnerName: partner.name,
        direction,
        straightLineDistanceKm: straightKm,
        roadDistanceKm: Number((r.distanceMeters / 1000).toFixed(2)),
        etaMinutes: Math.round(r.durationSeconds / 60),
        source:
          r.provider === "OSRM" ||
          r.provider === "OTHER_PROVIDER" ||
          r.provider === "SIMULATED"
            ? r.provider
            : "CACHE",
        supportsColdChain: partner.storageCapabilities.some((c) =>
          c.toUpperCase().includes("COLD"),
        ),
      });
    }

    const liveHealth = execSnapshot.facilityHealth.find(
      (h) => h.facility.id === matched.id,
    );
    const minDosCandidates = intelligence.calculations
      .map((c) => c.forecast.forecast.daysOfSupply)
      .filter((v): v is number => v !== null && Number.isFinite(v));
    const minDaysOfSupply =
      minDosCandidates.length > 0 ? Math.min(...minDosCandidates) : null;

    const summary: FacilityDirectoryRecord = {
      facility: facilityDTO(matched),
      region: matched.address ?? "Simulated regional address",
      timezone: matched.timezone,
      healthStatus: liveHealth?.healthStatus ?? "HEALTHY",
      healthScore: liveHealth?.healthScore ?? -1,
      storageUtilizationPct: liveHealth?.storageUtilizationPct ?? -1,
      stockedMedicineCount:
        liveHealth?.stockedMedicineCount ??
        stockSummary.filter((s) => s.position.physicalQuantity > 0).length,
      totalPhysicalUnits:
        liveHealth?.totalPhysicalUnits ??
        stockSummary.reduce((n, s) => n + s.position.physicalQuantity, 0),
      totalUsableUnits:
        liveHealth?.totalUsableUnits ??
        stockSummary.reduce((n, s) => n + s.position.usableAvailableQuantity, 0),
      criticalShortageCount:
        liveHealth?.criticalShortageCount ??
        activeShortages.filter((s) => s.urgencyTier === "CRITICAL_IMMINENT")
          .length,
      highShortageCount:
        liveHealth?.highShortageCount ??
        activeShortages.filter((s) => s.urgencyTier === "HIGH").length,
      expiringBatchCount:
        liveHealth?.expiringBatchCount ??
        expiryAlerts.filter((a) => a.daysToExpiry >= 0 && a.daysToExpiry <= 30)
          .length,
      expiredBatchCount:
        liveHealth?.expiredBatchCount ??
        expiryAlerts.filter((a) => a.daysToExpiry < 0).length,
      surplusSkuCount: liveHealth?.surplusSkuCount ?? 0,
      surplusTotalUnits: liveHealth?.surplusTotalUnits ?? 0,
      pendingIncomingCount:
        liveHealth?.pendingIncomingCount ??
        activeTransfers.filter(
          (t) =>
            t.direction === "INCOMING" &&
            !["COMPLETED", "REJECTED", "CANCELLED", "EXCEPTION"].includes(
              t.transfer.status,
            ),
        ).length,
      pendingOutgoingCount:
        liveHealth?.pendingOutgoingCount ??
        activeTransfers.filter(
          (t) =>
            t.direction === "OUTGOING" &&
            !["COMPLETED", "REJECTED", "CANCELLED", "EXCEPTION"].includes(
              t.transfer.status,
            ),
        ).length,
      minDaysOfSupply,
      hasColdChain: matched.storageCapabilities.some((c) =>
        c.toUpperCase().includes("COLD"),
      ),
      isInUserScope: true,
      corridors,
      metricsState: "authoritative",
      surplusMetricsAvailable:
        liveHealth?.surplusTotalUnits !== null &&
        liveHealth?.surplusTotalUnits !== undefined,
    };

    return {
      summary,
      stockSummary,
      activeShortages,
      expiryAlerts,
      consumptionSeries,
      transfers: activeTransfers,
      recentLedger: ledgerPage.data,
    };
  } catch {
    return null;
  }
}

export { dateOnly };
