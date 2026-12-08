import {
  DEMO_CURRENCY,
  SCENARIO_AS_OF,
  SYNTHETIC_LABEL,
  seedUuid,
} from "../../scripts/seed/index";

export type ExpectedBatchAllocation = {
  batchNumber: string;
  quantity: number;
  expiryDate: string;
  remainingShelfLifeDaysAtArrival: number;
};

export type ExpectedCost = {
  currency: string;
  fixedVehicleMinor: number;
  distanceCostMinor: number;
  handlingCostMinor: number;
  specialHandlingMinor: number;
  coldChainCostMinor: number;
  totalCostMinor: number;
  costPerUnitMinor: number | null;
  source: "CONFIGURED_SIMULATION";
};

export type ExpectedDonorEvaluation = {
  donorCode: string;
  donorFacilityId: string;
  feasible: boolean;
  rejectionCodes: string[];
  reasonCodes: string[];
  donorSurplus: number;
  transferableQuantity: number;
  batchAllocations: ExpectedBatchAllocation[];
  straightLineDistanceKm: number;
  roadDistanceKm: number;
  travelMinutes: number;
  totalEtaMinutes: number;
  expectedArrivalAt: string;
  deliveryDeadlineAt: string | null;
  deadlineMarginMinutes: number | null;
  feasibility: "ON_TIME" | "LATE" | "UNKNOWN";
  costEstimate: ExpectedCost;
};

export type ScenarioFixture = {
  id: string;
  title: string;
  scenarioAsOf: string;
  syntheticLabel: string;
  recipientCode: string;
  recipientFacilityId: string;
  medicineCode: string;
  medicineId: string;
  expected: {
    usableAvailableQuantity: number;
    confirmedInboundQuantity: number;
    averageDailyUsage: number;
    daysOfSupply: number | null;
    safetyStockBreachAt: string | null;
    projectedStockoutAt: string | null;
    recipientNeedAtArrival: number;
    urgencyTier: string;
    donorEvaluations: ExpectedDonorEvaluation[];
    expiryExposure?: Array<{
      facilityCode: string;
      batchNumber: string;
      expiryDate: string;
      usableQuantity: number;
      projectedConsumedBeforeExpiry: number;
      potentiallyUnused: number;
    }>;
    simulationComparison?: {
      preSurgeAdu: number;
      preSurgeDaysOfSupply: number;
      surgeAdu: number;
      surgeDaysOfSupply: number;
      demandSurgeRatio: number;
      whatIfMultiplier: number;
      whatIfAdu: number;
      whatIfDaysOfSupply: number;
      whatIfRecipientNeed: number;
    };
  };
};

