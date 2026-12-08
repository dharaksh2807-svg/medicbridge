import { describe, expect, it } from "vitest";
import {
  inTransitQuantity,
  usableQuantity,
} from "../../../src/domain/inventory/quantities";
import {
  ALL_CORE_ALGORITHM_FIXTURES,
  AMBIGUOUS_BUSINESS_RULES,
  AMBIGUOUS_CORE_FIXTURES,
  DETERMINISTIC_CORE_FIXTURES,
  HIGHEST_RISK_UNTESTED_CASES,
  PHASE1_AND_OPERATIONAL_REGRESSION_FIXTURES,
  type CoreAlgorithmCategory,
} from "./index";

const REQUIRED_CATEGORIES: CoreAlgorithmCategory[] = [
  "STOCKOUT_FORECASTING",
  "SAFETY_STOCK_BREACHES",
  "EXPIRY_FEFO",
  "DEMAND_SURGES",
  "EMERGENCY_PRIORITY",
  "INCOMING_SUPPLY",
  "MISSING_INCOMPLETE_DATA",
  "OPERATIONAL_AND_PHASE1_REGRESSION",
];

describe("Phase 2I core algorithm & operational regression fixtures integrity", () => {
  it("covers all 8 required regression fixture categories", () => {
    const present = new Set(ALL_CORE_ALGORITHM_FIXTURES.map((f) => f.category));
    for (const category of REQUIRED_CATEGORIES) {
      expect(present.has(category)).toBe(true);
    }
  });

  it("enforces unique IDs, non-empty explanations, spec references, and boundary conditions", () => {
    const ids = new Set<string>();
    for (const fixture of ALL_CORE_ALGORITHM_FIXTURES) {
      expect(ids.has(fixture.id)).toBe(false);
      ids.add(fixture.id);
      expect(fixture.title.trim().length).toBeGreaterThan(0);
      expect(fixture.explanation.trim().length).toBeGreaterThan(0);
      expect(fixture.specReferences.length).toBeGreaterThan(0);
      expect(fixture.boundaryConditions.length).toBeGreaterThan(0);
    }
  });

  it("strictly separates deterministic fixtures from ambiguous business rules (never invents expected results)", () => {
    for (const fixture of DETERMINISTIC_CORE_FIXTURES) {
      expect(fixture.expected).not.toBeNull();
      expect(fixture.ambiguity).toBeUndefined();
    }

    for (const fixture of AMBIGUOUS_CORE_FIXTURES) {
      expect(fixture.expected).toBeNull();
      expect(fixture.ambiguity).toBeDefined();
      expect(fixture.ambiguity!.ambiguityId).toMatch(/^AMB-\d{2}$/);
      expect(fixture.ambiguity!.candidateInterpretations.length).toBeGreaterThanOrEqual(2);
      expect(fixture.ambiguity!.blockingQuestion.trim().length).toBeGreaterThan(0);
    }

    expect(AMBIGUOUS_BUSINESS_RULES.length).toBe(AMBIGUOUS_CORE_FIXTURES.length);
  });

  it("links every highest-risk untested case to valid fixture IDs", () => {
    const fixtureIds = new Set(ALL_CORE_ALGORITHM_FIXTURES.map((f) => f.id));
    expect(HIGHEST_RISK_UNTESTED_CASES.length).toBeGreaterThanOrEqual(5);
    for (const risk of HIGHEST_RISK_UNTESTED_CASES) {
      expect(risk.linkedFixtureIds.length).toBeGreaterThan(0);
      for (const linkedId of risk.linkedFixtureIds) {
        expect(fixtureIds.has(linkedId)).toBe(true);
      }
    }
  });

  it("verifies Phase 1 usableQuantity() and inTransitQuantity() against OP-06 regression fixture", () => {
    const op06 = PHASE1_AND_OPERATIONAL_REGRESSION_FIXTURES.find(
      (f) => f.id === "OP-06-PHASE1-QUANTITIES-CONTRACT-REGRESSION",
    )!;
    const p = op06.input.payload as {
      asOfFacilityDate: string;
      releasedUnexpiredBatch: Parameters<typeof usableQuantity>[0];
      releasedExpiredYesterdayBatch: Parameters<typeof usableQuantity>[0];
      unreleasedBatch: Parameters<typeof usableQuantity>[0];
      shipmentLine: Parameters<typeof inTransitQuantity>[0];
    };
    const exp = op06.expected!.expectedOutcome as {
      releasedUnexpiredUsable: number;
      releasedExpiredYesterdayUsable: number;
      unreleasedUsable: number;
      inTransitRemaining: number;
    };

    expect(usableQuantity(p.releasedUnexpiredBatch, p.asOfFacilityDate)).toBe(
      exp.releasedUnexpiredUsable,
    );
    expect(
      usableQuantity(p.releasedExpiredYesterdayBatch, p.asOfFacilityDate),
    ).toBe(exp.releasedExpiredYesterdayUsable);
    expect(usableQuantity(p.unreleasedBatch, p.asOfFacilityDate)).toBe(
      exp.unreleasedUsable,
    );
    expect(inTransitQuantity(p.shipmentLine)).toBe(exp.inTransitRemaining);

    const op03 = PHASE1_AND_OPERATIONAL_REGRESSION_FIXTURES.find(
      (f) => f.id === "OP-03-INVALID-INPUTS-AND-BUCKET-INVARIANTS",
    )!;
    const badLine = (
      op03.input.payload as {
        overAccountedShipmentLine: Parameters<typeof inTransitQuantity>[0];
      }
    ).overAccountedShipmentLine;
    expect(() => inTransitQuantity(badLine)).toThrow(
      /Accounted quantity exceeds dispatch/,
    );
  });
});
