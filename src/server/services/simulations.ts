import "server-only";
import { z } from "zod";
import { uuidSchema, positiveQuantitySchema } from "@/contracts/common";
import { getConfirmedInboundRemaining } from "./inbound";
import {
  runWhatIfSimulation,
  toSimulationRunPersistencePayload,
  type SimulationScenarioInput,
  InMemorySimulationStore,
  type SimulationWorldSnapshot,
} from "@/domain/simulation";
import {
  requireScope,
  requireSimulationWrite,
} from "@/server/permissions/policy";
import { ApiFailure } from "@/server/api/errors";
import { toJsonObject } from "@/server/db/json";
import { batchDTO, facilityDTO, medicineDTO } from "./dto";
import {
  dateOnly,
  facilityDate,
  exists,
  readSnapshot,
  scopeFilter,
  type ServiceContext,
} from "./context";

const scenarioSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("DEMAND_INCREASE"),
      multiplier: z.number().min(1.01).max(20).optional(),
      facilityIds: z.array(uuidSchema).max(50).optional(),
      medicineIds: z.array(uuidSchema).max(100).optional(),
      label: z.string().trim().min(1).max(200).optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("SUPPLIER_DELIVERY_DELAY"),
      delayDays: z.number().int().min(1).max(180),
      referenceIds: z
        .array(z.string().trim().min(1).max(128))
        .max(50)
        .optional(),
      supplierIds: z.array(uuidSchema).max(50).optional(),
      facilityIds: z.array(uuidSchema).max(50).optional(),
      medicineIds: z.array(uuidSchema).max(100).optional(),
      label: z.string().trim().min(1).max(200).optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("DONOR_FACILITY_UNAVAILABLE"),
      donorFacilityIds: z.array(uuidSchema).min(1).max(50),
      cancelUnreceivedTransfers: z.boolean().optional(),
      label: z.string().trim().min(1).max(200).optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("BATCH_QUARANTINED"),
      batchIds: z.array(uuidSchema).min(1).max(100),
      quarantineQuantity: positiveQuantitySchema.optional(),
      reason: z.string().trim().min(1).max(300).optional(),
      label: z.string().trim().min(1).max(200).optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("TRANSPORT_ROUTE_UNAVAILABLE"),
      routes: z
        .array(
          z
            .object({
              originFacilityId: uuidSchema,
              destinationFacilityId: uuidSchema,
              bidirectional: z.boolean().optional(),
            })
            .strict(),
        )
        .min(1)
        .max(50),
      haltActiveTransfersOnRoute: z.boolean().optional(),
      label: z.string().trim().min(1).max(200).optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("EMERGENCY_CONSUMPTION_INCREASE"),
      multiplier: z.number().min(1.01).max(20).optional(),
      additionalDailyUnits: z.number().min(0).max(100000).optional(),
      targetCriticalities: z
        .array(z.enum(["CRITICAL", "HIGH", "NORMAL", "LOW"]))
        .min(1)
        .max(4)
        .optional(),
      medicineIds: z.array(uuidSchema).max(100).optional(),
      facilityIds: z.array(uuidSchema).max(50).optional(),
      label: z.string().trim().min(1).max(200).optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("TRANSFER_PARTIAL_RECEIPT"),
      receivedRatio: z.number().min(0).max(0.99),
      referenceIds: z
        .array(z.string().trim().min(1).max(128))
        .max(50)
        .optional(),
      facilityIds: z.array(uuidSchema).max(50).optional(),
      medicineIds: z.array(uuidSchema).max(100).optional(),
      label: z.string().trim().min(1).max(200).optional(),
    })
    .strict(),
]);

export const createSimulationSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    facilityId: uuidSchema.optional(),
    scenarios: z.array(scenarioSchema).min(1).max(10),
  })
  .strict();

function assertScenarioFacilityScope(
  ctx: ServiceContext,
  scenarios: z.infer<typeof scenarioSchema>[],
) {
  for (const s of scenarios) {
    if ("facilityIds" in s && s.facilityIds) {
      for (const fid of s.facilityIds) requireScope(ctx.actor, fid);
    }
    if (s.type === "DONOR_FACILITY_UNAVAILABLE") {
      for (const fid of s.donorFacilityIds) requireScope(ctx.actor, fid);
    }
    if (s.type === "TRANSPORT_ROUTE_UNAVAILABLE") {
      for (const r of s.routes) {
        requireScope(ctx.actor, r.originFacilityId);
        requireScope(ctx.actor, r.destinationFacilityId);
      }
    }
  }
}

