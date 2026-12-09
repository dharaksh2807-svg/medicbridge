import {
  buildAllTransfers,
  FALLBACK_FACILITIES,
  mergeFacilitiesWithMetrics,
  MOCK_MEDICINES,
  MOCK_SCENARIO_AS_OF,
} from "@/components/facilities/mock-facilities-data";
import type {
  FacilityDirectoryRecord,
  FacilityDTO,
  PrincipalViewScope,
} from "@/components/facilities/types";
import type {
  DashboardActivityItem,
  DashboardDatasetSnapshot,
  DashboardFilterParams,
  ExpiryDistributionBucket,
  ProcurementAlertItem,
  StockoutTrendPoint,
} from "./types";

const MEDICINE_COUNTS_BY_FACILITY: Record<string, number> = {
  "DEMO-A": 28,
  "DEMO-B": 29,
  "DEMO-C": 26,
  "DEMO-D": 30,
  "DEMO-E": 27,
  "DEMO-F": 22,
  "DEMO-G": 21,
  "DEMO-H": 25,
  "DEMO-I": 29,
  "DEMO-J": 21,
};

const BATCH_COUNTS_BY_FACILITY: Record<string, number> = {
  "DEMO-A": 31,
  "DEMO-B": 34,
  "DEMO-C": 24,
  "DEMO-D": 42,
  "DEMO-E": 29,
  "DEMO-F": 24,
  "DEMO-G": 22,
  "DEMO-H": 23,
  "DEMO-I": 26,
  "DEMO-J": 18,
};

function requireDashboardFallbackFacility(code: string): FacilityDTO {
  const match = FALLBACK_FACILITIES.find((f) => f.code === code);
  if (!match) throw new Error(`Missing dashboard mock facility ${code}`);
  return match;
}

