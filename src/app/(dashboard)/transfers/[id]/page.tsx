import * as React from "react";
import { redirect } from "next/navigation";
import { uuidSchema } from "@/contracts/common";
import { TransferDetailClient } from "@/components/transfers";
import { ErrorState } from "@/components/shared/error-state";
import { PageContainer } from "@/components/shared/page-container";
import { KpiRowSkeleton } from "@/components/shared/skeletons";
import type { ShellFacilitySummary } from "@/components/shared/types";
import { ApiFailure } from "@/server/api/errors";
import { requirePrincipal } from "@/server/auth/session";
import { getDb } from "@/server/db/client";

export const dynamic = "force-dynamic";

export default async function TransferDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const actor = await requirePrincipal().catch((error) => {
    if (error instanceof ApiFailure && error.status === 401) redirect("/login");
    throw error;
  });

  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) {
    return (
      <PageContainer title="Transfer Tracking & Reconciliation">
        <ErrorState
          kind="not_found"
          title="Invalid transfer identifier"
          message="The requested transfer ID is not a valid UUID."
          backHref="/transfers"
          backLabel="Return to Transfers Pipeline"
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

  return (
    <React.Suspense
      fallback={
        <div className="p-6">
          <KpiRowSkeleton count={3} />
        </div>
      }
    >
      <TransferDetailClient
        transferId={id}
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
