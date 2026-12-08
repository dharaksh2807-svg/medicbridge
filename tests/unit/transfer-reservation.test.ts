import { describe, expect, it } from "vitest";
import {
  assertStoredReservation,
  assertReservationBalance,
} from "@/server/services/transfer-reservation";

const line = {
  donorBatchId: "batch",
  allocatedQuantity: 7,
  dispatchedQuantity: 0,
};
const transfer = {
  approvedQuantity: 7,
  donorFacilityId: "donor",
  medicineId: "medicine",
  transferLineBatch_transfer: [line],
};
const batch = {
  facilityId: "donor",
  medicineId: "medicine",
  reservedQuantity: 7,
};

describe("stored transfer reservation integrity", () => {
  it("requires a complete allocation matching approval before dispatch or extension", () => {
    expect(() => assertStoredReservation(transfer)).not.toThrow();
    expect(() =>
      assertStoredReservation({ ...transfer, transferLineBatch_transfer: [] }),
    ).toThrow("Stored reservation does not match the approval.");
    expect(() =>
      assertStoredReservation({ ...transfer, approvedQuantity: 8 }),
    ).toThrow();
  });
  it.each([
    { facilityId: "other" },
    { medicineId: "other" },
    { reservedQuantity: 6 },
  ])("rejects stale or foreign batch balances", (override) => {
    expect(() =>
      assertReservationBalance({ ...batch, ...override }, line, transfer),
    ).toThrow("Stored reservation balances are inconsistent.");
  });
  it("rejects already-dispatched allocations and accepts exactly reserved balances", () => {
    expect(() => assertReservationBalance(batch, line, transfer)).not.toThrow();
    expect(() =>
      assertReservationBalance(
        batch,
        { ...line, dispatchedQuantity: 7 },
        transfer,
      ),
    ).toThrow();
  });
});
