/**
 * MediBridge — Phase 3C: Transportation Cost Intelligence
 * Pure component calculators:
 * 1. Distance-based cost
 * 2. Fixed trip charges
 * 3. Special handling
 * 4. Cold-chain cost
 * 5. Additional charges
 * 6. Cost per unit
 */

import {
  formatMinorUnits,
  isFiniteNumber,
  isSafeIntegerMinorUnit,
  roundDecimal,
  roundToMinorUnit,
} from "./money";
import type {
  AdditionalChargeInput,
  AdditionalChargesResult,
  ColdChainCostResult,
  CostDataProvenance,
  CurrencyCode,
  DistanceCostResult,
  FixedTripChargesResult,
  SpecialHandlingCostResult,
  StorageRequirement,
  TransportPricingProfileInput,
  UnitCostResult,
} from "./types";

/**
 * 1. Distance-based cost: `round(roadDistanceKm * ratePerKmMinor)` in integer minor units.
 */
export function calculateDistanceCost(params: {
  roadDistanceKm: number | null | undefined;
  ratePerKmMinor: number | null;
  provenance: CostDataProvenance;
}): DistanceCostResult {
  const validDistance =
    isFiniteNumber(params.roadDistanceKm) && params.roadDistanceKm >= 0
      ? params.roadDistanceKm
      : null;
  const validRate =
    isSafeIntegerMinorUnit(params.ratePerKmMinor) && params.ratePerKmMinor >= 0
      ? params.ratePerKmMinor
      : null;

  if (validDistance === null || validRate === null) {
    return {
      roadDistanceKm: validDistance,
      ratePerKmMinor: validRate,
      amountMinor: null,
      exactAmountMinor: null,
      provenance: params.provenance,
    };
  }

  const exact = validDistance * validRate;
  return {
    roadDistanceKm: validDistance,
    ratePerKmMinor: validRate,
    amountMinor:
      Number.isFinite(exact) && Number.isSafeInteger(Math.round(exact))
        ? roundToMinorUnit(exact)
        : null,
    exactAmountMinor:
      Number.isFinite(exact) && Math.abs(exact) <= Number.MAX_SAFE_INTEGER
        ? exact
        : null,
    provenance: params.provenance,
  };
}

/**
 * 2. Fixed trip charges: fixed vehicle fee + base handling cost,
 * plus single-trip vehicle capacity metadata (`CAPPED_BY_VEHICLE_CAPACITY`).
 */
export function calculateFixedTripCharges(params: {
  fixedVehicleMinor: number | null;
  handlingCostMinor: number | null;
  deliveredQuantity: number | null | undefined;
  maxUnitsPerTrip: number | null | undefined;
  provenance: CostDataProvenance;
}): FixedTripChargesResult {
  const validFixed =
    isSafeIntegerMinorUnit(params.fixedVehicleMinor) &&
    params.fixedVehicleMinor >= 0
      ? params.fixedVehicleMinor
      : null;
  const validHandling =
    isSafeIntegerMinorUnit(params.handlingCostMinor) &&
    params.handlingCostMinor >= 0
      ? params.handlingCostMinor
      : null;
  const validQty =
    isFiniteNumber(params.deliveredQuantity) && params.deliveredQuantity >= 0
      ? params.deliveredQuantity
      : null;
  const validCapacity =
    isFiniteNumber(params.maxUnitsPerTrip) &&
    Number.isInteger(params.maxUnitsPerTrip) &&
    params.maxUnitsPerTrip > 0
      ? params.maxUnitsPerTrip
      : null;

  let tripsRequired: number | null = null;
  let effectiveUnitsPerTrip: number | null = null;
  let cappedByVehicleCapacity = false;

  if (validQty !== null && validCapacity !== null) {
    if (validQty === 0) {
      tripsRequired = 1;
      effectiveUnitsPerTrip = 0;
    } else {
      tripsRequired = Math.ceil(validQty / validCapacity);
      cappedByVehicleCapacity = validQty > validCapacity;
      effectiveUnitsPerTrip = Math.min(validQty, validCapacity);
    }
  } else if (validQty !== null) {
    effectiveUnitsPerTrip = validQty;
  }

  const subtotalMinor =
    validFixed !== null && validHandling !== null
      ? validFixed + validHandling
      : null;

  return {
    fixedVehicleMinor: validFixed,
    handlingCostMinor: validHandling,
    subtotalMinor,
    tripsRequired,
    effectiveUnitsPerTrip,
    cappedByVehicleCapacity,
    provenance: params.provenance,
  };
}

