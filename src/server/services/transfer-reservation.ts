import "server-only";
import type {
  MedicineBatch,
  Transfer,
  TransferLineBatch,
} from "@/generated/prisma/client";
import {
  createRedistributionConfig,
  evaluateTransportAndDeadline,
  isColdChainToken,
  normalizeToken,
} from "@/domain/redistribution";
import { addDaysIsoDate } from "@/domain/forecasting";
import {
  activeStockTargets,
  dateOnly,
  exists,
  fail,
  facilityDate,
  type ServiceContext,
  type Tx,
} from "./context";
import { lockBatches } from "./inventory";
import { getIntelligenceSnapshot } from "./intelligence";
import { recipientSnapshot } from "./redistribution";
import {
  pricingSnapshot,
  selectPricing,
  resolveLogisticsRoute,
} from "./logistics";

type ReservedTransfer = Transfer & {
  transferLineBatch_transfer: TransferLineBatch[];
};
type ReservationIdentity = Pick<Transfer, "donorFacilityId" | "medicineId">;
type ReservationAllocation = Pick<
  TransferLineBatch,
  "allocatedQuantity" | "dispatchedQuantity"
>;

export function assertStoredReservation(
  t: Pick<Transfer, "approvedQuantity"> & {
    transferLineBatch_transfer: Pick<TransferLineBatch, "allocatedQuantity">[];
  },
) {
  const lines = t.transferLineBatch_transfer;
  if (
    !lines.length ||
    lines.reduce((sum, line) => sum + line.allocatedQuantity, 0) !==
      t.approvedQuantity
  ) {
    fail(
      409,
      "CONCURRENT_MODIFICATION",
      "Stored reservation does not match the approval.",
    );
  }
}

export function assertReservationBalance(
  batch: Pick<MedicineBatch, "facilityId" | "medicineId" | "reservedQuantity">,
  line: ReservationAllocation,
  t: ReservationIdentity,
) {
  if (
    line.dispatchedQuantity !== 0 ||
    batch.facilityId !== t.donorFacilityId ||
    batch.medicineId !== t.medicineId ||
    batch.reservedQuantity < line.allocatedQuantity
  ) {
    fail(
      409,
      "CONCURRENT_MODIFICATION",
      "Stored reservation balances are inconsistent.",
    );
  }
}

const NON_COMPLIANT_STORAGE_STATUSES = new Set([
  "NON_COMPLIANT",
  "BREACHED",
  "EXCURSION",
  "FAILED",
  "QUARANTINED",
  "INACTIVE",
  "INVALID",
  "UNVERIFIED",
  "REJECTED",
]);

/** Evaluates canonical storage compliance while preserving cold-chain/ambient safety. */
export function isBatchStorageCompliant(
  storageStatus: string,
  storageRequirements: readonly string[],
): boolean {
  const status = normalizeToken(storageStatus);
  if (!status || NON_COMPLIANT_STORAGE_STATUSES.has(status)) return false;
  if (status === "COMPLIANT") return true;
  const requiresColdChain = storageRequirements.some(isColdChainToken);
  if (requiresColdChain) return isColdChainToken(status);
  return status === "AMBIENT" || status === "CONTROLLED_AMBIENT";
}

