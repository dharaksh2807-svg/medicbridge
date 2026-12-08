import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ApiFailure } from "@/server/api/errors";

const mocks = vi.hoisted(() => ({
  principal: vi.fn(),
  findMany: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock("@/server/auth/session", () => ({ requirePrincipal: mocks.principal }));
vi.mock("@/server/db/client", () => ({
  getDb: () => ({ facility: { findMany: mocks.findMany } }),
}));
vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/transfers",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/transfers/approvals-workspace-client", () => ({
  ApprovalsWorkspaceClient: (props: Record<string, unknown>) =>
    JSON.stringify({
      screen: "approvals-workspace",
      scope: props.actorScope,
      tab: props.initialTab,
      selected: props.initialSelectedId,
    }),
}));
vi.mock("@/components/transfers/transfers-pipeline-client", () => ({
  TransfersPipelineClient: (props: Record<string, unknown>) =>
    JSON.stringify({
      screen: "transfers-pipeline",
      scope: props.actorScope,
      filters: props.initialFilters,
      selected: props.initialSelectedId,
    }),
}));
vi.mock("@/components/transfers/transfer-detail-client", () => ({
  TransferDetailClient: (props: Record<string, unknown>) =>
    JSON.stringify({
      screen: "transfer-detail",
      transferId: props.transferId,
      scope: props.actorScope,
    }),
}));

import ApprovalsPage from "@/app/(dashboard)/approvals/page";
import TransfersPage from "@/app/(dashboard)/transfers/page";
import TransferDetailPage from "@/app/(dashboard)/transfers/[id]/page";
import { buildBreadcrumbs } from "@/components/navigation/breadcrumbs";
import { NAV_GROUPS } from "@/components/navigation/nav-config";

const VALID_TRF_UUID = "ab8c24c4-81ca-4959-a655-7251b95671fe";
const FAC_A_UUID = "8d90f3dc-a984-433a-a433-154939c46d37";

beforeEach(() => vi.resetAllMocks());

describe("Phase 4B Transfer & Approval Server Pages", () => {
  it("redirects unauthenticated users to /login across /approvals, /transfers, and /transfers/[id]", async () => {
    mocks.principal.mockRejectedValue(
      new ApiFailure(401, "UNAUTHENTICATED", "Sign in required"),
    );
    mocks.redirect.mockImplementation(() => {
      throw new Error("redirect");
    });

    await expect(ApprovalsPage({})).rejects.toThrow("redirect");
    await expect(TransfersPage({})).rejects.toThrow("redirect");
    await expect(
      TransferDetailPage({ params: Promise.resolve({ id: VALID_TRF_UUID }) }),
    ).rejects.toThrow("redirect");

    expect(mocks.redirect).toHaveBeenCalledTimes(3);
    expect(mocks.redirect).toHaveBeenCalledWith("/login");
    expect(mocks.findMany).not.toHaveBeenCalled();
  });

  it("returns 404 ErrorState for invalid transfer UUID without querying DB", async () => {
    mocks.principal.mockResolvedValue({
      id: "admin-1",
      roles: ["PLATFORM_ADMIN"],
      facilityIds: [],
    });

    const html = renderToStaticMarkup(
      await TransferDetailPage({
        params: Promise.resolve({ id: "not-a-valid-uuid" }),
      }),
    );

    expect(mocks.findMany).not.toHaveBeenCalled();
    expect(html).toContain("Invalid transfer identifier");
    expect(html).toContain("Return to Transfers Pipeline");
  });

  it("scopes non-admin facility lookup fail-closed when facilityIds is empty", async () => {
    mocks.principal.mockResolvedValue({
      id: "user-1",
      roles: ["FACILITY_MANAGER"],
      facilityIds: [],
    });
    mocks.findMany.mockResolvedValue([]);

    const approvalsHtml = renderToStaticMarkup(await ApprovalsPage({}));
    const transfersHtml = renderToStaticMarkup(await TransfersPage({}));
    const detailHtml = renderToStaticMarkup(
      await TransferDetailPage({
        params: Promise.resolve({ id: VALID_TRF_UUID }),
      }),
    );

    expect(mocks.findMany).toHaveBeenCalledTimes(3);
    expect(mocks.findMany.mock.calls[0][0].where).toEqual({
      id: { in: [] },
      status: "ACTIVE",
    });
    expect(approvalsHtml).toContain("FACILITY_MANAGER");
    expect(transfersHtml).toContain("FACILITY_MANAGER");
    expect(detailHtml).toContain(VALID_TRF_UUID);
  });

  it("loads all active facilities for PLATFORM_ADMIN and forwards URL filter params", async () => {
    mocks.principal.mockResolvedValue({
      id: "admin-1",
      roles: ["PLATFORM_ADMIN"],
      facilityIds: [],
    });
    mocks.findMany.mockResolvedValue([
      {
        id: FAC_A_UUID,
        code: "DEMO-A",
        name: "Synthetic Central Community Hospital",
        type: "COMMUNITY_HOSPITAL",
        status: "ACTIVE",
        storageCapabilities: ["AMBIENT", "COLD_CHAIN"],
      },
    ]);

    const approvalsHtml = renderToStaticMarkup(
      await ApprovalsPage({
        searchParams: Promise.resolve({
          tab: "REJECTED",
          selected: VALID_TRF_UUID,
        }),
      }),
    );
    const transfersHtml = renderToStaticMarkup(
      await TransfersPage({
        searchParams: Promise.resolve({
          facilityId: FAC_A_UUID,
          tab: "PARTIALLY_RECEIVED",
          priority: "CRITICAL_IMMINENT",
          q: "TRF-PARTIAL",
        }),
      }),
    );

    expect(mocks.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { status: "ACTIVE" } }),
    );
    expect(approvalsHtml).toContain("REJECTED");
    expect(approvalsHtml).toContain(VALID_TRF_UUID);
    expect(transfersHtml).toContain("PARTIALLY_RECEIVED");
    expect(transfersHtml).toContain("CRITICAL_IMMINENT");
    expect(transfersHtml).toContain("TRF-PARTIAL");
  });

  it("rejects unauthorised facilityId query parameter for scoped non-admin users", async () => {
    mocks.principal.mockResolvedValue({
      id: "user-b",
      roles: ["FACILITY_MANAGER"],
      facilityIds: ["11111111-1111-4111-8111-111111111111"],
    });
    mocks.findMany.mockResolvedValue([
      {
        id: "11111111-1111-4111-8111-111111111111",
        code: "DEMO-B",
        name: "North District Hospital",
        type: "DISTRICT_HOSPITAL",
        status: "ACTIVE",
        storageCapabilities: ["AMBIENT"],
      },
    ]);

    const transfersHtml = renderToStaticMarkup(
      await TransfersPage({
        searchParams: Promise.resolve({
          facilityId: FAC_A_UUID,
        }),
      }),
    );

    const decoded = transfersHtml.replaceAll("&quot;", '"');
    expect(decoded).toContain('"facilityId":null');
  });

  it("aligns navigation links and breadcrumbs for /approvals, /transfers, and /transfers/[id]", () => {
    const allNavHrefs = NAV_GROUPS.flatMap((g) => g.items.map((i) => i.href));
    expect(allNavHrefs).toContain("/transfers");

    expect(buildBreadcrumbs("/approvals")).toEqual([
      { label: "Approvals", href: undefined },
    ]);
    expect(buildBreadcrumbs("/transfers")).toEqual([
      { label: "Transfers & Tracking", href: undefined },
    ]);
    expect(
      buildBreadcrumbs(`/transfers/${VALID_TRF_UUID}`, {
        [`/transfers/${VALID_TRF_UUID}`]: "TRF-PARTIAL-01",
      }),
    ).toEqual([
      { label: "Transfers & Tracking", href: "/transfers" },
      { label: "TRF-PARTIAL-01", href: undefined },
    ]);
  });
});
