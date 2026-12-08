/**
 * MediBridge — Phase 4D: Confirmed Supply & Transfer Commitment Accounting.
 *
 * Enforces IMPLEMENTATION_CONTRACT.md §4, §5, and §11:
 * - Confirmed PO statuses: APPROVED, ORDERED. Remaining = max(0, ordered - received).
 * - Confirmed incoming transfer statuses: RESERVED, DISPATCHED, IN_TRANSIT, PARTIALLY_RECEIVED.
 *   Remaining = max(0, (dispatched ?? approved ?? 0) - receivedGood - receivedDamaged - discrepancy).
 * - Proposed/pending transfers (PROPOSED, PENDING_APPROVAL) are NEVER counted as guaranteed supply;
 *   reported only as informational `openProposedIncomingTransferQuantity`.
 * - Outgoing committed transfers (direction = "OUTGOING") are already reflected in
 *   `usableAvailableQuantity` (reserved or dispatched) and are NEVER double-deducted.
 * - Deduplicates repeated supply entries by canonical key to prevent double-counting.
 * - Classifies each confirmed inbound item into at most one mutually exclusive time window.
 */

import type { ISODateTime } from "@/contracts/dto";
import type { TransferStatus } from "@/contracts/transfers";
import {
  addDaysIsoDate,
  assertNonNegative,
  diffDaysIsoDate,
  extractIsoDateFromTimestamp,
  roundTo,
} from "@/domain/forecasting";
import type {
  AccountedSupplyItem,
  PurchaseOrderCommitment,
  PurchaseOrderStatus,
  SupplyAccountingResult,
  TransferCommitment,
} from "./types";

const CONFIRMED_PO_STATUSES = new Set<PurchaseOrderStatus>([
  "APPROVED",
  "ORDERED",
]);

const UNCONFIRMED_PO_STATUSES = new Set<PurchaseOrderStatus>([
  "DRAFT",
  "SUBMITTED",
]);

const CONFIRMED_TRANSFER_STATUSES = new Set<TransferStatus>([
  "RESERVED",
  "DISPATCHED",
  "IN_TRANSIT",
  "PARTIALLY_RECEIVED",
]);

const UNAPPROVED_TRANSFER_STATUSES = new Set<TransferStatus>([
  "PROPOSED",
  "PENDING_APPROVAL",
]);

export type AccountSupplyOptions = {
  asOf: ISODateTime;
  leadTimeDays: number;
  reviewPeriodDays: number;
  purchaseOrders?: readonly PurchaseOrderCommitment[];
  transfers?: readonly TransferCommitment[];
};

/**
 * Computes remaining unreceived quantity for a confirmed purchase order line.
 * Per IMPLEMENTATION_CONTRACT.md §5: max(0, quantityOrdered - quantityReceived).
 */
export function calculateConfirmedPoRemaining(
  po: PurchaseOrderCommitment,
): number {
  assertNonNegative(po.quantityOrdered, `purchaseOrder(${po.purchaseOrderId}).quantityOrdered`);
  const received = po.quantityReceived ?? 0;
  assertNonNegative(received, `purchaseOrder(${po.purchaseOrderId}).quantityReceived`);
  return roundTo(Math.max(0, po.quantityOrdered - received), 2);
}

/**
 * Computes remaining unreceived quantity for an approved/dispatched transfer.
 * Per IMPLEMENTATION_CONTRACT.md §5:
 * max(0, (dispatchedQuantity ?? approvedQuantity ?? 0) - receivedGood - receivedDamaged - discrepancy).
 */
export function calculateConfirmedTransferRemaining(
  transfer: TransferCommitment,
): number {
  const baseQty = transfer.dispatchedQuantity ?? transfer.approvedQuantity ?? 0;
  assertNonNegative(baseQty, `transfer(${transfer.transferId}).baseQuantity`);
  const good = transfer.receivedGoodQuantity ?? 0;
  const damaged = transfer.receivedDamagedQuantity ?? 0;
  const discrepancy = transfer.discrepancyQuantity ?? 0;
  assertNonNegative(good, `transfer(${transfer.transferId}).receivedGoodQuantity`);
  assertNonNegative(damaged, `transfer(${transfer.transferId}).receivedDamagedQuantity`);
  assertNonNegative(discrepancy, `transfer(${transfer.transferId}).discrepancyQuantity`);
  return roundTo(Math.max(0, baseQty - good - damaged - discrepancy), 2);
}

