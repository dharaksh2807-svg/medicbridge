import * as React from "react";
import { redirect } from "next/navigation";
import {
  ApprovalsWorkspaceClient,
  parseApprovalQueueTab,
} from "@/components/transfers";
import { KpiRowSkeleton } from "@/components/shared/skeletons";
import type { ShellFacilitySummary } from "@/components/shared/types";
import { ApiFailure } from "@/server/api/errors";
import { requirePrincipal } from "@/server/auth/session";
import { getDb } from "@/server/db/client";

export const dynamic = "force-dynamic";

type SearchParamsInput = Promise<Record<string, string | string[] | undefined>>;

function pickFirst(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return typeof value === "string" && value.length > 0 ? value : null;
}

export default async function ApprovalsPage({
  searchParams,
}: {
  searchParams?: SearchParamsInput;
}) {
  const actor = await requirePrincipal().catch((error) => {
    if (error instanceof ApiFailure && error.status === 401) redirect("/login");
    throw error;
  });

  const isAdmin = actor.roles.includes("PLATFORM_ADMIN");
  const [facilityRecords, resolvedParams] = await Promise.all([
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
    searchParams
      ? searchParams
      : Promise.resolve<Record<string, string | string[] | undefined>>({}),
  ]);

  const facilities: ShellFacilitySummary[] = facilityRecords.map((f) => ({
    id: f.id,
    code: f.code,
    name: f.name,
    type: f.type,
    status: f.status,
    storageCapabilities: f.storageCapabilities,
  }));

  const scenarioAsOf =
    process.env.SCENARIO_AS_OF ?? "2026-12-06T00:00:00.000Z";

  return (
    <React.Suspense
      fallback={
        <div className="p-6">
          <KpiRowSkeleton count={4} />
        </div>
      }
    >
      <ApprovalsWorkspaceClient
        actorScope={{
          userId: actor.id,
          roles: actor.roles,
          facilityIds: actor.facilityIds,
          isAdmin,
          scenarioAsOf,
        }}
        facilities={facilities}
        initialTab={parseApprovalQueueTab(pickFirst(resolvedParams.tab))}
        initialSelectedId={pickFirst(resolvedParams.selected)}
      />
    </React.Suspense>
  );
}
