import { afterEach, describe, expect, it, vi } from "vitest";
import {
  stockoutQuerySchema,
  expiryQuerySchema,
  emergencyQuerySchema,
} from "@/contracts/intelligence";
import {
  fetchStockoutRisks,
  fetchStockoutDetail,
  StockoutApiError,
} from "@/components/intelligence/stockout/api-client";
import {
  fetchExpiryIntelligence,
  fetchEmergencyIntelligence,
  IntelligenceApiError,
  sortEmergencyAlertsDeterministically,
} from "@/components/intelligence/api-client";
import { MOCK_STOCKOUT_RISK_ITEMS } from "@/components/intelligence/stockout/mock-stockout-data";
import { MOCK_EMERGENCY_ALERTS } from "@/components/intelligence/mock-intelligence-fixtures";
import {
  getIntelligenceSnapshot,
  recalculateIntelligence,
} from "@/server/services/intelligence";
import { fixedClock } from "@/server/clock";
import type { ServiceContext } from "@/server/services/context";

const filters = {
  facilityId: null,
  medicineId: null,
  priority: "ALL" as const,
  conditionStatus: "ALL" as const,
  horizon: 14 as const,
  query: "",
};
const scope = {
  userId: "unit-user",
  roles: ["PLATFORM_ADMIN" as const],
  facilityIds: [],
  isAdmin: true,
  scenarioAsOf: "2026-12-06T00:00:00.000Z",
};
afterEach(() => vi.unstubAllGlobals());

