import {
  DEMO_CURRENCY,
  SCENARIO_AS_OF,
  SEED_VERSION,
  SYNTHETIC_LABEL,
  addMinutes,
  isoDate,
  seedUuid,
  utcDay,
} from "./ids";
import {
  FACILITY_SPECS,
  MEDICINE_SPECS,
  ROUTE_CORRIDOR_SPECS,
  TRANSPORT_PROFILE_SPECS,
  haversineDistanceKm,
} from "./catalog";
import type {
  Criticality,
  JsonObject,
  PurchaseOrderStatus,
  SeedAuditEvent,
  SeedConsumptionRecord,
  SeedDecisionExplanation,
  SeedFacility,
  SeedInventoryLedgerEntry,
  SeedMedicine,
  SeedMedicineBatch,
  SeedPurchaseOrder,
  SeedPurchaseOrderLine,
  SeedRecommendation,
  SeedRecommendationCandidate,
  SeedSimulationRun,
  SeedStockPolicy,
  SeedSupplier,
  SeedSupplierMedicine,
  SeedTransfer,
  SeedTransferEvent,
  SeedTransferLineBatch,
  SeedTransportPricingProfile,
  SeedUser,
  TransferStatus,
  UrgencyTier,
} from "./types";

type BatchDefinition = {
  facilityCode: string;
  medicineCode: string;
  batchNumber: string;
  expiryOffsetDays: number;
  receivedOffsetDays: number;
  qualityStatus?: string;
  closingPhysical: number;
  quarantined?: number;
  quarantineOffsetDays?: number;
  expired?: number;
  consumedPattern?: (dayOffset: number) => number | null;
  consumptionSourceBatch?: boolean;
};

type PolicyDefinition = {
  facilityCode: string;
  medicineCode: string;
  safetyStockQuantity: number;
  reviewPeriodDays: number;
  forecastHorizonDays: number;
  donorReviewPeriodDays: number;
  criticalityOverride?: Criticality | null;
  minRemainingShelfLifeDays: number | null;
  deliverySafetyBufferMinutes: number;
  serviceDependencyScore: number;
};

type ConsumptionSchedule = {
  facilityCode: string;
  medicineCode: string;
  targetBatchNumber: string | ((dayOffset: number) => string);
  dailyQuantity: (dayOffset: number) => number | null;
};

export type OperationalBuildInput = {
  asOf: Date;
  facilities: SeedFacility[];
  medicines: SeedMedicine[];
  users: SeedUser[];
  suppliers: SeedSupplier[];
  supplierMedicines: SeedSupplierMedicine[];
  transportPricingProfiles: SeedTransportPricingProfile[];
};

export type OperationalBuildOutput = {
  stockPolicies: SeedStockPolicy[];
  medicineBatches: SeedMedicineBatch[];
  inventoryLedgerEntries: SeedInventoryLedgerEntry[];
  consumptionRecords: SeedConsumptionRecord[];
  purchaseOrders: SeedPurchaseOrder[];
  purchaseOrderLines: SeedPurchaseOrderLine[];
  recommendations: SeedRecommendation[];
  recommendationCandidates: SeedRecommendationCandidate[];
  transfers: SeedTransfer[];
  transferLineBatches: SeedTransferLineBatch[];
  transferEvents: SeedTransferEvent[];
  simulationRuns: SeedSimulationRun[];
  decisionExplanations: SeedDecisionExplanation[];
  auditEvents: SeedAuditEvent[];
};

