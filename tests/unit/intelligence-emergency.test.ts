import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ShellFacilitySummary } from "@/components/shared/types";

const navMocks = vi.hoisted(() => ({
  pathname: "/intelligence/emergency",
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
  buildScopedEmergencyFallback,
  EmergencyWorkspace,
  fetchEmergencyIntelligence,
  filterEmergencyAlerts,
  hasActiveEmergencyFilters,
  IntelligenceApiError,
  MOCK_EMERGENCY_ALERTS,
  parseUrgencyTierParam,
  SEEDED_FACILITY_IDS,
  SEEDED_SCENARIO_AS_OF,
  sortEmergencyAlertsDeterministically,
  type ActorScopeContext,
  type EmergencyFilterState,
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
    id: SEEDED_FACILITY_IDS["DEMO-F"],
    code: "DEMO-F",
    name: "Synthetic Central Polyclinic",
    type: "CLINIC",
    status: "ACTIVE",
    storageCapabilities: ["AMBIENT"],
  },
  {
    id: SEEDED_FACILITY_IDS["DEMO-G"],
    code: "DEMO-G",
    name: "Synthetic Outer Ring Health Centre",
    type: "PRIMARY_HEALTH_CENTRE",
    status: "ACTIVE",
    storageCapabilities: ["AMBIENT"],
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
  navMocks.pathname = "/intelligence/emergency";
  navMocks.searchParams = "";
});

describe("Emergency Intelligence sorting & filters", () => {
  it("parses urgency tier query parameter safely", () => {
    expect(parseUrgencyTierParam("CRITICAL_IMMINENT")).toBe("CRITICAL_IMMINENT");
    expect(parseUrgencyTierParam("HIGH")).toBe("HIGH");
    expect(parseUrgencyTierParam("MODERATE")).toBe("MODERATE");
    expect(parseUrgencyTierParam("LOW")).toBe("LOW");
    expect(parseUrgencyTierParam("INVALID")).toBe("ALL");
    expect(parseUrgencyTierParam(null)).toBe("ALL");
  });

  it("sorts lexicographically by urgency tier first, then score descending", () => {
    const reversed = [...MOCK_EMERGENCY_ALERTS].reverse();
    const sorted = sortEmergencyAlertsDeterministically(reversed);
    expect(sorted[0].urgencyTier).toBe("CRITICAL_IMMINENT");
    expect(sorted[0].canonicalCode).toBe("SYN-MED-07"); // 0.95 highest in CRITICAL_IMMINENT
    expect(sorted[1].canonicalCode).toBe("SYN-MED-05"); // 0.84
    expect(sorted[4].urgencyTier).toBe("HIGH");
    expect(sorted[sorted.length - 1].urgencyTier).toBe("MODERATE");
  });

  it("filters alerts by tier, deadline feasibility, surge, cold-chain, simulated fallback, and search", () => {
    const base: EmergencyFilterState = {
      priority: "ALL",
      feasibility: "ALL",
      facilityId: null,
      surgeOnly: false,
      coldChainOnly: false,
      simulatedOnly: false,
      searchQuery: "",
    };

    expect(hasActiveEmergencyFilters(base)).toBe(false);

    const surgeMatches = filterEmergencyAlerts(MOCK_EMERGENCY_ALERTS, {
      ...base,
      surgeOnly: true,
    });
    expect(surgeMatches.map((a) => a.canonicalCode)).toEqual(["SYN-MED-07"]);

    const coldChainMatches = filterEmergencyAlerts(MOCK_EMERGENCY_ALERTS, {
      ...base,
      coldChainOnly: true,
    });
    expect(coldChainMatches.map((a) => a.canonicalCode)).toEqual(["SYN-MED-04"]);

    const breachedMatches = filterEmergencyAlerts(MOCK_EMERGENCY_ALERTS, {
      ...base,
      feasibility: "DEADLINE_BREACHED",
    });
    expect(breachedMatches.map((a) => a.canonicalCode)).toEqual(["SYN-MED-05"]);

    const simulatedMatches = filterEmergencyAlerts(MOCK_EMERGENCY_ALERTS, {
      ...base,
      simulatedOnly: true,
    });
    expect(simulatedMatches.map((a) => a.canonicalCode)).toEqual(["SYN-MED-10"]);

    const highOnly = filterEmergencyAlerts(MOCK_EMERGENCY_ALERTS, {
      ...base,
      priority: "HIGH",
    });
    expect(highOnly.every((a) => a.urgencyTier === "HIGH")).toBe(true);
    expect(hasActiveEmergencyFilters({ ...base, priority: "HIGH" })).toBe(true);
  });
});

describe("EmergencyWorkspace rendering, score factors, navigation, and empty states", () => {
  it("renders emergency dimensions, actual score factors, explicit simulated notice, and deep links", () => {
    const initialPayload = buildScopedEmergencyFallback(ADMIN_SCOPE);
    const html = renderWithShell(
      React.createElement(EmergencyWorkspace, {
        actorScope: ADMIN_SCOPE,
        facilities: TEST_FACILITIES,
        initialPayload,
      }),
    );

    expect(html).toContain("Emergency Intelligence &amp; Triage");
    expect(html).toContain("Simulated Classifications Explicit");
    expect(html).toContain(
      "MediBridge does not predict or invent clinical patient outcomes",
    );
    expect(html).toContain("Urgency Score Contributing Factors");
    expect(html).toContain("Stockout ETA Urgency");
    expect(html).toContain("Medicine Criticality");
    expect(html).toContain("Demand Surge Ratio");
    expect(html).toContain("Service Disruption Risk");
    expect(html).toContain("+0.360");
    expect(html).toContain("+0.250");
    expect(html).toContain("+0.200");
    expect(html).toContain("+0.138");
    expect(html).toContain("4.00x surge");
    expect(html).toContain("Hard Delivery Deadline");
    expect(html).toContain("Recommended Response");
    expect(html).toContain("Simulated Routing Fallback Active");
    expect(html).toContain('href="/transfers/new?priority=CRITICAL_IMMINENT');
    expect(html).toContain('href="/procurement?facilityId=');
  });

  it("renders filtered empty state with Clear Filters CTA when filters exclude all alerts", () => {
    navMocks.searchParams = "q=NO_SUCH_ALERT";
    const initialPayload = buildScopedEmergencyFallback(ADMIN_SCOPE);
    const html = renderWithShell(
      React.createElement(EmergencyWorkspace, {
        actorScope: ADMIN_SCOPE,
        facilities: TEST_FACILITIES,
        initialPayload,
      }),
    );

    expect(html).toContain("No emergency alerts match active filters");
    expect(html).toContain("Clear Filters");
  });

  it("renders healthy zero-emergency state with Stockout and Simulator links", () => {
    const emptyPayload = {
      ...buildScopedEmergencyFallback(ADMIN_SCOPE),
      alerts: [],
    };
    const html = renderWithShell(
      React.createElement(EmergencyWorkspace, {
        actorScope: ADMIN_SCOPE,
        facilities: TEST_FACILITIES,
        initialPayload: emptyPayload,
      }),
    );

    expect(html).toContain(
      "No active emergency shortages across monitored facilities",
    );
    expect(html).toContain('href="/intelligence/stockouts"');
    expect(html).toContain('href="/simulator"');
  });

  it("enforces fail-closed empty scope when non-admin has no assigned facilities", () => {
    const unscopedActor: ActorScopeContext = {
      userId: "user-unscoped",
      roles: ["AUDITOR"],
      facilityIds: [],
      isAdmin: false,
      scenarioAsOf: SEEDED_SCENARIO_AS_OF,
    };
    const fallback = buildScopedEmergencyFallback(unscopedActor);
    expect(fallback.alerts).toEqual([]);

    const html = renderWithShell(
      React.createElement(EmergencyWorkspace, {
        actorScope: unscopedActor,
        facilities: [],
        initialPayload: fallback,
      }),
      unscopedActor,
    );

    expect(html).toContain("No active facility memberships");
  });
});

describe("Emergency Intelligence API client", () => {
  it("calls GET /api/v1/intelligence/emergency and enforces auth/error handling", async () => {
    const okFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          data: {
            asOf: SEEDED_SCENARIO_AS_OF,
            currency: "INR",
            dataSource: "api",
            routingHealth: "OSRM_LIVE",
            alerts: [MOCK_EMERGENCY_ALERTS[5], MOCK_EMERGENCY_ALERTS[0]],
          },
        }),
        { status: 200 },
      ),
    ) as unknown as typeof fetch;

    const res = await fetchEmergencyIntelligence({
      scope: ADMIN_SCOPE,
      facilityId: SEEDED_FACILITY_IDS["DEMO-F"],
      priority: "CRITICAL_IMMINENT",
      fetchImpl: okFetch,
    });
    expect(okFetch).toHaveBeenCalledWith(
      `/api/v1/intelligence/emergency?facilityId=${SEEDED_FACILITY_IDS["DEMO-F"]}&priority=CRITICAL_IMMINENT`,
      expect.objectContaining({ method: "GET" }),
    );
    expect(res.dataSource).toBe("api");
    expect(res.routingHealth).toBe("OSRM_LIVE");
    // Ensures lexicographic tier-first ordering even if response array wasn't sorted
    expect(res.alerts[0].urgencyTier).toBe("CRITICAL_IMMINENT");

    const errorFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          error: {
            code: "FORBIDDEN",
            message: "Facility scope mismatch.",
            requestId: "req-emg-403",
          },
        }),
        { status: 403 },
      ),
    ) as unknown as typeof fetch;

    await expect(
      fetchEmergencyIntelligence({ scope: ADMIN_SCOPE, fetchImpl: errorFetch }),
    ).rejects.toMatchObject<Partial<IntelligenceApiError>>({
      status: 403,
      code: "FORBIDDEN",
      requestId: "req-emg-403",
    });

    const notFoundFetch = vi.fn(async () => new Response(null, { status: 404 })) as unknown as typeof fetch;
    const scopedManager: ActorScopeContext = {
      userId: "mgr-f",
      roles: ["FACILITY_MANAGER"],
      facilityIds: [SEEDED_FACILITY_IDS["DEMO-F"]],
      isAdmin: false,
      scenarioAsOf: SEEDED_SCENARIO_AS_OF,
    };
    const fallbackRes = await fetchEmergencyIntelligence({
      scope: scopedManager,
      allowMockFallback: true,
      fetchImpl: notFoundFetch,
    });
    expect(fallbackRes.dataSource).toBe("simulated_fallback");
    expect(fallbackRes.alerts.length).toBeGreaterThan(0);
    expect(
      fallbackRes.alerts.every((a) => a.facilityId === SEEDED_FACILITY_IDS["DEMO-F"]),
    ).toBe(true);
  });
});
