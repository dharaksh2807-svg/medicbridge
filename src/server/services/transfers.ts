import "server-only";
import {
  loadDispatchEligibility,
  assertDispatchBatchEligible,
  assertStoredReservation,
  assertReservationBalance,
  isBatchStorageCompliant,
  validateExtendReservation,
} from "./transfer-reservation";
import { z } from "zod";
import {
  Prisma,
  type Transfer,
  type TransferLineBatch,
} from "@/generated/prisma/client";
import {
  transferProposalSchema,
  transferActionSchema,
  transferReasonSchema,
  transferApprovalSchema,
  transferExtensionSchema,
  transferReceiptSchema,
  transferExceptionSchema,
  transferListSchema,
  type TransferAction,
  type TransferStatus,
  type TransferDetailDTO,
} from "@/contracts/transfers";
import { uuidSchema } from "@/contracts/common";
import {
  evaluateRedistributionForRecipient,
  calculateTransportCost,
  type ConfirmedInboundLine,
} from "@/domain/redistribution";

import {
  requireScope,
  requireTransferPermission,
} from "@/server/permissions/policy";
import {
  activeStockTargets,
  audit,
  dateOnly,
  exists,
  fail,
  facilityDate,
  lock,
  mutation,
  readSnapshot,
  type ServiceContext,
  type Tx,
} from "./context";
import { lockBatches, lockMedicineStock, move } from "./inventory";
import { getIntelligenceSnapshot } from "./intelligence";
import { recipientSnapshot, recommendationIdentity } from "./redistribution";
import {
  pricingSnapshot,
  selectPricing,
  resolveLogisticsRoute,
} from "./logistics";

const dispatchedStates: TransferStatus[] = [
  "DISPATCHED",
  "IN_TRANSIT",
  "PARTIALLY_RECEIVED",
];
const include = {
  transferLineBatch_transfer: { orderBy: { id: "asc" as const } },
  transferEvent_transfer: {
    orderBy: [{ createdAt: "asc" as const }, { id: "asc" as const }],
  },
};
const remaining = (l: TransferLineBatch) =>
  l.dispatchedQuantity -
  l.receivedGoodQuantity -
  l.receivedDamagedQuantity -
  l.discrepancyQuantity;
const json = (value: unknown) =>
  JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
const inScope = (ctx: ServiceContext, facilityId: string) =>
  ctx.actor.roles.includes("PLATFORM_ADMIN") ||
  ctx.actor.facilityIds.includes(facilityId);
