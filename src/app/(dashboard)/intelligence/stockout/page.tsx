import { redirect } from "next/navigation";
import type { FacilityDTO, MedicineDTO } from "@/contracts/dto";
import type { ForecastHorizonDays } from "@/components/shared/types";
import {
  StockoutDashboard,
  type StockoutRiskLevel,
} from "@/components/intelligence/stockout";
import { ApiFailure } from "@/server/api/errors";
import { requirePrincipal } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { getClock } from "@/server/clock";
import type { StockoutDetailPayload } from "@/contracts/intelligence";

export const dynamic = "force-dynamic";

type SearchParamsInput = Promise<Record<string, string | string[] | undefined>>;

function pickFirst(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return typeof value === "string" && value.length > 0 ? value : null;
}

function parseHorizonParam(raw: string | null): ForecastHorizonDays {
  if (raw === "7" || raw === "7d") return 7;
  if (raw === "30" || raw === "30d") return 30;
  return 14;
}

function parsePriorityParam(raw: string | null): StockoutRiskLevel | "ALL" {
  if (
    raw === "CRITICAL" ||
    raw === "HIGH" ||
    raw === "MODERATE" ||
    raw === "LOW"
  ) {
    return raw;
  }
  return "ALL";
}

export default async function StockoutIntelligencePage({
  searchParams,
}: {
  searchParams?: SearchParamsInput;
}) {
  const actor = await requirePrincipal().catch((error) => {
    if (error instanceof ApiFailure && error.status === 401) redirect("/login");
    throw error;
  });

  const isPlatformAdmin = actor.roles.includes("PLATFORM_ADMIN");
  const canRecalculate =
    isPlatformAdmin || actor.roles.includes("FACILITY_MANAGER");

  const resolvedParams = searchParams ? await searchParams : {};

  const [facilityRecords, medicineRecords] = await Promise.all([
    isPlatformAdmin || actor.facilityIds.length > 0
      ? getDb().facility.findMany({
          where: isPlatformAdmin
            ? { status: "ACTIVE" }
            : { id: { in: actor.facilityIds }, status: "ACTIVE" },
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
        })
      : Promise.resolve([]),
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
      },
      orderBy: { displayName: "asc" },
    }),
  ]);

  const accessibleFacilities: FacilityDTO[] = facilityRecords.map((f) => ({
    id: f.id,
    code: f.code,
    name: f.name,
    type: f.type,
    status: f.status,
    latitude: f.latitude,
    longitude: f.longitude,
    address: f.address,
    storageCapabilities: f.storageCapabilities,
  }));

  const medicinesCatalog: MedicineDTO[] = medicineRecords.map((m) => ({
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
  }));

  const initialDetails: StockoutDetailPayload[] = [];

  const requestedFacilityId = pickFirst(resolvedParams.facilityId);
  const safeFacilityId =
    requestedFacilityId &&
    accessibleFacilities.some((f) => f.id === requestedFacilityId)
      ? requestedFacilityId
      : null;

  const requestedMedicineId = pickFirst(resolvedParams.medicineId);
  const safeMedicineId =
    requestedMedicineId &&
    (medicinesCatalog.some((m) => m.id === requestedMedicineId) ||
      initialDetails.some((d) => d.medicine.id === requestedMedicineId))
      ? requestedMedicineId
      : null;

  return (
    <StockoutDashboard
      initialDetails={initialDetails}
      allowMockPreview={false}
      initialAsOf={getClock().now().toISOString()}
      accessibleFacilities={accessibleFacilities}
      medicinesCatalog={medicinesCatalog}
      isPlatformAdmin={isPlatformAdmin}
      canRecalculate={canRecalculate}
      initialFacilityId={safeFacilityId}
      initialMedicineId={safeMedicineId}
      initialPriority={parsePriorityParam(pickFirst(resolvedParams.priority))}
      initialHorizon={parseHorizonParam(pickFirst(resolvedParams.horizon))}
    />
  );
}
