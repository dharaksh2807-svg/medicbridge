import { redirect } from "next/navigation";
import { FacilityDetailView } from "@/components/facilities";
import {
  loadActiveFacilitiesSafe,
  loadFacilityDetailSafe,
} from "@/components/facilities/server-facilities";
import { ApiFailure } from "@/server/api/errors";
import { requirePrincipal } from "@/server/auth/session";

export const dynamic = "force-dynamic";

export default async function FacilityDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ tab?: string }>;
}) {
  const actor = await requirePrincipal().catch((error) => {
    if (error instanceof ApiFailure && error.status === 401) redirect("/login");
    throw error;
  });

  const [{ id }, facilities, resolvedSearchParams] = await Promise.all([
    params,
    loadActiveFacilitiesSafe(),
    searchParams ? searchParams : Promise.resolve(undefined),
  ]);

  const initialDetail = await loadFacilityDetailSafe(actor, id);
  const globalScope = actor.roles.includes("PLATFORM_ADMIN");

  return (
    <FacilityDetailView
      facilityIdOrCode={id}
      initialFacilities={facilities}
      initialDetail={initialDetail}
      principalScope={{
        roles: actor.roles,
        facilityIds: actor.facilityIds,
        globalScope,
      }}
      initialTab={resolvedSearchParams?.tab}
    />
  );
}
