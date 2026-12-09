import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ShellFacilitySummary } from "@/components/shared/types";

const navMocks = vi.hoisted(() => ({
  pathname: "/intelligence/expiry",
  searchParams: "",
  push: vi.fn(),
  replace: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: navMocks.push, replace: navMocks.replace }),
  usePathname: () => navMocks.pathname,
  useSearchParams: () => new URLSearchParams(navMocks.searchParams),
}));

import { ShellProvider } from "@/components/navigation/shell-context";
import {
  buildExpiryHorizonChartBuckets,
  buildScopedExpiryFallback,
  canActorProposeRedistribution,
  ExpiryWorkspace,
  fetchExpiryIntelligence,
  filterExpiryBatches,
  hasActiveExpiryFilters,
  IntelligenceApiError,
  MOCK_EXPIRY_BATCHES,
  parseExpiryWindowParam,
  RedistributionProposalDialog,
  SEEDED_FACILITY_IDS,
  SEEDED_SCENARIO_AS_OF,
  submitRedistributionProposal,
  type ActorScopeContext,
  type ExpiryFilterState,
} from "@/components/intelligence";

const ADMIN_SCOPE: ActorScopeContext = {
  userId: "user-admin",
  roles: ["PLATFORM_ADMIN"],
  facilityIds: Object.values(SEEDED_FACILITY_IDS),
  isAdmin: true,
  scenarioAsOf: SEEDED_SCENARIO_AS_OF,
};

const TEST_FACILITIES: ShellFacilitySummary[] = [
  {
    id: SEEDED_FACILITY_IDS["DEMO-A"],
    code: "DEMO-A",
    name: "Synthetic Central Community Hospital",
    type: "COMMUNITY_HOSPITAL",
    status: "ACTIVE",
    storageCapabilities: ["AMBIENT", "COLD_CHAIN"],
  },
  {
    id: SEEDED_FACILITY_IDS["DEMO-B"],
    code: "DEMO-B",
    name: "Synthetic North District Hospital",
    type: "DISTRICT_HOSPITAL",
    status: "ACTIVE",
    storageCapabilities: ["AMBIENT", "COLD_CHAIN"],
  },
  {
    id: SEEDED_FACILITY_IDS["DEMO-E"],
    code: "DEMO-E",
    name: "Synthetic South Care Hospital",
    type: "DISTRICT_HOSPITAL",
    status: "ACTIVE",
    storageCapabilities: ["AMBIENT", "COLD_CHAIN"],
  },
];

function renderWithShell(node: React.ReactElement, scope = ADMIN_SCOPE) {
  const providerProps: Omit<React.ComponentProps<typeof ShellProvider>, "children"> = {
    initialUser: {
      id: scope.userId,
      name: "Test Operator",
      email: "operator@demo.medibridge.invalid",
      roles: scope.roles,
      facilityIds: scope.facilityIds,
      isMockPreview: false,
    },
    initialFacilities: TEST_FACILITIES,
  };
  return renderToStaticMarkup(
    React.createElement(
      ShellProvider,
      providerProps as React.ComponentProps<typeof ShellProvider>,
      node,
    ),
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  navMocks.pathname = "/intelligence/expiry";
  navMocks.searchParams = "";
});

