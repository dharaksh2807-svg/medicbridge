/**
 * MediBridge — Phase 4F: Pure Scenario Transformers.
 *
 * Applies any of the 7 what-if scenarios exclusively to an already-cloned
 * hypothetical `SimulationWorldSnapshot`. Never mutates production state.
 */

import {
  addDaysToIsoTimestamp,
  cloneSimulationSnapshot,
  computeBatchUsableQuantity,
  makeRouteKey,
  resolveAsOfFacilityDate,
  roundTo,
} from "./state-isolation";
import type {
  AppliedScenarioMutation,
  BatchQuarantinedScenario,
  DemandIncreaseScenario,
  DonorFacilityUnavailableScenario,
  EmergencyConsumptionIncreaseScenario,
  SimulationScenarioInput,
  SimulationWorldSnapshot,
  SupplierDeliveryDelayScenario,
  TransferPartialReceiptScenario,
  TransportRouteUnavailableScenario,
} from "./types";

export interface ScenarioApplicationResult {
  snapshot: SimulationWorldSnapshot;
  appliedMutations: AppliedScenarioMutation[];
  assumptions: string[];
}

function uniqueSorted(values: Iterable<string>): string[] {
  return Array.from(new Set(values)).sort();
}

function applyDemandIncrease(
  snapshot: SimulationWorldSnapshot,
  scenario: DemandIncreaseScenario,
): { mutation: AppliedScenarioMutation; assumption: string } {
  const multiplier = scenario.multiplier ?? 1.5;
  if (!Number.isFinite(multiplier) || multiplier < 0) {
    throw new Error(
      `DEMAND_INCREASE multiplier must be a finite non-negative number, received: ${multiplier}`,
    );
  }

  const facilityFilter = scenario.facilityIds
    ? new Set(scenario.facilityIds)
    : null;
  const medicineFilter = scenario.medicineIds
    ? new Set(scenario.medicineIds)
    : null;

  const affectedFacilities = new Set<string>();
  const affectedMedicines = new Set<string>();

  for (const series of snapshot.demandSeries) {
    if (facilityFilter && !facilityFilter.has(series.facilityId)) continue;
    if (medicineFilter && !medicineFilter.has(series.medicineId)) continue;

    affectedFacilities.add(series.facilityId);
    affectedMedicines.add(series.medicineId);

    series.consumptionHistory = series.consumptionHistory.map((obs) => {
      if (obs.quantityConsumed === null) {
        return { ...obs };
      }
      return {
        ...obs,
        quantityConsumed: roundTo(obs.quantityConsumed * multiplier, 4),
        provenance: "SIMULATED",
      };
    });
  }

  const pctDelta = roundTo((multiplier - 1) * 100, 1);
  return {
    mutation: {
      scenarioType: "DEMAND_INCREASE",
      summary:
        scenario.label ??
        `Scaled daily demand by ${multiplier}x (${pctDelta >= 0 ? "+" : ""}${pctDelta}%) across ${affectedFacilities.size} facility(ies) and ${affectedMedicines.size} medicine(s).`,
      affectedEntities: {
        facilityIds: uniqueSorted(affectedFacilities),
        medicineIds: uniqueSorted(affectedMedicines),
        batchIds: [],
        referenceIds: [],
        routeKeys: [],
      },
    },
    assumption: `SIMULATED: Historical daily consumption observations were scaled by ${multiplier}x while preserving missing-observation gaps (nulls remain null).`,
  };
}

