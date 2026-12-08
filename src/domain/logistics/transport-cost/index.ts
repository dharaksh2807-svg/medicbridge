/**
 * MediBridge — Phase 3C: Transportation Cost Intelligence
 * Public barrel exports.
 */

export * from "./types";
export {
  COLD_CHAIN_STORAGE_REQUIREMENTS,
  DEFAULT_CURRENCY_MINOR_UNIT_DECIMALS,
  DEFAULT_TRANSPORT_COST_CONFIG,
  KNOWN_VEHICLE_TYPES,
  SYNTHETIC_DEMO_CURRENCY,
  SYNTHETIC_TRANSPORT_PRICING_PROFILES,
  TransportCostConfigValidationError,
  createTransportCostConfig,
  getSyntheticPricingProfile,
  validateTransportCostConfig,
  type PartialTransportCostConfig,
} from "./config";
export {
  formatMinorUnits,
  getCurrencyMinorUnitDecimals,
  isFiniteNumber,
  isSafeIntegerMinorUnit,
  isValidCurrencyCode,
  roundDecimal,
  roundToMinorUnit,
} from "./money";
export {
  resolveColdChainRequirement,
  validateTransportCostInput,
  type ResolvedTransportRates,
  type TransportCostValidationResult,
} from "./validation";
export {
  calculateAdditionalCharges,
  calculateColdChainCost,
  calculateCostPerUnit,
  calculateDistanceCost,
  calculateFixedTripCharges,
  calculateSpecialHandlingCost,
} from "./components";
export { buildCostBreakdown, toCostEstimateDTO } from "./breakdown";
export { compareEstimatedVsActualCost } from "./variance";
export { evaluateCostDataQuality } from "./data-quality";
export {
  compareTransportCostOptions,
  evaluateTransportCost,
} from "./engine";
