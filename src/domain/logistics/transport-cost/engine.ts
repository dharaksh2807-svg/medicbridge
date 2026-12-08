/**
 * MediBridge — Phase 3C: Transportation Cost Intelligence
 * Main evaluation engine and multi-vehicle option comparator.
 */

import { buildCostBreakdown, toCostEstimateDTO } from "./breakdown";
import {
  calculateAdditionalCharges,
  calculateColdChainCost,
  calculateCostPerUnit,
  calculateDistanceCost,
  calculateFixedTripCharges,
  calculateSpecialHandlingCost,
} from "./components";
import {
  DEFAULT_TRANSPORT_COST_CONFIG,
  validateTransportCostConfig,
} from "./config";
import { evaluateCostDataQuality } from "./data-quality";
import { getCurrencyMinorUnitDecimals } from "./money";
import type {
  CostDataProvenance,
  TransportCostComparisonResult,
  TransportCostConfig,
  TransportCostEvaluationResult,
  TransportCostInput,
  TransportCostReasonCode,
} from "./types";
import { validateTransportCostInput } from "./validation";
import { compareEstimatedVsActualCost } from "./variance";

function resolveComponentProvenance(
  baseProvenance: CostDataProvenance,
  overridden: boolean,
  overrideProvenance?: CostDataProvenance,
): CostDataProvenance {
  if (overridden) {
    return overrideProvenance ?? "MANUAL_OVERRIDE";
  }
  return baseProvenance;
}

/**
 * Evaluate transportation cost for a single shipment / vehicle option.
 * Deterministic, side-effect-free, and strictly integer minor-unit safe.
 */
