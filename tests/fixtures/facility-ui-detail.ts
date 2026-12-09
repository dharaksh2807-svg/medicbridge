// Retained synthetic preview data for UI tests. Production uses authoritative hydration.
import type {
  BatchDTO,
  DailyConsumptionPoint,
  FacilityConsumptionSeries,
  FacilityDTO,
  FacilityExpiryAlert,
  FacilityMedicineStockRow,
  FacilityOperationalDetail,
  FacilityShortageAlert,
  FacilityTransferRow,
  LedgerEntryDTO,
  PrincipalViewScope,
} from "@/contracts/facility-views";

import {
  FALLBACK_FACILITIES,
  MOCK_MEDICINES,
  MOCK_SCENARIO_AS_OF,
  buildAllTransfers,
  mergeFacilitiesWithMetrics,
} from "@/components/facilities/mock-facilities-data";
const MOCK_SCENARIO_DATE = "2026-12-06";
function makeSeries(
  daysCount: number,
  dailyQtyFn: (dayIndex: number) => number | null,
  baselineAdu: number,
  surgeStartDay?: number,
): DailyConsumptionPoint[] {
  const baseMs = Date.parse(MOCK_SCENARIO_AS_OF);
  const points: DailyConsumptionPoint[] = [];
  for (let offset = -daysCount; offset <= -1; offset += 1) {
    const dayDate = new Date(baseMs + offset * 86_400_000);
    const iso = dayDate.toISOString().slice(0, 10);
    const label = iso.slice(5);
    const qty = dailyQtyFn(offset);
    points.push({
      date: iso,
      label,
      quantity: qty,
      baselineAdu,
      isMissing: qty === null,
      isSurge: surgeStartDay !== undefined && offset >= surgeStartDay,
    });
  }
  return points;
}

function createBatch(
  id: string,
  facilityId: string,
  medicineId: string,
  batchNumber: string,
  expiryDate: string,
  qualityStatus: string,
  physical: number,
  reserved: number,
  quarantined: number,
  expired: number,
): BatchDTO {
  const usable =
    qualityStatus === "RELEASED" && expiryDate >= MOCK_SCENARIO_DATE
      ? Math.max(0, physical - reserved - quarantined - expired)
      : 0;
  return {
    id,
    facilityId,
    medicineId,
    batchNumber,
    expiryDate,
    qualityStatus,
    physicalQuantity: physical,
    reservedQuantity: reserved,
    quarantinedQuantity: quarantined,
    expiredQuantity: expired,
    usableAvailableQuantity: usable,
  };
}