const simulationVisibilitySchema = z.object({
  baselineSnapshot: z.object({
    facilities: z.array(z.object({ id: uuidSchema })),
  }),
});

function canReadSimulationSnapshot(
  ctx: ServiceContext,
  snapshot: unknown,
): boolean {
  if (ctx.actor.roles.includes("PLATFORM_ADMIN")) return true;
  const parsed = simulationVisibilitySchema.safeParse(snapshot);
  return (
    parsed.success &&
    parsed.data.baselineSnapshot.facilities.every((f) =>
      ctx.actor.facilityIds.includes(f.id),
    )
  );
}

export async function listSimulations(ctx: ServiceContext) {
  const isAdmin = ctx.actor.roles.includes("PLATFORM_ADMIN");
  const runs = await ctx.db.simulationRun.findMany({
    where: isAdmin ? undefined : { createdById: ctx.actor.id },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  return runs
    .filter((r) => canReadSimulationSnapshot(ctx, r.inputSnapshot))
    .map((r) => ({
      id: r.id,
      name: r.name,
      scenarioType: r.scenarioType,
      inputSnapshot: r.inputSnapshot,
      outputSnapshot: r.outputSnapshot,
      status: r.status,
      createdById: r.createdById,
      createdAt: r.createdAt.toISOString(),
      isSimulated: true as const,
      provenance: "SIMULATED" as const,
    }));
}

export async function getSimulationById(ctx: ServiceContext, id: string) {
  const validId = uuidSchema.parse(id);
  const run = exists(
    await ctx.db.simulationRun.findUnique({ where: { id: validId } }),
  );
  if (
    !ctx.actor.roles.includes("PLATFORM_ADMIN") &&
    (run.createdById !== ctx.actor.id ||
      !canReadSimulationSnapshot(ctx, run.inputSnapshot))
  ) {
    throw new ApiFailure(403, "FORBIDDEN", "Simulation run access denied.");
  }
  return {
    id: run.id,
    name: run.name,
    scenarioType: run.scenarioType,
    inputSnapshot: run.inputSnapshot,
    outputSnapshot: run.outputSnapshot,
    status: run.status,
    createdById: run.createdById,
    createdAt: run.createdAt.toISOString(),
    isSimulated: true as const,
    provenance: "SIMULATED" as const,
  };
}

/** Adapt the existing selector-based HTTP contract to one domain scenario per transfer. */
export function resolveSimulationScenarios(
  scenarios: z.infer<typeof scenarioSchema>[],
  inboundSupplies: SimulationWorldSnapshot["inboundSupplies"],
): SimulationScenarioInput[] {
  return scenarios.flatMap((scenario): SimulationScenarioInput[] => {
    if (scenario.type !== "TRANSFER_PARTIAL_RECEIPT") return [scenario];
    const requested = scenario.referenceIds
      ? new Set(scenario.referenceIds)
      : null;
    const selected = inboundSupplies.filter(
      (supply) =>
        supply.sourceType === "TRANSFER" &&
        supply.isConfirmed &&
        (!requested || requested.has(supply.referenceId)) &&
        (!scenario.facilityIds ||
          scenario.facilityIds.includes(supply.facilityId)) &&
        (!scenario.medicineIds ||
          scenario.medicineIds.includes(supply.medicineId)),
    );
    const available = new Set(selected.map((supply) => supply.referenceId));
    if (
      !selected.length ||
      (requested && [...requested].some((id) => !available.has(id)))
    ) {
      throw new ApiFailure(
        422,
        "VALIDATION_ERROR",
        "No authorized transfer matches the partial-receipt selection.",
      );
    }
    return selected.map((supply) => ({
      type: "TRANSFER_PARTIAL_RECEIPT",
      transferReferenceId: supply.referenceId,
      receivedRatio: scenario.receivedRatio,
      label: scenario.label,
    }));
  });
}

export async function executeSimulation(ctx: ServiceContext, rawBody: unknown) {
  requireSimulationWrite(ctx.actor);
  const body = createSimulationSchema.parse(rawBody ?? {});
  if (body.facilityId) requireScope(ctx.actor, body.facilityId);
  const scenarios = body.scenarios;
  assertScenarioFacilityScope(ctx, scenarios);

  // Build isolated read-only world snapshot strictly from authorized DB rows
  const snapshot = await readSnapshot(
    ctx,
    async (tx): Promise<SimulationWorldSnapshot> => {
      const now = ctx.clock.now();
      const asOfIso = now.toISOString();
      const facilities = await tx.facility.findMany({
        where: { id: scopeFilter(ctx, body.facilityId), status: "ACTIVE" },
        orderBy: { code: "asc" },
      });
      const facilityIds = facilities.map((f) => f.id);
      const facilityById = new Map(facilities.map((f) => [f.id, f]));

      const [
        medicines,
        batches,
        consumptions,
        policies,
        routes,
        supplierMedicines,
        pricingProfile,
        inbound,
      ] = await Promise.all([
        tx.medicine.findMany({
          where: { active: true },
          orderBy: { canonicalCode: "asc" },
        }),
        tx.medicineBatch.findMany({
          where: { facilityId: { in: facilityIds } },
          orderBy: [{ expiryDate: "asc" }, { id: "asc" }],
        }),
        tx.consumptionRecord.findMany({
          where: { facilityId: { in: facilityIds } },
          orderBy: { consumedOn: "asc" },
        }),
        tx.stockPolicy.findMany({
          where: { facilityId: { in: facilityIds } },
        }),
        tx.routeCache.findMany({
          where: {
            originFacilityId: { in: facilityIds },
            destinationFacilityId: { in: facilityIds },
          },
        }),
        tx.supplierMedicine.findMany({
          include: { supplier: { select: { name: true, status: true } } },
        }),
        tx.transportPricingProfile.findFirst({ orderBy: { name: "asc" } }),
        getConfirmedInboundRemaining(tx, facilityIds),
      ]);

      // Group daily consumption by facilityId:medicineId
      const demandByKey = new Map<string, Map<string, number>>();
      for (const c of consumptions) {
        const key = `${c.facilityId}:${c.medicineId}`;
        let dm = demandByKey.get(key);
        if (!dm) {
          dm = new Map();
          demandByKey.set(key, dm);
        }
        const d = dateOnly(c.consumedOn);
        dm.set(d, (dm.get(d) ?? 0) + c.quantity);
      }

      const demandSeries = [...demandByKey.entries()].map(([key, dm]) => {
        const [facilityId, medicineId] = key.split(":");
        return {
          facilityId,
          medicineId,
          consumptionHistory: [...dm.entries()]
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([date, quantityConsumed]) => ({
              date,
              quantityConsumed,
              provenance: "SIMULATED" as const,
            })),
        };
      });

      const [orders, transfers] = await Promise.all([
        tx.purchaseOrder.findMany({
          where: { facilityId: { in: facilityIds } },
          select: { id: true, supplierId: true },
        }),
        tx.transfer.findMany({
          where: { recipientFacilityId: { in: facilityIds } },
          select: { code: true, donorFacilityId: true },
        }),
      ]);
      const supplierByOrder = new Map(
        orders.map((order) => [order.id, order.supplierId]),
      );
      const donorByTransfer = new Map(
        transfers.map((transfer) => [transfer.code, transfer.donorFacilityId]),
      );
      const localDates = new Set(
        facilities.map((f) => facilityDate(now, f.timezone)),
      );
      if (localDates.size > 1)
        throw new ApiFailure(
          422,
          "VALIDATION_ERROR",
          "Select facilities sharing the same local scenario date.",
        );
      const inboundSupplies: SimulationWorldSnapshot["inboundSupplies"] =
        inbound.confirmed
          .filter((item) => item.expectedArrivalAt !== null)
          .map((item) => ({
            referenceId: item.referenceCode,
            sourceType: item.sourceType,
            supplierId: supplierByOrder.get(item.referenceCode),
            donorFacilityId: donorByTransfer.get(item.referenceCode),
            facilityId: item.facilityId,
            medicineId: item.medicineId,
            status: item.status,
            quantity: item.quantityRemaining,
            expectedArrivalAt: item.expectedArrivalAt!,
            isConfirmed: true,
            provenance: "SIMULATED",
          }));

      return {
        asOf: asOfIso,
        asOfFacilityDate: [...localDates][0] ?? dateOnly(now),
        facilities: facilities.map((f) => ({
          ...facilityDTO(f),
          isAvailable: f.status === "ACTIVE",
        })),
        medicines: medicines.map((m) => ({
          ...medicineDTO(m),
          isEmergencyMedicine: m.configuredCriticality === "CRITICAL",
        })),
        batches: batches.map((b) => {
          const fac = facilityById.get(b.facilityId);
          return {
            ...batchDTO(b, fac?.timezone ?? "UTC", now),
            receivedAt: b.receivedAt.toISOString(),
          };
        }),
        demandSeries,
        stockPolicies: policies.map((p) => ({
          facilityId: p.facilityId,
          medicineId: p.medicineId,
          safetyStockQuantity: p.safetyStockQuantity,
          reviewPeriodDays: p.reviewPeriodDays,
          minRemainingShelfLifeAtArrivalDays: p.minRemainingShelfLifeDays,
          donorReviewHorizonDays: p.donorReviewPeriodDays,
          safetyBufferMinutes: p.deliverySafetyBufferMinutes,
        })),
        inboundSupplies,
        routes: routes.map((r) => ({
          originFacilityId: r.originFacilityId,
          destinationFacilityId: r.destinationFacilityId,
          straightLineDistanceKm: null,
          roadDistanceKm: Number((r.distanceMeters / 1000).toFixed(3)),
          travelDurationMinutes: Number((r.durationSeconds / 60).toFixed(2)),
          source:
            r.provider === "OSRM"
              ? ("OSRM" as const)
              : r.provider === "OTHER_PROVIDER"
                ? ("OTHER_PROVIDER" as const)
                : ("SIMULATED" as const),
          retrievedAt: r.retrievedAt.toISOString(),
        })),
        supplierMedicines: supplierMedicines
          .filter((sm) => sm.supplier.status === "ACTIVE")
          .map((sm) => ({
            supplierId: sm.supplierId,
            supplierName: sm.supplier.name,
            medicineId: sm.medicineId,
            leadTimeDays: sm.leadTimeDays,
            minimumOrderQuantity: sm.minimumOrderQuantity,
            packSize: sm.packSize,
            unitCostMinor: sm.unitCostMinor,
            currency: sm.currency,
          })),
        ...(pricingProfile
          ? {
              transportProfile: {
                id: pricingProfile.id,
                name: pricingProfile.name,
                currency: pricingProfile.currency,
                fixedVehicleMinor: pricingProfile.fixedVehicleMinor,
                ratePerKmMinor: pricingProfile.ratePerKmMinor,
                handlingCostMinor: pricingProfile.handlingCostMinor,
                specialHandlingMinor: pricingProfile.specialHandlingMinor,
                coldChainCostMinor: pricingProfile.coldChainCostMinor,
                supportsColdChain: pricingProfile.supportsColdChain,
                maxUnitsPerTrip: pricingProfile.maxUnitsPerTrip,
                maxColdChainTransitMinutes:
                  pricingProfile.maxColdChainTransitMinutes,
                source: "CONFIGURED_SIMULATION" as const,
              },
            }
          : {}),
      };
    },
  );

  // Execute pure isolated simulation — NEVER mutates operational inventory
  const memStore = new InMemorySimulationStore();
  const result = runWhatIfSimulation(
    {
      name: body.name,
      baselineSnapshot: snapshot,
      scenarios: resolveSimulationScenarios(scenarios, snapshot.inboundSupplies),
      createdById: ctx.actor.id,
    },
    memStore,
  );

  const inputRecord = exists(memStore.getInput(result.runId) ?? null);
  const payload = toSimulationRunPersistencePayload(inputRecord, result);

  // Persist ONLY the isolated SimulationRun record (never touches batches/ledger/transfers/POs)
  const saved = await ctx.db.simulationRun.create({
    data: {
      name: payload.name,
      scenarioType: payload.scenarioType,
      inputSnapshot: toJsonObject(payload.inputSnapshot),
      outputSnapshot: toJsonObject(payload.outputSnapshot),
      status: payload.status,
      createdById: ctx.actor.id,
    },
  });

  return {
    id: saved.id,
    runId: result.runId,
    name: saved.name,
    scenarioType: saved.scenarioType,
    metadata: result.metadata,
    comparison: result.comparison,
    appliedMutations: result.appliedMutations,
    assumptions: [
      ...result.assumptions,
      "Confirmed inbound with missing arrival timestamps is excluded from simulated arrivals.",
    ],
    createdById: saved.createdById,
    createdAt: saved.createdAt.toISOString(),
  };
}