function requireRead(
  ctx: ServiceContext,
  t: Pick<Transfer, "donorFacilityId" | "recipientFacilityId">,
) {
  if (!inScope(ctx, t.donorFacilityId) && !inScope(ctx, t.recipientFacilityId))
    fail(403, "FORBIDDEN", "Transfer access denied.");
}
async function load(tx: Tx, ctx: ServiceContext, id: string) {
  const t = exists(await tx.transfer.findUnique({ where: { id }, include }));
  requireRead(ctx, t);
  return t;
}
function dto(
  ctx: ServiceContext,
  t: Awaited<ReturnType<typeof load>>,
): TransferDetailDTO {
  const lines = t.transferLineBatch_transfer.map((l) => ({
    id: l.id,
    donorBatchId: inScope(ctx, t.donorFacilityId) ? l.donorBatchId : null,
    recipientBatchId: inScope(ctx, t.recipientFacilityId)
      ? l.recipientBatchId
      : null,
    batchNumberSnapshot: l.batchNumberSnapshot,
    batchExpirySnapshot: dateOnly(l.batchExpirySnapshot),
    allocatedQuantity: l.allocatedQuantity,
    dispatchedQuantity: l.dispatchedQuantity,
    receivedGoodQuantity: l.receivedGoodQuantity,
    receivedDamagedQuantity: l.receivedDamagedQuantity,
    discrepancyQuantity: l.discrepancyQuantity,
    inTransitQuantity: remaining(l),
  }));
  return {
    id: t.id,
    code: t.code,
    donorFacilityId: t.donorFacilityId,
    recipientFacilityId: t.recipientFacilityId,
    medicineId: t.medicineId,
    status: t.status,
    proposedQuantity: t.proposedQuantity,
    approvedQuantity: t.approvedQuantity,
    dispatchedQuantity: t.dispatchedQuantity,
    receivedQuantity: t.receivedQuantity,
    requiredBy: t.requiredBy?.toISOString() ?? null,
    estimatedArrivalAt: t.estimatedArrivalAt?.toISOString() ?? null,
    approvedAt: t.approvedAt?.toISOString() ?? null,
    reservationExpiresAt: t.reservationExpiresAt?.toISOString() ?? null,
    requestedById: t.requestedById,
    approvedById: t.approvedById,
    dispatchedById: t.dispatchedById,
    receivedById: t.receivedById,
    version: t.version,
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
    receivedGoodQuantity: lines.reduce((n, l) => n + l.receivedGoodQuantity, 0),
    receivedDamagedQuantity: lines.reduce(
      (n, l) => n + l.receivedDamagedQuantity,
      0,
    ),
    discrepancyQuantity: lines.reduce((n, l) => n + l.discrepancyQuantity, 0),
    inTransitQuantity: lines.reduce((n, l) => n + l.inTransitQuantity, 0),
    dataSource: "SYNTHETIC_OPERATION",
    lines,
    events: [...t.transferEvent_transfer]
      .sort((a, b) => {
        const version = (m: Prisma.JsonValue) =>
          m &&
          typeof m === "object" &&
          !Array.isArray(m) &&
          typeof m.version === "number"
            ? m.version
            : -1;
        return (
          version(a.metadata) - version(b.metadata) ||
          a.createdAt.getTime() - b.createdAt.getTime()
        );
      })
      .map((e) => ({
        id: e.id,
        fromStatus: e.fromStatus,
        toStatus: e.toStatus,
        actorUserId: e.actorUserId,
        note: e.note,
        receiptReference: e.receiptReference,
        createdAt: e.createdAt.toISOString(),
      })),
  };
}
export async function getTransfer(ctx: ServiceContext, id: string) {
  uuidSchema.parse(id);
  return readSnapshot(ctx, async (tx) => dto(ctx, await load(tx, ctx, id)));
}
export async function listTransfers(ctx: ServiceContext, query: unknown) {
  const q = transferListSchema.parse(query);
  if (q.facilityId) requireScope(ctx.actor, q.facilityId);
  const facilities = q.facilityId ? [q.facilityId] : ctx.actor.facilityIds;
  const where: Prisma.TransferWhereInput = {
    status: q.status,
    ...(!q.facilityId && ctx.actor.roles.includes("PLATFORM_ADMIN")
      ? {}
      : {
          OR: [
            { donorFacilityId: { in: facilities } },
            { recipientFacilityId: { in: facilities } },
          ],
        }),
  };
  return readSnapshot(ctx, async (tx) => ({
    data: (
      await tx.transfer.findMany({
        where,
        include,
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      })
    ).map((t) => dto(ctx, t)),
    pagination: {
      page: q.page,
      pageSize: q.pageSize,
      total: await tx.transfer.count({ where }),
    },
  }));
}
async function event(
  tx: Tx,
  ctx: ServiceContext,
  t: Transfer,
  from: TransferStatus | null,
  to: TransferStatus,
  action: string,
  input: { idempotencyKey: string; reason?: string; note?: string },
  metadata: Prisma.InputJsonValue = {},
  receiptReference?: string,
) {
  const reason =
    input.reason ??
    input.note ??
    `Transfer ${action.toLowerCase().replaceAll("_", " ")}`;
  await tx.transferEvent.create({
    data: {
      transferId: t.id,
      fromStatus: from,
      toStatus: to,
      actorUserId: ctx.actor.id,
      note: reason,
      metadata: {
        ...(json(metadata) as Prisma.InputJsonObject),
        action,
        version: from === null ? 0 : t.version + 1,
      },
      receiptReference,
      idempotencyKey: input.idempotencyKey,
      createdAt: ctx.clock.now(),
    },
  });
  for (const facilityId of [t.donorFacilityId, t.recipientFacilityId])
    await audit(
      tx,
      ctx,
      `TRANSFER_${action}`,
      "Transfer",
      t.id,
      reason,
      facilityId,
    );
}
async function update(
  tx: Tx,
  ctx: ServiceContext,
  t: Transfer,
  status: TransferStatus,
  data: Prisma.TransferUncheckedUpdateInput = {},
) {
  await tx.transfer.update({
    where: { id: t.id },
    data: {
      ...data,
      status,
      version: { increment: 1 },
      updatedAt: ctx.clock.now(),
    },
  });
}
function state(t: Transfer, allowed: TransferStatus[]) {
  if (!allowed.includes(t.status))
    fail(
      422,
      "INVALID_STATE_TRANSITION",
      "Transfer is not in the required state.",
    );
}