function buildFacilityStockSummary(
  facility: FacilityDTO,
): FacilityMedicineStockRow[] {
  const code = facility.code;
  const fid = facility.id;

  if (code === "DEMO-A") {
    return [
      {
        medicine: MOCK_MEDICINES["SYN-MED-05"],
        position: {
          facilityId: fid,
          medicineId: MOCK_MEDICINES["SYN-MED-05"].id,
          physicalQuantity: 8,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
          usableAvailableQuantity: 8,
          inTransitInboundQuantity: 0,
          asOf: MOCK_SCENARIO_AS_OF,
        },
        safetyStockQuantity: 24,
        averageDailyUsage: 8.0,
        daysOfSupply: 1.0,
        dataQuality: "SUFFICIENT",
        projectedStockoutAt: "2026-12-07T00:00:00.000Z",
        safetyStockBreachAt: "2026-12-06T00:00:00.000Z",
        openProposedQuantity: 0,
        urgencyTier: "CRITICAL_IMMINENT",
        surplusAvailableQuantity: 0,
        expiringSoonQuantity: 0,
        stockStatus: "SHORTAGE",
        batches: [
          createBatch(
            "40000000-0000-4000-8000-000000000101",
            fid,
            MOCK_MEDICINES["SYN-MED-05"].id,
            "B-A-M05-01",
            "2027-03-10",
            "RELEASED",
            8,
            0,
            0,
            0,
          ),
        ],
      },
      {
        medicine: MOCK_MEDICINES["SYN-MED-02"],
        position: {
          facilityId: fid,
          medicineId: MOCK_MEDICINES["SYN-MED-02"].id,
          physicalQuantity: 18,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 6,
          usableAvailableQuantity: 12,
          inTransitInboundQuantity: 0,
          asOf: MOCK_SCENARIO_AS_OF,
        },
        safetyStockQuantity: 24,
        averageDailyUsage: 8.0,
        daysOfSupply: 1.5,
        dataQuality: "SUFFICIENT",
        projectedStockoutAt: "2026-12-08T00:00:00.000Z",
        safetyStockBreachAt: "2026-12-06T00:00:00.000Z",
        openProposedQuantity: 0,
        urgencyTier: "CRITICAL_IMMINENT",
        surplusAvailableQuantity: 0,
        expiringSoonQuantity: 6,
        stockStatus: "SHORTAGE",
        batches: [
          createBatch(
            "40000000-0000-4000-8000-000000000102",
            fid,
            MOCK_MEDICINES["SYN-MED-02"].id,
            "B-A-M02-01",
            "2027-01-20",
            "RELEASED",
            12,
            0,
            0,
            0,
          ),
          createBatch(
            "40000000-0000-4000-8000-000000000103",
            fid,
            MOCK_MEDICINES["SYN-MED-02"].id,
            "B-A-M02-02",
            "2026-12-04",
            "EXPIRED",
            6,
            0,
            0,
            6,
          ),
        ],
      },
      {
        medicine: MOCK_MEDICINES["SYN-MED-04"],
        position: {
          facilityId: fid,
          medicineId: MOCK_MEDICINES["SYN-MED-04"].id,
          physicalQuantity: 10,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
          usableAvailableQuantity: 10,
          inTransitInboundQuantity: 0,
          asOf: MOCK_SCENARIO_AS_OF,
        },
        safetyStockQuantity: 15,
        averageDailyUsage: 5.0,
        daysOfSupply: 2.0,
        dataQuality: "SUFFICIENT",
        projectedStockoutAt: "2026-12-08T00:00:00.000Z",
        safetyStockBreachAt: "2026-12-06T00:00:00.000Z",
        openProposedQuantity: 0,
        urgencyTier: "CRITICAL_IMMINENT",
        surplusAvailableQuantity: 0,
        expiringSoonQuantity: 0,
        stockStatus: "SHORTAGE",
        batches: [
          createBatch(
            "40000000-0000-4000-8000-000000000104",
            fid,
            MOCK_MEDICINES["SYN-MED-04"].id,
            "B-A-M04-01",
            "2027-02-15",
            "RELEASED",
            10,
            0,
            0,
            0,
          ),
        ],
      },
      {
        medicine: MOCK_MEDICINES["DEMO-X"],
        position: {
          facilityId: fid,
          medicineId: MOCK_MEDICINES["DEMO-X"].id,
          physicalQuantity: 20,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
          usableAvailableQuantity: 20,
          inTransitInboundQuantity: 0,
          asOf: MOCK_SCENARIO_AS_OF,
        },
        safetyStockQuantity: 10,
        averageDailyUsage: 5.0,
        daysOfSupply: 4.0,
        dataQuality: "SUFFICIENT",
        projectedStockoutAt: "2026-12-10T00:00:00.000Z",
        safetyStockBreachAt: "2026-12-09T00:00:00.000Z",
        openProposedQuantity: 25,
        urgencyTier: "HIGH",
        surplusAvailableQuantity: 0,
        expiringSoonQuantity: 10,
        stockStatus: "SHORTAGE",
        batches: [
          createBatch(
            "40000000-0000-4000-8000-000000000105",
            fid,
            MOCK_MEDICINES["DEMO-X"].id,
            "DEMO-0-0",
            "2026-12-16",
            "RELEASED",
            10,
            0,
            0,
            0,
          ),
          createBatch(
            "40000000-0000-4000-8000-000000000106",
            fid,
            MOCK_MEDICINES["DEMO-X"].id,
            "DEMO-0-1",
            "2027-06-04",
            "RELEASED",
            10,
            0,
            0,
            0,
          ),
        ],
      },
      {
        medicine: MOCK_MEDICINES["SYN-MED-06"],
        position: {
          facilityId: fid,
          medicineId: MOCK_MEDICINES["SYN-MED-06"].id,
          physicalQuantity: 420,
          reservedQuantity: 0,
          quarantinedQuantity: 20,
          expiredQuantity: 0,
          usableAvailableQuantity: 400,
          inTransitInboundQuantity: 100,
          asOf: MOCK_SCENARIO_AS_OF,
        },
        safetyStockQuantity: 120,
        averageDailyUsage: 18.0,
        daysOfSupply: 22.2,
        dataQuality: "SUFFICIENT",
        projectedStockoutAt: null,
        safetyStockBreachAt: null,
        openProposedQuantity: 0,
        urgencyTier: "LOW",
        surplusAvailableQuantity: 0,
        expiringSoonQuantity: 0,
        stockStatus: "HEALTHY",
        batches: [
          createBatch(
            "40000000-0000-4000-8000-000000000107",
            fid,
            MOCK_MEDICINES["SYN-MED-06"].id,
            "B-A-M06-01",
            "2027-08-20",
            "RELEASED",
            420,
            0,
            20,
            0,
          ),
        ],
      },
    ];
  }

  if (code === "DEMO-B") {
    return [
      {
        medicine: MOCK_MEDICINES["DEMO-X"],
        position: {
          facilityId: fid,
          medicineId: MOCK_MEDICINES["DEMO-X"].id,
          physicalQuantity: 100,
          reservedQuantity: 0,
          quarantinedQuantity: 20,
          expiredQuantity: 0,
          usableAvailableQuantity: 80,
          inTransitInboundQuantity: 0,
          asOf: MOCK_SCENARIO_AS_OF,
        },
        safetyStockQuantity: 30,
        averageDailyUsage: 1.0,
        daysOfSupply: 80.0,
        dataQuality: "SUFFICIENT",
        projectedStockoutAt: null,
        safetyStockBreachAt: null,
        openProposedQuantity: 0,
        urgencyTier: "LOW",
        surplusAvailableQuantity: 43,
        expiringSoonQuantity: 40,
        stockStatus: "SURPLUS",
        batches: [
          createBatch(
            "40000000-0000-4000-8000-000000000201",
            fid,
            MOCK_MEDICINES["DEMO-X"].id,
            "DEMO-1-0",
            "2026-12-16",
            "RELEASED",
            40,
            0,
            0,
            0,
          ),
          createBatch(
            "40000000-0000-4000-8000-000000000202",
            fid,
            MOCK_MEDICINES["DEMO-X"].id,
            "DEMO-1-1",
            "2027-06-04",
            "RELEASED",
            60,
            0,
            20,
            0,
          ),
        ],
      },
      {
        medicine: MOCK_MEDICINES["SYN-MED-05"],
        position: {
          facilityId: fid,
          medicineId: MOCK_MEDICINES["SYN-MED-05"].id,
          physicalQuantity: 120,
          reservedQuantity: 10,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
          usableAvailableQuantity: 110,
          inTransitInboundQuantity: 0,
          asOf: MOCK_SCENARIO_AS_OF,
        },
        safetyStockQuantity: 25,
        averageDailyUsage: 2.0,
        daysOfSupply: 55.0,
        dataQuality: "SUFFICIENT",
        projectedStockoutAt: null,
        safetyStockBreachAt: null,
        openProposedQuantity: 0,
        urgencyTier: "LOW",
        surplusAvailableQuantity: 71,
        expiringSoonQuantity: 0,
        stockStatus: "SURPLUS",
        batches: [
          createBatch(
            "40000000-0000-4000-8000-000000000203",
            fid,
            MOCK_MEDICINES["SYN-MED-05"].id,
            "B-B-M05-01",
            "2027-04-30",
            "RELEASED",
            120,
            10,
            0,
            0,
          ),
        ],
      },
      {
        medicine: MOCK_MEDICINES["SYN-MED-04"],
        position: {
          facilityId: fid,
          medicineId: MOCK_MEDICINES["SYN-MED-04"].id,
          physicalQuantity: 96,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
          usableAvailableQuantity: 96,
          inTransitInboundQuantity: 0,
          asOf: MOCK_SCENARIO_AS_OF,
        },
        safetyStockQuantity: 30,
        averageDailyUsage: 3.0,
        daysOfSupply: 32.0,
        dataQuality: "SUFFICIENT",
        projectedStockoutAt: null,
        safetyStockBreachAt: null,
        openProposedQuantity: 0,
        urgencyTier: "LOW",
        surplusAvailableQuantity: 45,
        expiringSoonQuantity: 20,
        stockStatus: "SURPLUS",
        batches: [
          createBatch(
            "40000000-0000-4000-8000-000000000204",
            fid,
            MOCK_MEDICINES["SYN-MED-04"].id,
            "B-B-M04-01",
            "2026-12-28",
            "RELEASED",
            20,
            0,
            0,
            0,
          ),
          createBatch(
            "40000000-0000-4000-8000-000000000205",
            fid,
            MOCK_MEDICINES["SYN-MED-04"].id,
            "B-B-M04-02",
            "2027-07-12",
            "RELEASED",
            76,
            0,
            0,
            0,
          ),
        ],
      },
    ];
  }

  if (code === "DEMO-D") {
    return [
      {
        medicine: MOCK_MEDICINES["SYN-MED-02"],
        position: {
          facilityId: fid,
          medicineId: MOCK_MEDICINES["SYN-MED-02"].id,
          physicalQuantity: 190,
          reservedQuantity: 10,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
          usableAvailableQuantity: 180,
          inTransitInboundQuantity: 0,
          asOf: MOCK_SCENARIO_AS_OF,
        },
        safetyStockQuantity: 40,
        averageDailyUsage: 4.0,
        daysOfSupply: 45.0,
        dataQuality: "SUFFICIENT",
        projectedStockoutAt: null,
        safetyStockBreachAt: null,
        openProposedQuantity: 0,
        urgencyTier: "LOW",
        surplusAvailableQuantity: 112,
        expiringSoonQuantity: 0,
        stockStatus: "SURPLUS",
        batches: [
          createBatch(
            "40000000-0000-4000-8000-000000000401",
            fid,
            MOCK_MEDICINES["SYN-MED-02"].id,
            "B-D-M02-01",
            "2027-02-04",
            "RELEASED",
            110,
            10,
            0,
            0,
          ),
          createBatch(
            "40000000-0000-4000-8000-000000000402",
            fid,
            MOCK_MEDICINES["SYN-MED-02"].id,
            "B-D-M02-02",
            "2027-08-03",
            "RELEASED",
            80,
            0,
            0,
            0,
          ),
        ],
      },
      {
        medicine: MOCK_MEDICINES["SYN-MED-04"],
        position: {
          facilityId: fid,
          medicineId: MOCK_MEDICINES["SYN-MED-04"].id,
          physicalQuantity: 140,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
          usableAvailableQuantity: 140,
          inTransitInboundQuantity: 0,
          asOf: MOCK_SCENARIO_AS_OF,
        },
        safetyStockQuantity: 30,
        averageDailyUsage: 3.0,
        daysOfSupply: 46.7,
        dataQuality: "SUFFICIENT",
        projectedStockoutAt: null,
        safetyStockBreachAt: null,
        openProposedQuantity: 0,
        urgencyTier: "LOW",
        surplusAvailableQuantity: 89,
        expiringSoonQuantity: 0,
        stockStatus: "SURPLUS",
        batches: [
          createBatch(
            "40000000-0000-4000-8000-000000000403",
            fid,
            MOCK_MEDICINES["SYN-MED-04"].id,
            "B-D-M04-01",
            "2027-05-01",
            "RELEASED",
            140,
            0,
            0,
            0,
          ),
        ],
      },
      {
        medicine: MOCK_MEDICINES["SYN-MED-07"],
        position: {
          facilityId: fid,
          medicineId: MOCK_MEDICINES["SYN-MED-07"].id,
          physicalQuantity: 130,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
          usableAvailableQuantity: 130,
          inTransitInboundQuantity: 0,
          asOf: MOCK_SCENARIO_AS_OF,
        },
        safetyStockQuantity: 27,
        averageDailyUsage: 2.0,
        daysOfSupply: 65.0,
        dataQuality: "SUFFICIENT",
        projectedStockoutAt: null,
        safetyStockBreachAt: null,
        openProposedQuantity: 0,
        urgencyTier: "LOW",
        surplusAvailableQuantity: 89,
        expiringSoonQuantity: 0,
        stockStatus: "SURPLUS",
        batches: [
          createBatch(
            "40000000-0000-4000-8000-000000000404",
            fid,
            MOCK_MEDICINES["SYN-MED-07"].id,
            "B-D-M07-01",
            "2027-06-15",
            "RELEASED",
            130,
            0,
            0,
            0,
          ),
        ],
      },
    ];
  }

  if (code === "DEMO-E") {
    return [
      {
        medicine: MOCK_MEDICINES["SYN-MED-03"],
        position: {
          facilityId: fid,
          medicineId: MOCK_MEDICINES["SYN-MED-03"].id,
          physicalQuantity: 240,
          reservedQuantity: 0,
          quarantinedQuantity: 30,
          expiredQuantity: 0,
          usableAvailableQuantity: 210,
          inTransitInboundQuantity: 0,
          asOf: MOCK_SCENARIO_AS_OF,
        },
        safetyStockQuantity: 30,
        averageDailyUsage: 2.0,
        daysOfSupply: 105.0,
        dataQuality: "SUFFICIENT",
        projectedStockoutAt: null,
        safetyStockBreachAt: null,
        openProposedQuantity: 0,
        urgencyTier: "LOW",
        surplusAvailableQuantity: 166,
        expiringSoonQuantity: 90,
        stockStatus: "EXPIRY_RISK",
        batches: [
          createBatch(
            "40000000-0000-4000-8000-000000000501",
            fid,
            MOCK_MEDICINES["SYN-MED-03"].id,
            "B-E-M03-01",
            "2026-12-18",
            "RELEASED",
            90,
            0,
            0,
            0,
          ),
          createBatch(
            "40000000-0000-4000-8000-000000000502",
            fid,
            MOCK_MEDICINES["SYN-MED-03"].id,
            "B-E-M03-02",
            "2027-07-01",
            "RELEASED",
            120,
            0,
            0,
            0,
          ),
          createBatch(
            "40000000-0000-4000-8000-000000000503",
            fid,
            MOCK_MEDICINES["SYN-MED-03"].id,
            "B-E-M03-03",
            "2027-02-10",
            "QUARANTINED",
            30,
            0,
            30,
            0,
          ),
        ],
      },
      {
        medicine: MOCK_MEDICINES["SYN-MED-06"],
        position: {
          facilityId: fid,
          medicineId: MOCK_MEDICINES["SYN-MED-06"].id,
          physicalQuantity: 310,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
          usableAvailableQuantity: 310,
          inTransitInboundQuantity: 0,
          asOf: MOCK_SCENARIO_AS_OF,
        },
        safetyStockQuantity: 90,
        averageDailyUsage: 10.0,
        daysOfSupply: 31.0,
        dataQuality: "SUFFICIENT",
        projectedStockoutAt: null,
        safetyStockBreachAt: null,
        openProposedQuantity: 0,
        urgencyTier: "LOW",
        surplusAvailableQuantity: 150,
        expiringSoonQuantity: 0,
        stockStatus: "HEALTHY",
        batches: [
          createBatch(
            "40000000-0000-4000-8000-000000000504",
            fid,
            MOCK_MEDICINES["SYN-MED-06"].id,
            "B-E-M06-01",
            "2027-09-12",
            "RELEASED",
            310,
            0,
            0,
            0,
          ),
        ],
      },
    ];
  }

  if (code === "DEMO-F") {
    return [
      {
        medicine: MOCK_MEDICINES["SYN-MED-07"],
        position: {
          facilityId: fid,
          medicineId: MOCK_MEDICINES["SYN-MED-07"].id,
          physicalQuantity: 32,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
          usableAvailableQuantity: 32,
          inTransitInboundQuantity: 0,
          asOf: MOCK_SCENARIO_AS_OF,
        },
        safetyStockQuantity: 30,
        averageDailyUsage: 16.0,
        daysOfSupply: 2.0,
        dataQuality: "SUFFICIENT",
        projectedStockoutAt: "2026-12-08T00:00:00.000Z",
        safetyStockBreachAt: "2026-12-07T00:00:00.000Z",
        openProposedQuantity: 0,
        urgencyTier: "CRITICAL_IMMINENT",
        surplusAvailableQuantity: 0,
        expiringSoonQuantity: 0,
        stockStatus: "SHORTAGE",
        batches: [
          createBatch(
            "40000000-0000-4000-8000-000000000601",
            fid,
            MOCK_MEDICINES["SYN-MED-07"].id,
            "B-F-M07-01",
            "2027-03-20",
            "RELEASED",
            32,
            0,
            0,
            0,
          ),
        ],
      },
      {
        medicine: MOCK_MEDICINES["SYN-MED-03"],
        position: {
          facilityId: fid,
          medicineId: MOCK_MEDICINES["SYN-MED-03"].id,
          physicalQuantity: 15,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
          usableAvailableQuantity: 15,
          inTransitInboundQuantity: 0,
          asOf: MOCK_SCENARIO_AS_OF,
        },
        safetyStockQuantity: 20,
        averageDailyUsage: 5.0,
        daysOfSupply: 3.0,
        dataQuality: "SUFFICIENT",
        projectedStockoutAt: "2026-12-09T00:00:00.000Z",
        safetyStockBreachAt: "2026-12-06T00:00:00.000Z",
        openProposedQuantity: 0,
        urgencyTier: "HIGH",
        surplusAvailableQuantity: 0,
        expiringSoonQuantity: 0,
        stockStatus: "SHORTAGE",
        batches: [
          createBatch(
            "40000000-0000-4000-8000-000000000602",
            fid,
            MOCK_MEDICINES["SYN-MED-03"].id,
            "B-F-M03-01",
            "2027-02-28",
            "RELEASED",
            15,
            0,
            0,
            0,
          ),
        ],
      },
      {
        medicine: MOCK_MEDICINES["SYN-MED-10"],
        position: {
          facilityId: fid,
          medicineId: MOCK_MEDICINES["SYN-MED-10"].id,
          physicalQuantity: 220,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
          usableAvailableQuantity: 220,
          inTransitInboundQuantity: 0,
          asOf: MOCK_SCENARIO_AS_OF,
        },
        safetyStockQuantity: 80,
        averageDailyUsage: 11.0,
        daysOfSupply: 20.0,
        dataQuality: "SUFFICIENT",
        projectedStockoutAt: null,
        safetyStockBreachAt: null,
        openProposedQuantity: 0,
        urgencyTier: "LOW",
        surplusAvailableQuantity: 0,
        expiringSoonQuantity: 0,
        stockStatus: "HEALTHY",
        batches: [
          createBatch(
            "40000000-0000-4000-8000-000000000603",
            fid,
            MOCK_MEDICINES["SYN-MED-10"].id,
            "B-F-M10-01",
            "2027-05-15",
            "RELEASED",
            220,
            0,
            0,
            0,
          ),
        ],
      },
    ];
  }

  // Remaining facilities (DEMO-C, DEMO-G, DEMO-H, DEMO-I, DEMO-J)
  const stockRows: FacilityMedicineStockRow[] = [];
  if (code === "DEMO-C") {
    stockRows.push(
      {
        medicine: MOCK_MEDICINES["DEMO-X"],
        position: {
          facilityId: fid,
          medicineId: MOCK_MEDICINES["DEMO-X"].id,
          physicalQuantity: 45,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
          usableAvailableQuantity: 45,
          inTransitInboundQuantity: 0,
          asOf: MOCK_SCENARIO_AS_OF,
        },
        safetyStockQuantity: 25,
        averageDailyUsage: 1.0,
        daysOfSupply: 45.0,
        dataQuality: "SUFFICIENT",
        projectedStockoutAt: null,
        safetyStockBreachAt: null,
        openProposedQuantity: 0,
        urgencyTier: "LOW",
        surplusAvailableQuantity: 13,
        expiringSoonQuantity: 0,
        stockStatus: "SURPLUS",
        batches: [
          createBatch(
            "40000000-0000-4000-8000-000000000301",
            fid,
            MOCK_MEDICINES["DEMO-X"].id,
            "DEMO-2-0",
            "2027-01-12",
            "RELEASED",
            45,
            0,
            0,
            0,
          ),
        ],
      },
      {
        medicine: MOCK_MEDICINES["SYN-MED-04"],
        position: {
          facilityId: fid,
          medicineId: MOCK_MEDICINES["SYN-MED-04"].id,
          physicalQuantity: 60,
          reservedQuantity: 0,
          quarantinedQuantity: 15,
          expiredQuantity: 0,
          usableAvailableQuantity: 45,
          inTransitInboundQuantity: 0,
          asOf: MOCK_SCENARIO_AS_OF,
        },
        safetyStockQuantity: 35,
        averageDailyUsage: 2.0,
        daysOfSupply: 22.5,
        dataQuality: "SUFFICIENT",
        projectedStockoutAt: null,
        safetyStockBreachAt: null,
        openProposedQuantity: 0,
        urgencyTier: "MODERATE",
        surplusAvailableQuantity: 0,
        expiringSoonQuantity: 0,
        stockStatus: "HEALTHY",
        batches: [
          createBatch(
            "40000000-0000-4000-8000-000000000302",
            fid,
            MOCK_MEDICINES["SYN-MED-04"].id,
            "B-C-M04-01",
            "2027-04-10",
            "RELEASED",
            60,
            0,
            15,
            0,
          ),
        ],
      },
    );
  } else if (code === "DEMO-G") {
    stockRows.push(
      {
        medicine: MOCK_MEDICINES["SYN-MED-03"],
        position: {
          facilityId: fid,
          medicineId: MOCK_MEDICINES["SYN-MED-03"].id,
          physicalQuantity: 65,
          reservedQuantity: 0,
          quarantinedQuantity: 15,
          expiredQuantity: 0,
          usableAvailableQuantity: 50,
          inTransitInboundQuantity: 0,
          asOf: MOCK_SCENARIO_AS_OF,
        },
        safetyStockQuantity: 20,
        averageDailyUsage: 1.0,
        daysOfSupply: 50.0,
        dataQuality: "SUFFICIENT",
        projectedStockoutAt: null,
        safetyStockBreachAt: null,
        openProposedQuantity: 0,
        urgencyTier: "LOW",
        surplusAvailableQuantity: 23,
        expiringSoonQuantity: 50,
        stockStatus: "EXPIRY_RISK",
        batches: [
          createBatch(
            "40000000-0000-4000-8000-000000000701",
            fid,
            MOCK_MEDICINES["SYN-MED-03"].id,
            "B-G-M03-01",
            "2026-12-14",
            "RELEASED",
            50,
            0,
            0,
            0,
          ),
          createBatch(
            "40000000-0000-4000-8000-000000000702",
            fid,
            MOCK_MEDICINES["SYN-MED-03"].id,
            "B-G-M03-02",
            "2027-03-01",
            "QUARANTINED",
            15,
            0,
            15,
            0,
          ),
        ],
      },
      {
        medicine: MOCK_MEDICINES["SYN-MED-10"],
        position: {
          facilityId: fid,
          medicineId: MOCK_MEDICINES["SYN-MED-10"].id,
          physicalQuantity: 90,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
          usableAvailableQuantity: 90,
          inTransitInboundQuantity: 0,
          asOf: MOCK_SCENARIO_AS_OF,
        },
        safetyStockQuantity: 35,
        averageDailyUsage: 4.5,
        daysOfSupply: 20.0,
        dataQuality: "LIMITED",
        projectedStockoutAt: null,
        safetyStockBreachAt: null,
        openProposedQuantity: 0,
        urgencyTier: "LOW",
        surplusAvailableQuantity: 0,
        expiringSoonQuantity: 0,
        stockStatus: "HEALTHY",
        batches: [
          createBatch(
            "40000000-0000-4000-8000-000000000703",
            fid,
            MOCK_MEDICINES["SYN-MED-10"].id,
            "B-G-M10-01",
            "2027-06-22",
            "RELEASED",
            90,
            0,
            0,
            0,
          ),
        ],
      },
    );
  } else if (code === "DEMO-H") {
    stockRows.push({
      medicine: MOCK_MEDICINES["SYN-MED-04"],
      position: {
        facilityId: fid,
        medicineId: MOCK_MEDICINES["SYN-MED-04"].id,
        physicalQuantity: 40,
        reservedQuantity: 0,
        quarantinedQuantity: 0,
        expiredQuantity: 0,
        usableAvailableQuantity: 40,
        inTransitInboundQuantity: 0,
        asOf: MOCK_SCENARIO_AS_OF,
      },
      safetyStockQuantity: 40,
      averageDailyUsage: 1.0,
      daysOfSupply: 40.0,
      dataQuality: "SUFFICIENT",
      projectedStockoutAt: null,
      safetyStockBreachAt: null,
      openProposedQuantity: 0,
      urgencyTier: "LOW",
      surplusAvailableQuantity: 0,
      expiringSoonQuantity: 0,
      stockStatus: "HEALTHY",
      batches: [
        createBatch(
          "40000000-0000-4000-8000-000000000801",
          fid,
          MOCK_MEDICINES["SYN-MED-04"].id,
          "B-H-M04-01",
          "2027-05-19",
          "RELEASED",
          40,
          0,
          0,
          0,
        ),
      ],
    });
  } else if (code === "DEMO-I") {
    stockRows.push({
      medicine: MOCK_MEDICINES["SYN-MED-05"],
      position: {
        facilityId: fid,
        medicineId: MOCK_MEDICINES["SYN-MED-05"].id,
        physicalQuantity: 245,
        reservedQuantity: 0,
        quarantinedQuantity: 0,
        expiredQuantity: 0,
        usableAvailableQuantity: 245,
        inTransitInboundQuantity: 0,
        asOf: MOCK_SCENARIO_AS_OF,
      },
      safetyStockQuantity: 30,
      averageDailyUsage: 2.0,
      daysOfSupply: 122.5,
      dataQuality: "SUFFICIENT",
      projectedStockoutAt: null,
      safetyStockBreachAt: null,
      openProposedQuantity: 0,
      urgencyTier: "LOW",
      surplusAvailableQuantity: 200,
      expiringSoonQuantity: 0,
      stockStatus: "SURPLUS",
      batches: [
        createBatch(
          "40000000-0000-4000-8000-000000000901",
          fid,
          MOCK_MEDICINES["SYN-MED-05"].id,
          "B-I-M05-01",
          "2027-09-30",
          "RELEASED",
          245,
          0,
          0,
          0,
        ),
      ],
    });
  } else {
    stockRows.push({
      medicine: MOCK_MEDICINES["SYN-MED-06"],
      position: {
        facilityId: fid,
        medicineId: MOCK_MEDICINES["SYN-MED-06"].id,
        physicalQuantity: 260,
        reservedQuantity: 0,
        quarantinedQuantity: 0,
        expiredQuantity: 0,
        usableAvailableQuantity: 260,
        inTransitInboundQuantity: 0,
        asOf: MOCK_SCENARIO_AS_OF,
      },
      safetyStockQuantity: 80,
      averageDailyUsage: 9.0,
      daysOfSupply: 28.9,
      dataQuality: "SUFFICIENT",
      projectedStockoutAt: null,
      safetyStockBreachAt: null,
      openProposedQuantity: 0,
      urgencyTier: "LOW",
      surplusAvailableQuantity: 64,
      expiringSoonQuantity: 0,
      stockStatus: "HEALTHY",
      batches: [
        createBatch(
          "40000000-0000-4000-8000-000000001001",
          fid,
          MOCK_MEDICINES["SYN-MED-06"].id,
          "B-J-M06-01",
          "2027-07-31",
          "RELEASED",
          260,
          0,
          0,
          0,
        ),
      ],
    });
  }

  return stockRows;
}

