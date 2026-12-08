import {
  FIXED_TEST_AS_OF,
  type CoreAlgorithmFixture,
  type DailyObservationInput,
} from "./types";

export type DemandSurgeInput = {
  asOf: string;
  recentWindowDays?: number;
  baselineWindowDays?: number;
  excludeRecentFromBaseline?: boolean;
  recentObservations: DailyObservationInput[];
  baselineObservations: DailyObservationInput[];
};

export type DemandSurgeExpected = {
  recentAdu: number;
  baselineAdu: number;
  demandSurgeRatio: number | null;
  reasonCodes: string[];
};

export const DEMAND_SURGE_FIXTURES: readonly CoreAlgorithmFixture<
  DemandSurgeInput,
  DemandSurgeExpected
>[] = [
  {
    id: "DS-01-EXPLICIT-WINDOW-4X-SURGE",
    category: "DEMAND_SURGES",
    title: "Explicit recent vs baseline windows produce exact 4.0x demand surge ratio",
    status: "DETERMINISTIC",
    specReferences: [
      "docs/ALGORITHMS.md §6 line 93 ('demandSurge: ratio of recent demand to baseline')",
      "docs/ALGORITHMS.md §13 ('Demand surge')",
    ],
    input: {
      asOf: FIXED_TEST_AS_OF,
      recentWindowDays: 7,
      baselineWindowDays: 7,
      excludeRecentFromBaseline: true,
      baselineObservations: [
        { date: "2026-11-22", quantity: 4 },
        { date: "2026-11-23", quantity: 4 },
        { date: "2026-11-24", quantity: 4 },
        { date: "2026-11-25", quantity: 4 },
        { date: "2026-11-26", quantity: 4 },
        { date: "2026-11-27", quantity: 4 },
        { date: "2026-11-28", quantity: 4 },
      ],
      recentObservations: [
        { date: "2026-11-29", quantity: 16 },
        { date: "2026-11-30", quantity: 16 },
        { date: "2026-12-01", quantity: 16 },
        { date: "2026-12-02", quantity: 16 },
        { date: "2026-12-03", quantity: 16 },
        { date: "2026-12-04", quantity: 16 },
        { date: "2026-12-05", quantity: 16 },
      ],
    },
    expected: {
      recentAdu: 16,
      baselineAdu: 4,
      demandSurgeRatio: 4,
      reasonCodes: [],
    },
    explanation:
      "When both recent and baseline windows are explicitly supplied (disjoint 7-day windows), recentAdu = 112 / 7 = 16.0, baselineAdu = 28 / 7 = 4.0, and demandSurgeRatio = 16 / 4 = 4.0.",
    boundaryConditions: [
      "Disjoint recent and baseline windows prevent recent spike from inflating its own baseline.",
      "Matches the 4.0x surge pattern in seeded Scenario 6 (DEMO-F / SYN-MED-07).",
    ],
  },
  {
    id: "DS-02-STEADY-DEMAND-NO-SURGE",
    category: "DEMAND_SURGES",
    title: "Constant consumption yields demandSurgeRatio = 1.0",
    status: "DETERMINISTIC",
    specReferences: ["docs/ALGORITHMS.md §6 line 93"],
    input: {
      asOf: FIXED_TEST_AS_OF,
      recentWindowDays: 3,
      baselineWindowDays: 4,
      excludeRecentFromBaseline: true,
      baselineObservations: [
        { date: "2026-11-29", quantity: 10 },
        { date: "2026-11-30", quantity: 10 },
        { date: "2026-12-01", quantity: 10 },
        { date: "2026-12-02", quantity: 10 },
      ],
      recentObservations: [
        { date: "2026-12-03", quantity: 10 },
        { date: "2026-12-04", quantity: 10 },
        { date: "2026-12-05", quantity: 10 },
      ],
    },
    expected: {
      recentAdu: 10,
      baselineAdu: 10,
      demandSurgeRatio: 1,
      reasonCodes: [],
    },
    explanation:
      "Recent ADU (10) equals baseline ADU (10), so ratio = 10 / 10 = 1.0 (no surge).",
    boundaryConditions: [
      "Different window lengths (3 days vs 4 days) must compare per-day averages (ADU), not raw window sums (30 vs 40).",
    ],
  },
  {
    id: "DS-03-DEMAND-DROP-BELOW-BASELINE",
    category: "DEMAND_SURGES",
    title: "Recent demand below baseline produces ratio < 1.0 without negative values",
    status: "DETERMINISTIC",
    specReferences: ["docs/ALGORITHMS.md §6 line 93"],
    input: {
      asOf: FIXED_TEST_AS_OF,
      recentWindowDays: 3,
      baselineWindowDays: 3,
      excludeRecentFromBaseline: true,
      baselineObservations: [
        { date: "2026-11-30", quantity: 12 },
        { date: "2026-12-01", quantity: 12 },
        { date: "2026-12-02", quantity: 12 },
      ],
      recentObservations: [
        { date: "2026-12-03", quantity: 6 },
        { date: "2026-12-04", quantity: 6 },
        { date: "2026-12-05", quantity: 6 },
      ],
    },
    expected: {
      recentAdu: 6,
      baselineAdu: 12,
      demandSurgeRatio: 0.5,
      reasonCodes: [],
    },
    explanation:
      "Recent ADU (6) divided by baseline ADU (12) yields 0.5. Ratio remains positive and below 1.0 when demand declines.",
    boundaryConditions: [
      "Recent demand drops 50% below baseline; ensures surge ratio is never clamped up to 1.0 before normalization.",
    ],
  },
  {
    id: "DS-04-ZERO-BASELINE-AND-UNSPECIFIED-DEFAULTS",
    category: "DEMAND_SURGES",
    title: "Zero baseline with positive recent demand and unspecified default window/threshold/normalization",
    status: "AMBIGUOUS_BUSINESS_RULE",
    specReferences: [
      "docs/ALGORITHMS.md §6 lines 93, 98-104",
      "docs/IMPLEMENTATION_CONTRACT.md §6",
    ],
    input: {
      asOf: FIXED_TEST_AS_OF,
      baselineObservations: [
        { date: "2026-11-29", quantity: 0 },
        { date: "2026-11-30", quantity: 0 },
        { date: "2026-12-01", quantity: 0 },
        { date: "2026-12-02", quantity: 0 },
      ],
      recentObservations: [
        { date: "2026-12-03", quantity: 8 },
        { date: "2026-12-04", quantity: 8 },
        { date: "2026-12-05", quantity: 8 },
      ],
    },
    expected: null,
    ambiguity: {
      ambiguityId: "AMB-07",
      title: "Demand surge default windows, classification threshold, normalization curve, and zero-baseline handling",
      conflictingOrMissingRule:
        "ALGORITHMS.md §6 defines demandSurge only as 'ratio of recent demand to baseline' without specifying: (1) default recent vs baseline window lengths (e.g., 7d vs prior 23d/30d/83d, overlapping vs disjoint), (2) the ratio threshold that triggers a surge flag (1.5x vs 2.0x), (3) how raw ratio maps into [0, 1] for priorityScore, or (4) what to return when baselineAdu === 0 and recentAdu > 0 (division by zero).",
      sourceDocs: [
        "docs/ALGORITHMS.md §6",
        "docs/IMPLEMENTATION_CONTRACT.md §6",
        "tests/fixtures/scenario-verifier.ts (uses 7d vs prior 83d and >= 2.0x, unratified in contract)",
      ],
      candidateInterpretations: [
        "Return demandSurgeRatio = null + DEMAND_SURGE_BASELINE_ZERO uncertainty flag (never Infinity).",
        "Cap normalized surge score at 1.0 when baseline = 0 and recent > 0, emitting NEW_DEMAND_SPIKE.",
      ],
      blockingQuestion:
        "What are the authoritative default recent/baseline windows, surge classification threshold, [0, 1] normalization formula, and zero-baseline fallback rule?",
    },
    explanation:
      "Baseline ADU is 0 while recent ADU is 8. Computing 8 / 0 would yield Infinity, violating deterministic JSON/DTO safety. Expected result is withheld until zero-baseline and default surge window rules are approved.",
    boundaryConditions: [
      "baselineAdu === 0 and recentAdu > 0 (division-by-zero boundary).",
      "Must also specify baselineAdu === 0 and recentAdu === 0 (0 / 0).",
    ],
  },
];