/** Uses only persisted, freshly read inputs; the caller locks batches before approval. */
async function evaluate(
  tx: Tx,
  ctx: ServiceContext,
  t: {
    donorFacilityId: string;
    recipientFacilityId: string;
    medicineId: string;
    requiredBy?: Date | null;
  },
) {
  await activeStockTargets(tx, t.donorFacilityId, t.medicineId);
  await activeStockTargets(tx, t.recipientFacilityId, t.medicineId);
  const snapshot = await getIntelligenceSnapshot(
    ctx,
    { medicineId: t.medicineId },
    {},
    {
      tx,
      networkSummary: true,
      facilityIds: [t.donorFacilityId, t.recipientFacilityId],
    },
  );
  const donor = snapshot.calculations.find(
    (c) => c.facility.id === t.donorFacilityId,
  );
  const recipient = snapshot.calculations.find(
    (c) => c.facility.id === t.recipientFacilityId,
  );
  if (!donor || !recipient)
    fail(
      422,
      "INTELLIGENCE_UNAVAILABLE",
      "Active stock policies and intelligence inputs are required.",
    );
  if (
    recipient.policy.minRemainingShelfLifeDays === null ||
    [donor, recipient].some((c) =>
      c.uncertaintyFlags.some((f) =>
        [
          "CONFIRMED_INBOUND_ETA_MISSING",
          "INBOUND_BATCH_EXPIRY_UNKNOWN",
          "TRANSFER_ALLOCATION_DATA_MISSING",
        ].includes(f),
      ),
    )
  )
    fail(
      422,
      "HUMAN_REVIEW_REQUIRED",
      "Required shelf-life or inbound evidence is missing.",
    );
  const [profiles, facilities, cached, batches] = await Promise.all([
    tx.transportPricingProfile.findMany(),
    tx.facility.findMany({
      where: {
        id: { in: [t.donorFacilityId, t.recipientFacilityId] },
        status: "ACTIVE",
      },
    }),
    tx.routeCache.findMany({
      where: {
        originFacilityId: t.donorFacilityId,
        destinationFacilityId: t.recipientFacilityId,
      },
    }),
    tx.medicineBatch.findMany({
      where: { facilityId: t.donorFacilityId, medicineId: t.medicineId },
    }),
  ]);
  const profile = pricingSnapshot(
    selectPricing(
      profiles,
      donor.medicine.storageRequirements.includes("COLD_CHAIN"),
    ),
  );
  const { route } = await resolveLogisticsRoute(
    facilities,
    t.donorFacilityId,
    t.recipientFacilityId,
    snapshot.asOf,
    cached,
  );
  const inbound: ConfirmedInboundLine[] = donor.confirmedInbound
    .filter((i) => i.expectedArrivalAt && i.expiryDate)
    .map((i) => ({
      referenceId: i.id,
      sourceType: i.sourceType,
      remainingQuantity: i.quantityRemaining,
      expectedArrivalAt: i.expectedArrivalAt!,
      expiryDate: i.expiryDate,
      isConfirmed: true,
    }));
  const result = evaluateRedistributionForRecipient({
    asOf: snapshot.asOf,
    recipient: {
      ...recipientSnapshot(recipient),
      explicitDeliveryDeadlineAt: t.requiredBy?.toISOString(),
    },
    candidateDonors: [
      {
        facility: {
          ...donor.facility,
          timezone: donor.forecastInput.facilityTimezone!,
        },
        medicine: { ...donor.medicine, active: donor.medicine.active ?? false },
        batches: batches
          .filter(
            (b) =>
              isBatchStorageCompliant(
                b.storageStatus,
                donor.medicine.storageRequirements,
              ) && b.receivedAt <= ctx.clock.now(),
          )
          .map((b) => ({
            ...b,
            expiryDate: dateOnly(b.expiryDate),
            receivedAt: b.receivedAt.toISOString(),
          })),
        safetyStockQuantity: donor.policy.safetyStockQuantity,
        donorReviewPeriodDays: donor.policy.donorReviewPeriodDays,
        averageDailyUsage:
          donor.forecast.forecastDemand.exactForecastDailyDemand,
        demandDataQuality: donor.forecast.forecast.dataQuality,
        confirmedInbound: inbound,
        existingReservations: [],
        route,
        transportProfile: profile,
      },
    ],
  });
  const candidate = [...result.eligibleDonors, ...result.rejectedDonors][0];
  if (result.requiresHumanReview || candidate?.requiresHumanReview)
    fail(
      422,
      "HUMAN_REVIEW_REQUIRED",
      "Transfer eligibility requires additional verified policy or transport inputs.",
    );
  if (!candidate?.feasible || candidate.transferQuantity <= 0)
    fail(
      409,
      "INSUFFICIENT_STOCK",
      "No eligible stock satisfying donor safety, recipient need and delivery constraints.",
    );
  return { candidate, recipient, batches, profile };
}