export function remainingShelfLifeDaysAtArrival(
  batchExpiryDate: string,
  arrivalRecipientDate: string,
): number {
  return (
    (Date.parse(batchExpiryDate) - Date.parse(arrivalRecipientDate)) /
      86400000 +
    1
  );
}
export async function validateExtendReservation(
  tx: Tx,
  ctx: ServiceContext,
  t: ReservedTransfer,
  expiry: Date,
) {
  if (t.requiredBy && expiry > t.requiredBy) {
    fail(
      422,
      "DELIVERY_DEADLINE_MISSED",
      "Reservation extension cannot exceed transfer required-by deadline.",
    );
  }
  const lines = t.transferLineBatch_transfer;
  assertStoredReservation(t);

  // The persisted line snapshots provide a conservative pre-lock expiry guard.
  for (const line of lines) {
    if (
      dateOnly(expiry) > addDaysIsoDate(dateOnly(line.batchExpirySnapshot), 1)
    ) {
      fail(
        422,
        "BATCH_INELIGIBLE",
        "Reservation extension cannot exceed reserved batch expiry.",
      );
    }
  }

  await lockBatches(
    tx,
    lines.map((l) => l.donorBatchId),
  );
  const [
    { facility: donorFacility, medicine },
    { facility: recipientFacility },
  ] = await Promise.all([
    activeStockTargets(tx, t.donorFacilityId, t.medicineId),
    activeStockTargets(tx, t.recipientFacilityId, t.medicineId),
  ]);
  if (
    !medicine.storageRequirements.every(
      (s) =>
        donorFacility.storageCapabilities.includes(s) &&
        recipientFacility.storageCapabilities.includes(s),
    )
  ) {
    fail(
      422,
      "BATCH_INELIGIBLE",
      "Facility storage capabilities no longer satisfy medicine requirements.",
    );
  }

  const [policy, profiles, cachedRoutes, snapshot] = await Promise.all([
    tx.stockPolicy.findUnique({
      where: {
        facilityId_medicineId: {
          facilityId: t.recipientFacilityId,
          medicineId: t.medicineId,
        },
      },
    }),
    tx.transportPricingProfile.findMany(),
    tx.routeCache.findMany({
      where: {
        originFacilityId: t.donorFacilityId,
        destinationFacilityId: t.recipientFacilityId,
      },
    }),
    getIntelligenceSnapshot(
      ctx,
      { medicineId: t.medicineId },
      {},
      { tx, networkSummary: true, facilityIds: [t.recipientFacilityId] },
    ),
  ]);

  if (!policy || policy.minRemainingShelfLifeDays === null) {
    fail(
      422,
      "HUMAN_REVIEW_REQUIRED",
      "Reservation extension requires an active recipient shelf-life policy.",
    );
  }

  const recipientCalc = snapshot.calculations.find(
    (c) => c.facility.id === t.recipientFacilityId,
  );
  if (!recipientCalc) {
    fail(
      422,
      "INTELLIGENCE_UNAVAILABLE",
      "Recipient stock policy and forecast inputs are required.",
    );
  }

  const profile = pricingSnapshot(
    selectPricing(
      profiles,
      medicine.storageRequirements.includes("COLD_CHAIN"),
    ),
  );
  const { route } = await resolveLogisticsRoute(
    [donorFacility, recipientFacility],
    t.donorFacilityId,
    t.recipientFacilityId,
    snapshot.asOf,
    cachedRoutes,
  );
  const config = createRedistributionConfig();
  const transportAssessment = evaluateTransportAndDeadline({
    asOf: snapshot.asOf,
    donorFacility: {
      ...donorFacility,
      timezone: donorFacility.timezone,
    },
    recipient: {
      ...recipientSnapshot(recipientCalc),
      explicitDeliveryDeadlineAt: t.requiredBy?.toISOString(),
    },
    route,
    transportTiming: {
      dispatchPreparationMinutes: config.defaultDispatchPreparationMinutes,
      loadingHandlingMinutes: config.defaultLoadingHandlingMinutes,
      receivingHandlingMinutes: config.defaultReceivingHandlingMinutes,
      departureAt: expiry.toISOString(),
    },
    transportProfile: profile,
    config,
  });

  if (
    transportAssessment.requiresHumanReview ||
    transportAssessment.rejections.length > 0
  ) {
    const firstRejection = transportAssessment.rejections[0];
    fail(
      422,
      firstRejection?.code === "DELIVERY_DEADLINE_MISSED" ||
        firstRejection?.code === "COLD_CHAIN_MAX_TRANSIT_EXCEEDED" ||
        firstRejection?.code === "TRANSPORT_ETA_UNAVAILABLE" ||
        firstRejection?.code === "TRANSPORT_ROUTE_UNAVAILABLE"
        ? firstRejection.code
        : "HUMAN_REVIEW_REQUIRED",
      firstRejection?.message ??
        "Extended reservation fails delivery or cold-chain feasibility limits.",
    );
  }

  const approvedTransitMs =
    t.approvedAt && t.estimatedArrivalAt
      ? Math.max(0, t.estimatedArrivalAt.getTime() - t.approvedAt.getTime())
      : 0;
  const domainArrivalMs = transportAssessment.transport.expectedArrivalAt
    ? Date.parse(transportAssessment.transport.expectedArrivalAt)
    : expiry.getTime();
  const projectedArrivalAt = new Date(
    Math.max(expiry.getTime() + approvedTransitMs, domainArrivalMs),
  );

  if (t.requiredBy && projectedArrivalAt > t.requiredBy) {
    fail(
      422,
      "DELIVERY_DEADLINE_MISSED",
      "Extended reservation would cause projected arrival to exceed transfer required-by deadline.",
    );
  }

  const sortedLines = [...lines].sort(
    (a, b) =>
      dateOnly(a.batchExpirySnapshot).localeCompare(
        dateOnly(b.batchExpirySnapshot),
      ) || a.id.localeCompare(b.id),
  );
  const arrivalRecipientDate = facilityDate(
    projectedArrivalAt,
    recipientFacility.timezone,
  );
  const expiryDonorDate = facilityDate(expiry, donorFacility.timezone);
  const recipientAdu =
    recipientCalc.forecast.forecast.dataQuality !== "INSUFFICIENT" &&
    recipientCalc.forecast.forecastDemand.exactForecastDailyDemand > 0
      ? recipientCalc.forecast.forecastDemand.exactForecastDailyDemand
      : null;
  let cumulativeAllocated = 0;

  for (const line of sortedLines) {
    const batch = exists(
      await tx.medicineBatch.findUnique({ where: { id: line.donorBatchId } }),
    );
    assertReservationBalance(batch, line, t);
    const batchExpiryDate = dateOnly(batch.expiryDate);
    if (
      batch.qualityStatus !== "RELEASED" ||
      !isBatchStorageCompliant(
        batch.storageStatus,
        medicine.storageRequirements,
      ) ||
      batch.receivedAt > ctx.clock.now() ||
      batchExpiryDate !== dateOnly(line.batchExpirySnapshot) ||
      batch.batchNumber !== line.batchNumberSnapshot ||
      batchExpiryDate < expiryDonorDate ||
      batchExpiryDate < arrivalRecipientDate
    ) {
      fail(
        422,
        "BATCH_INELIGIBLE",
        "Reserved batch is ineligible or would expire within the extended reservation window.",
      );
    }
    const remainingShelfLifeDays = remainingShelfLifeDaysAtArrival(
      batchExpiryDate,
      arrivalRecipientDate,
    );
    if (
      remainingShelfLifeDays < Math.max(1, policy.minRemainingShelfLifeDays)
    ) {
      fail(
        422,
        "BATCH_INELIGIBLE",
        "Extended reservation violates remaining shelf-life policy at projected arrival.",
      );
    }
    cumulativeAllocated += line.allocatedQuantity;
    if (
      recipientAdu !== null &&
      cumulativeAllocated > Math.floor(remainingShelfLifeDays * recipientAdu)
    ) {
      fail(
        422,
        "BATCH_INELIGIBLE",
        "Extended reservation leaves insufficient remaining shelf life for recipient consumption.",
      );
    }
  }
}

