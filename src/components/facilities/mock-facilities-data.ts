import type {
  BatchDTO,
  DailyConsumptionPoint,
  FacilityConsumptionSeries,
  FacilityCorridorSummary,
  FacilityDirectoryRecord,
  FacilityDTO,
  FacilityExpiryAlert,
  FacilityMedicineStockRow,
  FacilityOperationalDetail,
  FacilityShortageAlert,
  FacilityTransferRow,
  LedgerEntryDTO,
  MedicineDTO,
  PrincipalViewScope,
} from "./types";

/**
 * Fixed demonstration clock aligned to `scripts/seed/ids.ts` & `EXPECTED_OUTPUTS.md`.
 * Never uses machine wall-clock `new Date()` for deterministic operational states.
 */
export const MOCK_SCENARIO_AS_OF = "2026-12-06T00:00:00.000Z";
export const MOCK_SCENARIO_DATE = "2026-12-06";

export const FALLBACK_FACILITIES: FacilityDTO[] = [
  {
    id: "10000000-0000-4000-8000-000000000001",
    code: "DEMO-A",
    name: "Synthetic Central Community Hospital",
    type: "COMMUNITY_HOSPITAL",
    status: "ACTIVE",
    latitude: 23.2599,
    longitude: 77.4126,
    address: "Synthetic Metro Sector 1 (Simulated Coordinates)",
    storageCapabilities: ["AMBIENT", "COLD_CHAIN"],
  },
  {
    id: "10000000-0000-4000-8000-000000000002",
    code: "DEMO-B",
    name: "Synthetic North District Hospital",
    type: "DISTRICT_HOSPITAL",
    status: "ACTIVE",
    latitude: 23.28,
    longitude: 77.39,
    address: "Synthetic Metro North Corridor (Simulated Coordinates)",
    storageCapabilities: ["AMBIENT", "COLD_CHAIN", "CONTROLLED"],
  },
  {
    id: "10000000-0000-4000-8000-000000000003",
    code: "DEMO-C",
    name: "Synthetic East Care Centre",
    type: "CARE_CENTRE",
    status: "ACTIVE",
    latitude: 23.25,
    longitude: 77.45,
    address: "Synthetic Metro East Avenue (Simulated Coordinates)",
    storageCapabilities: ["AMBIENT", "COLD_CHAIN"],
  },
  {
    id: "10000000-0000-4000-8000-000000000004",
    code: "DEMO-D",
    name: "Synthetic West Regional Depot",
    type: "REGIONAL_DEPOT",
    status: "ACTIVE",
    latitude: 23.225,
    longitude: 77.31,
    address: "Synthetic Regional Logistics Park West (Simulated Coordinates)",
    storageCapabilities: ["AMBIENT", "COLD_CHAIN", "FROZEN", "CONTROLLED"],
  },
  {
    id: "10000000-0000-4000-8000-000000000005",
    code: "DEMO-E",
    name: "Synthetic South Care Hospital",
    type: "DISTRICT_HOSPITAL",
    status: "ACTIVE",
    latitude: 23.195,
    longitude: 77.435,
    address: "Synthetic Metro South Sector 4 (Simulated Coordinates)",
    storageCapabilities: ["AMBIENT", "COLD_CHAIN"],
  },
  {
    id: "10000000-0000-4000-8000-000000000006",
    code: "DEMO-F",
    name: "Synthetic Central Polyclinic",
    type: "CLINIC",
    status: "ACTIVE",
    latitude: 23.245,
    longitude: 77.402,
    address: "Synthetic Old Market Lane (Simulated Coordinates)",
    storageCapabilities: ["AMBIENT"],
  },
  {
    id: "10000000-0000-4000-8000-000000000007",
    code: "DEMO-G",
    name: "Synthetic Outer Ring Health Centre",
    type: "PRIMARY_HEALTH_CENTRE",
    status: "ACTIVE",
    latitude: 23.35,
    longitude: 77.52,
    address: "Synthetic Outer Ring Block B (Simulated Coordinates)",
    storageCapabilities: ["AMBIENT"],
  },
  {
    id: "10000000-0000-4000-8000-000000000008",
    code: "DEMO-H",
    name: "Synthetic North-West Specialty Clinic",
    type: "SPECIALTY_CLINIC",
    status: "ACTIVE",
    latitude: 23.31,
    longitude: 77.34,
    address: "Synthetic Science Campus West (Simulated Coordinates)",
    storageCapabilities: ["AMBIENT", "COLD_CHAIN"],
  },
  {
    id: "10000000-0000-4000-8000-000000000009",
    code: "DEMO-I",
    name: "Synthetic Far Horizon General Hospital",
    type: "REGIONAL_HOSPITAL",
    status: "ACTIVE",
    latitude: 25.4358,
    longitude: 81.8463,
    address: "Synthetic Inter-District Highway Zone (Simulated Coordinates)",
    storageCapabilities: ["AMBIENT", "COLD_CHAIN"],
  },
  {
    id: "10000000-0000-4000-8000-000000000010",
    code: "DEMO-J",
    name: "Synthetic Lakeside Primary Unit",
    type: "PRIMARY_HEALTH_CENTRE",
    status: "ACTIVE",
    latitude: 23.21,
    longitude: 77.375,
    address: "Synthetic Lakeside Perimeter Road (Simulated Coordinates)",
    storageCapabilities: ["AMBIENT"],
  },
];

