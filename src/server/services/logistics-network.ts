import "server-only";
import type { LogisticsNetworkPayload, ActiveTransferCorridor, MapFacilityNode, TransportProfileOption } from "@/contracts/logistics-views";
import { logisticsRequestSchema } from "@/contracts/phase-three";
import { facilityDTO } from "./dto";
import { exists, fail, readSnapshot, type ServiceContext } from "./context";
import { loadRedistribution } from "./redistribution";
import { resolveLogisticsRoute } from "./logistics";
import { requireScope } from "@/server/permissions/policy";

export async function logisticsEstimate(ctx: ServiceContext, body: unknown, kind: "route" | "transport" | "cost") {
  const input = logisticsRequestSchema.parse(body);
  if (kind === "route") {
    const hasEndpointScope =
      ctx.actor.roles.includes("PLATFORM_ADMIN") ||
      ctx.actor.facilityIds.includes(input.originFacilityId) ||
      ctx.actor.facilityIds.includes(input.destinationFacilityId);
    if (!hasEndpointScope) requireScope(ctx.actor, input.destinationFacilityId);
  } else {
    requireScope(ctx.actor, input.destinationFacilityId);
  }
  if (input.departureAt && input.departureAt !== ctx.clock.now().toISOString())
    fail(422, "DEPARTURE_UNAVAILABLE", "Future departure simulation requires Phase 4 scenario support.");
  if (kind === "route") {
    const facilities = await ctx.db.facility.findMany({ where: { status: "ACTIVE" } });
    const cached = await ctx.db.routeCache.findMany();
    const resolved = await resolveLogisticsRoute(facilities, input.originFacilityId, input.destinationFacilityId, ctx.clock.now().toISOString(), cached);
    return { ...resolved.route, waypoints: resolved.waypoints, sourceMetadata: resolved.result.sourceMetadata, failure: resolved.result.failure, alternatives: resolved.result.alternatives };
  }
  if (!input.medicineId) fail(422, "VALIDATION_ERROR", "Medicine is required to derive safety and pricing.");
  const list = await loadRedistribution(ctx, {}, { recipientFacilityId: input.destinationFacilityId, medicineId: input.medicineId, pricingProfileId: input.pricingProfileId });
  const record = exists(list.recommendations[0] ?? null);
  const candidate = exists(record.recommendation.candidates.find(c => c.donorFacility.id === input.originFacilityId) ?? null);
  return { ...(kind === "cost" ? candidate.cost : candidate.transport), feasible: candidate.feasible, rejectionCodes: candidate.rejectionCodes, quantity: candidate.transferableQuantity, safety: record.safety };
}