describe("Phase 2L production intelligence boundaries", () => {
  it("preserves canonical server queue order ahead of presentation score sorting", () => {
    const base = MOCK_EMERGENCY_ALERTS[0];
    const result = sortEmergencyAlertsDeterministically([
      { ...base, id: "second", priorityRank: 2, urgencyScore: 1 },
      { ...base, id: "first", priorityRank: 1, urgencyScore: 0.1 },
    ]);
    expect(result.map((a) => a.id)).toEqual(["first", "second"]);
  });
  it("validates bounded and module-specific queries", () => {
    expect(
      stockoutQuerySchema.parse({ horizonDays: "30", priority: "CRITICAL" })
        .horizonDays,
    ).toBe(30);
    expect(stockoutQuerySchema.safeParse({ horizonDays: "91" }).success).toBe(
      false,
    );
    expect(
      stockoutQuerySchema.safeParse({ facilityId: "not-a-uuid" }).success,
    ).toBe(false);
    expect(expiryQuerySchema.safeParse({ withinDays: "-1" }).success).toBe(
      false,
    );
    expect(
      emergencyQuerySchema.safeParse({ priority: "CRITICAL" }).success,
    ).toBe(false);
    expect(
      stockoutQuerySchema.safeParse({ includeForeignLedger: "true" }).success,
    ).toBe(false);
  });

  it("production stockout mode rejects 404 even when preview fixtures exist", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status: 404 })),
    );
    await expect(
      fetchStockoutRisks(filters, MOCK_STOCKOUT_RISK_ITEMS, {
        allowMockFallback: false,
      }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("production stockout mode rejects network errors without returning fixture rows", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("unreachable")));
    await expect(
      fetchStockoutRisks(filters, MOCK_STOCKOUT_RISK_ITEMS, {
        allowMockFallback: false,
      }),
    ).rejects.toThrow("unreachable");
  });

  it("production stockout mode refuses a partial forecast that would otherwise borrow mock inventory", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          Response.json({ data: [MOCK_STOCKOUT_RISK_ITEMS[0].forecast] }),
        ),
    );
    await expect(
      fetchStockoutRisks(filters, MOCK_STOCKOUT_RISK_ITEMS, {
        allowMockFallback: false,
      }),
    ).rejects.toMatchObject({ code: "INVALID_INTELLIGENCE_RESPONSE" });
  });

  it("forwards the requested projection horizon and preserves real empty-list metadata", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        Response.json({
          data: [],
          asOf: "2026-12-08T00:00:00.000Z",
          unavailable: [{ reasonCodes: ["STOCK_POLICY_MISSING"] }],
        }),
      );
    vi.stubGlobal("fetch", fetchMock);
    const result = await fetchStockoutRisks(filters, [], {
      allowMockFallback: false,
    });
    expect(fetchMock.mock.calls[0][0]).toContain("horizonDays=14");
    expect(result.items).toEqual([]);
    expect(result.meta.asOf).toBe("2026-12-08T00:00:00.000Z");
    expect(result.meta.notice).toContain("1 facility-medicine pairs");
  });

  it("production detail mode rejects absent detail instead of using a fixture", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status: 404 })),
    );
    await expect(
      fetchStockoutDetail("facility", "medicine", null, {
        allowMockFallback: false,
      }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("production expiry mode rejects 404 and malformed success payloads", async () => {
    const missing = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 404 }));
    await expect(
      fetchExpiryIntelligence({
        scope,
        allowMockFallback: false,
        fetchImpl: missing,
      }),
    ).rejects.toMatchObject({ status: 404 });
    const malformed = vi.fn().mockResolvedValue(Response.json({ data: {} }));
    await expect(
      fetchExpiryIntelligence({
        scope,
        allowMockFallback: false,
        fetchImpl: malformed,
      }),
    ).rejects.toMatchObject({ code: "INVALID_INTELLIGENCE_RESPONSE" });
  });

  it("production emergency mode rejects an unavailable endpoint", async () => {
    const missing = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 501 }));
    await expect(
      fetchEmergencyIntelligence({
        scope,
        allowMockFallback: false,
        fetchImpl: missing,
      }),
    ).rejects.toMatchObject({ status: 501 });
  });

  it("preserves estimated classification and unknown arrival need without simulated routing claims", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(
        Response.json({
          data: {
            asOf: scope.scenarioAsOf,
            dataSource: "api",
            currency: "INR",
            alerts: [
              {
                ...MOCK_EMERGENCY_ALERTS[0],
                urgencyClassificationSource: "DETERMINISTIC_ESTIMATE",
                recipientNeedAtArrival: null,
              },
            ],
            routingHealth: "UNAVAILABLE",
          },
        }),
      );
    const result = await fetchEmergencyIntelligence({
      scope,
      allowMockFallback: false,
      fetchImpl,
    });
    expect(result.routingHealth).toBe("UNAVAILABLE");
    expect(result.alerts[0].urgencyClassificationSource).toBe(
      "DETERMINISTIC_ESTIMATE",
    );
    expect(result.alerts[0].recipientNeedAtArrival).toBeNull();
  });

  it("rejects out-of-scope loads and auditor recalculation before querying PostgreSQL", async () => {
    const transaction = vi.fn();
    const ctx = {
      db: { $transaction: transaction },
      actor: { id: scope.userId, roles: ["AUDITOR"], facilityIds: [] },
      clock: fixedClock(scope.scenarioAsOf),
      requestId: "unit-request",
    } as unknown as ServiceContext;
    await expect(
      getIntelligenceSnapshot(ctx, {
        facilityId: "00000000-0000-4000-8000-000000000001",
      }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(recalculateIntelligence(ctx, {})).rejects.toMatchObject({
      status: 403,
    });
    expect(transaction).not.toHaveBeenCalled();
  });

  it("P1 data integrity: defaults allowMockFallback to false across stockout, expiry, and emergency adapters", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status: 404 })),
    );
    await expect(
      fetchStockoutRisks(filters, MOCK_STOCKOUT_RISK_ITEMS),
    ).rejects.toBeInstanceOf(StockoutApiError);
    await expect(
      fetchStockoutDetail("fac-1", "med-1", null),
    ).rejects.toBeInstanceOf(StockoutApiError);

    const notFoundFetch = vi.fn().mockResolvedValue(new Response(null, { status: 404 })) as unknown as typeof fetch;
    await expect(
      fetchExpiryIntelligence({ scope, fetchImpl: notFoundFetch }),
    ).rejects.toBeInstanceOf(IntelligenceApiError);
    await expect(
      fetchEmergencyIntelligence({ scope, fetchImpl: notFoundFetch }),
    ).rejects.toBeInstanceOf(IntelligenceApiError);
  });
});