export const MOCK_MEDICINES: Record<string, MedicineDTO> = {
  "DEMO-X": {
    id: "30000000-0000-4000-8000-000000000001",
    canonicalCode: "DEMO-X",
    genericName: "Synthetic Medicine X",
    displayName: "Medicine X (Synthetic)",
    strength: "10 mg",
    dosageForm: "TABLET",
    unitOfMeasure: "TABLET",
    category: "DEMO",
    criticality: "HIGH",
    storageRequirements: ["AMBIENT"],
  },
  "SYN-MED-02": {
    id: "30000000-0000-4000-8000-000000000002",
    canonicalCode: "SYN-MED-02",
    genericName: "Synthetic Ceftriaxone Sodium",
    displayName: "Ceftriaxone Sodium 1g Vial",
    strength: "1 g",
    dosageForm: "VIAL",
    unitOfMeasure: "VIAL",
    category: "ANTIBIOTIC",
    criticality: "CRITICAL",
    storageRequirements: ["AMBIENT"],
  },
  "SYN-MED-03": {
    id: "30000000-0000-4000-8000-000000000003",
    canonicalCode: "SYN-MED-03",
    genericName: "Synthetic Azithromycin",
    displayName: "Azithromycin 500mg Tablet",
    strength: "500 mg",
    dosageForm: "TABLET",
    unitOfMeasure: "TABLET",
    category: "ANTIBIOTIC",
    criticality: "HIGH",
    storageRequirements: ["AMBIENT"],
  },
  "SYN-MED-04": {
    id: "30000000-0000-4000-8000-000000000004",
    canonicalCode: "SYN-MED-04",
    genericName: "Synthetic Insulin Glargine",
    displayName: "Insulin Glargine 100 IU/mL Pen",
    strength: "100 IU/mL",
    dosageForm: "PEN",
    unitOfMeasure: "PEN",
    category: "COLD_CHAIN_BIOLOGIC",
    criticality: "CRITICAL",
    storageRequirements: ["COLD_CHAIN"],
  },
  "SYN-MED-05": {
    id: "30000000-0000-4000-8000-000000000005",
    canonicalCode: "SYN-MED-05",
    genericName: "Synthetic Epinephrine",
    displayName: "Epinephrine 1mg/mL Ampoule",
    strength: "1 mg/mL",
    dosageForm: "AMPOULE",
    unitOfMeasure: "AMPOULE",
    category: "EMERGENCY_CARE",
    criticality: "CRITICAL",
    storageRequirements: ["AMBIENT"],
  },
  "SYN-MED-06": {
    id: "30000000-0000-4000-8000-000000000006",
    canonicalCode: "SYN-MED-06",
    genericName: "Synthetic Oral Rehydration Salts",
    displayName: "Oral Rehydration Salts 20.5g",
    strength: "20.5 g",
    dosageForm: "SACHET",
    unitOfMeasure: "SACHET",
    category: "PEDIATRIC",
    criticality: "HIGH",
    storageRequirements: ["AMBIENT"],
  },
  "SYN-MED-07": {
    id: "30000000-0000-4000-8000-000000000007",
    canonicalCode: "SYN-MED-07",
    genericName: "Synthetic Norepinephrine Bitartrate",
    displayName: "Norepinephrine 4mg/4mL Vial",
    strength: "1 mg/mL",
    dosageForm: "VIAL",
    unitOfMeasure: "VIAL",
    category: "EMERGENCY_CARE",
    criticality: "CRITICAL",
    storageRequirements: ["AMBIENT"],
  },
  "SYN-MED-10": {
    id: "30000000-0000-4000-8000-000000000010",
    canonicalCode: "SYN-MED-10",
    genericName: "Synthetic Amoxicillin Clavulanate",
    displayName: "Amoxicillin Clavulanate 625mg",
    strength: "625 mg",
    dosageForm: "TABLET",
    unitOfMeasure: "TABLET",
    category: "ANTIBIOTIC",
    criticality: "NORMAL",
    storageRequirements: ["AMBIENT"],
  },
};

