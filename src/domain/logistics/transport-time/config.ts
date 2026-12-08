/**
 * MediBridge — Phase 3B: Transportation Time Intelligence
 * Default configuration and deterministic validation helpers.
 */

import type { TransportTimeConfig } from "./types";

export const ESTIMATE_NON_GUARANTEE_DISCLAIMER =
  "Estimated delivery time (ETA) is a deterministic operational estimate derived from configured handling times and route duration data; it is not a guaranteed delivery time.";

export const DEFAULT_TRANSPORT_TIME_CONFIG: Readonly<TransportTimeConfig> =
  Object.freeze({
    baseDispatchPreparationMinutes: 30,
    baseLoadingHandlingMinutes: 20,
    baseReceivingMinutes: 20,
    coldChainPreparationMinutes: 15,
    coldChainHandlingMinutes: 10,
    coldChainReceivingMinutes: 10,
    specialHandlingMinutes: 10,
    loadingMinutesPerQuantityBlock: 5,
    receivingMinutesPerQuantityBlock: 5,
    quantityBlockUnits: 500,
    maxQuantityScaledMinutes: 60,
    defaultSafetyBufferMinutes: 180,
    tightDeadlineMarginMinutes: 120,
    maxRouteCacheAgeMinutes: 360,
    simulatedRouteUncertaintyFactor: 0.25,
    staleCacheUncertaintyFactor: 0.2,
    trafficUncertaintyFactor: 0.2,
    providerBaselineUncertaintyFactor: 0.1,
    uncertainSpreadThreshold: 0.3,
  });

export class TransportTimeConfigValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TransportTimeConfigValidationError";
  }
}

function assertNonNegativeFinite(value: number, fieldName: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new TransportTimeConfigValidationError(
      `Invalid transport-time config: ${fieldName} must be a non-negative finite number (received ${String(value)}).`,
    );
  }
}

function assertPositiveFinite(value: number, fieldName: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new TransportTimeConfigValidationError(
      `Invalid transport-time config: ${fieldName} must be a positive finite number (received ${String(value)}).`,
    );
  }
}

function assertUnitFraction(value: number, fieldName: string): void {
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new TransportTimeConfigValidationError(
      `Invalid transport-time config: ${fieldName} must be in [0, 1] (received ${String(value)}).`,
    );
  }
}

/**
 * Merges partial overrides into `DEFAULT_TRANSPORT_TIME_CONFIG` and validates
 * all invariants deterministically.
 */
export function createTransportTimeConfig(
  overrides?: Partial<TransportTimeConfig>,
): TransportTimeConfig {
  const merged: TransportTimeConfig = {
    ...DEFAULT_TRANSPORT_TIME_CONFIG,
    ...overrides,
  };

  assertNonNegativeFinite(
    merged.baseDispatchPreparationMinutes,
    "baseDispatchPreparationMinutes",
  );
  assertNonNegativeFinite(
    merged.baseLoadingHandlingMinutes,
    "baseLoadingHandlingMinutes",
  );
  assertNonNegativeFinite(merged.baseReceivingMinutes, "baseReceivingMinutes");
  assertNonNegativeFinite(
    merged.coldChainPreparationMinutes,
    "coldChainPreparationMinutes",
  );
  assertNonNegativeFinite(
    merged.coldChainHandlingMinutes,
    "coldChainHandlingMinutes",
  );
  assertNonNegativeFinite(
    merged.coldChainReceivingMinutes,
    "coldChainReceivingMinutes",
  );
  assertNonNegativeFinite(
    merged.specialHandlingMinutes,
    "specialHandlingMinutes",
  );
  assertNonNegativeFinite(
    merged.loadingMinutesPerQuantityBlock,
    "loadingMinutesPerQuantityBlock",
  );
  assertNonNegativeFinite(
    merged.receivingMinutesPerQuantityBlock,
    "receivingMinutesPerQuantityBlock",
  );
  assertPositiveFinite(merged.quantityBlockUnits, "quantityBlockUnits");
  assertNonNegativeFinite(
    merged.maxQuantityScaledMinutes,
    "maxQuantityScaledMinutes",
  );
  assertNonNegativeFinite(
    merged.defaultSafetyBufferMinutes,
    "defaultSafetyBufferMinutes",
  );
  assertNonNegativeFinite(
    merged.tightDeadlineMarginMinutes,
    "tightDeadlineMarginMinutes",
  );
  assertPositiveFinite(
    merged.maxRouteCacheAgeMinutes,
    "maxRouteCacheAgeMinutes",
  );
  assertUnitFraction(
    merged.simulatedRouteUncertaintyFactor,
    "simulatedRouteUncertaintyFactor",
  );
  assertUnitFraction(
    merged.staleCacheUncertaintyFactor,
    "staleCacheUncertaintyFactor",
  );
  assertUnitFraction(
    merged.trafficUncertaintyFactor,
    "trafficUncertaintyFactor",
  );
  assertUnitFraction(
    merged.providerBaselineUncertaintyFactor,
    "providerBaselineUncertaintyFactor",
  );
  assertNonNegativeFinite(
    merged.uncertainSpreadThreshold,
    "uncertainSpreadThreshold",
  );

  return Object.freeze(merged);
}
