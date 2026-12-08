import { describe, expect, it } from "vitest";
import {
  deepClone,
  deepFreeze,
  InMemorySimulationStore,
  makePairKey,
  runWhatIfSimulation,
  SIMULATION_RESULT_LABEL,
  toSimulationRunPersistencePayload,
  type SimulationWorldSnapshot,
} from "@/domain/simulation";

const AS_OF = "2026-12-07T08:00:00.000Z";
const AS_OF_DATE = "2026-12-07";

const FAC_RECIPIENT = "00000000-0000-4000-8000-000000000001";
const FAC_DONOR_A = "00000000-0000-4000-8000-000000000002";
const FAC_DONOR_B = "00000000-0000-4000-8000-000000000003";

const MED_CRITICAL = "00000000-0000-4000-8000-000000000101";
const MED_NORMAL = "00000000-0000-4000-8000-000000000102";

const SUPPLIER_1 = "00000000-0000-4000-8000-000000000201";

const BATCH_REC_CRIT_1 = "00000000-0000-4000-8000-000000000301";
const BATCH_REC_CRIT_2 = "00000000-0000-4000-8000-000000000302";
const BATCH_REC_NORM_1 = "00000000-0000-4000-8000-000000000303";
const BATCH_DONOR_A_CRIT = "00000000-0000-4000-8000-000000000304";
const BATCH_DONOR_B_CRIT = "00000000-0000-4000-8000-000000000305";

function buildConstantHistory(dailyQty: number, days = 10) {
  return Array.from({ length: days }, (_, idx) => {
    const day = 27 + idx; // 2026-11-27 .. 2026-12-06
    const date =
      day <= 30
        ? `2026-11-${String(day).padStart(2, "0")}`
        : `2026-12-${String(day - 30).padStart(2, "0")}`;
    return { date, quantityConsumed: dailyQty };
  });
}