export async function createTransfer(ctx: ServiceContext, body: unknown) {
  const input = transferProposalSchema.parse(body);
  requireTransferPermission(ctx.actor, "propose", {
    ...input,
    requestedById: ctx.actor.id,
    status: "PROPOSED",
  });
  return mutation(
    ctx,
    "TRANSFER_CREATE",
    "Transfer",
    input,
    undefined,
    async (tx, id) => {
      await lockMedicineStock(tx, [input.medicineId]);
      if (input.requiredBy && new Date(input.requiredBy) <= ctx.clock.now())
        fail(422, "VALIDATION_ERROR", "Required-by must be in the future.");
      const evaluation = await evaluate(tx, ctx, {
        ...input,
        requiredBy: input.requiredBy ? new Date(input.requiredBy) : null,
      });
      if (input.proposedQuantity > evaluation.candidate.transferQuantity)
        fail(
          409,
          "INSUFFICIENT_STOCK",
          "Proposal exceeds the current server-derived eligible quantity.",
        );
      if (input.recommendationId) {
        const previous = await tx.recommendation.findUnique({
          where: { id: input.recommendationId },
        });
        if (
          previous
            ? previous.facilityId !== input.recipientFacilityId ||
              previous.medicineId !== input.medicineId
            : input.recommendationId !==
              recommendationIdentity(
                input.recipientFacilityId,
                input.medicineId,
              )
        )
          fail(
            422,
            "RECOMMENDATION_MISMATCH",
            "Recommendation does not match the recipient and medicine.",
          );
        if (!previous)
          await tx.recommendation.upsert({
            where: { id: input.recommendationId },
            update: {},
            create: {
              id: input.recommendationId,
              facilityId: input.recipientFacilityId,
              medicineId: input.medicineId,
              status: "OPEN",
              requiredQuantity:
                evaluation.candidate.recipientNeed!.recipientNeedQuantity,
              priorityScore:
                evaluation.recipient.emergency.priorityScore.totalScore,
              reasonCodes: [],
              inputSnapshot: json({
                asOf: ctx.clock.now().toISOString(),
                provenance: "SYNTHETIC_OPERATION",
              }),
              createdAt: ctx.clock.now(),
            },
          });
      }
      const t = await tx.transfer.create({
        data: {
          id,
          code: `TRF-${id.toUpperCase()}`,
          donorFacilityId: input.donorFacilityId,
          recipientFacilityId: input.recipientFacilityId,
          medicineId: input.medicineId,
          proposedQuantity: input.proposedQuantity,
          requestedById: ctx.actor.id,
          recommendationId: input.recommendationId,
          requiredBy: input.requiredBy ? new Date(input.requiredBy) : null,
          priority:
            evaluation.recipient.emergency.eligibilityAndSafety.urgencyTier,
          createdAt: ctx.clock.now(),
          updatedAt: ctx.clock.now(),
        },
      });
      await event(tx, ctx, t, null, "PROPOSED", "CREATE", input);
    },
    async (tx, id) => {
      const t = await load(tx, ctx, id);
      requireTransferPermission(ctx.actor, "propose", t);
      return dto(ctx, t);
    },
  );
}