export async function logisticsNetwork(ctx: ServiceContext): Promise<LogisticsNetworkPayload> {
  return readSnapshot(ctx, async tx => {
    const list = await loadRedistribution(ctx, {}, undefined, tx);
    const [facilities, transfers, medicines, profiles, cachedRoutes] = await Promise.all([
      tx.facility.findMany({ where: { status: "ACTIVE" }, orderBy: { code: "asc" } }),
      tx.transfer.findMany({ where: {
        status: { in: ["RESERVED", "DISPATCHED", "IN_TRANSIT", "PARTIALLY_RECEIVED"] },
        ...(ctx.actor.roles.includes("PLATFORM_ADMIN") ? {} : { OR: [{ donorFacilityId: { in: ctx.actor.facilityIds } }, { recipientFacilityId: { in: ctx.actor.facilityIds } }] }),
      }, orderBy: { id: "asc" } }),
      tx.medicine.findMany(),
      tx.transportPricingProfile.findMany({ orderBy: [{ fixedVehicleMinor: "asc" }, { id: "asc" }] }),
      tx.routeCache.findMany(),
    ]);
    const facilityDtos = facilities.map(facilityDTO);
    const resolvedRoutes = new Map<string, Awaited<ReturnType<typeof resolveLogisticsRoute>>>();
    const resolveCorridor = async (originId: string, destinationId: string) => {
      const key = `${originId}:${destinationId}`;
      const existing = resolvedRoutes.get(key);
      if (existing) return existing;
      const resolved = await resolveLogisticsRoute(facilityDtos, originId, destinationId, list.asOf, cachedRoutes);
      resolvedRoutes.set(key, resolved);
      return resolved;
    };
    const nodes: MapFacilityNode[] = facilities.map(f => {
      const shortages = list.recommendations.filter(r => r.recipientFacility.id === f.id);
      const surplusByMedicine = new Map<string, MapFacilityNode["surplusHighlights"][number]>();
      for (const rec of list.recommendations) {
        for (const candidate of rec.recommendation.candidates) {
          if (candidate.donorFacility.id === f.id && candidate.feasible) {
            const current = surplusByMedicine.get(rec.medicine.id);
            if (!current || candidate.transferableQuantity > current.availableSurplus) {
              surplusByMedicine.set(rec.medicine.id, {
                medicineId: rec.medicine.id,
                canonicalCode: rec.medicine.canonicalCode,
                displayName: rec.medicine.displayName,
                availableSurplus: candidate.transferableQuantity,
                unitOfMeasure: rec.medicine.unitOfMeasure,
              });
            }
          }
        }
      }
      const surplus = Array.from(surplusByMedicine.values());
      const isMetroCluster =
        f.latitude !== null &&
        f.longitude !== null &&
        f.latitude >= 23.0 &&
        f.latitude <= 23.5 &&
        f.longitude >= 77.0 &&
        f.longitude <= 77.7;
      return {
        facility: facilityDTO(f), region: f.address ?? "Unrecorded region", timezone: f.timezone,
        worstSeverity: shortages[0]?.recommendation.priority ?? "NONE", shortageCount: shortages.length,
        surplusMedicineCount: surplus.length, surplusTotalUnits: surplus.reduce((s, i) => s + i.availableSurplus, 0),
        pendingInboundCount: transfers.filter(t => t.recipientFacilityId === f.id).length,
        pendingOutboundCount: transfers.filter(t => t.donorFacilityId === f.id).length,
        hasColdChain: f.storageCapabilities.includes("COLD_CHAIN"),
        isInUserScope: ctx.actor.roles.includes("PLATFORM_ADMIN") || ctx.actor.facilityIds.includes(f.id),
        isMetroCluster,
        coordinatesValid: f.latitude !== null && f.longitude !== null && Math.abs(f.latitude) <= 90 && Math.abs(f.longitude) <= 180,
        markerShape: f.type.includes("HOSPITAL") ? "hospital" : f.type.includes("DEPOT") ? "depot" : "clinic",
        activeShortageIds: shortages.map(r => r.recommendation.id), surplusHighlights: surplus,
      };
    });
    const shortages = await Promise.all(list.recommendations.map(async record => ({
      dataSource: "api" as const, recommendation: record.recommendation, scenarioCode: record.code,
      recipientCode: record.recipientFacility.code, recipientName: record.recipientFacility.name,
      recipientRegion: record.recipientFacility.address ?? "Unrecorded region", medicine: record.medicine,
      ...record.recipientContext, averageDailyUsage: record.recipientContext.averageDailyUsage ?? 0,
      summaryNote: record.explanation.text, provenance: "ESTIMATED" as const,
      candidates: await Promise.all(record.recommendation.candidates.map(async candidate => {
        const details = record.candidateDetails[candidate.donorFacility.id];
        const corridor = candidate.donorFacility.id === record.recipientFacility.id
          ? null
          : await resolveCorridor(candidate.donorFacility.id, record.recipientFacility.id).catch(() => null);
        return {
          candidate, donorCode: candidate.donorFacility.code, donorName: candidate.donorFacility.name,
          donorRegion: candidate.donorFacility.address ?? "Unrecorded region",
          donorPostTransferUsable: details.donorPostTransferUsable, donorSafetyStock: details.donorSafetyStockQuantity,
          donorDaysOfSupplyAfter: details.donorDaysOfSupplyAfter, coldChainCompatible: details.coldChainCompatible,
          capacityCapped: details.cappedByVehicleCapacity, maxUnitsPerTrip: details.maxUnitsPerTrip,
          transportProfileKey: details.transportProfileKey, transportProfileName: details.transportProfileName,
          waypoints: corridor?.waypoints ?? ([] as Array<[number, number]>),
          batchNumbers: Object.fromEntries(details.batchDetails.map(b => [b.batchId, b.batchNumber])),
          reasonSummary: details.rejectionExplanations.join(" ") || "Eligible under configured safety policies.",
          provenance: "ESTIMATED" as const,
        };
      })),
    })));
    const activeTransfers: ActiveTransferCorridor[] = await Promise.all(transfers.map(async t => {
      const donor = facilities.find(f => f.id === t.donorFacilityId);
      const recipient = facilities.find(f => f.id === t.recipientFacilityId);
      const medicine = medicines.find(m => m.id === t.medicineId);
      const corridor = donor && recipient ? await resolveCorridor(donor.id, recipient.id).catch(() => null) : null;
      return {
        transfer: { id: t.id, code: t.code, donorFacilityId: t.donorFacilityId, recipientFacilityId: t.recipientFacilityId, medicineId: t.medicineId, status: t.status, proposedQuantity: t.proposedQuantity, approvedQuantity: t.approvedQuantity, dispatchedQuantity: t.dispatchedQuantity, receivedQuantity: t.receivedQuantity, requiredBy: t.requiredBy?.toISOString() ?? null, estimatedArrivalAt: t.estimatedArrivalAt?.toISOString() ?? null },
        donorCode: donor?.code ?? t.donorFacilityId, donorName: donor?.name ?? "Inactive facility",
        recipientCode: recipient?.code ?? t.recipientFacilityId, recipientName: recipient?.name ?? "Inactive facility",
        medicineCode: medicine?.canonicalCode ?? t.medicineId, medicineName: medicine?.displayName ?? "Unavailable medicine", unitOfMeasure: medicine?.unitOfMeasure ?? "UNIT",
        priority: t.priority,
        roadDistanceKm: corridor?.route.roadDistanceKm ?? null,
        straightLineDistanceKm: corridor?.route.straightLineDistanceKm ?? null,
        etaMinutes: corridor?.route.travelDurationMinutes ?? null,
        routeSource: corridor?.route.source ?? "UNAVAILABLE",
        waypoints: corridor?.waypoints ?? [],
        provenance: corridor?.route.source === "OSRM" || corridor?.route.source === "OTHER_PROVIDER" || (corridor?.route.source === "CACHE" && corridor?.route.originalSource !== "SIMULATED") ? "ESTIMATED" : "SIMULATED",
      };
    }));
    const transportProfiles: TransportProfileOption[] = profiles.map(p => ({
      id: p.id,
      key: p.id,
      name: p.name,
      currency: p.currency,
      fixedVehicleMinor: p.fixedVehicleMinor,
      ratePerKmMinor: p.ratePerKmMinor,
      handlingCostMinor: p.handlingCostMinor,
      specialHandlingMinor: p.specialHandlingMinor,
      coldChainCostMinor: p.coldChainCostMinor,
      supportsColdChain: p.supportsColdChain,
      maxUnitsPerTrip: p.maxUnitsPerTrip,
      maxColdChainTransitMinutes: p.maxColdChainTransitMinutes,
      speedMultiplier: 1,
      source: "CONFIGURED_SIMULATION",
    }));
    return { asOf: list.asOf, currency: list.currency, facilities: nodes, shortages, activeTransfers,
      corridors: [], transportProfiles, routingHealth: list.routingHealth, dataSource: "api", unavailable: list.unavailable,
      endpointStatusNote: list.endpointStatusNote,
    };
  });
}
