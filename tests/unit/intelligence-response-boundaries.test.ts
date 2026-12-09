import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fetchStockoutRisks,
  fetchStockoutDetail,
  recalculateStockoutForecasts,
} from "@/components/intelligence/stockout/api-client";
import { MOCK_STOCKOUT_RISK_ITEMS } from "@/components/intelligence/stockout/mock-stockout-data";
import {
  fetchExpiryIntelligence,
  fetchEmergencyIntelligence,
  triggerIntelligenceRecalculate,
  submitRedistributionProposal,
} from "@/components/intelligence/api-client";

const fixture = MOCK_STOCKOUT_RISK_ITEMS[0];
const filters = {
  facilityId: null,
  medicineId: null,
  priority: "ALL" as const,
  conditionStatus: "ALL" as const,
  horizon: 14 as const,
  query: "",
};
afterEach(() => vi.unstubAllGlobals());

describe("live stockout response integrity", () => {
  it.each([
    { ...fixture, isMockFixture: false, facility: null },
    { ...fixture, isMockFixture: false, inventory: null },
    {
      ...fixture,
      isMockFixture: false,
      forecast: { ...fixture.forecast, daysOfSupply: "4" },
    },
    { ...fixture, isMockFixture: false, confirmedInboundSupply: [null] },
  ])(
    "rejects invalid nested fields before filtering or presentation",
    async (item) => {
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => Response.json({ data: [item] })),
      );
      await expect(
        fetchStockoutRisks(filters, [], { allowMockFallback: false }),
      ).rejects.toMatchObject({ code: "INVALID_INTELLIGENCE_RESPONSE" });
    },
  );
  it("does not relabel a server-supplied preview fixture as live data", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ data: [fixture] })),
    );
    await expect(
      fetchStockoutRisks(filters, [], { allowMockFallback: false }),
    ).rejects.toMatchObject({ code: "INVALID_INTELLIGENCE_RESPONSE" });
  });
  it("rejects a detail with a historicalConsumption property but no forecast", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ data: { historicalConsumption: [] } })),
    );
    await expect(
      fetchStockoutDetail(fixture.facility.id, fixture.medicine.id, null),
    ).rejects.toMatchObject({ code: "INVALID_INTELLIGENCE_RESPONSE" });
  });
  it("does not report an invalid recalculation response as completed", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ data: {} })),
    );
    await expect(recalculateStockoutForecasts({})).rejects.toMatchObject({
      code: "INVALID_INTELLIGENCE_RESPONSE",
    });
  });
  it("preserves structured recalculation 404 errors and request context", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json(
          {
            error: {
              code: "NOT_FOUND",
              message: "Requested facility is absent",
              requestId: "recalculate-404",
            },
          },
          { status: 404 },
        ),
      ),
    );
    await expect(recalculateStockoutForecasts({})).rejects.toMatchObject({
      code: "NOT_FOUND",
      requestId: "recalculate-404",
    });
  });
  it("keeps explicit unmounted-endpoint previews labelled as previews", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 404 })),
    );
    const result = await fetchStockoutRisks(filters, [fixture], {
      allowMockFallback: true,
    });
    expect(result.meta.source).toBe("MOCK_PREVIEW");
    expect(result.items[0].isMockFixture).toBe(true);
  });
});

describe("live expiry and emergency response integrity", () => {
  const scope = {
    userId: fixture.facility.id,
    roles: ["PLATFORM_ADMIN" as const],
    facilityIds: [],
    isAdmin: true,
    scenarioAsOf: fixture.asOf,
  };
  it("rejects a null expiry row instead of fabricating zero-stock RELEASED inventory", async () => {
    await expect(
      fetchExpiryIntelligence({
        scope,
        fetchImpl: async () =>
          Response.json({ data: { asOf: fixture.asOf, batches: [null] } }),
      }),
    ).rejects.toMatchObject({ code: "INVALID_INTELLIGENCE_RESPONSE" });
  });
  it("rejects a null donor candidate before emergency triage exposes it as live", async () => {
    await expect(
      fetchEmergencyIntelligence({
        scope,
        fetchImpl: async () =>
          Response.json({
            data: { asOf: fixture.asOf, alerts: [{ donorCandidates: [null] }] },
          }),
      }),
    ).rejects.toMatchObject({ code: "INVALID_INTELLIGENCE_RESPONSE" });
  });
  it("does not report an empty recalculation result as completed", async () => {
    await expect(
      triggerIntelligenceRecalculate({
        fetchImpl: async () => Response.json({ data: {} }),
      }),
    ).rejects.toMatchObject({ code: "INVALID_INTELLIGENCE_RESPONSE" });
  });
  it("does not report a proposal without a transfer DTO as created", async () => {
    await expect(
      submitRedistributionProposal({
        donorFacilityId: "10000000-0000-4000-8000-000000000001",
        recipientFacilityId: "10000000-0000-4000-8000-000000000002",
        medicineId: "10000000-0000-4000-8000-000000000003",
        proposedQuantity: 10,
        reason: "Synthetic rescue",
        idempotencyKey: "rescue-0001",
        fetchImpl: async () => Response.json({ data: {} }),
      }),
    ).rejects.toMatchObject({ code: "INVALID_INTELLIGENCE_RESPONSE" });
  });
});
