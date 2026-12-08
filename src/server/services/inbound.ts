import "server-only";
import type {
  ProductionInboundItem,
  UnconfirmedInboundItem,
} from "@/contracts/intelligence";
import { dateOnly, type Tx } from "./context";

/** One source of remaining projected supply. Never contributes to physical on-hand. */
export async function getConfirmedInboundRemaining(
  tx: Tx,
  facilityIds: string[],
  medicineId?: string,
) {
  const [transfers, lines] = await Promise.all([
    tx.transfer.findMany({
      where: {
        recipientFacilityId: { in: facilityIds },
        medicineId,
        status: {
          in: [
            "RESERVED",
            "DISPATCHED",
            "IN_TRANSIT",
            "PARTIALLY_RECEIVED",
            "PROPOSED",
            "PENDING_APPROVAL",
          ],
        },
      },
      include: { transferLineBatch_transfer: true },
      orderBy: { id: "asc" },
    }),
    tx.purchaseOrderLine.findMany({
      where: {
        medicineId,
        purchaseOrder: {
          facilityId: { in: facilityIds },
          status: { in: ["APPROVED", "ORDERED", "DRAFT", "SUBMITTED"] },
        },
      },
      include: { purchaseOrder: true },
      orderBy: { id: "asc" },
    }),
  ]);
  const confirmed: ProductionInboundItem[] = [];
  const unconfirmed: Array<
    UnconfirmedInboundItem & { facilityId: string; medicineId: string }
  > = [];
  const incomplete: Array<{
    facilityId: string;
    medicineId: string;
    code: string;
  }> = [];
  for (const transfer of transfers) {
    const identity = {
      facilityId: transfer.recipientFacilityId,
      medicineId: transfer.medicineId,
    };
    if (
      transfer.status === "PROPOSED" ||
      transfer.status === "PENDING_APPROVAL"
    ) {
      unconfirmed.push({
        ...identity,
        id: transfer.id,
        referenceCode: transfer.code,
        sourceType: "TRANSFER",
        status: transfer.status,
        quantity: transfer.proposedQuantity,
        note: "Unapproved transfer excluded from projected supply.",
      });
      continue;
    }
    if (transfer.transferLineBatch_transfer.length === 0) {
      incomplete.push({
        ...identity,
        code: "TRANSFER_ALLOCATION_DATA_MISSING",
      });
    }
    for (const line of transfer.transferLineBatch_transfer) {
      const committed =
        transfer.status === "RESERVED"
          ? line.allocatedQuantity
          : line.dispatchedQuantity;
      const remaining = Math.max(
        0,
        committed -
          line.receivedGoodQuantity -
          line.receivedDamagedQuantity -
          line.discrepancyQuantity,
      );
      if (remaining === 0) continue;
      confirmed.push({
        ...identity,
        id: line.id,
        referenceCode: transfer.code,
        sourceType: "TRANSFER",
        status: transfer.status as ProductionInboundItem["status"],
        quantityRemaining: remaining,
        expectedArrivalAt: transfer.estimatedArrivalAt?.toISOString() ?? null,
        expiryDate: dateOnly(line.batchExpirySnapshot),
        originLabel: "Confirmed transfer",
      });
    }
  }
  for (const line of lines) {
    const order = line.purchaseOrder;
    const identity = {
      facilityId: order.facilityId,
      medicineId: line.medicineId,
    };
    const remaining = Math.max(0, line.quantityOrdered - line.quantityReceived);
    if (remaining === 0) continue;
    if (order.status === "DRAFT" || order.status === "SUBMITTED") {
      unconfirmed.push({
        ...identity,
        id: line.id,
        referenceCode: order.id,
        sourceType: "PURCHASE_ORDER",
        status: order.status,
        quantity: remaining,
        note: "Unapproved purchase order excluded from projected supply.",
      });
      continue;
    }
    // PO batch expiry is unknown until receipt. The caller exposes this uncertainty.
    confirmed.push({
      ...identity,
      id: line.id,
      referenceCode: order.id,
      sourceType: "PURCHASE_ORDER",
      status: order.status as "APPROVED" | "ORDERED",
      quantityRemaining: remaining,
      expectedArrivalAt: order.expectedDeliveryAt?.toISOString() ?? null,
      originLabel: "Confirmed purchase order",
    });
  }
  return { confirmed, unconfirmed, incomplete };
}