function buildProcurementAlerts(
  facilitiesByCode: Map<string, FacilityDTO>,
): ProcurementAlertItem[] {
  const idOf = (code: string) =>
    facilitiesByCode.get(code)?.id ?? requireDashboardFallbackFacility(code).id;
  const nameOf = (code: string) =>
    facilitiesByCode.get(code)?.name ?? requireDashboardFallbackFacility(code).name;

  return [
    {
      id: "proc-alert-f-m07",
      facilityId: idOf("DEMO-F"),
      facilityCode: "DEMO-F",
      facilityName: nameOf("DEMO-F"),
      medicineCode: "SYN-MED-07",
      medicineName: MOCK_MEDICINES["SYN-MED-07"].displayName,
      criticality: "CRITICAL",
      triggerReason: "UNCOVERED_SURGE_GAP",
      recommendation: {
        facilityId: idOf("DEMO-F"),
        medicineId: MOCK_MEDICINES["SYN-MED-07"].id,
        usableAvailableQuantity: 32,
        projectedDemandDuringLeadTime: 112,
        confirmedInboundQuantity: 0,
        safetyStockQuantity: 30,
        suggestedOrderQuantity: 120,
        supplierId: "70000000-0000-4000-8000-000000000001",
        estimatedCostMinor: 1140000,
        currency: "INR",
        reasonCodes: [
          "DEMAND_SURGE_4X",
          "SUBMITTED_PO_EXCLUDED",
          "DONOR_SURPLUS_INSUFFICIENT_FOR_FULL_NEED",
        ],
      },
      summary:
        "4.0x surge (16/day); DEMO-D covers 89 units max, leaving 21-unit immediate gap + PO-SUBMITTED-01 pending approval.",
      provenance: "ESTIMATED",
    },
    {
      id: "proc-alert-a-m02",
      facilityId: idOf("DEMO-A"),
      facilityCode: "DEMO-A",
      facilityName: nameOf("DEMO-A"),
      medicineCode: "SYN-MED-02",
      medicineName: MOCK_MEDICINES["SYN-MED-02"].displayName,
      criticality: "CRITICAL",
      triggerReason: "DRAFT_PO_EXCLUDED",
      recommendation: {
        facilityId: idOf("DEMO-A"),
        medicineId: MOCK_MEDICINES["SYN-MED-02"].id,
        usableAvailableQuantity: 12,
        projectedDemandDuringLeadTime: 56,
        confirmedInboundQuantity: 0,
        safetyStockQuantity: 24,
        suggestedOrderQuantity: 80,
        supplierId: "70000000-0000-4000-8000-000000000001",
        estimatedCostMinor: 336000,
        currency: "INR",
        reasonCodes: ["DRAFT_PO_NOT_CONFIRMED_INBOUND", "SAFETY_STOCK_BREACHED"],
      },
      summary:
        "PO-DRAFT-01 (100 vials) is excluded from confirmed inbound per Phase 0C.2 contract; submit PO or dispatch DEMO-D transfer.",
      provenance: "ESTIMATED",
    },
    {
      id: "proc-alert-a-m05",
      facilityId: idOf("DEMO-A"),
      facilityCode: "DEMO-A",
      facilityName: nameOf("DEMO-A"),
      medicineCode: "SYN-MED-05",
      medicineName: MOCK_MEDICINES["SYN-MED-05"].displayName,
      criticality: "CRITICAL",
      triggerReason: "DEADLINE_BREACH_RISK",
      recommendation: {
        facilityId: idOf("DEMO-A"),
        medicineId: MOCK_MEDICINES["SYN-MED-05"].id,
        usableAvailableQuantity: 8,
        projectedDemandDuringLeadTime: 48,
        confirmedInboundQuantity: 0,
        safetyStockQuantity: 24,
        suggestedOrderQuantity: 70,
        supplierId: "70000000-0000-4000-8000-000000000001",
        estimatedCostMinor: 168000,
        currency: "INR",
        reasonCodes: [
          "DISTANT_DONOR_DEADLINE_MISSED",
          "IMMINENT_STOCKOUT_1D",
        ],
      },
      summary:
        "Distant donor DEMO-I misses deadline (-90 min margin); supplement nearby DEMO-B transfer with standing supplier replenishment.",
      provenance: "ESTIMATED",
    },
    {
      id: "proc-alert-a-m04",
      facilityId: idOf("DEMO-A"),
      facilityCode: "DEMO-A",
      facilityName: nameOf("DEMO-A"),
      medicineCode: "SYN-MED-04",
      medicineName: MOCK_MEDICINES["SYN-MED-04"].displayName,
      criticality: "CRITICAL",
      triggerReason: "SUBMITTED_PO_PENDING",
      recommendation: {
        facilityId: idOf("DEMO-A"),
        medicineId: MOCK_MEDICINES["SYN-MED-04"].id,
        usableAvailableQuantity: 10,
        projectedDemandDuringLeadTime: 35,
        confirmedInboundQuantity: 0,
        safetyStockQuantity: 15,
        suggestedOrderQuantity: 50,
        supplierId: "70000000-0000-4000-8000-000000000003",
        estimatedCostMinor: 2425000,
        currency: "INR",
        reasonCodes: ["COLD_CHAIN_2_8C", "SAFETY_STOCK_BREACHED"],
      },
      summary:
        "Cold-chain insulin below safety stock (10 vs 15); DEMO-C & DEMO-H lack transferable surplus—escalate replenishment.",
      provenance: "ESTIMATED",
    },
  ];
}

