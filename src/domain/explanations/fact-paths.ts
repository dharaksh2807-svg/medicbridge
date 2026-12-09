import type {
  ExplanationFactBundle,
  ExplanationType,
} from "@/contracts/explanations";

const COMMON_CITATIONS = [
  "recipientFacility.name",
  "medicineAndBatch.displayName",
  "recommendedNextAction.summary",
];
const CITATIONS_BY_TYPE: Record<ExplanationType, readonly string[]> = {
  STOCKOUT_PREDICTION: [
    "stockoutPrediction.usableAvailableQuantity",
    "stockoutPrediction.confirmedInboundQuantity",
    "stockoutPrediction.projectedStockoutAt",
    "stockoutPrediction.averageDailyUsage",
    "shortageCause.primaryCause",
  ],
  EXPIRY_RISK: [
    "expiryInformation.earliestBatchExpiryDate",
    "expiryInformation.potentiallyUnusedQuantity",
    "expiryInformation.redistributionSuitability",
  ],
  DONOR_SELECTION: [
    "recommendationId",
    "donorFacility.name",
    "transferQuantity.recommendedTransferQuantity",
    "donorSafetyInformation.donorSafetyProtected",
    "eta.totalEtaMinutes",
    "deliveryDeadline.feasibility",
    "transportationCost.totalCostMinor",
    "medicineAndBatch.batches.0.usableQuantity",
  ],
  REJECTED_DONOR: [
    "donorFacility.name",
    "constraintsFailed.0.code",
    "constraintsPassed.0.code",
  ],
  EMERGENCY_PRIORITISATION: [
    "shortageCause.urgencyTier",
    "shortageCause.priorityScore",
    "medicineAndBatch.configuredCriticality",
  ],
  PROCUREMENT: [
    "transferQuantity.suggestedOrderQuantity",
    "transferQuantity.supplierName",
    "stockoutPrediction.usableAvailableQuantity",
  ],
  DELIVERY_DELAY: [
    "transferCode",
    "eta.expectedArrivalAt",
    "eta.delayMinutes",
    "deliveryDeadline.feasibility",
  ],
};

/** Scalar citations use exact dot-separated paths in the already-redacted bundle. */
function listScalarFactPaths(value: unknown, prefix = ""): string[] {
  if (value === null || typeof value !== "object")
    return prefix ? [prefix] : [];
  return Object.entries(value).flatMap(([key, child]) =>
    listScalarFactPaths(child, prefix ? `${prefix}.${key}` : key),
  );
}

/** Keep constrained decoding small and focused on the current decision type. */
export function listCitationPaths(bundle: ExplanationFactBundle): string[] {
  const permitted = new Set([
    ...COMMON_CITATIONS,
    ...CITATIONS_BY_TYPE[bundle.explanationType],
  ]);
  return listScalarFactPaths(bundle).filter((path) => permitted.has(path));
}
