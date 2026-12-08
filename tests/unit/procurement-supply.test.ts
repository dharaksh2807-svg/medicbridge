import { describe, expect, it } from "vitest";
import {
  projectProcurementSupply,
  readSupplyReferences,
} from "@/components/procurement/supply-context";
import type {
  ConfirmedInboundItem,
  UnconfirmedInboundItem,
} from "@/contracts/intelligence";

const confirmed = (
  sourceType: ConfirmedInboundItem["sourceType"],
  status: ConfirmedInboundItem["status"],
  quantityRemaining: number,
): ConfirmedInboundItem => ({
  id: status,
  referenceCode: status,
  sourceType,
  status,
  quantityRemaining,
  expectedArrivalAt: null,
  originLabel: "Synthetic origin",
});
const unconfirmed = (
  sourceType: UnconfirmedInboundItem["sourceType"],
  status: UnconfirmedInboundItem["status"],
): UnconfirmedInboundItem => ({
  id: status,
  referenceCode: status,
  sourceType,
  status,
  quantity: 9,
  note: "Awaiting approval",
});

describe("procurement inbound projection", () => {
  it("keeps confirmed and unconfirmed quantities separate across list and detail projections", () => {
    const result = projectProcurementSupply({
      confirmedInboundSupply: [
        confirmed("PURCHASE_ORDER", "APPROVED", 12),
        confirmed("PURCHASE_ORDER", "ORDERED", 3),
        confirmed("TRANSFER", "PARTIALLY_RECEIVED", 7),
      ],
      unconfirmedSupply: [
        unconfirmed("TRANSFER", "PENDING_APPROVAL"),
        unconfirmed("PURCHASE_ORDER", "DRAFT"),
      ],
    });
    expect(result.confirmedIncomingOrdersQuantity).toBe(15);
    expect(result.approvedIncomingTransfersQuantity).toBe(7);
    expect(result.unapprovedTransfersQuantity).toBe(9);
    expect(result.unapprovedOrdersQuantity).toBe(9);
    expect(result.approvedIncomingTransfers[0].status).toBe(
      "PARTIALLY_RECEIVED",
    );
  });
  it("does not reinterpret incompatible source/status combinations as approved", () => {
    const result = projectProcurementSupply({
      confirmedInboundSupply: [
        confirmed("PURCHASE_ORDER", "RESERVED", 99),
        confirmed("TRANSFER", "APPROVED", 50),
      ],
      unconfirmedSupply: [],
    });
    expect(result.confirmedIncomingOrdersQuantity).toBe(0);
    expect(result.approvedIncomingTransfersQuantity).toBe(0);
  });
  it("validates server-enriched arrays and preserves an explicitly empty list", () => {
    const base = projectProcurementSupply({
      confirmedInboundSupply: [confirmed("PURCHASE_ORDER", "ORDERED", 12)],
      unconfirmedSupply: [],
    });
    expect(
      readSupplyReferences({ confirmedIncomingOrders: [] }, base)
        .confirmedIncomingOrders,
    ).toEqual([]);
    expect(() =>
      readSupplyReferences(
        {
          confirmedIncomingOrders: [
            { id: "bad", status: "DRAFT", quantityRemaining: 99 },
          ],
        },
        base,
      ),
    ).toThrow();
    expect(() =>
      readSupplyReferences(
        { approvedIncomingTransfers: [{ quantityRemaining: -1 }] },
        base,
      ),
    ).toThrow();
  });
  it("returns an empty projection for missing stockout context", () => {
    const result = projectProcurementSupply();
    expect(result.confirmedIncomingOrdersQuantity).toBe(0);
    expect(result.unapprovedTransfers).toEqual([]);
  });
});