const FACILITY_REGIONS: Record<string, string> = {
  "DEMO-A": "Metro Central",
  "DEMO-B": "Metro North",
  "DEMO-C": "Metro East",
  "DEMO-D": "Regional West",
  "DEMO-E": "Metro South",
  "DEMO-F": "Metro Central",
  "DEMO-G": "Outer Ring",
  "DEMO-H": "Metro North-West",
  "DEMO-I": "Inter-District Corridor",
  "DEMO-J": "Metro South-West",
};

interface FacilityBaselineProfile {
  healthStatus: FacilityDirectoryRecord["healthStatus"];
  healthScore: number;
  storageUtilizationPct: number;
  stockedMedicineCount: number;
  totalPhysicalUnits: number;
  totalUsableUnits: number;
  criticalShortageCount: number;
  highShortageCount: number;
  expiringBatchCount: number;
  expiredBatchCount: number;
  surplusSkuCount: number;
  surplusTotalUnits: number;
  pendingIncomingCount: number;
  pendingOutgoingCount: number;
  minDaysOfSupply: number | null;
  corridors: FacilityCorridorSummary[];
}

const FACILITY_PROFILES: Record<string, FacilityBaselineProfile> = {
  "DEMO-A": {
    healthStatus: "CRITICAL",
    healthScore: 34,
    storageUtilizationPct: 48,
    stockedMedicineCount: 28,
    totalPhysicalUnits: 1420,
    totalUsableUnits: 1364,
    criticalShortageCount: 3,
    highShortageCount: 1,
    expiringBatchCount: 2,
    expiredBatchCount: 1,
    surplusSkuCount: 0,
    surplusTotalUnits: 0,
    pendingIncomingCount: 2,
    pendingOutgoingCount: 0,
    minDaysOfSupply: 1.0,
    corridors: [
      {
        partnerCode: "DEMO-B",
        partnerName: "Synthetic North District Hospital",
        direction: "INBOUND_DONOR",
        straightLineDistanceKm: 3.21,
        roadDistanceKm: 4.5,
        etaMinutes: 74,
        source: "SIMULATED",
        supportsColdChain: true,
      },
      {
        partnerCode: "DEMO-C",
        partnerName: "Synthetic East Care Centre",
        direction: "INBOUND_DONOR",
        straightLineDistanceKm: 3.98,
        roadDistanceKm: 5.6,
        etaMinutes: 78,
        source: "SIMULATED",
        supportsColdChain: true,
      },
      {
        partnerCode: "DEMO-D",
        partnerName: "Synthetic West Regional Depot",
        direction: "INBOUND_DONOR",
        straightLineDistanceKm: 11.18,
        roadDistanceKm: 15.2,
        etaMinutes: 105,
        source: "SIMULATED",
        supportsColdChain: true,
      },
    ],
  },
  "DEMO-B": {
    healthStatus: "SURPLUS",
    healthScore: 86,
    storageUtilizationPct: 74,
    stockedMedicineCount: 29,
    totalPhysicalUnits: 2940,
    totalUsableUnits: 2790,
    criticalShortageCount: 0,
    highShortageCount: 0,
    expiringBatchCount: 2,
    expiredBatchCount: 0,
    surplusSkuCount: 4,
    surplusTotalUnits: 214,
    pendingIncomingCount: 0,
    pendingOutgoingCount: 2,
    minDaysOfSupply: 16.0,
    corridors: [
      {
        partnerCode: "DEMO-A",
        partnerName: "Synthetic Central Community Hospital",
        direction: "OUTBOUND_RECIPIENT",
        straightLineDistanceKm: 3.21,
        roadDistanceKm: 4.5,
        etaMinutes: 74,
        source: "SIMULATED",
        supportsColdChain: true,
      },
      {
        partnerCode: "DEMO-D",
        partnerName: "Synthetic West Regional Depot",
        direction: "INBOUND_DONOR",
        straightLineDistanceKm: 10.24,
        roadDistanceKm: 14.1,
        etaMinutes: 98,
        source: "SIMULATED",
        supportsColdChain: true,
      },
    ],
  },
  "DEMO-C": {
    healthStatus: "AT_RISK",
    healthScore: 71,
    storageUtilizationPct: 62,
    stockedMedicineCount: 26,
    totalPhysicalUnits: 1680,
    totalUsableUnits: 1595,
    criticalShortageCount: 0,
    highShortageCount: 1,
    expiringBatchCount: 1,
    expiredBatchCount: 0,
    surplusSkuCount: 1,
    surplusTotalUnits: 13,
    pendingIncomingCount: 1,
    pendingOutgoingCount: 0,
    minDaysOfSupply: 9.5,
    corridors: [
      {
        partnerCode: "DEMO-A",
        partnerName: "Synthetic Central Community Hospital",
        direction: "OUTBOUND_RECIPIENT",
        straightLineDistanceKm: 3.98,
        roadDistanceKm: 5.6,
        etaMinutes: 78,
        source: "SIMULATED",
        supportsColdChain: true,
      },
    ],
  },
  "DEMO-D": {
    healthStatus: "SURPLUS",
    healthScore: 95,
    storageUtilizationPct: 81,
    stockedMedicineCount: 30,
    totalPhysicalUnits: 6180,
    totalUsableUnits: 6020,
    criticalShortageCount: 0,
    highShortageCount: 0,
    expiringBatchCount: 1,
    expiredBatchCount: 0,
    surplusSkuCount: 9,
    surplusTotalUnits: 742,
    pendingIncomingCount: 0,
    pendingOutgoingCount: 2,
    minDaysOfSupply: 24.0,
    corridors: [
      {
        partnerCode: "DEMO-A",
        partnerName: "Synthetic Central Community Hospital",
        direction: "OUTBOUND_RECIPIENT",
        straightLineDistanceKm: 11.18,
        roadDistanceKm: 15.2,
        etaMinutes: 105,
        source: "SIMULATED",
        supportsColdChain: true,
      },
      {
        partnerCode: "DEMO-F",
        partnerName: "Synthetic Central Polyclinic",
        direction: "OUTBOUND_RECIPIENT",
        straightLineDistanceKm: 9.65,
        roadDistanceKm: 13.4,
        etaMinutes: 102,
        source: "SIMULATED",
        supportsColdChain: false,
      },
    ],
  },
  "DEMO-E": {
    healthStatus: "AT_RISK",
    healthScore: 68,
    storageUtilizationPct: 69,
    stockedMedicineCount: 27,
    totalPhysicalUnits: 2310,
    totalUsableUnits: 2180,
    criticalShortageCount: 0,
    highShortageCount: 0,
    expiringBatchCount: 3,
    expiredBatchCount: 0,
    surplusSkuCount: 3,
    surplusTotalUnits: 196,
    pendingIncomingCount: 0,
    pendingOutgoingCount: 1,
    minDaysOfSupply: 14.0,
    corridors: [
      {
        partnerCode: "DEMO-F",
        partnerName: "Synthetic Central Polyclinic",
        direction: "OUTBOUND_RECIPIENT",
        straightLineDistanceKm: 6.45,
        roadDistanceKm: 9.2,
        etaMinutes: 85,
        source: "SIMULATED",
        supportsColdChain: false,
      },
    ],
  },
  "DEMO-F": {
    healthStatus: "CRITICAL",
    healthScore: 39,
    storageUtilizationPct: 44,
    stockedMedicineCount: 22,
    totalPhysicalUnits: 980,
    totalUsableUnits: 960,
    criticalShortageCount: 1,
    highShortageCount: 1,
    expiringBatchCount: 1,
    expiredBatchCount: 0,
    surplusSkuCount: 0,
    surplusTotalUnits: 0,
    pendingIncomingCount: 1,
    pendingOutgoingCount: 0,
    minDaysOfSupply: 2.0,
    corridors: [
      {
        partnerCode: "DEMO-D",
        partnerName: "Synthetic West Regional Depot",
        direction: "INBOUND_DONOR",
        straightLineDistanceKm: 9.65,
        roadDistanceKm: 13.4,
        etaMinutes: 102,
        source: "SIMULATED",
        supportsColdChain: false,
      },
      {
        partnerCode: "DEMO-E",
        partnerName: "Synthetic South Care Hospital",
        direction: "INBOUND_DONOR",
        straightLineDistanceKm: 6.45,
        roadDistanceKm: 9.2,
        etaMinutes: 85,
        source: "SIMULATED",
        supportsColdChain: false,
      },
    ],
  },
  "DEMO-G": {
    healthStatus: "AT_RISK",
    healthScore: 64,
    storageUtilizationPct: 58,
    stockedMedicineCount: 21,
    totalPhysicalUnits: 1150,
    totalUsableUnits: 1090,
    criticalShortageCount: 0,
    highShortageCount: 0,
    expiringBatchCount: 2,
    expiredBatchCount: 0,
    surplusSkuCount: 1,
    surplusTotalUnits: 23,
    pendingIncomingCount: 0,
    pendingOutgoingCount: 0,
    minDaysOfSupply: 12.5,
    corridors: [
      {
        partnerCode: "DEMO-C",
        partnerName: "Synthetic East Care Centre",
        direction: "OUTBOUND_RECIPIENT",
        straightLineDistanceKm: 13.2,
        roadDistanceKm: 18.4,
        etaMinutes: 118,
        source: "SIMULATED",
        supportsColdChain: false,
      },
    ],
  },
  "DEMO-H": {
    healthStatus: "HEALTHY",
    healthScore: 84,
    storageUtilizationPct: 60,
    stockedMedicineCount: 25,
    totalPhysicalUnits: 1740,
    totalUsableUnits: 1710,
    criticalShortageCount: 0,
    highShortageCount: 0,
    expiringBatchCount: 0,
    expiredBatchCount: 0,
    surplusSkuCount: 1,
    surplusTotalUnits: 42,
    pendingIncomingCount: 0,
    pendingOutgoingCount: 0,
    minDaysOfSupply: 18.0,
    corridors: [
      {
        partnerCode: "DEMO-B",
        partnerName: "Synthetic North District Hospital",
        direction: "INBOUND_DONOR",
        straightLineDistanceKm: 6.1,
        roadDistanceKm: 8.7,
        etaMinutes: 84,
        source: "SIMULATED",
        supportsColdChain: true,
      },
    ],
  },
  "DEMO-I": {
    healthStatus: "SURPLUS",
    healthScore: 90,
    storageUtilizationPct: 76,
    stockedMedicineCount: 29,
    totalPhysicalUnits: 3420,
    totalUsableUnits: 3360,
    criticalShortageCount: 0,
    highShortageCount: 0,
    expiringBatchCount: 1,
    expiredBatchCount: 0,
    surplusSkuCount: 5,
    surplusTotalUnits: 310,
    pendingIncomingCount: 0,
    pendingOutgoingCount: 0,
    minDaysOfSupply: 22.0,
    corridors: [
      {
        partnerCode: "DEMO-A",
        partnerName: "Synthetic Central Community Hospital",
        direction: "OUTBOUND_RECIPIENT",
        straightLineDistanceKm: 510.12,
        roadDistanceKm: 640.0,
        etaMinutes: 1350,
        source: "SIMULATED",
        supportsColdChain: true,
      },
    ],
  },
  "DEMO-J": {
    healthStatus: "HEALTHY",
    healthScore: 89,
    storageUtilizationPct: 55,
    stockedMedicineCount: 21,
    totalPhysicalUnits: 1390,
    totalUsableUnits: 1375,
    criticalShortageCount: 0,
    highShortageCount: 0,
    expiringBatchCount: 0,
    expiredBatchCount: 0,
    surplusSkuCount: 2,
    surplusTotalUnits: 64,
    pendingIncomingCount: 0,
    pendingOutgoingCount: 0,
    minDaysOfSupply: 21.0,
    corridors: [
      {
        partnerCode: "DEMO-A",
        partnerName: "Synthetic Central Community Hospital",
        direction: "OUTBOUND_RECIPIENT",
        straightLineDistanceKm: 6.75,
        roadDistanceKm: 9.8,
        etaMinutes: 88,
        source: "SIMULATED",
        supportsColdChain: false,
      },
    ],
  },
};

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
      reasonCodes: [
        "SAFETY_STOCK_BREACHED",
        "DRAFT_PO_EXCLUDED_FROM_INBOUND",
      ],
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
      reasonCodes: [
        "DEMAND_SURGE_4X",
        "SUBMITTED_PO_EXCLUDED_FROM_INBOUND",
      ],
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
            Math.max(0, Math.floor(row.averageDailyUsage * Math.max(0, daysToExpiry))),
          );
      const potentiallyUnused = Math.max(
        0,
        batch.usableAvailableQuantity - projectedLocal,
      );

      let recommendedAction: FacilityExpiryAlert["recommendedAction"] = "MONITOR";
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
        points: makeSeries(30, (offset) => (offset % 5 === 0 ? 6 : offset % 5 === 1 ? 4 : 5), 5.0),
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
        notes: "High baseline consumption across inpatient wards (8.0 vials/day).",
        points: makeSeries(30, (offset) => (offset % 4 === 0 ? 9 : offset % 4 === 2 ? 7 : 8), 8.0),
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
        notes: "Emergency care demand averaging 8.0 ampoules/day; 1.0 day supply left.",
        points: makeSeries(30, (offset) => (offset % 3 === 0 ? 9 : offset % 3 === 1 ? 7 : 8), 8.0),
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
          Math.round(row.averageDailyUsage + (offset % 3 === 0 ? 1 : offset % 3 === 1 ? -1 : 0)),
        ),
      row.averageDailyUsage,
    ),
  }));
}