export const FLAGSHIP_DEMO_SCENARIO: ScenarioFixture = {
  id: "SCN-FLAGSHIP-DEMO",
  title: "Flagship Three-Facility Medicine X Redistribution Demo",
  scenarioAsOf: SCENARIO_AS_OF,
  syntheticLabel: SYNTHETIC_LABEL,
  recipientCode: "DEMO-A",
  recipientFacilityId: seedUuid("facility:DEMO-A"),
  medicineCode: "DEMO-X",
  medicineId: seedUuid("medicine:DEMO-X"),
  expected: {
    usableAvailableQuantity: 20,
    confirmedInboundQuantity: 0,
    averageDailyUsage: 5,
    daysOfSupply: 4,
    safetyStockBreachAt: "2026-12-09T00:00:00.000Z",
    projectedStockoutAt: "2026-12-10T00:00:00.000Z",
    recipientNeedAtArrival: 25,
    urgencyTier: "HIGH",
    donorEvaluations: [
      {
        donorCode: "DEMO-B",
        donorFacilityId: seedUuid("facility:DEMO-B"),
        feasible: true,
        rejectionCodes: [],
        reasonCodes: [],
        donorSurplus: 43,
        transferableQuantity: 25,
        batchAllocations: [
          {
            batchNumber: "DEMO-1-0",
            quantity: 25,
            expiryDate: "2026-12-16",
            remainingShelfLifeDaysAtArrival: 11,
          },
        ],
        straightLineDistanceKm: 3.213,
        roadDistanceKm: 4.5,
        travelMinutes: 14,
        totalEtaMinutes: 74,
        expectedArrivalAt: "2026-12-06T01:14:00.000Z",
        deliveryDeadlineAt: "2026-12-09T23:00:00.000Z",
        deadlineMarginMinutes: 5626,
        feasibility: "ON_TIME",
        costEstimate: {
          currency: DEMO_CURRENCY,
          fixedVehicleMinor: 15000,
          distanceCostMinor: 8100,
          handlingCostMinor: 5000,
          specialHandlingMinor: 0,
          coldChainCostMinor: 0,
          totalCostMinor: 28100,
          costPerUnitMinor: 1124,
          source: "CONFIGURED_SIMULATION",
        },
      },
      {
        donorCode: "DEMO-C",
        donorFacilityId: seedUuid("facility:DEMO-C"),
        feasible: true,
        rejectionCodes: [],
        reasonCodes: [],
        donorSurplus: 13,
        transferableQuantity: 13,
        batchAllocations: [
          {
            batchNumber: "DEMO-2-0",
            quantity: 13,
            expiryDate: "2026-12-16",
            remainingShelfLifeDaysAtArrival: 11,
          },
        ],
        straightLineDistanceKm: 3.976,
        roadDistanceKm: 5.6,
        travelMinutes: 18,
        totalEtaMinutes: 78,
        expectedArrivalAt: "2026-12-06T01:18:00.000Z",
        deliveryDeadlineAt: "2026-12-09T23:00:00.000Z",
        deadlineMarginMinutes: 5622,
        feasibility: "ON_TIME",
        costEstimate: {
          currency: DEMO_CURRENCY,
          fixedVehicleMinor: 15000,
          distanceCostMinor: 10080,
          handlingCostMinor: 5000,
          specialHandlingMinor: 0,
          coldChainCostMinor: 0,
          totalCostMinor: 30080,
          costPerUnitMinor: 2314,
          source: "CONFIGURED_SIMULATION",
        },
      },
    ],
  },
};

export const SCENARIO_1_IMMINENT_STOCKOUT: ScenarioFixture = {
  id: "SCN-01-IMMINENT-STOCKOUT",
  title: "Scenario 1 — Imminent Stockout (Expired Batch Excluded, Draft PO Excluded)",
  scenarioAsOf: SCENARIO_AS_OF,
  syntheticLabel: SYNTHETIC_LABEL,
  recipientCode: "DEMO-A",
  recipientFacilityId: seedUuid("facility:DEMO-A"),
  medicineCode: "SYN-MED-02",
  medicineId: seedUuid("medicine:SYN-MED-02"),
  expected: {
    usableAvailableQuantity: 12,
    confirmedInboundQuantity: 0,
    averageDailyUsage: 8,
    daysOfSupply: 1.5,
    safetyStockBreachAt: "2026-12-06T00:00:00.000Z",
    projectedStockoutAt: "2026-12-08T00:00:00.000Z",
    recipientNeedAtArrival: 68,
    urgencyTier: "CRITICAL_IMMINENT",
    donorEvaluations: [
      {
        donorCode: "DEMO-D",
        donorFacilityId: seedUuid("facility:DEMO-D"),
        feasible: true,
        rejectionCodes: [],
        reasonCodes: [],
        donorSurplus: 112,
        transferableQuantity: 68,
        batchAllocations: [
          {
            batchNumber: "B-D-M02-01",
            quantity: 68,
            expiryDate: "2027-02-04",
            remainingShelfLifeDaysAtArrival: 61,
          },
        ],
        straightLineDistanceKm: 11.178,
        roadDistanceKm: 15.2,
        travelMinutes: 35,
        totalEtaMinutes: 105,
        expectedArrivalAt: "2026-12-06T01:45:00.000Z",
        deliveryDeadlineAt: "2026-12-07T22:00:00.000Z",
        deadlineMarginMinutes: 2655,
        feasibility: "ON_TIME",
        costEstimate: {
          currency: DEMO_CURRENCY,
          fixedVehicleMinor: 15000,
          distanceCostMinor: 27360,
          handlingCostMinor: 5000,
          specialHandlingMinor: 0,
          coldChainCostMinor: 0,
          totalCostMinor: 47360,
          costPerUnitMinor: 696,
          source: "CONFIGURED_SIMULATION",
        },
      },
    ],
  },
};

