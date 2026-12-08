import * as React from "react";
import { redirect } from "next/navigation";
import { LogisticsMapWorkspace } from "@/components/logistics";
import { loadActiveFacilitiesSafe } from "@/components/facilities/server-facilities";
import { MapSkeleton } from "@/components/shared/skeletons";
import { ApiFailure } from "@/server/api/errors";
import { requirePrincipal } from "@/server/auth/session";

export const dynamic = "force-dynamic";

type SearchParamsInput = Promise<Record<string, string | string[] | undefined>>;

function pickFirst(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return typeof value === "string" && value.length > 0 ? value : null;
}

export default async function LogisticsMapPage({
  searchParams,
}: {
  searchParams?: SearchParamsInput;
}) {
  const actor = await requirePrincipal().catch((error) => {
    if (error instanceof ApiFailure && error.status === 401) redirect("/login");
    throw error;
  });

  const [facilities, resolvedParams] = await Promise.all([
    loadActiveFacilitiesSafe(),
    searchParams ? searchParams : Promise.resolve({} as Record<string, string | string[] | undefined>),
  ]);

  const isAdmin = actor.roles.includes("PLATFORM_ADMIN");
  const scenarioAsOf =
    process.env.SCENARIO_AS_OF ?? "2026-12-06T00:00:00.000Z";

  const viewParam = pickFirst(resolvedParams.view);

  return (
    <React.Suspense
      fallback={
        <div className="p-6">
          <MapSkeleton className="min-h-[560px]" />
        </div>
      }
    >
      <LogisticsMapWorkspace
        initialFacilities={facilities}
        actorScope={{
          userId: actor.id,
          roles: actor.roles,
          facilityIds: actor.facilityIds,
          isAdmin,
          scenarioAsOf,
        }}
        initialQueryFacilityId={pickFirst(resolvedParams.facilityId)}
        initialRecipientFacilityId={pickFirst(resolvedParams.recipientFacilityId)}
        initialMedicineId={pickFirst(resolvedParams.medicineId)}
        initialDonorFacilityId={pickFirst(resolvedParams.donorFacilityId)}
        initialViewMode={viewParam === "list" ? "list" : "map"}
      />
    </React.Suspense>
  );
}