const SHORTAGES_BY_FACILITY_CODE: Record<string, FacilityShortageAlert[]> = {
  "DEMO-A": [
    {
      id: "sh-a-m05",
      facilityCode: "DEMO-A",
      medicine: MOCK_MEDICINES["SYN-MED-05"],
      usableAvailableQuantity: 8,
      safetyStockQuantity: 24,
      confirmedInboundQuantity: 0,
      openProposedQuantity: 0,
      averageDailyUsage: 8.0,
      daysOfSupply: 1.0,
      projectedStockoutAt: "2026-12-07T00:00:00.000Z",
      safetyStockBreachAt: "2026-12-06T00:00:00.000Z",
      recipientNeedQuantity: 64,
      urgencyTier: "CRITICAL_IMMINENT",
      dataQuality: "SUFFICIENT",
      reasonCodes: ["SAFETY_STOCK_BREACHED", "IMMINENT_STOCKOUT_24H"],
      recommendedPath: "REDISTRIBUTE",
      recommendedSummary:
        "DEMO-B feasible (64 units, 4.5 km road, 99m ETA, +1161m deadline margin). Distant DEMO-I rejected (DEADLINE_MISSED -90m).",
      donorCandidateCode: "DEMO-B",
      donorCandidateName: "Synthetic North District Hospital",
      estimatedEtaMinutes: 99,
      estimatedCostMinor: 28100,
      provenance: "ESTIMATED",
    },
    {
      id: "sh-a-m02",
      facilityCode: "DEMO-A",
      medicine: MOCK_MEDICINES["SYN-MED-02"],
      usableAvailableQuantity: 12,
      safetyStockQuantity: 24,
      confirmedInboundQuantity: 0,
      openProposedQuantity: 0,
      averageDailyUsage: 8.0,
      daysOfSupply: 1.5,
      projectedStockoutAt: "2026-12-08T00:00:00.000Z",
      safetyStockBreachAt: "2026-12-06T00:00:00.000Z",
      recipientNeedQuantity: 68,
      urgencyTier: "CRITICAL_IMMINENT",
      dataQuality: "SUFFICIENT",
      reasonCodes: ["SAFETY_STOCK_BREACHED", "DRAFT_PO_EXCLUDED_FROM_INBOUND"],
      recommendedPath: "REDISTRIBUTE",
      recommendedSummary:
        "DEMO-D feasible (68 units from B-D-M02-01, 15.2 km road, 105m ETA, +2655m margin). PO-DRAFT-01 excluded until approved.",
      donorCandidateCode: "DEMO-D",
      donorCandidateName: "Synthetic West Regional Depot",
      estimatedEtaMinutes: 105,
      estimatedCostMinor: 47360,
      provenance: "ESTIMATED",
    },
    {
      id: "sh-a-m04",
      facilityCode: "DEMO-A",
      medicine: MOCK_MEDICINES["SYN-MED-04"],
      usableAvailableQuantity: 10,
      safetyStockQuantity: 15,
      confirmedInboundQuantity: 0,
      openProposedQuantity: 0,
      averageDailyUsage: 5.0,
      daysOfSupply: 2.0,
      projectedStockoutAt: "2026-12-08T00:00:00.000Z",
      safetyStockBreachAt: "2026-12-06T00:00:00.000Z",
      recipientNeedQuantity: 40,
      urgencyTier: "CRITICAL_IMMINENT",
      dataQuality: "SUFFICIENT",
      reasonCodes: ["COLD_CHAIN_REQUIRED", "SAFETY_STOCK_BREACHED"],
      recommendedPath: "REDISTRIBUTE",
      recommendedSummary:
        "DEMO-D feasible with 2–8°C Cold-Chain Van (40 units, 115m ETA <= 240m cold-chain limit, ₹1,111.00 simulated).",
      donorCandidateCode: "DEMO-D",
      donorCandidateName: "Synthetic West Regional Depot",
      estimatedEtaMinutes: 115,
      estimatedCostMinor: 111100,
      provenance: "ESTIMATED",
    },
    {
      id: "sh-a-x",
      facilityCode: "DEMO-A",
      medicine: MOCK_MEDICINES["DEMO-X"],
      usableAvailableQuantity: 20,
      safetyStockQuantity: 10,
      confirmedInboundQuantity: 0,
      openProposedQuantity: 25,
      averageDailyUsage: 5.0,
      daysOfSupply: 4.0,
      projectedStockoutAt: "2026-12-10T00:00:00.000Z",
      safetyStockBreachAt: "2026-12-09T00:00:00.000Z",
      recipientNeedQuantity: 25,
      urgencyTier: "HIGH",
      dataQuality: "SUFFICIENT",
      reasonCodes: ["OPEN_PROPOSAL_UNCONFIRMED", "PROJECTED_BREACH_72H"],
      recommendedPath: "REDISTRIBUTE",
      recommendedSummary:
        "Rank #1 donor DEMO-B (25 units, 74m ETA, ₹281.00 simulated). Open TRF-DEMO-001 awaits donor approval.",
      donorCandidateCode: "DEMO-B",
      donorCandidateName: "Synthetic North District Hospital",
      estimatedEtaMinutes: 74,
      estimatedCostMinor: 28100,
      provenance: "ESTIMATED",
    },
  ],
  "DEMO-F": [
    {
      id: "sh-f-m07",
      facilityCode: "DEMO-F",
      medicine: MOCK_MEDICINES["SYN-MED-07"],
      usableAvailableQuantity: 32,
      safetyStockQuantity: 30,
      confirmedInboundQuantity: 0,
      openProposedQuantity: 0,
      averageDailyUsage: 16.0,
      daysOfSupply: 2.0,
      projectedStockoutAt: "2026-12-08T00:00:00.000Z",
      safetyStockBreachAt: "2026-12-07T00:00:00.000Z",
      recipientNeedQuantity: 110,
      urgencyTier: "CRITICAL_IMMINENT",
      dataQuality: "SUFFICIENT",
      reasonCodes: ["DEMAND_SURGE_4X", "SUBMITTED_PO_EXCLUDED_FROM_INBOUND"],
      recommendedPath: "PROCURE",
      recommendedSummary:
        "DEMO-D covers 89 units (max donor surplus, 102m ETA); remaining 21-unit gap requires PO escalation.",
      donorCandidateCode: "DEMO-D",
      donorCandidateName: "Synthetic West Regional Depot",
      estimatedEtaMinutes: 102,
      estimatedCostMinor: 44120,
      provenance: "ESTIMATED",
    },
    {
      id: "sh-f-m03",
      facilityCode: "DEMO-F",
      medicine: MOCK_MEDICINES["SYN-MED-03"],
      usableAvailableQuantity: 15,
      safetyStockQuantity: 20,
      confirmedInboundQuantity: 0,
      openProposedQuantity: 0,
      averageDailyUsage: 5.0,
      daysOfSupply: 3.0,
      projectedStockoutAt: "2026-12-09T00:00:00.000Z",
      safetyStockBreachAt: "2026-12-06T00:00:00.000Z",
      recipientNeedQuantity: 35,
      urgencyTier: "HIGH",
      dataQuality: "SUFFICIENT",
      reasonCodes: ["MIN_SHELF_LIFE_10D", "SAFETY_STOCK_BREACHED"],
      recommendedPath: "REDISTRIBUTE",
      recommendedSummary:
        "DEMO-E feasible (35 units from near-expiry B-E-M03-01 @ +12d shelf life, 85m ETA, ₹363.80 simulated).",
      donorCandidateCode: "DEMO-E",
      donorCandidateName: "Synthetic South Care Hospital",
      estimatedEtaMinutes: 85,
      estimatedCostMinor: 36380,
      provenance: "ESTIMATED",
    },
  ],
};