export function evaluateTransportCost(
  input: TransportCostInput,
  config: TransportCostConfig = DEFAULT_TRANSPORT_COST_CONFIG,
): TransportCostEvaluationResult {
  validateTransportCostConfig(config);

  const validation = validateTransportCostInput(input, config);
  const profile = input.pricingProfile ?? null;
  const baseProvenance: CostDataProvenance = profile?.source ?? "UNKNOWN";
  const overrideProvenance = input.rateOverrides?.provenance;
  const minorUnitDecimals = getCurrencyMinorUnitDecimals(
    validation.resolvedCurrency,
    config.currencyMinorUnitDecimals,
  );

  // 1. Distance-based cost
  const distanceProvenance: CostDataProvenance =
    input.roadDistanceProvenance === "ESTIMATED"
      ? "ESTIMATED"
      : resolveComponentProvenance(
          baseProvenance,
          input.rateOverrides?.ratePerKmMinor !== undefined,
          overrideProvenance,
        );
  const distanceCost = calculateDistanceCost({
    roadDistanceKm: input.roadDistanceKm,
    ratePerKmMinor: validation.resolvedRates.ratePerKmMinor,
    provenance: distanceProvenance,
  });

  // 2. Fixed trip charges (fixed vehicle + base handling)
  const fixedProvenance = resolveComponentProvenance(
    baseProvenance,
    input.rateOverrides?.fixedVehicleMinor !== undefined ||
      input.rateOverrides?.handlingCostMinor !== undefined,
    overrideProvenance,
  );
  const fixedTripCharges = calculateFixedTripCharges({
    fixedVehicleMinor: validation.resolvedRates.fixedVehicleMinor,
    handlingCostMinor: validation.resolvedRates.handlingCostMinor,
    deliveredQuantity: input.deliveredQuantity,
    maxUnitsPerTrip: profile?.maxUnitsPerTrip ?? null,
    provenance: fixedProvenance,
  });

  // 3. Special handling
  const specialHandlingProvenance = resolveComponentProvenance(
    baseProvenance,
    input.rateOverrides?.specialHandlingMinor !== undefined,
    overrideProvenance,
  );
  const specialHandling = calculateSpecialHandlingCost({
    required: validation.requiresSpecialHandling,
    rateMinor: validation.resolvedRates.specialHandlingMinor,
    provenance: specialHandlingProvenance,
  });

  // 4. Cold-chain cost
  const coldChainEligible =
    !validation.ineligibilityReasons.includes(
      "INELIGIBLE_COLD_CHAIN_DURATION_UNSPECIFIED",
    ) &&
    !validation.ineligibilityReasons.includes(
      "INELIGIBLE_COLD_CHAIN_UNSUPPORTED",
    ) &&
    !validation.ineligibilityReasons.includes(
      "INELIGIBLE_COLD_CHAIN_TRANSIT_EXCEEDED",
    ) &&
    !validation.ineligibilityReasons.includes(
      "INELIGIBLE_COLD_CHAIN_LIMIT_UNSPECIFIED",
    );

  const coldChainProvenance = resolveComponentProvenance(
    baseProvenance,
    input.rateOverrides?.coldChainCostMinor !== undefined,
    overrideProvenance,
  );
  const coldChain = calculateColdChainCost({
    required: validation.requiresColdChain,
    derivedFromStorageRequirement: validation.coldChainDerivedFromStorage,
    storageRequirement: input.storageRequirement ?? null,
    profile,
    estimatedTransitMinutes: input.estimatedTransitMinutes,
    rateMinor: validation.resolvedRates.coldChainCostMinor,
    eligibleForColdChain: coldChainEligible,
    provenance: coldChainProvenance,
  });

  // 5. Additional charges
  const additionalCharges = calculateAdditionalCharges({
    charges: input.additionalCharges,
    expectedCurrency: validation.resolvedCurrency,
    defaultProvenance: baseProvenance,
  });

  // 6. Total estimated transportation cost
  // Per ALGORITHMS.md §9: if required inputs/rates/currency are missing or invalid/ineligible,
  // total cost is null (incomplete/unknown), NEVER silently zero.
  let totalEstimatedCostMinor: number | null = null;
  if (
    validation.eligible &&
    !validation.hasBlockingErrors &&
    fixedTripCharges.fixedVehicleMinor !== null &&
    fixedTripCharges.handlingCostMinor !== null &&
    distanceCost.amountMinor !== null &&
    specialHandling.amountMinor !== null &&
    coldChain.amountMinor !== null &&
    additionalCharges.totalMinor !== null
  ) {
    totalEstimatedCostMinor =
      fixedTripCharges.fixedVehicleMinor +
      distanceCost.amountMinor +
      fixedTripCharges.handlingCostMinor +
      specialHandling.amountMinor +
      coldChain.amountMinor +
      additionalCharges.totalMinor;
  }

  // 7. Cost per unit (respects vehicle single-trip capacity cap when configured)
  if (!Number.isSafeInteger(totalEstimatedCostMinor))
    totalEstimatedCostMinor = null;

  const quantityForUnitCost =
    config.capUnitCostQuantityAtVehicleCapacity &&
    fixedTripCharges.cappedByVehicleCapacity
      ? fixedTripCharges.effectiveUnitsPerTrip
      : input.deliveredQuantity;

  const unitCost = calculateCostPerUnit({
    totalCostMinor: totalEstimatedCostMinor,
    deliveredQuantity: quantityForUnitCost,
    currency: validation.resolvedCurrency,
    minorUnitDecimals,
  });

  // 8. Itemized cost breakdown
  const breakdown = buildCostBreakdown({
    currency: validation.resolvedCurrency,
    minorUnitDecimals,
    fixedTripCharges,
    distanceCost,
    specialHandling,
    coldChain,
    additionalCharges,
    totalCostMinor: totalEstimatedCostMinor,
  });

  // 9. Estimated vs actual cost comparison (when actualCost is provided)
  const actualComparison = input.actualCost
    ? compareEstimatedVsActualCost({
        estimatedCurrency: validation.resolvedCurrency,
        estimatedTotalMinor: totalEstimatedCostMinor,
        estimatedUnitCostMinor: unitCost.costPerUnitMinor,
        estimatedBreakdown: breakdown,
        deliveredQuantity: quantityForUnitCost,
        actualCost: input.actualCost,
        config,
      })
    : null;

  // Assemble deterministic reason codes
  const combinedReasonCodes: TransportCostReasonCode[] = [
    ...validation.reasonCodes,
  ];
  if (!specialHandling.required && (profile?.specialHandlingMinor ?? 0) > 0) {
    combinedReasonCodes.push("SPECIAL_HANDLING_NOT_REQUIRED_ZEROED");
  }
  if (!coldChain.required && (profile?.coldChainCostMinor ?? 0) > 0) {
    combinedReasonCodes.push("COLD_CHAIN_NOT_REQUIRED_SURCHARGE_ZEROED");
  }
  if (actualComparison) {
    combinedReasonCodes.push(...actualComparison.reasonCodes);
  }
  const uniqueReasonCodes = Array.from(new Set(combinedReasonCodes));

  // 10. Cost-data quality indicator
  const dataQuality = evaluateCostDataQuality({
    input,
    eligible: validation.eligible,
    totalEstimatedCostMinor,
    unitCostComputed: unitCost.costPerUnitMinor !== null,
    missingFields: validation.missingFields,
    validationIssues: validation.issues,
    reasonCodes: uniqueReasonCodes,
  });

  // 11. DTO projection aligned with src/contracts/dto.ts
  const dto = toCostEstimateDTO({
    currency: validation.resolvedCurrency,
    fixedTripCharges,
    distanceCost,
    specialHandling,
    coldChain,
    totalEstimatedCostMinor,
    unitCost,
    dataQuality,
  });

  return {
    evaluationId: input.evaluationId ?? null,
    eligible: validation.eligible,
    eligibilityStatus: validation.eligible ? "ELIGIBLE" : "INELIGIBLE",
    ineligibilityReasons: validation.ineligibilityReasons,
    currency: validation.resolvedCurrency,
    vehicleType: profile?.vehicleType ?? null,
    pricingProfileId: profile?.id ?? null,
    pricingProfileName: profile?.name ?? null,
    isSyntheticPricing: dataQuality.isSyntheticPricing,
    distanceCost,
    fixedTripCharges,
    specialHandling,
    coldChain,
    additionalCharges,
    totalEstimatedCostMinor,
    unitCost,
    breakdown,
    actualComparison,
    dataQuality,
    validationIssues: validation.issues,
    reasonCodes: uniqueReasonCodes,
    dto,
  };
}