function applySupplierDeliveryDelay(
  snapshot: SimulationWorldSnapshot,
  scenario: SupplierDeliveryDelayScenario,
): { mutation: AppliedScenarioMutation; assumption: string } {
  if (!Number.isFinite(scenario.delayDays) || scenario.delayDays <= 0) {
    throw new Error(
      `SUPPLIER_DELIVERY_DELAY delayDays must be a finite positive number, received: ${scenario.delayDays}`,
    );
  }

  const refFilter = scenario.referenceIds
    ? new Set(scenario.referenceIds)
    : null;
  const supplierFilter = scenario.supplierIds
    ? new Set(scenario.supplierIds)
    : null;
  const facilityFilter = scenario.facilityIds
    ? new Set(scenario.facilityIds)
    : null;
  const medicineFilter = scenario.medicineIds
    ? new Set(scenario.medicineIds)
    : null;

  const affectedFacilities = new Set<string>();
  const affectedMedicines = new Set<string>();
  const affectedRefs = new Set<string>();

  for (const inbound of snapshot.inboundSupplies) {
    if (inbound.sourceType !== "PURCHASE_ORDER") continue;
    if (refFilter && !refFilter.has(inbound.referenceId)) continue;
    if (
      supplierFilter &&
      (!inbound.supplierId || !supplierFilter.has(inbound.supplierId))
    ) {
      continue;
    }
    if (facilityFilter && !facilityFilter.has(inbound.facilityId)) continue;
    if (medicineFilter && !medicineFilter.has(inbound.medicineId)) continue;

    if (!inbound.originalExpectedArrivalAt) {
      inbound.originalExpectedArrivalAt = inbound.expectedArrivalAt;
    }
    inbound.expectedArrivalAt = addDaysToIsoTimestamp(
      inbound.expectedArrivalAt,
      scenario.delayDays,
    );
    inbound.provenance = "SIMULATED";

    affectedFacilities.add(inbound.facilityId);
    affectedMedicines.add(inbound.medicineId);
    affectedRefs.add(inbound.referenceId);
  }

  // Also extend supplier lead time for matching suppliers when recalculating procurement
  for (const sm of snapshot.supplierMedicines) {
    if (supplierFilter && !supplierFilter.has(sm.supplierId)) continue;
    if (medicineFilter && !medicineFilter.has(sm.medicineId)) continue;
    if (refFilter && affectedMedicines.size > 0 && !affectedMedicines.has(sm.medicineId)) {
      continue;
    }
    sm.leadTimeDays = sm.leadTimeDays + Math.ceil(scenario.delayDays);
  }

  return {
    mutation: {
      scenarioType: "SUPPLIER_DELIVERY_DELAY",
      summary:
        scenario.label ??
        `Delayed ${affectedRefs.size} supplier delivery(ies) by ${scenario.delayDays} day(s).`,
      affectedEntities: {
        facilityIds: uniqueSorted(affectedFacilities),
        medicineIds: uniqueSorted(affectedMedicines),
        batchIds: [],
        referenceIds: uniqueSorted(affectedRefs),
        routeKeys: [],
      },
    },
    assumption: `SIMULATED: Matching confirmed PURCHASE_ORDER arrivals were shifted by +${scenario.delayDays} day(s) and matching supplier lead times increased accordingly; unreceived stock remains excluded from on-hand inventory.`,
  };
}