export function buildAllTransfers(
  facilitiesByCode: Map<string, FacilityDTO>,
): FacilityTransferRow[] {
  const idOf = (code: string) =>
    facilitiesByCode.get(code)?.id ??
    FALLBACK_FACILITIES.find((f) => f.code === code)!.id;
  const nameOf = (code: string) =>
    facilitiesByCode.get(code)?.name ??
    FALLBACK_FACILITIES.find((f) => f.code === code)!.name;

  const base: Array<Omit<FacilityTransferRow, "direction">> = [
    {
      transfer: {
        id: "50000000-0000-4000-8000-000000000001",
        code: "TRF-DEMO-001",
        donorFacilityId: idOf("DEMO-B"),
        recipientFacilityId: idOf("DEMO-A"),
        medicineId: MOCK_MEDICINES["DEMO-X"].id,
        status: "PENDING_APPROVAL",
        proposedQuantity: 25,
        approvedQuantity: null,
        dispatchedQuantity: null,
        receivedQuantity: 0,
        requiredBy: "2026-12-09T23:00:00.000Z",
        estimatedArrivalAt: "2026-12-06T01:14:00.000Z",
      },
      donorFacilityCode: "DEMO-B",
      donorFacilityName: nameOf("DEMO-B"),
      recipientFacilityCode: "DEMO-A",
      recipientFacilityName: nameOf("DEMO-A"),
      medicineCode: "DEMO-X",
      medicineName: MOCK_MEDICINES["DEMO-X"].displayName,
      unitOfMeasure: "TABLET",
      priority: "HIGH",
      reservationExpiresAt: null,
      roadDistanceKm: 4.5,
      estimatedCostMinor: 28100,
      currency: "INR",
      routeSource: "SIMULATED",
      provenance: "SIMULATED",
    },
    {
      transfer: {
        id: "50000000-0000-4000-8000-000000000002",
        code: "TRF-RESERVED-01",
        donorFacilityId: idOf("DEMO-D"),
        recipientFacilityId: idOf("DEMO-A"),
        medicineId: MOCK_MEDICINES["SYN-MED-02"].id,
        status: "RESERVED",
        proposedQuantity: 10,
        approvedQuantity: 10,
        dispatchedQuantity: null,
        receivedQuantity: 0,
        requiredBy: "2026-12-08T00:00:00.000Z",
        estimatedArrivalAt: "2026-12-06T01:45:00.000Z",
      },
      donorFacilityCode: "DEMO-D",
      donorFacilityName: nameOf("DEMO-D"),
      recipientFacilityCode: "DEMO-A",
      recipientFacilityName: nameOf("DEMO-A"),
      medicineCode: "SYN-MED-02",
      medicineName: MOCK_MEDICINES["SYN-MED-02"].displayName,
      unitOfMeasure: "VIAL",
      priority: "CRITICAL_IMMINENT",
      reservationExpiresAt: "2026-12-08T00:00:00.000Z",
      roadDistanceKm: 15.2,
      estimatedCostMinor: 31200,
      currency: "INR",
      routeSource: "SIMULATED",
      provenance: "VERIFIED",
    },
    {
      transfer: {
        id: "50000000-0000-4000-8000-000000000003",
        code: "TRF-SYN-003",
        donorFacilityId: idOf("DEMO-E"),
        recipientFacilityId: idOf("DEMO-F"),
        medicineId: MOCK_MEDICINES["SYN-MED-03"].id,
        status: "PROPOSED",
        proposedQuantity: 35,
        approvedQuantity: null,
        dispatchedQuantity: null,
        receivedQuantity: 0,
        requiredBy: "2026-12-09T00:00:00.000Z",
        estimatedArrivalAt: "2026-12-06T01:25:00.000Z",
      },
      donorFacilityCode: "DEMO-E",
      donorFacilityName: nameOf("DEMO-E"),
      recipientFacilityCode: "DEMO-F",
      recipientFacilityName: nameOf("DEMO-F"),
      medicineCode: "SYN-MED-03",
      medicineName: MOCK_MEDICINES["SYN-MED-03"].displayName,
      unitOfMeasure: "TABLET",
      priority: "HIGH",
      reservationExpiresAt: null,
      roadDistanceKm: 9.2,
      estimatedCostMinor: 36380,
      currency: "INR",
      routeSource: "SIMULATED",
      provenance: "SIMULATED",
    },
    {
      transfer: {
        id: "50000000-0000-4000-8000-000000000004",
        code: "TRF-SYN-004",
        donorFacilityId: idOf("DEMO-D"),
        recipientFacilityId: idOf("DEMO-C"),
        medicineId: MOCK_MEDICINES["SYN-MED-06"].id,
        status: "IN_TRANSIT",
        proposedQuantity: 100,
        approvedQuantity: 100,
        dispatchedQuantity: 100,
        receivedQuantity: 0,
        requiredBy: "2026-12-07T18:00:00.000Z",
        estimatedArrivalAt: "2026-12-06T02:30:00.000Z",
      },
      donorFacilityCode: "DEMO-D",
      donorFacilityName: nameOf("DEMO-D"),
      recipientFacilityCode: "DEMO-C",
      recipientFacilityName: nameOf("DEMO-C"),
      medicineCode: "SYN-MED-06",
      medicineName: MOCK_MEDICINES["SYN-MED-06"].displayName,
      unitOfMeasure: "SACHET",
      priority: "MODERATE",
      reservationExpiresAt: null,
      roadDistanceKm: 19.4,
      estimatedCostMinor: 49500,
      currency: "INR",
      routeSource: "SIMULATED",
      provenance: "VERIFIED",
    },
    {
      transfer: {
        id: "50000000-0000-4000-8000-000000000005",
        code: "TRF-SYN-005",
        donorFacilityId: idOf("DEMO-B"),
        recipientFacilityId: idOf("DEMO-A"),
        medicineId: MOCK_MEDICINES["SYN-MED-06"].id,
        status: "PARTIALLY_RECEIVED",
        proposedQuantity: 120,
        approvedQuantity: 120,
        dispatchedQuantity: 120,
        receivedQuantity: 100,
        requiredBy: "2026-12-06T12:00:00.000Z",
        estimatedArrivalAt: "2026-12-05T16:00:00.000Z",
      },
      donorFacilityCode: "DEMO-B",
      donorFacilityName: nameOf("DEMO-B"),
      recipientFacilityCode: "DEMO-A",
      recipientFacilityName: nameOf("DEMO-A"),
      medicineCode: "SYN-MED-06",
      medicineName: MOCK_MEDICINES["SYN-MED-06"].displayName,
      unitOfMeasure: "SACHET",
      priority: "HIGH",
      reservationExpiresAt: null,
      roadDistanceKm: 4.5,
      estimatedCostMinor: 28100,
      currency: "INR",
      routeSource: "SIMULATED",
      provenance: "VERIFIED",
    },
    {
      transfer: {
        id: "50000000-0000-4000-8000-000000000006",
        code: "TRF-SYN-006",
        donorFacilityId: idOf("DEMO-D"),
        recipientFacilityId: idOf("DEMO-H"),
        medicineId: MOCK_MEDICINES["SYN-MED-04"].id,
        status: "COMPLETED",
        proposedQuantity: 30,
        approvedQuantity: 30,
        dispatchedQuantity: 30,
        receivedQuantity: 30,
        requiredBy: "2026-12-04T18:00:00.000Z",
        estimatedArrivalAt: "2026-12-04T14:20:00.000Z",
      },
      donorFacilityCode: "DEMO-D",
      donorFacilityName: nameOf("DEMO-D"),
      recipientFacilityCode: "DEMO-H",
      recipientFacilityName: nameOf("DEMO-H"),
      medicineCode: "SYN-MED-04",
      medicineName: MOCK_MEDICINES["SYN-MED-04"].displayName,
      unitOfMeasure: "PEN",
      priority: "MODERATE",
      reservationExpiresAt: null,
      roadDistanceKm: 12.8,
      estimatedCostMinor: 98400,
      currency: "INR",
      routeSource: "SIMULATED",
      provenance: "VERIFIED",
    },
  ];

  return base.map((item) => ({
    ...item,
    direction: "INCOMING",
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

export function mergeFacilitiesWithMetrics(
  facilities: FacilityDTO[],
  scope: PrincipalViewScope,
): FacilityDirectoryRecord[] {
  const source = facilities.length > 0 ? facilities : FALLBACK_FACILITIES;

  return source.map((facility) => {
    const profile =
      FACILITY_PROFILES[facility.code] ?? FACILITY_PROFILES["DEMO-J"];
    const hasColdChain = facility.storageCapabilities.some((cap) =>
      cap.toUpperCase().includes("COLD"),
    );
    const isInUserScope =
      scope.globalScope || scope.facilityIds.includes(facility.id);

    return {
      facility,
      region: FACILITY_REGIONS[facility.code] ?? "Synthetic Metro Region",
      timezone: "Asia/Kolkata",
      ...profile,
      hasColdChain,
      isInUserScope,
    };
  });
}

export function resolveFacilityDetail(
  idOrCode: string,
  facilities: FacilityDTO[],
  scope: PrincipalViewScope,
): FacilityOperationalDetail | null {
  const source = facilities.length > 0 ? facilities : FALLBACK_FACILITIES;
  const normalized = idOrCode.trim();
  const matched = source.find(
    (f) =>
      f.id === normalized ||
      f.code.toUpperCase() === normalized.toUpperCase(),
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

  const recentLedger = summary.isInUserScope ? buildFallbackLedger(matched) : [];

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

/**
 * Queries the approved Phase 1 `GET /api/v1/facilities` endpoint and falls back
 * transparently to synthetic fixtures when unbacked or in offline unit renders.
 */
export async function fetchFacilitiesDirectoryFromApi(): Promise<{
  facilities: FacilityDTO[];
  live: boolean;
}> {
  try {
    const response = await fetch("/api/v1/facilities?page=1&pageSize=100", {
      cache: "no-store",
    });
    if (!response.ok) {
      return { facilities: FALLBACK_FACILITIES, live: false };
    }
    const payload = (await response.json()) as { data?: FacilityDTO[] };
    if (Array.isArray(payload.data) && payload.data.length > 0) {
      return { facilities: payload.data, live: true };
    }
    return { facilities: FALLBACK_FACILITIES, live: false };
  } catch {
    return { facilities: FALLBACK_FACILITIES, live: false };
  }
}

/**
 * Queries the approved Phase 1 `GET /api/v1/facilities/:facilityId/ledger`
 * endpoint for an in-scope facility, preserving 403 scope denial semantics.
 */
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
    if (Array.isArray(payload.data)) {
      return { entries: payload.data, live: true, forbidden: false };
    }
    return { entries: null, live: false, forbidden: false };
  } catch {
    return { entries: null, live: false, forbidden: false };
  }
}