function buildExpiryAlertsForFacility(
  facility: FacilityDTO,
  stockRows: FacilityMedicineStockRow[],
): FacilityExpiryAlert[] {
  const alerts: FacilityExpiryAlert[] = [];
  const asOfMs = Date.parse(MOCK_SCENARIO_DATE);

  for (const row of stockRows) {
    let rank = 1;
    for (const batch of row.batches) {
      const expMs = Date.parse(batch.expiryDate);
      const daysToExpiry = Math.round((expMs - asOfMs) / 86_400_000);
      if (daysToExpiry > 60 && batch.expiredQuantity === 0) continue;

      const isExpired = daysToExpiry < 0 || batch.expiredQuantity > 0;
      const exposureStatus: FacilityExpiryAlert["exposureStatus"] = isExpired
        ? "EXPIRED"
        : daysToExpiry <= 15
          ? "IMMINENT"
          : daysToExpiry <= 30
            ? "NEAR_TERM"
            : "WATCH";

      const projectedLocal = isExpired
        ? 0
        : Math.min(
            batch.usableAvailableQuantity,
            Math.max(
              0,
              Math.floor(row.averageDailyUsage * Math.max(0, daysToExpiry)),
            ),
          );
      const potentiallyUnused = Math.max(
        0,
        batch.usableAvailableQuantity - projectedLocal,
      );

      let recommendedAction: FacilityExpiryAlert["recommendedAction"] =
        "MONITOR";
      if (isExpired) recommendedAction = "QUARANTINE_OR_WRITEOFF";
      else if (potentiallyUnused > 0 && row.surplusAvailableQuantity > 0)
        recommendedAction = "REDISTRIBUTE_SURPLUS";
      else if (daysToExpiry <= 30) recommendedAction = "PRIORITIZE_FEFO";

      alerts.push({
        id: `exp-${facility.code}-${batch.batchNumber}`,
        facilityCode: facility.code,
        batch,
        medicine: row.medicine,
        daysToExpiry,
        fefoRank: rank,
        projectedLocalConsumption: projectedLocal,
        potentiallyUnusedQuantity: potentiallyUnused,
        exposureStatus,
        recommendedAction,
        provenance: isExpired ? "VERIFIED" : "ESTIMATED",
      });
      rank += 1;
    }
  }

  return alerts.sort((a, b) => a.daysToExpiry - b.daysToExpiry);
}

