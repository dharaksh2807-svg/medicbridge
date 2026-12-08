/**
 * MediBridge — Phase 3C: Transportation Cost Intelligence
 * Input validation, hard transport eligibility gates, and currency consistency checks.
 */

import { COLD_CHAIN_STORAGE_REQUIREMENTS, KNOWN_VEHICLE_TYPES } from "./config";
import {
  isFiniteNumber,
  isSafeIntegerMinorUnit,
  isValidCurrencyCode,
} from "./money";
import type {
  CurrencyCode,
  TransportCostConfig,
  TransportCostInput,
  TransportCostReasonCode,
  TransportCostValidationIssue,
} from "./types";

export interface ResolvedTransportRates {
  fixedVehicleMinor: number | null;
  ratePerKmMinor: number | null;
  handlingCostMinor: number | null;
  specialHandlingMinor: number | null;
  coldChainCostMinor: number | null;
}

export interface TransportCostValidationResult {
  eligible: boolean;
  ineligibilityReasons: readonly TransportCostReasonCode[];
  hasBlockingErrors: boolean;
  resolvedCurrency: CurrencyCode | null;
  requiresColdChain: boolean;
  coldChainDerivedFromStorage: boolean;
  requiresSpecialHandling: boolean;
  resolvedRates: ResolvedTransportRates;
  missingFields: readonly string[];
  issues: readonly TransportCostValidationIssue[];
  reasonCodes: readonly TransportCostReasonCode[];
}

function pushIssue(
  issues: TransportCostValidationIssue[],
  code: TransportCostReasonCode,
  severity: "ERROR" | "WARNING",
  field: string,
  message: string,
): void {
  issues.push({ code, severity, field, message });
}

function validateMinorUnitField(
  value: number | null | undefined,
  field: string,
  missingCode: TransportCostReasonCode,
  required: boolean,
  issues: TransportCostValidationIssue[],
  missingFields: string[],
): number | null {
  if (value === null || value === undefined) {
    if (required) {
      missingFields.push(field);
      pushIssue(
        issues,
        missingCode,
        "ERROR",
        field,
        `Required rate "${field}" is missing.`,
      );
    }
    return null;
  }

  if (!isFiniteNumber(value)) {
    pushIssue(
      issues,
      "INVALID_NUMERIC_VALUE",
      "ERROR",
      field,
      `Field "${field}" must be a finite number, received ${String(value)}.`,
    );
    return null;
  }

  if (value < 0) {
    pushIssue(
      issues,
      "NEGATIVE_RATE_OR_CHARGE",
      "ERROR",
      field,
      `Field "${field}" cannot be negative, received ${value}.`,
    );
    return null;
  }

  if (!isSafeIntegerMinorUnit(value)) {
    pushIssue(
      issues,
      "NON_INTEGER_MINOR_UNIT",
      "ERROR",
      field,
      `Field "${field}" must be an integer minor-unit amount, received ${value}.`,
    );
    return null;
  }

  return value;
}

/**
 * Derive cold-chain requirement from explicit flag or medicine storage requirement.
 */
export function resolveColdChainRequirement(input: TransportCostInput): {
  requiresColdChain: boolean;
  derivedFromStorage: boolean;
} {
  const storageRequiresColdChain =
    input.storageRequirement !== undefined &&
    COLD_CHAIN_STORAGE_REQUIREMENTS.has(input.storageRequirement);

  if (input.requiresColdChain === true) {
    return {
      requiresColdChain: true,
      derivedFromStorage: false,
    };
  }

  // Server-side safety derivation: even if requiresColdChain was omitted or false,
  // a cold-chain storage requirement enforces cold-chain handling.
  if (storageRequiresColdChain) {
    return {
      requiresColdChain: true,
      derivedFromStorage: true,
    };
  }

  return {
    requiresColdChain: false,
    derivedFromStorage: false,
  };
}

/**
 * Perform full deterministic validation and hard eligibility evaluation
 * across all cost inputs, rates, quantities, vehicle constraints, and currency rules.
 */
