/**
 * MediBridge — Phase 3C: Transportation Cost Intelligence
 * Explicitly labelled synthetic pricing configurations and engine config validation.
 *
 * IMPORTANT:
 * - No real-world market prices are hardcoded anywhere in this module.
 * - Every built-in pricing profile is explicitly labelled `isSynthetic: true`,
 *   `source: "CONFIGURED_SIMULATION"`, and carries a "(Simulated)" display label.
 * - Synthetic rates mirror `scripts/seed/catalog.ts` (`TRANSPORT_PROFILE_SPECS`)
 *   using INR integer minor units (paise) per IMPLEMENTATION_CONTRACT.md §7.
 */

import type {
  StorageRequirement,
  TransportCostConfig,
  TransportPricingProfileInput,
  VehicleType,
} from "./types";

export const SYNTHETIC_DEMO_CURRENCY = "INR" as const;

export const KNOWN_VEHICLE_TYPES: ReadonlySet<VehicleType> = new Set<VehicleType>([
  "AMBIENT_LIGHT_VAN",
  "COLD_CHAIN_VAN",
  "REGIONAL_HEAVY_TRUCK",
  "EXPRESS_COLD_COURIER",
  "CUSTOM",
]);

export const COLD_CHAIN_STORAGE_REQUIREMENTS: ReadonlySet<StorageRequirement> =
  new Set<StorageRequirement>([
    "REFRIGERATED_2_8C",
    "FROZEN_MINUS_20C",
    "ULTRA_COLD_MINUS_70C",
  ]);

export const DEFAULT_CURRENCY_MINOR_UNIT_DECIMALS: Readonly<
  Record<string, number>
> = {
  INR: 2,
  USD: 2,
  EUR: 2,
  GBP: 2,
  AUD: 2,
  CAD: 2,
  SGD: 2,
  JPY: 0,
  KRW: 0,
  KWD: 3,
  BHD: 3,
};

/**
 * Explicitly labelled synthetic pricing configurations for deterministic demos,
 * simulations, and unit tests. Never present these values as live market quotes.
 */
export const SYNTHETIC_TRANSPORT_PRICING_PROFILES: Readonly<
  Record<Exclude<VehicleType, "CUSTOM">, TransportPricingProfileInput>
> = {
  AMBIENT_LIGHT_VAN: {
    id: "synthetic-profile-ambient-light-van",
    name: "Synthetic Ambient Light Van (Simulated)",
    vehicleType: "AMBIENT_LIGHT_VAN",
    currency: SYNTHETIC_DEMO_CURRENCY,
    fixedVehicleMinor: 15000, // Synthetic: 150.00 INR
    ratePerKmMinor: 1800, // Synthetic: 18.00 INR/km
    handlingCostMinor: 5000, // Synthetic: 50.00 INR
    specialHandlingMinor: 3000, // Synthetic: 30.00 INR when required
    coldChainCostMinor: 0,
    supportsColdChain: false,
    maxUnitsPerTrip: 500,
    maxColdChainTransitMinutes: null,
    source: "CONFIGURED_SIMULATION",
    isSynthetic: true,
    isEligible: true,
  },
  COLD_CHAIN_VAN: {
    id: "synthetic-profile-cold-chain-van",
    name: "Synthetic Cold-Chain Refrigerated Van (Simulated)",
    vehicleType: "COLD_CHAIN_VAN",
    currency: SYNTHETIC_DEMO_CURRENCY,
    fixedVehicleMinor: 35000, // Synthetic: 350.00 INR
    ratePerKmMinor: 3000, // Synthetic: 30.00 INR/km
    handlingCostMinor: 8000, // Synthetic: 80.00 INR
    specialHandlingMinor: 2500, // Synthetic: 25.00 INR when required
    coldChainCostMinor: 20000, // Synthetic: 200.00 INR when cold-chain required
    supportsColdChain: true,
    maxUnitsPerTrip: 200,
    maxColdChainTransitMinutes: 240,
    source: "CONFIGURED_SIMULATION",
    isSynthetic: true,
    isEligible: true,
  },
  REGIONAL_HEAVY_TRUCK: {
    id: "synthetic-profile-regional-heavy-truck",
    name: "Synthetic Regional Heavy Ambient Truck (Simulated)",
    vehicleType: "REGIONAL_HEAVY_TRUCK",
    currency: SYNTHETIC_DEMO_CURRENCY,
    fixedVehicleMinor: 50000, // Synthetic: 500.00 INR
    ratePerKmMinor: 2500, // Synthetic: 25.00 INR/km
    handlingCostMinor: 12000, // Synthetic: 120.00 INR
    specialHandlingMinor: 6000, // Synthetic: 60.00 INR when required
    coldChainCostMinor: 0,
    supportsColdChain: false,
    maxUnitsPerTrip: 2000,
    maxColdChainTransitMinutes: null,
    source: "CONFIGURED_SIMULATION",
    isSynthetic: true,
    isEligible: true,
  },
  EXPRESS_COLD_COURIER: {
    id: "synthetic-profile-express-cold-courier",
    name: "Synthetic Cold-Chain Express Courier (Simulated)",
    vehicleType: "EXPRESS_COLD_COURIER",
    currency: SYNTHETIC_DEMO_CURRENCY,
    fixedVehicleMinor: 25000, // Synthetic: 250.00 INR
    ratePerKmMinor: 4000, // Synthetic: 40.00 INR/km
    handlingCostMinor: 6000, // Synthetic: 60.00 INR
    specialHandlingMinor: 5000, // Synthetic: 50.00 INR when required
    coldChainCostMinor: 15000, // Synthetic: 150.00 INR when cold-chain required
    supportsColdChain: true,
    maxUnitsPerTrip: 120,
    maxColdChainTransitMinutes: 180,
    source: "CONFIGURED_SIMULATION",
    isSynthetic: true,
    isEligible: true,
  },
};

