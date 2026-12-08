import * as React from "react";
import { redirect } from "next/navigation";
import { EmergencyWorkspace } from "@/components/intelligence/emergency-workspace";
import { KpiRowSkeleton } from "@/components/shared/skeletons";
import type { ShellFacilitySummary } from "@/components/shared/types";
import { ApiFailure } from "@/server/api/errors";
import { requirePrincipal } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { getClock } from "@/server/clock";

export const dynamic = "force-dynamic";

export default async function EmergencyIntelligencePage() {
  const actor = await requirePrincipal().catch((error) => {
    if (error instanceof ApiFailure && error.status === 401) redirect("/login");
    throw error;
  });

  const isAdmin = actor.roles.includes("PLATFORM_ADMIN");
  const facilityRecords = await getDb().facility.findMany({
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
  });

  const facilities: ShellFacilitySummary[] = facilityRecords.map((f) => ({
    id: f.id,
    code: f.code,
    name: f.name,
    type: f.type,
    status: f.status,
    storageCapabilities: f.storageCapabilities,
  }));

  const scenarioAsOf = getClock().now().toISOString();

  return (
    <React.Suspense fallback={<div className="p-6"><KpiRowSkeleton count={4} /></div>}>
      <EmergencyWorkspace
        actorScope={{
          userId: actor.id,
          roles: actor.roles,
          facilityIds: actor.facilityIds,
          isAdmin,
          scenarioAsOf,
        }}
        facilities={facilities}
      />
    </React.Suspense>
  );
}