function buildConsumptionSeriesForFacility(
  facility: FacilityDTO,
): FacilityConsumptionSeries[] {
  const code = facility.code;

  if (code === "DEMO-A") {
    return [
      {
        medicineId: MOCK_MEDICINES["DEMO-X"].id,
        medicineCode: "DEMO-X",
        medicineName: "Medicine X (Synthetic)",
        unitOfMeasure: "TABLET",
        method: "ROLLING_AVERAGE",
        averageDailyUsage: 5.0,
        baselineAdu: 5.0,
        surgeRatio: 1.0,
        dataQuality: "SUFFICIENT",
        notes: "Steady 90-day consumption averaging 5.0 tablets/day.",
        points: makeSeries(
          30,
          (offset) => (offset % 5 === 0 ? 6 : offset % 5 === 1 ? 4 : 5),
          5.0,
        ),
      },
      {
        medicineId: MOCK_MEDICINES["SYN-MED-02"].id,
        medicineCode: "SYN-MED-02",
        medicineName: "Ceftriaxone Sodium 1g Vial",
        unitOfMeasure: "VIAL",
        method: "ROLLING_AVERAGE",
        averageDailyUsage: 8.0,
        baselineAdu: 8.0,
        surgeRatio: 1.0,
        dataQuality: "SUFFICIENT",
        notes:
          "High baseline consumption across inpatient wards (8.0 vials/day).",
        points: makeSeries(
          30,
          (offset) => (offset % 4 === 0 ? 9 : offset % 4 === 2 ? 7 : 8),
          8.0,
        ),
      },
      {
        medicineId: MOCK_MEDICINES["SYN-MED-05"].id,
        medicineCode: "SYN-MED-05",
        medicineName: "Epinephrine 1mg/mL Ampoule",
        unitOfMeasure: "AMPOULE",
        method: "ROLLING_AVERAGE",
        averageDailyUsage: 8.0,
        baselineAdu: 8.0,
        surgeRatio: 1.0,
        dataQuality: "SUFFICIENT",
        notes:
          "Emergency care demand averaging 8.0 ampoules/day; 1.0 day supply left.",
        points: makeSeries(
          30,
          (offset) => (offset % 3 === 0 ? 9 : offset % 3 === 1 ? 7 : 8),
          8.0,
        ),
      },
    ];
  }

  if (code === "DEMO-F") {
    return [
      {
        medicineId: MOCK_MEDICINES["SYN-MED-07"].id,
        medicineCode: "SYN-MED-07",
        medicineName: "Norepinephrine 4mg/4mL Vial",
        unitOfMeasure: "VIAL",
        method: "EXPONENTIAL_SMOOTHING",
        averageDailyUsage: 16.0,
        baselineAdu: 4.0,
        surgeRatio: 4.0,
        dataQuality: "SUFFICIENT",
        notes:
          "Active 4.0x demand surge over last 7 days (16/day vs 4/day prior baseline).",
        points: makeSeries(
          30,
          (offset) => (offset >= -7 ? 16 : offset % 2 === 0 ? 4 : 4),
          4.0,
          -7,
        ),
      },
      {
        medicineId: MOCK_MEDICINES["SYN-MED-03"].id,
        medicineCode: "SYN-MED-03",
        medicineName: "Azithromycin 500mg Tablet",
        unitOfMeasure: "TABLET",
        method: "ROLLING_AVERAGE",
        averageDailyUsage: 5.0,
        baselineAdu: 5.0,
        surgeRatio: 1.0,
        dataQuality: "SUFFICIENT",
        notes: "Consistent 5.0 tablets/day outpatient demand.",
        points: makeSeries(30, () => 5, 5.0),
      },
    ];
  }

  if (code === "DEMO-G") {
    return [
      {
        medicineId: MOCK_MEDICINES["SYN-MED-10"].id,
        medicineCode: "SYN-MED-10",
        medicineName: "Amoxicillin Clavulanate 625mg",
        unitOfMeasure: "TABLET",
        method: "ROLLING_AVERAGE",
        averageDailyUsage: 4.5,
        baselineAdu: 4.5,
        surgeRatio: null,
        dataQuality: "LIMITED",
        notes:
          "Missing consumption observations on 11 days in the last 30 days; missing days are excluded from denominator rather than treated as zero.",
        points: makeSeries(
          30,
          (offset) => (offset % 3 === 0 ? null : offset % 2 === 0 ? 5 : 4),
          4.5,
        ),
      },
    ];
  }

  const rows = buildFacilityStockSummary(facility);
  return rows.slice(0, 2).map((row) => ({
    medicineId: row.medicine.id,
    medicineCode: row.medicine.canonicalCode,
    medicineName: row.medicine.displayName,
    unitOfMeasure: row.medicine.unitOfMeasure,
    method: "ROLLING_AVERAGE" as const,
    averageDailyUsage: row.averageDailyUsage,
    baselineAdu: row.averageDailyUsage,
    surgeRatio: 1.0,
    dataQuality: row.dataQuality,
    notes: `Deterministic 30-day rolling consumption baseline (${row.averageDailyUsage.toFixed(1)} ${row.medicine.unitOfMeasure.toLowerCase()}/day).`,
    points: makeSeries(
      30,
      (offset) =>
        Math.max(
          1,
          Math.round(
            row.averageDailyUsage +
              (offset % 3 === 0 ? 1 : offset % 3 === 1 ? -1 : 0),
          ),
        ),
      row.averageDailyUsage,
    ),
  }));
}

