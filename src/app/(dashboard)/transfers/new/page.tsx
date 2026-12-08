import * as React from "react";
import { redirect } from "next/navigation";
import {
  NewTransferClient,
  parseTransferUrgencyParam,
} from "@/components/transfers";
import type { FacilityDTO, MedicineDTO } from "@/contracts/dto";
import { KpiRowSkeleton } from "@/components/shared/skeletons";
import { ApiFailure } from "@/server/api/errors";
import { requirePrincipal } from "@/server/auth/session";
import { getDb } from "@/server/db/client";

export const dynamic = "force-dynamic";

type SearchParamsInput = Promise<Record<string, string | string[] | undefined>>;

function pickFirst(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return typeof value === "string" && value.length > 0 ? value : null;
}

export default async function NewTransferPage({
  searchParams,
}: {
  searchParams?: SearchParamsInput;
}) {
  const actor = await requirePrincipal().catch((error) => {
    if (error instanceof ApiFailure && error.status === 401) redirect("/login");
    throw error;
  });

  const isAdmin = actor.roles.includes("PLATFORM_ADMIN");

  const [facilityRecords, medicineRecords, resolvedParams] = await Promise.all([
    getDb().facility.findMany({
      where: { status: "ACTIVE" },
      select: {
        id: true,
        code: true,
        name: true,
        type: true,
        status: true,
        latitude: true,
        longitude: true,
        address: true,
        storageCapabilities: true,
      },
      orderBy: { code: "asc" },
    }),
    getDb().medicine.findMany({
      where: { active: true },
      select: {
        id: true,
        canonicalCode: true,
        genericName: true,
        displayName: true,
        strength: true,
        dosageForm: true,
        unitOfMeasure: true,
        category: true,
        configuredCriticality: true,
        storageRequirements: true,
        active: true,
      },
      orderBy: { canonicalCode: "asc" },
    }),
    searchParams
      ? searchParams
      : Promise.resolve<Record<string, string | string[] | undefined>>({}),
  ]);

  const facilities: FacilityDTO[] = facilityRecords.map((f) => ({
    id: f.id,
    code: f.code,
    name: f.name,
    type: f.type,
    status: f.status,
    latitude: f.latitude ?? null,
    longitude: f.longitude ?? null,
    address: f.address ?? null,
    storageCapabilities: f.storageCapabilities,
  }));

  const medicines: MedicineDTO[] = medicineRecords.map((m) => ({
    id: m.id,
    canonicalCode: m.canonicalCode,
    genericName: m.genericName,
    displayName: m.displayName,
    strength: m.strength,
    dosageForm: m.dosageForm,
    unitOfMeasure: m.unitOfMeasure,
    category: m.category,
    criticality: m.configuredCriticality,
    storageRequirements: m.storageRequirements,
    active: m.active,
  }));

  const rawQty =
    pickFirst(resolvedParams.proposedQuantity) ??
    pickFirst(resolvedParams.quantity);
  const parsedQty = rawQty ? Number.parseInt(rawQty, 10) : null;
  const rawPriority = pickFirst(resolvedParams.priority);
  const parsedPriority =
    rawPriority && rawPriority !== "ALL"
      ? parseTransferUrgencyParam(rawPriority)
      : "ALL";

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
      <NewTransferClient
        actorScope={{
          userId: actor.id,
          roles: actor.roles,
          facilityIds: actor.facilityIds,
          isAdmin,
          scenarioAsOf,
        }}
        facilities={facilities}
        medicines={medicines}
        initialPrefill={{
          recommendationId: pickFirst(resolvedParams.recommendationId),
          donorFacilityId: pickFirst(resolvedParams.donorFacilityId),
          recipientFacilityId: pickFirst(resolvedParams.recipientFacilityId),
          medicineId: pickFirst(resolvedParams.medicineId),
          proposedQuantity:
            parsedQty && Number.isFinite(parsedQty) && parsedQty > 0
              ? parsedQty
              : null,
          priority: parsedPriority === "ALL" ? null : parsedPriority,
          donorBatchId: pickFirst(resolvedParams.donorBatchId),
          reason: pickFirst(resolvedParams.reason),
        }}
      />
    </React.Suspense>
  );
}