export const SCENARIO_2_DONOR_SAFE_SURPLUS: ScenarioFixture = {
  id: "SCN-02-DONOR-SAFE-SURPLUS",
  title: "Scenario 2 — Donor With Safe Surplus Protecting Reservation & Safety Stock",
  scenarioAsOf: SCENARIO_AS_OF,
  syntheticLabel: SYNTHETIC_LABEL,
  recipientCode: "DEMO-A",
  recipientFacilityId: seedUuid("facility:DEMO-A"),
  medicineCode: "SYN-MED-02",
  medicineId: seedUuid("medicine:SYN-MED-02"),
  expected: SCENARIO_1_IMMINENT_STOCKOUT.expected,
};

export const SCENARIO_3_APPROACHING_EXPIRY: ScenarioFixture = {
  id: "SCN-03-APPROACHING-EXPIRY",
  title: "Scenario 3 — Batch Approaching Expiry (FEFO Rescue vs Shelf-Life Rejection)",
  scenarioAsOf: SCENARIO_AS_OF,
  syntheticLabel: SYNTHETIC_LABEL,
  recipientCode: "DEMO-F",
  recipientFacilityId: seedUuid("facility:DEMO-F"),
  medicineCode: "SYN-MED-03",
  medicineId: seedUuid("medicine:SYN-MED-03"),
  expected: {
    usableAvailableQuantity: 15,
    confirmedInboundQuantity: 0,
    averageDailyUsage: 5,
    daysOfSupply: 3,
    safetyStockBreachAt: "2026-12-07T00:00:00.000Z",
    projectedStockoutAt: "2026-12-09T00:00:00.000Z",
    recipientNeedAtArrival: 35,
    urgencyTier: "HIGH",
    expiryExposure: [
      {
        facilityCode: "DEMO-E",
        batchNumber: "B-E-M03-01",
        expiryDate: "2026-12-18",
        usableQuantity: 90,
        projectedConsumedBeforeExpiry: 26,
        potentiallyUnused: 64,
      },
    ],
    donorEvaluations: [
      {
        donorCode: "DEMO-E",
        donorFacilityId: seedUuid("facility:DEMO-E"),
        feasible: true,
        rejectionCodes: [],
        reasonCodes: [],
        donorSurplus: 166,
        transferableQuantity: 35,
        batchAllocations: [
          {
            batchNumber: "B-E-M03-01",
            quantity: 35,
            expiryDate: "2026-12-18",
            remainingShelfLifeDaysAtArrival: 13,
          },
        ],
        straightLineDistanceKm: 6.503,
        roadDistanceKm: 9.1,
        travelMinutes: 25,
        totalEtaMinutes: 85,
        expectedArrivalAt: "2026-12-06T01:25:00.000Z",
        deliveryDeadlineAt: "2026-12-08T22:30:00.000Z",
        deadlineMarginMinutes: 4145,
        feasibility: "ON_TIME",
        costEstimate: {
          currency: DEMO_CURRENCY,
          fixedVehicleMinor: 15000,
          distanceCostMinor: 16380,
          handlingCostMinor: 5000,
          specialHandlingMinor: 0,
          coldChainCostMinor: 0,
          totalCostMinor: 36380,
          costPerUnitMinor: 1039,
          source: "CONFIGURED_SIMULATION",
        },
      },
      {
        donorCode: "DEMO-G",
        donorFacilityId: seedUuid("facility:DEMO-G"),
        feasible: false,
        rejectionCodes: ["INSUFFICIENT_SHELF_LIFE"],
        reasonCodes: [],
        donorSurplus: 23,
        transferableQuantity: 0,
        batchAllocations: [],
        straightLineDistanceKm: 16.779,
        roadDistanceKm: 23.4,
        travelMinutes: 52,
        totalEtaMinutes: 112,
        expectedArrivalAt: "2026-12-06T01:52:00.000Z",
        deliveryDeadlineAt: "2026-12-08T22:30:00.000Z",
        deadlineMarginMinutes: 4118,
        feasibility: "ON_TIME",
        costEstimate: {
          currency: DEMO_CURRENCY,
          fixedVehicleMinor: 15000,
          distanceCostMinor: 42120,
          handlingCostMinor: 5000,
          specialHandlingMinor: 0,
          coldChainCostMinor: 0,
          totalCostMinor: 62120,
          costPerUnitMinor: null,
          source: "CONFIGURED_SIMULATION",
        },
      },
    ],
  },
};

