import "server-only";
import { z } from "zod";
import { uuidSchema } from "@/contracts/common";
import type {
  DashboardDatasetSnapshot,
  ExpiryDistributionBucket,
} from "@/contracts/dashboard-views";
import { getIntelligenceSnapshot } from "./intelligence";
import { listProcurementRecommendations } from "./procurement";
import { listTransfers } from "./transfers";
import { dashboard } from "./queries";
import { facilityDTO, medicineDTO } from "./dto";
import { exists, type ServiceContext } from "./context";

const querySchema = z
  .object({
    facilityId: uuidSchema.optional(),
    horizonDays: z.coerce
      .number()
      .pipe(z.union([z.literal(7), z.literal(14), z.literal(30)])),
    criticality: z.enum(["ALL", "CRITICAL", "HIGH", "NORMAL", "LOW"]),
  })
  .strict();

/** Presentation binding over the existing scoped operational and intelligence services. */
export async function executiveDashboard(
  ctx: ServiceContext,
  rawQuery: unknown,
): Promise<DashboardDatasetSnapshot> {
  const query = querySchema.parse(rawQuery);
  const [operational, intelligence, procurement, transfers] = await Promise.all(
    [
      dashboard(ctx, query.facilityId),
      getIntelligenceSnapshot(ctx, {
        facilityId: query.facilityId,
        horizonDays: query.horizonDays,
      }),
      listProcurementRecommendations(ctx, { facilityId: query.facilityId }),
      listTransfers(ctx, { facilityId: query.facilityId, pageSize: 100 }),
    ],
  );
  for (
    let page = 2;
    transfers.data.length < transfers.pagination.total;
    page++
  ) {
    const next = await listTransfers(ctx, {
      facilityId: query.facilityId,
      pageSize: 100,
      page,
    });
    transfers.data.push(...next.data);
    if (!next.data.length) break;
  }
  const [facilities, medicines, priorities] = await Promise.all([
    ctx.db.facility.findMany({
      where: {
        id: {
          in: [
            ...new Set(
              transfers.data.flatMap((t) => [
                t.donorFacilityId,
                t.recipientFacilityId,
              ]),
            ),
          ],
        },
      },
    }),
    ctx.db.medicine.findMany({
      where: { id: { in: transfers.data.map((t) => t.medicineId) } },
    }),
    ctx.db.transfer.findMany({
      where: { id: { in: transfers.data.map((t) => t.id) } },
      select: { id: true, priority: true },
    }),
  ]);
  const priorityById = new Map(priorities.map((t) => [t.id, t.priority]));
  const facilityById = new Map(facilities.map((f) => [f.id, facilityDTO(f)]));
  const medicineById = new Map(medicines.map((m) => [m.id, medicineDTO(m)]));
  const calculations = intelligence.calculations.filter(
    (c) =>
      query.criticality === "ALL" ||
      (c.policy.criticalityOverride ?? c.medicine.criticality) ===
        query.criticality,
  );
  const critical = calculations.filter(
    (c) => c.emergency.eligibilityAndSafety.urgencyTier === "CRITICAL_IMMINENT",
  );
  const active = transfers.data.filter(
    (t) =>
      !["COMPLETED", "REJECTED", "CANCELLED", "EXCEPTION"].includes(t.status) &&
      (query.criticality === "ALL" ||
        medicineById.get(t.medicineId)?.criticality === query.criticality),
  );
  const alerts = procurement.recommendations.filter(
    (r) =>
      r.recommendation.suggestedOrderQuantity > 0 &&
      (query.criticality === "ALL" ||
        r.medicine.criticality === query.criticality),
  );
  const batches = calculations.flatMap((c) => c.expiry.allBatches);
  const expiryDistribution: ExpiryDistributionBucket[] = [
    {
      id: "EXPIRED",
      label: "Expired",
      shortLabel: "Expired",
      colorHex: "#DC2626",
      min: -Infinity,
      max: -1,
    },
    {
      id: "IMMINENT_15",
      label: "Expires within 15 days",
      shortLabel: "≤15d",
      colorHex: "#D97706",
      min: 0,
      max: 15,
    },
    {
      id: "NEAR_30",
      label: "Expires in 16–30 days",
      shortLabel: "≤30d",
      colorHex: "#CA8A04",
      min: 16,
      max: 30,
    },
    {
      id: "WATCH_90",
      label: "Expires in 31–90 days",
      shortLabel: "≤90d",
      colorHex: "#0284C7",
      min: 31,
      max: 90,
    },
    {
      id: "LONG_DATED",
      label: "Expires after 90 days",
      shortLabel: ">90d",
      colorHex: "#16A34A",
      min: 91,
      max: Infinity,
    },
  ].map((bucket) => {
    const matching = batches.filter(
      (b) => b.daysUntilExpiry >= bucket.min && b.daysUntilExpiry <= bucket.max,
    );
    return {
      id: bucket.id as ExpiryDistributionBucket["id"],
      label: bucket.label,
      shortLabel: bucket.shortLabel,
      colorHex: bucket.colorHex,
      batchCount: matching.length,
      unitCount: matching.reduce((n, b) => n + b.physicalQuantity, 0),
      potentiallyUnusedUnits: matching.reduce(
        (n, b) => n + b.potentiallyUnusedQuantity,
        0,
      ),
      provenance: "ESTIMATED",
    };
  });
  return {
    unavailableCalculationCount: intelligence.unavailable.length,
    kpis: {
      totalFacilities: operational.facilityCount,
      totalMedicines:
        query.criticality === "ALL"
          ? operational.medicineCount
          : new Set(calculations.map((c) => c.medicine.id)).size,
      trackedBatches:
        query.criticality === "ALL" ? operational.batchCount : batches.length,
      criticalShortageCount: critical.length,
      highShortageCount: calculations.filter(
        (c) => c.emergency.eligibilityAndSafety.urgencyTier === "HIGH",
      ).length,
      expiryRiskCount: batches.filter((b) => b.daysUntilExpiry <= 30).length,
      expiredBatchCount: batches.filter((b) => b.daysUntilExpiry < 0).length,
      pendingTransferCount: active.length,
      awaitingApprovalTransferCount: active.filter((t) =>
        ["PROPOSED", "PENDING_APPROVAL"].includes(t.status),
      ).length,
      inTransitTransferCount: active.filter((t) =>
        ["DISPATCHED", "IN_TRANSIT", "PARTIALLY_RECEIVED"].includes(t.status),
      ).length,
      procurementAlertCount: alerts.length,
    },
    facilityHealth: [
      ...new Map(calculations.map((c) => [c.facility.id, c.facility])).values(),
    ].map((facility) => {
      const rows = calculations.filter((c) => c.facility.id === facility.id);
      const criticalCount = rows.filter(
        (c) =>
          c.emergency.eligibilityAndSafety.urgencyTier === "CRITICAL_IMMINENT",
      ).length;
      const highCount = rows.filter(
        (c) => c.emergency.eligibilityAndSafety.urgencyTier === "HIGH",
      ).length;
      return {
        facility,
        region: facility.address ?? "",
        timezone: facility.timezone ?? "UTC",
        healthStatus: criticalCount
          ? "CRITICAL"
          : highCount
            ? "AT_RISK"
            : "HEALTHY",
        healthScore: null,
        storageUtilizationPct: null,
        stockedMedicineCount: rows.filter(
          (c) => c.inventory.physicalQuantity > 0,
        ).length,
        totalPhysicalUnits: rows.reduce(
          (n, c) => n + c.inventory.physicalQuantity,
          0,
        ),
        totalUsableUnits: rows.reduce(
          (n, c) => n + c.inventory.usableAvailableQuantity,
          0,
        ),
        criticalShortageCount: criticalCount,
        highShortageCount: highCount,
        expiringBatchCount: rows
          .flatMap((c) => c.expiry.allBatches)
          .filter((b) => b.daysUntilExpiry >= 0 && b.daysUntilExpiry <= 30)
          .length,
        expiredBatchCount: rows
          .flatMap((c) => c.expiry.allBatches)
          .filter((b) => b.daysUntilExpiry < 0).length,
        surplusSkuCount: null,
        surplusTotalUnits: null,
        hasSufficientDemandData: rows.every(
          (c) => c.forecast.forecast.dataQuality !== "INSUFFICIENT",
        ),
        pendingIncomingCount: active.filter(
          (t) => t.recipientFacilityId === facility.id,
        ).length,
        pendingOutgoingCount: active.filter(
          (t) => t.donorFacilityId === facility.id,
        ).length,
        minDaysOfSupply: null,
        hasColdChain: facility.storageCapabilities.includes("COLD_CHAIN"),
        isInUserScope: true,
        corridors: [],
      };
    }),
    stockoutTrend: Array.from({ length: query.horizonDays }, (_, index) => {
      const date = new Date(
        Date.parse(intelligence.asOf) + (index + 1) * 86400000,
      ).toISOString();
      const points = calculations.map((c) => ({
        c,
        point: c.forecast.dailyProjection.dailyProjections[index],
      }));
      return {
        dayOffset: index + 1,
        date,
        label: `Day ${index + 1}`,
        criticalShortages: points.filter(
          ({ c, point }) =>
            (c.policy.criticalityOverride ?? c.medicine.criticality) ===
              "CRITICAL" &&
            c.forecast.forecast.dataQuality !== "INSUFFICIENT" &&
            point?.isStockout,
        ).length,
        safetyBreaches: points.filter(
          ({ c, point }) =>
            c.forecast.forecast.dataQuality !== "INSUFFICIENT" &&
            point &&
            point.closingStock < c.policy.safetyStockQuantity,
        ).length,
        coveredByInbound: points.filter(
          ({ point }) => point && point.confirmedIncomingQuantity > 0,
        ).length,
      };
    }),
    expiryDistribution,
    procurementAlerts: alerts.map((r) => ({
      id: r.id,
      facilityId: r.facility.id,
      facilityCode: r.facility.code,
      facilityName: r.facility.name,
      medicineCode: r.medicine.canonicalCode,
      medicineName: r.medicine.displayName,
      criticality: r.medicine.criticality,
      triggerReason: "REPLENISHMENT_NEEDED",
      recommendation: r.recommendation,
      summary: r.recommendation.reasonCodes.join(" · "),
      provenance: "ESTIMATED",
    })),
    activeTransfers: active.map((t) => {
      const donor = exists(facilityById.get(t.donorFacilityId) ?? null);
      const recipient = exists(facilityById.get(t.recipientFacilityId) ?? null);
      const medicine = exists(medicineById.get(t.medicineId) ?? null);
      const priority = exists(priorityById.get(t.id) ?? null);
      return {
        transfer: t,
        direction: "INCOMING",
        donorFacilityCode: donor.code,
        donorFacilityName: donor.name,
        recipientFacilityCode: recipient.code,
        recipientFacilityName: recipient.name,
        medicineCode: medicine.canonicalCode,
        medicineName: medicine.displayName,
        unitOfMeasure: medicine.unitOfMeasure,
        priority: priority,
        reservationExpiresAt: t.reservationExpiresAt,
        roadDistanceKm: null,
        estimatedCostMinor: null,
        currency: "INR",
        routeSource: "UNAVAILABLE",
        provenance: "SIMULATED",
      };
    }),
    recentActivity: [],
    topCriticalHighlights: critical.flatMap((c) => {
      const daysOfSupply = c.forecast.forecast.daysOfSupply;
      return daysOfSupply === null
        ? []
        : [
            {
              facilityId: c.facility.id,
              facilityCode: c.facility.code,
              medicineCode: c.medicine.canonicalCode,
              medicineName: c.medicine.displayName,
              daysOfSupply,
            },
          ];
    }),
  };
}