async function approve(
  tx: Tx,
  ctx: ServiceContext,
  t: Transfer,
  input: z.infer<typeof transferApprovalSchema>,
) {
  state(t, ["PENDING_APPROVAL"]);
  if (input.approvedQuantity > t.proposedQuantity)
    fail(422, "VALIDATION_ERROR", "Approval exceeds proposed quantity.");
  // Transfer row and medicine stock mutex are held; acquire stable batch row locks.
  await tx.$queryRaw`SELECT id FROM "MedicineBatch" WHERE "facilityId" IN (${t.donorFacilityId}::uuid, ${t.recipientFacilityId}::uuid) AND "medicineId" = ${t.medicineId}::uuid ORDER BY id FOR UPDATE`;
  const { candidate, batches, recipient, profile } = await evaluate(tx, ctx, t);
  if (input.approvedQuantity > candidate.transferQuantity)
    fail(
      409,
      "INSUFFICIENT_STOCK",
      "Eligible available stock or recipient need changed; reduce the requested approval.",
    );
  const now = ctx.clock.now();
  const expiry = new Date(
    Math.min(now.getTime() + 48 * 3600000, t.requiredBy?.getTime() ?? Infinity),
  );
  if (expiry <= now)
    fail(422, "RESERVATION_EXPIRED", "The required-by deadline has passed.");
  let outstanding = input.approvedQuantity;
  for (const allocation of candidate.batchAllocations) {
    const quantity = Math.min(outstanding, allocation.allocatedQuantity);
    if (!quantity) break;
    const batch = exists(
      batches.find((b) => b.id === allocation.batchId) ?? null,
    );
    await tx.transferLineBatch.create({
      data: {
        transferId: t.id,
        donorBatchId: batch.id,
        batchNumberSnapshot: batch.batchNumber,
        batchExpirySnapshot: batch.expiryDate,
        allocatedQuantity: quantity,
      },
    });
    await move(
      tx,
      ctx,
      batch,
      "RESERVE",
      { reservedDelta: quantity },
      {
        idempotencyKey: input.idempotencyKey,
        reason:
          input.reason ?? input.note ?? "Transfer approval and reservation",
      },
      "Transfer",
      t.id,
    );
    outstanding -= quantity;
  }
  if (outstanding)
    fail(
      409,
      "INSUFFICIENT_STOCK",
      "Eligible allocations no longer cover the approval.",
    );
  await update(tx, ctx, t, "RESERVED", {
    approvedQuantity: input.approvedQuantity,
    approvedById: ctx.actor.id,
    approvedAt: now,
    reservationExpiresAt: expiry,
    estimatedArrivalAt: candidate.transport.expectedArrivalAt
      ? new Date(candidate.transport.expectedArrivalAt)
      : null,
    routeSnapshot: json(candidate.route),
    costSnapshot: json(
      calculateTransportCost({
        medicine: {
          ...recipient.medicine,
          active: recipient.medicine.active ?? false,
        },
        route: candidate.route,
        transportProfile: profile,
        transferQuantity: input.approvedQuantity,
        totalEtaMinutes: candidate.transport.totalEtaMinutes,
      }).cost,
    ),
  });
}
async function releaseOrDispatch(
  tx: Tx,
  ctx: ServiceContext,
  t: Awaited<ReturnType<typeof load>>,
  input: z.infer<typeof transferActionSchema>,
  dispatch: boolean,
) {
  const lines = t.transferLineBatch_transfer;
  assertStoredReservation(t);

  await lockBatches(
    tx,
    lines.map((l) => l.donorBatchId),
  );
  const dispatchContext = dispatch
    ? await loadDispatchEligibility(tx, ctx, t)
    : null;
  for (const line of lines) {
    const batch = exists(
      await tx.medicineBatch.findUnique({ where: { id: line.donorBatchId } }),
    );
    const q = line.allocatedQuantity;
    assertReservationBalance(batch, line, t);
    if (dispatchContext) {
      assertDispatchBatchEligible(
        batch,
        line,
        dispatchContext,
        ctx.clock.now(),
      );
    }
    await move(
      tx,
      ctx,
      batch,
      dispatch ? "DISPATCH" : "RELEASE_RESERVATION",
      { reservedDelta: -q, ...(dispatch ? { physicalDelta: -q } : {}) },
      {
        idempotencyKey: input.idempotencyKey,
        reason: input.reason ?? input.note ?? "Transfer dispatch",
      },
      "Transfer",
      t.id,
    );
    if (dispatch)
      await tx.transferLineBatch.update({
        where: { id: line.id },
        data: { dispatchedQuantity: q },
      });
  }
  return dispatchContext?.estimatedArrivalAt;
}
async function receive(
  tx: Tx,
  ctx: ServiceContext,
  t: Awaited<ReturnType<typeof load>>,
  input: z.infer<typeof transferReceiptSchema>,
) {
  if (
    t.transferEvent_transfer.some(
      (e) => e.receiptReference === input.receiptReference,
    )
  )
    fail(
      409,
      "DUPLICATE_RECEIPT",
      "This delivery reference has already been recorded.",
    );
  state(t, dispatchedStates);
  const { facility, medicine } = await activeStockTargets(
    tx,
    t.recipientFacilityId,
    t.medicineId,
  );
  if (
    !medicine.storageRequirements.every((s) =>
      facility.storageCapabilities.includes(s),
    )
  )
    fail(422, "STORAGE_INCOMPATIBLE", "Recipient storage is incompatible.");
  const receipts = input.batchReceipts
    .map((r) => {
      const line = t.transferLineBatch_transfer.find(
        (l) => l.id === r.transferLineBatchId,
      );
      if (!line)
        fail(
          422,
          "TRANSFER_LINE_MISMATCH",
          "Receipt line does not belong to this transfer.",
        );
      if (r.goodQuantity + r.damagedQuantity > remaining(line))
        fail(
          409,
          "EXCESS_RECEIPT",
          "Receipt exceeds the outstanding dispatched quantity.",
        );
      if (
        dateOnly(line.batchExpirySnapshot) <
        facilityDate(ctx.clock.now(), facility.timezone)
      )
        fail(
          422,
          "BATCH_INELIGIBLE",
          "Expired shipment requires exception handling.",
        );
      return { ...r, line };
    })
    .sort((a, b) =>
      a.line.batchNumberSnapshot.localeCompare(b.line.batchNumberSnapshot),
    );
  // Identity locks serialize concurrent creation with inventory and PO receipts.
  for (const r of receipts)
    await lock(
      tx,
      `batch:${t.recipientFacilityId}:${t.medicineId}:${r.line.batchNumberSnapshot}`,
    );
  const existing = await tx.medicineBatch.findMany({
    where: {
      facilityId: t.recipientFacilityId,
      medicineId: t.medicineId,
      batchNumber: { in: receipts.map((r) => r.line.batchNumberSnapshot) },
    },
  });
  await lockBatches(
    tx,
    existing.map((b) => b.id),
  );
  for (const r of receipts) {
    let batch = await tx.medicineBatch.findUnique({
      where: {
        facilityId_medicineId_batchNumber: {
          facilityId: t.recipientFacilityId,
          medicineId: t.medicineId,
          batchNumber: r.line.batchNumberSnapshot,
        },
      },
    });
    if (
      batch &&
      dateOnly(batch.expiryDate) !== dateOnly(r.line.batchExpirySnapshot)
    )
      fail(
        409,
        "BATCH_EXPIRY_MISMATCH",
        "Recipient batch expiry differs from the shipment snapshot.",
      );
    if (
      batch &&
      (batch.qualityStatus !== "RELEASED" ||
        !isBatchStorageCompliant(
          batch.storageStatus,
          medicine.storageRequirements,
        ))
    )
      fail(
        422,
        "BATCH_INELIGIBLE",
        "Recipient batch is not released and compliant.",
      );
    if (!batch)
      batch = await tx.medicineBatch.create({
        data: {
          facilityId: t.recipientFacilityId,
          medicineId: t.medicineId,
          batchNumber: r.line.batchNumberSnapshot,
          expiryDate: r.line.batchExpirySnapshot,
          qualityStatus: "RELEASED",
          storageStatus: "COMPLIANT",
          receivedAt: ctx.clock.now(),
          createdAt: ctx.clock.now(),
          updatedAt: ctx.clock.now(),
        },
      });
    await move(
      tx,
      ctx,
      batch,
      "TRANSFER_RECEIPT",
      {
        physicalDelta: r.goodQuantity + r.damagedQuantity,
        quarantinedDelta: r.damagedQuantity,
      },
      {
        idempotencyKey: input.idempotencyKey,
        reason: input.reason ?? input.note ?? "Verified transfer receipt",
      },
      "Transfer",
      t.id,
    );
    await tx.transferLineBatch.update({
      where: { id: r.line.id },
      data: {
        recipientBatchId: batch.id,
        receivedGoodQuantity: { increment: r.goodQuantity },
        receivedDamagedQuantity: { increment: r.damagedQuantity },
      },
    });
  }
  const lines = await tx.transferLineBatch.findMany({
    where: { transferId: t.id },
  });
  const status = lines.every((l) => remaining(l) === 0)
    ? "COMPLETED"
    : "PARTIALLY_RECEIVED";
  await update(tx, ctx, t, status, {
    receivedById: ctx.actor.id,
    receivedQuantity: lines.reduce(
      (n, l) => n + l.receivedGoodQuantity + l.receivedDamagedQuantity,
      0,
    ),
  });
  return status;
}

