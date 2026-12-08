import { describe, expect, it, vi } from "vitest";
import {
  buildSyntheticDataset,
  isoDate,
  SCENARIO_AS_OF,
  SEED_VERSION,
} from "../../scripts/seed/index";
import {
  SEED_CREATE_CHUNK_SIZE,
  seedSyntheticDataset,
} from "../../scripts/seed/run";
import {
  createSyntheticFixtureDataset,
  getBatches,
  getConfirmedInboundQuantity,
  getConsumptionSeries,
  getRouteCorridor,
  getStockPolicy,
  getTransportProfile,
  requireFacility,
  requireMedicine,
} from "./synthetic-dataset";
import {
  batchUsableQuantity,
  classifyUrgencyTier,
  computeRollingAdu,
  estimateExpiryExposure,
  evaluateDonorCandidate,
  projectDailyInventory,
  sortBatchesFefo,
} from "./scenario-verifier";
import {
  ALL_SCENARIOS,
  FLAGSHIP_DEMO_SCENARIO,
  SCENARIO_1_IMMINENT_STOCKOUT,
  SCENARIO_2_DONOR_SAFE_SURPLUS,
  SCENARIO_3_APPROACHING_EXPIRY,
  SCENARIO_4_SAFETY_STOCK_CONSTRAINED,
  SCENARIO_5_DEADLINE_FAILURE,
  SCENARIO_6_EMERGENCY_DEMAND_INCREASE,
} from "./scenarios";

describe("MediBridge synthetic dataset completeness & determinism", () => {
  const dataset = createSyntheticFixtureDataset();

  it("produces 10 facilities, 30 medicines, all 4 criticalities, and storage mixes", () => {
    expect(dataset.facilities).toHaveLength(10);
    expect(dataset.medicines).toHaveLength(30);

    const criticalities = new Set(
      dataset.medicines.map((m) => m.configuredCriticality),
    );
    expect(criticalities).toEqual(new Set(["CRITICAL", "HIGH", "NORMAL", "LOW"]));

    expect(
      dataset.facilities.some((f) => !f.storageCapabilities.includes("COLD_CHAIN")),
    ).toBe(true);
    expect(
      dataset.facilities.some((f) => f.storageCapabilities.includes("COLD_CHAIN")),
    ).toBe(true);
    expect(
      dataset.medicines.some((m) => m.storageRequirements.includes("COLD_CHAIN")),
    ).toBe(true);

    // Every facility has multiple batches and multiple medicines
    for (const fac of dataset.facilities) {
      const facBatches = dataset.medicineBatches.filter(
        (b) => b.facilityId === fac.id,
      );
      const facMeds = new Set(facBatches.map((b) => b.medicineId));
      expect(facBatches.length).toBeGreaterThanOrEqual(8);
      expect(facMeds.size).toBeGreaterThanOrEqual(4);
    }

    // All 30 medicines have 90-day historical consumption
    for (const med of dataset.medicines) {
      const medRecords = dataset.consumptionRecords.filter(
        (c) => c.medicineId === med.id,
      );
      const distinctDays = new Set(medRecords.map((r) => isoDate(r.consumedOn)));
      expect(distinctDays.size).toBe(90);
    }
  });

  it("includes suppliers, POs across all 5 statuses, transfers, and simulated transport profiles", () => {
    expect(dataset.suppliers.length).toBeGreaterThanOrEqual(5);
    expect(dataset.supplierMedicines.length).toBeGreaterThanOrEqual(30);
    expect(dataset.transportPricingProfiles.length).toBeGreaterThanOrEqual(4);
    expect(
      dataset.transportPricingProfiles.every(
        (p) => p.currency === "INR" && p.source === "CONFIGURED_SIMULATION",
      ),
    ).toBe(true);

    const poStatuses = new Set(dataset.purchaseOrders.map((po) => po.status));
    expect(poStatuses).toEqual(
      new Set(["DRAFT", "SUBMITTED", "APPROVED", "ORDERED", "RECEIVED"]),
    );

    const trfStatuses = new Set(dataset.transfers.map((t) => t.status));
    expect(trfStatuses).toEqual(
      new Set([
        "PROPOSED",
        "RESERVED",
        "IN_TRANSIT",
        "PARTIALLY_RECEIVED",
        "COMPLETED",
      ]),
    );
  });

  it("is 100% deterministic across repeated builds", () => {
    const second = buildSyntheticDataset();
    expect(second).toEqual(dataset);
  });

  it("excludes DRAFT/SUBMITTED POs and PROPOSED transfers from confirmed inbound", () => {
    // DEMO-A / SYN-MED-02 has PO-DRAFT-01 (DRAFT) -> must be 0 confirmed inbound
    expect(getConfirmedInboundQuantity(dataset, "DEMO-A", "SYN-MED-02")).toEqual({
      transferInbound: 0,
      purchaseOrderInbound: 0,
      totalConfirmedInbound: 0,
      openProposedQuantity: 0,
    });

    // DEMO-F / SYN-MED-07 has PO-SUBMITTED-01 (SUBMITTED) -> must be 0 confirmed inbound
    expect(getConfirmedInboundQuantity(dataset, "DEMO-F", "SYN-MED-07")).toEqual({
      transferInbound: 0,
      purchaseOrderInbound: 0,
      totalConfirmedInbound: 0,
      openProposedQuantity: 0,
    });

    // DEMO-G / SYN-MED-10 has TRF-PROPOSED-01 -> informational openProposedQuantity only
    expect(getConfirmedInboundQuantity(dataset, "DEMO-G", "SYN-MED-10")).toEqual({
      transferInbound: 0,
      purchaseOrderInbound: 0,
      totalConfirmedInbound: 0,
      openProposedQuantity: 15,
    });

    // DEMO-E / SYN-MED-12 has PO-ORDERED-PARTIAL-01 (60 ordered - 20 received = 40)
    expect(getConfirmedInboundQuantity(dataset, "DEMO-E", "SYN-MED-12")).toEqual({
      transferInbound: 0,
      purchaseOrderInbound: 40,
      totalConfirmedInbound: 40,
      openProposedQuantity: 0,
    });

    // DEMO-J / SYN-MED-06 has TRF-PARTIAL-01 (40 dispatched - 22 good - 3 damaged = 15 in transit)
    expect(getConfirmedInboundQuantity(dataset, "DEMO-J", "SYN-MED-06")).toEqual({
      transferInbound: 15,
      purchaseOrderInbound: 0,
      totalConfirmedInbound: 15,
      openProposedQuantity: 0,
    });
  });
});

