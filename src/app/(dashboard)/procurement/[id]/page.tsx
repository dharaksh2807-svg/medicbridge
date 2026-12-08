import * as React from "react";
import { redirect } from "next/navigation";
import { uuidSchema } from "@/contracts/common";
import { ProcurementDetailClient } from "@/components/procurement/procurement-detail-client";
import { ErrorState } from "@/components/shared/error-state";
import { PageContainer } from "@/components/shared/page-container";
import { KpiRowSkeleton } from "@/components/shared/skeletons";
import type { ShellFacilitySummary } from "@/components/shared/types";
import { ApiFailure } from "@/server/api/errors";
import { requirePrincipal } from "@/server/auth/session";
import { getDb } from "@/server/db/client";

export const dynamic = "force-dynamic";

export default async function ProcurementDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const actor = await requirePrincipal().catch((error) => {
    if (error instanceof ApiFailure && error.status === 401) redirect("/login");
    throw error;
  });

  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) {
    return (
      <PageContainer title="Procurement Inspection">
        <ErrorState
          kind="not_found"
          title="Invalid procurement identifier"
          message="The requested purchase order or recommendation ID is not a valid UUID."
          backHref="/procurement"
          backLabel="Return to Procurement Centre"
        />
      </PageContainer>
    );
  }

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

  const scenarioAsOf =
    process.env.SCENARIO_AS_OF ?? "2026-12-06T00:00:00.000Z";

  const resolvedQuery = searchParams
    ? await searchParams
    : ({} as Record<string, string | string[] | undefined>);
  const rawKind = Array.isArray(resolvedQuery.kind)
    ? resolvedQuery.kind[0]
    : resolvedQuery.kind;
  const preferredKind =
    rawKind === "recommendation" || rawKind === "po" ? rawKind : undefined;

  return (
    <React.Suspense
      fallback={
        <div className="p-6">
          <KpiRowSkeleton count={4} />
        </div>
      }
    >
      <ProcurementDetailClient
        id={id}
        preferredKind={preferredKind}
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
