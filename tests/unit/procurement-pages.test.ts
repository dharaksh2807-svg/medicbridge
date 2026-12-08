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
  usePathname: () => "/procurement",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/procurement/procurement-centre-client", () => ({
  ProcurementCentreClient: (props: Record<string, unknown>) =>
    JSON.stringify({
      screen: "procurement-centre",
      scope: props.actorScope,
      filters: props.initialFilters,
    }),
}));
vi.mock("@/components/procurement/procurement-detail-client", () => ({
  ProcurementDetailClient: (props: Record<string, unknown>) =>
    JSON.stringify({
      screen: "procurement-detail",
      id: props.id,
      scope: props.actorScope,
    }),
}));

import ProcurementCentrePage from "@/app/(dashboard)/procurement/page";
import ProcurementDetailPage from "@/app/(dashboard)/procurement/[id]/page";
import { buildBreadcrumbs } from "@/components/navigation/breadcrumbs";
import { NAV_GROUPS } from "@/components/navigation/nav-config";

const VALID_PO_UUID = "8bb68656-f6a6-48d2-a651-e0f994bf49f3";

beforeEach(() => vi.resetAllMocks());

describe("Phase 4C Procurement Server Pages & Navigation", () => {
  it("redirects unauthenticated users to /login on /procurement and /procurement/[id]", async () => {
    mocks.principal.mockRejectedValue(
      new ApiFailure(401, "UNAUTHENTICATED", "Sign in required"),
    );
    mocks.redirect.mockImplementation(() => {
      throw new Error("redirect");
    });

    await expect(ProcurementCentrePage({})).rejects.toThrow("redirect");
    await expect(
      ProcurementDetailPage({ params: Promise.resolve({ id: VALID_PO_UUID }) }),
    ).rejects.toThrow("redirect");
    expect(mocks.findMany).not.toHaveBeenCalled();
  });

  it("returns 404 ErrorState for invalid UUID on /procurement/[id] without querying DB", async () => {
    mocks.principal.mockResolvedValue({
      id: "admin-1",
      roles: ["PLATFORM_ADMIN"],
      facilityIds: [],
    });

    const html = renderToStaticMarkup(
      await ProcurementDetailPage({
        params: Promise.resolve({ id: "not-a-uuid" }),
      }),
    );

    expect(mocks.findMany).not.toHaveBeenCalled();
    expect(html).toContain("Invalid procurement identifier");
    expect(html).toContain("Return to Procurement Centre");
  });

  it("scopes non-admin facility lookup fail-closed when facilityIds is empty", async () => {
    mocks.principal.mockResolvedValue({
      id: "user-1",
      roles: ["PROCUREMENT_OFFICER"],
      facilityIds: [],
    });
    mocks.findMany.mockResolvedValue([]);

    const listHtml = renderToStaticMarkup(await ProcurementCentrePage({}));
    const detailHtml = renderToStaticMarkup(
      await ProcurementDetailPage({
        params: Promise.resolve({ id: VALID_PO_UUID }),
      }),
    );

    expect(mocks.findMany).toHaveBeenCalledTimes(2);
    expect(mocks.findMany.mock.calls[0][0].where).toEqual({
      id: { in: [] },
      status: "ACTIVE",
    });
    expect(listHtml).toContain("PROCUREMENT_OFFICER");
    expect(detailHtml).toContain(VALID_PO_UUID);
  });

  it("rejects out-of-scope facilityId filter for non-admin and forwards valid params", async () => {
    mocks.principal.mockResolvedValue({
      id: "proc-a",
      roles: ["PROCUREMENT_OFFICER"],
      facilityIds: ["8d90f3dc-a984-433a-a433-154939c46d37"],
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
      await ProcurementCentrePage({
        searchParams: Promise.resolve({
          facilityId: "04e194ab-15b8-4de3-aff0-b9f548715518",
          medicineId: "6d7d030f-7737-4ca4-aaeb-139c23b4930a",
          tab: "orders",
          status: "SUBMITTED",
        }),
      }),
    );

    const decoded = JSON.parse(html.replaceAll("&quot;", '"')) as {
      filters: Record<string, unknown>;
    };
    expect(decoded.filters.facilityId).toBeNull();
    expect(decoded.filters.tab).toBe("orders");
    expect(decoded.filters.status).toBe("SUBMITTED");
    expect(decoded.filters.medicineId).toBe("6d7d030f-7737-4ca4-aaeb-139c23b4930a");
  });

  it("aligns sidebar navigation and breadcrumbs for /procurement and /procurement/[id]", () => {
    const allNavHrefs = NAV_GROUPS.flatMap((g) => g.items.map((i) => i.href));
    expect(allNavHrefs).toContain("/procurement");

    expect(buildBreadcrumbs("/procurement")).toEqual([
      { label: "Procurement Centre", href: undefined },
    ]);
    expect(
      buildBreadcrumbs(`/procurement/${VALID_PO_UUID}`, {
        [`/procurement/${VALID_PO_UUID}`]: "PO-8BB68656",
      }),
    ).toEqual([
      { label: "Procurement Centre", href: "/procurement" },
      { label: "PO-8BB68656", href: undefined },
    ]);
  });
});