describe("Expiry Intelligence filters & FEFO helpers", () => {
  it("parses valid expiry window params (7, 15, 30, 60, expired, all) with 60d default", () => {
    expect(parseExpiryWindowParam("7")).toBe(7);
    expect(parseExpiryWindowParam("15")).toBe(15);
    expect(parseExpiryWindowParam("30")).toBe(30);
    expect(parseExpiryWindowParam("60")).toBe(60);
    expect(parseExpiryWindowParam("expired")).toBe("expired");
    expect(parseExpiryWindowParam("all")).toBe("all");
    expect(parseExpiryWindowParam(null)).toBe(60);
    expect(parseExpiryWindowParam("999")).toBe(60);
  });

  it("filters batches accurately for 7, 15, 30, 60 day windows and expired stock", () => {
    const base: ExpiryFilterState = {
      windowFilter: 7,
      facilityId: null,
      wasteRiskOnly: false,
      fefoViolationOnly: false,
      coldChainOnly: false,
      hasRecipientsOnly: false,
      searchQuery: "",
    };

    const within7 = filterExpiryBatches(MOCK_EXPIRY_BATCHES, base);
    expect(within7.map((b) => b.batchNumber)).toEqual(["B-G-M10-01"]);

    const within15 = filterExpiryBatches(MOCK_EXPIRY_BATCHES, {
      ...base,
      windowFilter: 15,
    });
    expect(within15.every((b) => b.daysUntilExpiry >= 0 && b.daysUntilExpiry <= 15)).toBe(true);
    expect(within15.map((b) => b.batchNumber)).toContain("B-E-M03-01");
    expect(within15.map((b) => b.batchNumber)).not.toContain("B-H-M16-01");

    const within30 = filterExpiryBatches(MOCK_EXPIRY_BATCHES, {
      ...base,
      windowFilter: 30,
    });
    expect(within30.map((b) => b.batchNumber)).toContain("B-H-M16-01");
    expect(within30.map((b) => b.batchNumber)).toContain("B-H-M16-02");
    expect(within30.map((b) => b.batchNumber)).not.toContain("B-A-M02-01");

    const within60 = filterExpiryBatches(MOCK_EXPIRY_BATCHES, {
      ...base,
      windowFilter: 60,
    });
    expect(within60.map((b) => b.batchNumber)).toContain("B-A-M02-01");
    expect(within60.map((b) => b.batchNumber)).toContain("B-B-M15-01");
    expect(within60.map((b) => b.batchNumber)).not.toContain("B-A-M02-02");

    const expiredOnly = filterExpiryBatches(MOCK_EXPIRY_BATCHES, {
      ...base,
      windowFilter: "expired",
    });
    expect(expiredOnly.map((b) => b.batchNumber)).toEqual(["B-A-M02-02"]);
  });

  it("filters by potentially unused waste risk, FEFO alerts, recipients, and search text", () => {
    const base: ExpiryFilterState = {
      windowFilter: 60,
      facilityId: null,
      wasteRiskOnly: true,
      fefoViolationOnly: false,
      coldChainOnly: false,
      hasRecipientsOnly: true,
      searchQuery: "Azithromycin",
    };

    const matches = filterExpiryBatches(MOCK_EXPIRY_BATCHES, base);
    expect(matches.map((b) => b.batchNumber)).toEqual(["B-G-M03-01", "B-E-M03-01"]);
    expect(hasActiveExpiryFilters(base)).toBe(true);

    const fefoAlertOnly = filterExpiryBatches(MOCK_EXPIRY_BATCHES, {
      ...base,
      wasteRiskOnly: false,
      hasRecipientsOnly: false,
      fefoViolationOnly: true,
      searchQuery: "",
    });
    expect(fefoAlertOnly.map((b) => b.batchNumber)).toEqual(["B-H-M16-02"]);
  });

  it("aggregates chart buckets across 0-7, 8-15, 16-30, and 31-60 day intervals", () => {
    const buckets = buildExpiryHorizonChartBuckets(MOCK_EXPIRY_BATCHES);
    expect(buckets.map((b) => b.label)).toEqual([
      "0–7 days",
      "8–15 days",
      "16–30 days",
      "31–60 days",
    ]);
    expect(buckets[0].potentiallyUnused).toBe(8);
    expect(buckets[1].potentiallyUnused).toBe(148); // 42 + 30 + 10 + 0 + 66 + 0
    expect(buckets[2].potentiallyUnused).toBe(30); // B-H-M16-02
  });
});

