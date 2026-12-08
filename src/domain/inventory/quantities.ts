import { z } from "zod";
import { bucketsSchema, type InventoryBuckets } from "@/contracts/inventory";
export function usableQuantity(
  batch: InventoryBuckets & { expiryDate: string; qualityStatus: string },
  asOfFacilityDate: string,
): number {
  z.iso.date().parse(asOfFacilityDate);
  z.iso.date().parse(batch.expiryDate);
  const b = bucketsSchema.parse(batch);
  if (batch.qualityStatus !== "RELEASED" || batch.expiryDate < asOfFacilityDate)
    return 0;
  return (
    b.physicalQuantity -
    b.reservedQuantity -
    b.quarantinedQuantity -
    b.expiredQuantity
  );
}
export function inTransitQuantity(line: {
  dispatchedQuantity: number;
  receivedGoodQuantity: number;
  receivedDamagedQuantity: number;
  discrepancyQuantity: number;
}): number {
  const values = Object.values(line);
  if (values.some((x) => !Number.isSafeInteger(x) || x < 0))
    throw new Error("Invalid shipment quantities");
  const remaining =
    line.dispatchedQuantity -
    line.receivedGoodQuantity -
    line.receivedDamagedQuantity -
    line.discrepancyQuantity;
  if (remaining < 0) throw new Error("Accounted quantity exceeds dispatch");
  return remaining;
}
