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
  usePathname: () => "/redistribution",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/redistribution/redistribution-centre-client", () => ({
  RedistributionCentreClient: (props: Record<string, unknown>) =>
    JSON.stringify({
      screen: "redistribution-centre",
      scope: props.actorScope,
      filters: props.initialFilters,
    }),
}));
vi.mock("@/components/redistribution/redistribution-detail-client", () => ({
  RedistributionDetailClient: (props: Record<string, unknown>) =>
    JSON.stringify({
      screen: "redistribution-detail",
      id: props.recommendationId,
      scope: props.actorScope,
      donorId: props.initialDonorId,
    }),
}));

import RedistributionCentrePage from "@/app/(dashboard)/redistribution/page";
import RedistributionDetailPage from "@/app/(dashboard)/redistribution/[id]/page";
import { buildBreadcrumbs } from "@/components/navigation/breadcrumbs";
import { NAV_GROUPS } from "@/components/navigation/nav-config";

const VALID_REC_UUID = "ab8c24c4-81ca-4959-a655-7251b95671fe";

beforeEach(() => vi.resetAllMocks());

describe("Phase 3F Redistribution Server Pages & Navigation", () => {
  it("redirects unauthenticated users to /login on /redistribution and /redistribution/[id]", async () => {
    mocks.principal.mockRejectedValue(
      new ApiFailure(401, "UNAUTHENTICATED", "Sign in required"),
    );
    mocks.redirect.mockImplementation(() => {
      throw new Error("redirect");
    });

    await expect(RedistributionCentrePage({})).rejects.toThrow("redirect");
    await expect(
      RedistributionDetailPage({ params: Promise.resolve({ id: VALID_REC_UUID }) }),
    ).rejects.toThrow("redirect");
    expect(mocks.findMany).not.toHaveBeenCalled();
  });

  it("returns 404 ErrorState for invalid recommendation UUID without querying DB", async () => {
    mocks.principal.mockResolvedValue({
      id: "admin-1",
      roles: ["PLATFORM_ADMIN"],
      facilityIds: [],
    });

    const html = renderToStaticMarkup(
      await RedistributionDetailPage({
        params: Promise.resolve({ id: "not-a-valid-uuid" }),
      }),
    );

    expect(mocks.findMany).not.toHaveBeenCalled();
    expect(html).toContain("Invalid recommendation identifier");
    expect(html).toContain("Return to Redistribution Centre");
  });

  it("scopes non-admin facility lookup fail-closed when facilityIds is empty", async () => {
    mocks.principal.mockResolvedValue({
      id: "user-1",
      roles: ["INVENTORY_OFFICER"],
      facilityIds: [],
    });
    mocks.findMany.mockResolvedValue([]);

    const listHtml = renderToStaticMarkup(await RedistributionCentrePage({}));
    const detailHtml = renderToStaticMarkup(
      await RedistributionDetailPage({
        params: Promise.resolve({ id: VALID_REC_UUID }),
      }),
    );

    expect(mocks.findMany).toHaveBeenCalledTimes(2);
    expect(mocks.findMany.mock.calls[0][0].where).toEqual({
      id: { in: [] },
      status: "ACTIVE",
    });
    expect(listHtml).toContain("INVENTORY_OFFICER");
    expect(detailHtml).toContain(VALID_REC_UUID);
  });

  it("loads all active facilities for PLATFORM_ADMIN and forwards query filters", async () => {
    mocks.principal.mockResolvedValue({
      id: "admin-1",
      roles: ["PLATFORM_ADMIN"],
      facilityIds: [],
    });
    mocks.findMany.mockResolvedValue([
      {
        id: "8d90f3dc-a984-433a-a433-154939c46d37",
        code: "DEMO-A",
        name: "Synthetic Central Community Hospital",
        type: "COMMUNITY_HOSPITAL",
        status: "ACTIVE",
        storageCapabilities: ["AMBIENT", "COLD_CHAIN"],
      },
    ]);

    const html = renderToStaticMarkup(
      await RedistributionCentrePage({
        searchParams: Promise.resolve({
          facilityId: "8d90f3dc-a984-433a-a433-154939c46d37",
          priority: "CRITICAL_IMMINENT",
        }),
      }),
    );

    expect(mocks.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { status: "ACTIVE" } }),
    );
    expect(html).toContain("PLATFORM_ADMIN");
    expect(html).toContain("CRITICAL_IMMINENT");
  });

  it("aligns sidebar nav links and breadcrumbs for /redistribution and /redistribution/[id]", () => {
    const allNavHrefs = NAV_GROUPS.flatMap((g) => g.items.map((i) => i.href));
    expect(allNavHrefs).toContain("/redistribution");

    expect(buildBreadcrumbs("/redistribution")).toEqual([
      { label: "Redistribution Centre", href: undefined },
    ]);
    expect(
      buildBreadcrumbs(`/redistribution/${VALID_REC_UUID}`, {
        [`/redistribution/${VALID_REC_UUID}`]: "REC-FLAGSHIP-DEMO",
      }),
    ).toEqual([
      { label: "Redistribution Centre", href: "/redistribution" },
      { label: "REC-FLAGSHIP-DEMO", href: undefined },
    ]);
  });
});
