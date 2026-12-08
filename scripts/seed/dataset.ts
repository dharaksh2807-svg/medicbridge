import {
  buildFacilities,
  buildMedicines,
  buildRoles,
  buildRouteCache,
  buildSuppliersAndCatalogue,
  buildTransportPricingProfiles,
  buildUsersAndMemberships,
  haversineDistanceKm,
} from "./catalog";
import { SCENARIO_AS_OF, SEED_VERSION, SYNTHETIC_LABEL } from "./ids";
import { buildOperationalData } from "./scenarios";
import type { SyntheticDataset } from "./types";

export type BuildDatasetOptions = {
  scenarioAsOf?: string;
  passwordHash?: string;
};

export const DEFAULT_TEST_PASSWORD_HASH =
  "scrypt:00000000000000000000000000000000:" + "00".repeat(64);

/**
 * Deterministically builds the full 10-facility, 30-medicine, 90-day MediBridge
 * synthetic dataset and verifies every schema and ledger invariant before returning.
 */
export function buildSyntheticDataset(
  options: BuildDatasetOptions = {},
): SyntheticDataset {
  const scenarioAsOf = options.scenarioAsOf ?? SCENARIO_AS_OF;
  const asOf = new Date(scenarioAsOf);
  if (!Number.isFinite(asOf.getTime())) {
    throw new Error(`Invalid scenarioAsOf timestamp: ${scenarioAsOf}`);
  }
  const passwordHash = options.passwordHash ?? DEFAULT_TEST_PASSWORD_HASH;

  const roles = buildRoles();
  const facilities = buildFacilities(asOf);
  const { users, userRoles, facilityMemberships } = buildUsersAndMemberships(
    asOf,
    passwordHash,
    roles,
    facilities,
  );
  const medicines = buildMedicines(asOf);
  const { suppliers, supplierMedicines } = buildSuppliersAndCatalogue(medicines);
  const transportPricingProfiles = buildTransportPricingProfiles();
  const routeCache = buildRouteCache(asOf, facilities);

  const operational = buildOperationalData({
    asOf,
    facilities,
    medicines,
    users,
    suppliers,
    supplierMedicines,
    transportPricingProfiles,
  });

  const dataset: SyntheticDataset = {
    scenarioAsOf,
    seedVersion: SEED_VERSION,
    syntheticLabel: SYNTHETIC_LABEL,
    roles,
    facilities,
    users,
    userRoles,
    facilityMemberships,
    medicines,
    suppliers,
    supplierMedicines,
    transportPricingProfiles,
    routeCache,
    ...operational,
  };

  assertDatasetInvariants(dataset);
  return dataset;
}

/**
 * Validates all PostgreSQL CHECK constraints, unique keys, storage compatibility,
 * and chronological ledger-to-batch bucket reconciliation across the entire dataset.
 */