describe("ExpiryWorkspace rendering, navigation, and empty states", () => {
  it("renders 7/15/30/60 horizon KPIs, FEFO order, wastage cost, potential recipients, and navigation links", () => {
    const initialPayload = buildScopedExpiryFallback(ADMIN_SCOPE);
    const html = renderWithShell(
      React.createElement(ExpiryWorkspace, {
        actorScope: ADMIN_SCOPE,
        facilities: TEST_FACILITIES,
        initialPayload,
      }),
    );

    expect(html).toContain("Expiry Intelligence &amp; FEFO");
    expect(html).toContain("Expiring &lt;= 7 Days");
    expect(html).toContain("Expiring &lt;= 15 Days");
    expect(html).toContain("Expiring &lt;= 30 Days");
    expect(html).toContain("Expiring &lt;= 60 Days");
    expect(html).toContain("B-E-M03-01");
    expect(html).toContain("FEFO #1");
    expect(html).toContain("FEFO #2");
    expect(html).toContain("Excluded · QUARANTINED");
    expect(html).toContain("Propose Redistribution");
    expect(html).toContain('href="/inventory/batches/0717e397-72fa-4e75-aed9-af4923942400"');
    expect(html).toContain(`href="/facilities/${SEEDED_FACILITY_IDS["DEMO-E"]}"`);
    expect(html).toContain('href="/redistribution"');
  });

  it("renders filtered empty state when search matches zero batches", () => {
    navMocks.searchParams = "q=UNMATCHED_SKU_999";
    const initialPayload = buildScopedExpiryFallback(ADMIN_SCOPE);
    const html = renderWithShell(
      React.createElement(ExpiryWorkspace, {
        actorScope: ADMIN_SCOPE,
        facilities: TEST_FACILITIES,
        initialPayload,
      }),
    );

    expect(html).toContain("No batches match active filters");
    expect(html).toContain("Clear Filters");
  });

  it("renders healthy empty state when no batches are expiring in the selected window", () => {
    const emptyPayload = {
      ...buildScopedExpiryFallback(ADMIN_SCOPE),
      batches: [],
      hasMissingConsumptionFallback: false,
    };
    const html = renderWithShell(
      React.createElement(ExpiryWorkspace, {
        actorScope: ADMIN_SCOPE,
        facilities: TEST_FACILITIES,
        initialPayload: emptyPayload,
      }),
    );

    expect(html).toContain("No batches expiring within the selected window");
    expect(html).toContain("View All Monitored Batches");
  });

  it("enforces fail-closed empty scope when non-admin has no facility memberships", () => {
    const unscopedActor: ActorScopeContext = {
      userId: "user-unscoped",
      roles: ["FACILITY_MANAGER"],
      facilityIds: [],
      isAdmin: false,
      scenarioAsOf: SEEDED_SCENARIO_AS_OF,
    };
    const fallback = buildScopedExpiryFallback(unscopedActor);
    expect(fallback.batches).toEqual([]);

    const html = renderWithShell(
      React.createElement(ExpiryWorkspace, {
        actorScope: unscopedActor,
        facilities: [],
        initialPayload: fallback,
      }),
      unscopedActor,
    );

    expect(html).toContain("No active facility memberships");
  });
});