/**
 * Evaluate multiple vehicle/transport options for the same shipment and
 * identify the cheapest eligible option by total cost and by unit cost.
 */
export function compareTransportCostOptions(
  inputs: readonly TransportCostInput[],
  config: TransportCostConfig = DEFAULT_TRANSPORT_COST_CONFIG,
): TransportCostComparisonResult {
  validateTransportCostConfig(config);

  const options = inputs.map((input) => evaluateTransportCost(input, config));

  const eligibleWithTotal = options.filter(
    (opt) => opt.eligible && opt.totalEstimatedCostMinor !== null,
  );
  const eligibleWithUnitCost = options.filter(
    (opt) => opt.eligible && opt.unitCost.costPerUnitMinor !== null,
  );

  const compareTieBreak = (
    a: TransportCostEvaluationResult,
    b: TransportCostEvaluationResult,
  ): number => {
    const idA = a.evaluationId ?? a.pricingProfileId ?? "";
    const idB = b.evaluationId ?? b.pricingProfileId ?? "";
    return idA.localeCompare(idB);
  };

  const cheapestEligibleOption =
    eligibleWithTotal.length > 0
      ? [...eligibleWithTotal].sort((a, b) => {
          const diff =
            (a.totalEstimatedCostMinor ?? Number.MAX_SAFE_INTEGER) -
            (b.totalEstimatedCostMinor ?? Number.MAX_SAFE_INTEGER);
          return diff !== 0 ? diff : compareTieBreak(a, b);
        })[0]
      : null;

  const lowestUnitCostEligibleOption =
    eligibleWithUnitCost.length > 0
      ? [...eligibleWithUnitCost].sort((a, b) => {
          const exactA =
            a.unitCost.exactCostPerUnitMinor ?? Number.MAX_SAFE_INTEGER;
          const exactB =
            b.unitCost.exactCostPerUnitMinor ?? Number.MAX_SAFE_INTEGER;
          if (exactA !== exactB) {
            return exactA - exactB;
          }
          return compareTieBreak(a, b);
        })[0]
      : null;

  const eligibleCount = options.filter((o) => o.eligible).length;

  return {
    options,
    cheapestEligibleOption,
    lowestUnitCostEligibleOption,
    eligibleCount,
    ineligibleCount: options.length - eligibleCount,
  };
}
