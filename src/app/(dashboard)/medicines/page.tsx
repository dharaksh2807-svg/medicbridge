import { redirect } from "next/navigation";
import { ApiFailure } from "@/server/api/errors";
import { requirePrincipal } from "@/server/auth/session";
import { MedicineCatalogueClient } from "@/components/medicines/medicine-catalogue-client";

export const dynamic = "force-dynamic";

export default async function MedicinesPage() {
  await requirePrincipal().catch((error) => {
    if (error instanceof ApiFailure && error.status === 401) redirect("/login");
    throw error;
  });

  return <MedicineCatalogueClient />;
}
