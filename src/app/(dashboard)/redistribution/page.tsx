import * as React from "react";
import { redirect } from "next/navigation";
import {
  RedistributionCentreClient,
} from "@/components/redistribution/redistribution-centre-client";
import { parseUrgencyParam } from "@/components/redistribution/api-client";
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

export default async function RedistributionCentrePage({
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

  const requestedFacilityId = pickFirst(resolvedParams.facilityId);
  const safeFacilityId =
    requestedFacilityId &&
    (isAdmin || facilities.some((f) => f.id === requestedFacilityId))
      ? requestedFacilityId
      : null;

  return (
    <React.Suspense
      fallback={
        <div className="p-6">
          <KpiRowSkeleton count={4} />
        </div>
      }
    >
      <RedistributionCentreClient
        actorScope={{
          userId: actor.id,
          roles: actor.roles,
          facilityIds: actor.facilityIds,
          isAdmin,
          ...(actor.isEvaluator ? { isEvaluator: true } : {}),
          scenarioAsOf,
        }}
        facilities={facilities}
        initialFilters={{
          facilityId: safeFacilityId,
          recipientFacilityId: pickFirst(resolvedParams.recipientFacilityId),
          medicineId: pickFirst(resolvedParams.medicineId),
          donorBatchId: pickFirst(resolvedParams.donorBatchId),
          priority: parseUrgencyParam(pickFirst(resolvedParams.priority)),
          searchQuery: pickFirst(resolvedParams.q) ?? "",
        }}
        initialSelectedId={pickFirst(resolvedParams.selected)}
      />
    </React.Suspense>
  );
}
