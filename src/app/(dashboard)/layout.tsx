import * as React from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import "@/styles/tokens.css";
import { AuthenticatedDashboardShell } from "@/components/navigation/authenticated-dashboard-shell";
import {
  isNavigationAvailable,
  NAV_GROUPS,
} from "@/components/navigation/nav-config";
import type {
  GlobalSearchItem,
  ShellFacilitySummary,
  ShellUserProfile,
} from "@/components/shared/types";
import { ApiFailure } from "@/server/api/errors";
import { requirePrincipal } from "@/server/auth/session";
import { getDb } from "@/server/db/client";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const actor = await requirePrincipal().catch((error) => {
    if (error instanceof ApiFailure && error.status === 401) redirect("/login");
    throw error;
  });

  const isAdmin = actor.roles.includes("PLATFORM_ADMIN");
  const [userRecord, facilityRecords] = await Promise.all([
    getDb().user.findUnique({
      where: { id: actor.id },
      select: { name: true, email: true },
    }),
    getDb().facility.findMany({
      where: isAdmin
        ? { status: "ACTIVE" }
        : { id: { in: actor.facilityIds }, status: "ACTIVE" },
      select: {
        id: true,
        code: true,
        name: true,
        type: true,
        status: true,
        storageCapabilities: true,
      },
      orderBy: { code: "asc" },
    }),
  ]);

  const initialUser: ShellUserProfile = {
    id: actor.id,
    name: userRecord?.name ?? "MediBridge User",
    email: userRecord?.email ?? "",
    roles: actor.roles,
    facilityIds: actor.facilityIds,
    isMockPreview: false,
  };

  const initialFacilities: ShellFacilitySummary[] = facilityRecords.map((f) => ({
    id: f.id,
    code: f.code,
    name: f.name,
    type: f.type,
    status: f.status,
    storageCapabilities: f.storageCapabilities,
  }));

  const mountedScreens: GlobalSearchItem[] = NAV_GROUPS.flatMap((group) =>
    group.items
      .filter(
        (item) =>
          isNavigationAvailable(item.href) &&
          item.href !== "/dashboard" &&
          (!item.requiredRoles ||
            item.requiredRoles.some((role) => actor.roles.includes(role))),
      )
      .map((item) => ({
        id: `screen-${item.id}`,
        group: "Screen" as const,
        title: item.label,
        subtitle: `${group.label} · ${item.href}`,
        href: item.href,
      })),
  );

  const initialSearchItems: GlobalSearchItem[] = [
    {
      id: "screen-dashboard",
      group: "Screen",
      title: "Operational Dashboard",
      subtitle: "Verified role and authorised facility scope",
      href: "/dashboard",
    },
    ...mountedScreens,
    ...initialFacilities.map((facility) => ({
      id: `facility-${facility.id}`,
      group: "Facility" as const,
      title: facility.name,
      subtitle: `${facility.type} · ${facility.storageCapabilities.join(", ")}`,
      code: facility.code,
      href: `/facilities/${facility.id}`,
      provenance: "VERIFIED" as const,
    })),
  ];

  return (
    <React.Suspense
      fallback={
        <div className="flex min-h-screen bg-[#F8FAFC]">
          <div className="hidden shrink-0 bg-[#0B1220] lg:block lg:w-[68px] xl:w-64" />
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="h-14 border-b border-[#E2E8F0] bg-white" />
            <main className="mx-auto w-full max-w-[1520px] p-6">
              <div className="h-8 w-64 animate-pulse rounded bg-[#E2E8F0]" />
            </main>
          </div>
        </div>
      }
    >
      <AuthenticatedDashboardShell
        initialUser={initialUser}
        initialFacilities={initialFacilities}
        initialNotifications={[]}
        initialBadges={{}}
        initialSearchItems={initialSearchItems}
        topBanner={
          actor.isEvaluator ? (
            <aside
              aria-label="Evaluator access"
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-[#99F6E4] bg-[#F0FDFA] px-4 py-2 text-xs text-[#115E59] sm:px-6"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded border border-[#99F6E4] bg-white px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.04em] text-[#0F766E]">
                  Read-Only Evaluator
                </span>
                <span className="font-medium text-[#0F172A]">
                  Read-only synthetic evaluator mode.
                </span>
              </div>
              <nav
                aria-label="Evaluator journey shortcuts"
                className="flex flex-wrap items-center gap-x-3 gap-y-1 font-medium text-[#334155]"
              >
                <Link className="underline text-[#0F766E] hover:text-[#115E59]" href="/evaluator">
                  Five-capability walkthrough
                </Link>
                <span aria-hidden="true" className="text-[#94A3B8]">
                  ·
                </span>
                <Link
                  className="hover:text-[#0F766E] hover:underline"
                  href="/intelligence/stockouts"
                >
                  1. Stockouts
                </Link>
                <Link
                  className="hover:text-[#0F766E] hover:underline"
                  href="/intelligence/expiry"
                >
                  2. Expiry
                </Link>
                <Link
                  className="hover:text-[#0F766E] hover:underline"
                  href="/redistribution"
                >
                  3. Redistribution
                </Link>
                <Link
                  className="hover:text-[#0F766E] hover:underline"
                  href="/procurement"
                >
                  4. Procurement
                </Link>
                <span aria-hidden="true" className="text-[#94A3B8]">
                  ·
                </span>
                <Link
                  className="underline text-[#0F766E] hover:text-[#115E59]"
                  href="/evaluator/simulator"
                >
                  Stateless simulator example
                </Link>
              </nav>
            </aside>
          ) : undefined
        }
      >
        {children}
      </AuthenticatedDashboardShell>
    </React.Suspense>
  );
}
