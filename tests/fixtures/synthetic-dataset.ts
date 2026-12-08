import {
  buildSyntheticDataset,
  isoDate,
  type SeedConsumptionRecord,
  type SeedFacility,
  type SeedMedicine,
  type SeedMedicineBatch,
  type SeedPurchaseOrder,
  type SeedPurchaseOrderLine,
  type SeedRouteCache,
  type SeedStockPolicy,
  type SeedTransfer,
  type SeedTransferLineBatch,
  type SeedTransportPricingProfile,
  type SyntheticDataset,
} from "../../scripts/seed/index";

export function createSyntheticFixtureDataset(): SyntheticDataset {
  return buildSyntheticDataset();
}

export function requireFacility(
  dataset: SyntheticDataset,
  code: string,
): SeedFacility {
  const facility = dataset.facilities.find((f) => f.code === code);
  if (!facility) throw new Error(`Missing synthetic facility ${code}`);
  return facility;
}

export function requireMedicine(
  dataset: SyntheticDataset,
  canonicalCode: string,
): SeedMedicine {
  const medicine = dataset.medicines.find(
    (m) => m.canonicalCode === canonicalCode,
  );
  if (!medicine) throw new Error(`Missing synthetic medicine ${canonicalCode}`);
  return medicine;
}

export function getBatches(
  dataset: SyntheticDataset,
  facilityCode: string,
  medicineCode: string,
): SeedMedicineBatch[] {
  const fac = requireFacility(dataset, facilityCode);
  const med = requireMedicine(dataset, medicineCode);
  return dataset.medicineBatches
    .filter((b) => b.facilityId === fac.id && b.medicineId === med.id)
    .sort((a, b) => {
      const exp = isoDate(a.expiryDate).localeCompare(isoDate(b.expiryDate));
      if (exp !== 0) return exp;
      const rec = a.receivedAt.getTime() - b.receivedAt.getTime();
      if (rec !== 0) return rec;
      return a.id.localeCompare(b.id);
    });
}

export function getStockPolicy(
  dataset: SyntheticDataset,
  facilityCode: string,
  medicineCode: string,
): SeedStockPolicy {
  const fac = requireFacility(dataset, facilityCode);
  const med = requireMedicine(dataset, medicineCode);
  const policy = dataset.stockPolicies.find(
    (p) => p.facilityId === fac.id && p.medicineId === med.id,
  );
  if (!policy) {
    throw new Error(`Missing StockPolicy for ${facilityCode}/${medicineCode}`);
  }
  return policy;
}

export function getConsumptionSeries(
  dataset: SyntheticDataset,
  facilityCode: string,
  medicineCode: string,
): SeedConsumptionRecord[] {
  const fac = requireFacility(dataset, facilityCode);
  const med = requireMedicine(dataset, medicineCode);
  return dataset.consumptionRecords
    .filter((c) => c.facilityId === fac.id && c.medicineId === med.id)
    .sort((a, b) => a.consumedOn.getTime() - b.consumedOn.getTime());
}

export function getRouteCorridor(
  dataset: SyntheticDataset,
  originCode: string,
  destinationCode: string,
): SeedRouteCache {
  const origin = requireFacility(dataset, originCode);
  const dest = requireFacility(dataset, destinationCode);
  const route = dataset.routeCache.find(
    (r) => r.originFacilityId === origin.id && r.destinationFacilityId === dest.id,
  );
  if (!route) {
    throw new Error(`Missing simulated route ${originCode} -> ${destinationCode}`);
  }
  return route;
}

export function getTransportProfile(
  dataset: SyntheticDataset,
  nameSubstring: string,
): SeedTransportPricingProfile {
  const profile = dataset.transportPricingProfiles.find((p) =>
    p.name.toLowerCase().includes(nameSubstring.toLowerCase()),
  );
  if (!profile) {
    throw new Error(`Missing transport profile matching "${nameSubstring}"`);
  }
  return profile;
}

export function getConfirmedInboundQuantity(
  dataset: SyntheticDataset,
  facilityCode: string,
  medicineCode: string,
): {
  transferInbound: number;
  purchaseOrderInbound: number;
  totalConfirmedInbound: number;
  openProposedQuantity: number;
} {
  const fac = requireFacility(dataset, facilityCode);
  const med = requireMedicine(dataset, medicineCode);

  const linesByTransfer = new Map<string, SeedTransferLineBatch[]>();
  for (const tlb of dataset.transferLineBatches) {
    const arr = linesByTransfer.get(tlb.transferId) ?? [];
    arr.push(tlb);
    linesByTransfer.set(tlb.transferId, arr);
  }

  let transferInbound = 0;
  let openProposedQuantity = 0;
  for (const trf of dataset.transfers as SeedTransfer[]) {
    if (trf.recipientFacilityId !== fac.id || trf.medicineId !== med.id) {
      continue;
    }
    if (trf.status === "PROPOSED" || trf.status === "PENDING_APPROVAL") {
      openProposedQuantity += trf.proposedQuantity;
      continue;
    }
    if (
      trf.status === "RESERVED" ||
      trf.status === "DISPATCHED" ||
      trf.status === "IN_TRANSIT" ||
      trf.status === "PARTIALLY_RECEIVED"
    ) {
      const lines = linesByTransfer.get(trf.id) ?? [];
      for (const l of lines) {
        const committed =
          l.dispatchedQuantity > 0 ? l.dispatchedQuantity : l.allocatedQuantity;
        transferInbound += Math.max(
          0,
          committed -
            l.receivedGoodQuantity -
            l.receivedDamagedQuantity -
            l.discrepancyQuantity,
        );
      }
    }
  }

  const poById = new Map<string, SeedPurchaseOrder>(
    dataset.purchaseOrders.map((po) => [po.id, po]),
  );
  let purchaseOrderInbound = 0;
  for (const line of dataset.purchaseOrderLines as SeedPurchaseOrderLine[]) {
    const po = poById.get(line.purchaseOrderId);
    if (!po || po.facilityId !== fac.id || line.medicineId !== med.id) {
      continue;
    }
    if (po.status === "APPROVED" || po.status === "ORDERED") {
      purchaseOrderInbound += Math.max(
        0,
        line.quantityOrdered - line.quantityReceived,
      );
    }
  }

  return {
    transferInbound,
    purchaseOrderInbound,
    totalConfirmedInbound: transferInbound + purchaseOrderInbound,
    openProposedQuantity,
  };
}