export function accountConfirmedSupplyAndTransfers(
  options: AccountSupplyOptions,
): SupplyAccountingResult {
  const asOfDate = extractIsoDateFromTimestamp(options.asOf);
  const deliveryDate = addDaysIsoDate(asOfDate, options.leadTimeDays);
  const horizonEndDate = addDaysIsoDate(deliveryDate, options.reviewPeriodDays);

  const seenKeys = new Set<string>();
  const deduplicatedReferenceKeys: string[] = [];

  let confirmedPoInboundByDelivery = 0;
  let approvedTransferInboundByDelivery = 0;
  let confirmedPoInboundDuringReviewPeriod = 0;
  let approvedTransferInboundDuringReviewPeriod = 0;
  let confirmedInboundAfterHorizon = 0;

  let overdueUnreceivedQuantity = 0;
  const overdueUnreceivedReferenceIds: string[] = [];

  let confirmedMissingEtaQuantity = 0;
  const confirmedMissingEtaReferenceIds: string[] = [];

  let openProposedIncomingTransferQuantity = 0;
  const excludedUnapprovedTransferIds: string[] = [];

  let excludedUnconfirmedPoQuantity = 0;
  const excludedUnconfirmedPoIds: string[] = [];

  const excludedTerminalReferenceIds: string[] = [];

  let outgoingCommittedTransferQuantity = 0;
  const outgoingCommittedTransferIds: string[] = [];

  const accountedItems: AccountedSupplyItem[] = [];

  const classifyAndRecord = (
    canonicalKey: string,
    sourceType: "PURCHASE_ORDER" | "TRANSFER",
    referenceId: string,
    status: string,
    remainingQuantity: number,
    expectedArrivalAt: ISODateTime | null,
  ): void => {
    if (remainingQuantity <= 0) {
      excludedTerminalReferenceIds.push(referenceId);
      return;
    }

    if (expectedArrivalAt === null) {
      confirmedMissingEtaQuantity = roundTo(
        confirmedMissingEtaQuantity + remainingQuantity,
        2,
      );
      confirmedMissingEtaReferenceIds.push(referenceId);
      accountedItems.push({
        canonicalKey,
        sourceType,
        referenceId,
        status,
        remainingQuantity,
        expectedArrivalAt: null,
        arrivalDate: null,
        window: "MISSING_ETA",
      });
      return;
    }

    const arrivalDate = extractIsoDateFromTimestamp(expectedArrivalAt);
    const daysFromAsOf = diffDaysIsoDate(asOfDate, arrivalDate);

    if (daysFromAsOf <= 0) {
      overdueUnreceivedQuantity = roundTo(
        overdueUnreceivedQuantity + remainingQuantity,
        2,
      );
      overdueUnreceivedReferenceIds.push(referenceId);
      accountedItems.push({
        canonicalKey,
        sourceType,
        referenceId,
        status,
        remainingQuantity,
        expectedArrivalAt,
        arrivalDate,
        window: "OVERDUE_UNRECEIVED",
      });
      return;
    }

    const daysUntilDelivery = diffDaysIsoDate(arrivalDate, deliveryDate);
    if (daysUntilDelivery >= 0) {
      if (sourceType === "PURCHASE_ORDER") {
        confirmedPoInboundByDelivery = roundTo(
          confirmedPoInboundByDelivery + remainingQuantity,
          2,
        );
      } else {
        approvedTransferInboundByDelivery = roundTo(
          approvedTransferInboundByDelivery + remainingQuantity,
          2,
        );
      }
      accountedItems.push({
        canonicalKey,
        sourceType,
        referenceId,
        status,
        remainingQuantity,
        expectedArrivalAt,
        arrivalDate,
        window: "BY_DELIVERY",
      });
      return;
    }

    const daysUntilHorizonEnd = diffDaysIsoDate(arrivalDate, horizonEndDate);
    if (daysUntilHorizonEnd >= 0) {
      if (sourceType === "PURCHASE_ORDER") {
        confirmedPoInboundDuringReviewPeriod = roundTo(
          confirmedPoInboundDuringReviewPeriod + remainingQuantity,
          2,
        );
      } else {
        approvedTransferInboundDuringReviewPeriod = roundTo(
          approvedTransferInboundDuringReviewPeriod + remainingQuantity,
          2,
        );
      }
      accountedItems.push({
        canonicalKey,
        sourceType,
        referenceId,
        status,
        remainingQuantity,
        expectedArrivalAt,
        arrivalDate,
        window: "DURING_REVIEW_PERIOD",
      });
      return;
    }

    confirmedInboundAfterHorizon = roundTo(
      confirmedInboundAfterHorizon + remainingQuantity,
      2,
    );
    accountedItems.push({
      canonicalKey,
      sourceType,
      referenceId,
      status,
      remainingQuantity,
      expectedArrivalAt,
      arrivalDate,
      window: "AFTER_HORIZON",
    });
  };

  // 1. Process Purchase Orders
  const purchaseOrders = options.purchaseOrders ?? [];
  for (let i = 0; i < purchaseOrders.length; i += 1) {
    const po = purchaseOrders[i];
    const canonicalKey = `PO:${po.purchaseOrderId}:${po.lineId ?? "*"}`;
    const refId = po.lineId
      ? `${po.purchaseOrderId}:${po.lineId}`
      : po.purchaseOrderId;

    if (seenKeys.has(canonicalKey)) {
      deduplicatedReferenceKeys.push(canonicalKey);
      continue;
    }
    seenKeys.add(canonicalKey);

    if (UNCONFIRMED_PO_STATUSES.has(po.status)) {
      const remaining = calculateConfirmedPoRemaining(po);
      excludedUnconfirmedPoQuantity = roundTo(
        excludedUnconfirmedPoQuantity + remaining,
        2,
      );
      excludedUnconfirmedPoIds.push(refId);
      continue;
    }

    if (!CONFIRMED_PO_STATUSES.has(po.status)) {
      // RECEIVED POs are already in physical stock; exclude to prevent double-counting.
      excludedTerminalReferenceIds.push(refId);
      continue;
    }

    const remaining = calculateConfirmedPoRemaining(po);
    classifyAndRecord(
      canonicalKey,
      "PURCHASE_ORDER",
      refId,
      po.status,
      remaining,
      po.expectedDeliveryAt,
    );
  }

  // 2. Process Transfers (Incoming and Outgoing)
  const transfers = options.transfers ?? [];
  for (let i = 0; i < transfers.length; i += 1) {
    const trf = transfers[i];
    const canonicalKey = `TRANSFER:${trf.direction}:${trf.transferId}`;
    const refId = trf.transferCode ?? trf.transferId;

    if (seenKeys.has(canonicalKey)) {
      deduplicatedReferenceKeys.push(canonicalKey);
      continue;
    }
    seenKeys.add(canonicalKey);

    if (trf.direction === "OUTGOING") {
      // Outgoing RESERVED/DISPATCHED/IN_TRANSIT/PARTIALLY_RECEIVED quantities are
      // already removed from usableAvailableQuantity (reservedQuantity or physicalQuantity).
      // Record them for audit transparency and NEVER double-deduct.
      if (CONFIRMED_TRANSFER_STATUSES.has(trf.status)) {
        const remaining = calculateConfirmedTransferRemaining(trf);
        outgoingCommittedTransferQuantity = roundTo(
          outgoingCommittedTransferQuantity + remaining,
          2,
        );
        outgoingCommittedTransferIds.push(refId);
      } else {
        excludedTerminalReferenceIds.push(refId);
      }
      continue;
    }

    // Incoming transfers
    if (UNAPPROVED_TRANSFER_STATUSES.has(trf.status)) {
      assertNonNegative(
        trf.proposedQuantity,
        `transfer(${trf.transferId}).proposedQuantity`,
      );
      openProposedIncomingTransferQuantity = roundTo(
        openProposedIncomingTransferQuantity + trf.proposedQuantity,
        2,
      );
      excludedUnapprovedTransferIds.push(refId);
      continue;
    }

    if (!CONFIRMED_TRANSFER_STATUSES.has(trf.status)) {
      // COMPLETED, REJECTED, CANCELLED, EXCEPTION
      excludedTerminalReferenceIds.push(refId);
      continue;
    }

    const remaining = calculateConfirmedTransferRemaining(trf);
    classifyAndRecord(
      canonicalKey,
      "TRANSFER",
      refId,
      trf.status,
      remaining,
      trf.expectedArrivalAt,
    );
  }

  const confirmedInboundByDelivery = roundTo(
    confirmedPoInboundByDelivery + approvedTransferInboundByDelivery,
    2,
  );
  const confirmedInboundDuringReviewPeriod = roundTo(
    confirmedPoInboundDuringReviewPeriod +
      approvedTransferInboundDuringReviewPeriod,
    2,
  );
  const totalConfirmedInboundWithinHorizon = roundTo(
    confirmedInboundByDelivery + confirmedInboundDuringReviewPeriod,
    2,
  );

  return {
    confirmedInboundByDelivery,
    confirmedPoInboundByDelivery,
    approvedTransferInboundByDelivery,
    confirmedInboundDuringReviewPeriod,
    confirmedPoInboundDuringReviewPeriod,
    approvedTransferInboundDuringReviewPeriod,
    totalConfirmedInboundWithinHorizon,
    confirmedInboundAfterHorizon,
    overdueUnreceivedQuantity,
    overdueUnreceivedReferenceIds,
    confirmedMissingEtaQuantity,
    confirmedMissingEtaReferenceIds,
    openProposedIncomingTransferQuantity,
    excludedUnapprovedTransferIds,
    excludedUnconfirmedPoQuantity,
    excludedUnconfirmedPoIds,
    excludedTerminalReferenceIds,
    deduplicatedReferenceKeys,
    outgoingCommittedTransferQuantity,
    outgoingCommittedTransferIds,
    accountedItems,
  };
}