/** Load a complete dispatch context after reservation locks have been acquired. */
export async function loadDispatchEligibility(
  tx: Tx,
  ctx: ServiceContext,
  t: Pick<
    Transfer,
    | "donorFacilityId"
    | "recipientFacilityId"
    | "medicineId"
    | "approvedAt"
    | "estimatedArrivalAt"
  >,
) {
  const { facility, medicine } = await activeStockTargets(
    tx,
    t.donorFacilityId,
    t.medicineId,
  );
  const recipient = (
    await activeStockTargets(tx, t.recipientFacilityId, t.medicineId)
  ).facility;
  const policy = await tx.stockPolicy.findUnique({
    where: {
      facilityId_medicineId: {
        facilityId: t.recipientFacilityId,
        medicineId: t.medicineId,
      },
    },
  });
  if (
    !policy ||
    policy.minRemainingShelfLifeDays === null ||
    !t.approvedAt ||
    !t.estimatedArrivalAt
  ) {
    fail(
      422,
      "HUMAN_REVIEW_REQUIRED",
      "Dispatch requires shelf-life policy and an approved arrival estimate.",
    );
  }
  // Shift the approved conservative journey duration to actual dispatch time.
  const estimatedArrivalAt = new Date(
    ctx.clock.now().getTime() +
      Math.max(0, t.estimatedArrivalAt.getTime() - t.approvedAt.getTime()),
  );
  return {
    facility,
    medicine,
    recipient,
    minimumShelfLife: policy.minRemainingShelfLifeDays,
    estimatedArrivalAt,
  };
}

export function assertDispatchBatchEligible(
  batch: MedicineBatch,
  line: TransferLineBatch,
  context: Awaited<ReturnType<typeof loadDispatchEligibility>>,
  now: Date,
) {
  const {
    facility,
    medicine,
    recipient,
    minimumShelfLife,
    estimatedArrivalAt,
  } = context;
  if (
    batch.qualityStatus !== "RELEASED" ||
    !isBatchStorageCompliant(
      batch.storageStatus,
      medicine.storageRequirements,
    ) ||
    batch.receivedAt > now ||
    dateOnly(batch.expiryDate) < facilityDate(now, facility.timezone) ||
    dateOnly(batch.expiryDate) !== dateOnly(line.batchExpirySnapshot) ||
    batch.batchNumber !== line.batchNumberSnapshot ||
    remainingShelfLifeDaysAtArrival(
      dateOnly(batch.expiryDate),
      facilityDate(estimatedArrivalAt, recipient.timezone),
    ) < Math.max(1, minimumShelfLife) ||
    !medicine.storageRequirements.every(
      (requirement) =>
        facility.storageCapabilities.includes(requirement) &&
        recipient.storageCapabilities.includes(requirement),
    )
  ) {
    fail(
      422,
      "BATCH_INELIGIBLE",
      "Reserved batch is no longer eligible for dispatch.",
    );
  }
}