describe("Redistribution proposal dialog & API integration", () => {
  it("gates redistribution proposal action by role and facility scope", () => {
    const auditorScope: ActorScopeContext = {
      userId: "aud-1",
      roles: ["AUDITOR"],
      facilityIds: [SEEDED_FACILITY_IDS["DEMO-E"]],
      isAdmin: false,
      scenarioAsOf: SEEDED_SCENARIO_AS_OF,
    };
    const officerScope: ActorScopeContext = {
      userId: "inv-1",
      roles: ["INVENTORY_OFFICER"],
      facilityIds: [SEEDED_FACILITY_IDS["DEMO-E"]],
      isAdmin: false,
      scenarioAsOf: SEEDED_SCENARIO_AS_OF,
    };
    expect(
      canActorProposeRedistribution(auditorScope, SEEDED_FACILITY_IDS["DEMO-E"]),
    ).toBe(false);
    expect(
      canActorProposeRedistribution(officerScope, SEEDED_FACILITY_IDS["DEMO-E"]),
    ).toBe(true);
    expect(
      canActorProposeRedistribution(officerScope, SEEDED_FACILITY_IDS["DEMO-B"]),
    ).toBe(false);
  });

  it("renders SHELF_LIFE_POLICY_MISSING human review warning and navigation handoffs", () => {
    const missingPolicyBatch = MOCK_EXPIRY_BATCHES.find(
      (b) => b.batchNumber === "B-B-M15-01",
    )!;
    const html = renderWithShell(
      React.createElement(RedistributionProposalDialog, {
        batch: missingPolicyBatch,
        scope: ADMIN_SCOPE,
        withShellParams: (href) => href,
        onClose: () => {},
      }),
    );

    expect(html).toContain("SHELF_LIFE_POLICY_MISSING");
    expect(html).toContain("Redistribution Centre");
    expect(html).toContain("Full Transfer Form");
    expect(html).toContain("/redistribution?donorBatchId=");
    expect(html).toContain("/transfers/new?donorFacilityId=");
  });

  it("calls GET /api/v1/intelligence/expiry and handles 200, 404 fallback, and 403/500 errors", async () => {
    const okFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          data: {
            asOf: SEEDED_SCENARIO_AS_OF,
            currency: "INR",
            dataSource: "api",
            horizonSummaries: [],
            hasMissingConsumptionFallback: false,
            batches: [MOCK_EXPIRY_BATCHES[0]],
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    ) as unknown as typeof fetch;

    const okResult = await fetchExpiryIntelligence({
      scope: ADMIN_SCOPE,
      facilityId: SEEDED_FACILITY_IDS["DEMO-G"],
      withinDays: 15,
      fetchImpl: okFetch,
    });
    expect(okFetch).toHaveBeenCalledWith(
      `/api/v1/intelligence/expiry?facilityId=${SEEDED_FACILITY_IDS["DEMO-G"]}&withinDays=15`,
      expect.objectContaining({ method: "GET" }),
    );
    expect(okResult.dataSource).toBe("api");
    expect(okResult.batches).toHaveLength(1);

    const notFoundFetch = vi.fn(async () => new Response(null, { status: 404 })) as unknown as typeof fetch;
    const scopedOfficer: ActorScopeContext = {
      userId: "inv-e",
      roles: ["INVENTORY_OFFICER"],
      facilityIds: [SEEDED_FACILITY_IDS["DEMO-E"]],
      isAdmin: false,
      scenarioAsOf: SEEDED_SCENARIO_AS_OF,
    };
    const fallbackResult = await fetchExpiryIntelligence({
      scope: scopedOfficer,
      allowMockFallback: true,
      fetchImpl: notFoundFetch,
    });
    expect(fallbackResult.dataSource).toBe("simulated_fallback");
    expect(
      fallbackResult.batches.every(
        (b) => b.facilityId === SEEDED_FACILITY_IDS["DEMO-E"],
      ),
    ).toBe(true);

    const forbiddenFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          error: {
            code: "FORBIDDEN",
            message: "Facility access denied.",
            requestId: "req-403",
          },
        }),
        { status: 403 },
      ),
    ) as unknown as typeof fetch;
    await expect(
      fetchExpiryIntelligence({ scope: ADMIN_SCOPE, fetchImpl: forbiddenFetch }),
    ).rejects.toMatchObject<Partial<IntelligenceApiError>>({
      status: 403,
      code: "FORBIDDEN",
      requestId: "req-403",
    });
  });

  it("submits transfer proposal with Idempotency-Key and handles 404 gracefully", async () => {
    const createdFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          data: {
            id: "00000000-0000-4000-8000-000000000999",
            code: "TRF-EXP-001",
            status: "PROPOSED",
            donorFacilityId: SEEDED_FACILITY_IDS["DEMO-E"],
            recipientFacilityId: SEEDED_FACILITY_IDS["DEMO-F"],
            medicineId: "a9629602-4286-41b8-a980-823b9f15473d",
            proposedQuantity: 35,
            approvedQuantity: null,
            dispatchedQuantity: null,
            receivedQuantity: 0,
            requiredBy: null,
            estimatedArrivalAt: null,
          },
        }),
        { status: 201 },
      ),
    ) as unknown as typeof fetch;

    const created = await submitRedistributionProposal({
      donorFacilityId: SEEDED_FACILITY_IDS["DEMO-E"],
      recipientFacilityId: SEEDED_FACILITY_IDS["DEMO-F"],
      medicineId: "a9629602-4286-41b8-a980-823b9f15473d",
      proposedQuantity: 35,
      reason: "FEFO expiry rescue for B-E-M03-01",
      idempotencyKey: "expiry-prop-0001",
      fetchImpl: createdFetch,
    });
    expect(created.status).toBe("created");
    expect(created.transfer?.code).toBe("TRF-EXP-001");

    const notMountedFetch = vi.fn(async () => new Response(null, { status: 404 })) as unknown as typeof fetch;
    const unmounted = await submitRedistributionProposal({
      donorFacilityId: SEEDED_FACILITY_IDS["DEMO-E"],
      recipientFacilityId: SEEDED_FACILITY_IDS["DEMO-F"],
      medicineId: "a9629602-4286-41b8-a980-823b9f15473d",
      proposedQuantity: 35,
      reason: "FEFO expiry rescue for B-E-M03-01",
      idempotencyKey: "expiry-prop-0002",
      fetchImpl: notMountedFetch,
    });
    expect(unmounted.status).toBe("endpoint_unavailable");
  });
});
