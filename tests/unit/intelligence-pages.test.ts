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
  usePathname: () => "/intelligence/expiry",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/intelligence/expiry-workspace", () => ({
  ExpiryWorkspace: (props: Record<string, unknown>) => {
    return JSON.stringify({ screen: "expiry", scope: props.actorScope });
  },
}));
vi.mock("@/components/intelligence/emergency-workspace", () => ({
  EmergencyWorkspace: (props: Record<string, unknown>) => {
    return JSON.stringify({ screen: "emergency", scope: props.actorScope });
  },
}));

import ExpiryIntelligencePage from "@/app/(dashboard)/intelligence/expiry/page";
import EmergencyIntelligencePage from "@/app/(dashboard)/intelligence/emergency/page";
import StockoutIntelligenceAliasPage from "@/app/(dashboard)/intelligence/stockout/page";
import StockoutIntelligenceCanonicalPage from "@/app/(dashboard)/intelligence/stockouts/page";
import { MOCK_EMERGENCY_ALERTS } from "@/components/intelligence/mock-intelligence-fixtures";
import { buildBreadcrumbs } from "@/components/navigation/breadcrumbs";
import { NAV_GROUPS } from "@/components/navigation/nav-config";

beforeEach(() => vi.resetAllMocks());

describe("Phase 2E Intelligence Server Pages & Navigation", () => {
  it("redirects unauthenticated users to /login on both /intelligence/expiry and /intelligence/emergency", async () => {
    mocks.principal.mockRejectedValue(
      new ApiFailure(401, "UNAUTHENTICATED", "Sign in required"),
    );
    mocks.redirect.mockImplementation(() => {
      throw new Error("redirect");
    });

    await expect(ExpiryIntelligencePage()).rejects.toThrow("redirect");
    await expect(EmergencyIntelligencePage()).rejects.toThrow("redirect");
    expect(mocks.findMany).not.toHaveBeenCalled();
  });

  it("scopes non-admin facility lookup to actor.facilityIds (fail-closed when empty)", async () => {
    mocks.principal.mockResolvedValue({
      id: "user-1",
      roles: ["INVENTORY_OFFICER"],
      facilityIds: [],
    });
    mocks.findMany.mockResolvedValue([]);

    const expiryHtml = renderToStaticMarkup(await ExpiryIntelligencePage());
    const emergencyHtml = renderToStaticMarkup(await EmergencyIntelligencePage());

    expect(mocks.findMany).toHaveBeenCalledTimes(2);
    expect(mocks.findMany.mock.calls[0][0].where).toEqual({
      id: { in: [] },
      status: "ACTIVE",
    });
    expect(expiryHtml).toContain("INVENTORY_OFFICER");
    expect(emergencyHtml).toContain("INVENTORY_OFFICER");
  });

  it("loads all active facilities for PLATFORM_ADMIN", async () => {
    mocks.principal.mockResolvedValue({
      id: "admin-1",
      roles: ["PLATFORM_ADMIN"],
      facilityIds: [],
    });
    mocks.findMany.mockResolvedValue([
      {
        id: "fac-a",
        code: "DEMO-A",
        name: "Synthetic Hospital",
        type: "HOSPITAL",
        status: "ACTIVE",
        storageCapabilities: ["AMBIENT"],
      },
    ]);

    const expiryHtml = renderToStaticMarkup(await ExpiryIntelligencePage());
    expect(mocks.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { status: "ACTIVE" } }),
    );
    expect(expiryHtml).toContain("PLATFORM_ADMIN");
  });

  it("aligns sidebar nav links and breadcrumbs for /intelligence/expiry and /intelligence/emergency", () => {
    const allNavHrefs = NAV_GROUPS.flatMap((g) => g.items.map((i) => i.href));
    expect(allNavHrefs).toContain("/intelligence/expiry");
    expect(allNavHrefs).toContain("/intelligence/emergency");

    expect(buildBreadcrumbs("/intelligence/expiry")).toEqual([
      { label: "Predictive Intelligence", href: undefined },
      { label: "Expiry Intelligence", href: undefined },
    ]);
    expect(buildBreadcrumbs("/intelligence/emergency")).toEqual([
      { label: "Predictive Intelligence", href: undefined },
      { label: "Emergency Intelligence", href: undefined },
    ]);
    expect(allNavHrefs).toContain("/intelligence/stockouts");
    expect(StockoutIntelligenceCanonicalPage).toBe(StockoutIntelligenceAliasPage);
    expect(buildBreadcrumbs("/intelligence/stockouts")).toEqual([
      { label: "Predictive Intelligence", href: undefined },
      { label: "Stockout Intelligence", href: undefined },
    ]);
    expect(buildBreadcrumbs("/intelligence/stockout")).toEqual([
      { label: "Predictive Intelligence", href: undefined },
      { label: "Stockout Intelligence", href: undefined },
    ]);
    for (const item of MOCK_EMERGENCY_ALERTS) {
      if (item.recommendedResponse.secondaryHref) {
        expect(item.recommendedResponse.secondaryHref).not.toContain("/logistics/transport");
      }
    }
  });
});
