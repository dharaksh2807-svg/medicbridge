import {
  FIXED_TEST_AS_OF,
  FIXED_TEST_LOCAL_DATE,
  FIXED_TEST_TIMEZONE,
  type BatchInput,
  type CoreAlgorithmFixture,
  type CostSource,
  type DailyObservationInput,
  type ForecastDataQuality,
  type TransportFeasibility,
} from "./types";

export type MissingDataInput = {
  scenarioKind:
    | "SPARSE_CONSUMPTION_WITH_NULLS"
    | "ZERO_VALID_OBSERVATIONS"
    | "ZERO_ADU_CONSUMPTION"
    | "DONOR_INSUFFICIENT_HISTORY"
    | "MISSING_ROUTE_AND_ETA"
    | "MISSING_COST_AND_ZERO_DELIVERED"
    | "MISSING_AND_INVALID_COORDINATES";
  asOf: string;
  facilityTimezone?: string;
  asOfFacilityDate?: string;
  consumptionSeries?: DailyObservationInput[];
  batches?: BatchInput[];
  safetyStockQuantity?: number;
  donorReviewPeriodDays?: number;
  donorDataQuality?: ForecastDataQuality;
  recipientAdu?: number;
  route?: {
    roadDistanceKm: number | null;
    travelDurationMinutes: number | null;
  } | null;
  pricingProfile?: {
    currency: string | null;
    fixedVehicleMinor: number;
    ratePerKmMinor: number;
    handlingCostMinor: number;
    specialHandlingMinor: number;
    coldChainCostMinor: number;
  } | null;
  deliveredQuantity?: number;
  originCoords?: { lat: number | null; lon: number | null };
  destinationCoords?: { lat: number | null; lon: number | null };
};

export type MissingDataExpected = {
  averageDailyUsage?: number | null;
  validObservationCount?: number;
  daysOfSupply?: number | null;
  projectedStockoutAt?: string | null;
  donorSurplus?: number;
  skipRecipientShelfLifeDemandCap?: boolean;
  feasibility?: TransportFeasibility;
  totalEtaMinutes?: number | null;
  expectedArrivalAt?: string | null;
  deadlineMarginMinutes?: number | null;
  costSource?: CostSource;
  totalCostMinor?: number | null;
  costPerUnitMinor?: number | null;
  straightLineDistanceKm?: number | null;
  throwsValidationError?: boolean;
  reasonCodes: string[];
};

export const MISSING_INCOMPLETE_DATA_FIXTURES: readonly CoreAlgorithmFixture<
  MissingDataInput,
  MissingDataExpected
