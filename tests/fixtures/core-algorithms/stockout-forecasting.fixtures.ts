import {
  FIXED_TEST_AS_OF,
  FIXED_TEST_LOCAL_DATE,
  FIXED_TEST_TIMEZONE,
  type BatchInput,
  type CoreAlgorithmFixture,
  type DailyObservationInput,
  type ForecastDataQuality,
  type ForecastMethod,
} from "./types";

export type StockoutForecastInput = {
  asOf: string;
  facilityTimezone: string;
  asOfFacilityDate: string;
  method: ForecastMethod;
  rollingWindowDays?: number;
  smoothingAlpha?: number;
  horizonDays: number;
  safetyStockQuantity: number;
  batches: BatchInput[];
  consumptionSeries: DailyObservationInput[];
  confirmedInboundByDayOffset?: Record<number, number>;
};

export type StockoutForecastExpected = {
  usableAvailableQuantity: number;
  averageDailyUsage: number;
  daysOfSupply: number | null;
  projectedStockoutDayOffset: number | null;
  safetyStockBreachDayOffset: number | null;
  dataQuality?: ForecastDataQuality;
  reasonCodes: string[];
};

export const STOCKOUT_FORECASTING_FIXTURES: readonly CoreAlgorithmFixture<
  StockoutForecastInput,
  StockoutForecastExpected
