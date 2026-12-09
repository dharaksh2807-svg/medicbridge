import { sortTransfersByOperationalPriority } from "./api-client";
import type { TransferRecordView } from "./types";

export function selectSortedTransfersForFacility(
  transfers: TransferRecordView[] | undefined,
  facilityId: string | null,
): TransferRecordView[] {
  if (!transfers) return [];
  const scoped = facilityId
    ? transfers.filter(
        (t) =>
          t.transfer.donorFacilityId === facilityId ||
          t.transfer.recipientFacilityId === facilityId,
      )
    : transfers;
  return sortTransfersByOperationalPriority(scoped);
}

export function mergeUpdatedTransferRecord(
  transfers: TransferRecordView[],
  updated: TransferRecordView,
): TransferRecordView[] {
  const targetId = updated.transfer.id;
  return transfers.map((item) =>
    item.transfer.id === targetId
      ? {
          ...item,
          ...updated,
          donorFacility: updated.donorFacility.name.startsWith("Facility ")
            ? item.donorFacility
            : updated.donorFacility,
          recipientFacility: updated.recipientFacility.name.startsWith(
            "Facility ",
          )
            ? item.recipientFacility
            : updated.recipientFacility,
          medicine: updated.medicine.displayName.startsWith("Medicine ")
            ? item.medicine
            : updated.medicine,
        }
      : item,
  );
}
