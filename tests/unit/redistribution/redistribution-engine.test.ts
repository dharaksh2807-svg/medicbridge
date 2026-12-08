import { describe, expect, it } from "vitest";
import {
  DEFAULT_RANKING_WEIGHTS,
  RedistributionConfigValidationError,
  calculateHaversineDistanceKm,
  createRedistributionConfig,
  evaluateMultiRecipientRedistribution,
  evaluateRedistributionForRecipient,
  type CandidateDonorInput,
  type DonorBatchInput,
  type FacilityProfile,
  type MedicineSpecification,
  type RecipientRequirementInput,
  type RouteInput,
  type TransportPricingProfileInput,
} from "@/domain/redistribution";

/** Fixed deterministic evaluation clock matching MediBridge test conventions. */
const SCENARIO_AS_OF = "2026-12-06T08:00:00.000Z";
const AS_OF_DATE = "2026-12-06";

const AMBIENT_MED: MedicineSpecification = {
  id: "00000000-0000-4000-8000-000000000201",
  canonicalCode: "MED-CEFTRIAXONE-1G-INJ",
  genericName: "Ceftriaxone",
  displayName: "Ceftriaxone 1g Injection",
  strength: "1 g",
  dosageForm: "INJECTION",
  unitOfMeasure: "VIAL",
  category: "ANTIBIOTIC",
  criticality: "CRITICAL",
  storageRequirements: ["AMBIENT"],
  handlingRestrictions: ["NONE"],
  active: true,
};

const COLD_CHAIN_MED: MedicineSpecification = {
  id: "00000000-0000-4000-8000-000000000202",
  canonicalCode: "MED-INSULIN-100IU-VIAL",
  genericName: "Insulin Glargine",
  displayName: "Insulin Glargine 100 IU/mL",
  strength: "100 IU/mL",
  dosageForm: "INJECTION",
  unitOfMeasure: "VIAL",
  category: "ENDOCRINE",
  criticality: "CRITICAL",
  storageRequirements: ["REFRIGERATED_2_8C"],
  handlingRestrictions: ["NONE"],
  maxColdChainTransitMinutes: 240,
  active: true,
};

function makeFacility(
  overrides: Partial<FacilityProfile> = {},
): FacilityProfile {
  return {
    id: "00000000-0000-4000-8000-000000000101",
    code: "FAC-REC-1",
    name: "Recipient District Hospital",
    type: "DISTRICT_HOSPITAL",
    status: "ACTIVE",
    active: true,
    eligibleAsDonor: true,
    latitude: 26.9124,
    longitude: 75.7873,
    timezone: "Asia/Kolkata",
    storageCapabilities: ["AMBIENT", "REFRIGERATED_2_8C"],
    handlingCapabilities: ["NONE"],
    ...overrides,
  };
}

function makeBatch(overrides: Partial<DonorBatchInput> = {}): DonorBatchInput {
  return {
    id: "00000000-0000-4000-8000-000000000301",
    facilityId: "00000000-0000-4000-8000-000000000102",
    medicineId: AMBIENT_MED.id,
    batchNumber: "BN-2026-A1",
    expiryDate: "2027-06-01",
    receivedAt: "2026-10-01T00:00:00.000Z",
    qualityStatus: "RELEASED",
    physicalQuantity: 300,
    reservedQuantity: 0,
    quarantinedQuantity: 0,
    expiredQuantity: 0,
    ...overrides,
  };
}

function makeRoute(overrides: Partial<RouteInput> = {}): RouteInput {
  return {
    originFacilityId: "00000000-0000-4000-8000-000000000102",
    destinationFacilityId: "00000000-0000-4000-8000-000000000101",
    roadDistanceKm: 45,
    travelDurationMinutes: 90,
    source: "SIMULATED",
    retrievedAt: SCENARIO_AS_OF,
    ...overrides,
  };
}

function makeTransportProfile(
  overrides: Partial<TransportPricingProfileInput> = {},
): TransportPricingProfileInput {
  return {
    id: "tp-standard-van",
    name: "Standard Regional Van",
    currency: "INR",
    fixedVehicleMinor: 150_000, // INR 1500.00
    ratePerKmMinor: 2_000, // INR 20.00/km
    handlingCostMinor: 30_000,
    specialHandlingMinor: 25_000,
    coldChainCostMinor: 80_000,
    supportsColdChain: false,
    supportedStorageCapabilities: ["AMBIENT"],
    supportedHandlingCapabilities: ["NONE"],
    maxUnitsPerTrip: 500,
    maxColdChainTransitMinutes: null,
    source: "CONFIGURED_SIMULATION",
    ...overrides,
  };
}

function makeRecipient(
  overrides: Partial<RecipientRequirementInput> = {},
): RecipientRequirementInput {
  return {
    facility: makeFacility(),
    medicine: AMBIENT_MED,
    currentUsableStock: 20,
    targetStockQuantity: 120,
    safetyStockQuantity: 30,
    averageDailyUsage: 10,
    demandDataQuality: "SUFFICIENT",
    confirmedInbound: [],
    openProposedQuantity: 0,
    predictedStockoutAt: "2026-12-08T08:00:00.000Z", // +48h
    deliverySafetyBufferMinutes: 120, // deadline = +46h
    minRemainingShelfLifeDays: 30,
    urgencyTier: "HIGH",
    emergencyPriorityScore: 0.75,
    deadlineMandatory: true,
    asOfFacilityDate: AS_OF_DATE,
    ...overrides,
  };
}

