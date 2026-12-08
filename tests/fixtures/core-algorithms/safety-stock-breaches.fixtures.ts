import {
  FIXED_TEST_AS_OF,
  FIXED_TEST_LOCAL_DATE,
  FIXED_TEST_TIMEZONE,
  type BatchInput,
  type CoreAlgorithmFixture,
} from "./types";

export type SafetyStockBreachInput = {
  asOf: string;
  facilityTimezone: string;
  asOfFacilityDate: string;
  adu: number;
  horizonDays: number;
  safetyStockQuantity: number;
  donorReviewPeriodDays?: number;
  batches: BatchInput[];
  confirmedInboundByDayOffset?: Record<number, number>;
};

export type SafetyStockBreachExpected = {
  initialUsable: number;
  safetyStockBreachDayOffset: number | null;
  projectedStockoutDayOffset: number | null;
  breachWithoutStockout: boolean;
  donorSurplusOverReviewHorizon?: number;
  reasonCodes: string[];
};

export const SAFETY_STOCK_BREACH_FIXTURES: readonly CoreAlgorithmFixture<
  SafetyStockBreachInput,
  SafetyStockBreachExpected
>[] = [
  {
    id: "SS-01-BREACH-WITHOUT-STOCKOUT",
    category: "SAFETY_STOCK_BREACHES",
    title: "Stock breaches safety stock inside horizon without ever stocking out",
    status: "DETERMINISTIC",
    specReferences: [
      "docs/ALGORITHMS.md §3 ('Safety-stock breach is the first day projected stock falls below configured safety stock; it is not the same as stockout')",
      "docs/ALGORITHMS.md §13 ('Stock reaches safety stock but not zero')",
      "docs/TEST_PLAN.md FC-04",
    ],
    input: {
      asOf: FIXED_TEST_AS_OF,
      facilityTimezone: FIXED_TEST_TIMEZONE,
      asOfFacilityDate: FIXED_TEST_LOCAL_DATE,
      adu: 4,
      horizonDays: 10,
      safetyStockQuantity: 25,
      batches: [
        {
          id: "00000000-0000-4000-8000-000000000201",
          batchNumber: "SS-01-B1",
          expiryDate: "2027-06-01",
          receivedAt: "2026-11-01T08:00:00.000Z",
          qualityStatus: "RELEASED",
          physicalQuantity: 45,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
        },
      ],
    },
    expected: {
      initialUsable: 45,
      safetyStockBreachDayOffset: 6,
      projectedStockoutDayOffset: null,
      breachWithoutStockout: true,
      reasonCodes: [],
    },
    explanation:
      "Daily end stock: Day 1=41, Day 2=37, Day 3=33, Day 4=29, Day 5=25 (equal to safety stock, NOT below), Day 6=21 (< 25 -> first breach), ..., Day 10=5 (> 0). Safety-stock breach is reported on Day 6 while projectedStockoutAt remains null.",
    boundaryConditions: [
      "Day 5 ends at exactly 25 === safetyStockQuantity (must NOT trigger strict-below breach).",
      "Day 6 ends at 21 < 25 (triggers breach).",
      "Day 10 ends at 5 > 0 (no stockout within 10-day horizon).",
    ],
  },
  {
    id: "SS-02-EXACT-EQUALITY-NO-BREACH",
    category: "SAFETY_STOCK_BREACHES",
    title: "Stock lands on exact safetyStockQuantity and is replenished before dropping below",
    status: "DETERMINISTIC",
    specReferences: [
      "docs/ALGORITHMS.md §3 ('falls below configured safety stock')",
    ],
    input: {
      asOf: FIXED_TEST_AS_OF,
      facilityTimezone: FIXED_TEST_TIMEZONE,
      asOfFacilityDate: FIXED_TEST_LOCAL_DATE,
      adu: 5,
      horizonDays: 7,
      safetyStockQuantity: 20,
      batches: [
        {
          id: "00000000-0000-4000-8000-000000000202",
          batchNumber: "SS-02-B1",
          expiryDate: "2027-06-01",
          receivedAt: "2026-11-01T08:00:00.000Z",
          qualityStatus: "RELEASED",
          physicalQuantity: 30,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
        },
      ],
      confirmedInboundByDayOffset: { 3: 30 },
    },
    expected: {
      initialUsable: 30,
      safetyStockBreachDayOffset: null,
      projectedStockoutDayOffset: null,
      breachWithoutStockout: false,
      reasonCodes: [],
    },
    explanation:
      "Day 1 = 25, Day 2 = 20 (exactly equals safetyStockQuantity = 20, not below), Day 3 = 20 + 30 - 5 = 45, ..., Day 7 = 25. Because stock never falls strictly below 20, safetyStockBreachDayOffset is null.",
    boundaryConditions: [
      "Tests strict inequality (< safetyStockQuantity) vs inclusive (<= safetyStockQuantity) on Day 2.",
      "Confirmed inbound on Day 3 prevents breach on Day 3.",
    ],
  },
  {
    id: "SS-03-ALREADY-BELOW-SAFETY-STOCK-ON-AS-OF",
    category: "SAFETY_STOCK_BREACHES",
    title: "Initial usable stock is already below safetyStockQuantity on asOf (Day 0 vs Day 1)",
    status: "AMBIGUOUS_BUSINESS_RULE",
    specReferences: [
      "docs/ALGORITHMS.md §3",
      "docs/IMPLEMENTATION_CONTRACT.md §6",
    ],
    input: {
      asOf: FIXED_TEST_AS_OF,
      facilityTimezone: FIXED_TEST_TIMEZONE,
      asOfFacilityDate: FIXED_TEST_LOCAL_DATE,
      adu: 3,
      horizonDays: 10,
      safetyStockQuantity: 25,
      batches: [
        {
          id: "00000000-0000-4000-8000-000000000203",
          batchNumber: "SS-03-B1",
          expiryDate: "2027-06-01",
          receivedAt: "2026-11-01T08:00:00.000Z",
          qualityStatus: "RELEASED",
          physicalQuantity: 18,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
        },
      ],
    },
    expected: null,
    ambiguity: {
      ambiguityId: "AMB-04",
      title: "Day-0 vs Day-1 timestamp when initial usable stock is already below safetyStockQuantity",
      conflictingOrMissingRule:
        "ALGORITHMS.md §3 defines safety-stock breach in terms of the daily projection loop ('first day projected stock falls below configured safety stock') without explicitly specifying whether an already-breached initial balance reports asOf (Day 0) or Day 1, or what happens when safetyStockQuantity = 0.",
      sourceDocs: [
        "docs/ALGORITHMS.md §3",
        "tests/fixtures/scenario-verifier.ts lines 82-85 (reports asOf on Day 0)",
      ],
      candidateInterpretations: [
        "Immediate Day-0 breach: initialUsable (18) < safetyStockQuantity (25) -> safetyStockBreachAt = asOf (offset 0).",
        "First projected day: loop starts at d=1 -> safetyStockBreachAt = asOf + 1 day (offset 1).",
      ],
      blockingQuestion:
        "When initialUsable < safetyStockQuantity at asOf, should safetyStockBreachAt equal asOf (Day 0) and emit a dedicated ALREADY_BELOW_SAFETY_STOCK reason code?",
    },
    explanation:
      "Starting stock (18) is already below safetyStockQuantity (25) before Day 1 demand is subtracted. Expected breach date is withheld until Day-0 vs Day-1 convention is ratified.",
    boundaryConditions: [
      "0 < initialUsable < safetyStockQuantity (already breached, not yet stocked out).",
      "Also pair with safetyStockQuantity = 0 boundary where usable >= 0 can never strictly breach unless negative.",
    ],
  },
  {
    id: "SS-04-DONOR-EXACT-SAFETY-STOCK",
    category: "SAFETY_STOCK_BREACHES",
    title: "Donor at exact safety stock has zero transferable surplus",
    status: "DETERMINISTIC",
    specReferences: [
      "docs/ALGORITHMS.md §10, §12 rule 3, §13 ('Donor at exact safety stock')",
      "docs/IMPLEMENTATION_CONTRACT.md §6",
      "docs/TEST_PLAN.md RED-01",
    ],
    input: {
      asOf: FIXED_TEST_AS_OF,
      facilityTimezone: FIXED_TEST_TIMEZONE,
      asOfFacilityDate: FIXED_TEST_LOCAL_DATE,
      adu: 2,
      horizonDays: 7,
      safetyStockQuantity: 40,
      donorReviewPeriodDays: 7,
      batches: [
        {
          id: "00000000-0000-4000-8000-000000000204",
          batchNumber: "SS-04-B1",
          expiryDate: "2027-06-01",
          receivedAt: "2026-11-01T08:00:00.000Z",
          qualityStatus: "RELEASED",
          physicalQuantity: 40,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
        },
      ],
    },
    expected: {
      initialUsable: 40,
      safetyStockBreachDayOffset: 1,
      projectedStockoutDayOffset: null,
      breachWithoutStockout: true,
      donorSurplusOverReviewHorizon: 0,
      reasonCodes: ["INSUFFICIENT_SURPLUS_ABOVE_SAFETY_STOCK"],
    },
    explanation:
      "Initial usable is 40 (exactly equal to safetyStockQuantity = 40). Over the 7-day donor review horizon at ADU = 2, minProjected = 40 - 14 = 26, so donorSurplus = max(0, floor(26 - 40)) = 0. Even if donor ADU were 0, 40 - 40 = 0.",
    boundaryConditions: [
      "initialUsable === safetyStockQuantity (exact boundary).",
      "Must never return negative donorSurplus (clamped at 0).",
      "Must reject donor with INSUFFICIENT_SURPLUS_ABOVE_SAFETY_STOCK.",
    ],
  },
  {
    id: "SS-05-DONOR-SURPLUS-WITH-MID-HORIZON-EXPIRY",
    category: "SAFETY_STOCK_BREACHES",
    title: "Donor projection-based safety stock drops when a batch expires inside the 7-day donor review horizon",
    status: "DETERMINISTIC",
    specReferences: [
      "docs/ALGORITHMS.md §12 rules 2 & 3",
      "docs/IMPLEMENTATION_CONTRACT.md §6",
      "docs/PHASE_0C1_DECISIONS.md DEC-12",
    ],
    input: {
      asOf: FIXED_TEST_AS_OF,
      facilityTimezone: FIXED_TEST_TIMEZONE,
      asOfFacilityDate: FIXED_TEST_LOCAL_DATE,
      adu: 2,
      horizonDays: 7,
      safetyStockQuantity: 30,
      donorReviewPeriodDays: 7,
      batches: [
        {
          id: "00000000-0000-4000-8000-000000000205",
          batchNumber: "SS-05-EXPIRING",
          expiryDate: "2026-12-09", // Day +3; expires on Day +4 (2026-12-10)
          receivedAt: "2026-10-01T08:00:00.000Z",
          qualityStatus: "RELEASED",
          physicalQuantity: 50,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
        },
        {
          id: "00000000-0000-4000-8000-000000000206",
          batchNumber: "SS-05-FRESH",
          expiryDate: "2027-06-01",
          receivedAt: "2026-11-15T08:00:00.000Z",
          qualityStatus: "RELEASED",
          physicalQuantity: 45,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
        },
      ],
    },
    expected: {
      initialUsable: 95,
      safetyStockBreachDayOffset: null,
      projectedStockoutDayOffset: null,
      breachWithoutStockout: false,
      donorSurplusOverReviewHorizon: 7,
      reasonCodes: [],
    },
    explanation:
      "FEFO depletes SS-05-EXPIRING (50 units, expires 2026-12-09) on Days 1..3 (2/day = 6 consumed, 44 left). On Day 4 (2026-12-10), expiryDay (2026-12-09) < projectionDay (2026-12-10), so the remaining 44 units expire and drop to 0! Days 4..7 draw 2/day from SS-05-FRESH (45 -> 43 -> 41 -> 39 -> 37). Minimum projected donor stock over the 7-day horizon is 37, so donorSurplus = 37 - 30 = 7 (NOT 95 - 14 - 30 = 51).",
    boundaryConditions: [
      "Naive non-expiry projection would overstate donorSurplus as 51 and push the donor into safety-stock breach on Day 4.",
      "FEFO bucket expiry on Day 4 reduces remaining stock from 89 to 43 in a single step.",
      "End of Day 7 stock is 37 (>= 30 safetyStockQuantity), so no safety-stock breach occurs.",
    ],
  },
];