export function buildOperationalData(
  input: OperationalBuildInput,
): OperationalBuildOutput {
  const { asOf, facilities, medicines, users, suppliers, supplierMedicines } =
    input;

  const facByCode = new Map(facilities.map((f) => [f.code, f]));
  const medByCode = new Map(medicines.map((m) => [m.canonicalCode, m]));
  const supByCode = new Map(suppliers.map((s) => [s.code, s]));
  const userByEmail = new Map(users.map((u) => [u.email, u]));
  const supMedByPair = new Map(
    supplierMedicines.map((sm) => [`${sm.supplierId}:${sm.medicineId}`, sm]),
  );

  const actorAdmin = userByEmail.get("platform_admin@demo.medibridge.invalid")!;
  const actorOfficerA = userByEmail.get(
    "inventory_officer@demo.medibridge.invalid",
  )!;
  const actorManagerB = userByEmail.get(
    "facility_manager@demo.medibridge.invalid",
  )!;
  const actorLogisticsB = userByEmail.get(
    "logistics_coordinator@demo.medibridge.invalid",
  )!;
  const actorProcurementA = userByEmail.get(
    "procurement_officer@demo.medibridge.invalid",
  )!;
  const actorProcurementApprover = userByEmail.get(
    "procurement.approver@demo.medibridge.invalid",
  )!;
  const actorManagerAF = userByEmail.get(
    "manager.af@demo.medibridge.invalid",
  )!;
  const actorOpsDE = userByEmail.get("ops.de@demo.medibridge.invalid")!;
  const actorManagerCH = userByEmail.get(
    "manager.ch@demo.medibridge.invalid",
  )!;
  const actorManagerGIJ = userByEmail.get(
    "manager.gij@demo.medibridge.invalid",
  )!;
  const actorLogisticsNet = userByEmail.get(
    "logistics.regional@demo.medibridge.invalid",
  )!;

  const policiesMap = new Map<string, SeedStockPolicy>();
  const batchesMap = new Map<string, SeedMedicineBatch>();
  const batchByKey = new Map<string, SeedMedicineBatch>();
  const ledger: SeedInventoryLedgerEntry[] = [];
  const consumption: SeedConsumptionRecord[] = [];
  const purchaseOrders: SeedPurchaseOrder[] = [];
  const purchaseOrderLines: SeedPurchaseOrderLine[] = [];
  const recommendations: SeedRecommendation[] = [];
  const recommendationCandidates: SeedRecommendationCandidate[] = [];
  const transfers: SeedTransfer[] = [];
  const transferLineBatches: SeedTransferLineBatch[] = [];
  const transferEvents: SeedTransferEvent[] = [];
  const simulationRuns: SeedSimulationRun[] = [];
  const decisionExplanations: SeedDecisionExplanation[] = [];
  const auditEvents: SeedAuditEvent[] = [];

  const policyKey = (facCode: string, medCode: string) =>
    `${facCode}::${medCode}`;
  const batchKey = (facCode: string, medCode: string, batchNo: string) =>
    `${facCode}::${medCode}::${batchNo}`;

  const putPolicy = (def: PolicyDefinition) => {
    const fac = facByCode.get(def.facilityCode);
    const med = medByCode.get(def.medicineCode);
    if (!fac || !med) {
      throw new Error(
        `Invalid policy ref ${def.facilityCode}/${def.medicineCode}`,
      );
    }
    const key = policyKey(def.facilityCode, def.medicineCode);
    policiesMap.set(key, {
      id: seedUuid(`policy:${key}`),
      safetyStockQuantity: def.safetyStockQuantity,
      reviewPeriodDays: def.reviewPeriodDays,
      forecastHorizonDays: def.forecastHorizonDays,
      donorReviewPeriodDays: def.donorReviewPeriodDays,
      criticalityOverride: def.criticalityOverride ?? null,
      minRemainingShelfLifeDays: def.minRemainingShelfLifeDays,
      deliverySafetyBufferMinutes: def.deliverySafetyBufferMinutes,
      serviceDependencyScore: def.serviceDependencyScore,
      updatedAt: asOf,
      facilityId: fac.id,
      medicineId: med.id,
    });
  };

  // Track cumulative historical consumption on a batch before finalizing opening RECEIPT
  const batchConsumptionByKey = new Map<
    string,
    Array<{ dayOffset: number; qty: number }>
  >();

  const registerConsumption = (schedule: ConsumptionSchedule) => {
    const fac = facByCode.get(schedule.facilityCode);
    const med = medByCode.get(schedule.medicineCode);
    if (!fac || !med) {
      throw new Error(
        `Invalid consumption ref ${schedule.facilityCode}/${schedule.medicineCode}`,
      );
    }
    for (let d = -90; d < 0; d++) {
      const qty = schedule.dailyQuantity(d);
      if (qty === null) continue;
      const targetBatch =
        typeof schedule.targetBatchNumber === "function"
          ? schedule.targetBatchNumber(d)
          : schedule.targetBatchNumber;
      const bKey = batchKey(
        schedule.facilityCode,
        schedule.medicineCode,
        targetBatch,
      );
      const entries = batchConsumptionByKey.get(bKey) ?? [];
      const dayTs = utcDay(asOf, d);
      const dayDate = utcDay(asOf, d, true);
      consumption.push({
        id: seedUuid(`consumption:${schedule.facilityCode}:${schedule.medicineCode}:${d}`),
        consumedOn: dayDate,
        quantity: qty,
        source: "SYNTHETIC_90D",
        confidence: 1.0,
        createdAt: dayTs,
        facilityId: fac.id,
        medicineId: med.id,
      });
      if (qty > 0) {
        entries.push({ dayOffset: d, qty });
      }
      batchConsumptionByKey.set(bKey, entries);
    }
  };

  const batchDefs: BatchDefinition[] = [];
  const addBatch = (def: BatchDefinition) => {
    batchDefs.push(def);
  };

  // ---------------------------------------------------------------------------
  // 1. FLAGSHIP THREE-FACILITY DEMO SCENARIO (DEMO-A, DEMO-B, DEMO-C on DEMO-X)
  // ---------------------------------------------------------------------------
  putPolicy({
    facilityCode: "DEMO-A",
    medicineCode: "DEMO-X",
    safetyStockQuantity: 10,
    reviewPeriodDays: 7,
    forecastHorizonDays: 30,
    donorReviewPeriodDays: 7,
    minRemainingShelfLifeDays: 7,
    deliverySafetyBufferMinutes: 60,
    serviceDependencyScore: 0.7,
  });
  putPolicy({
    facilityCode: "DEMO-B",
    medicineCode: "DEMO-X",
    safetyStockQuantity: 30,
    reviewPeriodDays: 7,
    forecastHorizonDays: 30,
    donorReviewPeriodDays: 7,
    minRemainingShelfLifeDays: 7,
    deliverySafetyBufferMinutes: 60,
    serviceDependencyScore: 0.5,
  });
  putPolicy({
    facilityCode: "DEMO-C",
    medicineCode: "DEMO-X",
    safetyStockQuantity: 25,
    reviewPeriodDays: 7,
    forecastHorizonDays: 30,
    donorReviewPeriodDays: 7,
    minRemainingShelfLifeDays: 7,
    deliverySafetyBufferMinutes: 60,
    serviceDependencyScore: 0.45,
  });

  // Facility A (Recipient): 20 usable units across 2 batches (10 near-expiry + 10 long-dated)
  addBatch({
    facilityCode: "DEMO-A",
    medicineCode: "DEMO-X",
    batchNumber: "DEMO-0-0",
    expiryOffsetDays: 10,
    receivedOffsetDays: -31,
    closingPhysical: 10,
  });
  addBatch({
    facilityCode: "DEMO-A",
    medicineCode: "DEMO-X",
    batchNumber: "DEMO-0-1",
    expiryOffsetDays: 180,
    receivedOffsetDays: -95,
    closingPhysical: 10,
  });
  registerConsumption({
    facilityCode: "DEMO-A",
    medicineCode: "DEMO-X",
    targetBatchNumber: (d) => (d >= -31 ? "DEMO-0-0" : "DEMO-0-1"),
    dailyQuantity: () => 5,
  });

  // Facility B (Primary Donor): 100 physical, 20 quarantined, 80 usable, safetyStock 30, ADU 1/day
  // 7-day projected surplus = 80 - 7 - 30 = 43 units; near-expiry batch B-0 has 40 units (+10d)
  addBatch({
    facilityCode: "DEMO-B",
    medicineCode: "DEMO-X",
    batchNumber: "DEMO-1-0",
    expiryOffsetDays: 10,
    receivedOffsetDays: -31,
    closingPhysical: 40,
  });
  addBatch({
    facilityCode: "DEMO-B",
    medicineCode: "DEMO-X",
    batchNumber: "DEMO-1-1",
    expiryOffsetDays: 180,
    receivedOffsetDays: -95,
    closingPhysical: 60,
    quarantined: 20,
    quarantineOffsetDays: -30,
  });
  registerConsumption({
    facilityCode: "DEMO-B",
    medicineCode: "DEMO-X",
    targetBatchNumber: (d) => (d >= -31 ? "DEMO-1-0" : "DEMO-1-1"),
    dailyQuantity: () => 1,
  });

  // Facility C (Alternative Donor): 45 usable across 2 batches, safetyStock 25, ADU 1/day
  // 7-day projected surplus = 45 - 7 - 25 = 13 units
  addBatch({
    facilityCode: "DEMO-C",
    medicineCode: "DEMO-X",
    batchNumber: "DEMO-2-0",
    expiryOffsetDays: 10,
    receivedOffsetDays: -31,
    closingPhysical: 20,
  });
  addBatch({
    facilityCode: "DEMO-C",
    medicineCode: "DEMO-X",
    batchNumber: "DEMO-2-1",
    expiryOffsetDays: 180,
    receivedOffsetDays: -95,
    closingPhysical: 25,
  });
  registerConsumption({
    facilityCode: "DEMO-C",
    medicineCode: "DEMO-X",
    targetBatchNumber: (d) => (d >= -31 ? "DEMO-2-0" : "DEMO-2-1"),
    dailyQuantity: () => 1,
  });

  // ---------------------------------------------------------------------------
  // 2. SCENARIO 1 (IMMINENT STOCKOUT) & SCENARIO 2 (DONOR SAFE SURPLUS) — SYN-MED-02
  // ---------------------------------------------------------------------------
  putPolicy({
    facilityCode: "DEMO-A",
    medicineCode: "SYN-MED-02",
    safetyStockQuantity: 24,
    reviewPeriodDays: 7,
    forecastHorizonDays: 30,
    donorReviewPeriodDays: 7,
    minRemainingShelfLifeDays: 14,
    deliverySafetyBufferMinutes: 120,
    serviceDependencyScore: 0.9,
  });
  putPolicy({
    facilityCode: "DEMO-D",
    medicineCode: "SYN-MED-02",
    safetyStockQuantity: 40,
    reviewPeriodDays: 7,
    forecastHorizonDays: 30,
    donorReviewPeriodDays: 7,
    minRemainingShelfLifeDays: 14,
    deliverySafetyBufferMinutes: 120,
    serviceDependencyScore: 0.5,
  });
  putPolicy({
    facilityCode: "DEMO-E",
    medicineCode: "SYN-MED-02",
    safetyStockQuantity: 20,
    reviewPeriodDays: 7,
    forecastHorizonDays: 30,
    donorReviewPeriodDays: 7,
    minRemainingShelfLifeDays: 14,
    deliverySafetyBufferMinutes: 120,
    serviceDependencyScore: 0.6,
  });

  // DEMO-A (Imminent stockout): 12 usable (+45d), 6 expired (-2d), ADU = 8/day -> 1.5 daysOfSupply
  addBatch({
    facilityCode: "DEMO-A",
    medicineCode: "SYN-MED-02",
    batchNumber: "B-A-M02-01",
    expiryOffsetDays: 45,
    receivedOffsetDays: -95,
    closingPhysical: 12,
  });
  addBatch({
    facilityCode: "DEMO-A",
    medicineCode: "SYN-MED-02",
    batchNumber: "B-A-M02-02",
    expiryOffsetDays: -2,
    receivedOffsetDays: -60,
    closingPhysical: 6,
    expired: 6,
  });
  registerConsumption({
    facilityCode: "DEMO-A",
    medicineCode: "SYN-MED-02",
    targetBatchNumber: "B-A-M02-01",
    dailyQuantity: () => 8,
  });

  // DEMO-D (Donor with safe surplus):
  // B-D-M02-01: physical 110 (10 reserved by TRF-RESERVED-01 -> 100 usable, expiry +60d)
  // B-D-M02-02: physical 80 (80 usable, expiry +240d)
  // Total usable = 180, safetyStock = 40, ADU = 4/day (28 over 7d) -> surplus = 112
  addBatch({
    facilityCode: "DEMO-D",
    medicineCode: "SYN-MED-02",
    batchNumber: "B-D-M02-01",
    expiryOffsetDays: 60,
    receivedOffsetDays: -45,
    closingPhysical: 110,
  });
  addBatch({
    facilityCode: "DEMO-D",
    medicineCode: "SYN-MED-02",
    batchNumber: "B-D-M02-02",
    expiryOffsetDays: 240,
    receivedOffsetDays: -95,
    closingPhysical: 80,
  });
  registerConsumption({
    facilityCode: "DEMO-D",
    medicineCode: "SYN-MED-02",
    targetBatchNumber: (d) => (d >= -45 ? "B-D-M02-01" : "B-D-M02-02"),
    dailyQuantity: () => 4,
  });

  // DEMO-E baseline for SYN-MED-02 (receives 10 reserved transfer from D)
  addBatch({
    facilityCode: "DEMO-E",
    medicineCode: "SYN-MED-02",
    batchNumber: "B-E-M02-01",
    expiryOffsetDays: 110,
    receivedOffsetDays: -95,
    closingPhysical: 24,
  });
  addBatch({
    facilityCode: "DEMO-E",
    medicineCode: "SYN-MED-02",
    batchNumber: "B-E-M02-02",
    expiryOffsetDays: 200,
    receivedOffsetDays: -25,
    closingPhysical: 16,
  });
  registerConsumption({
    facilityCode: "DEMO-E",
    medicineCode: "SYN-MED-02",
    targetBatchNumber: "B-E-M02-01",
    dailyQuantity: () => 2,
  });

  // ---------------------------------------------------------------------------
  // 3. SCENARIO 3 (BATCH APPROACHING EXPIRY & FEFO RESCUE) — SYN-MED-03
  // ---------------------------------------------------------------------------
  putPolicy({
    facilityCode: "DEMO-F",
    medicineCode: "SYN-MED-03",
    safetyStockQuantity: 15,
    reviewPeriodDays: 7,
    forecastHorizonDays: 30,
    donorReviewPeriodDays: 7,
    minRemainingShelfLifeDays: 10,
    deliverySafetyBufferMinutes: 90,
    serviceDependencyScore: 0.75,
  });
  putPolicy({
    facilityCode: "DEMO-E",
    medicineCode: "SYN-MED-03",
    safetyStockQuantity: 30,
    reviewPeriodDays: 7,
    forecastHorizonDays: 30,
    donorReviewPeriodDays: 7,
    minRemainingShelfLifeDays: 10,
    deliverySafetyBufferMinutes: 90,
    serviceDependencyScore: 0.45,
  });
  putPolicy({
    facilityCode: "DEMO-G",
    medicineCode: "SYN-MED-03",
    safetyStockQuantity: 20,
    reviewPeriodDays: 7,
    forecastHorizonDays: 30,
    donorReviewPeriodDays: 7,
    minRemainingShelfLifeDays: 10,
    deliverySafetyBufferMinutes: 90,
    serviceDependencyScore: 0.4,
  });

  // Recipient DEMO-F: 15 usable across 2 batches, ADU = 5/day -> 3 daysOfSupply, need = 35
  addBatch({
    facilityCode: "DEMO-F",
    medicineCode: "SYN-MED-03",
    batchNumber: "B-F-M03-01",
    expiryOffsetDays: 90,
    receivedOffsetDays: -95,
    closingPhysical: 10,
  });
  addBatch({
    facilityCode: "DEMO-F",
    medicineCode: "SYN-MED-03",
    batchNumber: "B-F-M03-02",
    expiryOffsetDays: 160,
    receivedOffsetDays: -25,
    closingPhysical: 5,
  });
  registerConsumption({
    facilityCode: "DEMO-F",
    medicineCode: "SYN-MED-03",
    targetBatchNumber: "B-F-M03-01",
    dailyQuantity: () => 5,
  });

  // Donor DEMO-E: near-expiry batch +12d (90 usable, ADU=2/day -> 66 potentially unused!)
  // plus long-dated +210d (120 usable) and quarantined +15d (30 quarantined)
  addBatch({
    facilityCode: "DEMO-E",
    medicineCode: "SYN-MED-03",
    batchNumber: "B-E-M03-01",
    expiryOffsetDays: 12,
    receivedOffsetDays: -40,
    closingPhysical: 90,
  });
  addBatch({
    facilityCode: "DEMO-E",
    medicineCode: "SYN-MED-03",
    batchNumber: "B-E-M03-02",
    expiryOffsetDays: 210,
    receivedOffsetDays: -95,
    closingPhysical: 120,
  });
  addBatch({
    facilityCode: "DEMO-E",
    medicineCode: "SYN-MED-03",
    batchNumber: "B-E-M03-03",
    expiryOffsetDays: 15,
    receivedOffsetDays: -30,
    closingPhysical: 30,
    quarantined: 30,
    quarantineOffsetDays: -12,
  });
  registerConsumption({
    facilityCode: "DEMO-E",
    medicineCode: "SYN-MED-03",
    targetBatchNumber: (d) => (d >= -40 ? "B-E-M03-01" : "B-E-M03-02"),
    dailyQuantity: () => 2,
  });

  // Donor DEMO-G: near-expiry +8d batch (below DEMO-F minRemainingShelfLifeDays = 10 -> REJECTED for INSUFFICIENT_SHELF_LIFE)
  // plus quarantined long-dated batch (15 quarantined -> 0 usable); 7-day surplus = 50 - 7 - 20 = 23, but 0 eligible!
  addBatch({
    facilityCode: "DEMO-G",
    medicineCode: "SYN-MED-03",
    batchNumber: "B-G-M03-01",
    expiryOffsetDays: 8,
    receivedOffsetDays: -95,
    closingPhysical: 50,
  });
  addBatch({
    facilityCode: "DEMO-G",
    medicineCode: "SYN-MED-03",
    batchNumber: "B-G-M03-02",
    expiryOffsetDays: 120,
    receivedOffsetDays: -30,
    closingPhysical: 15,
    quarantined: 15,
    quarantineOffsetDays: -8,
  });
  registerConsumption({
    facilityCode: "DEMO-G",
    medicineCode: "SYN-MED-03",
    targetBatchNumber: "B-G-M03-01",
    dailyQuantity: () => 1,
  });

  // ---------------------------------------------------------------------------
  // 4. SCENARIO 4 (DONOR STOCK CONSTRAINED BY SAFETY STOCK, COLD CHAIN) — SYN-MED-04
  // ---------------------------------------------------------------------------
  putPolicy({
    facilityCode: "DEMO-A",
    medicineCode: "SYN-MED-04",
    safetyStockQuantity: 15,
    reviewPeriodDays: 7,
    forecastHorizonDays: 30,
    donorReviewPeriodDays: 7,
    minRemainingShelfLifeDays: 21,
    deliverySafetyBufferMinutes: 90,
    serviceDependencyScore: 0.92,
  });
  putPolicy({
    facilityCode: "DEMO-C",
    medicineCode: "SYN-MED-04",
    safetyStockQuantity: 35,
    reviewPeriodDays: 7,
    forecastHorizonDays: 30,
    donorReviewPeriodDays: 7,
    minRemainingShelfLifeDays: 21,
    deliverySafetyBufferMinutes: 90,
    serviceDependencyScore: 0.6,
  });
  putPolicy({
    facilityCode: "DEMO-H",
    medicineCode: "SYN-MED-04",
    safetyStockQuantity: 40,
    reviewPeriodDays: 7,
    forecastHorizonDays: 30,
    donorReviewPeriodDays: 7,
    minRemainingShelfLifeDays: 21,
    deliverySafetyBufferMinutes: 90,
    serviceDependencyScore: 0.55,
  });
  putPolicy({
    facilityCode: "DEMO-D",
    medicineCode: "SYN-MED-04",
    safetyStockQuantity: 30,
    reviewPeriodDays: 7,
    forecastHorizonDays: 30,
    donorReviewPeriodDays: 7,
    minRemainingShelfLifeDays: 21,
    deliverySafetyBufferMinutes: 90,
    serviceDependencyScore: 0.5,
  });

  // DEMO-A recipient (cold-chain Insulin Glargine): 10 usable, ADU=5/day -> 2.0 days, need=40
  addBatch({
    facilityCode: "DEMO-A",
    medicineCode: "SYN-MED-04",
    batchNumber: "B-A-M04-01",
    expiryOffsetDays: 90,
    receivedOffsetDays: -95,
    closingPhysical: 6,
  });
  addBatch({
    facilityCode: "DEMO-A",
    medicineCode: "SYN-MED-04",
    batchNumber: "B-A-M04-02",
    expiryOffsetDays: 140,
    receivedOffsetDays: -20,
    closingPhysical: 4,
  });
  registerConsumption({
    facilityCode: "DEMO-A",
    medicineCode: "SYN-MED-04",
    targetBatchNumber: "B-A-M04-01",
    dailyQuantity: () => 5,
  });

  // DEMO-C constrained donor: 60 physical (15 quarantined -> 45 usable), ADU=2/day (14 over 7d), safetyStock=35
  // minProjectedStock = 45 - 14 = 31 < 35 -> donorSurplus = 0!
  addBatch({
    facilityCode: "DEMO-C",
    medicineCode: "SYN-MED-04",
    batchNumber: "B-C-M04-01",
    expiryOffsetDays: 120,
    receivedOffsetDays: -95,
    closingPhysical: 45,
  });
  addBatch({
    facilityCode: "DEMO-C",
    medicineCode: "SYN-MED-04",
    batchNumber: "B-C-M04-02",
    expiryOffsetDays: 60,
    receivedOffsetDays: -30,
    closingPhysical: 15,
    quarantined: 15,
    quarantineOffsetDays: -5,
  });
  registerConsumption({
    facilityCode: "DEMO-C",
    medicineCode: "SYN-MED-04",
    targetBatchNumber: "B-C-M04-01",
    dailyQuantity: () => 2,
  });

  // DEMO-H exact safety stock boundary: 40 usable == 40 safetyStock, ADU=1/day -> surplus = 0!
  addBatch({
    facilityCode: "DEMO-H",
    medicineCode: "SYN-MED-04",
    batchNumber: "B-H-M04-01",
    expiryOffsetDays: 130,
    receivedOffsetDays: -95,
    closingPhysical: 25,
  });
  addBatch({
    facilityCode: "DEMO-H",
    medicineCode: "SYN-MED-04",
    batchNumber: "B-H-M04-02",
    expiryOffsetDays: 190,
    receivedOffsetDays: -35,
    closingPhysical: 15,
  });
  registerConsumption({
    facilityCode: "DEMO-H",
    medicineCode: "SYN-MED-04",
    targetBatchNumber: "B-H-M04-01",
    dailyQuantity: () => 1,
  });

  // DEMO-D valid cold-chain donor: 140 usable, safetyStock=30, ADU=3/day (21 over 7d) -> surplus=89
  addBatch({
    facilityCode: "DEMO-D",
    medicineCode: "SYN-MED-04",
    batchNumber: "B-D-M04-01",
    expiryOffsetDays: 150,
    receivedOffsetDays: -95,
    closingPhysical: 80,
  });
  addBatch({
    facilityCode: "DEMO-D",
    medicineCode: "SYN-MED-04",
    batchNumber: "B-D-M04-02",
    expiryOffsetDays: 220,
    receivedOffsetDays: -25,
    closingPhysical: 60,
  });
  registerConsumption({
    facilityCode: "DEMO-D",
    medicineCode: "SYN-MED-04",
    targetBatchNumber: "B-D-M04-01",
    dailyQuantity: () => 3,
  });

  // ---------------------------------------------------------------------------
  // 5. SCENARIO 5 (TRANSPORTATION DEADLINE FAILURE) — SYN-MED-05
  // ---------------------------------------------------------------------------
  putPolicy({
    facilityCode: "DEMO-A",
    medicineCode: "SYN-MED-05",
    safetyStockQuantity: 16,
    reviewPeriodDays: 7,
    forecastHorizonDays: 30,
    donorReviewPeriodDays: 7,
    minRemainingShelfLifeDays: 14,
    deliverySafetyBufferMinutes: 180,
    serviceDependencyScore: 0.95,
  });
  putPolicy({
    facilityCode: "DEMO-I",
    medicineCode: "SYN-MED-05",
    safetyStockQuantity: 50,
    reviewPeriodDays: 7,
    forecastHorizonDays: 30,
    donorReviewPeriodDays: 7,
    minRemainingShelfLifeDays: 14,
    deliverySafetyBufferMinutes: 180,
    serviceDependencyScore: 0.4,
  });
  putPolicy({
    facilityCode: "DEMO-B",
    medicineCode: "SYN-MED-05",
    safetyStockQuantity: 25,
    reviewPeriodDays: 7,
    forecastHorizonDays: 30,
    donorReviewPeriodDays: 7,
    minRemainingShelfLifeDays: 14,
    deliverySafetyBufferMinutes: 180,
    serviceDependencyScore: 0.55,
  });

  // DEMO-A recipient: 8 usable, ADU=8/day -> stockout at +24h (2026-12-07T00:00:00Z),
  // deadline = 2026-12-06T21:00:00Z (+1260 min), need = 64
  addBatch({
    facilityCode: "DEMO-A",
    medicineCode: "SYN-MED-05",
    batchNumber: "B-A-M05-01",
    expiryOffsetDays: 75,
    receivedOffsetDays: -95,
    closingPhysical: 5,
  });
  addBatch({
    facilityCode: "DEMO-A",
    medicineCode: "SYN-MED-05",
    batchNumber: "B-A-M05-02",
    expiryOffsetDays: 150,
    receivedOffsetDays: -30,
    closingPhysical: 3,
  });
  registerConsumption({
    facilityCode: "DEMO-A",
    medicineCode: "SYN-MED-05",
    targetBatchNumber: "B-A-M05-01",
    dailyQuantity: () => 8,
  });

  // DEMO-I distant donor: 264 usable, surplus = 264 - 14 - 50 = 200, BUT travel=1140m + ops 210m = 1350m > 1260m!
  addBatch({
    facilityCode: "DEMO-I",
    medicineCode: "SYN-MED-05",
    batchNumber: "B-I-M05-01",
    expiryOffsetDays: 120,
    receivedOffsetDays: -95,
    closingPhysical: 144,
  });
  addBatch({
    facilityCode: "DEMO-I",
    medicineCode: "SYN-MED-05",
    batchNumber: "B-I-M05-02",
    expiryOffsetDays: 240,
    receivedOffsetDays: -20,
    closingPhysical: 120,
  });
  registerConsumption({
    facilityCode: "DEMO-I",
    medicineCode: "SYN-MED-05",
    targetBatchNumber: "B-I-M05-01",
    dailyQuantity: () => 2,
  });

  // DEMO-B nearby donor: 110 usable, safetyStock=25, ADU=2 (14 over 7d) -> surplus=71, ETA=99m -> ON_TIME!
  addBatch({
    facilityCode: "DEMO-B",
    medicineCode: "SYN-MED-05",
    batchNumber: "B-B-M05-01",
    expiryOffsetDays: 95,
    receivedOffsetDays: -95,
    closingPhysical: 65,
  });
  addBatch({
    facilityCode: "DEMO-B",
    medicineCode: "SYN-MED-05",
    batchNumber: "B-B-M05-02",
    expiryOffsetDays: 210,
    receivedOffsetDays: -20,
    closingPhysical: 45,
  });
  registerConsumption({
    facilityCode: "DEMO-B",
    medicineCode: "SYN-MED-05",
    targetBatchNumber: "B-B-M05-01",
    dailyQuantity: () => 2,
  });

  // ---------------------------------------------------------------------------
  // 6. SCENARIO 6 (EMERGENCY DEMAND INCREASE) — SYN-MED-07 at DEMO-F
  // ---------------------------------------------------------------------------
  putPolicy({
    facilityCode: "DEMO-F",
    medicineCode: "SYN-MED-07",
    safetyStockQuantity: 30,
    reviewPeriodDays: 7,
    forecastHorizonDays: 30,
    donorReviewPeriodDays: 7,
    minRemainingShelfLifeDays: 14,
    deliverySafetyBufferMinutes: 90,
    serviceDependencyScore: 0.92,
  });
  putPolicy({
    facilityCode: "DEMO-D",
    medicineCode: "SYN-MED-07",
    safetyStockQuantity: 40,
    reviewPeriodDays: 7,
    forecastHorizonDays: 30,
    donorReviewPeriodDays: 7,
    minRemainingShelfLifeDays: 14,
    deliverySafetyBufferMinutes: 90,
    serviceDependencyScore: 0.5,
  });

  // DEMO-F: 32 usable across 2 batches; 90-day history = 4/day for d=-90..-8 (83d) then 16/day for d=-7..-1 (7d)
  // Surge ratio = 16 / 4 = 4.0x; recent 7d ADU = 16 -> 2.0 daysOfSupply!
  addBatch({
    facilityCode: "DEMO-F",
    medicineCode: "SYN-MED-07",
    batchNumber: "B-F-M07-01",
    expiryOffsetDays: 150,
    receivedOffsetDays: -95,
    closingPhysical: 20,
  });
  addBatch({
    facilityCode: "DEMO-F",
    medicineCode: "SYN-MED-07",
    batchNumber: "B-F-M07-02",
    expiryOffsetDays: 240,
    receivedOffsetDays: -15,
    closingPhysical: 12,
  });
  registerConsumption({
    facilityCode: "DEMO-F",
    medicineCode: "SYN-MED-07",
    targetBatchNumber: "B-F-M07-01",
    dailyQuantity: (d) => (d >= -7 ? 16 : 4),
  });

  // DEMO-D donor for SYN-MED-07: 150 usable, safetyStock=40, ADU=3 (21 over 7d) -> surplus=89
  addBatch({
    facilityCode: "DEMO-D",
    medicineCode: "SYN-MED-07",
    batchNumber: "B-D-M07-01",
    expiryOffsetDays: 140,
    receivedOffsetDays: -95,
    closingPhysical: 90,
  });
  addBatch({
    facilityCode: "DEMO-D",
    medicineCode: "SYN-MED-07",
    batchNumber: "B-D-M07-02",
    expiryOffsetDays: 220,
    receivedOffsetDays: -20,
    closingPhysical: 60,
  });
  registerConsumption({
    facilityCode: "DEMO-D",
    medicineCode: "SYN-MED-07",
    targetBatchNumber: "B-D-M07-01",
    dailyQuantity: () => 3,
  });

  // ---------------------------------------------------------------------------
  // 7. EDGE CASES & REMAINING 30-MEDICINE / 10-FACILITY NETWORK COVERAGE
  // ---------------------------------------------------------------------------

  // Edge Case A: Missing shelf-life policy (minRemainingShelfLifeDays = null) at DEMO-B / SYN-MED-15
  putPolicy({
    facilityCode: "DEMO-B",
    medicineCode: "SYN-MED-15",
    safetyStockQuantity: 20,
    reviewPeriodDays: 7,
    forecastHorizonDays: 30,
    donorReviewPeriodDays: 7,
    minRemainingShelfLifeDays: null,
    deliverySafetyBufferMinutes: 90,
    serviceDependencyScore: 0.65,
  });
  addBatch({
    facilityCode: "DEMO-B",
    medicineCode: "SYN-MED-15",
    batchNumber: "B-B-M15-01",
    expiryOffsetDays: 60,
    receivedOffsetDays: -95,
    closingPhysical: 24,
  });
  addBatch({
    facilityCode: "DEMO-B",
    medicineCode: "SYN-MED-15",
    batchNumber: "B-B-M15-02",
    expiryOffsetDays: 180,
    receivedOffsetDays: -25,
    closingPhysical: 26,
  });
  registerConsumption({
    facilityCode: "DEMO-B",
    medicineCode: "SYN-MED-15",
    targetBatchNumber: "B-B-M15-01",
    dailyQuantity: () => 3,
  });

  // Edge Case B: Equal-expiry FEFO tie-breaker + PENDING_QC batch + Expiring-Today batch
  putPolicy({
    facilityCode: "DEMO-H",
    medicineCode: "SYN-MED-16",
    safetyStockQuantity: 25,
    reviewPeriodDays: 7,
    forecastHorizonDays: 30,
    donorReviewPeriodDays: 7,
    minRemainingShelfLifeDays: 10,
    deliverySafetyBufferMinutes: 90,
    serviceDependencyScore: 0.6,
  });
  addBatch({
    facilityCode: "DEMO-H",
    medicineCode: "SYN-MED-16",
    batchNumber: "B-H-M16-01",
    expiryOffsetDays: 30,
    receivedOffsetDays: -95,
    closingPhysical: 40,
  });
  addBatch({
    facilityCode: "DEMO-H",
    medicineCode: "SYN-MED-16",
    batchNumber: "B-H-M16-02",
    expiryOffsetDays: 30,
    receivedOffsetDays: -20,
    closingPhysical: 50,
  });
  registerConsumption({
    facilityCode: "DEMO-H",
    medicineCode: "SYN-MED-16",
    targetBatchNumber: "B-H-M16-01",
    dailyQuantity: () => 2,
  });

  // PENDING_QC batch at DEMO-D for SYN-MED-09
  putPolicy({
    facilityCode: "DEMO-D",
    medicineCode: "SYN-MED-09",
    safetyStockQuantity: 30,
    reviewPeriodDays: 7,
    forecastHorizonDays: 30,
    donorReviewPeriodDays: 7,
    minRemainingShelfLifeDays: 14,
    deliverySafetyBufferMinutes: 90,
    serviceDependencyScore: 0.55,
  });
  addBatch({
    facilityCode: "DEMO-D",
    medicineCode: "SYN-MED-09",
    batchNumber: "B-D-M09-01",
    expiryOffsetDays: 160,
    receivedOffsetDays: -95,
    closingPhysical: 90,
  });
  addBatch({
    facilityCode: "DEMO-D",
    medicineCode: "SYN-MED-09",
    batchNumber: "B-D-M09-QC",
    expiryOffsetDays: 200,
    receivedOffsetDays: -2,
    qualityStatus: "PENDING_QC",
    closingPhysical: 50,
  });
  registerConsumption({
    facilityCode: "DEMO-D",
    medicineCode: "SYN-MED-09",
    targetBatchNumber: "B-D-M09-01",
    dailyQuantity: () => 4,
  });

  // Expiring-Today batch (expiryOffsetDays = 0 -> usable today 2026-12-06, expires tomorrow) + LIMITED data quality
  putPolicy({
    facilityCode: "DEMO-G",
    medicineCode: "SYN-MED-10",
    safetyStockQuantity: 15,
    reviewPeriodDays: 7,
    forecastHorizonDays: 30,
    donorReviewPeriodDays: 7,
    minRemainingShelfLifeDays: 7,
    deliverySafetyBufferMinutes: 90,
    serviceDependencyScore: 0.65,
  });
  addBatch({
    facilityCode: "DEMO-G",
    medicineCode: "SYN-MED-10",
    batchNumber: "B-G-M10-01",
    expiryOffsetDays: 0,
    receivedOffsetDays: -95,
    closingPhysical: 8,
  });
  addBatch({
    facilityCode: "DEMO-G",
    medicineCode: "SYN-MED-10",
    batchNumber: "B-G-M10-02",
    expiryOffsetDays: 140,
    receivedOffsetDays: -30,
    closingPhysical: 14,
  });
  // Sparse / missing days pattern (every 4th day recorded, rest missing as null -> LIMITED data quality)
  registerConsumption({
    facilityCode: "DEMO-G",
    medicineCode: "SYN-MED-10",
    targetBatchNumber: "B-G-M10-01",
    dailyQuantity: (d) => (Math.abs(d) % 4 === 0 ? 2 : null),
  });

  // Criticality override example: Paracetamol (NORMAL -> HIGH override at DEMO-F)
  putPolicy({
    facilityCode: "DEMO-F",
    medicineCode: "SYN-MED-23",
    safetyStockQuantity: 40,
    reviewPeriodDays: 7,
    forecastHorizonDays: 30,
    donorReviewPeriodDays: 7,
    criticalityOverride: "HIGH",
    minRemainingShelfLifeDays: 30,
    deliverySafetyBufferMinutes: 90,
    serviceDependencyScore: 0.72,
  });
  addBatch({
    facilityCode: "DEMO-F",
    medicineCode: "SYN-MED-23",
    batchNumber: "B-F-M23-01",
    expiryOffsetDays: 180,
    receivedOffsetDays: -95,
    closingPhysical: 65,
  });
  addBatch({
    facilityCode: "DEMO-F",
    medicineCode: "SYN-MED-23",
    batchNumber: "B-F-M23-02",
    expiryOffsetDays: 290,
    receivedOffsetDays: -25,
    closingPhysical: 55,
  });
  registerConsumption({
    facilityCode: "DEMO-F",
    medicineCode: "SYN-MED-23",
    targetBatchNumber: "B-F-M23-01",
    dailyQuantity: () => 6,
  });

  // Populate remaining network combinations across all 10 facilities and all 30 medicines
  // ensuring every facility has >= 10 medicines & >= 20 batches, every medicine is stocked across >= 3 facilities,
  // and every facility respects its storageCapabilities!
  const ambientFacilities = FACILITY_SPECS.map((f) => f.code);
  const coldChainFacilities = FACILITY_SPECS.filter((f) =>
    f.storageCapabilities.includes("COLD_CHAIN"),
  ).map((f) => f.code);

  // Explicit batches for seeded transfers & PO receipts below so balances align cleanly
  const explicitPairs = new Set<string>();
  for (const key of policiesMap.keys()) {
    explicitPairs.add(key);
  }

  // Ensure transfer & PO pairs have policies & batches
  const extraDedicatedPairs: Array<{
    facilityCode: string;
    medicineCode: string;
    adu: number;
    safetyStock: number;
    phys1: number;
    phys2: number;
    exp1: number;
    exp2: number;
    recOffset2?: number;
  }> = [
    // TRF-PROPOSED-01 donor: DEMO-B / SYN-MED-10
    {
      facilityCode: "DEMO-B",
      medicineCode: "SYN-MED-10",
      adu: 2,
      safetyStock: 20,
      phys1: 45,
      phys2: 35,
      exp1: 110,
      exp2: 210,
    },
    // TRF-INTRANSIT-01 donor & recipient: DEMO-D -> DEMO-J / SYN-MED-23
    {
      facilityCode: "DEMO-D",
      medicineCode: "SYN-MED-23",
      adu: 5,
      safetyStock: 50,
      phys1: 240,
      phys2: 180,
      exp1: 180,
      exp2: 300,
    },
    {
      facilityCode: "DEMO-J",
      medicineCode: "SYN-MED-23",
      adu: 4,
      safetyStock: 25,
      phys1: 20,
      phys2: 15,
      exp1: 150,
      exp2: 240,
    },
    // TRF-PARTIAL-01 donor & recipient: DEMO-E -> DEMO-J / SYN-MED-06
    {
      facilityCode: "DEMO-E",
      medicineCode: "SYN-MED-06",
      adu: 4,
      safetyStock: 40,
      phys1: 140,
      phys2: 110,
      exp1: 160,
      exp2: 250,
    },
    {
      facilityCode: "DEMO-J",
      medicineCode: "SYN-MED-06",
      adu: 5,
      safetyStock: 30,
      phys1: 18,
      phys2: 14,
      exp1: 120,
      exp2: 200,
    },
    // TRF-COMPLETED-01 donor & recipient: DEMO-D -> DEMO-C / SYN-MED-11
    {
      facilityCode: "DEMO-D",
      medicineCode: "SYN-MED-11",
      adu: 2,
      safetyStock: 25,
      phys1: 120,
      phys2: 90,
      exp1: 140,
      exp2: 240,
    },
    {
      facilityCode: "DEMO-C",
      medicineCode: "SYN-MED-11",
      adu: 3,
      safetyStock: 20,
      phys1: 25,
      phys2: 20,
      exp1: 140,
      exp2: 220,
    },
    // PO-APPROVED-01 target: DEMO-H / SYN-MED-14
    {
      facilityCode: "DEMO-H",
      medicineCode: "SYN-MED-14",
      adu: 3,
      safetyStock: 20,
      phys1: 18,
      phys2: 12,
      exp1: 95,
      exp2: 180,
    },
    // PO-ORDERED-01 target: DEMO-H / SYN-MED-08 (COLD_CHAIN Oxytocin)
    {
      facilityCode: "DEMO-H",
      medicineCode: "SYN-MED-08",
      adu: 4,
      safetyStock: 25,
      phys1: 22,
      phys2: 18,
      exp1: 105,
      exp2: 195,
    },
    // PO-ORDERED-PARTIAL-01 target: DEMO-E / SYN-MED-12
    {
      facilityCode: "DEMO-E",
      medicineCode: "SYN-MED-12",
      adu: 3,
      safetyStock: 20,
      phys1: 24,
      phys2: 20,
      exp1: 130,
      exp2: 220,
      recOffset2: -2,
    },
    // PO-RECEIVED-01 target: DEMO-B / SYN-MED-09
    {
      facilityCode: "DEMO-B",
      medicineCode: "SYN-MED-09",
      adu: 4,
      safetyStock: 30,
      phys1: 60,
      phys2: 100,
      exp1: 110,
      exp2: 270,
    },
  ];

  for (const item of extraDedicatedPairs) {
    const key = policyKey(item.facilityCode, item.medicineCode);
    explicitPairs.add(key);
    putPolicy({
      facilityCode: item.facilityCode,
      medicineCode: item.medicineCode,
      safetyStockQuantity: item.safetyStock,
      reviewPeriodDays: 7,
      forecastHorizonDays: 30,
      donorReviewPeriodDays: 7,
      minRemainingShelfLifeDays: 14,
      deliverySafetyBufferMinutes: 90,
      serviceDependencyScore: 0.55,
    });
    const suffix = item.medicineCode.replace("SYN-MED-", "M").replace("DEMO-", "DX");
    const facShort = item.facilityCode.replace("DEMO-", "");
    const b1 = `B-${facShort}-${suffix}-01`;
    const b2 = `B-${facShort}-${suffix}-02`;
    addBatch({
      facilityCode: item.facilityCode,
      medicineCode: item.medicineCode,
      batchNumber: b1,
      expiryOffsetDays: item.exp1,
      receivedOffsetDays: -95,
      closingPhysical: item.phys1,
    });
    addBatch({
      facilityCode: item.facilityCode,
      medicineCode: item.medicineCode,
      batchNumber: b2,
      expiryOffsetDays: item.exp2,
      receivedOffsetDays: item.recOffset2 ?? -25,
      closingPhysical: item.phys2,
    });
    registerConsumption({
      facilityCode: item.facilityCode,
      medicineCode: item.medicineCode,
      targetBatchNumber: b1,
      dailyQuantity: () => item.adu,
    });
  }

  // Now rotate across ALL 30 medicines to guarantee full 10x30 network coverage
  MEDICINE_SPECS.forEach((medSpec, mIdx) => {
    const isColdChain = medSpec.storageRequirements.includes("COLD_CHAIN");
    const isControlled = medSpec.storageRequirements.includes("CONTROLLED");
    const eligibleFacilities = isColdChain
      ? coldChainFacilities
      : isControlled
        ? ["DEMO-B", "DEMO-D"]
        : ambientFacilities;

    // Pick 4 deterministic facilities per medicine (or all eligible if fewer)
    const count = Math.min(4, eligibleFacilities.length);
    for (let k = 0; k < count; k++) {
      const facCode = eligibleFacilities[(mIdx + k * 2) % eligibleFacilities.length];
      const key = policyKey(facCode, medSpec.canonicalCode);
      if (explicitPairs.has(key)) continue;
      explicitPairs.add(key);

      const baseAdu =
        medSpec.configuredCriticality === "CRITICAL"
          ? 3
          : medSpec.configuredCriticality === "HIGH"
            ? 4
            : medSpec.configuredCriticality === "NORMAL"
              ? 6
              : 5;
      const safetyStock = baseAdu * 5;
      const facShort = facCode.replace("DEMO-", "");
      const medShort = medSpec.canonicalCode
        .replace("SYN-MED-", "M")
        .replace("DEMO-", "DX");
      const b1 = `B-${facShort}-${medShort}-01`;
      const b2 = `B-${facShort}-${medShort}-02`;

      putPolicy({
        facilityCode: facCode,
        medicineCode: medSpec.canonicalCode,
        safetyStockQuantity: safetyStock,
        reviewPeriodDays: 7,
        forecastHorizonDays: 30,
        donorReviewPeriodDays: 7,
        minRemainingShelfLifeDays: 14,
        deliverySafetyBufferMinutes: 90,
        serviceDependencyScore:
          medSpec.configuredCriticality === "CRITICAL" ? 0.8 : 0.45,
      });
      addBatch({
        facilityCode: facCode,
        medicineCode: medSpec.canonicalCode,
        batchNumber: b1,
        expiryOffsetDays: 45 + ((mIdx * 7 + k * 13) % 60),
        receivedOffsetDays: -95,
        closingPhysical: baseAdu * (6 + k * 2),
      });
      addBatch({
        facilityCode: facCode,
        medicineCode: medSpec.canonicalCode,
        batchNumber: b2,
        expiryOffsetDays: 180 + ((mIdx * 11 + k * 17) % 120),
        receivedOffsetDays: -25,
        closingPhysical: baseAdu * (8 + k * 3),
      });
      // Give full 90-day consumption history on at least the first two rotated facilities per medicine
      // (ensuring every single medicine of the 30 has rich 90-day historical consumption!)
      if (k < 2) {
        registerConsumption({
          facilityCode: facCode,
          medicineCode: medSpec.canonicalCode,
          targetBatchNumber: b1,
          dailyQuantity: (d) =>
            baseAdu + (Math.abs(d + mIdx) % 7 === 0 ? 1 : 0),
        });
      }
    }
  });

  // ---------------------------------------------------------------------------
  // 8. MATERIALIZE BATCHES AND OPENING / CONSUMPTION / QUARANTINE / EXPIRE LEDGER
  // ---------------------------------------------------------------------------
  for (const def of batchDefs) {
    const fac = facByCode.get(def.facilityCode)!;
    const med = medByCode.get(def.medicineCode)!;
    const bKey = batchKey(def.facilityCode, def.medicineCode, def.batchNumber);
    const storageStatus = med.storageRequirements.includes("COLD_CHAIN")
      ? "COLD_CHAIN"
      : "AMBIENT";
    const id = seedUuid(`batch:${bKey}`);
    const receivedAt = utcDay(asOf, def.receivedOffsetDays);
    const expiryDate = utcDay(asOf, def.expiryOffsetDays, true);

    const batch: SeedMedicineBatch = {
      id,
      batchNumber: def.batchNumber,
      expiryDate,
      receivedAt,
      qualityStatus: def.qualityStatus ?? "RELEASED",
      storageStatus,
      physicalQuantity: def.closingPhysical,
      reservedQuantity: 0,
      quarantinedQuantity: def.quarantined ?? 0,
      expiredQuantity: def.expired ?? 0,
      version: 0,
      createdAt: asOf,
      updatedAt: asOf,
      facilityId: fac.id,
      medicineId: med.id,
    };
    batchesMap.set(id, batch);
    batchByKey.set(bKey, batch);

    const consList = batchConsumptionByKey.get(bKey) ?? [];
    const totalConsumed = consList.reduce((acc, item) => acc + item.qty, 0);
    const openingReceiptQty = def.closingPhysical + totalConsumed;

    const receiptKey = `seed-receipt:${bKey}`;
    ledger.push({
      id: seedUuid(`ledger:receipt:${bKey}`),
      eventType: "RECEIPT",
      physicalDelta: openingReceiptQty,
      reservedDelta: 0,
      quarantinedDelta: 0,
      expiredDelta: 0,
      referenceType: "DEMO_SEED",
      referenceId: SEED_VERSION,
      reason: `Synthetic opening receipt for ${def.batchNumber}`,
      idempotencyKey: receiptKey,
      createdAt: receivedAt,
      facilityId: fac.id,
      medicineId: med.id,
      batchId: id,
      actorUserId: actorAdmin.id,
    });

    for (const c of consList) {
      ledger.push({
        id: seedUuid(`ledger:consume:${bKey}:${c.dayOffset}`),
        eventType: "CONSUMPTION",
        physicalDelta: -c.qty,
        reservedDelta: 0,
        quarantinedDelta: 0,
        expiredDelta: 0,
        referenceType: "CONSUMPTION_RECORD",
        referenceId: seedUuid(`consumption:${def.facilityCode}:${def.medicineCode}:${c.dayOffset}`),
        reason: `Synthetic daily consumption on day offset ${c.dayOffset}`,
        idempotencyKey: `seed-consume:${def.facilityCode}:${def.medicineCode}:${c.dayOffset}`,
        createdAt: utcDay(asOf, c.dayOffset),
        facilityId: fac.id,
        medicineId: med.id,
        batchId: id,
        actorUserId: actorAdmin.id,
      });
    }

    if ((def.quarantined ?? 0) > 0) {
      ledger.push({
        id: seedUuid(`ledger:quarantine:${bKey}`),
        eventType: "QUARANTINE",
        physicalDelta: 0,
        reservedDelta: 0,
        quarantinedDelta: def.quarantined!,
        expiredDelta: 0,
        referenceType: "DEMO_SEED",
        referenceId: SEED_VERSION,
        reason: `Synthetic quality hold quarantine on ${def.batchNumber}`,
        idempotencyKey: `seed-quarantine:${bKey}`,
        createdAt: utcDay(asOf, def.quarantineOffsetDays ?? -10),
        facilityId: fac.id,
        medicineId: med.id,
        batchId: id,
        actorUserId: actorAdmin.id,
      });
    }

    if ((def.expired ?? 0) > 0) {
      ledger.push({
        id: seedUuid(`ledger:expire:${bKey}`),
        eventType: "EXPIRE",
        physicalDelta: 0,
        reservedDelta: 0,
        quarantinedDelta: 0,
        expiredDelta: def.expired!,
        referenceType: "DEMO_SEED",
        referenceId: SEED_VERSION,
        reason: `Synthetic expiry recognition on ${def.batchNumber} past ${isoDate(expiryDate)}`,
        idempotencyKey: `seed-expire:${bKey}`,
        createdAt: utcDay(asOf, def.expiryOffsetDays + 1),
        facilityId: fac.id,
        medicineId: med.id,
        batchId: id,
        actorUserId: actorAdmin.id,
      });
    }
  }

  // ---------------------------------------------------------------------------
  // 9. PRE-SEEDED RECOMMENDATIONS (for Scenario 1 & Flagship Demo Inspection)
  // ---------------------------------------------------------------------------
  const addRecommendation = (params: {
    code: string;
    facilityCode: string;
    medicineCode: string;
    status: string;
    predictedStockoutOffsetDays: number | null;
    requiredQuantity: number;
    priorityScore: number;
    reasonCodes: string[];
    inputSnapshot: JsonObject;
    candidates: Array<{
      donorCode: string;
      feasible: boolean;
      rejectionCodes: string[];
      transferableQuantity: number;
      profileKey: string;
      prepMinutes: number;
      handlingMinutes: number;
      receivingMinutes: number;
      deliveryDeadlineMinutesFromAsOf: number | null;
      rankScore: number | null;
      batchAllocations: Array<{ batchNumber: string; quantity: number }>;
    }>;
  }) => {
    const fac = facByCode.get(params.facilityCode)!;
    const med = medByCode.get(params.medicineCode)!;
    const recId = seedUuid(`rec:${params.code}`);
    const predictedStockoutAt =
      params.predictedStockoutOffsetDays !== null
        ? utcDay(asOf, params.predictedStockoutOffsetDays)
        : null;

    recommendations.push({
      id: recId,
      status: params.status,
      predictedStockoutAt,
      requiredQuantity: params.requiredQuantity,
      priorityScore: params.priorityScore,
      reasonCodes: params.reasonCodes,
      inputSnapshot: params.inputSnapshot,
      createdAt: asOf,
      expiresAt: utcDay(asOf, 2),
      facilityId: fac.id,
      medicineId: med.id,
    });

    for (const c of params.candidates) {
      const donor = facByCode.get(c.donorCode)!;
      const corridor = ROUTE_CORRIDOR_SPECS.find(
        (r) =>
          r.originCode === c.donorCode &&
          r.destinationCode === params.facilityCode,
      );
      const profile = TRANSPORT_PROFILE_SPECS.find(
        (p) => p.key === c.profileKey,
      )!;
      const straightKm = haversineDistanceKm(
        donor.latitude!,
        donor.longitude!,
        fac.latitude!,
        fac.longitude!,
      );
      const roadKm = corridor?.roadDistanceKm ?? Number((straightKm * 1.32).toFixed(2));
      const travelMin = corridor?.travelDurationMinutes ?? Math.round((roadKm / 35) * 60);
      const etaMin =
        c.prepMinutes + c.handlingMinutes + travelMin + c.receivingMinutes;
      const deadlineMargin =
        c.deliveryDeadlineMinutesFromAsOf !== null
          ? c.deliveryDeadlineMinutesFromAsOf - etaMin
          : null;
      const isCold = med.storageRequirements.includes("COLD_CHAIN");
      const distCost = Math.round(roadKm * profile.ratePerKmMinor);
      const coldCost = isCold ? profile.coldChainCostMinor : 0;
      const totalCost =
        profile.fixedVehicleMinor +
        distCost +
        profile.handlingCostMinor +
        profile.specialHandlingMinor +
        coldCost;

      recommendationCandidates.push({
        id: seedUuid(`rec-cand:${params.code}:${c.donorCode}`),
        feasible: c.feasible,
        rejectionCodes: c.rejectionCodes,
        transferableQuantity: c.transferableQuantity,
        geographicDistanceKm: Number(straightKm.toFixed(3)),
        roadDistanceKm: roadKm,
        etaMinutes: etaMin,
        deadlineMarginMinutes: deadlineMargin,
        estimatedCostMinor: totalCost,
        currency: DEMO_CURRENCY,
        rankScore: c.rankScore,
        routeSource: corridor?.provider ?? "SIMULATED",
        calculationSnapshot: {
          syntheticLabel: SYNTHETIC_LABEL,
          profileName: profile.name,
          costProvenance: "CONFIGURED_SIMULATION",
          allocations: c.batchAllocations,
        },
        recommendationId: recId,
        donorFacilityId: donor.id,
      });
    }
    return recId;
  };

  // Scenario 1 recommendation (DEMO-A / SYN-MED-02)
  const recScn01Id = addRecommendation({
    code: "REC-SCN01-M02",
    facilityCode: "DEMO-A",
    medicineCode: "SYN-MED-02",
    status: "OPEN",
    predictedStockoutOffsetDays: 2,
    requiredQuantity: 68,
    priorityScore: 0.94,
    reasonCodes: [
      "IMMINENT_STOCKOUT",
      "CRITICAL_MEDICINE",
      "BELOW_SAFETY_STOCK",
    ],
    inputSnapshot: {
      syntheticLabel: SYNTHETIC_LABEL,
      scenarioAsOf: SCENARIO_AS_OF,
      usableAvailableQuantity: 12,
      averageDailyUsage: 8,
      safetyStockQuantity: 24,
    },
    candidates: [
      {
        donorCode: "DEMO-D",
        feasible: true,
        rejectionCodes: [],
        transferableQuantity: 68,
        profileKey: "ambient-van",
        prepMinutes: 35,
        handlingMinutes: 15,
        receivingMinutes: 20,
        deliveryDeadlineMinutesFromAsOf: 2760,
        rankScore: 0.96,
        batchAllocations: [{ batchNumber: "B-D-M02-01", quantity: 68 }],
      },
    ],
  });

  decisionExplanations.push({
    id: seedUuid("explanation:REC-SCN01-M02"),
    provider: "DETERMINISTIC_TEMPLATE",
    text: "Synthetic Central Community Hospital (DEMO-A) holds 12 usable vials of Ceftriaxone Sodium 1g (Synthetic) against an 8/day baseline (1.5 days of supply, projected stockout on 2026-12-08 UTC). Synthetic West Regional Depot (DEMO-D) holds 112 surplus units above its 40-unit safety stock and 7-day demand buffer and can deliver 68 vials within ~105 minutes at an estimated simulated cost of INR 473.60.",
    facts: {
      syntheticLabel: SYNTHETIC_LABEL,
      scenarioId: "SCN-01-IMMINENT-STOCKOUT",
      recipientFacilityCode: "DEMO-A",
      donorFacilityCode: "DEMO-D",
      medicineCode: "SYN-MED-02",
      transferableQuantity: 68,
      estimatedCostMinor: 47360,
      currency: DEMO_CURRENCY,
    },
    createdAt: asOf,
    recommendationId: recScn01Id,
    transferId: null,
  });

  // ---------------------------------------------------------------------------
  // 10. PURCHASE ORDERS ACROSS ALL 5 STATUSES (INR MINOR UNITS, SoD ENFORCED)
  // ---------------------------------------------------------------------------
  const addPurchaseOrder = (params: {
    code: string;
    facilityCode: string;
    supplierCode: string;
    status: PurchaseOrderStatus;
    orderedOffsetDays: number | null;
    expectedOffsetDays: number | null;
    createdById: string;
    approvedById: string | null;
    lines: Array<{
      medicineCode: string;
      quantityOrdered: number;
      quantityReceived: number;
    }>;
  }) => {
    const fac = facByCode.get(params.facilityCode)!;
    const sup = supByCode.get(params.supplierCode)!;
    const poId = seedUuid(`po:${params.code}`);

    let subtotalMinor = 0;
    for (const [idx, line] of params.lines.entries()) {
      const med = medByCode.get(line.medicineCode)!;
      const sm = supMedByPair.get(`${sup.id}:${med.id}`);
      if (!sm) {
        throw new Error(
          `Supplier ${params.supplierCode} does not supply ${line.medicineCode}`,
        );
      }
      subtotalMinor += line.quantityOrdered * sm.unitCostMinor;
      purchaseOrderLines.push({
        id: seedUuid(`po-line:${params.code}:${idx}`),
        quantityOrdered: line.quantityOrdered,
        quantityReceived: line.quantityReceived,
        unitCostMinor: sm.unitCostMinor,
        packSizeSnapshot: sm.packSize,
        purchaseOrderId: poId,
        medicineId: med.id,
      });
    }

    purchaseOrders.push({
      id: poId,
      status: params.status,
      orderedAt:
        params.orderedOffsetDays !== null
          ? utcDay(asOf, params.orderedOffsetDays)
          : null,
      expectedDeliveryAt:
        params.expectedOffsetDays !== null
          ? utcDay(asOf, params.expectedOffsetDays)
          : null,
      currency: DEMO_CURRENCY,
      subtotalMinor,
      createdAt: utcDay(asOf, params.orderedOffsetDays ?? -1),
      updatedAt: asOf,
      facilityId: fac.id,
      supplierId: sup.id,
      createdById: params.createdById,
      approvedById: params.approvedById,
    });
  };

  addPurchaseOrder({
    code: "PO-DRAFT-01",
    facilityCode: "DEMO-A",
    supplierCode: "SYN-SUP-01",
    status: "DRAFT",
    orderedOffsetDays: null,
    expectedOffsetDays: null,
    createdById: actorProcurementA.id,
    approvedById: null,
    lines: [{ medicineCode: "SYN-MED-02", quantityOrdered: 100, quantityReceived: 0 }],
  });
  addPurchaseOrder({
    code: "PO-SUBMITTED-01",
    facilityCode: "DEMO-F",
    supplierCode: "SYN-SUP-01",
    status: "SUBMITTED",
    orderedOffsetDays: null,
    expectedOffsetDays: null,
    createdById: actorProcurementA.id,
    approvedById: null,
    lines: [{ medicineCode: "SYN-MED-07", quantityOrdered: 120, quantityReceived: 0 }],
  });
  addPurchaseOrder({
    code: "PO-APPROVED-01",
    facilityCode: "DEMO-H",
    supplierCode: "SYN-SUP-04",
    status: "APPROVED",
    orderedOffsetDays: null,
    expectedOffsetDays: 5,
    createdById: actorProcurementA.id,
    approvedById: actorManagerCH.id,
    lines: [{ medicineCode: "SYN-MED-14", quantityOrdered: 60, quantityReceived: 0 }],
  });
  addPurchaseOrder({
    code: "PO-ORDERED-01",
    facilityCode: "DEMO-H",
    supplierCode: "SYN-SUP-03",
    status: "ORDERED",
    orderedOffsetDays: -2,
    expectedOffsetDays: 2,
    createdById: actorProcurementA.id,
    approvedById: actorProcurementApprover.id,
    lines: [{ medicineCode: "SYN-MED-08", quantityOrdered: 50, quantityReceived: 0 }],
  });
  addPurchaseOrder({
    code: "PO-ORDERED-PARTIAL-01",
    facilityCode: "DEMO-E",
    supplierCode: "SYN-SUP-04",
    status: "ORDERED",
    orderedOffsetDays: -4,
    expectedOffsetDays: 1,
    createdById: actorProcurementA.id,
    approvedById: actorOpsDE.id,
    lines: [{ medicineCode: "SYN-MED-12", quantityOrdered: 60, quantityReceived: 20 }],
  });
  addPurchaseOrder({
    code: "PO-RECEIVED-01",
    facilityCode: "DEMO-B",
    supplierCode: "SYN-SUP-02",
    status: "RECEIVED",
    orderedOffsetDays: -30,
    expectedOffsetDays: -25,
    createdById: actorProcurementA.id,
    approvedById: actorManagerB.id,
    lines: [{ medicineCode: "SYN-MED-09", quantityOrdered: 100, quantityReceived: 100 }],
  });

  // ---------------------------------------------------------------------------
  // 11. TRANSFERS ACROSS NON-FLAGSHIP WORKFLOW STATES (RECONCILED WITH LEDGER)
  // ---------------------------------------------------------------------------
  const addTransferWithLifecycle = (params: {
    code: string;
    donorCode: string;
    recipientCode: string;
    medicineCode: string;
    donorBatchNumber: string;
    status: TransferStatus;
    proposedQuantity: number;
    approvedQuantity: number | null;
    dispatchedQuantity: number | null;
    receivedGoodQuantity: number;
    receivedDamagedQuantity: number;
    discrepancyQuantity: number;
    priority: UrgencyTier;
    requestedById: string;
    approvedById: string | null;
    dispatchedById: string | null;
    receivedById: string | null;
    createdOffsetDays: number;
    requiredByOffsetDays: number;
    etaMinutes: number;
  }) => {
    const donor = facByCode.get(params.donorCode)!;
    const recipient = facByCode.get(params.recipientCode)!;
    const med = medByCode.get(params.medicineCode)!;
    const donorBatch = batchByKey.get(
      batchKey(params.donorCode, params.medicineCode, params.donorBatchNumber),
    )!;
    const transferId = seedUuid(`transfer:${params.code}`);
    const createdAt = utcDay(asOf, params.createdOffsetDays);
    const approvedAt =
      params.approvedQuantity !== null ? addMinutes(createdAt, 60) : null;
    const requiredBy = utcDay(asOf, params.requiredByOffsetDays);
    const reservationExpiresAt = approvedAt
      ? new Date(
          Math.min(
            requiredBy.getTime(),
            approvedAt.getTime() + 48 * 3_600_000,
          ),
        )
      : null;
    const receivedQuantity =
      params.receivedGoodQuantity + params.receivedDamagedQuantity;

    // Apply bucket and ledger changes on donor batch if RESERVED or post-dispatch
    if (
      params.status === "RESERVED" &&
      params.approvedQuantity !== null &&
      approvedAt
    ) {
      donorBatch.reservedQuantity += params.approvedQuantity;
      ledger.push({
        id: seedUuid(`ledger:reserve:${params.code}`),
        eventType: "RESERVE",
        physicalDelta: 0,
        reservedDelta: params.approvedQuantity,
        quarantinedDelta: 0,
        expiredDelta: 0,
        referenceType: "TRANSFER",
        referenceId: transferId,
        reason: `Atomic transfer reservation for ${params.code}`,
        idempotencyKey: `seed-transfer-approve:${params.code}`,
        createdAt: approvedAt,
        facilityId: donor.id,
        medicineId: med.id,
        batchId: donorBatch.id,
        actorUserId: params.approvedById!,
      });
    } else if (
      params.dispatchedQuantity !== null &&
      params.approvedQuantity !== null &&
      approvedAt
    ) {
      // Reserve then Dispatch in historical order
      const dispatchAt = addMinutes(approvedAt, 120);
      ledger.push({
        id: seedUuid(`ledger:reserve:${params.code}`),
        eventType: "RESERVE",
        physicalDelta: 0,
        reservedDelta: params.approvedQuantity,
        quarantinedDelta: 0,
        expiredDelta: 0,
        referenceType: "TRANSFER",
        referenceId: transferId,
        reason: `Transfer reservation for ${params.code}`,
        idempotencyKey: `seed-transfer-approve:${params.code}`,
        createdAt: approvedAt,
        facilityId: donor.id,
        medicineId: med.id,
        batchId: donorBatch.id,
        actorUserId: params.approvedById!,
      });
      // Adjust donor closing physical upwards by dispatchedQuantity? NO: donor batch was seeded with its post-dispatch closing balance,
      // so add dispatchedQuantity back to the donor's initial RECEIPT entry so opening RECEIPT - CONSUMPTION - DISPATCH === closingPhysical!
      const openingReceipt = ledger.find(
        (e) => e.batchId === donorBatch.id && e.eventType === "RECEIPT",
      )!;
      openingReceipt.physicalDelta += params.dispatchedQuantity;

      ledger.push({
        id: seedUuid(`ledger:dispatch:${params.code}`),
        eventType: "DISPATCH",
        physicalDelta: -params.dispatchedQuantity,
        reservedDelta: -params.approvedQuantity,
        quarantinedDelta: 0,
        expiredDelta: 0,
        referenceType: "TRANSFER",
        referenceId: transferId,
        reason: `Transfer dispatch for ${params.code}`,
        idempotencyKey: `seed-transfer-dispatch:${params.code}`,
        createdAt: dispatchAt,
        facilityId: donor.id,
        medicineId: med.id,
        batchId: donorBatch.id,
        actorUserId: params.dispatchedById!,
      });
    }

    // Create recipient batch & TRANSFER_RECEIPT ledger rows if any quantity was received
    let recipientBatchId: string | null = null;
    if (receivedQuantity > 0) {
      const recBatchNo = `${donorBatch.batchNumber}-${params.code}`;
      const recBatchId = seedUuid(
        `batch:${batchKey(params.recipientCode, params.medicineCode, recBatchNo)}`,
      );
      recipientBatchId = recBatchId;
      const receiptAt = addMinutes(createdAt, 240);
      const recBatch: SeedMedicineBatch = {
        id: recBatchId,
        batchNumber: recBatchNo,
        expiryDate: donorBatch.expiryDate,
        receivedAt: receiptAt,
        qualityStatus: "RELEASED",
        storageStatus: donorBatch.storageStatus,
        physicalQuantity: receivedQuantity,
        reservedQuantity: 0,
        quarantinedQuantity: params.receivedDamagedQuantity,
        expiredQuantity: 0,
        version: 0,
        createdAt: receiptAt,
        updatedAt: receiptAt,
        facilityId: recipient.id,
        medicineId: med.id,
      };
      batchesMap.set(recBatchId, recBatch);
      batchByKey.set(
        batchKey(params.recipientCode, params.medicineCode, recBatchNo),
        recBatch,
      );

      if (params.receivedGoodQuantity > 0) {
        ledger.push({
          id: seedUuid(`ledger:trf-rcpt-good:${params.code}`),
          eventType: "TRANSFER_RECEIPT",
          physicalDelta: params.receivedGoodQuantity,
          reservedDelta: 0,
          quarantinedDelta: 0,
          expiredDelta: 0,
          referenceType: "TRANSFER",
          referenceId: transferId,
          reason: `Transfer receipt (good units) for ${params.code}`,
          idempotencyKey: `seed-transfer-receive:${params.code}`,
          createdAt: receiptAt,
          facilityId: recipient.id,
          medicineId: med.id,
          batchId: recBatchId,
          actorUserId: params.receivedById!,
        });
      }
      if (params.receivedDamagedQuantity > 0) {
        ledger.push({
          id: seedUuid(`ledger:trf-rcpt-dmg:${params.code}`),
          eventType: "TRANSFER_RECEIPT",
          physicalDelta: params.receivedDamagedQuantity,
          reservedDelta: 0,
          quarantinedDelta: params.receivedDamagedQuantity,
          expiredDelta: 0,
          referenceType: "TRANSFER",
          referenceId: transferId,
          reason: `Transfer receipt (damaged units quarantined) for ${params.code}`,
          idempotencyKey: `seed-transfer-receive:${params.code}`,
          createdAt: receiptAt,
          facilityId: recipient.id,
          medicineId: med.id,
          batchId: recBatchId,
          actorUserId: params.receivedById!,
        });
      }
    }

    const straightKm = haversineDistanceKm(
      donor.latitude!,
      donor.longitude!,
      recipient.latitude!,
      recipient.longitude!,
    );
    const corridor = ROUTE_CORRIDOR_SPECS.find(
      (r) =>
        r.originCode === params.donorCode &&
        r.destinationCode === params.recipientCode,
    );
    const roadKm =
      corridor?.roadDistanceKm ?? Number((straightKm * 1.32).toFixed(2));

    transfers.push({
      id: transferId,
      code: params.code,
      status: params.status,
      proposedQuantity: params.proposedQuantity,
      approvedQuantity: params.approvedQuantity,
      dispatchedQuantity: params.dispatchedQuantity,
      receivedQuantity,
      requiredBy,
      estimatedArrivalAt: addMinutes(createdAt, 180 + params.etaMinutes),
      approvedAt,
      reservationExpiresAt,
      routeSnapshot: {
        syntheticLabel: SYNTHETIC_LABEL,
        source: "SIMULATED",
        straightLineDistanceKm: Number(straightKm.toFixed(3)),
        roadDistanceKm: roadKm,
      },
      costSnapshot: {
        syntheticLabel: SYNTHETIC_LABEL,
        source: "CONFIGURED_SIMULATION",
        currency: DEMO_CURRENCY,
      },
      priority: params.priority,
      version: 0,
      createdAt,
      updatedAt: asOf,
      donorFacilityId: donor.id,
      recipientFacilityId: recipient.id,
      medicineId: med.id,
      recommendationId: null,
      requestedById: params.requestedById,
      approvedById: params.approvedById,
      dispatchedById: params.dispatchedById,
      receivedById: params.receivedById,
    });

    if (params.approvedQuantity !== null) {
      transferLineBatches.push({
        id: seedUuid(`tlb:${params.code}`),
        batchNumberSnapshot: donorBatch.batchNumber,
        batchExpirySnapshot: donorBatch.expiryDate,
        allocatedQuantity: params.approvedQuantity,
        dispatchedQuantity: params.dispatchedQuantity ?? 0,
        receivedGoodQuantity: params.receivedGoodQuantity,
        receivedDamagedQuantity: params.receivedDamagedQuantity,
        discrepancyQuantity: params.discrepancyQuantity,
        transferId,
        donorBatchId: donorBatch.id,
        recipientBatchId,
      });
    }

    transferEvents.push({
      id: seedUuid(`trf-event:${params.code}:init`),
      fromStatus: null,
      toStatus: "PROPOSED",
      note: `Synthetic seeded transfer ${params.code}`,
      metadata: { syntheticLabel: SYNTHETIC_LABEL },
      idempotencyKey: `seed-transfer-create:${params.code}`,
      createdAt,
      transferId,
      actorUserId: params.requestedById,
    });
    if (params.status !== "PROPOSED") {
      transferEvents.push({
        id: seedUuid(`trf-event:${params.code}:final`),
        fromStatus: "PROPOSED",
        toStatus: params.status,
        note: `Synthetic seeded transition to ${params.status}`,
        metadata: { syntheticLabel: SYNTHETIC_LABEL },
        idempotencyKey: `seed-transfer-state:${params.code}`,
        createdAt: approvedAt ?? createdAt,
        transferId,
        actorUserId: params.approvedById ?? params.requestedById,
      });
    }
  };

  addTransferWithLifecycle({
    code: "TRF-PROPOSED-01",
    donorCode: "DEMO-B",
    recipientCode: "DEMO-G",
    medicineCode: "SYN-MED-10",
    donorBatchNumber: "B-B-M10-01",
    status: "PROPOSED",
    proposedQuantity: 15,
    approvedQuantity: null,
    dispatchedQuantity: null,
    receivedGoodQuantity: 0,
    receivedDamagedQuantity: 0,
    discrepancyQuantity: 0,
    priority: "MODERATE",
    requestedById: actorManagerGIJ.id,
    approvedById: null,
    dispatchedById: null,
    receivedById: null,
    createdOffsetDays: -1,
    requiredByOffsetDays: 3,
    etaMinutes: 108,
  });

  addTransferWithLifecycle({
    code: "TRF-RESERVED-01",
    donorCode: "DEMO-D",
    recipientCode: "DEMO-E",
    medicineCode: "SYN-MED-02",
    donorBatchNumber: "B-D-M02-01",
    status: "RESERVED",
    proposedQuantity: 10,
    approvedQuantity: 10,
    dispatchedQuantity: null,
    receivedGoodQuantity: 0,
    receivedDamagedQuantity: 0,
    discrepancyQuantity: 0,
    priority: "HIGH",
    requestedById: actorManagerAF.id,
    approvedById: actorOpsDE.id,
    dispatchedById: null,
    receivedById: null,
    createdOffsetDays: -1,
    requiredByOffsetDays: 2,
    etaMinutes: 102,
  });

  addTransferWithLifecycle({
    code: "TRF-INTRANSIT-01",
    donorCode: "DEMO-D",
    recipientCode: "DEMO-J",
    medicineCode: "SYN-MED-23",
    donorBatchNumber: "B-D-M23-01",
    status: "IN_TRANSIT",
    proposedQuantity: 50,
    approvedQuantity: 50,
    dispatchedQuantity: 50,
    receivedGoodQuantity: 0,
    receivedDamagedQuantity: 0,
    discrepancyQuantity: 0,
    priority: "MODERATE",
    requestedById: actorManagerGIJ.id,
    approvedById: actorOpsDE.id,
    dispatchedById: actorLogisticsNet.id,
    receivedById: null,
    createdOffsetDays: -1,
    requiredByOffsetDays: 2,
    etaMinutes: 95,
  });

  addTransferWithLifecycle({
    code: "TRF-PARTIAL-01",
    donorCode: "DEMO-E",
    recipientCode: "DEMO-J",
    medicineCode: "SYN-MED-06",
    donorBatchNumber: "B-E-M06-01",
    status: "PARTIALLY_RECEIVED",
    proposedQuantity: 40,
    approvedQuantity: 40,
    dispatchedQuantity: 40,
    receivedGoodQuantity: 22,
    receivedDamagedQuantity: 3,
    discrepancyQuantity: 0,
    priority: "HIGH",
    requestedById: actorManagerGIJ.id,
    approvedById: actorOpsDE.id,
    dispatchedById: actorLogisticsNet.id,
    receivedById: actorManagerGIJ.id,
    createdOffsetDays: -2,
    requiredByOffsetDays: 1,
    etaMinutes: 82,
  });

  addTransferWithLifecycle({
    code: "TRF-COMPLETED-01",
    donorCode: "DEMO-D",
    recipientCode: "DEMO-C",
    medicineCode: "SYN-MED-11",
    donorBatchNumber: "B-D-M11-01",
    status: "COMPLETED",
    proposedQuantity: 30,
    approvedQuantity: 30,
    dispatchedQuantity: 30,
    receivedGoodQuantity: 30,
    receivedDamagedQuantity: 0,
    discrepancyQuantity: 0,
    priority: "HIGH",
    requestedById: actorManagerCH.id,
    approvedById: actorOpsDE.id,
    dispatchedById: actorLogisticsNet.id,
    receivedById: actorManagerCH.id,
    createdOffsetDays: -12,
    requiredByOffsetDays: -9,
    etaMinutes: 104,
  });

  // ---------------------------------------------------------------------------
  // 12. SIMULATION RUN & AUDIT EVENTS
  // ---------------------------------------------------------------------------
  simulationRuns.push({
    id: seedUuid("sim:SCN-06-EMERGENCY-SURGE"),
    name: "Synthetic Scenario 6 — Emergency Demand Increase (+50% Shock)",
    scenarioType: "DEMAND_SURGE_SIMULATION",
    inputSnapshot: {
      syntheticLabel: SYNTHETIC_LABEL,
      scenarioAsOf: SCENARIO_AS_OF,
      facilityCode: "DEMO-F",
      medicineCode: "SYN-MED-07",
      usableAvailableQuantity: 32,
      baselineAdu: 4,
      recentSurgeAdu: 16,
      whatIfMultiplier: 1.5,
      simulatedDailyDemand: 24,
    },
    outputSnapshot: {
      syntheticLabel: SYNTHETIC_LABEL,
      simulatedOnly: true,
      operationalInventoryMutated: false,
      baselineDaysOfSupply: 8.0,
      surgeDaysOfSupply: 2.0,
      whatIfDaysOfSupply: 1.33,
      urgencyTier: "CRITICAL_IMMINENT",
    },
    status: "COMPLETED",
    createdAt: asOf,
    createdById: actorAdmin.id,
  });

  auditEvents.push(
    {
      id: seedUuid("audit:seed-init"),
      action: "DEMO_SEED",
      entityType: "Seed",
      entityId: SEED_VERSION,
      reason: "Initialize 10-facility, 30-medicine, 90-day synthetic dataset",
      metadata: {
        syntheticLabel: SYNTHETIC_LABEL,
        scenarioAsOf: SCENARIO_AS_OF,
        facilities: facilities.length,
        medicines: medicines.length,
      },
      requestId: SEED_VERSION,
      createdAt: asOf,
      actorUserId: actorAdmin.id,
      facilityId: null,
    },
    {
      id: seedUuid("audit:trf-reserved-01"),
      action: "TRANSFER_APPROVE_RESERVE",
      entityType: "Transfer",
      entityId: seedUuid("transfer:TRF-RESERVED-01"),
      reason: "Synthetic seeded transfer reservation for TRF-RESERVED-01",
      metadata: { syntheticLabel: SYNTHETIC_LABEL, code: "TRF-RESERVED-01" },
      requestId: "seed-transfer-approve:TRF-RESERVED-01",
      createdAt: utcDay(asOf, -1),
      actorUserId: actorOpsDE.id,
      facilityId: facByCode.get("DEMO-D")!.id,
    },
    {
      id: seedUuid("audit:po-ordered-01"),
      action: "PURCHASE_ORDER_APPROVE",
      entityType: "PurchaseOrder",
      entityId: seedUuid("po:PO-ORDERED-01"),
      reason: "Synthetic seeded PO approval with separation of duties",
      metadata: { syntheticLabel: SYNTHETIC_LABEL, code: "PO-ORDERED-01" },
      requestId: "seed-po-approve:PO-ORDERED-01",
      createdAt: utcDay(asOf, -2),
      actorUserId: actorProcurementApprover.id,
      facilityId: facByCode.get("DEMO-H")!.id,
    },
  );

  // Ensure actorLogisticsB & actorOfficerA are referenced cleanly (for lint hygiene)
  void actorLogisticsB;
  void actorOfficerA;

  return {
    stockPolicies: Array.from(policiesMap.values()),
    medicineBatches: Array.from(batchesMap.values()),
    inventoryLedgerEntries: ledger,
    consumptionRecords: consumption,
    purchaseOrders,
    purchaseOrderLines,
    recommendations,
    recommendationCandidates,
    transfers,
    transferLineBatches,
    transferEvents,
    simulationRuns,
    decisionExplanations,
    auditEvents,
  };
}