function buildRecentActivity(
  facilitiesByCode: Map<string, FacilityDTO>,
): DashboardActivityItem[] {
  const idOf = (code: string) =>
    facilitiesByCode.get(code)?.id ?? requireDashboardFallbackFacility(code).id;

  return [
    {
      id: "act-1",
      category: "ALERT",
      facilityId: idOf("DEMO-F"),
      facilityCode: "DEMO-F",
      title: "4.0× Demand Surge Detected · Norepinephrine",
      detail:
        "7-day consumption jumped from 4/day to 16/day; 2.0 days of supply left (CRITICAL_IMMINENT).",
      actorLabel: "Forecast Engine",
      timestampLabel: "00:00 UTC (Scenario Clock)",
      isoTimestamp: "2026-12-06T00:00:00.000Z",
      urgency: "CRITICAL_IMMINENT",
      provenance: "ESTIMATED",
    },
    {
      id: "act-2",
      category: "TRANSFER",
      facilityId: idOf("DEMO-A"),
      facilityCode: "DEMO-A",
      title: "Partial Receipt Recorded · TRF-SYN-005",
      detail:
        "Received 100 good sachets of ORS from DEMO-B; 20 damaged units routed to quarantine.",
      actorLabel: "INVENTORY_OFFICER · DEMO-A",
      timestampLabel: "2026-12-05 16:40 UTC",
      isoTimestamp: "2026-12-05T16:40:00.000Z",
      transferStatus: "PARTIALLY_RECEIVED",
      provenance: "VERIFIED",
    },
    {
      id: "act-3",
      category: "TRANSFER",
      facilityId: idOf("DEMO-D"),
      facilityCode: "DEMO-D",
      title: "Atomic FEFO Reservation · TRF-RESERVED-01",
      detail:
        "Reserved 10 vials from B-D-M02-01 (DEMO-D → DEMO-A); reservation expires 2026-12-08.",
      actorLabel: "FACILITY_MANAGER · DEMO-D",
      timestampLabel: "2026-12-05 14:15 UTC",
      isoTimestamp: "2026-12-05T14:15:00.000Z",
      transferStatus: "RESERVED",
      provenance: "VERIFIED",
    },
    {
      id: "act-4",
      category: "TRANSFER",
      facilityId: idOf("DEMO-B"),
      facilityCode: "DEMO-B",
      title: "Transfer Awaiting Approval · TRF-DEMO-001",
      detail:
        "DEMO-A requested 25 tablets of Medicine X from DEMO-B (74m ETA, ₹281.00 simulated).",
      actorLabel: "INVENTORY_OFFICER · DEMO-A",
      timestampLabel: "2026-12-05 11:20 UTC",
      isoTimestamp: "2026-12-05T11:20:00.000Z",
      transferStatus: "PENDING_APPROVAL",
      provenance: "SIMULATED",
    },
    {
      id: "act-5",
      category: "PROCUREMENT",
      facilityId: idOf("DEMO-A"),
      facilityCode: "DEMO-A",
      title: "Draft PO Excluded from Inbound · PO-DRAFT-01",
      detail:
        "Draft purchase order for 100 Ceftriaxone vials awaits submission; excluded from projected supply.",
      actorLabel: "PROCUREMENT_OFFICER · DEMO-A",
      timestampLabel: "2026-12-05 09:05 UTC",
      isoTimestamp: "2026-12-05T09:05:00.000Z",
      provenance: "VERIFIED",
    },
    {
      id: "act-6",
      category: "INVENTORY",
      facilityId: idOf("DEMO-A"),
      facilityCode: "DEMO-A",
      title: "Batch Expired · B-A-M02-02 (Ceftriaxone)",
      detail:
        "6 vials moved to expired bucket (expiryDate 2026-12-04 < scenario clock 2026-12-06); zero usable.",
      actorLabel: "Ledger Integrity Check",
      timestampLabel: "2026-12-04 23:59 UTC",
      isoTimestamp: "2026-12-04T23:59:00.000Z",
      urgency: "HIGH",
      provenance: "VERIFIED",
    },
    {
      id: "act-7",
      category: "INVENTORY",
      facilityId: idOf("DEMO-E"),
      facilityCode: "DEMO-E",
      title: "Near-Expiry Surplus Flagged · B-E-M03-01",
      detail:
        "90 Azithromycin tablets expire 2026-12-18 (12d); 66 units estimated unused locally — eligible for DEMO-F.",
      actorLabel: "Expiry Intelligence",
      timestampLabel: "2026-12-04 18:00 UTC",
      isoTimestamp: "2026-12-04T18:00:00.000Z",
      provenance: "ESTIMATED",
    },
    {
      id: "act-8",
      category: "TRANSFER",
      facilityId: idOf("DEMO-C"),
      facilityCode: "DEMO-C",
      title: "Shipment Dispatched In Transit · TRF-SYN-004",
      detail:
        "100 ORS sachets in transit from DEMO-D to DEMO-C along simulated corridor (19.4 km).",
      actorLabel: "LOGISTICS_COORDINATOR · DEMO-D",
      timestampLabel: "2026-12-04 15:30 UTC",
      isoTimestamp: "2026-12-04T15:30:00.000Z",
      transferStatus: "IN_TRANSIT",
      provenance: "VERIFIED",
    },
  ];
}

