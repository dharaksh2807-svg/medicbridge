import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ShellFacilitySummary } from "@/components/shared/types";

const navMocks = vi.hoisted(() => ({
  pathname: "/redistribution",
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
  buildScopedRedistributionDetailFallback,
  buildScopedRedistributionFallback,
  canActorRejectPendingTransfer,
  canActorRejectRecommendation,
  canActorSubmitRecommendation,
  fetchRedistributionRecommendationDetail,
  fetchRedistributionRecommendations,
  filterRecommendations,
  getModifiableQuantityBounds,
  getRecommendedCandidate,
  MOCK_REDISTRIBUTION_RECORDS,
  normalizeApiRecommendation,
  REDISTRIBUTION_FACILITY_IDS,
  REDISTRIBUTION_MEDICINE_IDS,
  REDISTRIBUTION_RECOMMENDATION_IDS,
  REDISTRIBUTION_SCENARIO_AS_OF,
  RedistributionApiError,
  RedistributionCentreClient,
  RedistributionDetailClient,
  rejectRecommendationOrTransfer,
  requestRecommendationExplanation,
  submitRecommendationForApproval,
  type RedistributionActorScope,
  type RedistributionFilterState,
} from "@/components/redistribution";

const ADMIN_SCOPE: RedistributionActorScope = {
  userId: "user-admin",
  roles: ["PLATFORM_ADMIN"],
  facilityIds: Object.values(REDISTRIBUTION_FACILITY_IDS),
  isAdmin: true,
  scenarioAsOf: REDISTRIBUTION_SCENARIO_AS_OF,
};

const TEST_FACILITIES: ShellFacilitySummary[] = [
  {
    id: REDISTRIBUTION_FACILITY_IDS["DEMO-A"],
    code: "DEMO-A",
    name: "Synthetic Central Community Hospital",
    type: "COMMUNITY_HOSPITAL",
    status: "ACTIVE",
    storageCapabilities: ["AMBIENT", "COLD_CHAIN"],
  },
  {
    id: REDISTRIBUTION_FACILITY_IDS["DEMO-B"],
    code: "DEMO-B",
    name: "Synthetic North District Hospital",
    type: "DISTRICT_HOSPITAL",
    status: "ACTIVE",
    storageCapabilities: ["AMBIENT", "COLD_CHAIN", "CONTROLLED"],
  },
  {
    id: REDISTRIBUTION_FACILITY_IDS["DEMO-F"],
    code: "DEMO-F",
    name: "Synthetic Central Polyclinic",
    type: "CLINIC",
    status: "ACTIVE",
    storageCapabilities: ["AMBIENT"],
  },
];

function renderWithShell(node: React.ReactElement, scope = ADMIN_SCOPE) {
  const providerProps: Omit<
    React.ComponentProps<typeof ShellProvider>,
    "children"
  > = {
    initialUser: {
      id: scope.userId,
      name: "Test Coordinator",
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
  navMocks.pathname = "/redistribution";
  navMocks.searchParams = "";
});

describe("Phase 3F Redistribution Contracts, Filtering & RBAC Boundaries", () => {
  it("preserves backend candidate order and computes modifiable bounds strictly within donor & vehicle limits", () => {
    const flagship = MOCK_REDISTRIBUTION_RECORDS.find(
      (r) => r.code === "REC-FLAGSHIP-DEMO",
    )!;
    const topDonor = getRecommendedCandidate(flagship.recommendation);
    expect(topDonor?.donorFacility.code).toBe("DEMO-B");
    expect(topDonor?.transferableQuantity).toBe(25);

    const boundsB = getModifiableQuantityBounds(
      topDonor,
      flagship.candidateDetails[REDISTRIBUTION_FACILITY_IDS["DEMO-B"]],
    );
    expect(boundsB).toEqual({ min: 1, max: 25 });

    const altC = flagship.recommendation.candidates[1];
    const boundsC = getModifiableQuantityBounds(
      altC,
      flagship.candidateDetails[REDISTRIBUTION_FACILITY_IDS["DEMO-C"]],
    );
    expect(boundsC).toEqual({ min: 1, max: 13 });

    const deadlineCase = MOCK_REDISTRIBUTION_RECORDS.find(
      (r) => r.code === "REC-SCN05-M05",
    )!;
    const rejectedI = deadlineCase.recommendation.candidates[1];
    expect(rejectedI.feasible).toBe(false);
    expect(getModifiableQuantityBounds(rejectedI, null)).toEqual({
      min: 0,
      max: 0,
    });
  });

  it("enforces canonical RBAC rules aligned with src/server/permissions/policy.ts", () => {
    const officerA: RedistributionActorScope = {
      userId: "officer-a",
      roles: ["INVENTORY_OFFICER"],
      facilityIds: [REDISTRIBUTION_FACILITY_IDS["DEMO-A"]],
      isAdmin: false,
      scenarioAsOf: REDISTRIBUTION_SCENARIO_AS_OF,
    };
    const auditorA: RedistributionActorScope = {
      userId: "auditor-a",
      roles: ["AUDITOR"],
      facilityIds: [REDISTRIBUTION_FACILITY_IDS["DEMO-A"]],
      isAdmin: false,
      scenarioAsOf: REDISTRIBUTION_SCENARIO_AS_OF,
    };
    const logisticsB: RedistributionActorScope = {
      userId: "logistics-b",
      roles: ["LOGISTICS_COORDINATOR"],
      facilityIds: [REDISTRIBUTION_FACILITY_IDS["DEMO-B"]],
      isAdmin: false,
      scenarioAsOf: REDISTRIBUTION_SCENARIO_AS_OF,
    };
    const managerB: RedistributionActorScope = {
      userId: "manager-b",
      roles: ["FACILITY_MANAGER"],
      facilityIds: [REDISTRIBUTION_FACILITY_IDS["DEMO-B"]],
      isAdmin: false,
      scenarioAsOf: REDISTRIBUTION_SCENARIO_AS_OF,
    };

    expect(
      canActorSubmitRecommendation(
        officerA,
        REDISTRIBUTION_FACILITY_IDS["DEMO-A"],
        REDISTRIBUTION_FACILITY_IDS["DEMO-B"],
      ),
    ).toBe(true);
    expect(
      canActorSubmitRecommendation(
        officerA,
        REDISTRIBUTION_FACILITY_IDS["DEMO-F"],
        REDISTRIBUTION_FACILITY_IDS["DEMO-D"],
      ),
    ).toBe(false);
    expect(
      canActorSubmitRecommendation(
        auditorA,
        REDISTRIBUTION_FACILITY_IDS["DEMO-A"],
      ),
    ).toBe(false);
    expect(
      canActorRejectRecommendation(
        logisticsB,
        REDISTRIBUTION_FACILITY_IDS["DEMO-A"],
        REDISTRIBUTION_FACILITY_IDS["DEMO-B"],
      ),
    ).toBe(false);

    // Transfer rejection requires donor-scoped FACILITY_MANAGER or PLATFORM_ADMIN and actor !== requester
    expect(
      canActorRejectPendingTransfer(
        managerB,
        REDISTRIBUTION_FACILITY_IDS["DEMO-B"],
        "officer-a",
      ),
    ).toBe(true);
    expect(
      canActorRejectPendingTransfer(
        managerB,
        REDISTRIBUTION_FACILITY_IDS["DEMO-B"],
        "manager-b",
      ),
    ).toBe(false);
  });

  it("filters critical recipient queue by priority, cold-chain, feasibility, and search without mutating order", () => {
    const base: RedistributionFilterState = {
      facilityId: null,
      recipientFacilityId: null,
      medicineId: null,
      donorBatchId: null,
      priority: "ALL",
      feasibility: "ALL",
      status: "ALL",
      coldChainOnly: false,
      searchQuery: "",
    };

    const coldChain = filterRecommendations(MOCK_REDISTRIBUTION_RECORDS, {
      ...base,
      coldChainOnly: true,
    });
    expect(coldChain.map((r) => r.code)).toEqual(["REC-SCN04-M04"]);

    const constrained = filterRecommendations(MOCK_REDISTRIBUTION_RECORDS, {
      ...base,
      feasibility: "ESCALATION_OR_CONSTRAINED",
    });
    expect(constrained.map((r) => r.code)).toEqual([
      "REC-SCN05-M05",
      "REC-SCN06-M07",
      "REC-SCN04-M04",
      "REC-SCN03-M03",
    ]);

    const searchByCode = filterRecommendations(MOCK_REDISTRIBUTION_RECORDS, {
      ...base,
      searchQuery: "Azithromycin",
    });
    expect(searchByCode.map((r) => r.code)).toEqual(["REC-SCN03-M03"]);
  });

  it("normalizes live API RecommendationDTO responses and never falls back on 401/403 or mounted 404", async () => {
    const mockFetch404Unmounted = vi.fn().mockResolvedValue(
      new Response("<html>Not Found</html>", {
        status: 404,
        headers: { "Content-Type": "text/html" },
      }),
    );

    const fallbackList = await fetchRedistributionRecommendations({ previewFixtures: true,
      scope: ADMIN_SCOPE,
      fetchImpl: mockFetch404Unmounted,
    });
    expect(fallbackList.dataSource).toBe("mock_preview");
    expect(fallbackList.recommendations.length).toBe(7);

    const mockFetch403 = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            code: "FORBIDDEN",
            message: "Facility scope denied",
            requestId: "req-403",
          },
        }),
        { status: 403, headers: { "Content-Type": "application/json" } },
      ),
    );
    await expect(
      fetchRedistributionRecommendations({ previewFixtures: true,
        scope: ADMIN_SCOPE,
        fetchImpl: mockFetch403,
      }),
    ).rejects.toThrow(RedistributionApiError);

    const mockFetchMounted404 = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            code: "NOT_FOUND",
            message: "Unknown recommendation ID",
            requestId: "req-404",
          },
        }),
        { status: 404, headers: { "Content-Type": "application/json" } },
      ),
    );
    await expect(
      fetchRedistributionRecommendationDetail({ previewFixtures: true,
        id: REDISTRIBUTION_RECOMMENDATION_IDS["REC-FLAGSHIP-DEMO"],
        scope: ADMIN_SCOPE,
        fetchImpl: mockFetchMounted404,
      }),
    ).rejects.toThrow(RedistributionApiError);

    // Live API 200 normalization preserves exact RecommendationDTO candidate ordering
    const sampleDto = MOCK_REDISTRIBUTION_RECORDS[0].recommendation;
    const normalized = normalizeApiRecommendation(sampleDto);
    expect(normalized.dataSource).toBe("api");
    expect(normalized.recommendation.candidates[0].donorFacility.code).toBe(
      "DEMO-B",
    );
  });

  it("validates and submits proposal via approved POST /transfers + /submit contracts with graceful 404 preview fallback", async () => {
    const unmountedFetch = vi
      .fn()
      .mockResolvedValue(new Response("", { status: 404 }));

    const previewRes = await submitRecommendationForApproval({ previewFixtures: true,
      recommendationId: REDISTRIBUTION_RECOMMENDATION_IDS["REC-FLAGSHIP-DEMO"],
      donorFacilityId: REDISTRIBUTION_FACILITY_IDS["DEMO-B"],
      recipientFacilityId: REDISTRIBUTION_FACILITY_IDS["DEMO-A"],
      medicineId: REDISTRIBUTION_MEDICINE_IDS["DEMO-X"],
      proposedQuantity: 20,
      requiredBy: "2026-12-09T23:00:00.000Z",
      reason: "Adjusted quantity preview",
      idempotencyKey: "redist-test-key-0001",
      fetchImpl: unmountedFetch,
    });
    expect(previewRes.status).toBe("endpoint_unavailable");
    expect(previewRes.transfer.status).toBe("PENDING_APPROVAL");
    expect(previewRes.transfer.proposedQuantity).toBe(20);

    // Mounted backend: POST /transfers -> POST /transfers/:id/submit
    const mountedFetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              id: "11111111-1111-4111-8111-111111111111",
              code: "TRF-LIVE-01",
              donorFacilityId: REDISTRIBUTION_FACILITY_IDS["DEMO-B"],
              recipientFacilityId: REDISTRIBUTION_FACILITY_IDS["DEMO-A"],
              medicineId: REDISTRIBUTION_MEDICINE_IDS["DEMO-X"],
              status: "PROPOSED",
              proposedQuantity: 20,
              approvedQuantity: null,
              dispatchedQuantity: null,
              receivedQuantity: 0,
              requiredBy: "2026-12-09T23:00:00.000Z",
              estimatedArrivalAt: "2026-12-06T01:14:00.000Z",
            },
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              id: "11111111-1111-4111-8111-111111111111",
              code: "TRF-LIVE-01",
              donorFacilityId: REDISTRIBUTION_FACILITY_IDS["DEMO-B"],
              recipientFacilityId: REDISTRIBUTION_FACILITY_IDS["DEMO-A"],
              medicineId: REDISTRIBUTION_MEDICINE_IDS["DEMO-X"],
              status: "PENDING_APPROVAL",
              proposedQuantity: 20,
              approvedQuantity: null,
              dispatchedQuantity: null,
              receivedQuantity: 0,
              requiredBy: "2026-12-09T23:00:00.000Z",
              estimatedArrivalAt: "2026-12-06T01:14:00.000Z",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );

    const liveRes = await submitRecommendationForApproval({ previewFixtures: true,
      recommendationId: REDISTRIBUTION_RECOMMENDATION_IDS["REC-FLAGSHIP-DEMO"],
      donorFacilityId: REDISTRIBUTION_FACILITY_IDS["DEMO-B"],
      recipientFacilityId: REDISTRIBUTION_FACILITY_IDS["DEMO-A"],
      medicineId: REDISTRIBUTION_MEDICINE_IDS["DEMO-X"],
      proposedQuantity: 20,
      requiredBy: "2026-12-09T23:00:00.000Z",
      reason: "Live approval submission",
      idempotencyKey: "redist-test-key-0002",
      fetchImpl: mountedFetch,
    });
    expect(liveRes.status).toBe("submitted");
    expect(liveRes.transfer.code).toBe("TRF-LIVE-01");
    expect(liveRes.transfer.status).toBe("PENDING_APPROVAL");
    expect(mountedFetch).toHaveBeenCalledTimes(2);
  });

  it("handles explanation fallback and rejection workflow cleanly without inventing endpoints", async () => {
    const flagship = MOCK_REDISTRIBUTION_RECORDS.find(
      (r) => r.code === "REC-FLAGSHIP-DEMO",
    )!;
    const unavailableFetch = vi
      .fn()
      .mockResolvedValue(new Response("", { status: 503 }));

    const explanation = await requestRecommendationExplanation({
      recommendationId: flagship.recommendation.id,
      currentRecord: flagship,
      fetchImpl: unavailableFetch,
    });
    expect(explanation.provider).toBe("UNAVAILABLE");
    expect(explanation.text).toContain("DEMO-B");

    const rej = await rejectRecommendationOrTransfer({ previewFixtures: true,
      recommendationId: flagship.recommendation.id,
      actorUserId: "user-admin",
      reason: "Direct procurement contracted",
      category: "External Procurement Preferred",
      idempotencyKey: "redist-rej-0001",
      rejectedAtIso: REDISTRIBUTION_SCENARIO_AS_OF,
    });
    expect(rej.status).toBe("local_preview_rejected");
    expect(rej.rejectionRecord.reason).toContain("Direct procurement contracted");
  });
});

