import { redirect } from "next/navigation";
import { ExecutiveDashboard } from "@/components/dashboard";
import type { ForecastHorizonDays } from "@/components/shared/types";
import { ApiFailure } from "@/server/api/errors";
import { requirePrincipal } from "@/server/auth/session";
import { executiveDashboard } from "@/server/services/executive-dashboard";
import { getClock } from "@/server/clock";
import { getDb } from "@/server/db/client";

export const dynamic = "force-dynamic";

function parseInitialHorizon(raw?: string): ForecastHorizonDays {
  if (raw === "7" || raw === "7d") return 7;
  if (raw === "30" || raw === "30d") return 30;
  return 14;
}

export default async function Dashboard(props?: {
  searchParams?: Promise<{ facilityId?: string; horizon?: string }>;
}) {
  const actor = await requirePrincipal().catch((error) => {
    if (error instanceof ApiFailure && error.status === 401) redirect("/login");
    throw error;
  });

  const globalScope = actor.roles.includes("PLATFORM_ADMIN");
  const facilities = globalScope
    ? []
    : await getDb().facility.findMany({
        where: { id: { in: actor.facilityIds } },
        select: { id: true, code: true, name: true },
        orderBy: { code: "asc" },
      });

  const resolvedSearchParams = props?.searchParams
    ? await props.searchParams
    : undefined;

  const requestedFacilityId = resolvedSearchParams?.facilityId ?? null;
  const initialFacilityId =
    requestedFacilityId &&
    (globalScope || facilities.some((f) => f.id === requestedFacilityId))
      ? requestedFacilityId
      : null;

  return (
    <ExecutiveDashboard
      initialSnapshot={await executiveDashboard(
        { actor, db: getDb(), clock: getClock(), requestId: "dashboard-ssr" },
        {
          facilityId: initialFacilityId ?? undefined,
          horizonDays: parseInitialHorizon(resolvedSearchParams?.horizon),
          criticality: "ALL",
        },
      )}
      roles={actor.roles}
      globalScope={globalScope}
      assignedFacilities={facilities}
      assignedFacilityIds={actor.facilityIds}
      initialFacilityId={initialFacilityId}
      initialHorizon={parseInitialHorizon(resolvedSearchParams?.horizon)}
    />
  );
}
