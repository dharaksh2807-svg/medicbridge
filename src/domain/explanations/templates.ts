import type {
  ExplanationFactBundle,
  ExplanationOutput,
} from "@/contracts/explanations";
import type { ExplanationProvider } from "./types";

export const EXPLANATION_TEMPLATE_VERSION = "4E.1.0";

export const ADVISORY_NOTICE =
  "Advisory explanation only. Deterministic MediBridge engines compute all quantities and constraints; authorised human approval is required before any transfer or purchase order executes.";

export function formatMinorCurrency(
  minorUnits: number | null,
  currency: string,
): string {
  if (minorUnits === null) return "incomplete/unknown";
  return `${currency} ${(minorUnits / 100).toFixed(2)}`;
}

function formatNumber(value: number | null, decimals = 2): string {
  if (value === null) return "unknown";
  return Number.isInteger(value) ? String(value) : value.toFixed(decimals);
}

export function buildMandatoryDisclosures(
  bundle: ExplanationFactBundle,
): string[] {
  const disclosures = new Set<string>(
    bundle.uncertaintyAndProvenance.mandatoryDisclosures,
  );

  disclosures.add(
    "Forecasting and scoring outputs are unvalidated prototype baselines (UNVALIDATED_PROTOTYPE_BASELINE), not clinically validated models.",
  );

  if (bundle.stockoutPrediction.dataQuality !== "SUFFICIENT") {
    disclosures.add(
      `Demand history data quality is ${bundle.stockoutPrediction.dataQuality} (uncertainty: ${bundle.stockoutPrediction.uncertaintyLevel}).`,
    );
  }
  if (bundle.uncertaintyAndProvenance.hasSimulatedData) {
    disclosures.add(
      "One or more inputs (such as route estimates or INR transport/procurement rate cards) are SIMULATED and not verified third-party quotes.",
    );
  }
  if (bundle.uncertaintyAndProvenance.hasEstimatedData || bundle.eta !== null) {
    disclosures.add(
      "ETAs, projected stockout dates, and expiry consumption projections are deterministic estimates.",
    );
  }
  if (bundle.donorSafetyInformation?.donorDemandDataLimited) {
    disclosures.add(
      "Donor consumption history is limited (DONOR_DEMAND_DATA_LIMITED); transferable surplus fell back to current usable stock minus safety stock.",
    );
  }
  if (bundle.expiryInformation.shelfLifePolicyMissing) {
    disclosures.add(
      "Minimum remaining shelf-life policy is missing (SHELF_LIFE_POLICY_MISSING); manual human review is required.",
    );
  }
  if (bundle.medicineAndBatch.configuredCriticality === "UNCONFIGURED") {
    disclosures.add(
      "Medicine criticality is unconfigured; a conservative deterministic fallback was applied pending manual configuration.",
    );
  }
  if (bundle.uncertaintyAndProvenance.missingFields.length > 0) {
    disclosures.add(
      `Missing structured inputs: ${bundle.uncertaintyAndProvenance.missingFields.join(", ")}.`,
    );
  }

  return Array.from(disclosures);
}