function buildStockoutTrend(
  scopedFacilities: FacilityDirectoryRecord[],
  horizonDays: 7 | 14 | 30,
  criticality: DashboardFilterParams["criticality"],
): StockoutTrendPoint[] {
  const baseCritical = scopedFacilities.reduce(
    (sum, r) => sum + r.criticalShortageCount,
    0,
  );
  const baseHigh = scopedFacilities.reduce(
    (sum, r) => sum + r.highShortageCount,
    0,
  );
  const hasA = scopedFacilities.some((r) => r.facility.code === "DEMO-A");
  const hasF = scopedFacilities.some((r) => r.facility.code === "DEMO-F");
  const hasC = scopedFacilities.some((r) => r.facility.code === "DEMO-C");

  const critScale =
    criticality === "CRITICAL"
      ? 1
      : criticality === "HIGH"
        ? 0.4
        : criticality === "NORMAL" || criticality === "LOW"
          ? 0.15
          : 1;

  const baseMs = Date.parse(MOCK_SCENARIO_AS_OF);
  const steps = horizonDays === 7 ? 7 : horizonDays === 14 ? 14 : 15;
  const stepDaySpan = horizonDays === 30 ? 2 : 1;

  const points: StockoutTrendPoint[] = [];
  for (let i = 0; i < steps; i += 1) {
    const dayOffset = i * stepDaySpan;
    const date = new Date(baseMs + dayOffset * 86_400_000)
      .toISOString()
      .slice(0, 10);

    // Deterministic projection curve reflecting Demo A (d1, d2, d4) and Demo F (d2, d3)
    let projectedCrit = 0;
    let projectedBreach = 0;
    let covered = 0;

    if (hasA) {
      if (dayOffset >= 1) projectedCrit += 1; // Epinephrine d1
      if (dayOffset >= 2) projectedCrit += 2; // Ceftriaxone + Insulin d2
      if (dayOffset >= 4) projectedCrit += 1; // Medicine X d4
      if (dayOffset >= 6) projectedCrit += 1; // Horizon expansion
      projectedBreach += dayOffset >= 3 ? 5 : 3;
      covered += dayOffset >= 2 ? 2 : 1;
    }
    if (hasF) {
      if (dayOffset >= 2) projectedCrit += 1; // Norepinephrine d2
      if (dayOffset >= 3) projectedCrit += 1; // Azithromycin d3
      projectedBreach += dayOffset >= 2 ? 2 : 1;
      covered += dayOffset >= 3 ? 1 : 0;
    }
    if (hasC && dayOffset >= 9) {
      projectedBreach += 1;
    }
    if (!hasA && !hasF && baseCritical + baseHigh > 0) {
      projectedCrit = baseCritical;
      projectedBreach = baseCritical + baseHigh;
    }

    // Horizon scaling for 14d/30d outlook watch items
    if (horizonDays >= 14 && dayOffset >= 10 && scopedFacilities.length > 2) {
      projectedBreach += 1;
    }
    if (horizonDays === 30 && dayOffset >= 18 && scopedFacilities.length > 2) {
      projectedCrit += 1;
    }

    points.push({
      dayOffset,
      date,
      label: dayOffset === 0 ? "As-Of" : `+${dayOffset}d`,
      criticalShortages: Math.round(projectedCrit * critScale),
      safetyBreaches: Math.round(projectedBreach * critScale),
      coveredByInbound: covered,
    });
  }

  return points;
}

