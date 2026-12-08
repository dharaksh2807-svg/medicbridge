/**
 * MediBridge — Phase 3C: Transportation Cost Intelligence
 * Cost breakdown builder and CostEstimateDTO mapper.
 */

import type { CostEstimateDTO } from "@/contracts/dto";
import { formatMinorUnits, roundDecimal } from "./money";
import type {
  AdditionalChargesResult,
  ColdChainCostResult,
  CostBreakdown,
  CostBreakdownItem,
  CostDataQualityIndicator,
  CurrencyCode,
  DistanceCostResult,
  FixedTripChargesResult,
  SpecialHandlingCostResult,
  UnitCostResult,
} from "./types";

function computeSharePercent(
  amountMinor: number | null,
  totalCostMinor: number | null,
): number | null {
  if (amountMinor === null || totalCostMinor === null) {
    return null;
  }
  if (totalCostMinor === 0) {
    return amountMinor === 0 ? 0 : null;
  }
  return roundDecimal((amountMinor / totalCostMinor) * 100, 2);
}

/**
 * Build a complete itemized breakdown of all transportation cost components.
 */
export function buildCostBreakdown(params: {
  currency: CurrencyCode | null;
  minorUnitDecimals: number;
  fixedTripCharges: FixedTripChargesResult;
  distanceCost: DistanceCostResult;
  specialHandling: SpecialHandlingCostResult;
  coldChain: ColdChainCostResult;
  additionalCharges: AdditionalChargesResult;
  totalCostMinor: number | null;
}): CostBreakdown {
  const {
    currency,
    minorUnitDecimals,
    fixedTripCharges,
    distanceCost,
    specialHandling,
    coldChain,
    additionalCharges,
    totalCostMinor,
  } = params;

  const items: CostBreakdownItem[] = [
    {
      key: "FIXED_VEHICLE",
      label: "Fixed Vehicle Charge",
      amountMinor: fixedTripCharges.fixedVehicleMinor,
      sharePercent: computeSharePercent(
        fixedTripCharges.fixedVehicleMinor,
        totalCostMinor,
      ),
      applied: fixedTripCharges.fixedVehicleMinor !== null,
      provenance: fixedTripCharges.provenance,
    },
    {
      key: "DISTANCE",
      label: "Distance-Based Charge",
      amountMinor: distanceCost.amountMinor,
      sharePercent: computeSharePercent(distanceCost.amountMinor, totalCostMinor),
      applied: distanceCost.amountMinor !== null,
      provenance: distanceCost.provenance,
      notes:
        distanceCost.roadDistanceKm !== null &&
        distanceCost.ratePerKmMinor !== null
          ? `${distanceCost.roadDistanceKm} km @ ${distanceCost.ratePerKmMinor} minor/km`
          : undefined,
    },
    {
      key: "HANDLING",
      label: "Base Handling Charge",
      amountMinor: fixedTripCharges.handlingCostMinor,
      sharePercent: computeSharePercent(
        fixedTripCharges.handlingCostMinor,
        totalCostMinor,
      ),
      applied: fixedTripCharges.handlingCostMinor !== null,
      provenance: fixedTripCharges.provenance,
    },
    {
      key: "SPECIAL_HANDLING",
      label: "Special Handling Charge",
      amountMinor: specialHandling.amountMinor,
      sharePercent: computeSharePercent(
        specialHandling.amountMinor,
        totalCostMinor,
      ),
      applied: specialHandling.applied,
      provenance: specialHandling.provenance,
      notes: specialHandling.required
        ? undefined
        : "Not required for this shipment",
    },
    {
      key: "COLD_CHAIN",
      label: "Cold-Chain Charge",
      amountMinor: coldChain.amountMinor,
      sharePercent: computeSharePercent(coldChain.amountMinor, totalCostMinor),
      applied: coldChain.applied,
      provenance: coldChain.provenance,
      notes: coldChain.required
        ? coldChain.derivedFromStorageRequirement
          ? `Derived from storage requirement (${coldChain.storageRequirement})`
          : undefined
        : "Not required for this shipment",
    },
    {
      key: "ADDITIONAL",
      label: "Additional Charges",
      amountMinor: additionalCharges.totalMinor,
      sharePercent: computeSharePercent(
        additionalCharges.totalMinor,
        totalCostMinor,
      ),
      applied:
        additionalCharges.totalMinor !== null &&
        additionalCharges.items.length > 0,
      provenance:
        additionalCharges.items.length > 0
          ? additionalCharges.items[0].provenance
          : fixedTripCharges.provenance,
      notes:
        additionalCharges.items.length > 0
          ? `${additionalCharges.items.length} itemized charge(s)`
          : "None",
    },
  ];

  return {
    currency,
    minorUnitDecimals,
    items,
    totalCostMinor,
    formattedTotalCost:
      totalCostMinor !== null && currency
        ? formatMinorUnits(totalCostMinor, currency, minorUnitDecimals)
        : null,
  };
}

/**
 * Map internal evaluation fields to the API contract `CostEstimateDTO`
 * defined in `src/contracts/dto.ts`.
 * Note: `CostEstimateDTO` does not have a dedicated `additionalChargesMinor` field,
 * so `totalCostMinor` reflects the full total including additional charges, while
 * `specialHandlingMinor` and individual base fields remain exact.
 */
export function toCostEstimateDTO(params: {
  currency: CurrencyCode | null;
  fixedTripCharges: FixedTripChargesResult;
  distanceCost: DistanceCostResult;
  specialHandling: SpecialHandlingCostResult;
  coldChain: ColdChainCostResult;
  totalEstimatedCostMinor: number | null;
  unitCost: UnitCostResult;
  dataQuality: CostDataQualityIndicator;
}): CostEstimateDTO {
  return {
    currency: params.currency ?? "UNKNOWN",
    fixedVehicleMinor: params.fixedTripCharges.fixedVehicleMinor ?? 0,
    distanceCostMinor: params.distanceCost.amountMinor ?? 0,
    handlingCostMinor: params.fixedTripCharges.handlingCostMinor ?? 0,
    specialHandlingMinor: params.specialHandling.amountMinor ?? 0,
    coldChainCostMinor: params.coldChain.amountMinor ?? 0,
    totalCostMinor: params.totalEstimatedCostMinor,
    costPerUnitMinor: params.unitCost.costPerUnitMinor,
    source: params.dataQuality.dtoSource,
  };
}