export const DEFAULT_TRANSPORT_COST_CONFIG: TransportCostConfig = {
  varianceTolerancePercent: 5,
  varianceToleranceMinor: 1000,
  requireColdChainTransitLimit: true,
  capUnitCostQuantityAtVehicleCapacity: true,
  currencyMinorUnitDecimals: DEFAULT_CURRENCY_MINOR_UNIT_DECIMALS,
};

export type PartialTransportCostConfig = Partial<
  Omit<TransportCostConfig, "currencyMinorUnitDecimals">
> & {
  currencyMinorUnitDecimals?: Record<string, number>;
};

export class TransportCostConfigValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TransportCostConfigValidationError";
  }
}

export function validateTransportCostConfig(config: TransportCostConfig): void {
  if (
    !Number.isFinite(config.varianceTolerancePercent) ||
    config.varianceTolerancePercent < 0
  ) {
    throw new TransportCostConfigValidationError(
      `varianceTolerancePercent must be a finite number >= 0, received ${config.varianceTolerancePercent}.`,
    );
  }

  if (
    !Number.isSafeInteger(config.varianceToleranceMinor) ||
    config.varianceToleranceMinor < 0
  ) {
    throw new TransportCostConfigValidationError(
      `varianceToleranceMinor must be a non-negative safe integer, received ${config.varianceToleranceMinor}.`,
    );
  }

  for (const [currency, decimals] of Object.entries(
    config.currencyMinorUnitDecimals,
  )) {
    if (!/^[A-Z]{3}$/.test(currency)) {
      throw new TransportCostConfigValidationError(
        `Invalid currency key "${currency}" in currencyMinorUnitDecimals: expected 3-letter uppercase ISO-4217 code.`,
      );
    }
    if (!Number.isInteger(decimals) || decimals < 0 || decimals > 4) {
      throw new TransportCostConfigValidationError(
        `Invalid minor-unit decimals for "${currency}": expected integer in [0, 4], received ${decimals}.`,
      );
    }
  }
}

export function createTransportCostConfig(
  overrides: PartialTransportCostConfig = {},
): TransportCostConfig {
  const merged: TransportCostConfig = {
    varianceTolerancePercent:
      overrides.varianceTolerancePercent ??
      DEFAULT_TRANSPORT_COST_CONFIG.varianceTolerancePercent,
    varianceToleranceMinor:
      overrides.varianceToleranceMinor ??
      DEFAULT_TRANSPORT_COST_CONFIG.varianceToleranceMinor,
    requireColdChainTransitLimit:
      overrides.requireColdChainTransitLimit ??
      DEFAULT_TRANSPORT_COST_CONFIG.requireColdChainTransitLimit,
    capUnitCostQuantityAtVehicleCapacity:
      overrides.capUnitCostQuantityAtVehicleCapacity ??
      DEFAULT_TRANSPORT_COST_CONFIG.capUnitCostQuantityAtVehicleCapacity,
    currencyMinorUnitDecimals: {
      ...DEFAULT_TRANSPORT_COST_CONFIG.currencyMinorUnitDecimals,
      ...(overrides.currencyMinorUnitDecimals ?? {}),
    },
  };

  validateTransportCostConfig(merged);
  return merged;
}

/**
 * Retrieve a defensive copy of a built-in synthetic pricing configuration.
 */
export function getSyntheticPricingProfile(
  vehicleType: Exclude<VehicleType, "CUSTOM">,
): TransportPricingProfileInput {
  return { ...SYNTHETIC_TRANSPORT_PRICING_PROFILES[vehicleType] };
}
