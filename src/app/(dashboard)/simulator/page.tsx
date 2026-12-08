import { redirect } from "next/navigation";
import { SimulatorClient } from "@/components/simulation/simulator-client";
import { ApiFailure } from "@/server/api/errors";
import { requirePrincipal } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { canPersistSimulation } from "@/server/permissions/policy";

export const dynamic = "force-dynamic";

export default async function SimulatorPage() {
  const actor = await requirePrincipal().catch((error) => {
    if (error instanceof ApiFailure && error.status === 401) redirect("/login");
    throw error;
  });

  const isAdmin = actor.roles.includes("PLATFORM_ADMIN");
  const canRunSimulation = canPersistSimulation(actor.roles);
  const facilities = await getDb().facility.findMany({
    where: isAdmin
      ? { status: "ACTIVE" }
      : { id: { in: actor.facilityIds }, status: "ACTIVE" },
    select: { id: true, code: true, name: true },
    orderBy: { code: "asc" },
  });

  return (
    <SimulatorClient
      facilities={facilities}
      isAdmin={isAdmin}
      canRunSimulation={canRunSimulation}
    />
  );
}