describe("Phase 3F Redistribution UI Rendering (All 15 Dimensions)", () => {
  it("renders /redistribution workspace with queue, candidate comparison table, rejection reasons, and operator controls", () => {
    const initialPayload = buildScopedRedistributionFallback(ADMIN_SCOPE);
    const html = renderWithShell(
      React.createElement(RedistributionCentreClient, {
        actorScope: ADMIN_SCOPE,
        facilities: TEST_FACILITIES,
        initialPayload,
      }),
    );

    expect(html).toContain("Redistribution Centre");
    expect(html).toContain("Critical Recipient Queue");
    expect(html).toContain("REC-SCN05-M05");
    expect(html).toContain("Candidate Donor Comparison");
    expect(html).toContain("Why Alternative Donors Were Rejected");
    expect(html).toContain("DEADLINE_MISSED");
    expect(html).toContain("640.0 km road");
    expect(html).toContain("3.21 km straight");
    expect(html).toContain("B-B-M05-01");
    expect(html).toContain("Recommendation Explanation");
    expect(html).toContain("Advisory only: AI explains structured backend metrics");
    expect(html).toContain("Proposed Transfer Quantity");
    expect(html).toContain("Submit for Approval");
    expect(html).toContain("Reject Recommendation");
  });

  it("renders /redistribution/[id] detail workspace including shelf-life rejection & policy review cases", () => {
    const expiryCase = buildScopedRedistributionDetailFallback(
      REDISTRIBUTION_RECOMMENDATION_IDS["REC-SCN03-M03"],
      ADMIN_SCOPE,
    );
    expect(expiryCase.outcome).toBe("ok");
    if (expiryCase.outcome !== "ok") return;

    const html = renderWithShell(
      React.createElement(RedistributionDetailClient, { previewFixtures: true,
        recommendationId: REDISTRIBUTION_RECOMMENDATION_IDS["REC-SCN03-M03"],
        actorScope: ADMIN_SCOPE,
        facilities: TEST_FACILITIES,
        initialPayload: expiryCase.payload,
      }),
    );

    expect(html).toContain("Recommendation REC-SCN03-M03");
    expect(html).toContain("Azithromycin 500mg Tablet");
    expect(html).toContain("B-E-M03-01");
    expect(html).toContain("INSUFFICIENT_SHELF_LIFE");
    expect(html).toContain("10 days at arrival");
    expect(html).toContain("₹363.80");
  });

  it("renders read-only scope banner for AUDITOR and fail-closed 403 for out-of-scope facility", () => {
    const auditorScope: RedistributionActorScope = {
      userId: "auditor-a",
      roles: ["AUDITOR"],
      facilityIds: [REDISTRIBUTION_FACILITY_IDS["DEMO-A"]],
      isAdmin: false,
      scenarioAsOf: REDISTRIBUTION_SCENARIO_AS_OF,
    };

    const payload = buildScopedRedistributionFallback(auditorScope);
    const listHtml = renderWithShell(
      React.createElement(RedistributionCentreClient, {
        actorScope: auditorScope,
        facilities: TEST_FACILITIES.slice(0, 1),
        initialPayload: payload,
      }),
      auditorScope,
    );
    expect(listHtml).toContain("Read-only scope for transfer submission or rejection");

    // DEMO-F / SYN-MED-07 only involves DEMO-F and DEMO-D, so DEMO-A auditor gets 403
    const deniedDetail = buildScopedRedistributionDetailFallback(
      REDISTRIBUTION_RECOMMENDATION_IDS["REC-SCN06-M07"],
      auditorScope,
    );
    expect(deniedDetail.outcome).toBe("forbidden");

    const forbiddenHtml = renderWithShell(
      React.createElement(RedistributionDetailClient, { previewFixtures: true,
        recommendationId: REDISTRIBUTION_RECOMMENDATION_IDS["REC-SCN06-M07"],
        actorScope: auditorScope,
        facilities: TEST_FACILITIES.slice(0, 1),
      }),
      auditorScope,
    );
    expect(forbiddenHtml).toContain("Access restricted (403)");
  });
});
