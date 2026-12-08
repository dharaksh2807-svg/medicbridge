import type {
  BatchDTO,
  InventoryPositionDTO,
  MedicineDTO,
} from "@/contracts/dto";
import type { ShellFacilitySummary } from "@/components/shared/types";

/**
 * PRE-INTEGRATION SIMULATED CONTRACT FIXTURES
 *
 * Used strictly when an approved read endpoint (e.g. GET /api/v1/medicines,
 * GET /api/v1/facilities/:facilityId/inventory, GET /api/v1/batches/:batchId)
 * returns an unmounted Next.js route 404 prior to backend branch integration.
 *
 * Never replaces 401/403/422/500 responses or structured ApiError NOT_FOUND,
 * and never calculates authoritative balances client-side: values below are
 * static pre-computed DTO snapshots matching docs/DEMO_SCENARIO.md and
 * scripts/seed/scenarios.ts at scenarioAsOf 2026-12-06T00:00:00.000Z.
 */

export const PREVIEW_AS_OF = "2026-12-06T00:00:00.000Z";

export const PREVIEW_MEDICINES: MedicineDTO[] = [
  {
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
  {
    id: "30000000-0000-4000-8000-000000000002",
    canonicalCode: "SYN-MED-02",
    genericName: "Synthetic Ceftriaxone Sodium",
    displayName: "Ceftriaxone Sodium 1g Vial (Synthetic)",
    strength: "1 g",
    dosageForm: "VIAL",
    unitOfMeasure: "VIAL",
    category: "ANTIBIOTIC",
    criticality: "CRITICAL",
    storageRequirements: ["AMBIENT"],
  },
  {
    id: "30000000-0000-4000-8000-000000000003",
    canonicalCode: "SYN-MED-03",
    genericName: "Synthetic Azithromycin",
    displayName: "Azithromycin 500mg Tablet (Synthetic)",
    strength: "500 mg",
    dosageForm: "TABLET",
    unitOfMeasure: "TABLET",
    category: "ANTIBIOTIC",
    criticality: "HIGH",
    storageRequirements: ["AMBIENT"],
  },
  {
    id: "30000000-0000-4000-8000-000000000004",
    canonicalCode: "SYN-MED-04",
    genericName: "Synthetic Insulin Glargine",
    displayName: "Insulin Glargine 100 IU/mL Pen (Synthetic)",
    strength: "100 IU/mL",
    dosageForm: "PEN",
    unitOfMeasure: "PEN",
    category: "COLD_CHAIN_BIOLOGIC",
    criticality: "CRITICAL",
    storageRequirements: ["COLD_CHAIN"],
  },
  {
    id: "30000000-0000-4000-8000-000000000005",
    canonicalCode: "SYN-MED-05",
    genericName: "Synthetic Epinephrine",
    displayName: "Epinephrine 1mg/mL Ampoule (Synthetic)",
    strength: "1 mg/mL",
    dosageForm: "AMPOULE",
    unitOfMeasure: "AMPOULE",
    category: "EMERGENCY_CARE",
    criticality: "CRITICAL",
    storageRequirements: ["AMBIENT"],
  },
  {
    id: "30000000-0000-4000-8000-000000000008",
    canonicalCode: "SYN-MED-08",
    genericName: "Synthetic Oxytocin",
    displayName: "Oxytocin 10 IU/mL Ampoule (Synthetic)",
    strength: "10 IU/mL",
    dosageForm: "AMPOULE",
    unitOfMeasure: "AMPOULE",
    category: "OBSTETRIC",
    criticality: "CRITICAL",
    storageRequirements: ["COLD_CHAIN"],
  },
  {
    id: "30000000-0000-4000-8000-000000000010",
    canonicalCode: "SYN-MED-10",
    genericName: "Synthetic Salbutamol Sulfate",
    displayName: "Salbutamol 100mcg Inhaler (Synthetic)",
    strength: "100 mcg/puff",
    dosageForm: "INHALER",
    unitOfMeasure: "CANISTER",
    category: "RESPIRATORY",
    criticality: "HIGH",
    storageRequirements: ["AMBIENT"],
  },
  {
    id: "30000000-0000-4000-8000-000000000020",
    canonicalCode: "SYN-MED-20",
    genericName: "Synthetic Midazolam",
    displayName: "Midazolam 5mg/5mL Ampoule (Synthetic)",
    strength: "1 mg/mL",
    dosageForm: "AMPOULE",
    unitOfMeasure: "AMPOULE",
    category: "CONTROLLED_SEDATION",
    criticality: "HIGH",
    storageRequirements: ["AMBIENT", "CONTROLLED"],
  },
  {
    id: "30000000-0000-4000-8000-000000000021",
    canonicalCode: "SYN-MED-21",
    genericName: "Synthetic Metformin Hydrochloride",
    displayName: "Metformin 500mg Tablet (Synthetic)",
    strength: "500 mg",
    dosageForm: "TABLET",
    unitOfMeasure: "TABLET",
    category: "CHRONIC_CARE",
    criticality: "NORMAL",
    storageRequirements: ["AMBIENT"],
  },
];

type PreviewPositionSpec = Omit<InventoryPositionDTO, "facilityId" | "asOf"> & {
  facilityCode: string;
};

const PREVIEW_POSITION_SPECS: PreviewPositionSpec[] = [
  {
    facilityCode: "DEMO-A",
    medicineId: "30000000-0000-4000-8000-000000000001",
    physicalQuantity: 20,
    reservedQuantity: 0,
    quarantinedQuantity: 0,
    expiredQuantity: 0,
    usableAvailableQuantity: 20,
    inTransitInboundQuantity: 0,
  },
  {
    facilityCode: "DEMO-A",
    medicineId: "30000000-0000-4000-8000-000000000002",
    physicalQuantity: 18,
    reservedQuantity: 0,
    quarantinedQuantity: 0,
    expiredQuantity: 6,
    usableAvailableQuantity: 12,
    inTransitInboundQuantity: 0,
  },
  {
    facilityCode: "DEMO-A",
    medicineId: "30000000-0000-4000-8000-000000000004",
    physicalQuantity: 10,
    reservedQuantity: 0,
    quarantinedQuantity: 0,
    expiredQuantity: 0,
    usableAvailableQuantity: 10,
    inTransitInboundQuantity: 15,
  },
  {
    facilityCode: "DEMO-A",
    medicineId: "30000000-0000-4000-8000-000000000005",
    physicalQuantity: 8,
    reservedQuantity: 0,
    quarantinedQuantity: 0,
    expiredQuantity: 0,
    usableAvailableQuantity: 8,
    inTransitInboundQuantity: 0,
  },
  {
    facilityCode: "DEMO-B",
    medicineId: "30000000-0000-4000-8000-000000000001",
    physicalQuantity: 100,
    reservedQuantity: 0,
    quarantinedQuantity: 20,
    expiredQuantity: 0,
    usableAvailableQuantity: 80,
    inTransitInboundQuantity: 0,
  },
  {
    facilityCode: "DEMO-B",
    medicineId: "30000000-0000-4000-8000-000000000005",
    physicalQuantity: 75,
    reservedQuantity: 10,
    quarantinedQuantity: 0,
    expiredQuantity: 0,
    usableAvailableQuantity: 65,
    inTransitInboundQuantity: 0,
  },
  {
    facilityCode: "DEMO-C",
    medicineId: "30000000-0000-4000-8000-000000000001",
    physicalQuantity: 45,
    reservedQuantity: 0,
    quarantinedQuantity: 0,
    expiredQuantity: 0,
    usableAvailableQuantity: 45,
    inTransitInboundQuantity: 0,
  },
  {
    facilityCode: "DEMO-C",
    medicineId: "30000000-0000-4000-8000-000000000004",
    physicalQuantity: 60,
    reservedQuantity: 0,
    quarantinedQuantity: 15,
    expiredQuantity: 0,
    usableAvailableQuantity: 45,
    inTransitInboundQuantity: 0,
  },
  {
    facilityCode: "DEMO-D",
    medicineId: "30000000-0000-4000-8000-000000000002",
    physicalQuantity: 190,
    reservedQuantity: 10,
    quarantinedQuantity: 0,
    expiredQuantity: 0,
    usableAvailableQuantity: 180,
    inTransitInboundQuantity: 0,
  },
  {
    facilityCode: "DEMO-D",
    medicineId: "30000000-0000-4000-8000-000000000004",
    physicalQuantity: 140,
    reservedQuantity: 0,
    quarantinedQuantity: 0,
    expiredQuantity: 0,
    usableAvailableQuantity: 140,
    inTransitInboundQuantity: 0,
  },
  {
    facilityCode: "DEMO-E",
    medicineId: "30000000-0000-4000-8000-000000000002",
    physicalQuantity: 40,
    reservedQuantity: 0,
    quarantinedQuantity: 0,
    expiredQuantity: 0,
    usableAvailableQuantity: 40,
    inTransitInboundQuantity: 10,
  },
  {
    facilityCode: "DEMO-E",
    medicineId: "30000000-0000-4000-8000-000000000003",
    physicalQuantity: 240,
    reservedQuantity: 0,
    quarantinedQuantity: 30,
    expiredQuantity: 0,
    usableAvailableQuantity: 210,
    inTransitInboundQuantity: 0,
  },
  {
    facilityCode: "DEMO-F",
    medicineId: "30000000-0000-4000-8000-000000000003",
    physicalQuantity: 15,
    reservedQuantity: 0,
    quarantinedQuantity: 0,
    expiredQuantity: 0,
    usableAvailableQuantity: 15,
    inTransitInboundQuantity: 0,
  },
];

type PreviewBatchSpec = Omit<BatchDTO, "facilityId"> & {
  facilityCode: string;
};

const PREVIEW_BATCH_SPECS: PreviewBatchSpec[] = [
  {
    id: "40000000-0000-4000-8000-000000000001",
    facilityCode: "DEMO-A",
    medicineId: "30000000-0000-4000-8000-000000000001",
    batchNumber: "DEMO-0-0",
    expiryDate: "2026-12-16",
    qualityStatus: "RELEASED",
    physicalQuantity: 10,
    reservedQuantity: 0,
    quarantinedQuantity: 0,
    expiredQuantity: 0,
    usableAvailableQuantity: 10,
  },
  {
    id: "40000000-0000-4000-8000-000000000002",
    facilityCode: "DEMO-A",
    medicineId: "30000000-0000-4000-8000-000000000001",
    batchNumber: "DEMO-0-1",
    expiryDate: "2027-06-04",
    qualityStatus: "RELEASED",
    physicalQuantity: 10,
    reservedQuantity: 0,
    quarantinedQuantity: 0,
    expiredQuantity: 0,
    usableAvailableQuantity: 10,
  },
  {
    id: "40000000-0000-4000-8000-000000000003",
    facilityCode: "DEMO-A",
    medicineId: "30000000-0000-4000-8000-000000000002",
    batchNumber: "B-A-M02-01",
    expiryDate: "2027-01-20",
    qualityStatus: "RELEASED",
    physicalQuantity: 12,
    reservedQuantity: 0,
    quarantinedQuantity: 0,
    expiredQuantity: 0,
    usableAvailableQuantity: 12,
  },
  {
    id: "40000000-0000-4000-8000-000000000004",
    facilityCode: "DEMO-A",
    medicineId: "30000000-0000-4000-8000-000000000002",
    batchNumber: "B-A-M02-02",
    expiryDate: "2026-12-04",
    qualityStatus: "EXPIRED",
    physicalQuantity: 6,
    reservedQuantity: 0,
    quarantinedQuantity: 0,
    expiredQuantity: 6,
    usableAvailableQuantity: 0,
  },
  {
    id: "40000000-0000-4000-8000-000000000005",
    facilityCode: "DEMO-A",
    medicineId: "30000000-0000-4000-8000-000000000004",
    batchNumber: "B-A-M04-01",
    expiryDate: "2027-03-06",
    qualityStatus: "RELEASED",
    physicalQuantity: 6,
    reservedQuantity: 0,
    quarantinedQuantity: 0,
    expiredQuantity: 0,
    usableAvailableQuantity: 6,
  },
  {
    id: "40000000-0000-4000-8000-000000000006",
    facilityCode: "DEMO-A",
    medicineId: "30000000-0000-4000-8000-000000000004",
    batchNumber: "B-A-M04-02",
    expiryDate: "2027-04-25",
    qualityStatus: "RELEASED",
    physicalQuantity: 4,
    reservedQuantity: 0,
    quarantinedQuantity: 0,
    expiredQuantity: 0,
    usableAvailableQuantity: 4,
  },
  {
    id: "40000000-0000-4000-8000-000000000007",
    facilityCode: "DEMO-A",
    medicineId: "30000000-0000-4000-8000-000000000005",
    batchNumber: "B-A-M05-01",
    expiryDate: "2027-02-19",
    qualityStatus: "RELEASED",
    physicalQuantity: 8,
    reservedQuantity: 0,
    quarantinedQuantity: 0,
    expiredQuantity: 0,
    usableAvailableQuantity: 8,
  },
  {
    id: "40000000-0000-4000-8000-000000000010",
    facilityCode: "DEMO-B",
    medicineId: "30000000-0000-4000-8000-000000000001",
    batchNumber: "DEMO-1-0",
    expiryDate: "2026-12-16",
    qualityStatus: "RELEASED",
    physicalQuantity: 40,
    reservedQuantity: 0,
    quarantinedQuantity: 0,
    expiredQuantity: 0,
    usableAvailableQuantity: 40,
  },
  {
    id: "40000000-0000-4000-8000-000000000011",
    facilityCode: "DEMO-B",
    medicineId: "30000000-0000-4000-8000-000000000001",
    batchNumber: "DEMO-1-1",
    expiryDate: "2027-06-04",
    qualityStatus: "RELEASED",
    physicalQuantity: 60,
    reservedQuantity: 0,
    quarantinedQuantity: 20,
    expiredQuantity: 0,
    usableAvailableQuantity: 40,
  },
  {
    id: "40000000-0000-4000-8000-000000000012",
    facilityCode: "DEMO-B",
    medicineId: "30000000-0000-4000-8000-000000000005",
    batchNumber: "B-B-M05-01",
    expiryDate: "2027-03-10",
    qualityStatus: "RELEASED",
    physicalQuantity: 75,
    reservedQuantity: 10,
    quarantinedQuantity: 0,
    expiredQuantity: 0,
    usableAvailableQuantity: 65,
  },
  {
    id: "40000000-0000-4000-8000-000000000020",
    facilityCode: "DEMO-C",
    medicineId: "30000000-0000-4000-8000-000000000001",
    batchNumber: "DEMO-2-0",
    expiryDate: "2026-12-16",
    qualityStatus: "RELEASED",
    physicalQuantity: 20,
    reservedQuantity: 0,
    quarantinedQuantity: 0,
    expiredQuantity: 0,
    usableAvailableQuantity: 20,
  },
  {
    id: "40000000-0000-4000-8000-000000000021",
    facilityCode: "DEMO-C",
    medicineId: "30000000-0000-4000-8000-000000000001",
    batchNumber: "DEMO-2-1",
    expiryDate: "2027-06-04",
    qualityStatus: "RELEASED",
    physicalQuantity: 25,
    reservedQuantity: 0,
    quarantinedQuantity: 0,
    expiredQuantity: 0,
    usableAvailableQuantity: 25,
  },
  {
    id: "40000000-0000-4000-8000-000000000030",
    facilityCode: "DEMO-D",
    medicineId: "30000000-0000-4000-8000-000000000002",
    batchNumber: "B-D-M02-01",
    expiryDate: "2027-02-04",
    qualityStatus: "RELEASED",
    physicalQuantity: 110,
    reservedQuantity: 10,
    quarantinedQuantity: 0,
    expiredQuantity: 0,
    usableAvailableQuantity: 100,
  },
  {
    id: "40000000-0000-4000-8000-000000000031",
    facilityCode: "DEMO-D",
    medicineId: "30000000-0000-4000-8000-000000000002",
    batchNumber: "B-D-M02-02",
    expiryDate: "2027-08-03",
    qualityStatus: "RELEASED",
    physicalQuantity: 80,
    reservedQuantity: 0,
    quarantinedQuantity: 0,
    expiredQuantity: 0,
    usableAvailableQuantity: 80,
  },
  {
    id: "40000000-0000-4000-8000-000000000040",
    facilityCode: "DEMO-E",
    medicineId: "30000000-0000-4000-8000-000000000003",
    batchNumber: "B-E-M03-01",
    expiryDate: "2026-12-18",
    qualityStatus: "RELEASED",
    physicalQuantity: 90,
    reservedQuantity: 0,
    quarantinedQuantity: 0,
    expiredQuantity: 0,
    usableAvailableQuantity: 90,
  },
  {
    id: "40000000-0000-4000-8000-000000000041",
    facilityCode: "DEMO-E",
    medicineId: "30000000-0000-4000-8000-000000000003",
    batchNumber: "B-E-M03-03",
    expiryDate: "2026-12-21",
    qualityStatus: "RELEASED",
    physicalQuantity: 30,
    reservedQuantity: 0,
    quarantinedQuantity: 30,
    expiredQuantity: 0,
    usableAvailableQuantity: 0,
  },
  {
    id: "40000000-0000-4000-8000-000000000050",
    facilityCode: "DEMO-F",
    medicineId: "30000000-0000-4000-8000-000000000003",
    batchNumber: "B-F-M03-01",
    expiryDate: "2027-03-06",
    qualityStatus: "RELEASED",
    physicalQuantity: 10,
    reservedQuantity: 0,
    quarantinedQuantity: 0,
    expiredQuantity: 0,
    usableAvailableQuantity: 10,
  },
];

export function getPreviewInventoryPositionsForFacility(
  facility: ShellFacilitySummary,
  filters?: { medicineId?: string; q?: string },
): InventoryPositionDTO[] {
  const medById = new Map(PREVIEW_MEDICINES.map((m) => [m.id, m]));
  const query = filters?.q?.trim().toLowerCase() ?? "";

  return PREVIEW_POSITION_SPECS.filter((spec) => {
    if (spec.facilityCode !== facility.code) return false;
    if (filters?.medicineId && spec.medicineId !== filters.medicineId) {
      return false;
    }
    if (query) {
      const med = medById.get(spec.medicineId);
      if (!med) return false;
      const matches =
        med.canonicalCode.toLowerCase().includes(query) ||
        med.genericName.toLowerCase().includes(query) ||
        med.displayName.toLowerCase().includes(query) ||
        med.category.toLowerCase().includes(query);
      if (!matches) return false;
    }
    return true;
  }).map((spec) => ({
    facilityId: facility.id,
    medicineId: spec.medicineId,
    physicalQuantity: spec.physicalQuantity,
    reservedQuantity: spec.reservedQuantity,
    quarantinedQuantity: spec.quarantinedQuantity,
    expiredQuantity: spec.expiredQuantity,
    usableAvailableQuantity: spec.usableAvailableQuantity,
    inTransitInboundQuantity: spec.inTransitInboundQuantity,
    asOf: PREVIEW_AS_OF,
  }));
}

export function getPreviewBatchesForFacility(
  facility: ShellFacilitySummary,
  medicineId?: string,
): BatchDTO[] {
  return PREVIEW_BATCH_SPECS.filter(
    (spec) =>
      spec.facilityCode === facility.code &&
      (!medicineId || spec.medicineId === medicineId),
  ).map((spec) => ({
    id: spec.id,
    facilityId: facility.id,
    medicineId: spec.medicineId,
    batchNumber: spec.batchNumber,
    expiryDate: spec.expiryDate,
    qualityStatus: spec.qualityStatus,
    physicalQuantity: spec.physicalQuantity,
    reservedQuantity: spec.reservedQuantity,
    quarantinedQuantity: spec.quarantinedQuantity,
    expiredQuantity: spec.expiredQuantity,
    usableAvailableQuantity: spec.usableAvailableQuantity,
  }));
}

export function getPreviewBatchById(
  batchId: string,
  accessibleFacilities: ShellFacilitySummary[],
): { batch: BatchDTO; facility: ShellFacilitySummary } | null {
  const spec = PREVIEW_BATCH_SPECS.find((b) => b.id === batchId);
  if (!spec) return null;
  const facility = accessibleFacilities.find(
    (f) => f.code === spec.facilityCode,
  );
  if (!facility) return null;
  return {
    batch: {
      id: spec.id,
      facilityId: facility.id,
      medicineId: spec.medicineId,
      batchNumber: spec.batchNumber,
      expiryDate: spec.expiryDate,
      qualityStatus: spec.qualityStatus,
      physicalQuantity: spec.physicalQuantity,
      reservedQuantity: spec.reservedQuantity,
      quarantinedQuantity: spec.quarantinedQuantity,
      expiredQuantity: spec.expiredQuantity,
      usableAvailableQuantity: spec.usableAvailableQuantity,
    },
    facility,
  };
}
