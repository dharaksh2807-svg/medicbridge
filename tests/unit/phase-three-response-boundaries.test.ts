import { describe, expect, it } from "vitest";
import {
  fetchLogisticsNetworkSnapshot,
  evaluateCorridorRoute,
} from "@/components/logistics/api-client";
import { fetchRedistributionRecommendationDetail } from "@/components/redistribution/api-client";
import { MOCK_REDISTRIBUTION_RECORDS } from "@/components/redistribution/mock-redistribution-fixtures";

const scope = {
  userId: "10000000-0000-4000-8000-000000000001",
  roles: ["PLATFORM_ADMIN" as const],
  facilityIds: [],
  isAdmin: true,
  scenarioAsOf: "2026-12-06T00:00:00.000Z",
};
const network = {
  asOf: scope.scenarioAsOf,
  currency: "INR",
  dataSource: "api",
  facilities: [],
  shortages: [],
  activeTransfers: [],
  corridors: [],
  transportProfiles: [],
  routingHealth: "UNAVAILABLE",
};

describe("logistics nested response boundaries", () => {
  it.each(["activeTransfers", "corridors", "transportProfiles"])(
    "rejects null entries in %s before map/list rendering",
    async (field) => {
      await expect(
        fetchLogisticsNetworkSnapshot({
          scope,
          fetchImpl: async () =>
            Response.json({ data: { ...network, [field]: [null] } }),
        }),
      ).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
    },
  );
  it("validates optional route geometry before exposing it as waypoint tuples", async () => {
    const fixture = MOCK_REDISTRIBUTION_RECORDS[0];
    const origin = fixture.recommendation.candidates[0].donorFacility;
    await expect(
      evaluateCorridorRoute({
        origin,
        destination: fixture.recipientFacility,
        fetchImpl: async () =>
          Response.json({
            data: {
              ...fixture.recommendation.candidates[0].route,
              waypoints: "invalid geometry",
            },
          }),
      }),
    ).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  });
});

describe("redistribution nested response boundaries", () => {
  it.each(["batchDetails", "rankFactorLabels"])(
    "rejects null %s entries before candidate comparison",
    async (field) => {
      const fixture = MOCK_REDISTRIBUTION_RECORDS[0];
      const donorId = fixture.recommendation.candidates[0].donorFacility.id;
      const record = {
        ...fixture,
        dataSource: "api",
        operationsAvailable: true,
        candidateDetails: {
          ...fixture.candidateDetails,
          [donorId]: { ...fixture.candidateDetails[donorId], [field]: [null] },
        },
      };
      await expect(
        fetchRedistributionRecommendationDetail({
          id: fixture.recommendation.id,
          scope,
          fetchImpl: async () => Response.json({ data: record }),
        }),
      ).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
    },
  );
});