function applyDonorFacilityUnavailable(
  snapshot: SimulationWorldSnapshot,
  scenario: DonorFacilityUnavailableScenario,
): { mutation: AppliedScenarioMutation; assumption: string } {
  if (scenario.donorFacilityIds.length === 0) {
    throw new Error(
      "DONOR_FACILITY_UNAVAILABLE requires at least one donorFacilityId.",
    );
  }

  const unavailableIds = new Set(scenario.donorFacilityIds);
  const cancelTransfers = scenario.cancelUnreceivedTransfers ?? true;

  const affectedFacilities = new Set<string>();
  const affectedMedicines = new Set<string>();
  const affectedRefs = new Set<string>();

  for (const facility of snapshot.facilities) {
    if (unavailableIds.has(facility.id)) {
      facility.isAvailable = false;
      facility.status = "INACTIVE";
      affectedFacilities.add(facility.id);
    }
  }

  if (cancelTransfers) {
    for (const inbound of snapshot.inboundSupplies) {
      if (
        inbound.sourceType === "TRANSFER" &&
        inbound.donorFacilityId &&
        unavailableIds.has(inbound.donorFacilityId)
      ) {
        inbound.isConfirmed = false;
        inbound.status = "CANCELLED_SIMULATED";
        inbound.provenance = "SIMULATED";
        affectedFacilities.add(inbound.facilityId);
        affectedMedicines.add(inbound.medicineId);
        affectedRefs.add(inbound.referenceId);
      }
    }
  }

  return {
    mutation: {
      scenarioType: "DONOR_FACILITY_UNAVAILABLE",
      summary:
        scenario.label ??
        `Marked ${unavailableIds.size} donor facility(ies) unavailable${cancelTransfers ? ` and excluded ${affectedRefs.size} unreceived transfer(s)` : ""}.`,
      affectedEntities: {
        facilityIds: uniqueSorted(affectedFacilities),
        medicineIds: uniqueSorted(affectedMedicines),
        batchIds: [],
        referenceIds: uniqueSorted(affectedRefs),
        routeKeys: [],
      },
    },
    assumption: `SIMULATED: Specified donor facility(ies) are marked INACTIVE/unavailable in the isolated snapshot${cancelTransfers ? " and their unreceived inbound transfers are excluded from confirmed supply" : ""}.`,
  };
}

function applyBatchQuarantined(
  snapshot: SimulationWorldSnapshot,
  scenario: BatchQuarantinedScenario,
): { mutation: AppliedScenarioMutation; assumption: string } {
  if (scenario.batchIds.length === 0) {
    throw new Error("BATCH_QUARANTINED requires at least one batchId.");
  }
  if (
    scenario.quarantineQuantity !== undefined &&
    (!Number.isSafeInteger(scenario.quarantineQuantity) ||
      scenario.quarantineQuantity < 0)
  ) {
    throw new Error(
      `BATCH_QUARANTINED quarantineQuantity must be a non-negative integer, received: ${scenario.quarantineQuantity}`,
    );
  }

  const asOfDate = resolveAsOfFacilityDate(
    snapshot.asOf,
    snapshot.asOfFacilityDate,
  );
  const targetBatchIds = new Set(scenario.batchIds);

  const affectedFacilities = new Set<string>();
  const affectedMedicines = new Set<string>();
  const affectedBatches = new Set<string>();

  for (const batch of snapshot.batches) {
    if (!targetBatchIds.has(batch.id)) continue;

    const currentUsable = computeBatchUsableQuantity(batch, asOfDate);

    if (scenario.quarantineQuantity === undefined) {
      // Full quarantine of remaining usable stock + quality status update
      batch.quarantinedQuantity += currentUsable;
      batch.qualityStatus = "QUARANTINED";
    } else {
      const toQuarantine = Math.min(currentUsable, scenario.quarantineQuantity);
      batch.quarantinedQuantity += toQuarantine;
      if (toQuarantine === currentUsable && currentUsable > 0) {
        batch.qualityStatus = "QUARANTINED";
      }
    }

    batch.usableAvailableQuantity = computeBatchUsableQuantity(batch, asOfDate);
    affectedFacilities.add(batch.facilityId);
    affectedMedicines.add(batch.medicineId);
    affectedBatches.add(batch.id);
  }

  return {
    mutation: {
      scenarioType: "BATCH_QUARANTINED",
      summary:
        scenario.label ??
        `Quarantined ${affectedBatches.size} batch(es)${scenario.quarantineQuantity !== undefined ? ` (up to ${scenario.quarantineQuantity} units each)` : " (full usable stock)"}.`,
      affectedEntities: {
        facilityIds: uniqueSorted(affectedFacilities),
        medicineIds: uniqueSorted(affectedMedicines),
        batchIds: uniqueSorted(affectedBatches),
        referenceIds: [],
        routeKeys: [],
      },
    },
    assumption: `SIMULATED: Quarantined stock is moved into the disjoint quarantinedQuantity bucket (keeping physicalQuantity intact) and excluded from usable stock, FEFO allocation, and donor eligibility.`,
  };
}