export function assertDatasetInvariants(dataset: SyntheticDataset): void {
  const assert = (condition: boolean, message: string) => {
    if (!condition) throw new Error(`Dataset invariant violated: ${message}`);
  };

  assert(
    dataset.facilities.length === 10,
    `Expected 10 facilities, got ${dataset.facilities.length}`,
  );
  assert(
    dataset.medicines.length === 30,
    `Expected 30 medicines, got ${dataset.medicines.length}`,
  );

  // Unique constraints
  assert(
    new Set(dataset.facilities.map((f) => f.code)).size ===
      dataset.facilities.length,
    "Duplicate facility.code",
  );
  assert(
    new Set(dataset.medicines.map((m) => m.canonicalCode)).size ===
      dataset.medicines.length,
    "Duplicate medicine.canonicalCode",
  );
  assert(
    new Set(dataset.suppliers.map((s) => s.code)).size ===
      dataset.suppliers.length,
    "Duplicate supplier.code",
  );
  assert(
    new Set(dataset.users.map((u) => u.email)).size === dataset.users.length,
    "Duplicate user.email",
  );
  assert(
    new Set(dataset.transfers.map((t) => t.code)).size ===
      dataset.transfers.length,
    "Duplicate transfer.code",
  );

  const facilityMap = new Map(dataset.facilities.map((f) => [f.id, f]));
  const medicineMap = new Map(dataset.medicines.map((m) => [m.id, m]));
  const batchMap = new Map(dataset.medicineBatches.map((b) => [b.id, b]));

  // Facility invariants
  for (const f of dataset.facilities) {
    assert(
      f.latitude === null || (f.latitude >= -90 && f.latitude <= 90),
      `Invalid latitude on ${f.code}`,
    );
    assert(
      f.longitude === null || (f.longitude >= -180 && f.longitude <= 180),
      `Invalid longitude on ${f.code}`,
    );
  }

  // Batch invariants & storage capability alignment
  const batchUniqueKeys = new Set<string>();
  const batchesPerFacility = new Map<string, number>();
  for (const b of dataset.medicineBatches) {
    const uKey = `${b.facilityId}:${b.medicineId}:${b.batchNumber}`;
    assert(!batchUniqueKeys.has(uKey), `Duplicate batch key ${uKey}`);
    batchUniqueKeys.add(uKey);

    assert(b.physicalQuantity >= 0, `Negative physical on ${b.batchNumber}`);
    assert(b.reservedQuantity >= 0, `Negative reserved on ${b.batchNumber}`);
    assert(
      b.quarantinedQuantity >= 0,
      `Negative quarantined on ${b.batchNumber}`,
    );
    assert(b.expiredQuantity >= 0, `Negative expired on ${b.batchNumber}`);
    assert(
      b.reservedQuantity + b.quarantinedQuantity + b.expiredQuantity <=
        b.physicalQuantity,
      `Blocked buckets exceed physical on ${b.batchNumber}`,
    );

    const fac = facilityMap.get(b.facilityId);
    const med = medicineMap.get(b.medicineId);
    assert(Boolean(fac && med), `Missing facility/medicine for ${b.batchNumber}`);
    if (med!.storageRequirements.includes("COLD_CHAIN")) {
      assert(
        fac!.storageCapabilities.includes("COLD_CHAIN"),
        `Cold-chain batch ${b.batchNumber} placed in facility ${fac!.code} lacking COLD_CHAIN capability`,
      );
    }
    batchesPerFacility.set(
      b.facilityId,
      (batchesPerFacility.get(b.facilityId) ?? 0) + 1,
    );
  }

  for (const f of dataset.facilities) {
    assert(
      (batchesPerFacility.get(f.id) ?? 0) >= 2,
      `Facility ${f.code} has fewer than 2 batches`,
    );
  }

  // Chronological ledger reconciliation for EVERY batch
  const ledgerByBatch = new Map<string, typeof dataset.inventoryLedgerEntries>();
  for (const entry of dataset.inventoryLedgerEntries) {
    const batch = batchMap.get(entry.batchId);
    assert(Boolean(batch), `Ledger entry ${entry.id} references unknown batch`);
    assert(
      batch!.facilityId === entry.facilityId &&
        batch!.medicineId === entry.medicineId,
      `Ledger entry ${entry.id} fails ledger_batch_identity check`,
    );
    const list = ledgerByBatch.get(entry.batchId) ?? [];
    list.push(entry);
    ledgerByBatch.set(entry.batchId, list);
  }

  for (const batch of dataset.medicineBatches) {
    const entries = [...(ledgerByBatch.get(batch.id) ?? [])].sort(
      (a, b) => a.createdAt.getTime() - b.createdAt.getTime(),
    );
    assert(entries.length > 0, `Batch ${batch.batchNumber} has no ledger entries`);

    let phys = 0;
    let res = 0;
    let quar = 0;
    let exp = 0;

    for (const e of entries) {
      phys += e.physicalDelta;
      res += e.reservedDelta;
      quar += e.quarantinedDelta;
      exp += e.expiredDelta;
      assert(
        phys >= 0 && res >= 0 && quar >= 0 && exp >= 0,
        `Negative running bucket at ${e.id} on batch ${batch.batchNumber}: (${phys},${res},${quar},${exp})`,
      );
      assert(
        res + quar + exp <= phys,
        `Running subset invariant exceeded at ${e.id} on batch ${batch.batchNumber}: (${phys},${res},${quar},${exp})`,
      );
    }

    assert(
      phys === batch.physicalQuantity &&
        res === batch.reservedQuantity &&
        quar === batch.quarantinedQuantity &&
        exp === batch.expiredQuantity,
      `Final ledger mismatch on ${batch.batchNumber}: ledger=(${phys},${res},${quar},${exp}) vs batch=(${batch.physicalQuantity},${batch.reservedQuantity},${batch.quarantinedQuantity},${batch.expiredQuantity})`,
    );
  }

  // Consumption invariants
  for (const c of dataset.consumptionRecords) {
    assert(c.quantity >= 0, `Negative consumption quantity ${c.id}`);
    assert(
      c.confidence === null || (c.confidence >= 0 && c.confidence <= 1),
      `Invalid confidence ${c.id}`,
    );
  }

  // StockPolicy invariants
  const policyKeys = new Set<string>();
  for (const p of dataset.stockPolicies) {
    const pKey = `${p.facilityId}:${p.medicineId}`;
    assert(!policyKeys.has(pKey), `Duplicate stock policy ${pKey}`);
    policyKeys.add(pKey);
    assert(p.safetyStockQuantity >= 0, `Negative safety stock ${pKey}`);
    assert(
      p.reviewPeriodDays > 0 &&
        p.forecastHorizonDays > 0 &&
        p.donorReviewPeriodDays > 0,
      `Non-positive policy periods ${pKey}`,
    );
    assert(
      p.minRemainingShelfLifeDays === null || p.minRemainingShelfLifeDays >= 0,
      `Invalid minRemainingShelfLifeDays ${pKey}`,
    );
    assert(
      p.deliverySafetyBufferMinutes >= 0,
      `Negative deliverySafetyBufferMinutes ${pKey}`,
    );
    assert(
      p.serviceDependencyScore >= 0 && p.serviceDependencyScore <= 1,
      `Invalid serviceDependencyScore ${pKey}`,
    );
  }

  // PurchaseOrder invariants
  const linesByPo = new Map<string, typeof dataset.purchaseOrderLines>();
  for (const line of dataset.purchaseOrderLines) {
    assert(line.quantityOrdered > 0, `Invalid PO ordered qty ${line.id}`);
    assert(
      line.quantityReceived >= 0 && line.quantityReceived <= line.quantityOrdered,
      `Invalid PO received qty ${line.id}`,
    );
    assert(
      line.unitCostMinor >= 0 && line.packSizeSnapshot > 0,
      `Invalid PO line pricing ${line.id}`,
    );
    const list = linesByPo.get(line.purchaseOrderId) ?? [];
    list.push(line);
    linesByPo.set(line.purchaseOrderId, list);
  }
  for (const po of dataset.purchaseOrders) {
    assert(po.subtotalMinor >= 0, `Negative PO subtotal ${po.id}`);
    assert(
      po.approvedById === null || po.approvedById !== po.createdById,
      `Self-approved PO ${po.id}`,
    );
    const lines = linesByPo.get(po.id) ?? [];
    assert(lines.length > 0, `PO ${po.id} has no lines`);
    const sum = lines.reduce(
      (acc, l) => acc + l.quantityOrdered * l.unitCostMinor,
      0,
    );
    assert(
      sum === po.subtotalMinor,
      `PO ${po.id} subtotal ${po.subtotalMinor} !== line sum ${sum}`,
    );
  }

  // Transfer invariants & reserved-batch reconciliation
  const tlbByTransfer = new Map<string, typeof dataset.transferLineBatches>();
  const reservedByDonorBatch = new Map<string, number>();
  const transferMap = new Map(dataset.transfers.map((t) => [t.id, t]));

  for (const tlb of dataset.transferLineBatches) {
    assert(tlb.allocatedQuantity > 0, `Invalid allocatedQuantity ${tlb.id}`);
    assert(
      tlb.dispatchedQuantity >= 0 &&
        tlb.dispatchedQuantity <= tlb.allocatedQuantity,
      `Invalid dispatchedQuantity ${tlb.id}`,
    );
    assert(
      tlb.receivedGoodQuantity >= 0 &&
        tlb.receivedDamagedQuantity >= 0 &&
        tlb.discrepancyQuantity >= 0 &&
        tlb.receivedGoodQuantity +
          tlb.receivedDamagedQuantity +
          tlb.discrepancyQuantity <=
          tlb.dispatchedQuantity,
      `Invalid receipt accounting ${tlb.id}`,
    );
    const list = tlbByTransfer.get(tlb.transferId) ?? [];
    list.push(tlb);
    tlbByTransfer.set(tlb.transferId, list);

    const trf = transferMap.get(tlb.transferId)!;
    if (trf.status === "RESERVED") {
      reservedByDonorBatch.set(
        tlb.donorBatchId,
        (reservedByDonorBatch.get(tlb.donorBatchId) ?? 0) +
          tlb.allocatedQuantity,
      );
    }
  }

  for (const trf of dataset.transfers) {
    assert(
      trf.donorFacilityId !== trf.recipientFacilityId,
      `Self-transfer ${trf.code}`,
    );
    assert(trf.proposedQuantity > 0, `Non-positive proposed ${trf.code}`);
    assert(
      trf.approvedQuantity === null ||
        (trf.approvedQuantity >= 1 &&
          trf.approvedQuantity <= trf.proposedQuantity),
      `Invalid approvedQuantity ${trf.code}`,
    );
    assert(
      trf.dispatchedQuantity === null ||
        (trf.approvedQuantity !== null &&
          trf.dispatchedQuantity >= 0 &&
          trf.dispatchedQuantity <= trf.approvedQuantity),
      `Invalid dispatchedQuantity ${trf.code}`,
    );
    assert(
      trf.receivedQuantity >= 0 &&
        trf.receivedQuantity <= (trf.dispatchedQuantity ?? 0),
      `Invalid receivedQuantity ${trf.code}`,
    );
    assert(
      trf.approvedById === null || trf.approvedById !== trf.requestedById,
      `Self-approved transfer ${trf.code}`,
    );
  }

  for (const batch of dataset.medicineBatches) {
    const activeReserved = reservedByDonorBatch.get(batch.id) ?? 0;
    assert(
      batch.reservedQuantity === activeReserved,
      `Batch ${batch.batchNumber} reserved=${batch.reservedQuantity} !== active RESERVED transfer allocations=${activeReserved}`,
    );
  }

  // RouteCache & TransportPricingProfile invariants
  for (const r of dataset.routeCache) {
    const orig = facilityMap.get(r.originFacilityId)!;
    const dest = facilityMap.get(r.destinationFacilityId)!;
    const straightMeters =
      haversineDistanceKm(
        orig.latitude!,
        orig.longitude!,
        dest.latitude!,
        dest.longitude!,
      ) * 1000;
    assert(
      r.distanceMeters >= straightMeters,
      `RouteCache ${r.id} road distance < Haversine distance`,
    );
    assert(r.durationSeconds >= 0, `Negative durationSeconds ${r.id}`);
  }
  for (const p of dataset.transportPricingProfiles) {
    assert(
      p.fixedVehicleMinor >= 0 &&
        p.ratePerKmMinor >= 0 &&
        p.handlingCostMinor >= 0 &&
        p.specialHandlingMinor >= 0 &&
        p.coldChainCostMinor >= 0 &&
        p.maxUnitsPerTrip > 0 &&
        (p.maxColdChainTransitMinutes === null ||
          p.maxColdChainTransitMinutes > 0),
      `Invalid transport profile ${p.name}`,
    );
  }
}