function createBaselineSnapshot(): SimulationWorldSnapshot {
  return {
    asOf: AS_OF,
    asOfFacilityDate: AS_OF_DATE,
    facilities: [
      {
        id: FAC_RECIPIENT,
        code: "FAC-REC",
        name: "Jaipur District Hospital",
        type: "HOSPITAL",
        status: "ACTIVE",
        latitude: 26.9124,
        longitude: 75.7873,
        address: "Jaipur, RJ",
        storageCapabilities: ["AMBIENT", "COLD_CHAIN_2_8C"],
        isAvailable: true,
      },
      {
        id: FAC_DONOR_A,
        code: "FAC-DA",
        name: "Ajmer Regional Depot",
        type: "DEPOT",
        status: "ACTIVE",
        latitude: 26.4499,
        longitude: 74.6399,
        address: "Ajmer, RJ",
        storageCapabilities: ["AMBIENT", "COLD_CHAIN_2_8C"],
        isAvailable: true,
      },
      {
        id: FAC_DONOR_B,
        code: "FAC-DB",
        name: "Alwar Sub-Depot",
        type: "DEPOT",
        status: "ACTIVE",
        latitude: 27.553,
        longitude: 76.6346,
        address: "Alwar, RJ",
        storageCapabilities: ["AMBIENT", "COLD_CHAIN_2_8C"],
        isAvailable: true,
      },
    ],
    medicines: [
      {
        id: MED_CRITICAL,
        canonicalCode: "INSULIN-100IU",
        genericName: "Insulin Glargine",
        displayName: "Insulin Glargine 100 IU/mL",
        strength: "100 IU/mL",
        dosageForm: "INJECTION",
        unitOfMeasure: "VIAL",
        category: "ENDOCRINE",
        criticality: "CRITICAL",
        storageRequirements: ["COLD_CHAIN_2_8C"],
        isEmergencyMedicine: true,
      },
      {
        id: MED_NORMAL,
        canonicalCode: "PARA-500MG",
        genericName: "Paracetamol",
        displayName: "Paracetamol 500mg Tablet",
        strength: "500mg",
        dosageForm: "TABLET",
        unitOfMeasure: "TABLET",
        category: "ANALGESIC",
        criticality: "NORMAL",
        storageRequirements: ["AMBIENT"],
        isEmergencyMedicine: false,
      },
    ],
    batches: [
      // Recipient critical: 100 usable total (40 near-expiry in 3 days, 60 longer expiry)
      {
        id: BATCH_REC_CRIT_1,
        facilityId: FAC_RECIPIENT,
        medicineId: MED_CRITICAL,
        batchNumber: "INS-REC-01",
        expiryDate: "2026-12-10",
        qualityStatus: "RELEASED",
        physicalQuantity: 40,
        reservedQuantity: 0,
        quarantinedQuantity: 0,
        expiredQuantity: 0,
        usableAvailableQuantity: 40,
        receivedAt: "2026-11-01T08:00:00.000Z",
        unitCostMinor: 25000, // INR 250.00
      },
      {
        id: BATCH_REC_CRIT_2,
        facilityId: FAC_RECIPIENT,
        medicineId: MED_CRITICAL,
        batchNumber: "INS-REC-02",
        expiryDate: "2027-03-15",
        qualityStatus: "RELEASED",
        physicalQuantity: 60,
        reservedQuantity: 0,
        quarantinedQuantity: 0,
        expiredQuantity: 0,
        usableAvailableQuantity: 60,
        receivedAt: "2026-11-15T08:00:00.000Z",
        unitCostMinor: 25000,
      },
      // Recipient normal medicine: 200 usable
      {
        id: BATCH_REC_NORM_1,
        facilityId: FAC_RECIPIENT,
        medicineId: MED_NORMAL,
        batchNumber: "PARA-REC-01",
        expiryDate: "2027-06-30",
        qualityStatus: "RELEASED",
        physicalQuantity: 200,
        reservedQuantity: 0,
        quarantinedQuantity: 0,
        expiredQuantity: 0,
        usableAvailableQuantity: 200,
        receivedAt: "2026-11-10T08:00:00.000Z",
        unitCostMinor: 500,
      },
      // Donor A critical: 300 usable (plenty of surplus above 40 safety stock)
      {
        id: BATCH_DONOR_A_CRIT,
        facilityId: FAC_DONOR_A,
        medicineId: MED_CRITICAL,
        batchNumber: "INS-DA-01",
        expiryDate: "2027-04-30",
        qualityStatus: "RELEASED",
        physicalQuantity: 300,
        reservedQuantity: 0,
        quarantinedQuantity: 0,
        expiredQuantity: 0,
        usableAvailableQuantity: 300,
        receivedAt: "2026-11-05T08:00:00.000Z",
        unitCostMinor: 25000,
      },
      // Donor B critical: 220 usable
      {
        id: BATCH_DONOR_B_CRIT,
        facilityId: FAC_DONOR_B,
        medicineId: MED_CRITICAL,
        batchNumber: "INS-DB-01",
        expiryDate: "2027-04-30",
        qualityStatus: "RELEASED",
        physicalQuantity: 220,
        reservedQuantity: 0,
        quarantinedQuantity: 0,
        expiredQuantity: 0,
        usableAvailableQuantity: 220,
        receivedAt: "2026-11-05T08:00:00.000Z",
        unitCostMinor: 25000,
      },
    ],
    demandSeries: [
      {
        facilityId: FAC_RECIPIENT,
        medicineId: MED_CRITICAL,
        consumptionHistory: buildConstantHistory(10), // ADU = 10/day -> 10 days on-hand
      },
      {
        facilityId: FAC_RECIPIENT,
        medicineId: MED_NORMAL,
        consumptionHistory: buildConstantHistory(10), // ADU = 10/day -> 20 days on-hand
      },
      {
        facilityId: FAC_DONOR_A,
        medicineId: MED_CRITICAL,
        consumptionHistory: buildConstantHistory(5),
      },
      {
        facilityId: FAC_DONOR_B,
        medicineId: MED_CRITICAL,
        consumptionHistory: buildConstantHistory(5),
      },
    ],
    stockPolicies: [
      {
        facilityId: FAC_RECIPIENT,
        medicineId: MED_CRITICAL,
        safetyStockQuantity: 40,
        reviewPeriodDays: 7,
        minRemainingShelfLifeAtArrivalDays: 30,
        donorReviewHorizonDays: 7,
      },
      {
        facilityId: FAC_RECIPIENT,
        medicineId: MED_NORMAL,
        safetyStockQuantity: 50,
        reviewPeriodDays: 7,
        minRemainingShelfLifeAtArrivalDays: 30,
      },
      {
        facilityId: FAC_DONOR_A,
        medicineId: MED_CRITICAL,
        safetyStockQuantity: 40,
        donorReviewHorizonDays: 7,
      },
      {
        facilityId: FAC_DONOR_B,
        medicineId: MED_CRITICAL,
        safetyStockQuantity: 40,
        donorReviewHorizonDays: 7,
      },
    ],
    inboundSupplies: [
      {
        referenceId: "PO-2026-001",
        sourceType: "PURCHASE_ORDER",
        facilityId: FAC_RECIPIENT,
        medicineId: MED_CRITICAL,
        supplierId: SUPPLIER_1,
        quantity: 80,
        expectedArrivalAt: "2026-12-10T10:00:00.000Z", // Day 3
        isConfirmed: true,
        status: "ORDERED",
      },
      {
        referenceId: "TRF-2026-001",
        sourceType: "TRANSFER",
        facilityId: FAC_RECIPIENT,
        medicineId: MED_CRITICAL,
        donorFacilityId: FAC_DONOR_A,
        quantity: 50,
        expectedArrivalAt: "2026-12-09T10:00:00.000Z", // Day 2
        isConfirmed: true,
        status: "IN_TRANSIT",
      },
    ],
    routes: [
      {
        originFacilityId: FAC_DONOR_A,
        destinationFacilityId: FAC_RECIPIENT,
        straightLineDistanceKm: 125,
        roadDistanceKm: 135,
        travelDurationMinutes: 150,
        source: "SIMULATED",
        retrievedAt: AS_OF,
      },
      {
        originFacilityId: FAC_DONOR_B,
        destinationFacilityId: FAC_RECIPIENT,
        straightLineDistanceKm: 140,
        roadDistanceKm: 160,
        travelDurationMinutes: 180,
        source: "SIMULATED",
        retrievedAt: AS_OF,
      },
    ],
    supplierMedicines: [
      {
        supplierId: SUPPLIER_1,
        supplierName: "Rajasthan MedSupply",
        medicineId: MED_CRITICAL,
        leadTimeDays: 5,
        minimumOrderQuantity: 50,
        packSize: 10,
        unitCostMinor: 25000,
        currency: "INR",
        isPreferred: true,
      },
      {
        supplierId: SUPPLIER_1,
        supplierName: "Rajasthan MedSupply",
        medicineId: MED_NORMAL,
        leadTimeDays: 4,
        minimumOrderQuantity: 100,
        packSize: 50,
        unitCostMinor: 500,
        currency: "INR",
        isPreferred: true,
      },
    ],
    transportProfile: {
      id: "00000000-0000-4000-8000-000000000401",
      name: "Cold-Chain Van Standard",
      currency: "INR",
      fixedVehicleMinor: 150000,
      ratePerKmMinor: 2000,
      handlingCostMinor: 30000,
      specialHandlingMinor: 10000,
      coldChainCostMinor: 50000,
      supportsColdChain: true,
      maxUnitsPerTrip: 250,
      maxColdChainTransitMinutes: 360,
      source: "CONFIGURED_SIMULATION",
    },
    forecastingConfig: {
      method: "ROLLING_AVERAGE",
      rollingWindowDays: 7,
      horizonDays: 14,
    },
  };
}