describe("MediBridge reproducible scenario fixtures & expected outputs", () => {
  const dataset = createSyntheticFixtureDataset();
  const asOf = new Date(SCENARIO_AS_OF);

  const verifyScenario = (
    fixture: (typeof ALL_SCENARIOS)[number],
    handlingByDonor: Record<
      string,
      {
        profileQuery: string;
        preparationMinutes: number;
        handlingMinutes: number;
        receivingMinutes: number;
      }
    >,
    aduWindowDays?: number,
  ) => {
    const recipient = requireFacility(dataset, fixture.recipientCode);
    const medicine = requireMedicine(dataset, fixture.medicineCode);
    const recPolicy = getStockPolicy(
      dataset,
      fixture.recipientCode,
      fixture.medicineCode,
    );
    const recBatches = getBatches(
      dataset,
      fixture.recipientCode,
      fixture.medicineCode,
    );
    const recConsumption = getConsumptionSeries(
      dataset,
      fixture.recipientCode,
      fixture.medicineCode,
    );
    const { adu } = computeRollingAdu(recConsumption, aduWindowDays);
    const inbound = getConfirmedInboundQuantity(
      dataset,
      fixture.recipientCode,
      fixture.medicineCode,
    );

    const proj = projectDailyInventory({
      batches: recBatches,
      adu,
      safetyStockQuantity: recPolicy.safetyStockQuantity,
      asOf,
      horizonDays: recPolicy.forecastHorizonDays,
      facilityTimezone: recipient.timezone,
    });

    expect(proj.initialUsable).toBe(fixture.expected.usableAvailableQuantity);
    expect(inbound.totalConfirmedInbound).toBe(
      fixture.expected.confirmedInboundQuantity,
    );
    expect(adu).toBe(fixture.expected.averageDailyUsage);
    expect(proj.daysOfSupply).toBe(fixture.expected.daysOfSupply);
    expect(proj.safetyStockBreachAt).toBe(fixture.expected.safetyStockBreachAt);
    expect(proj.projectedStockoutAt).toBe(fixture.expected.projectedStockoutAt);

    const targetStock =
      recPolicy.reviewPeriodDays * adu + recPolicy.safetyStockQuantity;
    const recipientNeed = Math.max(0, Math.round(targetStock - proj.initialUsable));
    expect(recipientNeed).toBe(fixture.expected.recipientNeedAtArrival);

    const prior83 = computeRollingAdu(recConsumption.slice(0, -7)).adu;
    const recent7 = computeRollingAdu(recConsumption, 7).adu;
    const surgeRatio = prior83 > 0 ? recent7 / prior83 : 1;
    const effCriticality =
      recPolicy.criticalityOverride ?? medicine.configuredCriticality;
    const tier = classifyUrgencyTier({
      daysOfSupply: proj.daysOfSupply,
      criticality: effCriticality,
      demandSurgeRatio: surgeRatio,
    });
    expect(tier).toBe(fixture.expected.urgencyTier);

    for (const expDonor of fixture.expected.donorEvaluations) {
      const donor = requireFacility(dataset, expDonor.donorCode);
      const donorBatches = getBatches(
        dataset,
        expDonor.donorCode,
        fixture.medicineCode,
      );
      const donorPolicy = getStockPolicy(
        dataset,
        expDonor.donorCode,
        fixture.medicineCode,
      );
      const donorCons = getConsumptionSeries(
        dataset,
        expDonor.donorCode,
        fixture.medicineCode,
      );
      const donorAduInfo = computeRollingAdu(donorCons);
      const route = getRouteCorridor(
        dataset,
        expDonor.donorCode,
        fixture.recipientCode,
      );
      const handling = handlingByDonor[expDonor.donorCode];
      const profile = getTransportProfile(dataset, handling.profileQuery);

      const evaluated = evaluateDonorCandidate({
        asOf,
        medicine,
        recipient,
        recipientPolicy: recPolicy,
        recipientAdu: adu,
        recipientProjectedStockoutAt: proj.projectedStockoutAt,
        recipientNeedAtArrival: recipientNeed,
        recipientInitialUsable: proj.initialUsable,
        donor,
        donorBatches,
        donorPolicy,
        donorAdu: donorAduInfo.adu,
        donorHasSufficientHistory: donorAduInfo.observations >= 30,
        route,
        profile,
        handlingTimings: handling,
      });

      expect(evaluated.feasible).toBe(expDonor.feasible);
      expect(evaluated.rejectionCodes).toEqual(expDonor.rejectionCodes);
      expect(evaluated.donorSurplus).toBe(expDonor.donorSurplus);
      expect(evaluated.transferableQuantity).toBe(expDonor.transferableQuantity);
      expect(evaluated.batchAllocations).toEqual(expDonor.batchAllocations);
      expect(evaluated.straightLineDistanceKm).toBe(
        expDonor.straightLineDistanceKm,
      );
      expect(evaluated.roadDistanceKm).toBe(expDonor.roadDistanceKm);
      expect(evaluated.travelMinutes).toBe(expDonor.travelMinutes);
      expect(evaluated.totalEtaMinutes).toBe(expDonor.totalEtaMinutes);
      expect(evaluated.expectedArrivalAt).toBe(expDonor.expectedArrivalAt);
      expect(evaluated.deliveryDeadlineAt).toBe(expDonor.deliveryDeadlineAt);
      expect(evaluated.deadlineMarginMinutes).toBe(
        expDonor.deadlineMarginMinutes,
      );
      expect(evaluated.feasibility).toBe(expDonor.feasibility);
      expect(evaluated.costEstimate).toEqual(expDonor.costEstimate);
    }
  };

  it("verifies Flagship Three-Facility Demo Scenario", () => {
    verifyScenario(FLAGSHIP_DEMO_SCENARIO, {
      "DEMO-B": {
        profileQuery: "Ambient Light Van",
        preparationMinutes: 30,
        handlingMinutes: 15,
        receivingMinutes: 15,
      },
      "DEMO-C": {
        profileQuery: "Ambient Light Van",
        preparationMinutes: 30,
        handlingMinutes: 15,
        receivingMinutes: 15,
      },
    });
  });

  it("verifies Scenario 1 (Imminent Stockout) and Scenario 2 (Donor Safe Surplus)", () => {
    const handling = {
      "DEMO-D": {
        profileQuery: "Ambient Light Van",
        preparationMinutes: 35,
        handlingMinutes: 15,
        receivingMinutes: 20,
      },
    };
    verifyScenario(SCENARIO_1_IMMINENT_STOCKOUT, handling);
    verifyScenario(SCENARIO_2_DONOR_SAFE_SURPLUS, handling);
  });

  it("verifies Scenario 3 (Batch Approaching Expiry & FEFO Rescue)", () => {
    verifyScenario(SCENARIO_3_APPROACHING_EXPIRY, {
      "DEMO-E": {
        profileQuery: "Ambient Light Van",
        preparationMinutes: 30,
        handlingMinutes: 15,
        receivingMinutes: 15,
      },
      "DEMO-G": {
        profileQuery: "Ambient Light Van",
        preparationMinutes: 30,
        handlingMinutes: 15,
        receivingMinutes: 15,
      },
    });

    const expInfo = SCENARIO_3_APPROACHING_EXPIRY.expected.expiryExposure![0];
    const donorBatches = getBatches(
      dataset,
      expInfo.facilityCode,
      SCENARIO_3_APPROACHING_EXPIRY.medicineCode,
    );
    const { adu } = computeRollingAdu(
      getConsumptionSeries(
        dataset,
        expInfo.facilityCode,
        SCENARIO_3_APPROACHING_EXPIRY.medicineCode,
      ),
    );
    const exposures = estimateExpiryExposure({
      batches: donorBatches,
      adu,
      asOf,
      withinDays: 30,
      facilityTimezone: requireFacility(dataset, expInfo.facilityCode).timezone,
    });
    expect(exposures[0]).toMatchObject({
      batchNumber: expInfo.batchNumber,
      expiryDate: expInfo.expiryDate,
      usableQuantity: expInfo.usableQuantity,
      projectedConsumedBeforeExpiry: expInfo.projectedConsumedBeforeExpiry,
      potentiallyUnused: expInfo.potentiallyUnused,
    });
  });

  it("verifies Scenario 4 (Donor Stock Constrained by Safety Stock)", () => {
    verifyScenario(SCENARIO_4_SAFETY_STOCK_CONSTRAINED, {
      "DEMO-C": {
        profileQuery: "Cold-Chain Refrigerated Van",
        preparationMinutes: 40,
        handlingMinutes: 20,
        receivingMinutes: 20,
      },
      "DEMO-H": {
        profileQuery: "Cold-Chain Refrigerated Van",
        preparationMinutes: 40,
        handlingMinutes: 20,
        receivingMinutes: 20,
      },
      "DEMO-D": {
        profileQuery: "Cold-Chain Refrigerated Van",
        preparationMinutes: 40,
        handlingMinutes: 20,
        receivingMinutes: 20,
      },
    });
  });

  it("verifies Scenario 5 (Transportation Deadline Failure)", () => {
    verifyScenario(SCENARIO_5_DEADLINE_FAILURE, {
      "DEMO-I": {
        profileQuery: "Ambient Light Van",
        preparationMinutes: 90,
        handlingMinutes: 60,
        receivingMinutes: 60,
      },
      "DEMO-B": {
        profileQuery: "Ambient Light Van",
        preparationMinutes: 45,
        handlingMinutes: 20,
        receivingMinutes: 20,
      },
    });
  });

  it("verifies Scenario 6 (Emergency Demand Increase & Non-Mutating Simulation)", () => {
    verifyScenario(
      SCENARIO_6_EMERGENCY_DEMAND_INCREASE,
      {
        "DEMO-D": {
          profileQuery: "Ambient Light Van",
          preparationMinutes: 35,
          handlingMinutes: 15,
          receivingMinutes: 20,
        },
      },
      7,
    );

    const series = getConsumptionSeries(dataset, "DEMO-F", "SYN-MED-07");
    expect(series).toHaveLength(90);
    const baseline = computeRollingAdu(series.slice(0, 83)).adu;
    const surge = computeRollingAdu(series, 7).adu;
    const sim = SCENARIO_6_EMERGENCY_DEMAND_INCREASE.expected.simulationComparison!;
    expect(baseline).toBe(sim.preSurgeAdu);
    expect(surge).toBe(sim.surgeAdu);
    expect(surge / baseline).toBe(sim.demandSurgeRatio);

    const recBatches = getBatches(dataset, "DEMO-F", "SYN-MED-07");
    const recPolicy = getStockPolicy(dataset, "DEMO-F", "SYN-MED-07");
    const preSimProj = projectDailyInventory({
      batches: recBatches,
      adu: baseline,
      safetyStockQuantity: recPolicy.safetyStockQuantity,
      asOf,
      horizonDays: 30,
      facilityTimezone: requireFacility(dataset, "DEMO-F").timezone,
    });
    expect(preSimProj.daysOfSupply).toBe(sim.preSurgeDaysOfSupply);

    const whatIfProj = projectDailyInventory({
      batches: recBatches,
      adu: sim.whatIfAdu,
      safetyStockQuantity: recPolicy.safetyStockQuantity,
      asOf,
      horizonDays: 30,
      facilityTimezone: requireFacility(dataset, "DEMO-F").timezone,
    });
    expect(Number(whatIfProj.daysOfSupply!.toFixed(2))).toBe(
      sim.whatIfDaysOfSupply,
    );
    expect(
      Math.round(
        recPolicy.reviewPeriodDays * sim.whatIfAdu +
          recPolicy.safetyStockQuantity -
          whatIfProj.initialUsable,
      ),
    ).toBe(sim.whatIfRecipientNeed);
  });

  it("verifies additional contract edge cases in seeded data", () => {
    // Missing shelf-life policy (null)
    expect(
      getStockPolicy(dataset, "DEMO-B", "SYN-MED-15").minRemainingShelfLifeDays,
    ).toBeNull();

    // Criticality override on Paracetamol at DEMO-F
    expect(
      getStockPolicy(dataset, "DEMO-F", "SYN-MED-23").criticalityOverride,
    ).toBe("HIGH");

    // PENDING_QC excluded from usable quantity
    const qcBatch = getBatches(dataset, "DEMO-D", "SYN-MED-09").find(
      (b) => b.batchNumber === "B-D-M09-QC",
    )!;
    expect(qcBatch.physicalQuantity).toBe(50);
    expect(batchUsableQuantity(qcBatch, "2026-12-06")).toBe(0);

    // Expiring today (2026-12-06) usable today, zero tomorrow (2026-12-07)
    const expTodayBatch = getBatches(dataset, "DEMO-G", "SYN-MED-10").find(
      (b) => b.batchNumber === "B-G-M10-01",
    )!;
    expect(batchUsableQuantity(expTodayBatch, "2026-12-06")).toBe(8);
    expect(batchUsableQuantity(expTodayBatch, "2026-12-07")).toBe(0);

    // Equal-expiry tie break sorts earlier receivedAt first
    const eqBatches = sortBatchesFefo(
      getBatches(dataset, "DEMO-H", "SYN-MED-16"),
    );
    expect(eqBatches.map((b) => b.batchNumber)).toEqual([
      "B-H-M16-01",
      "B-H-M16-02",
    ]);

    // Limited consumption data on DEMO-G / SYN-MED-10 triggers DONOR_DEMAND_DATA_LIMITED
    const sparseCons = getConsumptionSeries(dataset, "DEMO-G", "SYN-MED-10");
    expect(sparseCons.length).toBeLessThan(30);
    const sparseEval = evaluateDonorCandidate({
      asOf,
      medicine: requireMedicine(dataset, "SYN-MED-10"),
      recipient: requireFacility(dataset, "DEMO-B"),
      recipientPolicy: getStockPolicy(dataset, "DEMO-B", "SYN-MED-10"),
      recipientAdu: 2,
      recipientProjectedStockoutAt: null,
      recipientNeedAtArrival: 10,
      recipientInitialUsable: 80,
      donor: requireFacility(dataset, "DEMO-G"),
      donorBatches: getBatches(dataset, "DEMO-G", "SYN-MED-10"),
      donorPolicy: getStockPolicy(dataset, "DEMO-G", "SYN-MED-10"),
      donorAdu: computeRollingAdu(sparseCons).adu,
      donorHasSufficientHistory: sparseCons.length >= 30,
      route: getRouteCorridor(dataset, "DEMO-B", "DEMO-G"),
      profile: getTransportProfile(dataset, "Ambient Light Van"),
      handlingTimings: {
        preparationMinutes: 30,
        handlingMinutes: 15,
        receivingMinutes: 15,
      },
    });
    expect(sparseEval.reasonCodes).toContain("DONOR_DEMAND_DATA_LIMITED");

    // Cold-chain storage incompatibility + transit limit exceeded + vehicle capacity cap
    const coldMed = requireMedicine(dataset, "SYN-MED-04");
    const coldProfile = getTransportProfile(dataset, "Cold-Chain Express Courier");
    const longColdEval = evaluateDonorCandidate({
      asOf,
      medicine: coldMed,
      recipient: requireFacility(dataset, "DEMO-A"),
      recipientPolicy: getStockPolicy(dataset, "DEMO-A", "SYN-MED-04"),
      recipientAdu: 5,
      recipientProjectedStockoutAt: "2026-12-08T00:00:00.000Z",
      recipientNeedAtArrival: 150,
      recipientInitialUsable: 10,
      donor: requireFacility(dataset, "DEMO-I"),
      donorBatches: getBatches(dataset, "DEMO-D", "SYN-MED-04"),
      donorPolicy: getStockPolicy(dataset, "DEMO-D", "SYN-MED-04"),
      donorAdu: 3,
      donorHasSufficientHistory: true,
      route: getRouteCorridor(dataset, "DEMO-I", "DEMO-A"),
      profile: coldProfile,
      handlingTimings: {
        preparationMinutes: 40,
        handlingMinutes: 20,
        receivingMinutes: 20,
      },
    });
    expect(longColdEval.feasible).toBe(false);
    expect(longColdEval.rejectionCodes).toContain(
      "COLD_CHAIN_TRANSIT_LIMIT_EXCEEDED",
    );

    // Vehicle capacity cap on large surplus (DEMO-D / SYN-MED-23 surplus=335, need=250, cap=200)
    const capEval = evaluateDonorCandidate({
      asOf,
      medicine: requireMedicine(dataset, "SYN-MED-23"),
      recipient: requireFacility(dataset, "DEMO-F"),
      recipientPolicy: getStockPolicy(dataset, "DEMO-F", "SYN-MED-23"),
      recipientAdu: 6,
      recipientProjectedStockoutAt: null,
      recipientNeedAtArrival: 250,
      recipientInitialUsable: 120,
      donor: requireFacility(dataset, "DEMO-D"),
      donorBatches: getBatches(dataset, "DEMO-D", "SYN-MED-23"),
      donorPolicy: getStockPolicy(dataset, "DEMO-D", "SYN-MED-23"),
      donorAdu: 5,
      donorHasSufficientHistory: true,
      route: getRouteCorridor(dataset, "DEMO-D", "DEMO-F"),
      profile: getTransportProfile(dataset, "Cold-Chain Refrigerated Van"),
      handlingTimings: {
        preparationMinutes: 30,
        handlingMinutes: 15,
        receivingMinutes: 15,
      },
    });
    expect(capEval.feasible).toBe(true);
    expect(capEval.transferableQuantity).toBe(200);
    expect(capEval.reasonCodes).toContain("CAPPED_BY_VEHICLE_CAPACITY");

    const ambientRecipientEval = evaluateDonorCandidate({
      asOf,
      medicine: coldMed,
      recipient: requireFacility(dataset, "DEMO-J"),
      recipientPolicy: getStockPolicy(dataset, "DEMO-A", "SYN-MED-04"),
      recipientAdu: 5,
      recipientProjectedStockoutAt: null,
      recipientNeedAtArrival: 20,
      recipientInitialUsable: 0,
      donor: requireFacility(dataset, "DEMO-D"),
      donorBatches: getBatches(dataset, "DEMO-D", "SYN-MED-04"),
      donorPolicy: getStockPolicy(dataset, "DEMO-D", "SYN-MED-04"),
      donorAdu: 3,
      donorHasSufficientHistory: true,
      route: getRouteCorridor(dataset, "DEMO-D", "DEMO-A"),
      profile: coldProfile,
      handlingTimings: {
        preparationMinutes: 30,
        handlingMinutes: 15,
        receivingMinutes: 15,
      },
    });
    expect(ambientRecipientEval.feasible).toBe(false);
    expect(ambientRecipientEval.rejectionCodes).toContain(
      "RECIPIENT_STORAGE_INCOMPATIBLE",
    );
    expect(ambientRecipientEval.reasonCodes).toContain("ALREADY_STOCKED_OUT");
  });

  it("verifies pre-seeded recommendations, simulation runs, and audit events", () => {
    expect(dataset.recommendations).toHaveLength(1);
    expect(dataset.recommendationCandidates).toHaveLength(1);
    expect(dataset.decisionExplanations).toHaveLength(1);
    expect(dataset.simulationRuns).toHaveLength(1);
    expect(dataset.auditEvents.length).toBeGreaterThanOrEqual(3);
    expect(
      dataset.simulationRuns[0].outputSnapshot.operationalInventoryMutated,
    ).toBe(false);
  });

  it("enforces FEFO-consistent historical consumption across multi-batch fixtures", () => {
    const checkFefoAfterArrival = (
      facCode: string,
      medCode: string,
      earlierBatchNo: string,
      laterBatchNo: string,
      arrivalOffsetDay: number,
    ) => {
      const earlierBatch = getBatches(dataset, facCode, medCode).find(
        (b) => b.batchNumber === earlierBatchNo,
      )!;
      const laterBatch = getBatches(dataset, facCode, medCode).find(
        (b) => b.batchNumber === laterBatchNo,
      )!;
      const arrivalMs = new Date(SCENARIO_AS_OF).getTime() + arrivalOffsetDay * 86_400_000;
      const laterPostArrival = dataset.inventoryLedgerEntries.filter(
        (e) =>
          e.batchId === laterBatch.id &&
          e.eventType === "CONSUMPTION" &&
          e.createdAt.getTime() >= arrivalMs,
      );
      const earlierPostArrival = dataset.inventoryLedgerEntries.filter(
        (e) =>
          e.batchId === earlierBatch.id &&
          e.eventType === "CONSUMPTION" &&
          e.createdAt.getTime() >= arrivalMs,
      );
      expect(laterPostArrival).toHaveLength(0);
      expect(earlierPostArrival.length).toBeGreaterThan(0);
    };

    checkFefoAfterArrival("DEMO-A", "DEMO-X", "DEMO-0-0", "DEMO-0-1", -31);
    checkFefoAfterArrival("DEMO-B", "DEMO-X", "DEMO-1-0", "DEMO-1-1", -31);
    checkFefoAfterArrival("DEMO-C", "DEMO-X", "DEMO-2-0", "DEMO-2-1", -31);
    checkFefoAfterArrival("DEMO-D", "SYN-MED-02", "B-D-M02-01", "B-D-M02-02", -45);
    checkFefoAfterArrival("DEMO-E", "SYN-MED-03", "B-E-M03-01", "B-E-M03-02", -40);
  });
});