/**
 * 3. Special handling cost: applied strictly when `requiresSpecialHandling` is true;
 * deterministically zeroed when not required.
 */
export function calculateSpecialHandlingCost(params: {
  required: boolean;
  rateMinor: number | null;
  provenance: CostDataProvenance;
}): SpecialHandlingCostResult {
  if (!params.required) {
    return {
      required: false,
      applied: false,
      rateMinor: params.rateMinor,
      amountMinor: 0,
      provenance: params.provenance,
    };
  }

  const validRate =
    isSafeIntegerMinorUnit(params.rateMinor) && params.rateMinor >= 0
      ? params.rateMinor
      : null;

  return {
    required: true,
    applied: validRate !== null,
    rateMinor: validRate,
    amountMinor: validRate,
    provenance: params.provenance,
  };
}

/**
 * 4. Cold-chain cost: derived from cold-chain requirement & vehicle capability.
 * Zeroed when not required; null when required but ineligible or rate missing.
 */
export function calculateColdChainCost(params: {
  required: boolean;
  derivedFromStorageRequirement: boolean;
  storageRequirement: StorageRequirement | null;
  profile: TransportPricingProfileInput | null;
  estimatedTransitMinutes: number | null | undefined;
  rateMinor: number | null;
  eligibleForColdChain: boolean;
  provenance: CostDataProvenance;
}): ColdChainCostResult {
  const vehicleSupportsColdChain = params.profile
    ? params.profile.supportsColdChain
    : null;
  const maxColdChainTransitMinutes = params.profile
    ? params.profile.maxColdChainTransitMinutes
    : null;
  const validTransit =
    isFiniteNumber(params.estimatedTransitMinutes) &&
    params.estimatedTransitMinutes >= 0
      ? params.estimatedTransitMinutes
      : null;

  let transitWithinLimit: boolean | null = null;
  if (
    params.required &&
    validTransit !== null &&
    maxColdChainTransitMinutes !== null &&
    maxColdChainTransitMinutes >= 0
  ) {
    transitWithinLimit = validTransit <= maxColdChainTransitMinutes;
  }

  if (!params.required) {
    return {
      required: false,
      derivedFromStorageRequirement: false,
      storageRequirement: params.storageRequirement,
      vehicleSupportsColdChain,
      estimatedTransitMinutes: validTransit,
      maxColdChainTransitMinutes,
      transitWithinLimit: null,
      applied: false,
      rateMinor: params.rateMinor,
      amountMinor: 0,
      provenance: params.provenance,
    };
  }

  if (!params.eligibleForColdChain) {
    return {
      required: true,
      derivedFromStorageRequirement: params.derivedFromStorageRequirement,
      storageRequirement: params.storageRequirement,
      vehicleSupportsColdChain,
      estimatedTransitMinutes: validTransit,
      maxColdChainTransitMinutes,
      transitWithinLimit,
      applied: false,
      rateMinor: params.rateMinor,
      amountMinor: null,
      provenance: params.provenance,
    };
  }

  const validRate =
    isSafeIntegerMinorUnit(params.rateMinor) && params.rateMinor >= 0
      ? params.rateMinor
      : null;

  return {
    required: true,
    derivedFromStorageRequirement: params.derivedFromStorageRequirement,
    storageRequirement: params.storageRequirement,
    vehicleSupportsColdChain,
    estimatedTransitMinutes: validTransit,
    maxColdChainTransitMinutes,
    transitWithinLimit,
    applied: validRate !== null,
    rateMinor: validRate,
    amountMinor: validRate,
    provenance: params.provenance,
  };
}