function applyTransportRouteUnavailable(
  snapshot: SimulationWorldSnapshot,
  scenario: TransportRouteUnavailableScenario,
): { mutation: AppliedScenarioMutation; assumption: string } {
  if (scenario.routes.length === 0) {
    throw new Error(
      "TRANSPORT_ROUTE_UNAVAILABLE requires at least one route pair.",
    );
  }

  const blockedKeys = new Set<string>();
  for (const r of scenario.routes) {
    blockedKeys.add(makeRouteKey(r.originFacilityId, r.destinationFacilityId));
    if (r.bidirectional ?? true) {
      blockedKeys.add(
        makeRouteKey(r.destinationFacilityId, r.originFacilityId),
      );
    }
  }

  const affectedFacilities = new Set<string>();
  const affectedMedicines = new Set<string>();
  const affectedRefs = new Set<string>();
  const affectedRouteKeys = new Set<string>();

  const existingKeys = new Set<string>();
  for (const route of snapshot.routes) {
    const key = makeRouteKey(
      route.originFacilityId,
      route.destinationFacilityId,
    );
    existingKeys.add(key);
    if (blockedKeys.has(key)) {
      route.source = "UNAVAILABLE";
      route.roadDistanceKm = null;
      route.travelDurationMinutes = null;
      affectedRouteKeys.add(key);
      affectedFacilities.add(route.originFacilityId);
      affectedFacilities.add(route.destinationFacilityId);
    }
  }

  // Ensure any specified route not already present is explicitly recorded as UNAVAILABLE
  for (const r of scenario.routes) {
    const pairs: Array<[string, string]> = [
      [r.originFacilityId, r.destinationFacilityId],
    ];
    if (r.bidirectional ?? true) {
      pairs.push([r.destinationFacilityId, r.originFacilityId]);
    }
    for (const [origin, dest] of pairs) {
      const key = makeRouteKey(origin, dest);
      if (!existingKeys.has(key)) {
        snapshot.routes.push({
          originFacilityId: origin,
          destinationFacilityId: dest,
          straightLineDistanceKm: null,
          roadDistanceKm: null,
          travelDurationMinutes: null,
          source: "UNAVAILABLE",
          retrievedAt: snapshot.asOf,
        });
        existingKeys.add(key);
        affectedRouteKeys.add(key);
        affectedFacilities.add(origin);
        affectedFacilities.add(dest);
      }
    }
  }

  if (scenario.haltActiveTransfersOnRoute) {
    for (const inbound of snapshot.inboundSupplies) {
      if (inbound.sourceType !== "TRANSFER" || !inbound.donorFacilityId) {
        continue;
      }
      const key = makeRouteKey(inbound.donorFacilityId, inbound.facilityId);
      if (blockedKeys.has(key)) {
        inbound.isConfirmed = false;
        inbound.status = "ROUTE_DISRUPTED_SIMULATED";
        inbound.provenance = "SIMULATED";
        affectedRefs.add(inbound.referenceId);
        affectedMedicines.add(inbound.medicineId);
      }
    }
  }

  return {
    mutation: {
      scenarioType: "TRANSPORT_ROUTE_UNAVAILABLE",
      summary:
        scenario.label ??
        `Disabled ${affectedRouteKeys.size} directed transport route(s).`,
      affectedEntities: {
        facilityIds: uniqueSorted(affectedFacilities),
        medicineIds: uniqueSorted(affectedMedicines),
        batchIds: [],
        referenceIds: uniqueSorted(affectedRefs),
        routeKeys: uniqueSorted(affectedRouteKeys),
      },
    },
    assumption:
      "SIMULATED: Disrupted routes are marked source='UNAVAILABLE' with null road distance and duration; straight-line Haversine distance is never substituted as road distance.",
  };
}