function buildExpiryDistribution(
  scopedFacilities: FacilityDirectoryRecord[],
  horizonDays: 7 | 14 | 30,
): ExpiryDistributionBucket[] {
  const codes = new Set(scopedFacilities.map((r) => r.facility.code));

  let expiredBatches = 0;
  let expiredUnits = 0;
  let imminentBatches = 0;
  let imminentUnits = 0;
  let imminentUnused = 0;
  let nearBatches = 0;
  let nearUnits = 0;
  let watchBatches = 0;
  let watchUnits = 0;
  let longBatches = 0;
  let longUnits = 0;

  if (codes.has("DEMO-A")) {
    expiredBatches += 1;
    expiredUnits += 6;
    imminentBatches += 1; // DEMO-0-0 (+10d)
    imminentUnits += 10;
    watchBatches += 2;
    watchUnits += 52;
    longBatches += 27;
    longUnits += 1352;
  }
  if (codes.has("DEMO-B")) {
    imminentBatches += 1; // DEMO-1-0 (+10d)
    imminentUnits += 40;
    imminentUnused += 30;
    nearBatches += 1; // B-B-M04-01 (+22d)
    nearUnits += 20;
    watchBatches += 2;
    watchUnits += 120;
    longBatches += 30;
    longUnits += 2760;
  }
  if (codes.has("DEMO-C")) {
    nearBatches += 1;
    nearUnits += 25;
    watchBatches += 2;
    watchUnits += 90;
    longBatches += 21;
    longUnits += 1565;
  }
  if (codes.has("DEMO-D")) {
    nearBatches += 1;
    nearUnits += 45;
    watchBatches += 3;
    watchUnits += 260;
    longBatches += 38;
    longUnits += 5875;
  }
  if (codes.has("DEMO-E")) {
    imminentBatches += 1; // B-E-M03-01 (+12d)
    imminentUnits += 90;
    imminentUnused += 66;
    nearBatches += 2;
    nearUnits += 80;
    watchBatches += 2;
    watchUnits += 140;
    longBatches += 24;
    longUnits += 2000;
  }
  if (codes.has("DEMO-F")) {
    nearBatches += 1;
    nearUnits += 15;
    watchBatches += 2;
    watchUnits += 65;
    longBatches += 21;
    longUnits += 900;
  }
  if (codes.has("DEMO-G")) {
    imminentBatches += 1; // B-G-M03-01 (+8d)
    imminentUnits += 50;
    imminentUnused += 42;
    nearBatches += 1;
    nearUnits += 35;
    watchBatches += 1;
    watchUnits += 40;
    longBatches += 19;
    longUnits += 1025;
  }
  for (const code of ["DEMO-H", "DEMO-I", "DEMO-J"]) {
    if (codes.has(code)) {
      const batches = BATCH_COUNTS_BY_FACILITY[code] ?? 20;
      const units =
        code === "DEMO-I" ? 3420 : code === "DEMO-H" ? 1740 : 1390;
      if (code === "DEMO-I") {
        nearBatches += 1;
        nearUnits += 60;
      }
      watchBatches += 2;
      watchUnits += 140;
      longBatches += Math.max(1, batches - 3);
      longUnits += Math.max(0, units - 200);
    }
  }

  // Horizon adjustment emphasizes buckets within chosen forecast window
  const nearLabel = horizonDays === 7 ? "8–15d" : "16–30d";
  void nearLabel;

  return [
    {
      id: "EXPIRED",
      label: "Expired (≤ 0d)",
      shortLabel: "Expired",
      batchCount: expiredBatches,
      unitCount: expiredUnits,
      potentiallyUnusedUnits: expiredUnits,
      colorHex: "#DC2626",
      provenance: "VERIFIED",
    },
    {
      id: "IMMINENT_15",
      label: "Imminent (1–15d)",
      shortLabel: "1–15d",
      batchCount: imminentBatches,
      unitCount: imminentUnits,
      potentiallyUnusedUnits: imminentUnused,
      colorHex: "#D97706",
      provenance: "ESTIMATED",
    },
    {
      id: "NEAR_30",
      label: "Near-Term (16–30d)",
      shortLabel: "16–30d",
      batchCount: nearBatches,
      unitCount: nearUnits,
      potentiallyUnusedUnits: Math.round(nearUnits * 0.35),
      colorHex: "#CA8A04",
      provenance: "ESTIMATED",
    },
    {
      id: "WATCH_90",
      label: "Watch (31–90d)",
      shortLabel: "31–90d",
      batchCount: watchBatches,
      unitCount: watchUnits,
      potentiallyUnusedUnits: 0,
      colorHex: "#64748B",
      provenance: "VERIFIED",
    },
    {
      id: "LONG_DATED",
      label: "Long-Dated (> 90d)",
      shortLabel: "> 90d",
      batchCount: longBatches,
      unitCount: longUnits,
      potentiallyUnusedUnits: 0,
      colorHex: "#1E40AF",
      provenance: "VERIFIED",
    },
  ];
}