function buildFallbackLedger(facility: FacilityDTO): LedgerEntryDTO[] {
  const fid = facility.id;
  const rows = buildFacilityStockSummary(facility);
  const firstRow = rows[0];
  if (!firstRow) return [];
  const firstBatch = firstRow.batches[0];

  return [
    {
      id: `60000000-0000-4000-8000-${facility.code.replace(/[^A-Z0-9]/g, "").padEnd(12, "0")}`,
      batchId: firstBatch?.id ?? "40000000-0000-4000-8000-000000000001",
      medicineId: firstRow.medicine.id,
      eventType: "CONSUMPTION",
      physicalDelta: -Math.max(1, Math.round(firstRow.averageDailyUsage)),
      reservedDelta: 0,
      quarantinedDelta: 0,
      expiredDelta: 0,
      reason: `Daily FEFO ward consumption (${facility.code})`,
      referenceType: "CONSUMPTION_RECORD",
      referenceId: `CONS-${facility.code}-20261205`,
      actorUserId: "20000000-0000-4000-8000-000000000003",
      createdAt: "2026-12-05T18:30:00.000Z",
    },
    {
      id: `60000000-0000-4000-8001-${facility.code.replace(/[^A-Z0-9]/g, "").padEnd(12, "0")}`,
      batchId: firstBatch?.id ?? "40000000-0000-4000-8000-000000000001",
      medicineId: firstRow.medicine.id,
      eventType: "RECEIPT",
      physicalDelta: 40,
      reservedDelta: 0,
      quarantinedDelta: 0,
      expiredDelta: 0,
      reason: `Verified batch receipt at ${facility.code} (${fid.slice(0, 8)})`,
      referenceType: "PURCHASE_ORDER",
      referenceId: `PO-${facility.code}-001`,
      actorUserId: "20000000-0000-4000-8000-000000000002",
      createdAt: "2026-12-03T09:15:00.000Z",
    },
  ];
}