function applyEmergencyConsumptionIncrease(
  snapshot: SimulationWorldSnapshot,
  scenario: EmergencyConsumptionIncreaseScenario,
): { mutation: AppliedScenarioMutation; assumption: string } {
  const multiplier = scenario.multiplier ?? 2.0;
  const additionalDailyUnits = scenario.additionalDailyUnits ?? 0;

  if (!Number.isFinite(multiplier) || multiplier < 0) {
    throw new Error(
      `EMERGENCY_CONSUMPTION_INCREASE multiplier must be finite and non-negative, received: ${multiplier}`,
    );
  }
  if (!Number.isFinite(additionalDailyUnits) || additionalDailyUnits < 0) {
    throw new Error(
      `EMERGENCY_CONSUMPTION_INCREASE additionalDailyUnits must be finite and non-negative, received: ${additionalDailyUnits}`,
    );
  }

  const targetCriticalities = new Set(
    scenario.targetCriticalities ?? ["CRITICAL"],
  );
  const explicitMedicineIds = scenario.medicineIds
    ? new Set(scenario.medicineIds)
    : null;
  const facilityFilter = scenario.facilityIds
    ? new Set(scenario.facilityIds)
    : null;

  const emergencyMedicineIds = new Set<string>();
  for (const med of snapshot.medicines) {
    if (explicitMedicineIds) {
      if (explicitMedicineIds.has(med.id)) {
        emergencyMedicineIds.add(med.id);
      }
    } else if (
      med.isEmergencyMedicine === true ||
      targetCriticalities.has(med.criticality)
    ) {
      emergencyMedicineIds.add(med.id);
    }
  }

  const affectedFacilities = new Set<string>();
  const affectedMedicines = new Set<string>();

  for (const series of snapshot.demandSeries) {
    if (!emergencyMedicineIds.has(series.medicineId)) continue;
    if (facilityFilter && !facilityFilter.has(series.facilityId)) continue;

    affectedFacilities.add(series.facilityId);
    affectedMedicines.add(series.medicineId);

    series.consumptionHistory = series.consumptionHistory.map((obs) => {
      if (obs.quantityConsumed === null) {
        return { ...obs };
      }
      return {
        ...obs,
        quantityConsumed: roundTo(
          obs.quantityConsumed * multiplier + additionalDailyUnits,
          4,
        ),
        provenance: "SIMULATED",
      };
    });
  }

  return {
    mutation: {
      scenarioType: "EMERGENCY_CONSUMPTION_INCREASE",
      summary:
        scenario.label ??
        `Applied emergency consumption surge (${multiplier}x${additionalDailyUnits > 0 ? ` + ${additionalDailyUnits}/day` : ""}) to ${affectedMedicines.size} emergency medicine(s) across ${affectedFacilities.size} facility(ies).`,
      affectedEntities: {
        facilityIds: uniqueSorted(affectedFacilities),
        medicineIds: uniqueSorted(affectedMedicines),
        batchIds: [],
        referenceIds: [],
        routeKeys: [],
      },
    },
    assumption: `SIMULATED: Emergency consumption surge applied only to configured emergency/critical medicines (${Array.from(targetCriticalities).join(", ")}) without inferring clinical criticality via AI.`,
  };
}

