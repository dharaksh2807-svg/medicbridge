import { describe, expect, it } from "vitest";
import {
  normalizeApiRecommendation,
  RedistributionApiError,
} from "@/components/redistribution/api-client";
import { MOCK_REDISTRIBUTION_RECORDS } from "@/components/redistribution/mock-redistribution-fixtures";

describe("redistribution authoritative API boundary", () => {
  const fixture = MOCK_REDISTRIBUTION_RECORDS[0];
  it("preserves live enrichment even when its identity matches a historical fixture", () => {
    const donor = fixture.recommendation.candidates[0].donorFacility.id;
    const live = {
      ...fixture,
      dataSource: "api",
      recipientContext: {
        ...fixture.recipientContext,
        usableAvailableQuantity: 987,
      },
      candidateDetails: {
        ...fixture.candidateDetails,
        [donor]: {
          ...fixture.candidateDetails[donor],
          donorUsableQuantity: 765,
        },
      },
    };
    const result = normalizeApiRecommendation(live);
    expect(result.recipientContext.usableAvailableQuantity).toBe(987);
    expect(result.candidateDetails[donor].donorUsableQuantity).toBe(765);
    expect(result.recommendation.candidates.map((c) => c.rankScore)).toEqual(
      live.recommendation.candidates.map((c) => c.rankScore),
    );
  });
  it.each([
    { recipientFacility: { id: "bad" } },
    { medicine: { displayName: 17 } },
    {
      explanation: {
        ...fixture.explanation,
        facts: { nested: { invented: 1 } },
      },
    },
  ])("rejects malformed live enrichment consistently", (patch) => {
    expect(() => normalizeApiRecommendation({ ...fixture, ...patch })).toThrow(
      RedistributionApiError,
    );
  });
  it.each([
    null,
    {},
    {
      ...fixture.recommendation,
      candidates: [
        {
          ...fixture.recommendation.candidates[0],
          transferableQuantity: "invented",
        },
      ],
    },
    { ...fixture.recommendation, requiredQuantity: -1 },
  ])(
    "rejects malformed authoritative recommendations with the stable API error type",
    (value) => {
      expect(() => normalizeApiRecommendation(value)).toThrow(
        RedistributionApiError,
      );
    },
  );

  it("P1 data integrity: does not contaminate live bare RecommendationDTO with mock fixture enrichments", () => {
    const normalized = normalizeApiRecommendation(fixture.recommendation);
    expect(normalized.code).toBe(
      `REC-${fixture.recommendation.id.slice(0, 8).toUpperCase()}`,
    );
    expect(normalized.recipientFacility.name).not.toBe(
      fixture.recipientFacility.name,
    );
    expect(normalized.recipientContext.usableAvailableQuantity).toBe(0);
    expect(normalized.explanation.text).not.toBe(fixture.explanation.text);
  });
});