describe("seedSyntheticDataset runner transactional safeguards", () => {
  const makeTxMock = (overrides?: {
    markers?: Record<string, { action: string; requestHash: string }>;
    existingMarker?: { action: string; requestHash: string } | null;
    userCount?: number;
  }) => {
    const createManySpy = vi.fn().mockResolvedValue({ count: 1 });
    const tx = {
      $executeRaw: vi.fn().mockResolvedValue(1),
      idempotencyRecord: {
        findUnique: vi.fn().mockImplementation(async ({ where }: { where: { key: string } }) => {
          if (overrides?.markers && where.key in overrides.markers) {
            return overrides.markers[where.key];
          }
          if (overrides?.existingMarker && where.key === SEED_VERSION) {
            return overrides.existingMarker;
          }
          return null;
        }),
        create: vi.fn().mockResolvedValue({ key: SEED_VERSION }),
      },
      user: {
        count: vi.fn().mockResolvedValue(overrides?.userCount ?? 0),
        findMany: vi.fn().mockResolvedValue([]),
        createMany: createManySpy,
      },
      facility: {
        count: vi.fn().mockResolvedValue(overrides?.userCount ? 10 : 0),
        findMany: vi.fn().mockResolvedValue([]),
        createMany: createManySpy,
      },
      medicine: {
        count: vi.fn().mockResolvedValue(overrides?.userCount ? 30 : 0),
        findMany: vi.fn().mockResolvedValue([]),
        createMany: createManySpy,
      },
      medicineBatch: {
        count: vi.fn().mockResolvedValue(100),
        findMany: vi.fn().mockResolvedValue([]),
        createMany: createManySpy,
      },
      consumptionRecord: {
        count: vi.fn().mockResolvedValue(3000),
        findMany: vi.fn().mockResolvedValue([]),
        createMany: createManySpy,
      },
      role: { findMany: vi.fn().mockResolvedValue([]), createMany: createManySpy },
      userRole: { findMany: vi.fn().mockResolvedValue([]), createMany: createManySpy },
      facilityMembership: { findMany: vi.fn().mockResolvedValue([]), createMany: createManySpy },
      supplier: { findMany: vi.fn().mockResolvedValue([]), createMany: createManySpy },
      supplierMedicine: { findMany: vi.fn().mockResolvedValue([]), createMany: createManySpy },
      transportPricingProfile: { findMany: vi.fn().mockResolvedValue([]), createMany: createManySpy },
      routeCache: { createMany: createManySpy },
      stockPolicy: { findMany: vi.fn().mockResolvedValue([]), createMany: createManySpy },
      purchaseOrder: { count: vi.fn().mockResolvedValue(6), createMany: createManySpy },
      purchaseOrderLine: { createMany: createManySpy },
      recommendation: { createMany: createManySpy },
      recommendationCandidate: { createMany: createManySpy },
      transfer: { count: vi.fn().mockResolvedValue(5), createMany: createManySpy },
      transferLineBatch: { createMany: createManySpy },
      transferEvent: { createMany: createManySpy },
      inventoryLedgerEntry: { count: vi.fn().mockResolvedValue(7778), createMany: createManySpy },
      simulationRun: { createMany: createManySpy },
      decisionExplanation: { createMany: createManySpy },
      auditEvent: { createMany: createManySpy },
    };
    const db = {
      $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) =>
        fn(tx),
      ),
    };
    return { db, tx, createManySpy };
  };

  it("applies full synthetic dataset atomically on an empty database", async () => {
    const dataset = buildSyntheticDataset({ scenarioAsOf: SCENARIO_AS_OF });
    const { db, tx, createManySpy } = makeTxMock();
    const res = await seedSyntheticDataset(db as never, {
      scenarioAsOf: SCENARIO_AS_OF,
      password: "synthetic-demo-password-1234",
    });
    expect(res.status).toBe("APPLIED");
    expect(res.counts.facilities).toBe(10);
    expect(res.counts.medicines).toBe(30);
    expect(tx.idempotencyRecord.create).toHaveBeenCalledTimes(1);
    const expectedCalls =
      22 +
      Math.ceil(dataset.consumptionRecords.length / SEED_CREATE_CHUNK_SIZE) +
      Math.ceil(dataset.inventoryLedgerEntries.length / SEED_CREATE_CHUNK_SIZE);
    expect(createManySpy).toHaveBeenCalledTimes(expectedCalls);
    const insertedRows = createManySpy.mock.calls.reduce(
      (sum, [arg]) => sum + ((arg as { data: unknown[] }).data?.length ?? 0),
      0,
    );
    const expectedTotalRows =
      dataset.roles.length +
      dataset.facilities.length +
      dataset.users.length +
      dataset.userRoles.length +
      dataset.facilityMemberships.length +
      dataset.medicines.length +
      dataset.suppliers.length +
      dataset.supplierMedicines.length +
      dataset.transportPricingProfiles.length +
      dataset.routeCache.length +
      dataset.stockPolicies.length +
      dataset.medicineBatches.length +
      dataset.consumptionRecords.length +
      dataset.purchaseOrders.length +
      dataset.purchaseOrderLines.length +
      dataset.recommendations.length +
      dataset.recommendationCandidates.length +
      dataset.transfers.length +
      dataset.transferLineBatches.length +
      dataset.transferEvents.length +
      dataset.inventoryLedgerEntries.length +
      dataset.simulationRuns.length +
      dataset.decisionExplanations.length +
      dataset.auditEvents.length;
    expect(insertedRows).toBe(expectedTotalRows);
  });

  it("is idempotent on repeat run with matching SCENARIO_AS_OF", async () => {
    const { db, createManySpy } = makeTxMock({
      existingMarker: {
        action: "DEMO_SEED",
        requestHash: `${SEED_VERSION}:${SCENARIO_AS_OF}`,
      },
      userCount: 13,
    });
    const res = await seedSyntheticDataset(db as never, {
      scenarioAsOf: SCENARIO_AS_OF,
      password: "synthetic-demo-password-1234",
    });
    expect(res.status).toBe("ALREADY_APPLIED");
    expect(createManySpy).not.toHaveBeenCalled();
  });

  it("rejects conflicting configuration or unseeded non-empty database", async () => {
    const conflict = makeTxMock({
      existingMarker: {
        action: "DEMO_SEED",
        requestHash: `${SEED_VERSION}:2026-01-01T00:00:00.000Z`,
      },
    });
    await expect(
      seedSyntheticDataset(conflict.db as never, {
        scenarioAsOf: SCENARIO_AS_OF,
        password: "synthetic-demo-password-1234",
      }),
    ).rejects.toThrow(/conflicts/);

    const nonEmpty = makeTxMock({ userCount: 1 });
    await expect(
      seedSyntheticDataset(nonEmpty.db as never, {
        scenarioAsOf: SCENARIO_AS_OF,
        password: "synthetic-demo-password-1234",
      }),
    ).rejects.toThrow(/empty database/);
  });

  it("upgrades an existing foundation seed additively without touching existing rows", async () => {
    const { db, tx } = makeTxMock({
      markers: {
        "medibridge-foundation-v1": {
          action: "DEMO_SEED",
          requestHash: `foundation-v1:${SCENARIO_AS_OF}`,
        },
      },
      userCount: 6,
    });
    const res = await seedSyntheticDataset(db as never, {
      scenarioAsOf: SCENARIO_AS_OF,
      password: "synthetic-demo-password-1234",
    });
    expect(res.status).toBe("APPLIED_ADDITIVE");
    expect(tx.idempotencyRecord.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          key: "medibridge-synthetic-additive-v1",
          action: "DEMO_SEED_ADDITIVE",
        }),
      }),
    );

    const repeat = makeTxMock({
      markers: {
        "medibridge-synthetic-additive-v1": {
          action: "DEMO_SEED_ADDITIVE",
          requestHash: `medibridge-synthetic-additive-v1:${SCENARIO_AS_OF}`,
        },
      },
      userCount: 13,
    });
    const repeatRes = await seedSyntheticDataset(repeat.db as never, {
      scenarioAsOf: SCENARIO_AS_OF,
      password: "synthetic-demo-password-1234",
    });
    expect(repeatRes.status).toBe("ALREADY_APPLIED");
    expect(repeat.createManySpy).not.toHaveBeenCalled();
  });
});