export function renderDeterministicExplanation(
  bundle: ExplanationFactBundle,
  options: {
    asOf: string;
    fallbackUsed?: boolean;
    fallbackReason?: string | null;
  },
): ExplanationOutput {
  const { medicineAndBatch: med, recipientFacility: rec, donorFacility: donor } = bundle;
  const unit = med.unitOfMeasure;
  const medLabel = `${med.displayName} (${med.strength} ${med.dosageForm})`;
  const sp = bundle.stockoutPrediction;
  const tq = bundle.transferQuantity;
  const exp = bundle.expiryInformation;
  const keyFactors: string[] = [];
  const citedFactKeys: string[] = [
    "recipientFacility.name",
    "medicineAndBatch.displayName",
    "recommendedNextAction.summary",
  ];

  let headline = "";
  let summary = "";

  switch (bundle.explanationType) {
    case "STOCKOUT_PREDICTION": {
      headline = sp.isCurrentlyStockedOut
        ? `Stockout active: ${medLabel} at ${rec.name}`
        : `Stockout forecast: ${medLabel} at ${rec.name}`;

      if (sp.isCurrentlyStockedOut) {
        summary = `${rec.name} has 0 ${unit} usable available stock of ${medLabel} as of ${bundle.asOf} (confirmed inbound: ${sp.confirmedInboundQuantity} ${unit}; excluded unconfirmed proposals: ${sp.openProposedQuantity} ${unit}).`;
      } else if (
        sp.averageDailyUsage === null ||
        sp.averageDailyUsage <= 0 ||
        sp.daysOfSupply === null
      ) {
        summary = `${rec.name} holds ${sp.usableAvailableQuantity} ${unit} usable stock of ${medLabel}. Because average daily usage is zero or unavailable, days of supply and stockout date are unknown/not predicted.`;
      } else {
        summary = `${rec.name} holds ${sp.usableAvailableQuantity} ${unit} usable stock of ${medLabel} (confirmed inbound: ${sp.confirmedInboundQuantity} ${unit}; unconfirmed proposals excluded: ${sp.openProposedQuantity} ${unit}). Using ${sp.forecastMethod ?? "configured baseline"} at ${formatNumber(sp.averageDailyUsage)} ${unit}/day, projected stockout is ${sp.projectedStockoutAt ?? "outside the horizon"} (${formatNumber(sp.daysOfSupply)} days of supply).`;
      }

      keyFactors.push(
        `Usable stock: ${sp.usableAvailableQuantity} ${unit}; confirmed inbound: ${sp.confirmedInboundQuantity} ${unit}`,
        `Safety stock: ${sp.safetyStockQuantity ?? "unconfigured"} ${unit}; safety breach at: ${sp.safetyStockBreachAt ?? "none within horizon"}`,
        `Shortage cause: ${bundle.shortageCause.primaryCause}`,
      );
      citedFactKeys.push(
        "stockoutPrediction.usableAvailableQuantity",
        "stockoutPrediction.confirmedInboundQuantity",
        "stockoutPrediction.projectedStockoutAt",
        "stockoutPrediction.averageDailyUsage",
        "shortageCause.primaryCause",
      );
      break;
    }

    case "EXPIRY_RISK": {
      const batch = med.batches[0];
      const batchRef = batch ? `batch ${batch.batchNumber}` : "evaluated batches";
      headline = `Expiry risk (${exp.expiryRiskLevel ?? "UNKNOWN"}): ${medLabel} ${batchRef} at ${rec.name}`;
      summary = `${rec.name} has ${
        batch
          ? `${batch.usableQuantity} ${unit} usable in ${batchRef} (FEFO rank ${batch.fefoRank ?? "N/A"})`
          : "eligible stock"
      } expiring on ${exp.earliestBatchExpiryDate ?? "unknown date"} (${exp.daysUntilExpiry ?? "unknown"} days from facility date ${exp.asOfFacilityDate}). Estimated potentially unused quantity before expiry is ${formatNumber(exp.potentiallyUnusedQuantity)} ${unit}; redistribution suitability is ${exp.redistributionSuitability ?? "UNKNOWN"}. Near-expiry stock is an exposure estimate, not confirmed waste.`;

      keyFactors.push(
        `Remaining shelf life at arrival: ${exp.remainingShelfLifeAtArrivalDays ?? "unknown"} days (policy minimum: ${exp.minRemainingShelfLifePolicyDays ?? "missing"} days)`,
        `Estimated exposure value: ${formatMinorCurrency(exp.expiryExposureValueMinor, bundle.transportationCost?.currency ?? "INR")}`,
        `Human review required: ${exp.requiresHumanReview ? "Yes" : "No"}`,
      );
      citedFactKeys.push(
        "expiryInformation.earliestBatchExpiryDate",
        "expiryInformation.potentiallyUnusedQuantity",
        "expiryInformation.redistributionSuitability",
      );
      break;
    }

    case "DONOR_SELECTION": {
      const donorName = donor?.name ?? "selected donor";
      const batchList =
        med.batches
          .map(
            (b) =>
              `${b.batchNumber} (${b.allocatedQuantity ?? b.usableQuantity} ${unit}, exp ${b.expiryDate})`,
          )
          .join(", ") || "none allocated";
      headline = `Recommended donor: ${donorName} -> ${rec.name} (${tq.recommendedTransferQuantity ?? 0} ${unit} ${med.displayName})`;
      summary = `For recommendation ${bundle.recommendationId ?? "N/A"}, ${donorName} is selected to transfer ${tq.recommendedTransferQuantity ?? 0} ${unit} of ${medLabel} to ${rec.name} against projected need of ${tq.requiredQuantityAtArrival ?? "unknown"} ${unit} at expected arrival, using FEFO batch(es): ${batchList}.`;

      if (bundle.donorSafetyInformation) {
        keyFactors.push(
          `Donor safety (${bundle.donorSafetyInformation.visibilityTier}): safety stock ${bundle.donorSafetyInformation.donorSafetyStockQuantity ?? "redacted/unknown"} ${unit} protected over ${bundle.donorSafetyInformation.donorReviewPeriodDays ?? 7}-day horizon (residual: ${formatNumber(bundle.donorSafetyInformation.donorPostTransferResidualStock)} ${unit})`,
        );
      }
      if (bundle.distance || bundle.eta) {
        keyFactors.push(
          `Route & ETA: road ${formatNumber(bundle.distance?.roadDistanceKm ?? null)} km (${bundle.distance?.routeSource ?? "UNAVAILABLE"}), straight-line ${formatNumber(bundle.distance?.straightLineDistanceKm ?? null)} km, ETA ${formatNumber(bundle.eta?.totalEtaMinutes ?? null, 0)} min (arriving ${bundle.eta?.expectedArrivalAt ?? "unknown"})`,
        );
      }
      if (bundle.deliveryDeadline) {
        keyFactors.push(
          `Deadline: ${bundle.deliveryDeadline.deliveryDeadlineAt ?? "none"} (${bundle.deliveryDeadline.feasibility}, margin ${formatNumber(bundle.deliveryDeadline.deadlineMarginMinutes, 0)} min)`,
        );
      }
      if (bundle.transportationCost) {
        keyFactors.push(
          `Estimated transport cost: ${formatMinorCurrency(bundle.transportationCost.totalCostMinor, bundle.transportationCost.currency)} (${formatMinorCurrency(bundle.transportationCost.costPerUnitMinor, bundle.transportationCost.currency)}/unit; source: ${bundle.transportationCost.source})`,
        );
      }
      if (tq.cappedByVehicleCapacity) {
        keyFactors.push(
          `Vehicle cap applied (CAPPED_BY_VEHICLE_CAPACITY): max ${tq.maxUnitsPerTrip ?? "unknown"} ${unit} per trip`,
        );
      }
      citedFactKeys.push(
        "recommendationId",
        "donorFacility.name",
        "transferQuantity.recommendedTransferQuantity",
        "donorSafetyInformation.donorSafetyProtected",
        "eta.totalEtaMinutes",
        "deliveryDeadline.feasibility",
        "transportationCost.totalCostMinor",
      );
      break;
    }

    case "REJECTED_DONOR": {
      const donorName = donor?.name ?? "candidate donor";
      const failedCodes =
        bundle.constraintsFailed.map((c) => c.code).join(", ") ||
        "UNSPECIFIED_CONSTRAINT";
      headline = `Donor rejected: ${donorName} for ${medLabel} -> ${rec.name}`;
      summary = `${donorName} was excluded before candidate ranking for recommendation ${bundle.recommendationId ?? "N/A"} due to failed hard constraint(s): ${failedCodes}. Hard eligibility and safety constraints always override distance or cost.`;
      keyFactors.push(
        ...bundle.constraintsFailed.map((c) => `Failed [${c.code}]: ${c.summary}`),
        `Route & cost context: road ${formatNumber(bundle.distance?.roadDistanceKm ?? null)} km, cost ${
          bundle.transportationCost
            ? formatMinorCurrency(
                bundle.transportationCost.totalCostMinor,
                bundle.transportationCost.currency,
              )
            : "unknown"
        }`,
      );
      citedFactKeys.push(
        "donorFacility.name",
        "constraintsFailed",
        "constraintsPassed",
      );
      break;
    }

    case "EMERGENCY_PRIORITISATION": {
      const tier = bundle.shortageCause.urgencyTier ?? "LOW";
      headline = `[${tier}] Emergency priority: ${medLabel} at ${rec.name}`;
      summary = `${rec.name} is classified in urgency tier ${tier} (tie-breaker score: ${formatNumber(bundle.shortageCause.priorityScore, 4)} in [0, 1]) for ${medLabel}. Urgency tier determines priority ordering ahead of the weighted tie-breaker score; service disruption risk reflects facility operational continuity (FACILITY_SERVICE_CONTINUITY) only, never individual patient outcomes.`;
      keyFactors.push(
        `Shortage cause: ${bundle.shortageCause.primaryCause}; configured criticality: ${med.configuredCriticality}`,
        `Demand surge ratio: ${formatNumber(bundle.shortageCause.demandSurgeRatio)}`,
        `Projected stockout: ${sp.projectedStockoutAt ?? "none within horizon"} (usable stock: ${sp.usableAvailableQuantity} ${unit})`,
      );
      citedFactKeys.push(
        "shortageCause.urgencyTier",
        "shortageCause.priorityScore",
        "medicineAndBatch.configuredCriticality",
      );
      break;
    }

    case "PROCUREMENT": {
      headline = `Procurement recommendation: ${tq.suggestedOrderQuantity ?? 0} ${unit} of ${medLabel} for ${rec.name}`;
      summary = `${rec.name} has ${sp.usableAvailableQuantity} ${unit} usable stock and ${sp.confirmedInboundQuantity} ${unit} confirmed inbound against safety stock of ${sp.safetyStockQuantity ?? "unconfigured"} ${unit}. Suggested order quantity is ${tq.suggestedOrderQuantity ?? 0} ${unit} from ${tq.supplierName ?? "unassigned supplier"} (lead time: ${tq.supplierLeadTimeDays ?? "unknown"} days, MOQ: ${tq.minimumOrderQuantity ?? "N/A"}, pack size: ${tq.packSize ?? "N/A"}).`;
      keyFactors.push(
        `Estimated procurement cost: ${
          bundle.transportationCost
            ? formatMinorCurrency(
                bundle.transportationCost.totalCostMinor,
                bundle.transportationCost.currency,
              )
            : "incomplete/unknown"
        }`,
        `Shortage cause: ${bundle.shortageCause.primaryCause}`,
      );
      citedFactKeys.push(
        "transferQuantity.suggestedOrderQuantity",
        "transferQuantity.supplierName",
        "stockoutPrediction.usableAvailableQuantity",
      );
      break;
    }

    case "DELIVERY_DELAY": {
      const code = bundle.transferCode ?? bundle.transferId ?? "transfer";
      const delayMin = bundle.eta?.delayMinutes ?? null;
      headline = `Delivery delay: ${code} (${medLabel}) to ${rec.name}`;
      summary = `Transfer ${code} from ${donor?.name ?? "donor"} (${tq.recommendedTransferQuantity ?? "unknown"} ${unit}) has revised ETA ${bundle.eta?.expectedArrivalAt ?? "unknown"} (original: ${bundle.eta?.originalExpectedArrivalAt ?? "unknown"}; delay: ${delayMin !== null ? `+${delayMin} min` : "unknown"}). Against deadline ${bundle.deliveryDeadline?.deliveryDeadlineAt ?? "none"}, feasibility is ${bundle.deliveryDeadline?.feasibility ?? "UNKNOWN"} (margin: ${formatNumber(bundle.deliveryDeadline?.deadlineMarginMinutes ?? null, 0)} min). In-transit stock is not counted as on-hand until physically received.`;
      keyFactors.push(
        `Recipient usable stock: ${sp.usableAvailableQuantity} ${unit}; projected stockout: ${sp.projectedStockoutAt ?? "none within horizon"}`,
        `Route source: ${bundle.distance?.routeSource ?? "UNAVAILABLE"}`,
      );
      citedFactKeys.push(
        "transferCode",
        "eta.expectedArrivalAt",
        "eta.delayMinutes",
        "deliveryDeadline.feasibility",
      );
      break;
    }
  }

  return {
    explanationType: bundle.explanationType,
    recommendationId: bundle.recommendationId,
    provider: options.fallbackUsed
      ? "DETERMINISTIC_FALLBACK"
      : "DETERMINISTIC_TEMPLATE",
    modelId: null,
    fallbackUsed: Boolean(options.fallbackUsed),
    fallbackReason: options.fallbackReason ?? null,
    headline,
    summary,
    keyFactors,
    constraintsSummary: {
      passed: bundle.constraintsPassed.map((c) => `${c.code}: ${c.summary}`),
      failed: bundle.constraintsFailed.map((c) => `${c.code}: ${c.summary}`),
    },
    uncertaintyDisclosures: buildMandatoryDisclosures(bundle),
    recommendedNextAction: `${bundle.recommendedNextAction.summary} (Requires human action by: ${bundle.recommendedNextAction.requiredRoles.join(", ")}.)`,
    advisoryNotice: ADVISORY_NOTICE,
    citedFactKeys,
    generatedAt: options.asOf,
  };
}

export class DeterministicTemplateExplanationProvider
  implements ExplanationProvider
{
  readonly name = "DETERMINISTIC_TEMPLATE";
  readonly modelId = null;
  readonly isDeterministic = true;

  async generate(
    bundle: ExplanationFactBundle,
    asOf: string,
  ): Promise<ExplanationOutput> {
    return renderDeterministicExplanation(bundle, {
      asOf,
      fallbackUsed: false,
      fallbackReason: null,
    });
  }
}