export const SCENARIO_4_SAFETY_STOCK_CONSTRAINED: ScenarioFixture = {
  id: "SCN-04-SAFETY-STOCK-CONSTRAINED",
  title: "Scenario 4 — Donor Stock Constrained by Safety Stock (Cold-Chain Insulin Glargine)",
  scenarioAsOf: SCENARIO_AS_OF,
  syntheticLabel: SYNTHETIC_LABEL,
  recipientCode: "DEMO-A",
  recipientFacilityId: seedUuid("facility:DEMO-A"),
  medicineCode: "SYN-MED-04",
  medicineId: seedUuid("medicine:SYN-MED-04"),
  expected: {
    usableAvailableQuantity: 10,
    confirmedInboundQuantity: 0,
    averageDailyUsage: 5,
    daysOfSupply: 2,
    safetyStockBreachAt: "2026-12-06T00:00:00.000Z",
    projectedStockoutAt: "2026-12-08T00:00:00.000Z",
    recipientNeedAtArrival: 40,
    urgencyTier: "CRITICAL_IMMINENT",
    donorEvaluations: [
      {
        donorCode: "DEMO-C",
        donorFacilityId: seedUuid("facility:DEMO-C"),
        feasible: false,
        rejectionCodes: ["INSUFFICIENT_SURPLUS_ABOVE_SAFETY_STOCK"],
        reasonCodes: [],
        donorSurplus: 0,
        transferableQuantity: 0,
        batchAllocations: [],
        straightLineDistanceKm: 3.976,
        roadDistanceKm: 5.6,
        travelMinutes: 18,
        totalEtaMinutes: 98,
        expectedArrivalAt: "2026-12-06T01:38:00.000Z",
        deliveryDeadlineAt: "2026-12-07T22:30:00.000Z",
        deadlineMarginMinutes: 2692,
        feasibility: "ON_TIME",
        costEstimate: {
          currency: DEMO_CURRENCY,
          fixedVehicleMinor: 35000,
          distanceCostMinor: 16800,
          handlingCostMinor: 8000,
          specialHandlingMinor: 2500,
          coldChainCostMinor: 20000,
          totalCostMinor: 82300,
          costPerUnitMinor: null,
          source: "CONFIGURED_SIMULATION",
        },
      },
      {
        donorCode: "DEMO-H",
        donorFacilityId: seedUuid("facility:DEMO-H"),
        feasible: false,
        rejectionCodes: ["INSUFFICIENT_SURPLUS_ABOVE_SAFETY_STOCK"],
        reasonCodes: [],
        donorSurplus: 0,
        transferableQuantity: 0,
        batchAllocations: [],
        straightLineDistanceKm: 9.275,
        roadDistanceKm: 12.8,
        travelMinutes: 28,
        totalEtaMinutes: 108,
        expectedArrivalAt: "2026-12-06T01:48:00.000Z",
        deliveryDeadlineAt: "2026-12-07T22:30:00.000Z",
        deadlineMarginMinutes: 2682,
        feasibility: "ON_TIME",
        costEstimate: {
          currency: DEMO_CURRENCY,
          fixedVehicleMinor: 35000,
          distanceCostMinor: 38400,
          handlingCostMinor: 8000,
          specialHandlingMinor: 2500,
          coldChainCostMinor: 20000,
          totalCostMinor: 103900,
          costPerUnitMinor: null,
          source: "CONFIGURED_SIMULATION",
        },
      },
      {
        donorCode: "DEMO-D",
        donorFacilityId: seedUuid("facility:DEMO-D"),
        feasible: true,
        rejectionCodes: [],
        reasonCodes: [],
        donorSurplus: 89,
        transferableQuantity: 40,
        batchAllocations: [
          {
            batchNumber: "B-D-M04-01",
            quantity: 40,
            expiryDate: "2027-05-05",
            remainingShelfLifeDaysAtArrival: 151,
          },
        ],
        straightLineDistanceKm: 11.178,
        roadDistanceKm: 15.2,
        travelMinutes: 35,
        totalEtaMinutes: 115,
        expectedArrivalAt: "2026-12-06T01:55:00.000Z",
        deliveryDeadlineAt: "2026-12-07T22:30:00.000Z",
        deadlineMarginMinutes: 2675,
        feasibility: "ON_TIME",
        costEstimate: {
          currency: DEMO_CURRENCY,
          fixedVehicleMinor: 35000,
          distanceCostMinor: 45600,
          handlingCostMinor: 8000,
          specialHandlingMinor: 2500,
          coldChainCostMinor: 20000,
          totalCostMinor: 111100,
          costPerUnitMinor: 2778,
          source: "CONFIGURED_SIMULATION",
        },
      },
    ],
  },
};

