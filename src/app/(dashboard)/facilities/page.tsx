import { redirect } from "next/navigation";
import { FacilityDirectoryView } from "@/components/facilities";
import {
  loadActiveFacilitiesSafe,
  loadDirectoryHealthSafe,
} from "@/components/facilities/server-facilities";
import { ApiFailure } from "@/server/api/errors";
import { requirePrincipal } from "@/server/auth/session";

export const dynamic = "force-dynamic";

export default async function FacilitiesPage(props?: {
  searchParams?: Promise<{
    q?: string;
    type?: string;
    region?: string;
    health?: string;
    indicator?: string;
  }>;
}) {
  const actor = await requirePrincipal().catch((error) => {
    if (error instanceof ApiFailure && error.status === 401) redirect("/login");
    throw error;
  });

  const [facilities, liveHealthMap, query] = await Promise.all([
    loadActiveFacilitiesSafe(),
    loadDirectoryHealthSafe(actor),
    props?.searchParams ? props.searchParams : Promise.resolve(undefined),
  ]);

  const globalScope = actor.roles.includes("PLATFORM_ADMIN");

  return (
    <FacilityDirectoryView
      initialFacilities={facilities}
      initialLiveHealthMap={liveHealthMap}
      principalScope={{
        roles: actor.roles,
        facilityIds: actor.facilityIds,
        globalScope,
      }}
      initialQuery={query?.q}
      initialType={query?.type}
      initialRegion={query?.region}
      initialHealth={query?.health}
      initialIndicator={query?.indicator}
    />
  );
}