export function buildDashboardSnapshot(
  rawFacilities: FacilityDTO[],
  params: DashboardFilterParams,
): DashboardDatasetSnapshot {
  const scope: PrincipalViewScope = {
    roles: params.roles,
    facilityIds: params.assignedFacilityIds,
    globalScope: params.globalScope,
  };

  const allSourceFacilities =
    rawFacilities.length > 0 ? rawFacilities : FALLBACK_FACILITIES;
  const allMerged = mergeFacilitiesWithMetrics(allSourceFacilities, scope);
  const facilitiesByCode = new Map(
    allSourceFacilities.map((f) => [f.code, f]),
  );

  // Fail closed: non-admins with empty facilityIds see 0 scoped records
  const accessibleFacilities = params.globalScope
    ? allMerged
    : allMerged.filter((r) => params.assignedFacilityIds.includes(r.facility.id));

  const scopedFacilities = params.selectedFacilityId
    ? accessibleFacilities.filter(
        (r) => r.facility.id === params.selectedFacilityId,
      )
    : accessibleFacilities;

  const scopedCodes = new Set(scopedFacilities.map((r) => r.facility.code));

  const allProcurement = buildProcurementAlerts(facilitiesByCode).filter((a) =>
    scopedCodes.has(a.facilityCode),
  );
  const filteredProcurement =
    params.criticality === "ALL"
      ? allProcurement
      : allProcurement.filter((a) => a.criticality === params.criticality);

  const allTransfers = buildAllTransfers(facilitiesByCode).filter(
    (t) =>
      scopedCodes.has(t.donorFacilityCode) ||
      scopedCodes.has(t.recipientFacilityCode),
  );
  const activeTransfers = allTransfers.filter(
    (t) => !["COMPLETED", "REJECTED", "CANCELLED"].includes(t.transfer.status),
  );

  const awaitingApprovalCount = activeTransfers.filter((t) =>
    ["PROPOSED", "PENDING_APPROVAL"].includes(t.transfer.status),
  ).length;
  const inTransitCount = activeTransfers.filter((t) =>
    ["DISPATCHED", "IN_TRANSIT", "PARTIALLY_RECEIVED"].includes(
      t.transfer.status,
    ),
  ).length;

  const expiryDistribution = buildExpiryDistribution(
    scopedFacilities,
    params.horizonDays,
  );
  const expiryRiskBatches = expiryDistribution
    .filter(
      (b) =>
        b.id === "EXPIRED" ||
        b.id === "IMMINENT_15" ||
        (params.horizonDays >= 14 && b.id === "NEAR_30"),
    )
    .reduce((sum, b) => sum + b.batchCount, 0);
  const expiredBatchCount =
    expiryDistribution.find((b) => b.id === "EXPIRED")?.batchCount ?? 0;

  const baseCritical = scopedFacilities.reduce(
    (sum, r) => sum + r.criticalShortageCount,
    0,
  );
  const baseHigh = scopedFacilities.reduce(
    (sum, r) => sum + r.highShortageCount,
    0,
  );

  // Reflect criticality and horizon filtering in shortage KPI
  const criticalShortageCount =
    params.criticality === "CRITICAL"
      ? baseCritical
      : params.criticality === "HIGH"
        ? baseHigh
        : params.criticality === "NORMAL" || params.criticality === "LOW"
          ? 0
          : baseCritical + (params.horizonDays === 30 ? 1 : 0);

  // Total distinct medicines in scope (network catalogue = 30 when multi-facility, else max stocked)
  const totalMedicines =
    scopedFacilities.length === 0
      ? 0
      : scopedFacilities.length >= 4
        ? 30
        : Math.max(
            ...scopedFacilities.map(
              (r) => MEDICINE_COUNTS_BY_FACILITY[r.facility.code] ?? r.stockedMedicineCount,
            ),
          );

  const trackedBatches = scopedFacilities.reduce(
    (sum, r) => sum + (BATCH_COUNTS_BY_FACILITY[r.facility.code] ?? 20),
    0,
  );

  const recentActivity = buildRecentActivity(facilitiesByCode).filter((a) =>
    scopedCodes.has(a.facilityCode),
  );

  const topCriticalHighlights: DashboardDatasetSnapshot["topCriticalHighlights"] = [];
  const facA = scopedCodes.has("DEMO-A") ? facilitiesByCode.get("DEMO-A") : undefined;
  if (facA) {
    topCriticalHighlights.push(
      {
        facilityId: facA.id,
        facilityCode: "DEMO-A",
        medicineCode: "SYN-MED-05",
        medicineName: "Epinephrine 1mg/mL",
        daysOfSupply: 1.0,
      },
      {
        facilityId: facA.id,
        facilityCode: "DEMO-A",
        medicineCode: "SYN-MED-02",
        medicineName: "Ceftriaxone 1g Vial",
        daysOfSupply: 1.5,
      },
      {
        facilityId: facA.id,
        facilityCode: "DEMO-A",
        medicineCode: "SYN-MED-04",
        medicineName: "Insulin Glargine Pen",
        daysOfSupply: 2.0,
      },
    );
  }
  const facF = scopedCodes.has("DEMO-F") ? facilitiesByCode.get("DEMO-F") : undefined;
  if (facF) {
    topCriticalHighlights.push({
      facilityId: facF.id,
      facilityCode: "DEMO-F",
      medicineCode: "SYN-MED-07",
      medicineName: "Norepinephrine Vial (4× Surge)",
      daysOfSupply: 2.0,
    });
  }

  return {
    kpis: {
      totalFacilities: scopedFacilities.length,
      totalMedicines,
      trackedBatches,
      criticalShortageCount,
      highShortageCount: baseHigh,
      expiryRiskCount: expiryRiskBatches,
      expiredBatchCount,
      pendingTransferCount: activeTransfers.length,
      awaitingApprovalTransferCount: awaitingApprovalCount,
      inTransitTransferCount: inTransitCount,
      procurementAlertCount: filteredProcurement.length,
    },
    facilityHealth: scopedFacilities,
    stockoutTrend: buildStockoutTrend(
      scopedFacilities,
      params.horizonDays,
      params.criticality,
    ),
    expiryDistribution,
    procurementAlerts: filteredProcurement,
    activeTransfers,
    recentActivity,
    topCriticalHighlights,
  };
}