export const SCENARIO_5_DEADLINE_FAILURE: ScenarioFixture = {
  id: "SCN-05-DEADLINE-FAILURE",
  title: "Scenario 5 — Transportation Deadline Failure (Distant Donor Late vs Local Donor On-Time)",
  scenarioAsOf: SCENARIO_AS_OF,
  syntheticLabel: SYNTHETIC_LABEL,
  recipientCode: "DEMO-A",
  recipientFacilityId: seedUuid("facility:DEMO-A"),
  medicineCode: "SYN-MED-05",
  medicineId: seedUuid("medicine:SYN-MED-05"),
  expected: {
    usableAvailableQuantity: 8,
    confirmedInboundQuantity: 0,
    averageDailyUsage: 8,
    daysOfSupply: 1,
    safetyStockBreachAt: "2026-12-06T00:00:00.000Z",
    projectedStockoutAt: "2026-12-07T00:00:00.000Z",
    recipientNeedAtArrival: 64,
    urgencyTier: "CRITICAL_IMMINENT",
    donorEvaluations: [
      {
        donorCode: "DEMO-I",
        donorFacilityId: seedUuid("facility:DEMO-I"),
        feasible: false,
        rejectionCodes: ["DEADLINE_MISSED"],
        reasonCodes: [],
        donorSurplus: 200,
        transferableQuantity: 64,
        batchAllocations: [
          {
            batchNumber: "B-I-M05-01",
            quantity: 64,
            expiryDate: "2027-04-05",
            // 22.5h ETA arrives on Dec 7 locally, yielding 120 inclusive days.
            remainingShelfLifeDaysAtArrival: 120,
          },
        ],
        straightLineDistanceKm: 510.123,
        roadDistanceKm: 640,
        travelMinutes: 1140,
        totalEtaMinutes: 1350,
        expectedArrivalAt: "2026-12-06T22:30:00.000Z",
        deliveryDeadlineAt: "2026-12-06T21:00:00.000Z",
        deadlineMarginMinutes: -90,
        feasibility: "LATE",
        costEstimate: {
          currency: DEMO_CURRENCY,
          fixedVehicleMinor: 15000,
          distanceCostMinor: 1152000,
          handlingCostMinor: 5000,
          specialHandlingMinor: 0,
          coldChainCostMinor: 0,
          totalCostMinor: 1172000,
          costPerUnitMinor: 18313,
          source: "CONFIGURED_SIMULATION",
        },
      },
      {
        donorCode: "DEMO-B",
        donorFacilityId: seedUuid("facility:DEMO-B"),
        feasible: true,
        rejectionCodes: [],
        reasonCodes: [],
        donorSurplus: 71,
        transferableQuantity: 64,
        batchAllocations: [
          {
            batchNumber: "B-B-M05-01",
            quantity: 64,
            expiryDate: "2027-03-11",
            remainingShelfLifeDaysAtArrival: 96,
          },
        ],
        straightLineDistanceKm: 3.213,
        roadDistanceKm: 4.5,
        travelMinutes: 14,
        totalEtaMinutes: 99,
        expectedArrivalAt: "2026-12-06T01:39:00.000Z",
        deliveryDeadlineAt: "2026-12-06T21:00:00.000Z",
        deadlineMarginMinutes: 1161,
        feasibility: "ON_TIME",
        costEstimate: {
          currency: DEMO_CURRENCY,
          fixedVehicleMinor: 15000,
          distanceCostMinor: 8100,
          handlingCostMinor: 5000,
          specialHandlingMinor: 0,
          coldChainCostMinor: 0,
          totalCostMinor: 28100,
          costPerUnitMinor: 439,
          source: "CONFIGURED_SIMULATION",
        },
      },
    ],
  },
};

