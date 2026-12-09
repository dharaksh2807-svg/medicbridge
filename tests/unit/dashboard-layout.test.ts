import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ApiFailure } from "@/server/api/errors";

const mocks = vi.hoisted(() => ({
  principal: vi.fn(),
  userFindUnique: vi.fn(),
  facilityFindMany: vi.fn(),
  redirect: vi.fn(),
  shellProps: vi.fn(),
}));

vi.mock("@/server/auth/session", () => ({ requirePrincipal: mocks.principal }));
vi.mock("@/server/db/client", () => ({
  getDb: () => ({
    user: { findUnique: mocks.userFindUnique },
    facility: { findMany: mocks.facilityFindMany },
  }),
}));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/components/navigation/authenticated-dashboard-shell", () => ({
  AuthenticatedDashboardShell: (props: Record<string, unknown>) => {
    mocks.shellProps(props);
    return null;
  },
}));

import DashboardLayout from "@/app/(dashboard)/layout";

beforeEach(() => vi.resetAllMocks());

describe("dashboard shell server layout", () => {
  it("redirects unauthenticated requests to /login before database queries", async () => {
    mocks.principal.mockRejectedValue(
      new ApiFailure(401, "UNAUTHENTICATED", "Sign in required"),
    );
    mocks.redirect.mockImplementation(() => {
      throw new Error("redirect");
    });

    await expect(
      DashboardLayout({ children: "child" }),
    ).rejects.toThrow("redirect");
    expect(mocks.userFindUnique).not.toHaveBeenCalled();
    expect(mocks.facilityFindMany).not.toHaveBeenCalled();
  });

  it("injects server-verified user, scoped facilities, and non-mock flags", async () => {
    mocks.principal.mockResolvedValue({
      id: "user-1",
      roles: ["INVENTORY_OFFICER"],
      facilityIds: ["fac-a"],
    });
    mocks.userFindUnique.mockResolvedValue({
      name: "Demo INVENTORY OFFICER",
      email: "inventory_officer@demo.medibridge.invalid",
    });
    mocks.facilityFindMany.mockResolvedValue([
      {
        id: "fac-a",
        code: "DEMO-A",
        name: "Synthetic Central Community Hospital",
        type: "HOSPITAL",
        status: "ACTIVE",
        storageCapabilities: ["AMBIENT"],
      },
    ]);

    renderToStaticMarkup(await DashboardLayout({ children: "child" }));

    expect(mocks.facilityFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: { in: ["fac-a"] }, status: "ACTIVE" },
      }),
    );
    expect(mocks.shellProps).toHaveBeenCalledWith(
      expect.objectContaining({
        initialUser: {
          id: "user-1",
          name: "Demo INVENTORY OFFICER",
          email: "inventory_officer@demo.medibridge.invalid",
          roles: ["INVENTORY_OFFICER"],
          facilityIds: ["fac-a"],
          isMockPreview: false,
        },
        initialFacilities: [
          expect.objectContaining({ id: "fac-a", code: "DEMO-A" }),
        ],
        initialNotifications: [],
        initialBadges: {},
      }),
    );
  });

  it("loads all active facilities for PLATFORM_ADMIN", async () => {
    mocks.principal.mockResolvedValue({
      id: "admin-1",
      roles: ["PLATFORM_ADMIN"],
      facilityIds: ["fac-a"],
    });
    mocks.userFindUnique.mockResolvedValue({
      name: "Demo PLATFORM ADMIN",
      email: "platform_admin@demo.medibridge.invalid",
    });
    mocks.facilityFindMany.mockResolvedValue([]);

    renderToStaticMarkup(await DashboardLayout({ children: "child" }));

    expect(mocks.facilityFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { status: "ACTIVE" },
      }),
    );
  });

  it("passes evaluator access notice through topBanner outside main children", async () => {
    mocks.principal.mockResolvedValue({
      id: "eval-1",
      roles: ["AUDITOR"],
      facilityIds: ["fac-a"],
      isEvaluator: true,
    });
    mocks.userFindUnique.mockResolvedValue({
      name: "Read-only synthetic evaluator",
      email: "evaluator@demo.medibridge.invalid",
    });
    mocks.facilityFindMany.mockResolvedValue([]);

    renderToStaticMarkup(await DashboardLayout({ children: "child" }));

    const shellCall = mocks.shellProps.mock.calls[0][0] as {
      topBanner?: unknown;
      children?: unknown;
    };
    expect(shellCall.children).toBe("child");
    const bannerHtml = renderToStaticMarkup(
      shellCall.topBanner as React.ReactElement,
    );
    expect(bannerHtml).toContain('aria-label="Evaluator access"');
    expect(bannerHtml).toContain('href="/evaluator"');
    expect(bannerHtml).toContain('href="/evaluator/simulator"');
  });
});