export function validateTransportCostInput(
  input: TransportCostInput,
  config: TransportCostConfig,
): TransportCostValidationResult {
  const issues: TransportCostValidationIssue[] = [];
  const ineligibilityReasons: TransportCostReasonCode[] = [];
  const missingFields: string[] = [];

  const profile = input.pricingProfile ?? null;
  const overrides = input.rateOverrides;
  const requiresSpecialHandling = Boolean(input.requiresSpecialHandling);
  const { requiresColdChain, derivedFromStorage } =
    resolveColdChainRequirement(input);

  if (derivedFromStorage) {
    pushIssue(
      issues,
      "COLD_CHAIN_SURCHARGE_DERIVED_FROM_STORAGE",
      "WARNING",
      "storageRequirement",
      `Cold-chain requirement derived from storageRequirement "${input.storageRequirement}".`,
    );
  }

  // 1. Pricing profile presence & vehicle type checks
  if (!profile) {
    missingFields.push("pricingProfile");
    pushIssue(
      issues,
      "MISSING_PRICING_PROFILE",
      "ERROR",
      "pricingProfile",
      "Transport pricing profile is required to estimate transportation cost.",
    );
  } else {
    if (!KNOWN_VEHICLE_TYPES.has(profile.vehicleType)) {
      pushIssue(
        issues,
        "UNKNOWN_VEHICLE_TYPE",
        "ERROR",
        "pricingProfile.vehicleType",
        `Unknown vehicle type "${String(profile.vehicleType)}".`,
      );
    }

    if (profile.isEligible === false) {
      ineligibilityReasons.push("INELIGIBLE_TRANSPORT_PROFILE");
      pushIssue(
        issues,
        "INELIGIBLE_TRANSPORT_PROFILE",
        "ERROR",
        "pricingProfile.isEligible",
        profile.ineligibilityReason
          ? `Transport profile is ineligible: ${profile.ineligibilityReason}`
          : `Transport profile "${profile.name}" is marked ineligible.`,
      );
    }

    if (
      !isFiniteNumber(profile.maxUnitsPerTrip) ||
      !Number.isInteger(profile.maxUnitsPerTrip) ||
      profile.maxUnitsPerTrip <= 0
    ) {
      pushIssue(
        issues,
        "INVALID_VEHICLE_CAPACITY",
        "ERROR",
        "pricingProfile.maxUnitsPerTrip",
        `Vehicle maxUnitsPerTrip must be a positive integer, received ${String(profile.maxUnitsPerTrip)}.`,
      );
    }

    if (profile.isSynthetic || profile.source === "CONFIGURED_SIMULATION") {
      pushIssue(
        issues,
        "SYNTHETIC_PRICING_CONFIGURATION_USED",
        "WARNING",
        "pricingProfile.source",
        `Pricing profile "${profile.name}" uses synthetic/simulated rates, not live market quotes.`,
      );
    }
  }

  // 2. Route feasibility hard gate
  if (input.routeFeasible === false) {
    ineligibilityReasons.push("INELIGIBLE_ROUTE_UNAVAILABLE");
    pushIssue(
      issues,
      "INELIGIBLE_ROUTE_UNAVAILABLE",
      "ERROR",
      "routeFeasible",
      "Route is marked infeasible or unavailable for transport.",
    );
  }

  // 3. Currency presence, format, and cross-field consistency
  let resolvedCurrency: CurrencyCode | null = null;
  const inputCurrency = input.currency ?? null;
  const profileCurrency = profile?.currency ?? null;

  if (!inputCurrency && !profileCurrency) {
    missingFields.push("currency");
    pushIssue(
      issues,
      "MISSING_CURRENCY",
      "ERROR",
      "currency",
      "Currency code is required.",
    );
  } else {
    if (inputCurrency !== null && !isValidCurrencyCode(inputCurrency)) {
      pushIssue(
        issues,
        "INVALID_CURRENCY_FORMAT",
        "ERROR",
        "currency",
        `Invalid currency format "${String(inputCurrency)}": expected 3-letter uppercase ISO-4217 code.`,
      );
    }
    if (profileCurrency !== null && !isValidCurrencyCode(profileCurrency)) {
      pushIssue(
        issues,
        "INVALID_CURRENCY_FORMAT",
        "ERROR",
        "pricingProfile.currency",
        `Invalid profile currency format "${String(profileCurrency)}": expected 3-letter uppercase ISO-4217 code.`,
      );
    }

    if (
      inputCurrency &&
      profileCurrency &&
      isValidCurrencyCode(inputCurrency) &&
      isValidCurrencyCode(profileCurrency)
    ) {
      if (inputCurrency !== profileCurrency) {
        pushIssue(
          issues,
          "CURRENCY_MISMATCH",
          "ERROR",
          "currency",
          `Currency mismatch between request ("${inputCurrency}") and pricing profile ("${profileCurrency}").`,
        );
      } else {
        resolvedCurrency = inputCurrency;
      }
    } else if (
      inputCurrency &&
      isValidCurrencyCode(inputCurrency) &&
      !profile
    ) {
      resolvedCurrency = inputCurrency;
    } else if (
      !inputCurrency &&
      profileCurrency &&
      isValidCurrencyCode(profileCurrency)
    ) {
      missingFields.push("currency");
      pushIssue(
        issues,
        "MISSING_CURRENCY",
        "ERROR",
        "currency",
        "Request currency is missing; cannot confirm consistency with pricing profile.",
      );
    }
  }

  // 4. Road distance validation
  if (input.roadDistanceKm === null || input.roadDistanceKm === undefined) {
    missingFields.push("roadDistanceKm");
    pushIssue(
      issues,
      "MISSING_ROAD_DISTANCE",
      "ERROR",
      "roadDistanceKm",
      "Road distance (km) is required to compute distance-based cost.",
    );
  } else if (!isFiniteNumber(input.roadDistanceKm)) {
    pushIssue(
      issues,
      "INVALID_ROAD_DISTANCE",
      "ERROR",
      "roadDistanceKm",
      `Road distance must be a finite number, received ${String(input.roadDistanceKm)}.`,
    );
  } else if (input.roadDistanceKm < 0) {
    pushIssue(
      issues,
      "NEGATIVE_ROAD_DISTANCE",
      "ERROR",
      "roadDistanceKm",
      `Road distance cannot be negative, received ${input.roadDistanceKm}.`,
    );
  }

  if (input.roadDistanceProvenance === "ESTIMATED") {
    pushIssue(
      issues,
      "ESTIMATED_ROUTE_DISTANCE_USED",
      "WARNING",
      "roadDistanceProvenance",
      "Road distance is estimated rather than verified from a routing provider.",
    );
  }

  // 5. Delivered quantity validation & vehicle capacity cap
  if (
    input.deliveredQuantity === null ||
    input.deliveredQuantity === undefined
  ) {
    missingFields.push("deliveredQuantity");
    pushIssue(
      issues,
      "MISSING_DELIVERED_QUANTITY",
      "WARNING",
      "deliveredQuantity",
      "Delivered quantity is missing; cost per unit will be null.",
    );
  } else if (!isFiniteNumber(input.deliveredQuantity)) {
    pushIssue(
      issues,
      "INVALID_NUMERIC_VALUE",
      "ERROR",
      "deliveredQuantity",
      `Delivered quantity must be a finite number, received ${String(input.deliveredQuantity)}.`,
    );
  } else if (!Number.isSafeInteger(input.deliveredQuantity)) {
    pushIssue(
      issues,
      "INVALID_NUMERIC_VALUE",
      "ERROR",
      "deliveredQuantity",
      "Delivered quantity must be a safe integer.",
    );
  } else if (input.deliveredQuantity < 0) {
    pushIssue(
      issues,
      "NEGATIVE_DELIVERED_QUANTITY",
      "ERROR",
      "deliveredQuantity",
      `Delivered quantity cannot be negative, received ${input.deliveredQuantity}.`,
    );
  } else if (input.deliveredQuantity === 0) {
    pushIssue(
      issues,
      "ZERO_DELIVERED_QUANTITY",
      "WARNING",
      "deliveredQuantity",
      "Delivered quantity is zero; total trip cost can be computed, but cost per unit is null.",
    );
  } else if (
    profile &&
    isFiniteNumber(profile.maxUnitsPerTrip) &&
    profile.maxUnitsPerTrip > 0 &&
    input.deliveredQuantity > profile.maxUnitsPerTrip
  ) {
    pushIssue(
      issues,
      "CAPPED_BY_VEHICLE_CAPACITY",
      "WARNING",
      "deliveredQuantity",
      `Delivered quantity (${input.deliveredQuantity}) exceeds single-trip vehicle capacity (${profile.maxUnitsPerTrip}).`,
    );
  }

  // 6. Cold-chain hard eligibility constraints
  if (
    input.estimatedTransitMinutes !== null &&
    input.estimatedTransitMinutes !== undefined
  ) {
    if (!isFiniteNumber(input.estimatedTransitMinutes)) {
      pushIssue(
        issues,
        "INVALID_NUMERIC_VALUE",
        "ERROR",
        "estimatedTransitMinutes",
        `estimatedTransitMinutes must be a finite number, received ${String(input.estimatedTransitMinutes)}.`,
      );
    } else if (input.estimatedTransitMinutes < 0) {
      pushIssue(
        issues,
        "NEGATIVE_RATE_OR_CHARGE",
        "ERROR",
        "estimatedTransitMinutes",
        `estimatedTransitMinutes cannot be negative, received ${input.estimatedTransitMinutes}.`,
      );
    }
  }

  if (profile) {
    if (
      profile.maxColdChainTransitMinutes !== null &&
      profile.maxColdChainTransitMinutes !== undefined
    ) {
      if (
        !isFiniteNumber(profile.maxColdChainTransitMinutes) ||
        profile.maxColdChainTransitMinutes < 0
      ) {
        pushIssue(
          issues,
          "INVALID_NUMERIC_VALUE",
          "ERROR",
          "pricingProfile.maxColdChainTransitMinutes",
          `maxColdChainTransitMinutes must be a non-negative number when set, received ${String(profile.maxColdChainTransitMinutes)}.`,
        );
      }
    }

    if (requiresColdChain) {
      if (
        !isFiniteNumber(input.estimatedTransitMinutes) ||
        input.estimatedTransitMinutes < 0
      ) {
        ineligibilityReasons.push("INELIGIBLE_COLD_CHAIN_DURATION_UNSPECIFIED");
        pushIssue(
          issues,
          "INELIGIBLE_COLD_CHAIN_DURATION_UNSPECIFIED",
          "ERROR",
          "estimatedTransitMinutes",
          "Cold-chain total delivery duration is missing or invalid.",
        );
      }
      if (!profile.supportsColdChain) {
        ineligibilityReasons.push("INELIGIBLE_COLD_CHAIN_UNSUPPORTED");
        pushIssue(
          issues,
          "INELIGIBLE_COLD_CHAIN_UNSUPPORTED",
          "ERROR",
          "pricingProfile.supportsColdChain",
          `Vehicle "${profile.name}" does not support required cold-chain transport.`,
        );
      } else if (
        profile.maxColdChainTransitMinutes === null ||
        profile.maxColdChainTransitMinutes === undefined
      ) {
        if (config.requireColdChainTransitLimit) {
          ineligibilityReasons.push("INELIGIBLE_COLD_CHAIN_LIMIT_UNSPECIFIED");
          pushIssue(
            issues,
            "INELIGIBLE_COLD_CHAIN_LIMIT_UNSPECIFIED",
            "ERROR",
            "pricingProfile.maxColdChainTransitMinutes",
            `Cold-chain transport requires a configured maxColdChainTransitMinutes limit on "${profile.name}".`,
          );
        }
      } else if (
        isFiniteNumber(input.estimatedTransitMinutes) &&
        input.estimatedTransitMinutes >= 0 &&
        input.estimatedTransitMinutes > profile.maxColdChainTransitMinutes
      ) {
        ineligibilityReasons.push("INELIGIBLE_COLD_CHAIN_TRANSIT_EXCEEDED");
        pushIssue(
          issues,
          "INELIGIBLE_COLD_CHAIN_TRANSIT_EXCEEDED",
          "ERROR",
          "estimatedTransitMinutes",
          `Estimated transit time (${input.estimatedTransitMinutes} min) exceeds vehicle cold-chain limit (${profile.maxColdChainTransitMinutes} min).`,
        );
      }
    } else if (profile.supportsColdChain) {
      pushIssue(
        issues,
        "COLD_CHAIN_VEHICLE_USED_FOR_AMBIENT",
        "WARNING",
        "pricingProfile.supportsColdChain",
        `Cold-chain vehicle "${profile.name}" selected for non-cold-chain cargo; cold-chain surcharge zeroed.`,
      );
    }
  }

  // 7. Rate validation (missing rates, negative rates, non-integer minor units)
  const rawFixed =
    overrides?.fixedVehicleMinor !== undefined
      ? overrides.fixedVehicleMinor
      : profile?.fixedVehicleMinor;
  const rawRatePerKm =
    overrides?.ratePerKmMinor !== undefined
      ? overrides.ratePerKmMinor
      : profile?.ratePerKmMinor;
  const rawHandling =
    overrides?.handlingCostMinor !== undefined
      ? overrides.handlingCostMinor
      : profile?.handlingCostMinor;
  const rawSpecialHandling =
    overrides?.specialHandlingMinor !== undefined
      ? overrides.specialHandlingMinor
      : profile?.specialHandlingMinor;
  const rawColdChain =
    overrides?.coldChainCostMinor !== undefined
      ? overrides.coldChainCostMinor
      : profile?.coldChainCostMinor;

  const fixedVehicleMinor = profile
    ? validateMinorUnitField(
        rawFixed,
        "fixedVehicleMinor",
        "MISSING_FIXED_VEHICLE_RATE",
        true,
        issues,
        missingFields,
      )
    : null;

  const ratePerKmMinor = profile
    ? validateMinorUnitField(
        rawRatePerKm,
        "ratePerKmMinor",
        "MISSING_RATE_PER_KM",
        true,
        issues,
        missingFields,
      )
    : null;

  const handlingCostMinor = profile
    ? validateMinorUnitField(
        rawHandling,
        "handlingCostMinor",
        "MISSING_HANDLING_RATE",
        true,
        issues,
        missingFields,
      )
    : null;

  const specialHandlingMinor = profile
    ? validateMinorUnitField(
        rawSpecialHandling,
        "specialHandlingMinor",
        "MISSING_SPECIAL_HANDLING_RATE",
        requiresSpecialHandling,
        issues,
        missingFields,
      )
    : null;

  const coldChainCostMinor = profile
    ? validateMinorUnitField(
        rawColdChain,
        "coldChainCostMinor",
        "MISSING_COLD_CHAIN_RATE",
        requiresColdChain && profile.supportsColdChain,
        issues,
        missingFields,
      )
    : null;

  // 8. Additional charges validation (negatives, non-integers, currency consistency)
  for (let i = 0; i < (input.additionalCharges?.length ?? 0); i += 1) {
    const charge = input.additionalCharges![i];
    const baseField = `additionalCharges[${i}]`;

    if (!isValidCurrencyCode(charge.currency)) {
      pushIssue(
        issues,
        "INVALID_CURRENCY_FORMAT",
        "ERROR",
        `${baseField}.currency`,
        `Invalid currency "${String(charge.currency)}" on additional charge "${charge.code}".`,
      );
    } else if (resolvedCurrency && charge.currency !== resolvedCurrency) {
      pushIssue(
        issues,
        "CURRENCY_MISMATCH",
        "ERROR",
        `${baseField}.currency`,
        `Additional charge "${charge.code}" currency ("${charge.currency}") does not match evaluation currency ("${resolvedCurrency}").`,
      );
    }

    if (!isFiniteNumber(charge.amountMinor)) {
      pushIssue(
        issues,
        "INVALID_NUMERIC_VALUE",
        "ERROR",
        `${baseField}.amountMinor`,
        `Additional charge "${charge.code}" amount must be finite.`,
      );
    } else if (charge.amountMinor < 0) {
      pushIssue(
        issues,
        "NEGATIVE_RATE_OR_CHARGE",
        "ERROR",
        `${baseField}.amountMinor`,
        `Additional charge "${charge.code}" cannot be negative, received ${charge.amountMinor}.`,
      );
    } else if (!isSafeIntegerMinorUnit(charge.amountMinor)) {
      pushIssue(
        issues,
        "NON_INTEGER_MINOR_UNIT",
        "ERROR",
        `${baseField}.amountMinor`,
        `Additional charge "${charge.code}" amount must be an integer minor unit, received ${charge.amountMinor}.`,
      );
    }
  }

  const uniqueIneligibility = Array.from(new Set(ineligibilityReasons));
  const eligible = uniqueIneligibility.length === 0;
  const hasBlockingErrors = issues.some((issue) => issue.severity === "ERROR");
  const reasonCodes = Array.from(new Set(issues.map((issue) => issue.code)));

  return {
    eligible,
    ineligibilityReasons: uniqueIneligibility,
    hasBlockingErrors,
    resolvedCurrency,
    requiresColdChain,
    coldChainDerivedFromStorage: derivedFromStorage,
    requiresSpecialHandling,
    resolvedRates: {
      fixedVehicleMinor,
      ratePerKmMinor,
      handlingCostMinor,
      specialHandlingMinor,
      coldChainCostMinor,
    },
    missingFields: Array.from(new Set(missingFields)),
    issues,
    reasonCodes,
  };
}