function makeDonor(
  overrides: Partial<CandidateDonorInput> = {},
): CandidateDonorInput {
  const facility =
    overrides.facility ??
    makeFacility({
      id: "00000000-0000-4000-8000-000000000102",
      code: "FAC-DON-1",
      name: "Central Regional Depot",
      latitude: 26.85,
      longitude: 75.82,
    });
  return {
    facility,
    medicine: AMBIENT_MED,
    batches: [
      makeBatch({
        id: `${facility.id.slice(0, -3)}${Number(facility.id.slice(-3)) + 200}`,
        facilityId: facility.id,
      }),
    ],
    safetyStockQuantity: 60,
    donorReviewPeriodDays: 7,
    averageDailyUsage: 10, // 7d demand = 70 -> min projected = 300 - 70 = 230 -> surplus = 170
    demandDataQuality: "SUFFICIENT",
    confirmedInbound: [],
    existingReservations: [],
    asOfFacilityDate: AS_OF_DATE,
    route: makeRoute({ originFacilityId: facility.id }),
    transportProfile: makeTransportProfile(),
    ...overrides,
  };
}

describe("Phase 3D — Donor Eligibility and Redistribution Ranking", () => {
  describe("1. Multiple donors & transparent weighted ranking", () => {
    it("ranks multiple feasible donors transparently with explicit per-factor breakdowns and weights", () => {
      const recipient = makeRecipient();

      const fastCloseDonor = makeDonor({
        facility: makeFacility({
          id: "00000000-0000-4000-8000-000000000111",
          code: "DON-FAST",
          name: "Nearby City Hospital",
          latitude: 26.92,
          longitude: 75.8,
        }),
        batches: [
          makeBatch({
            id: "00000000-0000-4000-8000-000000000311",
            facilityId: "00000000-0000-4000-8000-000000000111",
            physicalQuantity: 400,
            expiryDate: "2027-02-15", // sooner compliant expiry -> better expirySuitability
          }),
        ],
        route: makeRoute({
          originFacilityId: "00000000-0000-4000-8000-000000000111",
          roadDistanceKm: 18,
          travelDurationMinutes: 35,
        }),
        transportProfile: makeTransportProfile({
          fixedVehicleMinor: 100_000,
          ratePerKmMinor: 1_500,
        }),
      });

      const slowerFartherDonor = makeDonor({
        facility: makeFacility({
          id: "00000000-0000-4000-8000-000000000112",
          code: "DON-FAR",
          name: "Distant Regional Hub",
          latitude: 27.5,
          longitude: 76.1,
        }),
        batches: [
          makeBatch({
            id: "00000000-0000-4000-8000-000000000312",
            facilityId: "00000000-0000-4000-8000-000000000112",
            physicalQuantity: 250,
            expiryDate: "2028-01-01",
          }),
        ],
        route: makeRoute({
          originFacilityId: "00000000-0000-4000-8000-000000000112",
          roadDistanceKm: 140,
          travelDurationMinutes: 210,
        }),
        transportProfile: makeTransportProfile({
          fixedVehicleMinor: 250_000,
          ratePerKmMinor: 2_500,
        }),
      });

      const result = evaluateRedistributionForRecipient({
        asOf: SCENARIO_AS_OF,
        recipient,
        candidateDonors: [slowerFartherDonor, fastCloseDonor],
      });

      expect(result.feasibilityStatus).toBe("FEASIBLE");
      expect(result.eligibleDonors).toHaveLength(2);
      expect(result.rejectedDonors).toHaveLength(0);
      expect(result.rankingWeightsUsed).toEqual(DEFAULT_RANKING_WEIGHTS);

      const winner = result.eligibleDonors[0];
      const runnerUp = result.eligibleDonors[1];

      expect(winner.donorFacilityCode).toBe("DON-FAST");
      expect(winner.rankPosition).toBe(1);
      expect(runnerUp.donorFacilityCode).toBe("DON-FAR");
      expect(runnerUp.rankPosition).toBe(2);
      expect(winner.rankScore!).toBeGreaterThan(runnerUp.rankScore!);

      // Verify transparent per-factor breakdown (no opaque single score)
      expect(winner.rankingCompleteness).toBe("COMPLETE");
      expect(winner.rankingFactors).toHaveLength(6);
      const sumContributions = winner.rankingFactors.reduce(
        (acc, f) => acc + f.weightedContribution,
        0,
      );
      expect(Math.abs(sumContributions - winner.rankScore!)).toBeLessThan(
        0.002,
      );
      expect(winner.explanationCodes).toContain("DONOR_ELIGIBLE");
    });

    it("splits transferable quantity across multiple donor batches in strict FEFO order", () => {
      const recipient = makeRecipient({
        currentUsableStock: 10,
        targetStockQuantity: 110, // need >= 100
      });

      const donor = makeDonor({
        batches: [
          makeBatch({
            id: "00000000-0000-4000-8000-000000000322",
            batchNumber: "BN-LATER",
            expiryDate: "2027-08-01",
            physicalQuantity: 200,
          }),
          makeBatch({
            id: "00000000-0000-4000-8000-000000000321",
            batchNumber: "BN-EARLIER",
            expiryDate: "2027-02-01",
            physicalQuantity: 60,
          }),
        ],
        safetyStockQuantity: 50,
        averageDailyUsage: 5, // 7d = 35 -> min projected = 260 - 35 = 225 -> surplus = 175
      });

      const result = evaluateRedistributionForRecipient({
        asOf: SCENARIO_AS_OF,
        recipient,
        candidateDonors: [donor],
      });

      expect(result.eligibleDonors).toHaveLength(1);
      const allocs = result.eligibleDonors[0].batchAllocations;
      expect(allocs).toHaveLength(2);
      expect(allocs[0].batchNumber).toBe("BN-EARLIER");
      expect(allocs[0].allocatedQuantity).toBe(60);
      expect(allocs[1].batchNumber).toBe("BN-LATER");
      expect(allocs[1].allocatedQuantity).toBeGreaterThan(0);
      expect(allocs[0].allocatedQuantity + allocs[1].allocatedQuantity).toBe(
        result.eligibleDonors[0].transferQuantity,
      );
    });

    it("marks ranking INCOMPLETE when cost profile is missing rather than treating cost as 0", () => {
      const recipient = makeRecipient();
      const donorWithoutPricing = makeDonor({
        transportProfile: null,
      });

      const result = evaluateRedistributionForRecipient({
        asOf: SCENARIO_AS_OF,
        recipient,
        candidateDonors: [donorWithoutPricing],
      });

      expect(result.eligibleDonors).toHaveLength(1);
      const candidate = result.eligibleDonors[0];
      expect(candidate.cost.source).toBe("INCOMPLETE");
      expect(candidate.cost.totalCostMinor).toBeNull();
      expect(candidate.cost.costPerUnitMinor).toBeNull();
      expect(candidate.rankingCompleteness).toBe("INCOMPLETE");
      expect(candidate.explanationCodes).toContain("TRANSPORT_COST_INCOMPLETE");
      expect(candidate.explanationCodes).toContain(
        "RANKING_INCOMPLETE_MISSING_CRITERIA",
      );
    });
  });

  describe("2. Late delivery & hard constraints before weighted ranking", () => {
    it("NEVER allows a low-cost donor to win if it misses the delivery deadline", () => {
      // Recipient stocks out in 5 hours; safety buffer = 1 hour -> deadline in 4 hours (240 min).
      const recipient = makeRecipient({
        predictedStockoutAt: "2026-12-06T13:00:00.000Z", // +300 min
        deliverySafetyBufferMinutes: 60, // deadline = +240 min
      });

      // Very cheap donor, but total ETA = 30 + 20 + 240 + 20 = 310 min (> 240 min -> LATE!)
      const cheapLateDonor = makeDonor({
        facility: makeFacility({
          id: "00000000-0000-4000-8000-000000000121",
          code: "DON-CHEAP-LATE",
          name: "Ultra-Cheap Slow Depot",
        }),
        route: makeRoute({
          originFacilityId: "00000000-0000-4000-8000-000000000121",
          roadDistanceKm: 120,
          travelDurationMinutes: 240,
        }),
        transportProfile: makeTransportProfile({
          fixedVehicleMinor: 10_000, // dirt cheap
          ratePerKmMinor: 100,
          handlingCostMinor: 5_000,
        }),
      });

      // Expensive donor, but total ETA = 30 + 20 + 100 + 20 = 170 min (<= 240 min -> ON_TIME!)
      const expensiveOnTimeDonor = makeDonor({
        facility: makeFacility({
          id: "00000000-0000-4000-8000-000000000122",
          code: "DON-EXPENSIVE-ONTIME",
          name: "Express Medical Hub",
        }),
        route: makeRoute({
          originFacilityId: "00000000-0000-4000-8000-000000000122",
          roadDistanceKm: 60,
          travelDurationMinutes: 100,
        }),
        transportProfile: makeTransportProfile({
          fixedVehicleMinor: 900_000, // expensive
          ratePerKmMinor: 8_000,
          handlingCostMinor: 100_000,
        }),
      });

      const result = evaluateRedistributionForRecipient(
        {
          asOf: SCENARIO_AS_OF,
          recipient,
          candidateDonors: [cheapLateDonor, expensiveOnTimeDonor],
        },
        {
          // Even if cost is heavily weighted (0.80), hard deadline constraint MUST reject cheapLateDonor
          weights: {
            deadlineMargin: 0.04,
            eta: 0.04,
            costPerUnit: 0.8,
            roadDistance: 0.04,
            donorResidualStockSafety: 0.04,
            expirySuitability: 0.04,
          },
        },
      );

      expect(result.eligibleDonors).toHaveLength(1);
      expect(result.eligibleDonors[0].donorFacilityCode).toBe(
        "DON-EXPENSIVE-ONTIME",
      );
      expect(result.eligibleDonors[0].transport.feasibility).toBe("ON_TIME");

      expect(result.rejectedDonors).toHaveLength(1);
      expect(result.rejectedDonors[0].donorFacilityCode).toBe("DON-CHEAP-LATE");
      expect(result.rejectedDonors[0].transport.feasibility).toBe("LATE");
      expect(result.rejectedDonors[0].rejectionCodes).toContain(
        "DELIVERY_DEADLINE_MISSED",
      );
      expect(result.rejectedDonors[0].rankScore).toBeNull();
      expect(result.rejectedDonors[0].transferQuantity).toBe(0);
    });

    it("activates ALREADY_STOCKED_OUT rescue mode when recipient usable stock is 0 and ranks by minimum ETA", () => {
      const recipient = makeRecipient({
        currentUsableStock: 0,
        predictedStockoutAt: SCENARIO_AS_OF, // already out
        deliverySafetyBufferMinutes: 60,
      });

      const slowerCheaperDonor = makeDonor({
        facility: makeFacility({
          id: "00000000-0000-4000-8000-000000000123",
          code: "DON-SLOW-CHEAP",
        }),
        route: makeRoute({
          originFacilityId: "00000000-0000-4000-8000-000000000123",
          roadDistanceKm: 40,
          travelDurationMinutes: 150,
        }),
        transportProfile: makeTransportProfile({
          fixedVehicleMinor: 20_000,
          ratePerKmMinor: 500,
        }),
      });

      const fasterExpensiveDonor = makeDonor({
        facility: makeFacility({
          id: "00000000-0000-4000-8000-000000000124",
          code: "DON-FAST-RESCUE",
        }),
        route: makeRoute({
          originFacilityId: "00000000-0000-4000-8000-000000000124",
          roadDistanceKm: 55,
          travelDurationMinutes: 45,
        }),
        transportProfile: makeTransportProfile({
          fixedVehicleMinor: 600_000,
          ratePerKmMinor: 6_000,
        }),
      });

      const result = evaluateRedistributionForRecipient({
        asOf: SCENARIO_AS_OF,
        recipient,
        candidateDonors: [slowerCheaperDonor, fasterExpensiveDonor],
      });

      expect(result.alreadyStockedOut).toBe(true);
      expect(result.stockoutRescueMode).toBe(true);
      expect(result.explanationCodes).toContain("ALREADY_STOCKED_OUT");
      expect(result.explanationCodes).toContain("STOCKOUT_RESCUE_ETA_RANKING");
      // Neither donor is rejected solely as LATE; fastest ETA wins
      expect(result.eligibleDonors).toHaveLength(2);
      expect(result.eligibleDonors[0].donorFacilityCode).toBe(
        "DON-FAST-RESCUE",
      );
      expect(result.eligibleDonors[1].donorFacilityCode).toBe("DON-SLOW-CHEAP");
    });

    it("rejects donors with unavailable route/ETA as UNKNOWN feasibility", () => {
      const result = evaluateRedistributionForRecipient({
        asOf: SCENARIO_AS_OF,
        recipient: makeRecipient(),
        candidateDonors: [makeDonor({ route: null })],
      });

      expect(result.eligibleDonors).toHaveLength(0);
      expect(result.rejectedDonors).toHaveLength(1);
      expect(result.rejectedDonors[0].transport.feasibility).toBe("UNKNOWN");
      expect(result.rejectedDonors[0].rejectionCodes).toContain(
        "TRANSPORT_ROUTE_UNAVAILABLE",
      );
    });
  });

  describe("3. Insufficient surplus, safety stock protection & reservations", () => {
    it("rejects a donor sitting at exact safety stock", () => {
      const donor = makeDonor({
        batches: [makeBatch({ physicalQuantity: 60 })],
        safetyStockQuantity: 60,
        averageDailyUsage: 0,
      });

      const result = evaluateRedistributionForRecipient({
        asOf: SCENARIO_AS_OF,
        recipient: makeRecipient(),
        candidateDonors: [donor],
      });

      expect(result.eligibleDonors).toHaveLength(0);
      expect(result.rejectedDonors).toHaveLength(1);
      expect(result.rejectedDonors[0].rejectionCodes).toContain(
        "DONOR_SAFETY_STOCK_BREACH",
      );
      expect(result.rejectedDonors[0].transferQuantity).toBe(0);
    });

    it("protects donor safety stock over the 7-day donor review horizon (never recommends stock that breaches safety stock)", () => {
      // Donor has 150 usable, safetyStock = 60, ADU = 15/day -> over 7 days consumes 105 -> min projected = 45 < 60!
      // Even though current usable (150) > safetyStock (60), transferring would breach safety stock within review horizon.
      const donor = makeDonor({
        batches: [makeBatch({ physicalQuantity: 150 })],
        safetyStockQuantity: 60,
        donorReviewPeriodDays: 7,
        averageDailyUsage: 15,
        demandDataQuality: "SUFFICIENT",
      });

      const result = evaluateRedistributionForRecipient({
        asOf: SCENARIO_AS_OF,
        recipient: makeRecipient(),
        candidateDonors: [donor],
      });

      expect(result.eligibleDonors).toHaveLength(0);
      expect(result.rejectedDonors[0].rejectionCodes).toContain(
        "DONOR_SAFETY_STOCK_BREACH",
      );
      expect(
        result.rejectedDonors[0].donorInventory
          ?.minProjectedDonorStockOverHorizon,
      ).toBe(45);
      expect(
        result.rejectedDonors[0].donorInventory?.donorSurplusQuantity,
      ).toBe(0);
    });

    it("falls back to usable - safetyStock with DONOR_DEMAND_DATA_LIMITED when donor demand is INSUFFICIENT", () => {
      const donor = makeDonor({
        batches: [makeBatch({ physicalQuantity: 110 })],
        safetyStockQuantity: 60,
        averageDailyUsage: null,
        demandDataQuality: "INSUFFICIENT",
      });

      const result = evaluateRedistributionForRecipient({
        asOf: SCENARIO_AS_OF,
        recipient: makeRecipient({ targetStockQuantity: 200 }),
        candidateDonors: [donor],
      });

      expect(result.eligibleDonors).toHaveLength(1);
      expect(result.eligibleDonors[0].transferQuantity).toBe(50); // 110 - 60
      expect(
        result.eligibleDonors[0].donorInventory?.usedInsufficientDemandFallback,
      ).toBe(true);
      expect(result.eligibleDonors[0].explanationCodes).toContain(
        "DONOR_DEMAND_DATA_LIMITED",
      );
      expect(result.feasibilityStatus).toBe("PARTIAL_COVERAGE");
    });

    it("accounts for existing committed reservations and rejects oversubscribed donors", () => {
      const donorFacility = makeFacility({
        id: "00000000-0000-4000-8000-000000000131",
        code: "DON-RES",
      });

      const donorWithPartialReservation = makeDonor({
        facility: donorFacility,
        batches: [
          makeBatch({
            id: "00000000-0000-4000-8000-000000000331",
            facilityId: donorFacility.id,
            physicalQuantity: 200,
          }),
        ],
        safetyStockQuantity: 50,
        averageDailyUsage: 5, // 7d = 35
        existingReservations: [
          {
            transferId: "tr-existing-1",
            donorFacilityId: donorFacility.id,
            medicineId: AMBIENT_MED.id,
            donorBatchId: "00000000-0000-4000-8000-000000000331",
            reservedQuantity: 80, // remaining usable = 120; after 7d (35) = 85; surplus above 50 = 35
            status: "RESERVED",
            expiresAt: "2026-12-08T00:00:00.000Z",
          },
          {
            transferId: "tr-proposed-ignored",
            donorFacilityId: donorFacility.id,
            medicineId: AMBIENT_MED.id,
            reservedQuantity: 50,
            status: "PROPOSED", // not committed -> ignored
          },
        ],
      });

      const res1 = evaluateRedistributionForRecipient({
        asOf: SCENARIO_AS_OF,
        recipient: makeRecipient({ targetStockQuantity: 200 }),
        candidateDonors: [donorWithPartialReservation],
      });

      expect(res1.eligibleDonors).toHaveLength(1);
      expect(res1.eligibleDonors[0].transferQuantity).toBe(35);
      expect(res1.eligibleDonors[0].explanationCodes).toContain(
        "ACCOUNTED_FOR_EXISTING_RESERVATIONS",
      );

      // Now test oversubscription
      const oversubscribedDonor = makeDonor({
        facility: donorFacility,
        batches: [
          makeBatch({
            id: "00000000-0000-4000-8000-000000000331",
            facilityId: donorFacility.id,
            physicalQuantity: 100,
          }),
        ],
        existingReservations: [
          {
            transferId: "tr-over-1",
            donorFacilityId: donorFacility.id,
            medicineId: AMBIENT_MED.id,
            donorBatchId: "00000000-0000-4000-8000-000000000331",
            reservedQuantity: 120,
            status: "RESERVED",
          },
        ],
      });

      const res2 = evaluateRedistributionForRecipient({
        asOf: SCENARIO_AS_OF,
        recipient: makeRecipient(),
        candidateDonors: [oversubscribedDonor],
      });

      expect(res2.eligibleDonors).toHaveLength(0);
      expect(res2.rejectedDonors[0].rejectionCodes).toContain(
        "CONFLICTING_RESERVATION_OVERSUBSCRIPTION",
      );
    });
  });

  describe("4. Expired batches, batch quality & shelf-life policy", () => {
    it("rejects donors when all batches are expired as of facility date", () => {
      const donor = makeDonor({
        batches: [
          makeBatch({
            id: "00000000-0000-4000-8000-000000000341",
            batchNumber: "BN-EXP-1",
            expiryDate: "2026-12-05", // yesterday (< 2026-12-06)
            physicalQuantity: 400,
          }),
        ],
      });

      const result = evaluateRedistributionForRecipient({
        asOf: SCENARIO_AS_OF,
        recipient: makeRecipient(),
        candidateDonors: [donor],
      });

      expect(result.eligibleDonors).toHaveLength(0);
      expect(result.rejectedDonors[0].rejectionCodes).toContain(
        "ALL_BATCHES_EXPIRED",
      );
      expect(result.rejectedDonors[0].excludedBatches[0].reasonCode).toBe(
        "BATCH_EXPIRED_EXCLUDED",
      );
    });

    it("excludes expired and quarantined/unreleased batches while allocating from valid released batches", () => {
      const donor = makeDonor({
        batches: [
          makeBatch({
            id: "00000000-0000-4000-8000-000000000342",
            batchNumber: "BN-EXPIRED",
            expiryDate: "2026-11-30",
            physicalQuantity: 200,
          }),
          makeBatch({
            id: "00000000-0000-4000-8000-000000000343",
            batchNumber: "BN-QUARANTINE",
            expiryDate: "2027-05-01",
            qualityStatus: "QUARANTINED",
            physicalQuantity: 200,
          }),
          makeBatch({
            id: "00000000-0000-4000-8000-000000000344",
            batchNumber: "BN-GOOD",
            expiryDate: "2027-06-01",
            qualityStatus: "RELEASED",
            physicalQuantity: 250,
          }),
        ],
        safetyStockQuantity: 50,
        averageDailyUsage: 10, // 7d = 70 -> min projected = 180 -> surplus = 130
      });

      const result = evaluateRedistributionForRecipient({
        asOf: SCENARIO_AS_OF,
        recipient: makeRecipient(),
        candidateDonors: [donor],
      });

      expect(result.eligibleDonors).toHaveLength(1);
      expect(result.eligibleDonors[0].batchAllocations).toHaveLength(1);
      expect(result.eligibleDonors[0].batchAllocations[0].batchNumber).toBe(
        "BN-GOOD",
      );
      expect(result.eligibleDonors[0].excludedBatches).toHaveLength(2);
    });

    it("rejects batches that fail recipient minimum remaining shelf life at arrival", () => {
      const donor = makeDonor({
        batches: [
          makeBatch({
            id: "00000000-0000-4000-8000-000000000345",
            batchNumber: "BN-SHORT-LIFE",
            expiryDate: "2026-12-20", // 14d from 2026-12-06, < 30d minRemainingShelfLifeDays
            physicalQuantity: 300,
          }),
        ],
      });

      const result = evaluateRedistributionForRecipient({
        asOf: SCENARIO_AS_OF,
        recipient: makeRecipient({ minRemainingShelfLifeDays: 30 }),
        candidateDonors: [donor],
      });

      expect(result.eligibleDonors).toHaveLength(0);
      expect(result.rejectedDonors[0].rejectionCodes).toContain(
        "INSUFFICIENT_POST_DELIVERY_SHELF_LIFE",
      );
    });

    it("emits SHELF_LIFE_POLICY_MISSING and requiresHumanReview when minRemainingShelfLifeDays is null", () => {
      const result = evaluateRedistributionForRecipient({
        asOf: SCENARIO_AS_OF,
        recipient: makeRecipient({ minRemainingShelfLifeDays: null }),
        candidateDonors: [makeDonor()],
      });

      expect(result.eligibleDonors).toHaveLength(1);
      expect(result.requiresHumanReview).toBe(true);
      expect(result.feasibilityStatus).toBe("REQUIRES_HUMAN_REVIEW");
      expect(result.eligibleDonors[0].feasibilityStatus).toBe(
        "ELIGIBLE_REQUIRES_HUMAN_REVIEW",
      );
      expect(result.explanationCodes).toContain("SHELF_LIFE_POLICY_MISSING");
    });
  });

  describe("5. Cold-chain incompatibility, transit limits & vehicle capacity", () => {
    it("rejects donors when transport lacks cold-chain support for a cold-chain medicine", () => {
      const recipient = makeRecipient({
        medicine: COLD_CHAIN_MED,
        facility: makeFacility({
          storageCapabilities: ["AMBIENT", "REFRIGERATED_2_8C"],
        }),
      });

      const ambientTransportDonor = makeDonor({
        medicine: COLD_CHAIN_MED,
        batches: [makeBatch({ medicineId: COLD_CHAIN_MED.id })],
        transportProfile: makeTransportProfile({
          supportsColdChain: false,
          supportedStorageCapabilities: ["AMBIENT"],
        }),
      });

      const result = evaluateRedistributionForRecipient({
        asOf: SCENARIO_AS_OF,
        recipient,
        candidateDonors: [ambientTransportDonor],
      });

      expect(result.eligibleDonors).toHaveLength(0);
      expect(result.rejectedDonors[0].rejectionCodes).toContain(
        "COLD_CHAIN_INCOMPATIBLE",
      );
    });

    it("rejects donors when cold-chain transit duration exceeds maxColdChainTransitMinutes", () => {
      const recipient = makeRecipient({
        medicine: COLD_CHAIN_MED, // maxColdChainTransitMinutes = 240
      });

      const longTransitDonor = makeDonor({
        medicine: COLD_CHAIN_MED,
        batches: [makeBatch({ medicineId: COLD_CHAIN_MED.id })],
        route: makeRoute({
          roadDistanceKm: 220,
          travelDurationMinutes: 300, // exceeds 240 min cold-chain limit
        }),
        transportProfile: makeTransportProfile({
          supportsColdChain: true,
          supportedStorageCapabilities: ["AMBIENT", "REFRIGERATED_2_8C"],
          maxColdChainTransitMinutes: 240,
        }),
      });

      const result = evaluateRedistributionForRecipient({
        asOf: SCENARIO_AS_OF,
        recipient,
        candidateDonors: [longTransitDonor],
      });

      expect(result.eligibleDonors).toHaveLength(0);
      expect(result.rejectedDonors[0].rejectionCodes).toContain(
        "COLD_CHAIN_MAX_TRANSIT_EXCEEDED",
      );
    });

    it("rejects transfer when recipient facility lacks cold-chain storage capability", () => {
      const recipient = makeRecipient({
        medicine: COLD_CHAIN_MED,
        facility: makeFacility({
          storageCapabilities: ["AMBIENT"], // no REFRIGERATED_2_8C
        }),
      });

      const coldChainDonor = makeDonor({
        medicine: COLD_CHAIN_MED,
        batches: [makeBatch({ medicineId: COLD_CHAIN_MED.id })],
        transportProfile: makeTransportProfile({
          supportsColdChain: true,
          supportedStorageCapabilities: ["AMBIENT", "REFRIGERATED_2_8C"],
          maxColdChainTransitMinutes: 240,
        }),
      });

      const result = evaluateRedistributionForRecipient({
        asOf: SCENARIO_AS_OF,
        recipient,
        candidateDonors: [coldChainDonor],
      });

      expect(result.eligibleDonors).toHaveLength(0);
      expect(result.rejectedDonors[0].rejectionCodes).toContain(
        "COLD_CHAIN_INCOMPATIBLE",
      );
    });

    it("applies cold-chain surcharge automatically and caps quantity by vehicle capacity without rejecting", () => {
      const recipient = makeRecipient({
        medicine: COLD_CHAIN_MED,
        currentUsableStock: 10,
        targetStockQuantity: 150, // need ~140
      });

      const coldChainSmallVan = makeDonor({
        medicine: COLD_CHAIN_MED,
        batches: [
          makeBatch({
            medicineId: COLD_CHAIN_MED.id,
            physicalQuantity: 400,
          }),
        ],
        transportProfile: makeTransportProfile({
          supportsColdChain: true,
          supportedStorageCapabilities: ["AMBIENT", "REFRIGERATED_2_8C"],
          maxColdChainTransitMinutes: 240,
          coldChainCostMinor: 80_000,
          maxUnitsPerTrip: 60,
        }),
      });

      const result = evaluateRedistributionForRecipient({
        asOf: SCENARIO_AS_OF,
        recipient,
        candidateDonors: [coldChainSmallVan],
      });

      expect(result.eligibleDonors).toHaveLength(1);
      const candidate = result.eligibleDonors[0];
      expect(candidate.transferQuantity).toBe(60);
      expect(candidate.cappedByVehicleCapacity).toBe(true);
      expect(candidate.explanationCodes).toContain(
        "CAPPED_BY_VEHICLE_CAPACITY",
      );
      expect(candidate.cost.coldChainCostMinor).toBe(80_000);
      expect(candidate.cost.costPerUnitMinor).toBe(
        Math.round(candidate.cost.totalCostMinor! / 60),
      );
    });
  });

  describe("6. Medicine identity, strength, dosage form & facility rules", () => {
    it("rejects mismatched medicine identity, strength, dosage form, and self-transfer", () => {
      const recipient = makeRecipient();

      const selfDonor = makeDonor({ facility: recipient.facility });
      const wrongStrengthDonor = makeDonor({
        facility: makeFacility({
          id: "00000000-0000-4000-8000-000000000141",
          code: "DON-STR",
        }),
        medicine: { ...AMBIENT_MED, strength: "500 mg" },
      });
      const wrongDosageDonor = makeDonor({
        facility: makeFacility({
          id: "00000000-0000-4000-8000-000000000142",
          code: "DON-FORM",
        }),
        medicine: { ...AMBIENT_MED, dosageForm: "TABLET" },
      });
      const wrongMedDonor = makeDonor({
        facility: makeFacility({
          id: "00000000-0000-4000-8000-000000000143",
          code: "DON-MED",
        }),
        medicine: COLD_CHAIN_MED,
      });

      const result = evaluateRedistributionForRecipient({
        asOf: SCENARIO_AS_OF,
        recipient,
        candidateDonors: [
          selfDonor,
          wrongStrengthDonor,
          wrongDosageDonor,
          wrongMedDonor,
        ],
      });

      expect(result.eligibleDonors).toHaveLength(0);
      expect(result.rejectedDonors).toHaveLength(4);

      const byCode = new Map(
        result.rejectedDonors.map((d) => [
          d.donorFacilityCode,
          d.rejectionCodes,
        ]),
      );
      expect(byCode.get(recipient.facility.code)).toContain(
        "DONOR_EQUALS_RECIPIENT",
      );
      expect(byCode.get("DON-STR")).toContain("STRENGTH_MISMATCH");
      expect(byCode.get("DON-FORM")).toContain("DOSAGE_FORM_MISMATCH");
      expect(byCode.get("DON-MED")).toContain("MEDICINE_IDENTITY_MISMATCH");
    });
  });

  describe("7. Multiple recipients competing for shared donor stock", () => {
    it("prioritizes CRITICAL_IMMINENT recipient over MODERATE recipient and prevents donor oversubscription", () => {
      const sharedDonorFacility = makeFacility({
        id: "00000000-0000-4000-8000-000000000150",
        code: "DON-SHARED",
        name: "Shared State Warehouse",
      });
      const sharedBatchId = "00000000-0000-4000-8000-000000000350";

      // Shared donor has 210 usable, safetyStock 50, ADU 10 (7d = 70) -> total surplus = 210 - 70 - 50 = 90 units.
      const sharedDonor = makeDonor({
        facility: sharedDonorFacility,
        batches: [
          makeBatch({
            id: sharedBatchId,
            facilityId: sharedDonorFacility.id,
            physicalQuantity: 210,
          }),
        ],
        safetyStockQuantity: 50,
        donorReviewPeriodDays: 7,
        averageDailyUsage: 10,
      });

      const moderateRecipient = makeRecipient({
        facility: makeFacility({
          id: "00000000-0000-4000-8000-000000000151",
          code: "REC-MOD",
        }),
        currentUsableStock: 40,
        targetStockQuantity: 100, // need ~60
        urgencyTier: "MODERATE",
        emergencyPriorityScore: 0.4,
      });

      const criticalRecipient = makeRecipient({
        facility: makeFacility({
          id: "00000000-0000-4000-8000-000000000152",
          code: "REC-CRIT",
        }),
        currentUsableStock: 10,
        targetStockQuantity: 80, // need ~70
        urgencyTier: "CRITICAL_IMMINENT",
        emergencyPriorityScore: 0.92,
      });

      const multiResult = evaluateMultiRecipientRedistribution({
        asOf: SCENARIO_AS_OF,
        // Intentionally pass MODERATE first to verify urgency-tier sorting
        recipients: [moderateRecipient, criticalRecipient],
        donorPool: [sharedDonor],
        routeMatrix: {
          [`${sharedDonorFacility.id}->${criticalRecipient.facility.id}`]:
            makeRoute({
              originFacilityId: sharedDonorFacility.id,
              destinationFacilityId: criticalRecipient.facility.id,
              roadDistanceKm: 30,
              travelDurationMinutes: 60,
            }),
          [`${sharedDonorFacility.id}->${moderateRecipient.facility.id}`]:
            makeRoute({
              originFacilityId: sharedDonorFacility.id,
              destinationFacilityId: moderateRecipient.facility.id,
              roadDistanceKm: 40,
              travelDurationMinutes: 80,
            }),
        },
      });

      expect(multiResult.assignments).toHaveLength(2);
      // Critical recipient is allocated first
      expect(multiResult.assignments[0].recipientFacilityId).toBe(
        criticalRecipient.facility.id,
      );
      expect(multiResult.assignments[0].urgencyTier).toBe("CRITICAL_IMMINENT");
      expect(multiResult.assignments[0].allocatedTransferQuantity).toBe(71);

      // Moderate recipient receives ONLY the remaining donor surplus (90 - 71 = 19), preserving safety stock
      expect(multiResult.assignments[1].recipientFacilityId).toBe(
        moderateRecipient.facility.id,
      );
      expect(multiResult.assignments[1].allocatedTransferQuantity).toBe(19);
      expect(
        multiResult.assignments[1].remainingUnmetNeedQuantity,
      ).toBeGreaterThan(0);

      // Total allocated across both recipients never exceeds 90 (donor safety stock 50 + 7d demand 70 = 120 protected)
      const totalAllocated =
        multiResult.assignments[0].allocatedTransferQuantity +
        multiResult.assignments[1].allocatedTransferQuantity;
      expect(totalAllocated).toBe(90);
      expect(multiResult.remainingDonorBatchUsable[sharedBatchId]).toBe(120);
      expect(multiResult.explanationCodes).toContain(
        "MULTI_RECIPIENT_CONTENTION_ADJUSTED",
      );
    });
  });

  describe("8. Config validation & Haversine guardrails", () => {
    it("throws RedistributionConfigValidationError when weights do not sum to 1", () => {
      expect(() =>
        createRedistributionConfig({
          weights: { deadlineMargin: 0.9 },
        }),
      ).toThrow(RedistributionConfigValidationError);
    });

    it("computes accurate Haversine distance and rejects invalid coordinates", () => {
      const dist = calculateHaversineDistanceKm(
        { latitude: 26.9124, longitude: 75.7873 },
        { latitude: 28.6139, longitude: 77.209 },
      );
      expect(dist).not.toBeNull();
      expect(dist!).toBeGreaterThan(230);
      expect(dist!).toBeLessThan(245);

      expect(() =>
        calculateHaversineDistanceKm(
          { latitude: 95, longitude: 75 },
          { latitude: 28, longitude: 77 },
        ),
      ).toThrow();
    });
  });
});
