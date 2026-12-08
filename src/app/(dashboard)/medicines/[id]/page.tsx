import { redirect } from "next/navigation";
import { uuidSchema } from "@/contracts/common";
import { ErrorState } from "@/components/shared/error-state";
import { PageContainer } from "@/components/shared/page-container";
import { ApiFailure } from "@/server/api/errors";
import { requirePrincipal } from "@/server/auth/session";
import { MedicineDetailClient } from "@/components/medicines/medicine-detail-client";

export const dynamic = "force-dynamic";

export default async function MedicineDetailPage({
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
      <PageContainer title="Medicine Detail">
        <ErrorState
          kind="not_found"
          title="Invalid medicine identifier"
          message="The requested medicine ID is not a valid UUID."
          backHref="/medicines"
          backLabel="Return to Medicine Catalogue"
        />
      </PageContainer>
    );
  }

  return <MedicineDetailClient medicineId={id} actorRoles={actor.roles} />;
}
