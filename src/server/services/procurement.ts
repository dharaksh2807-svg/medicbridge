import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { uuidSchema } from "@/contracts/common";
import {
  evaluateProcurementRecommendation,
  type PurchaseOrderCommitment,
  type SupplierMedicineOffer,
  type TransferCommitment,
} from "@/domain/procurement";
import type { DailyConsumptionObservation } from "@/domain/forecasting";
import { requireScope } from "@/server/permissions/policy";
import { ApiFailure } from "@/server/api/errors";
import { facilityDTO, medicineDTO } from "./dto";
import { inventoryPositions } from "./queries";
import {
  dateOnly,
  exists,
  readSnapshot,
  scopeFilter,
  type ServiceContext,
} from "./context";

export const procurementListQuerySchema = z
  .object({
    facilityId: uuidSchema.optional(),
  })
  .strict();

export const procurementGenerateBodySchema = z
  .object({
    facilityId: uuidSchema,
    medicineIds: z.array(uuidSchema).max(100).optional(),
  })
  .strict();

function deterministicProcurementUuid(
  facilityId: string,
  medicineId: string,
): string {
  const hex = createHash("sha256")
    .update(`medibridge:procurement:v1:${facilityId}:${medicineId}`)
    .digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function requireProcurementGenerateRole(
  ctx: ServiceContext,
  facilityId: string,
) {
  requireScope(ctx.actor, facilityId);
  if (
    !ctx.actor.roles.includes("PLATFORM_ADMIN") &&
    !ctx.actor.roles.some((r) =>
      ["PROCUREMENT_OFFICER", "FACILITY_MANAGER", "INVENTORY_OFFICER"].includes(
        r,
      ),
    )
  ) {
    throw new ApiFailure(
      403,
      "FORBIDDEN",
      "Action not permitted for current role.",
    );
  }
}

export async function listProcurementRecommendations(
  ctx: ServiceContext,
  rawQuery: unknown,
) {
  const query = procurementListQuerySchema.parse(rawQuery ?? {});
  if (query.facilityId) requireScope(ctx.actor, query.facilityId);

  return readSnapshot(ctx, async (tx) => {
    if (query.facilityId) {
      exists(await tx.facility.findUnique({ where: { id: query.facilityId } }));
    }
    const now = ctx.clock.now();
    const asOfIso = now.toISOString();

    const facilities = await tx.facility.findMany({
      where: { id: scopeFilter(ctx, query.facilityId), status: "ACTIVE" },
      orderBy: { code: "asc" },
    });
    if (facilities.length === 0) {
      return { asOf: asOfIso, currency: "INR", recommendations: [] };
    }
    const facilityIds = facilities.map((f) => f.id);
    const facilityById = new Map(facilities.map((f) => [f.id, f]));

    const positions = await inventoryPositions(tx, facilityIds, now);
    if (positions.length === 0) {
      return { asOf: asOfIso, currency: "INR", recommendations: [] };
    }

    const medicineIds = [...new Set(positions.map((p) => p.medicineId))];
    const [
      medicines,
      policies,
      consumptions,
      suppliers,
      purchaseOrders,
      transfers,
    ] = await Promise.all([
      tx.medicine.findMany({ where: { id: { in: medicineIds } } }),
      tx.stockPolicy.findMany({
        where: {
          facilityId: { in: facilityIds },
          medicineId: { in: medicineIds },
        },
      }),
      tx.consumptionRecord.findMany({
        where: {
          facilityId: { in: facilityIds },
          medicineId: { in: medicineIds },
        },
        orderBy: { consumedOn: "asc" },
      }),
      tx.supplier.findMany({
        include: {
          supplierMedicine_supplier: {
            where: { medicineId: { in: medicineIds } },
          },
        },
        orderBy: { code: "asc" },
      }),
      tx.purchaseOrder.findMany({
        where: {
          facilityId: { in: facilityIds },
          status: { in: ["DRAFT", "SUBMITTED", "APPROVED", "ORDERED"] },
        },
        include: {
          purchaseOrderLine_purchaseOrder: {
            where: { medicineId: { in: medicineIds } },
          },
        },
      }),
      tx.transfer.findMany({
        where: {
          medicineId: { in: medicineIds },
          OR: [
            { recipientFacilityId: { in: facilityIds } },
            { donorFacilityId: { in: facilityIds } },
          ],
          status: {
            in: [
              "PROPOSED",
              "PENDING_APPROVAL",
              "RESERVED",
              "DISPATCHED",
              "IN_TRANSIT",
              "PARTIALLY_RECEIVED",
            ],
          },
        },
        include: { transferLineBatch_transfer: true },
      }),
    ]);

    const medicineById = new Map(medicines.map((m) => [m.id, m]));
    const policyByKey = new Map(
      policies.map((p) => [`${p.facilityId}:${p.medicineId}`, p]),
    );

    const consumptionByKey = new Map<string, Map<string, number>>();
    for (const c of consumptions) {
      const key = `${c.facilityId}:${c.medicineId}`;
      let dm = consumptionByKey.get(key);
      if (!dm) {
        dm = new Map();
        consumptionByKey.set(key, dm);
      }
      const d = dateOnly(c.consumedOn);
      dm.set(d, (dm.get(d) ?? 0) + c.quantity);
    }

    const offersByMed = new Map<string, SupplierMedicineOffer[]>();
    for (const sup of suppliers) {
      for (const sm of sup.supplierMedicine_supplier) {
        const list = offersByMed.get(sm.medicineId) ?? [];
        list.push({
          supplierId: sup.id,
          supplierCode: sup.code,
          supplierName: sup.name,
          medicineId: sm.medicineId,
          supplierStatus: sup.status,
          isAvailable: true,
          leadTimeDays: sm.leadTimeDays,
          minimumOrderQuantity: sm.minimumOrderQuantity,
          packSize: sm.packSize,
          unitCostMinor: sm.unitCostMinor,
          currency: sm.currency,
          costProvenance: "SIMULATED",
        });
        offersByMed.set(sm.medicineId, list);
      }
    }

    const recommendations = [];
    for (const pos of positions) {
      const fac = facilityById.get(pos.facilityId);
      const med = medicineById.get(pos.medicineId);
      if (!fac || !med) continue;
      const key = `${pos.facilityId}:${pos.medicineId}`;
      const policy = policyByKey.get(key);

      const dayMap = consumptionByKey.get(key) ?? new Map<string, number>();
      const consumptionHistory: DailyConsumptionObservation[] = [
        ...dayMap.entries(),
      ]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, quantityConsumed]) => ({
          date,
          quantityConsumed,
          provenance: "SIMULATED",
        }));

      const poCommitments: PurchaseOrderCommitment[] = [];
      for (const po of purchaseOrders) {
        if (po.facilityId !== pos.facilityId) continue;
        for (const line of po.purchaseOrderLine_purchaseOrder) {
          if (line.medicineId !== pos.medicineId) continue;
          poCommitments.push({
            purchaseOrderId: po.id,
            lineId: line.id,
            facilityId: po.facilityId,
            medicineId: line.medicineId,
            status: po.status,
            quantityOrdered: line.quantityOrdered,
            quantityReceived: line.quantityReceived,
            expectedDeliveryAt: po.expectedDeliveryAt?.toISOString() ?? null,
            provenance: "SIMULATED",
          });
        }
      }

      const transferCommitments: TransferCommitment[] = [];
      for (const tr of transfers) {
        if (tr.medicineId !== pos.medicineId) continue;
        const isIncoming = tr.recipientFacilityId === pos.facilityId;
        const isOutgoing = tr.donorFacilityId === pos.facilityId;
        if (!isIncoming && !isOutgoing) continue;
        const receivedGood = tr.transferLineBatch_transfer.reduce(
          (s, l) => s + l.receivedGoodQuantity,
          0,
        );
        const receivedDamaged = tr.transferLineBatch_transfer.reduce(
          (s, l) => s + l.receivedDamagedQuantity,
          0,
        );
        const discrepancy = tr.transferLineBatch_transfer.reduce(
          (s, l) => s + l.discrepancyQuantity,
          0,
        );
        transferCommitments.push({
          transferId: tr.id,
          transferCode: tr.code,
          direction: isIncoming ? "INCOMING" : "OUTGOING",
          status: tr.status,
          proposedQuantity: tr.proposedQuantity,
          approvedQuantity: tr.approvedQuantity,
          dispatchedQuantity: tr.dispatchedQuantity,
          receivedGoodQuantity: receivedGood,
          receivedDamagedQuantity: receivedDamaged,
          discrepancyQuantity: discrepancy,
          expectedArrivalAt: tr.estimatedArrivalAt?.toISOString() ?? null,
          provenance: "SIMULATED",
        });
      }

      const output = evaluateProcurementRecommendation({
        facilityId: pos.facilityId,
        medicineId: pos.medicineId,
        inventoryPosition: pos,
        asOf: asOfIso,
        consumptionHistory,
        supplierOffers: offersByMed.get(pos.medicineId) ?? [],
        purchaseOrders: poCommitments,
        transfers: transferCommitments,
        stockPolicy: policy
          ? {
              safetyStockQuantity: policy.safetyStockQuantity,
              reviewPeriodDays: policy.reviewPeriodDays,
            }
          : undefined,
      });

      const recId = deterministicProcurementUuid(
        pos.facilityId,
        pos.medicineId,
      );
      recommendations.push({
        id: recId,
        code: `PROC-${fac.code}-${med.canonicalCode}`,
        recommendation: output.recommendation,
        facility: facilityDTO(fac),
        medicine: medicineDTO(med),
        averageDailyUsage: output.demand.averageDailyUsage,
        forecastMethod: output.demand.method,
        dataQuality: output.demand.dataQuality,
        reviewPeriodDays: policy?.reviewPeriodDays ?? 7,
        targetStockQuantity: output.targetStock.targetStockQuantity,
        rawDeficitQuantity: output.orderSizing.residualPurchaseQuantity,
        projectedStockAtDelivery:
          output.deliveryProjection.projectedStockAtDelivery,
        status: output.status,
        asOf: asOfIso,
      });
    }

    recommendations.sort(
      (a, b) =>
        b.recommendation.suggestedOrderQuantity -
          a.recommendation.suggestedOrderQuantity ||
        a.code.localeCompare(b.code),
    );

    return {
      asOf: asOfIso,
      currency: "INR",
      recommendations,
    };
  });
}

export async function getProcurementRecommendationById(
  ctx: ServiceContext,
  id: string,
) {
  const validId = uuidSchema.parse(id);
  const all = await listProcurementRecommendations(ctx, {});
  const match = all.recommendations.find((r) => r.id === validId);
  if (!match) {
    throw new ApiFailure(
      404,
      "NOT_FOUND",
      "Procurement recommendation not found in current scope.",
    );
  }
  return match;
}

export async function generateProcurementRecommendationsService(
  ctx: ServiceContext,
  rawBody: unknown,
) {
  const body = procurementGenerateBodySchema.parse(rawBody ?? {});
  requireProcurementGenerateRole(ctx, body.facilityId);
  const result = await listProcurementRecommendations(ctx, {
    facilityId: body.facilityId,
  });
  const medicineIds = body.medicineIds;
  const filtered = medicineIds?.length
    ? result.recommendations.filter((r) =>
        medicineIds.includes(r.recommendation.medicineId),
      )
    : result.recommendations;
  return {
    asOf: result.asOf,
    currency: result.currency,
    recommendations: filtered,
  };
}