/**
 * 5. Additional charges aggregation (returns null total when any charge is invalid or currency-mismatched).
 */
export function calculateAdditionalCharges(params: {
  charges: readonly AdditionalChargeInput[] | undefined;
  expectedCurrency: CurrencyCode | null;
  defaultProvenance: CostDataProvenance;
}): AdditionalChargesResult {
  const rawCharges = params.charges ?? [];
  if (rawCharges.length === 0) {
    return {
      items: [],
      totalMinor: 0,
    };
  }

  const normalizedItems: AdditionalChargesResult["items"][number][] = [];
  let sum = 0;
  let allValid = true;

  for (const charge of rawCharges) {
    const validAmount =
      isSafeIntegerMinorUnit(charge.amountMinor) && charge.amountMinor >= 0;
    const validCurrency =
      params.expectedCurrency !== null &&
      charge.currency === params.expectedCurrency;

    if (!validAmount || !validCurrency) {
      allValid = false;
      continue;
    }

    sum += charge.amountMinor;
    normalizedItems.push({
      code: charge.code,
      label: charge.label,
      amountMinor: charge.amountMinor,
      currency: charge.currency,
      category: charge.category ?? "OTHER",
      provenance: charge.provenance ?? params.defaultProvenance,
    });
  }

  return {
    items: normalizedItems,
    totalMinor: allValid && Number.isSafeInteger(sum) ? sum : null,
  };
}

/**
 * 6. Cost per unit: `totalCostMinor / deliveredQuantity`.
 * Strictly returns `null` when delivered quantity is <= 0, missing, or total cost is unavailable
 * (per ALGORITHMS.md §12 #7).
 */
export function calculateCostPerUnit(params: {
  totalCostMinor: number | null;
  deliveredQuantity: number | null | undefined;
  currency: CurrencyCode | null;
  minorUnitDecimals: number;
}): UnitCostResult {
  if (
    params.deliveredQuantity === null ||
    params.deliveredQuantity === undefined
  ) {
    return {
      deliveredQuantity: null,
      costPerUnitMinor: null,
      exactCostPerUnitMinor: null,
      formattedCostPerUnit: null,
      reason: "MISSING_QUANTITY",
    };
  }

  if (
    !isFiniteNumber(params.deliveredQuantity) ||
    !Number.isSafeInteger(params.deliveredQuantity) ||
    params.deliveredQuantity < 0
  ) {
    return {
      deliveredQuantity: null,
      costPerUnitMinor: null,
      exactCostPerUnitMinor: null,
      formattedCostPerUnit: null,
      reason: "NEGATIVE_QUANTITY",
    };
  }

  if (params.deliveredQuantity === 0) {
    return {
      deliveredQuantity: 0,
      costPerUnitMinor: null,
      exactCostPerUnitMinor: null,
      formattedCostPerUnit: null,
      reason: "ZERO_QUANTITY",
    };
  }

  if (
    params.totalCostMinor === null ||
    !isSafeIntegerMinorUnit(params.totalCostMinor)
  ) {
    return {
      deliveredQuantity: params.deliveredQuantity,
      costPerUnitMinor: null,
      exactCostPerUnitMinor: null,
      formattedCostPerUnit: null,
      reason: "TOTAL_COST_UNAVAILABLE",
    };
  }

  const exactMinor = params.totalCostMinor / params.deliveredQuantity;
  const roundedMinor = roundToMinorUnit(exactMinor);

  return {
    deliveredQuantity: params.deliveredQuantity,
    costPerUnitMinor: roundedMinor,
    exactCostPerUnitMinor: roundDecimal(exactMinor, 4),
    formattedCostPerUnit: params.currency
      ? formatMinorUnits(
          roundedMinor,
          params.currency,
          params.minorUnitDecimals,
        )
      : null,
    reason: "COMPUTED",
  };
}