export function resolveFacilityDetailFixture(
  idOrCode: string,
  facilities: FacilityDTO[],
  scope: PrincipalViewScope,
): FacilityOperationalDetail | null {
  const source = facilities.length > 0 ? facilities : FALLBACK_FACILITIES;
  const normalized = idOrCode.trim();
  const matched = source.find(
    (f) =>
      f.id === normalized || f.code.toUpperCase() === normalized.toUpperCase(),
  );
  if (!matched) return null;

  const summary = mergeFacilitiesWithMetrics([matched], scope)[0];
  const facilitiesByCode = new Map(source.map((f) => [f.code, f]));
  const stockSummary = buildFacilityStockSummary(matched);
  const activeShortages = SHORTAGES_BY_FACILITY_CODE[matched.code] ?? [];
  const expiryAlerts = buildExpiryAlertsForFacility(matched, stockSummary);
  const consumptionSeries = buildConsumptionSeriesForFacility(matched);
  const allTransfers = buildAllTransfers(facilitiesByCode);
  const transfers: FacilityTransferRow[] = allTransfers
    .filter(
      (row) =>
        row.donorFacilityCode === matched.code ||
        row.recipientFacilityCode === matched.code,
    )
    .map((row) => ({
      ...row,
      direction:
        row.recipientFacilityCode === matched.code ? "INCOMING" : "OUTGOING",
    }));

  const recentLedger = summary.isInUserScope
    ? buildFallbackLedger(matched)
    : [];

  return {
    summary,
    stockSummary,
    activeShortages,
    expiryAlerts,
    consumptionSeries,
    transfers,
    recentLedger,
  };
}