describe("Phase 4F — MediBridge What-If Simulation Engine", () => {
  it("isolates hypothetical state, never mutates production snapshot, labels simulated outputs, and stores inputs and results separately", () => {
    const productionSnapshot = createBaselineSnapshot();
    const snapshotBefore = deepClone(productionSnapshot);
    // Deep-freeze production snapshot to prove runtime immutability
    deepFreeze(productionSnapshot);

    const store = new InMemorySimulationStore();

    const result = runWhatIfSimulation(
      {
        name: "Immutability & Labeling Check",
        createdById: "00000000-0000-4000-8000-000000000999",
        baselineSnapshot: productionSnapshot,
        scenarios: [{ type: "DEMAND_INCREASE", multiplier: 1.5 }],
      },
      store,
    );

    // Zero mutation of production snapshot
    expect(productionSnapshot).toEqual(snapshotBefore);

    // Clear simulated labeling
    expect(result.metadata.isSimulated).toBe(true);
    expect(result.metadata.provenance).toBe("SIMULATED");
    expect(result.metadata.label).toBe(SIMULATION_RESULT_LABEL);
    expect(result.metadata.mutatesProductionInventory).toBe(false);
    expect(result.baseline.isSimulated).toBe(false);
    expect(result.baseline.provenance).toBe("BASELINE_SNAPSHOT");
    expect(result.simulated.isSimulated).toBe(true);
    expect(result.simulated.provenance).toBe("SIMULATED");
    expect(result.comparison.isSimulated).toBe(true);
    expect(result.comparison.label).toBe(SIMULATION_RESULT_LABEL);

    // Inputs and results stored separately in isolated store
    const storedInput = store.getInput(result.runId);
    const storedResult = store.getResult(result.runId);
    expect(storedInput).not.toBeNull();
    expect(storedResult).not.toBeNull();
    expect(storedInput!.runId).toBe(result.runId);
    expect(storedResult!.runId).toBe(result.runId);
    expect(storedInput!.baselineSnapshot).toEqual(snapshotBefore);
    expect(storedResult!.result).toEqual(result);

    // Mutating returned stored copies cannot corrupt internal store
    storedInput!.name = "TAMPERED";
    expect(store.getInput(result.runId)!.name).toBe("Immutability & Labeling Check");

    // Persistence payload separates inputSnapshot and outputSnapshot for SimulationRun
    const payload = toSimulationRunPersistencePayload(
      store.getInput(result.runId)!,
      result,
    );
    expect(payload.scenarioType).toBe("DEMAND_INCREASE");
    expect(payload.status).toBe("COMPLETED");
    expect(payload.inputSnapshot).not.toBe(payload.outputSnapshot);
  });

  it("is strictly deterministic across repeated runs", () => {
    const snapshot = createBaselineSnapshot();
    const req = {
      name: "Determinism Verification",
      baselineSnapshot: snapshot,
      scenarios: [{ type: "DEMAND_INCREASE" as const, multiplier: 1.5 }],
    };

    const run1 = runWhatIfSimulation(req);
    const run2 = runWhatIfSimulation(req);

    expect(run1.runId).toBe(run2.runId);
    expect(JSON.stringify(run1)).toBe(JSON.stringify(run2));
  });

  it("Scenario 1: Demand increases by 50% — recalculates projected stock, stockout risk, expiry exposure, and procurement", () => {
    const snapshot = createBaselineSnapshot();
    // Remove inbound supplies so stockout timing & demand impact are crystal clear
    snapshot.inboundSupplies = [];
    // Add a near-expiry batch with 60 units expiring in 3 days (4 inclusive days -> 40 consumed at 10/day, 20 unused; at 15/day -> 60 consumed, 0 unused)
    snapshot.batches[0].physicalQuantity = 60;
    snapshot.batches[0].usableAvailableQuantity = 60;

    const result = runWhatIfSimulation({
      name: "Scenario 1: +50% Demand Increase",
      baselineSnapshot: snapshot,
      scenarios: [{ type: "DEMAND_INCREASE" }], // default 1.5x (+50%)
    });

    const key = makePairKey(FAC_RECIPIENT, MED_CRITICAL);
    const delta = result.comparison.itemDeltas.find((d) => d.key === key)!;
    const before = result.baseline.items.find((i) => i.key === key)!;
    const after = result.simulated.items.find((i) => i.key === key)!;

    expect(before.forecastDailyDemand).toBe(10);
    expect(after.forecastDailyDemand).toBe(15);
    expect(delta.forecastDailyDemandDelta).toBe(5);

    // Usable stock = 120; at 10/day = 12 days, at 15/day = 8 days
    expect(before.stockoutRisk.daysOfSupply).toBe(12);
    expect(after.stockoutRisk.daysOfSupply).toBe(8);
    expect(delta.daysOfSupplyDelta).toBe(-4);

    // Stockout advances from day 12 to day 8
    expect(after.stockoutRisk.daysUntilStockout).toBeLessThan(
      before.stockoutRisk.daysUntilStockout!,
    );

    // Higher demand reduces near-expiry unused exposure (20 -> 0)
    expect(before.expiryExposure.totalPotentiallyUnusedQuantity).toBe(20);
    expect(after.expiryExposure.totalPotentiallyUnusedQuantity).toBe(0);
    expect(delta.potentiallyUnusedExpiryDelta).toBe(-20);

    // Procurement requirement increases under +50% demand
    expect(after.procurement.recommendation.suggestedOrderQuantity).toBeGreaterThan(
      before.procurement.recommendation.suggestedOrderQuantity,
    );
  });

  it("Scenario 2: Supplier delivery is delayed — worsens projected stock gap and increases procurement need", () => {
    const snapshot = createBaselineSnapshot();
    // Keep only PO arriving on day 3; start with 45 units (4.5 days cover at 10/day)
    snapshot.inboundSupplies = [snapshot.inboundSupplies[0]]; // PO-2026-001 (80 units, Day 3)
    snapshot.batches[0].physicalQuantity = 20;
    snapshot.batches[0].usableAvailableQuantity = 20;
    snapshot.batches[1].physicalQuantity = 25;
    snapshot.batches[1].usableAvailableQuantity = 25;

    const result = runWhatIfSimulation({
      name: "Scenario 2: Supplier Delivery Delayed 5 Days",
      baselineSnapshot: snapshot,
      scenarios: [
        {
          type: "SUPPLIER_DELIVERY_DELAY",
          delayDays: 5,
          referenceIds: ["PO-2026-001"],
        },
      ],
    });

    const key = makePairKey(FAC_RECIPIENT, MED_CRITICAL);
    const before = result.baseline.items.find((i) => i.key === key)!;
    const after = result.simulated.items.find((i) => i.key === key)!;
    const delta = result.comparison.itemDeltas.find((d) => d.key === key)!;

    // Baseline: 45 + 80 on Day 3 = 125 -> covers 12.5 days (stockout Day 13)
    // Delayed by 5 days -> PO arrives Day 8, so stockout occurs on Day 5 before PO arrives!
    expect(before.stockoutRisk.daysUntilStockout).toBe(13);
    expect(after.stockoutRisk.daysUntilStockout).toBe(5);
    expect(delta.daysUntilStockoutDelta).toBe(-8);
    expect(after.stockoutRisk.riskTier).toBe("HIGH");

    // Lead time & procurement requirement increase because PO is pushed past original lead time
    expect(after.procurement.leadTimeDays).toBe(before.procurement.leadTimeDays + 5);
    expect(after.procurement.recommendation.suggestedOrderQuantity).toBeGreaterThan(
      before.procurement.recommendation.suggestedOrderQuantity,
    );
  });

  it("Scenario 3: Donor facility becomes unavailable — removes donor eligibility and cancels unreceived transfer", () => {
    const snapshot = createBaselineSnapshot();

    const result = runWhatIfSimulation({
      name: "Scenario 3: Ajmer Donor Depot Unavailable",
      baselineSnapshot: snapshot,
      scenarios: [
        {
          type: "DONOR_FACILITY_UNAVAILABLE",
          donorFacilityIds: [FAC_DONOR_A],
          cancelUnreceivedTransfers: true,
        },
      ],
    });

    const key = makePairKey(FAC_RECIPIENT, MED_CRITICAL);
    const before = result.baseline.items.find((i) => i.key === key)!;
    const after = result.simulated.items.find((i) => i.key === key)!;
    const delta = result.comparison.itemDeltas.find((d) => d.key === key)!;

    // Donor A was eligible in baseline, now rejected with DONOR_FACILITY_UNAVAILABLE
    expect(before.donorEligibility.eligibleDonorCount).toBe(2);
    expect(after.donorEligibility.eligibleDonorCount).toBe(1);
    expect(delta.eligibleDonorCountDelta).toBe(-1);
    expect(delta.newlyIneligibleDonorIds).toEqual([FAC_DONOR_A]);

    const donorACandidate = after.donorEligibility.candidates.find(
      (c) => c.donorFacilityId === FAC_DONOR_A,
    )!;
    expect(donorACandidate.feasible).toBe(false);
    expect(donorACandidate.rejectionCodes).toContain("DONOR_FACILITY_UNAVAILABLE");

    // Best donor automatically falls back to Donor B
    expect(after.donorEligibility.bestDonorFacilityId).toBe(FAC_DONOR_B);

    // Unreceived transfer TRF-2026-001 (50 units) from Donor A was excluded from confirmed inbound
    expect(after.confirmedInboundQuantity).toBe(before.confirmedInboundQuantity - 50);
    expect(delta.minimumProjectedStockDelta).toBeLessThan(0);
  });

  it("Scenario 4: Batch becomes quarantined — reduces usable stock, updates expiry exposure, worsens stockout risk & procurement", () => {
    const snapshot = createBaselineSnapshot();
    snapshot.inboundSupplies = [];

    const result = runWhatIfSimulation({
      name: "Scenario 4: Recipient Batch Quarantined",
      baselineSnapshot: snapshot,
      scenarios: [
        {
          type: "BATCH_QUARANTINED",
          batchIds: [BATCH_REC_CRIT_2], // 60 units quarantined
          reason: "Cold-chain excursion during storage",
        },
      ],
    });

    const key = makePairKey(FAC_RECIPIENT, MED_CRITICAL);
    const before = result.baseline.items.find((i) => i.key === key)!;
    const after = result.simulated.items.find((i) => i.key === key)!;
    const delta = result.comparison.itemDeltas.find((d) => d.key === key)!;

    // Usable stock drops 100 -> 40, physicalQuantity remains 100, quarantined increases 0 -> 60
    expect(before.usableAvailableQuantity).toBe(100);
    expect(after.usableAvailableQuantity).toBe(40);
    expect(delta.usableStockDelta).toBe(-60);
    expect(after.expiryExposure.totalPhysicalQuantity).toBe(100);
    expect(after.expiryExposure.totalQuarantinedQuantity).toBe(60);
    expect(after.expiryExposure.eligibleBatchCount).toBe(1);

    // Days of supply drops from 10 -> 4, stockout risk escalates to HIGH
    expect(before.stockoutRisk.daysOfSupply).toBe(10);
    expect(after.stockoutRisk.daysOfSupply).toBe(4);
    expect(after.stockoutRisk.riskTier).toBe("HIGH");

    // Procurement need increases by at least 60 units
    expect(delta.suggestedProcurementQtyDelta).toBeGreaterThanOrEqual(60);
  });

  it("Scenario 5: Transportation route becomes unavailable — blocks donor on disrupted route while keeping alternate route", () => {
    const snapshot = createBaselineSnapshot();

    const result = runWhatIfSimulation({
      name: "Scenario 5: Ajmer -> Jaipur Route Disrupted",
      baselineSnapshot: snapshot,
      scenarios: [
        {
          type: "TRANSPORT_ROUTE_UNAVAILABLE",
          routes: [
            {
              originFacilityId: FAC_DONOR_A,
              destinationFacilityId: FAC_RECIPIENT,
              bidirectional: true,
            },
          ],
        },
      ],
    });

    const key = makePairKey(FAC_RECIPIENT, MED_CRITICAL);
    const before = result.baseline.items.find((i) => i.key === key)!;
    const after = result.simulated.items.find((i) => i.key === key)!;
    const delta = result.comparison.itemDeltas.find((d) => d.key === key)!;

    expect(before.donorEligibility.eligibleDonorCount).toBe(2);
    expect(after.donorEligibility.eligibleDonorCount).toBe(1);
    expect(delta.newlyIneligibleDonorIds).toEqual([FAC_DONOR_A]);

    const donorA = after.donorEligibility.candidates.find(
      (c) => c.donorFacilityId === FAC_DONOR_A,
    )!;
    expect(donorA.feasible).toBe(false);
    expect(donorA.routeSource).toBe("UNAVAILABLE");
    expect(donorA.roadDistanceKm).toBeNull();
    expect(donorA.rejectionCodes).toContain("ROUTE_UNAVAILABLE");

    // Alternate Donor B remains eligible
    const donorB = after.donorEligibility.candidates.find(
      (c) => c.donorFacilityId === FAC_DONOR_B,
    )!;
    expect(donorB.feasible).toBe(true);
    expect(after.donorEligibility.bestDonorFacilityId).toBe(FAC_DONOR_B);
  });

  it("Scenario 6: Emergency medicine consumption increases — surges only CRITICAL/emergency medicines, leaving NORMAL medicines untouched", () => {
    const snapshot = createBaselineSnapshot();
    snapshot.inboundSupplies = [];

    const result = runWhatIfSimulation({
      name: "Scenario 6: Emergency Insulin Surge (2.5x)",
      baselineSnapshot: snapshot,
      scenarios: [
        {
          type: "EMERGENCY_CONSUMPTION_INCREASE",
          multiplier: 2.5,
          targetCriticalities: ["CRITICAL"],
        },
      ],
    });

    const critKey = makePairKey(FAC_RECIPIENT, MED_CRITICAL);
    const normKey = makePairKey(FAC_RECIPIENT, MED_NORMAL);

    const critDelta = result.comparison.itemDeltas.find((d) => d.key === critKey)!;
    const normDelta = result.comparison.itemDeltas.find((d) => d.key === normKey)!;

    // Critical medicine surges 10 -> 25/day (days of supply 10 -> 4)
    expect(critDelta.forecastDailyDemandBefore).toBe(10);
    expect(critDelta.forecastDailyDemandAfter).toBe(25);
    expect(critDelta.daysOfSupplyAfter).toBe(4);
    expect(critDelta.stockoutRiskAfter).toBe("HIGH");
    expect(critDelta.suggestedProcurementQtyDelta).toBeGreaterThan(0);

    // Normal medicine is completely unaffected
    expect(normDelta.forecastDailyDemandDelta).toBe(0);
    expect(normDelta.daysOfSupplyDelta).toBe(0);
    expect(normDelta.suggestedProcurementQtyDelta).toBe(0);
    expect(result.comparison.impactedItemKeys).not.toContain(normKey);
  });

  it("Scenario 7: Transfer is partially received — reduces confirmed inbound supply, worsens projected stock, and increases procurement", () => {
    const snapshot = createBaselineSnapshot();
    // Keep only transfer TRF-2026-001 (50 units arriving Day 2); recipient has 50 usable on-hand
    snapshot.inboundSupplies = [snapshot.inboundSupplies[1]];
    snapshot.batches[0].physicalQuantity = 20;
    snapshot.batches[0].usableAvailableQuantity = 20;
    snapshot.batches[1].physicalQuantity = 30;
    snapshot.batches[1].usableAvailableQuantity = 30;

    const result = runWhatIfSimulation({
      name: "Scenario 7: Transfer Partially Received (20 of 50 units)",
      baselineSnapshot: snapshot,
      scenarios: [
        {
          type: "TRANSFER_PARTIAL_RECEIPT",
          transferReferenceId: "TRF-2026-001",
          receivedGoodQuantity: 20,
          damagedQuantity: 30,
        },
      ],
    });

    const key = makePairKey(FAC_RECIPIENT, MED_CRITICAL);
    const before = result.baseline.items.find((i) => i.key === key)!;
    const after = result.simulated.items.find((i) => i.key === key)!;
    const delta = result.comparison.itemDeltas.find((d) => d.key === key)!;

    // Baseline: 50 + 50 = 100 -> stockout Day 10
    // Partial receipt: 50 + 20 = 70 -> stockout Day 7 (3 days earlier)
    expect(before.confirmedInboundQuantity).toBe(50);
    expect(after.confirmedInboundQuantity).toBe(20);
    expect(before.stockoutRisk.daysUntilStockout).toBe(10);
    expect(after.stockoutRisk.daysUntilStockout).toBe(7);
    expect(delta.daysUntilStockoutDelta).toBe(-3);
    expect(delta.minimumProjectedStockDelta).toBe(-30);
    expect(delta.suggestedProcurementQtyDelta).toBeGreaterThanOrEqual(30);
  });

  it("supports composing multiple scenarios in one isolated simulation run", () => {
    const snapshot = createBaselineSnapshot();
    const result = runWhatIfSimulation({
      name: "Compound Stress Test",
      baselineSnapshot: snapshot,
      scenarios: [
        { type: "DEMAND_INCREASE", multiplier: 1.5, facilityIds: [FAC_RECIPIENT] },
        { type: "BATCH_QUARANTINED", batchIds: [BATCH_REC_CRIT_1] },
        {
          type: "TRANSPORT_ROUTE_UNAVAILABLE",
          routes: [
            { originFacilityId: FAC_DONOR_A, destinationFacilityId: FAC_RECIPIENT },
          ],
        },
      ],
    });

    expect(result.appliedMutations).toHaveLength(3);
    expect(result.metadata.scenarioTypes).toEqual([
      "DEMAND_INCREASE",
      "BATCH_QUARANTINED",
      "TRANSPORT_ROUTE_UNAVAILABLE",
    ]);
    expect(result.comparison.networkDelta.totalUsableStockDelta).toBe(-40);
    expect(result.comparison.networkDelta.totalQuarantinedStockDelta).toBe(40);
    expect(result.comparison.networkDelta.totalEligibleDonorLinksDelta).toBe(-1);
  });
});
