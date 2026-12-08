import { redirect } from "next/navigation";
import { uuidSchema } from "@/contracts/common";
import { ErrorState } from "@/components/shared/error-state";
import { PageContainer } from "@/components/shared/page-container";
import { ApiFailure } from "@/server/api/errors";
import { requirePrincipal } from "@/server/auth/session";
import { BatchDetailClient } from "@/components/inventory/batch-detail-client";

export const dynamic = "force-dynamic";

export default async function BatchDetailPage({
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
      <PageContainer title="Batch Detail & Genealogy">
        <ErrorState
          kind="not_found"
          title="Invalid batch identifier"
          message="The requested batch ID is not a valid UUID."
          backHref="/inventory"
          backLabel="Return to Inventory Hub"
        />
      </PageContainer>
    );
  }

  return <BatchDetailClient batchId={id} actorRoles={actor.roles} />;
}