export const SCENARIO_6_EMERGENCY_DEMAND_INCREASE: ScenarioFixture = {
  id: "SCN-06-EMERGENCY-DEMAND-INCREASE",
  title: "Scenario 6 — Emergency Demand Increase (4x Surge & Isolated +50% What-If Shock)",
  scenarioAsOf: SCENARIO_AS_OF,
  syntheticLabel: SYNTHETIC_LABEL,
  recipientCode: "DEMO-F",
  recipientFacilityId: seedUuid("facility:DEMO-F"),
  medicineCode: "SYN-MED-07",
  medicineId: seedUuid("medicine:SYN-MED-07"),
  expected: {
    usableAvailableQuantity: 32,
    confirmedInboundQuantity: 0,
    averageDailyUsage: 16,
    daysOfSupply: 2,
    safetyStockBreachAt: "2026-12-07T00:00:00.000Z",
    projectedStockoutAt: "2026-12-08T00:00:00.000Z",
    recipientNeedAtArrival: 110,
    urgencyTier: "CRITICAL_IMMINENT",
    simulationComparison: {
      preSurgeAdu: 4,
      preSurgeDaysOfSupply: 8,
      surgeAdu: 16,
      surgeDaysOfSupply: 2,
      demandSurgeRatio: 4,
      whatIfMultiplier: 1.5,
      whatIfAdu: 24,
      whatIfDaysOfSupply: 1.33,
      whatIfRecipientNeed: 166,
    },
    donorEvaluations: [
      {
        donorCode: "DEMO-D",
        donorFacilityId: seedUuid("facility:DEMO-D"),
        feasible: true,
        rejectionCodes: [],
        reasonCodes: [],
        donorSurplus: 89,
        transferableQuantity: 89,
        batchAllocations: [
          {
            batchNumber: "B-D-M07-01",
            quantity: 89,
            expiryDate: "2027-04-25",
            remainingShelfLifeDaysAtArrival: 141,
          },
        ],
        straightLineDistanceKm: 9.66,
        roadDistanceKm: 13.4,
        travelMinutes: 32,
        totalEtaMinutes: 102,
        expectedArrivalAt: "2026-12-06T01:42:00.000Z",
        deliveryDeadlineAt: "2026-12-07T22:30:00.000Z",
        deadlineMarginMinutes: 2688,
        feasibility: "ON_TIME",
        costEstimate: {
          currency: DEMO_CURRENCY,
          fixedVehicleMinor: 15000,
          distanceCostMinor: 24120,
          handlingCostMinor: 5000,
          specialHandlingMinor: 0,
          coldChainCostMinor: 0,
          totalCostMinor: 44120,
          costPerUnitMinor: 496,
          source: "CONFIGURED_SIMULATION",
        },
      },
    ],
  },
};

export const ALL_SCENARIOS: readonly ScenarioFixture[] = [
  FLAGSHIP_DEMO_SCENARIO,
  SCENARIO_1_IMMINENT_STOCKOUT,
  SCENARIO_2_DONOR_SAFE_SURPLUS,
  SCENARIO_3_APPROACHING_EXPIRY,
  SCENARIO_4_SAFETY_STOCK_CONSTRAINED,
  SCENARIO_5_DEADLINE_FAILURE,
  SCENARIO_6_EMERGENCY_DEMAND_INCREASE,
];