>[] = [
  {
    id: "SF-01-STEADY-ROLLING-AVERAGE",
    category: "STOCKOUT_FORECASTING",
    title: "Steady daily consumption with rolling average reaches stockout inside horizon",
    status: "DETERMINISTIC",
    specReferences: [
      "docs/ALGORITHMS.md §2 (Simple rolling average)",
      "docs/ALGORITHMS.md §3 (Days of supply and stockout projection)",
    ],
    input: {
      asOf: FIXED_TEST_AS_OF,
      facilityTimezone: FIXED_TEST_TIMEZONE,
      asOfFacilityDate: FIXED_TEST_LOCAL_DATE,
      method: "ROLLING_AVERAGE",
      rollingWindowDays: 7,
      horizonDays: 14,
      safetyStockQuantity: 10,
      batches: [
        {
          id: "00000000-0000-4000-8000-000000000101",
          batchNumber: "SF-01-B1",
          expiryDate: "2027-06-01",
          receivedAt: "2026-11-01T08:00:00.000Z",
          qualityStatus: "RELEASED",
          physicalQuantity: 23,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
        },
      ],
      consumptionSeries: [
        { date: "2026-11-29", quantity: 5 },
        { date: "2026-11-30", quantity: 5 },
        { date: "2026-12-01", quantity: 5 },
        { date: "2026-12-02", quantity: 5 },
        { date: "2026-12-03", quantity: 5 },
        { date: "2026-12-04", quantity: 5 },
        { date: "2026-12-05", quantity: 5 },
      ],
    },
    expected: {
      usableAvailableQuantity: 23,
      averageDailyUsage: 5,
      daysOfSupply: 4.6,
      projectedStockoutDayOffset: 5,
      safetyStockBreachDayOffset: 3,
      reasonCodes: [],
    },
    explanation:
      "All 7 valid observations equal 5, so ADU = 35 / 7 = 5.0 and daysOfSupply = 23 / 5 = 4.6. End-of-day stock trajectory: Day 1 = 18, Day 2 = 13, Day 3 = 8 (< 10 safety stock breach), Day 4 = 3, Day 5 = -2 (< 0, unambiguous stockout regardless of <= 0 vs < 0 convention).",
    boundaryConditions: [
      "Day 4 ends at 3 (> 0) and Day 5 ends at -2 (< 0), strictly crossing zero rather than landing on 0.",
      "Batch expiry (2027-06-01) is beyond the 14-day horizon so expiry does not confound consumption depletion.",
      "Safety stock breach (Day 3) occurs strictly before stockout (Day 5).",
    ],
  },
  {
    id: "SF-02-EXPONENTIAL-SMOOTHING",
    category: "STOCKOUT_FORECASTING",
    title: "Exponential smoothing forecast initialized from first valid observations",
    status: "AMBIGUOUS_BUSINESS_RULE",
    specReferences: [
      "docs/ALGORITHMS.md §2 (Exponential smoothing: forecast[t+1] = alpha * actual[t] + (1 - alpha) * forecast[t])",
    ],
    input: {
      asOf: FIXED_TEST_AS_OF,
      facilityTimezone: FIXED_TEST_TIMEZONE,
      asOfFacilityDate: FIXED_TEST_LOCAL_DATE,
      method: "EXPONENTIAL_SMOOTHING",
      smoothingAlpha: 0.5,
      horizonDays: 14,
      safetyStockQuantity: 10,
      batches: [
        {
          id: "00000000-0000-4000-8000-000000000102",
          batchNumber: "SF-02-B1",
          expiryDate: "2027-06-01",
          receivedAt: "2026-11-01T08:00:00.000Z",
          qualityStatus: "RELEASED",
          physicalQuantity: 30,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
        },
      ],
      consumptionSeries: [
        { date: "2026-12-02", quantity: 4 },
        { date: "2026-12-03", quantity: 4 },
        { date: "2026-12-04", quantity: 8 },
        { date: "2026-12-05", quantity: 12 },
      ],
    },
    expected: null,
    ambiguity: {
      ambiguityId: "AMB-02",
      title: "Exponential smoothing initial-window size and default alpha/coverage thresholds",
      conflictingOrMissingRule:
        "ALGORITHMS.md §2 states 'For the first forecast, initialise with mean of initial valid observations' without specifying how many observations form the initial window (k=1, k=2, k=3, or all observations) and without specifying SUFFICIENT/LIMITED/INSUFFICIENT coverage thresholds.",
      sourceDocs: ["docs/ALGORITHMS.md §2", "docs/IMPLEMENTATION_CONTRACT.md"],
      candidateInterpretations: [
        "Initialize F[0] = actual[0] (k=1): F[1]=4, F[2]=4, F[3]=6, F[4]=9.0.",
        "Initialize F[0] = mean(first 2 obs) = 4, then apply smoothing from index 2: F=6, then F=9.0.",
        "Initialize F[0] = mean(all 4 obs) = 7.0, then step through all 4 observations: 5.5 -> 4.75 -> 6.375 -> 9.1875.",
      ],
      blockingQuestion:
        "What exact initial window size k initializes forecast[0] in exponential smoothing, and does smoothing start at t=0 or t=k?",
    },
    explanation:
      "Expected ADU depends on how many initial observations are averaged for forecast[0] and which index starts the recurrence. Because k is unspecified in docs/ALGORITHMS.md §2, the expected value is withheld.",
    boundaryConditions: [
      "alpha = 0.5 is strictly within [0, 1].",
      "Rising step series (4, 4, 8, 12) exposes divergence between k=1/k=2 initialization and full-series mean initialization.",
      "Must also test alpha = 0 (constant initial mean) and alpha = 1 (naive last-observation forecast).",
    ],
  },
  {
    id: "SF-03-EXACT-ZERO-BOUNDARY",
    category: "STOCKOUT_FORECASTING",
    title: "Projected stock hits exactly zero at end of Day 4 (<= 0 vs < 0 convention)",
    status: "AMBIGUOUS_BUSINESS_RULE",
    specReferences: [
      "docs/ALGORITHMS.md §3 line 57 ('falls below or equal to zero, depending on the chosen end-of-day convention')",
    ],
    input: {
      asOf: FIXED_TEST_AS_OF,
      facilityTimezone: FIXED_TEST_TIMEZONE,
      asOfFacilityDate: FIXED_TEST_LOCAL_DATE,
      method: "ROLLING_AVERAGE",
      rollingWindowDays: 7,
      horizonDays: 14,
      safetyStockQuantity: 10,
      batches: [
        {
          id: "00000000-0000-4000-8000-000000000103",
          batchNumber: "SF-03-B1",
          expiryDate: "2027-06-01",
          receivedAt: "2026-11-01T08:00:00.000Z",
          qualityStatus: "RELEASED",
          physicalQuantity: 20,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
        },
      ],
      consumptionSeries: [
        { date: "2026-11-29", quantity: 5 },
        { date: "2026-11-30", quantity: 5 },
        { date: "2026-12-01", quantity: 5 },
        { date: "2026-12-02", quantity: 5 },
        { date: "2026-12-03", quantity: 5 },
        { date: "2026-12-04", quantity: 5 },
        { date: "2026-12-05", quantity: 5 },
      ],
    },
    expected: null,
    ambiguity: {
      ambiguityId: "AMB-01",
      title: "Stockout zero-crossing inequality (<= 0 vs < 0) and timestamp convention",
      conflictingOrMissingRule:
        "ALGORITHMS.md §3 explicitly leaves open whether stock hitting exactly 0 on day d counts as stockout on day d (<= 0) or day d+1 (< 0), and IMPLEMENTATION_CONTRACT.md does not ratify the timestamp convention (UTC midnight vs end-of-day vs facility-local midnight).",
      sourceDocs: [
        "docs/ALGORITHMS.md §3",
        "docs/IMPLEMENTATION_CONTRACT.md §6, §9",
        "tests/fixtures/scenario-verifier.ts (uses <= 0 at UTC midnight, unratified in contract)",
      ],
      candidateInterpretations: [
        "End-of-day <= 0 convention: Day 4 ends at 0 -> projectedStockoutDayOffset = 4 (2026-12-10T00:00:00.000Z or 2026-12-10T23:59:59.999Z).",
        "Strict deficit < 0 convention: Day 4 demand is fully met (end stock = 0); first unmet demand occurs on Day 5 (end stock = -5) -> projectedStockoutDayOffset = 5.",
      ],
      blockingQuestion:
        "Should projectedStockoutAt trigger on the first day where end-of-day projectedStock <= 0 (Day 4) or < 0 (Day 5), and what ISO timestamp convention (UTC midnight vs facility-local end-of-day) is authoritative?",
    },
    explanation:
      "With usable = 20 and ADU = 5, end-of-day stock is [15, 10, 5, 0, -5]. This exact-zero boundary shifts projectedStockoutAt by a full 24 hours (1440 minutes), directly changing deliveryDeadlineAt and donor ON_TIME/LATE feasibility.",
    boundaryConditions: [
      "usableAvailableQuantity / ADU is an exact integer (20 / 5 = 4.0).",
      "Day 2 ends at exactly 10 (equal to safetyStockQuantity = 10, not below); Day 3 ends at 5 (< 10).",
      "Day 4 ends at exactly 0; Day 5 ends at -5.",
    ],
  },
  {
    id: "SF-04-FRACTIONAL-ADU-AND-BACKLOG",
    category: "STOCKOUT_FORECASTING",
    title: "Non-integer ADU with post-stockout inbound receipt (clamping vs backlog carry)",
    status: "AMBIGUOUS_BUSINESS_RULE",
    specReferences: [
      "docs/ALGORITHMS.md §3 (Daily projection formula)",
      "src/contracts/dto.ts (ForecastDTO.averageDailyUsage: number)",
    ],
    input: {
      asOf: FIXED_TEST_AS_OF,
      facilityTimezone: FIXED_TEST_TIMEZONE,
      asOfFacilityDate: FIXED_TEST_LOCAL_DATE,
      method: "ROLLING_AVERAGE",
      rollingWindowDays: 3,
      horizonDays: 10,
      safetyStockQuantity: 5,
      batches: [
        {
          id: "00000000-0000-4000-8000-000000000104",
          batchNumber: "SF-04-B1",
          expiryDate: "2027-06-01",
          receivedAt: "2026-11-01T08:00:00.000Z",
          qualityStatus: "RELEASED",
          physicalQuantity: 10,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
        },
      ],
      consumptionSeries: [
        { date: "2026-12-03", quantity: 3 },
        { date: "2026-12-04", quantity: 3 },
        { date: "2026-12-05", quantity: 4 },
      ],
      confirmedInboundByDayOffset: { 5: 10 },
    },
    expected: null,
    ambiguity: {
      ambiguityId: "AMB-03",
      title: "Fractional ADU rounding and negative projected stock clamping before later inbound",
      conflictingOrMissingRule:
        "ALGORITHMS.md §3 does not specify whether fractional ADU (10/3 = 3.3333...) is subtracted as float or rounded/ceiled to integer units per day, nor whether projectedStock clamps at 0 after a stockout day or carries negative backlog into Day 5 when confirmed inbound arrives.",
      sourceDocs: ["docs/ALGORITHMS.md §3", "src/contracts/dto.ts"],
      candidateInterpretations: [
        "Float depletion without clamping: Day 3 ends at 0.0 (float 10 - 3*(10/3) = 0, or IEEE-754 ~1.77e-15!), Day 4 = -3.333, Day 5 = -3.333 + 10 - 3.333 = +3.333.",
        "Float depletion with floor-at-zero clamping: Day 4 clamps at 0, Day 5 = 0 + 10 - 3.333 = +6.667.",
        "Ceil integer daily demand (4/day): Day 1 = 6, Day 2 = 2, Day 3 = -2.",
      ],
      blockingQuestion:
        "In daily stockout projection, should fractional ADU remain unrounded float (with epsilon tolerance for IEEE-754 drift), and should post-stockout stock clamp at 0 before adding subsequent confirmed receipts?",
    },
    explanation:
      "ADU = 10 / 3 = 3.333333... exposes both IEEE-754 floating-point drift at Day 3 (10 - 3*(10/3)) and divergence on Day 5 depending on whether stockout backlog is carried negatively or clamped at 0.",
    boundaryConditions: [
      "Repeating decimal ADU (10/3) tests floating-point precision near zero.",
      "Confirmed inbound arrives on Day 5 after a Day 3/4 stockout.",
    ],
  },
  {
    id: "SF-05-ALREADY-STOCKED-OUT",
    category: "STOCKOUT_FORECASTING",
    title: "Zero usable stock on asOf triggers immediate stockout rescue mode",
    status: "DETERMINISTIC",
    specReferences: [
      "docs/ALGORITHMS.md §12 rule 5",
      "docs/IMPLEMENTATION_CONTRACT.md §6 (ALREADY_STOCKED_OUT)",
    ],
    input: {
      asOf: FIXED_TEST_AS_OF,
      facilityTimezone: FIXED_TEST_TIMEZONE,
      asOfFacilityDate: FIXED_TEST_LOCAL_DATE,
      method: "ROLLING_AVERAGE",
      rollingWindowDays: 7,
      horizonDays: 14,
      safetyStockQuantity: 15,
      batches: [
        {
          id: "00000000-0000-4000-8000-000000000105",
          batchNumber: "SF-05-B1",
          expiryDate: "2027-06-01",
          receivedAt: "2026-11-01T08:00:00.000Z",
          qualityStatus: "RELEASED",
          physicalQuantity: 10,
          reservedQuantity: 6,
          quarantinedQuantity: 4,
          expiredQuantity: 0,
        },
      ],
      consumptionSeries: [
        { date: "2026-11-29", quantity: 4 },
        { date: "2026-11-30", quantity: 4 },
        { date: "2026-12-01", quantity: 4 },
        { date: "2026-12-02", quantity: 4 },
        { date: "2026-12-03", quantity: 4 },
        { date: "2026-12-04", quantity: 4 },
        { date: "2026-12-05", quantity: 4 },
      ],
    },
    expected: {
      usableAvailableQuantity: 0,
      averageDailyUsage: 4,
      daysOfSupply: 0,
      projectedStockoutDayOffset: 0,
      safetyStockBreachDayOffset: 0,
      reasonCodes: ["ALREADY_STOCKED_OUT"],
    },
    explanation:
      "Physical quantity is 10, but 6 units are reserved and 4 are quarantined (disjoint subsets summing to 10), yielding usableAvailableQuantity = 0. With ADU = 4 > 0, daysOfSupply = 0, stockout is immediate (offset 0), and ALREADY_STOCKED_OUT must be emitted so downstream redistribution enters rescue mode instead of rejecting all donors as LATE.",
    boundaryConditions: [
      "physicalQuantity > 0 while usableAvailableQuantity === 0.",
      "reservedQuantity + quarantinedQuantity === physicalQuantity (exact upper bound of subset invariant).",
      "Must emit ALREADY_STOCKED_OUT and never invent a future stockout date.",
    ],
  },
  {
    id: "SF-06-NO-STOCKOUT-WITHIN-HORIZON",
    category: "STOCKOUT_FORECASTING",
    title: "Abundant non-expiring stock stays above safety stock for entire forecast horizon",
    status: "DETERMINISTIC",
    specReferences: [
      "docs/ALGORITHMS.md §3",
      "docs/IMPLEMENTATION_CONTRACT.md §6 (null predictedStockoutAt)",
    ],
    input: {
      asOf: FIXED_TEST_AS_OF,
      facilityTimezone: FIXED_TEST_TIMEZONE,
      asOfFacilityDate: FIXED_TEST_LOCAL_DATE,
      method: "ROLLING_AVERAGE",
      rollingWindowDays: 7,
      horizonDays: 14,
      safetyStockQuantity: 20,
      batches: [
        {
          id: "00000000-0000-4000-8000-000000000106",
          batchNumber: "SF-06-B1",
          expiryDate: "2027-12-31",
          receivedAt: "2026-11-01T08:00:00.000Z",
          qualityStatus: "RELEASED",
          physicalQuantity: 200,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
        },
      ],
      consumptionSeries: [
        { date: "2026-11-29", quantity: 5 },
        { date: "2026-11-30", quantity: 5 },
        { date: "2026-12-01", quantity: 5 },
        { date: "2026-12-02", quantity: 5 },
        { date: "2026-12-03", quantity: 5 },
        { date: "2026-12-04", quantity: 5 },
        { date: "2026-12-05", quantity: 5 },
      ],
    },
    expected: {
      usableAvailableQuantity: 200,
      averageDailyUsage: 5,
      daysOfSupply: 40,
      projectedStockoutDayOffset: null,
      safetyStockBreachDayOffset: null,
      reasonCodes: [],
    },
    explanation:
      "At ADU = 5 over a 14-day horizon, Day 14 end stock is 200 - 70 = 130, which remains well above both safetyStockQuantity (20) and 0. Therefore projectedStockoutAt and safetyStockBreachAt are both null within the configured horizon.",
    boundaryConditions: [
      "daysOfSupply (40) exceeds horizonDays (14).",
      "Null projectedStockoutAt must NOT be treated as an error or fabricated into a date outside horizonDays.",
    ],
  },
];
