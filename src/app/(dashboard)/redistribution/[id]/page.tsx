import * as React from "react";
import { redirect } from "next/navigation";
import { uuidSchema } from "@/contracts/common";
import { RedistributionDetailClient } from "@/components/redistribution/redistribution-detail-client";
import { ErrorState } from "@/components/shared/error-state";
import { PageContainer } from "@/components/shared/page-container";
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

export default async function RedistributionDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: SearchParamsInput;
}) {
  const actor = await requirePrincipal().catch((error) => {
    if (error instanceof ApiFailure && error.status === 401) redirect("/login");
    throw error;
  });

  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) {
    return (
      <PageContainer title="Recommendation Inspection">
        <ErrorState
          kind="not_found"
          title="Invalid recommendation identifier"
          message="The requested redistribution recommendation ID is not a valid UUID."
          backHref="/redistribution"
          backLabel="Return to Redistribution Centre"
        />
      </PageContainer>
    );
  }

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
      <RedistributionDetailClient
        recommendationId={id}
        actorScope={{
          userId: actor.id,
          roles: actor.roles,
          facilityIds: actor.facilityIds,
          isAdmin,
          ...(actor.isEvaluator ? { isEvaluator: true } : {}),
          scenarioAsOf,
        }}
        facilities={facilities}
        initialDonorId={pickFirst(resolvedParams.donorId)}
      />
    </React.Suspense>
  );
}