function applyTransferPartialReceipt(
  snapshot: SimulationWorldSnapshot,
  scenario: TransferPartialReceiptScenario,
): { mutation: AppliedScenarioMutation; assumption: string } {
  const transfer = snapshot.inboundSupplies.find(
    (s) =>
      s.sourceType === "TRANSFER" &&
      s.referenceId === scenario.transferReferenceId,
  );
  if (!transfer) {
    throw new Error(
      `TRANSFER_PARTIAL_RECEIPT could not find transfer with referenceId="${scenario.transferReferenceId}".`,
    );
  }

  const originalQuantity = transfer.quantity;
  let newQuantity: number;

  if (scenario.receivedGoodQuantity !== undefined) {
    if (
      !Number.isSafeInteger(scenario.receivedGoodQuantity) ||
      scenario.receivedGoodQuantity < 0 ||
      scenario.receivedGoodQuantity > originalQuantity
    ) {
      throw new Error(
        `receivedGoodQuantity (${scenario.receivedGoodQuantity}) must be an integer between 0 and original transfer quantity (${originalQuantity}).`,
      );
    }
    newQuantity = scenario.receivedGoodQuantity;
  } else if (scenario.receivedRatio !== undefined) {
    if (
      !Number.isFinite(scenario.receivedRatio) ||
      scenario.receivedRatio < 0 ||
      scenario.receivedRatio > 1
    ) {
      throw new Error(
        `receivedRatio (${scenario.receivedRatio}) must be in [0, 1].`,
      );
    }
    newQuantity = Math.floor(originalQuantity * scenario.receivedRatio);
  } else {
    throw new Error(
      "TRANSFER_PARTIAL_RECEIPT requires either receivedGoodQuantity or receivedRatio.",
    );
  }

  const shortfall = originalQuantity - newQuantity;
  transfer.quantity = newQuantity;
  transfer.status = "PARTIALLY_RECEIVED_SIMULATED";
  transfer.provenance = "SIMULATED";

  return {
    mutation: {
      scenarioType: "TRANSFER_PARTIAL_RECEIPT",
      summary:
        scenario.label ??
        `Reduced transfer ${transfer.referenceId} from ${originalQuantity} to ${newQuantity} usable units (shortfall/damaged: ${shortfall}).`,
      affectedEntities: {
        facilityIds: uniqueSorted(
          [transfer.facilityId, transfer.donorFacilityId].filter(
            (id): id is string => Boolean(id),
          ),
        ),
        medicineIds: [transfer.medicineId],
        batchIds: [],
        referenceIds: [transfer.referenceId],
        routeKeys: [],
      },
    },
    assumption: `SIMULATED: Partial receipt credits only ${newQuantity} usable units on expected arrival; ${shortfall} missing/damaged units are excluded from usable projected stock.`,
  };
}

/**
 * Deep-clones the baseline snapshot and applies all scenarios in order.
 * Guaranteed not to mutate `baselineSnapshot`.
 */
export function applyScenariosToSnapshot(
  baselineSnapshot: SimulationWorldSnapshot,
  scenarios: readonly SimulationScenarioInput[],
): ScenarioApplicationResult {
  const cloned = cloneSimulationSnapshot(baselineSnapshot);
  const appliedMutations: AppliedScenarioMutation[] = [];
  const assumptions: string[] = [];

  for (const scenario of scenarios) {
    let outcome: { mutation: AppliedScenarioMutation; assumption: string };
    switch (scenario.type) {
      case "DEMAND_INCREASE":
        outcome = applyDemandIncrease(cloned, scenario);
        break;
      case "SUPPLIER_DELIVERY_DELAY":
        outcome = applySupplierDeliveryDelay(cloned, scenario);
        break;
      case "DONOR_FACILITY_UNAVAILABLE":
        outcome = applyDonorFacilityUnavailable(cloned, scenario);
        break;
      case "BATCH_QUARANTINED":
        outcome = applyBatchQuarantined(cloned, scenario);
        break;
      case "TRANSPORT_ROUTE_UNAVAILABLE":
        outcome = applyTransportRouteUnavailable(cloned, scenario);
        break;
      case "EMERGENCY_CONSUMPTION_INCREASE":
        outcome = applyEmergencyConsumptionIncrease(cloned, scenario);
        break;
      case "TRANSFER_PARTIAL_RECEIPT":
        outcome = applyTransferPartialReceipt(cloned, scenario);
        break;
    }
    appliedMutations.push(outcome.mutation);
    assumptions.push(outcome.assumption);
  }

  return {
    snapshot: cloned,
    appliedMutations,
    assumptions,
  };
}