/** Validates reservation extension against requiredBy, batch expiry, shelf-life, and delivery feasibility. */
export async function transitionTransfer(
  ctx: ServiceContext,
  id: string,
  action: TransferAction,
  body: unknown,
) {
  uuidSchema.parse(id);
  const schema =
    action === "approve"
      ? transferApprovalSchema
      : action === "receive"
        ? transferReceiptSchema
        : action === "extend-reservation"
          ? transferExtensionSchema
          : action === "close-exception"
            ? transferExceptionSchema
            : action === "reject" || action === "cancel"
              ? transferReasonSchema
              : transferActionSchema;
  const input = schema.parse(body);
  const existing = exists(
    await ctx.db.transfer.findUnique({
      where: { id },
      select: { id: true, donorFacilityId: true, recipientFacilityId: true },
    }),
  );
  requireRead(ctx, existing);
  return mutation(
    ctx,
    `TRANSFER_${action.toUpperCase()}`,
    "Transfer",
    input,
    id,
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Transfer" WHERE id = ${id}::uuid FOR UPDATE`;
      const t = await load(tx, ctx, id);
      requireTransferPermission(ctx.actor, action, t);
      await lockMedicineStock(tx, [t.medicineId]);
      if (
        input.expectedVersion !== undefined &&
        input.expectedVersion !== t.version
      )
        fail(
          409,
          "CONCURRENT_MODIFICATION",
          "Transfer version changed; reload before retrying.",
        );
      let next: TransferStatus;
      let metadata: Prisma.InputJsonValue = {};
      let receiptReference: string | undefined;
      switch (action) {
        case "submit":
          state(t, ["PROPOSED"]);
          next = "PENDING_APPROVAL";
          await update(tx, ctx, t, next);
          break;
        case "reject":
          state(t, ["PENDING_APPROVAL"]);
          next = "REJECTED";
          await update(tx, ctx, t, next);
          break;
        case "approve":
          await approve(tx, ctx, t, transferApprovalSchema.parse(input));
          next = "RESERVED";
          break;
        case "cancel":
          state(t, ["PROPOSED", "PENDING_APPROVAL", "RESERVED"]);
          if (t.status === "RESERVED")
            await releaseOrDispatch(tx, ctx, t, input, false);
          next = "CANCELLED";
          await update(tx, ctx, t, next);
          break;
        case "dispatch": {
          state(t, ["RESERVED"]);
          if (
            !t.reservationExpiresAt ||
            t.reservationExpiresAt <= ctx.clock.now()
          )
            fail(
              422,
              "RESERVATION_EXPIRED",
              "Reservation expired; an authorized manager must extend or cancel it.",
            );
          const estimatedArrivalAt = await releaseOrDispatch(
            tx,
            ctx,
            t,
            input,
            true,
          );
          next = "DISPATCHED";
          await update(tx, ctx, t, next, {
            dispatchedQuantity: t.approvedQuantity,
            dispatchedById: ctx.actor.id,
            estimatedArrivalAt,
          });
          break;
        }
        case "in-transit":
          state(t, ["DISPATCHED"]);
          next = "IN_TRANSIT";
          await update(tx, ctx, t, next);
          break;
        case "extend-reservation": {
          state(t, ["RESERVED"]);
          const expiry = new Date(
            transferExtensionSchema.parse(input).reservationExpiresAt,
          );
          if (
            expiry <= ctx.clock.now() ||
            !t.reservationExpiresAt ||
            expiry <= t.reservationExpiresAt
          )
            fail(
              422,
              "VALIDATION_ERROR",
              "Extension must be later than now and the existing expiry.",
            );
          await validateExtendReservation(tx, ctx, t, expiry);
          next = "RESERVED";
          metadata = {
            previousExpiry: t.reservationExpiresAt.toISOString(),
            reservationExpiresAt: expiry.toISOString(),
          };
          await update(tx, ctx, t, next, { reservationExpiresAt: expiry });
          break;
        }
        case "receive": {
          const receipt = transferReceiptSchema.parse(input);
          next = await receive(tx, ctx, t, receipt);
          receiptReference = receipt.receiptReference;
          metadata = json({
            verified: true,
            batchReceipts: receipt.batchReceipts,
          });
          break;
        }
        case "close-exception": {
          state(t, dispatchedStates);
          const request = transferExceptionSchema.parse(input);
          const missing = t.transferLineBatch_transfer.filter(
            (l) => remaining(l) > 0,
          );
          if (
            !missing.length ||
            request.discrepancies.length !== missing.length ||
            missing.some(
              (l) =>
                request.discrepancies.find(
                  (r) => r.transferLineBatchId === l.id,
                )?.quantity !== remaining(l),
            )
          )
            fail(
              409,
              "DISCREPANCY_MISMATCH",
              "Discrepancies must match all outstanding shipment quantities.",
            );
          for (const line of missing)
            await tx.transferLineBatch.update({
              where: { id: line.id },
              data: { discrepancyQuantity: { increment: remaining(line) } },
            });
          next = "EXCEPTION";
          metadata = json({ discrepancies: request.discrepancies });
          await update(tx, ctx, t, next);
          break;
        }
      }
      await event(
        tx,
        ctx,
        t,
        t.status,
        next,
        action.toUpperCase(),
        input,
        metadata,
        receiptReference,
      );
    },
    async (tx, key) => {
      const t = await load(tx, ctx, key);
      // Recheck present authority on retries, using the original source state for cancellation.
      const recorded = t.transferEvent_transfer.find(
        (e) => e.idempotencyKey === input.idempotencyKey,
      );
      requireTransferPermission(
        ctx.actor,
        action,
        action === "cancel" && recorded?.fromStatus
          ? { ...t, status: recorded.fromStatus }
          : t,
      );
      return dto(ctx, t);
    },
  );
}
