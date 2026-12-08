import {
  type CoreAlgorithmFixture,
  type MedicineCriticality,
  type UrgencyTier,
} from "./types";

export type EmergencyCandidateInput = {
  id: string;
  urgencyTier?: UrgencyTier;
  medicineConfiguredCriticality: MedicineCriticality;
  policyCriticalityOverride: MedicineCriticality | null;
  daysOfSupply: number | null;
  demandSurgeRatio: number | null;
  factors: {
    stockoutUrgency: number | null;
    medicineCriticality: number | null;
    demandSurge: number | null;
    serviceDependency: number | null;
  };
};

export type EmergencyPriorityInput = {
  weights: {
    stockoutUrgency: number;
    medicineCriticality: number;
    demandSurge: number;
    serviceDependency: number;
  };
  candidates: EmergencyCandidateInput[];
};

export type EmergencyPriorityExpected = {
  orderedIds?: string[];
  effectiveCriticalityById?: Record<string, MedicineCriticality>;
  clampedScoreById?: Record<string, number | null>;
  uncertaintyFlagsById?: Record<string, string[]>;
};

export const EMERGENCY_PRIORITY_FIXTURES: readonly CoreAlgorithmFixture<
  EmergencyPriorityInput,
  EmergencyPriorityExpected
>[] = [
  {
    id: "EP-01-LEXICOGRAPHIC-TIER-PRECEDES-SCORE",
    category: "EMERGENCY_PRIORITY",
    title: "Hard UrgencyTier ordering always overrides a higher weighted score on a lower tier",
    status: "DETERMINISTIC",
    specReferences: [
      "docs/ALGORITHMS.md §6, §12 rule 8",
      "docs/IMPLEMENTATION_CONTRACT.md §6 ('lexicographic by urgency tier then clamped weighted score [0,1]')",
    ],
    input: {
      weights: {
        stockoutUrgency: 0.4,
        medicineCriticality: 0.3,
        demandSurge: 0.15,
        serviceDependency: 0.15,
      },
      candidates: [
        {
          id: "cand-high-tier-high-score",
          urgencyTier: "HIGH",
          medicineConfiguredCriticality: "CRITICAL",
          policyCriticalityOverride: null,
          daysOfSupply: 4,
          demandSurgeRatio: 3.0,
          factors: {
            stockoutUrgency: 0.9,
            medicineCriticality: 1.0,
            demandSurge: 1.0,
            serviceDependency: 1.0,
          },
        },
        {
          id: "cand-critical-tier-low-score",
          urgencyTier: "CRITICAL_IMMINENT",
          medicineConfiguredCriticality: "NORMAL",
          policyCriticalityOverride: null,
          daysOfSupply: 1,
          demandSurgeRatio: 1.0,
          factors: {
            stockoutUrgency: 0.8,
            medicineCriticality: 0.4,
            demandSurge: 0.1,
            serviceDependency: 0.2,
          },
        },
        {
          id: "cand-low-tier",
          urgencyTier: "LOW",
          medicineConfiguredCriticality: "LOW",
          policyCriticalityOverride: null,
          daysOfSupply: 20,
          demandSurgeRatio: 1.0,
          factors: {
            stockoutUrgency: 0.1,
            medicineCriticality: 0.2,
            demandSurge: 0.1,
            serviceDependency: 0.1,
          },
        },
        {
          id: "cand-moderate-tier",
          urgencyTier: "MODERATE",
          medicineConfiguredCriticality: "HIGH",
          policyCriticalityOverride: null,
          daysOfSupply: 7,
          demandSurgeRatio: 1.2,
          factors: {
            stockoutUrgency: 0.5,
            medicineCriticality: 0.75,
            demandSurge: 0.3,
            serviceDependency: 0.5,
          },
        },
      ],
    },
    expected: {
      orderedIds: [
        "cand-critical-tier-low-score",
        "cand-high-tier-high-score",
        "cand-moderate-tier",
        "cand-low-tier",
      ],
      clampedScoreById: {
        "cand-critical-tier-low-score": 0.485,
        "cand-high-tier-high-score": 0.96,
        "cand-moderate-tier": 0.545,
        "cand-low-tier": 0.13,
      },
    },
    explanation:
      "cand-critical-tier-low-score has weighted score 0.4*0.8 + 0.3*0.4 + 0.15*0.1 + 0.15*0.2 = 0.485, which is much lower than cand-high-tier-high-score (0.96). Under IMPLEMENTATION_CONTRACT.md §6, UrgencyTier (CRITICAL_IMMINENT > HIGH > MODERATE > LOW) strictly precedes weighted score.",
    boundaryConditions: [
      "Tests all 4 canonical UrgencyTier values in scrambled input order.",
      "Lower-tier candidate has nearly double the weighted score of the CRITICAL_IMMINENT candidate.",
      "Weights sum exactly to 1.0 (0.4 + 0.3 + 0.15 + 0.15).",
    ],
  },
  {
    id: "EP-02-SAME-TIER-WEIGHTED-TIE-BREAK",
    category: "EMERGENCY_PRIORITY",
    title: "Same UrgencyTier candidates are ordered by clamped weighted score descending",
    status: "DETERMINISTIC",
    specReferences: [
      "docs/ALGORITHMS.md §6, §12 rule 8",
      "docs/IMPLEMENTATION_CONTRACT.md §6",
    ],
    input: {
      weights: {
        stockoutUrgency: 0.4,
        medicineCriticality: 0.3,
        demandSurge: 0.15,
        serviceDependency: 0.15,
      },
      candidates: [
        {
          id: "cand-b",
          urgencyTier: "HIGH",
          medicineConfiguredCriticality: "HIGH",
          policyCriticalityOverride: null,
          daysOfSupply: 4,
          demandSurgeRatio: 1.0,
          factors: {
            stockoutUrgency: 0.6,
            medicineCriticality: 0.7,
            demandSurge: 0.2,
            serviceDependency: 0.4,
          },
        },
        {
          id: "cand-a",
          urgencyTier: "HIGH",
          medicineConfiguredCriticality: "CRITICAL",
          policyCriticalityOverride: null,
          daysOfSupply: 3.5,
          demandSurgeRatio: 1.5,
          factors: {
            stockoutUrgency: 0.7,
            medicineCriticality: 1.0,
            demandSurge: 0.5,
            serviceDependency: 0.6,
          },
        },
      ],
    },
    expected: {
      orderedIds: ["cand-a", "cand-b"],
      clampedScoreById: {
        "cand-a": 0.745,
        "cand-b": 0.54,
      },
    },
    explanation:
      "Both candidates are in HIGH tier. cand-a scores 0.4*0.7 + 0.3*1.0 + 0.15*0.5 + 0.15*0.6 = 0.745; cand-b scores 0.4*0.6 + 0.3*0.7 + 0.15*0.2 + 0.15*0.4 = 0.54. Higher score ranks first.",
    boundaryConditions: [
      "Equal UrgencyTier exercises the tie-breaker branch.",
      "Exact finite decimal arithmetic with zero floating-point ambiguity.",
    ],
  },
  {
    id: "EP-03-SCORE-CLAMPING-AND-CRITICALITY-OVERRIDE",
    category: "EMERGENCY_PRIORITY",
    title: "Weighted score is clamped to [0, 1] and StockPolicy.criticalityOverride takes precedence",
    status: "DETERMINISTIC",
    specReferences: [
      "docs/ALGORITHMS.md §6, §12 rule 8 ('clamped weighted score [0,1]')",
      "prisma/schema.prisma (StockPolicy.criticalityOverride)",
    ],
    input: {
      weights: {
        stockoutUrgency: 0.4,
        medicineCriticality: 0.3,
        demandSurge: 0.15,
        serviceDependency: 0.15,
      },
      candidates: [
        {
          id: "cand-over-one",
          urgencyTier: "CRITICAL_IMMINENT",
          medicineConfiguredCriticality: "NORMAL",
          policyCriticalityOverride: "CRITICAL",
          daysOfSupply: 0.5,
          demandSurgeRatio: 5.0,
          factors: {
            stockoutUrgency: 1.2,
            medicineCriticality: 1.0,
            demandSurge: 2.0,
            serviceDependency: 1.0,
          },
        },
        {
          id: "cand-below-zero",
          urgencyTier: "LOW",
          medicineConfiguredCriticality: "LOW",
          policyCriticalityOverride: null,
          daysOfSupply: 60,
          demandSurgeRatio: 0.5,
          factors: {
            stockoutUrgency: -0.2,
            medicineCriticality: 0.0,
            demandSurge: -0.1,
            serviceDependency: 0.0,
          },
        },
      ],
    },
    expected: {
      orderedIds: ["cand-over-one", "cand-below-zero"],
      effectiveCriticalityById: {
        "cand-over-one": "CRITICAL",
        "cand-below-zero": "LOW",
      },
      clampedScoreById: {
        "cand-over-one": 1,
        "cand-below-zero": 0,
      },
    },
    explanation:
      "Raw score for cand-over-one is 0.4*1.2 + 0.3*1.0 + 0.15*2.0 + 0.15*1.0 = 1.23 -> clamped to 1.0. Raw score for cand-below-zero is -0.095 -> clamped to 0.0. StockPolicy.criticalityOverride ('CRITICAL') overrides Medicine.configuredCriticality ('NORMAL').",
    boundaryConditions: [
      "Raw weighted sum > 1.0 clamps at exact upper bound 1.0.",
      "Raw weighted sum < 0.0 clamps at exact lower bound 0.0.",
      "Non-null criticalityOverride supersedes configuredCriticality; null falls back to configuredCriticality.",
    ],
  },
  {
    id: "EP-04-TIER-CUTOFFS-AND-MISSING-FACTOR-AMBIGUITY",
    category: "EMERGENCY_PRIORITY",
    title: "UrgencyTier threshold cutoffs, default weights, and missing-factor scoring behavior",
    status: "AMBIGUOUS_BUSINESS_RULE",
    specReferences: [
      "docs/ALGORITHMS.md §6 lines 88-104",
      "docs/IMPLEMENTATION_CONTRACT.md §6",
    ],
    input: {
      weights: {
        stockoutUrgency: 0.4,
        medicineCriticality: 0.3,
        demandSurge: 0.15,
        serviceDependency: 0.15,
      },
      candidates: [
        {
          id: "cand-missing-surge",
          medicineConfiguredCriticality: "CRITICAL",
          policyCriticalityOverride: null,
          daysOfSupply: 2.5,
          demandSurgeRatio: null,
          factors: {
            stockoutUrgency: 0.85,
            medicineCriticality: 1.0,
            demandSurge: null,
            serviceDependency: 0.8,
          },
        },
      ],
    },
    expected: null,
    ambiguity: {
      ambiguityId: "AMB-08",
      title: "UrgencyTier days-of-supply cutoffs, default weights, criticality mapping, and missing-factor score rule",
      conflictingOrMissingRule:
        "ALGORITHMS.md §6 requires an uncertainty flag when key data is missing and forbids silently treating missing values as zero, and IMPLEMENTATION_CONTRACT.md §6 locks the 4-tier lexicographic ordering. However, neither document locks: (1) the exact daysOfSupply/criticality/surge thresholds for CRITICAL_IMMINENT vs HIGH vs MODERATE vs LOW, (2) default weights (w1..w4) and criticality-to-[0,1] numeric map, or (3) whether priorityScore with a missing factor re-normalizes remaining weights over (1 - w_missing) or returns null.",
      sourceDocs: [
        "docs/ALGORITHMS.md §6",
        "docs/IMPLEMENTATION_CONTRACT.md §6",
        "tests/fixtures/scenario-verifier.ts lines 196-216 (unratified tier heuristic)",
      ],
      candidateInterpretations: [
        "Re-normalize weights over available factors: (0.4*0.85 + 0.3*1.0 + 0.15*0.8) / 0.85 = 0.8941 + emit DEMAND_SURGE_DATA_MISSING.",
        "Return priorityScore = null + emit DEMAND_SURGE_DATA_MISSING and rank incomplete scores after complete scores within the same tier.",
      ],
      blockingQuestion:
        "What are the authoritative UrgencyTier threshold cutoffs, default factor weights, criticality numeric map, and missing-factor score policy (weight re-normalization vs null score)?",
    },
    explanation:
      "At daysOfSupply = 2.5 with CRITICAL medicine and missing demandSurge (null), both the assigned UrgencyTier and the numeric priorityScore depend on unratified cutoffs and missing-factor handling. Expected output is withheld rather than invented.",
    boundaryConditions: [
      "Missing factor is explicitly null (must NEVER be coerced to 0).",
      "daysOfSupply = 2.5 sits right in the contested 2–3 day CRITICAL boundary.",
    ],
  },
];
