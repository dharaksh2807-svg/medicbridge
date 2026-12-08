/**
 * MediBridge — Phase 4D: Procurement Recommendation Engine public exports.
 */

export * from "./types";
export {
  DEFAULT_PROCUREMENT_CONFIG,
  DEFAULT_REVIEW_PERIOD_DAYS,
  resolveProcurementConfig,
} from "./config";
export { selectSupplierOffer } from "./supplier-selection";
export {
  accountConfirmedSupplyAndTransfers,
  calculateConfirmedPoRemaining,
  calculateConfirmedTransferRemaining,
  type AccountSupplyOptions,
} from "./supply-accounting";
export {
  calculateOrderSizing,
  calculateSafetyStock,
  calculateTargetStock,
  estimatePurchaseCost,
  projectInventoryAtDelivery,
} from "./order-sizing";
export {
  assembleProcurementReasons,
  buildProcurementReason,
  type AssembleProcurementReasonsInput,
} from "./reason-codes";
export {
  evaluateProcurementBatch,
  evaluateProcurementRecommendation,
} from "./engine";
