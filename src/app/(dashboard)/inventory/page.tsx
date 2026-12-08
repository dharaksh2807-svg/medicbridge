import { redirect } from "next/navigation";
import { ApiFailure } from "@/server/api/errors";
import { requirePrincipal } from "@/server/auth/session";
import { InventoryHubClient } from "@/components/inventory/inventory-hub-client";

export const dynamic = "force-dynamic";

export default async function InventoryPage() {
  const actor = await requirePrincipal().catch((error) => {
    if (error instanceof ApiFailure && error.status === 401) redirect("/login");
    throw error;
  });

  return <InventoryHubClient actorRoles={actor.roles} />;
}
