export * from "./types";
export * from "./stockout-forecasting.fixtures";
export * from "./safety-stock-breaches.fixtures";
export * from "./expiry-fefo.fixtures";
export * from "./demand-surges.fixtures";
export * from "./emergency-priority.fixtures";
export * from "./incoming-supply.fixtures";
export * from "./missing-incomplete-data.fixtures";
export * from "./phase1-and-operational-regression.fixtures";

import { DEMAND_SURGE_FIXTURES } from "./demand-surges.fixtures";
import { EMERGENCY_PRIORITY_FIXTURES } from "./emergency-priority.fixtures";
import { EXPIRY_FEFO_FIXTURES } from "./expiry-fefo.fixtures";
import { INCOMING_SUPPLY_FIXTURES } from "./incoming-supply.fixtures";
import { MISSING_INCOMPLETE_DATA_FIXTURES } from "./missing-incomplete-data.fixtures";
import { PHASE1_AND_OPERATIONAL_REGRESSION_FIXTURES } from "./phase1-and-operational-regression.fixtures";
import { SAFETY_STOCK_BREACH_FIXTURES } from "./safety-stock-breaches.fixtures";
import { STOCKOUT_FORECASTING_FIXTURES } from "./stockout-forecasting.fixtures";
import type { AmbiguityReference, CoreAlgorithmFixture } from "./types";

export const ALL_CORE_ALGORITHM_FIXTURES: readonly CoreAlgorithmFixture<
  unknown,
  unknown
>[] = [
  ...STOCKOUT_FORECASTING_FIXTURES,
  ...SAFETY_STOCK_BREACH_FIXTURES,
  ...EXPIRY_FEFO_FIXTURES,
  ...DEMAND_SURGE_FIXTURES,
  ...EMERGENCY_PRIORITY_FIXTURES,
  ...INCOMING_SUPPLY_FIXTURES,
  ...MISSING_INCOMPLETE_DATA_FIXTURES,
  ...PHASE1_AND_OPERATIONAL_REGRESSION_FIXTURES,
];

export const DETERMINISTIC_CORE_FIXTURES = ALL_CORE_ALGORITHM_FIXTURES.filter(
  (f) => f.status === "DETERMINISTIC",
);

export const AMBIGUOUS_CORE_FIXTURES = ALL_CORE_ALGORITHM_FIXTURES.filter(
  (f) => f.status === "AMBIGUOUS_BUSINESS_RULE",
);

export const AMBIGUOUS_BUSINESS_RULES: readonly AmbiguityReference[] =
  AMBIGUOUS_CORE_FIXTURES.map((f) => f.ambiguity!).filter(Boolean);

export type HighRiskUntestedCase = {
  id: string;
  riskLevel: "CRITICAL" | "HIGH";
  domain: string;
  title: string;
  whyHighRisk: string;
  linkedFixtureIds: string[];
};

export const HIGHEST_RISK_UNTESTED_CASES: readonly HighRiskUntestedCase[] = [
  {
    id: "RISK-01",
    riskLevel: "CRITICAL",
    domain: "Stockout Forecasting & Deadlines",
    title: "Exact-zero stockout convention (<= 0 vs < 0) and UTC vs facility-local timestamp",
    whyHighRisk:
      "A 24-hour shift in projectedStockoutAt shifts deliveryDeadlineAt by 1,440 minutes and flips borderline donors between ON_TIME and LATE.",
    linkedFixtureIds: ["SF-03-EXACT-ZERO-BOUNDARY"],
  },
  {
    id: "RISK-02",
    riskLevel: "CRITICAL",
    domain: "Expiry & FEFO",
    title: "Cross-timezone expiry boundary and inclusive vs exclusive remaining-shelf-life day count",
    whyHighRisk:
      "Comparing expiryDate against UTC instead of facility-local date can ship expired medicine for 5.5 hours/day in Asia/Kolkata; a 1-day off-by-one in remainingShelfLifeDaysAtArrival changes both shelf-life rejection and floor(days * ADU) caps.",
    linkedFixtureIds: [
      "EF-01-YESTERDAY-TODAY-TOMORROW-TIMEZONE",
      "EF-04-SHELF-LIFE-DEMAND-CAP",
      "EF-06-EXPIRY-EXPOSURE-DAY-COUNT-AMBIGUITY",
    ],
  },
  {
    id: "RISK-03",
    riskLevel: "CRITICAL",
    domain: "Safety Stock & Donor Protection",
    title: "Mid-horizon batch expiry collapsing donor projected stock below safety stock",
    whyHighRisk:
      "A naive usable - ADU * 7 - safetyStock calculation ignores batches expiring inside the 7-day donor review horizon and can authorize transfers that push the donor into stockout.",
    linkedFixtureIds: ["SS-05-DONOR-SURPLUS-WITH-MID-HORIZON-EXPIRY"],
  },
  {
    id: "RISK-04",
    riskLevel: "CRITICAL",
    domain: "Incoming Supply",
    title: "Undated or overdue confirmed inbound and inbound batch expiry during projection",
    whyHighRisk:
      "Counting an overdue or undated shipment on Day 1 can mask an imminent stockout; ignoring inbound expiry can hide a secondary stockout when a short-dated transfer expires mid-horizon.",
    linkedFixtureIds: ["IN-05-MISSING-OR-OVERDUE-ETA-AND-INBOUND-EXPIRY-AMBIGUITY"],
  },
  {
    id: "RISK-05",
    riskLevel: "HIGH",
    domain: "Missing Data & Contracts",
    title: "Zero valid observations vs non-nullable ForecastDTO.averageDailyUsage and null-to-zero coercion",
    whyHighRisk:
      "Coercing null consumption days to 0 understates ADU and hides shortages; dividing 0/0 produces NaN or violates ForecastDTO's non-nullable number contract.",
    linkedFixtureIds: [
      "MD-01-NULL-OBSERVATIONS-NOT-COERCED-TO-ZERO",
      "MD-02-ZERO-VALID-OBSERVATIONS-DTO-AMBIGUITY",
      "MD-03-ZERO-ADU-NO-FABRICATED-STOCKOUT",
    ],
  },
  {
    id: "RISK-06",
    riskLevel: "HIGH",
    domain: "Emergency Priority & Demand Surges",
    title: "Unratified UrgencyTier cutoffs, zero-baseline surge division, and missing-factor score re-normalization",
    whyHighRisk:
      "Without locked tier cutoffs and missing-factor scoring rules, two modules can assign different UrgencyTiers to the same facility or crash on 8/0 = Infinity during a sudden outbreak on a zero-baseline medicine.",
    linkedFixtureIds: [
      "DS-04-ZERO-BASELINE-AND-UNSPECIFIED-DEFAULTS",
      "EP-01-LEXICOGRAPHIC-TIER-PRECEDES-SCORE",
      "EP-04-TIER-CUTOFFS-AND-MISSING-FACTOR-AMBIGUITY",
    ],
  },
  {
    id: "RISK-07",
    riskLevel: "HIGH",
    domain: "Stockout Forecasting",
    title: "IEEE-754 floating-point drift on repeating-decimal ADU and post-stockout backlog clamping",
    whyHighRisk:
      "With ADU = 10/3, 10 - 3*(10/3) can evaluate to +1.77e-15 (> 0), silently delaying stockout by 1 day, and un-clamped negative backlog reduces subsequent confirmed receipts.",
    linkedFixtureIds: ["SF-04-FRACTIONAL-ADU-AND-BACKLOG"],
  },
];