>[] = [
  {
    id: "MD-01-NULL-OBSERVATIONS-NOT-COERCED-TO-ZERO",
    category: "MISSING_INCOMPLETE_DATA",
    title: "Missing consumption days (null) are excluded from rolling-average denominator, never treated as 0",
    status: "DETERMINISTIC",
    specReferences: [
      "docs/ALGORITHMS.md §2 lines 24-30 ('missing observations represented as missing rather than silently zero; ADU = sum(x[t]) / count(valid observations)')",
      "docs/ALGORITHMS.md §13 ('Zero/missing consumption')",
    ],
    input: {
      scenarioKind: "SPARSE_CONSUMPTION_WITH_NULLS",
      asOf: FIXED_TEST_AS_OF,
      consumptionSeries: [
        { date: "2026-11-29", quantity: 10 },
        { date: "2026-11-30", quantity: null },
        { date: "2026-12-01", quantity: 14 },
        { date: "2026-12-02", quantity: null },
        { date: "2026-12-03", quantity: null },
        { date: "2026-12-04", quantity: 12 },
        { date: "2026-12-05", quantity: 0 }, // explicit observed zero IS a valid observation
      ],
    },
    expected: {
      validObservationCount: 4,
      averageDailyUsage: 9,
      reasonCodes: [],
    },
    explanation:
      "Out of 7 calendar days, 3 are null (missing) and 4 are valid observations [10, 14, 12, 0]. Note that explicit 0 on 2026-12-05 IS a valid observation, whereas null days are excluded. ADU = (10 + 14 + 12 + 0) / 4 = 36 / 4 = 9.0 (NOT 36 / 7 = 5.14).",
    boundaryConditions: [
      "Distinguishes missing (null) from genuine zero consumption (0) in the same window.",
      "Silently coercing nulls to 0 would understate ADU by 43% and hide imminent stockouts.",
    ],
  },
  {
    id: "MD-02-ZERO-VALID-OBSERVATIONS-DTO-AMBIGUITY",
    category: "MISSING_INCOMPLETE_DATA",
    title: "All-missing / empty consumption series (0 valid observations) vs non-nullable ForecastDTO.averageDailyUsage",
    status: "AMBIGUOUS_BUSINESS_RULE",
    specReferences: [
      "docs/ALGORITHMS.md §2 lines 29-31",
      "src/contracts/dto.ts lines 57-69 (ForecastDTO.averageDailyUsage: number)",
    ],
    input: {
      scenarioKind: "ZERO_VALID_OBSERVATIONS",
      asOf: FIXED_TEST_AS_OF,
      consumptionSeries: [
        { date: "2026-12-03", quantity: null },
        { date: "2026-12-04", quantity: null },
        { date: "2026-12-05", quantity: null },
      ],
    },
    expected: null,
    ambiguity: {
      ambiguityId: "AMB-11",
      title: "ForecastDTO.averageDailyUsage representation when count(valid observations) === 0",
      conflictingOrMissingRule:
        "ALGORITHMS.md §2 computes ADU = sum(x[t]) / count(valid observations), which is 0/0 (undefined) when all observations are missing or history is empty. However, src/contracts/dto.ts types ForecastDTO.averageDailyUsage as non-nullable `number` (unlike nullable `daysOfSupply: number | null`).",
      sourceDocs: [
        "docs/ALGORITHMS.md §2, §3",
        "src/contracts/dto.ts (ForecastDTO)",
      ],
      candidateInterpretations: [
        "Return averageDailyUsage = 0 with dataQuality = 'INSUFFICIENT', daysOfSupply = null, projectedStockoutAt = null, and reasonCode 'INSUFFICIENT_CONSUMPTION_HISTORY'.",
        "Widen ForecastDTO.averageDailyUsage to `number | null` (requires Codex lead contract change) and return null.",
      ],
      blockingQuestion:
        "When there are 0 valid consumption observations, should ForecastDTO.averageDailyUsage return 0 alongside dataQuality: 'INSUFFICIENT', or should Codex lead widen the DTO field to `number | null`?",
    },
    explanation:
      "Dividing by 0 valid observations must never produce NaN. Because ForecastDTO currently forbids null on averageDailyUsage, the exact return value is flagged for contract clarification.",
    boundaryConditions: [
      "Empty array [] and array of all-null entries must behave identically.",
      "Must never return NaN or Infinity.",
    ],
  },
  {
    id: "MD-03-ZERO-ADU-NO-FABRICATED-STOCKOUT",
    category: "MISSING_INCOMPLETE_DATA",
    title: "Observed ADU === 0 produces null daysOfSupply, null projectedStockoutAt, and skips recipient shelf-life demand cap",
    status: "DETERMINISTIC",
    specReferences: [
      "docs/ALGORITHMS.md §3 line 46, §12 rule 6",
      "docs/IMPLEMENTATION_CONTRACT.md §6 (RECIPIENT_DEMAND_UNKNOWN)",
      "docs/TEST_PLAN.md FC-02",
    ],
    input: {
      scenarioKind: "ZERO_ADU_CONSUMPTION",
      asOf: FIXED_TEST_AS_OF,
      facilityTimezone: FIXED_TEST_TIMEZONE,
      asOfFacilityDate: FIXED_TEST_LOCAL_DATE,
      recipientAdu: 0,
      consumptionSeries: [
        { date: "2026-12-01", quantity: 0 },
        { date: "2026-12-02", quantity: 0 },
        { date: "2026-12-03", quantity: 0 },
        { date: "2026-12-04", quantity: 0 },
        { date: "2026-12-05", quantity: 0 },
      ],
      batches: [
        {
          id: "00000000-0000-4000-8000-000000000701",
          batchNumber: "MD-03-B1",
          expiryDate: "2027-06-01",
          receivedAt: "2026-11-01T08:00:00.000Z",
          qualityStatus: "RELEASED",
          physicalQuantity: 25,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
        },
      ],
    },
    expected: {
      averageDailyUsage: 0,
      daysOfSupply: null,
      projectedStockoutAt: null,
      skipRecipientShelfLifeDemandCap: true,
      reasonCodes: ["RECIPIENT_DEMAND_UNKNOWN"],
    },
    explanation:
      "When ADU <= 0, daysOfSupply and projectedStockoutAt must be null (never Infinity or a fabricated date). In redistribution, recipient ADU <= 0 must skip the floor(remainingShelfLifeDays * recipientADU) cap (which would otherwise cap transfer to 0) and emit RECIPIENT_DEMAND_UNKNOWN.",
    boundaryConditions: [
      "ADU === 0 with positive usable stock (25).",
      "Must never return Infinity for 25 / 0.",
      "Skip demand-based shelf-life cap so proactive replenishment is not silently zeroed.",
    ],
  },
  {
    id: "MD-04-DONOR-INSUFFICIENT-HISTORY-FALLBACK",
    category: "MISSING_INCOMPLETE_DATA",
    title: "Donor with INSUFFICIENT consumption history falls back to usableAvailable - safetyStock with warning code",
    status: "DETERMINISTIC",
    specReferences: [
      "docs/ALGORITHMS.md §12 rule 3",
      "docs/IMPLEMENTATION_CONTRACT.md §6 (DONOR_DEMAND_DATA_LIMITED)",
    ],
    input: {
      scenarioKind: "DONOR_INSUFFICIENT_HISTORY",
      asOf: FIXED_TEST_AS_OF,
      facilityTimezone: FIXED_TEST_TIMEZONE,
      asOfFacilityDate: FIXED_TEST_LOCAL_DATE,
      donorDataQuality: "INSUFFICIENT",
      donorReviewPeriodDays: 7,
      safetyStockQuantity: 20,
      batches: [
        {
          id: "00000000-0000-4000-8000-000000000711",
          batchNumber: "MD-04-B1",
          expiryDate: "2027-06-01",
          receivedAt: "2026-11-01T08:00:00.000Z",
          qualityStatus: "RELEASED",
          physicalQuantity: 55,
          reservedQuantity: 5,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
        },
      ],
    },
    expected: {
      donorSurplus: 30,
      reasonCodes: ["DONOR_DEMAND_DATA_LIMITED"],
    },
    explanation:
      "Usable stock is 55 - 5 = 50. Because donor demand data is INSUFFICIENT, IMPLEMENTATION_CONTRACT.md §6 specifies falling back to max(0, donorUsableAvailable - donorSafetyStock) = max(0, 50 - 20) = 30 and emitting DONOR_DEMAND_DATA_LIMITED.",
    boundaryConditions: [
      "Reserved units (5) are still subtracted before computing fallback surplus.",
      "Warning code DONOR_DEMAND_DATA_LIMITED is mandatory so reviewers know donor demand was not projected.",
    ],
  },
  {
    id: "MD-05-MISSING-ROUTE-AND-ETA-INPUTS",
    category: "MISSING_INCOMPLETE_DATA",
    title: "Unavailable route duration yields UNKNOWN transport feasibility and null ETA/margin fields",
    status: "DETERMINISTIC",
    specReferences: [
      "docs/ALGORITHMS.md §8 lines 132-135, §13 ('Missing route or cost data')",
      "docs/TEST_PLAN.md LOG-03",
    ],
    input: {
      scenarioKind: "MISSING_ROUTE_AND_ETA",
      asOf: FIXED_TEST_AS_OF,
      route: {
        roadDistanceKm: null,
        travelDurationMinutes: null,
      },
    },
    expected: {
      feasibility: "UNKNOWN",
      totalEtaMinutes: null,
      expectedArrivalAt: null,
      deadlineMarginMinutes: null,
      reasonCodes: [],
    },
    explanation:
      "When travelDurationMinutes is null (route unavailable), totalETA cannot be computed. Under ALGORITHMS.md §8, feasibility must be UNKNOWN with null ETA/arrival/margin — never 0 minutes or ON_TIME.",
    boundaryConditions: [
      "Null travelDurationMinutes must NOT be coerced to 0.",
      "Straight-line Haversine distance must NEVER be substituted as roadDistanceKm.",
    ],
  },
  {
    id: "MD-06-MISSING-COST-PROFILE-AND-ZERO-DELIVERED-QTY",
    category: "MISSING_INCOMPLETE_DATA",
    title: "Missing road distance/pricing/currency returns INCOMPLETE cost with null totals; deliveredQuantity <= 0 yields null costPerUnitMinor",
    status: "DETERMINISTIC",
    specReferences: [
      "docs/ALGORITHMS.md §9 line 152, §12 rule 7",
      "docs/IMPLEMENTATION_CONTRACT.md §6 ('If delivered quantity <= 0, costPerUnitMinor = null')",
      "docs/TEST_PLAN.md LOG-03",
    ],
    input: {
      scenarioKind: "MISSING_COST_AND_ZERO_DELIVERED",
      asOf: FIXED_TEST_AS_OF,
      route: {
        roadDistanceKm: null,
        travelDurationMinutes: 30,
      },
      pricingProfile: {
        currency: null,
        fixedVehicleMinor: 15000,
        ratePerKmMinor: 1800,
        handlingCostMinor: 5000,
        specialHandlingMinor: 0,
        coldChainCostMinor: 0,
      },
      deliveredQuantity: 0,
    },
    expected: {
      costSource: "INCOMPLETE",
      totalCostMinor: null,
      costPerUnitMinor: null,
      reasonCodes: [],
    },
    explanation:
      "Missing roadDistanceKm and missing currency make total cost incomplete (source = 'INCOMPLETE', totalCostMinor = null, NEVER 0). Independently, deliveredQuantity <= 0 forces costPerUnitMinor = null (never DivisionByZero / Infinity).",
    boundaryConditions: [
      "Tests both missing cost inputs (totalCostMinor = null, source = INCOMPLETE) and deliveredQuantity === 0 (costPerUnitMinor = null).",
      "Even when all pricing fields exist, deliveredQuantity === 0 must still return costPerUnitMinor = null.",
    ],
  },
  {
    id: "MD-07-MISSING-AND-OUT-OF-RANGE-COORDINATES",
    category: "MISSING_INCOMPLETE_DATA",
    title: "Out-of-range coordinates fail validation; null coordinates produce null straightLineDistanceKm",
    status: "DETERMINISTIC",
    specReferences: [
      "docs/ALGORITHMS.md §7 line 114 ('Validate latitude [-90,90] and longitude [-180,180]')",
      "src/contracts/dto.ts (FacilityDTO.latitude: number | null, RouteDTO.straightLineDistanceKm: number | null)",
    ],
    input: {
      scenarioKind: "MISSING_AND_INVALID_COORDINATES",
      asOf: FIXED_TEST_AS_OF,
      originCoords: { lat: 95.0, lon: 75.8 }, // invalid latitude > 90
      destinationCoords: { lat: 26.9124, lon: 75.7873 },
    },
    expected: {
      throwsValidationError: true,
      straightLineDistanceKm: null,
      reasonCodes: [],
    },
    explanation:
      "ALGORITHMS.md §7 explicitly requires validating latitude in [-90, 90] and longitude in [-180, 180]. Latitude 95.0 must throw a validation error rather than silently computing a wrapped Haversine distance. (When coordinates are null instead of out-of-range, straightLineDistanceKm is null without throwing.)",
    boundaryConditions: [
      "Valid boundary extremes: lat = -90, +90 and lon = -180, +180 must be accepted.",
      "Invalid extremes: lat = -90.0001, +90.0001, lon = -180.0001, +180.0001, NaN, Infinity must be rejected.",
      "Null coordinates (permitted by FacilityDTO) return straightLineDistanceKm = null.",
    ],
  },
];
