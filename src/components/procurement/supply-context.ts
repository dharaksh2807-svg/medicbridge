import { z } from "zod";
import type { StockoutRiskItem } from "@/contracts/intelligence";
import type {
  InboundOrderReference,
  InboundTransferReference,
  UnconfirmedPipelineReference,
} from "./types";

const reference = z.object({ id: z.string(), referenceCode: z.string() });
const confirmed = reference.extend({
  quantityRemaining: z.number().int().nonnegative(),
  expectedArrivalAt: z.string().nullable(),
});
const orderReference: z.ZodType<InboundOrderReference> = confirmed.extend({
  status: z.enum(["APPROVED", "ORDERED"]),
  supplierName: z.string(),
});
const transferReference: z.ZodType<InboundTransferReference> = confirmed.extend(
  {
    status: z.enum([
      "RESERVED",
      "DISPATCHED",
      "IN_TRANSIT",
      "PARTIALLY_RECEIVED",
    ]),
    originLabel: z.string(),
  },
);
const unconfirmedReference: z.ZodType<UnconfirmedPipelineReference> =
  reference.extend({
    sourceType: z.enum(["TRANSFER", "PURCHASE_ORDER"]),
    status: z.enum(["PROPOSED", "PENDING_APPROVAL", "DRAFT", "SUBMITTED"]),
    quantity: z.number().int().nonnegative(),
    note: z.string(),
  });
const supplySchema = z.object({
  confirmedIncomingOrders: z.array(orderReference).optional(),
  approvedIncomingTransfers: z.array(transferReference).optional(),
  unapprovedTransfers: z.array(unconfirmedReference).optional(),
  unapprovedOrders: z.array(unconfirmedReference).optional(),
});

type SupplyReferences = Required<z.infer<typeof supplySchema>>;
type StockoutSupply = Pick<
  StockoutRiskItem,
  "confirmedInboundSupply" | "unconfirmedSupply"
>;

/** One projection drives procurement recommendation and purchase-order detail views. */
export function projectProcurementSupply(stockout?: StockoutSupply) {
  const confirmedIncomingOrders: InboundOrderReference[] = [];
  const approvedIncomingTransfers: InboundTransferReference[] = [];
  const unapprovedTransfers: UnconfirmedPipelineReference[] = [];
  const unapprovedOrders: UnconfirmedPipelineReference[] = [];
  for (const item of stockout?.confirmedInboundSupply ?? []) {
    const base = {
      id: item.id,
      referenceCode: item.referenceCode,
      quantityRemaining: item.quantityRemaining,
      expectedArrivalAt: item.expectedArrivalAt,
    };
    if (
      item.sourceType === "PURCHASE_ORDER" &&
      (item.status === "APPROVED" || item.status === "ORDERED")
    ) {
      confirmedIncomingOrders.push({
        ...base,
        status: item.status,
        supplierName: item.originLabel,
      });
    }
    if (
      item.sourceType === "TRANSFER" &&
      (item.status === "RESERVED" ||
        item.status === "DISPATCHED" ||
        item.status === "IN_TRANSIT" ||
        item.status === "PARTIALLY_RECEIVED")
    ) {
      approvedIncomingTransfers.push({
        ...base,
        status: item.status,
        originLabel: item.originLabel,
      });
    }
  }
  for (const item of stockout?.unconfirmedSupply ?? []) {
    if (item.sourceType === "TRANSFER") unapprovedTransfers.push({ ...item });
    else unapprovedOrders.push({ ...item });
  }
  return {
    confirmedIncomingOrders,
    approvedIncomingTransfers,
    unapprovedTransfers,
    unapprovedOrders,
    confirmedIncomingOrdersQuantity: confirmedIncomingOrders.reduce(
      (sum, item) => sum + item.quantityRemaining,
      0,
    ),
    approvedIncomingTransfersQuantity: approvedIncomingTransfers.reduce(
      (sum, item) => sum + item.quantityRemaining,
      0,
    ),
    unapprovedTransfersQuantity: unapprovedTransfers.reduce(
      (sum, item) => sum + item.quantity,
      0,
    ),
    unapprovedOrdersQuantity: unapprovedOrders.reduce(
      (sum, item) => sum + item.quantity,
      0,
    ),
  };
}

/** Explicit server arrays take precedence over contextual enrichment, including empty arrays. */
export function readSupplyReferences(
  raw: unknown,
  fallback: SupplyReferences,
): SupplyReferences {
  const supplied = supplySchema.parse(raw);
  return {
    confirmedIncomingOrders:
      supplied.confirmedIncomingOrders ?? fallback.confirmedIncomingOrders,
    approvedIncomingTransfers:
      supplied.approvedIncomingTransfers ?? fallback.approvedIncomingTransfers,
    unapprovedTransfers:
      supplied.unapprovedTransfers ?? fallback.unapprovedTransfers,
    unapprovedOrders: supplied.unapprovedOrders ?? fallback.unapprovedOrders,
  };
}
