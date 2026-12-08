/**
 * MediBridge — Phase 3D: Donor Eligibility and Redistribution Ranking Engine
 *
 * Orchestrates all 14 pure-domain responsibilities:
 *  1. Identify recipient medicine requirements.
 *  2. Identify candidate donor facilities.
 *  3. Validate medicine identity.
 *  4. Validate strength and dosage form.
 *  5. Check batch quality and expiry.
 *  6. Check donor usable inventory.
 *  7. Protect donor safety stock.
 *  8. Account for existing reservations.
 *  9. Calculate transferable quantity.
 * 10. Check recipient transfer need.
 * 11. Check transportation feasibility.
 * 12. Check delivery deadline.
 * 13. Rank feasible donor options (strictly after hard constraints).
 * 14. Return structured rejection reasons, ranking factors, and explanation codes.
 */

import { z } from "zod";
import type { Quantity, UUID } from "@/contracts/dto";
import { extractFacilityDateFromTimestamp } from "../forecasting/date-utils";
import {
  isFacilityActive,
  validateFacilityEligibility,
  validateMedicineCompatibility,
  assessStorageAndHandlingCompatibility,
} from "./compatibility";
import {
  createRedistributionConfig,
  type PartialRedistributionConfig,
} from "./config";
import {
  allocateTransferableBatchesFEFO,
  computeAuthoritativeUsableQuantity,
  evaluateDonorInventoryAndSurplus,
  evaluateRecipientNeedAtArrival,
} from "./inventory-surplus";
import { rankEligibleDonors } from "./ranking";
import {
  calculateTransportCost,
  evaluateTransportAndDeadline,
} from "./transport";
import type {
  CandidateDonorInput,
  DonorEvaluationResult,
  ExplanationCodeId,
  FeasibilityStatus,
  MultiRecipientAllocationAssignment,
  MultiRecipientRedistributionInput,
  MultiRecipientRedistributionResult,
  RecipientRedistributionInput,
  RecipientRedistributionResult,
  RedistributionConfig,
  StructuredExplanation,
  StructuredRejection,
  UrgencyTier,
} from "./types";

const quantitySchema = z
  .number()
  .int()
  .nonnegative()
  .max(Number.MAX_SAFE_INTEGER);
const recipientSafetySchema = z.object({
  currentUsableStock: quantitySchema,
  targetStockQuantity: quantitySchema,
  safetyStockQuantity: quantitySchema,
  averageDailyUsage: z.number().nullable(),
  minRemainingShelfLifeDays: z.number().nonnegative().nullable(),
  urgencyTier: z
    .enum(["CRITICAL_IMMINENT", "HIGH", "MODERATE", "LOW"])
    .optional(),
  emergencyPriorityScore: z.number().optional(),
});
const donorSafetySchema = z.object({
  safetyStockQuantity: quantitySchema,
  donorReviewPeriodDays: quantitySchema.optional(),
  averageDailyUsage: z.number().nullable(),
});

const URGENCY_TIER_ORDER: Readonly<Record<UrgencyTier, number>> = {
  CRITICAL_IMMINENT: 0,
  HIGH: 1,
  MODERATE: 2,
  LOW: 3,
};

function dedupeRejections(
  rejections: readonly StructuredRejection[],
): readonly StructuredRejection[] {
  const seen = new Set<string>();
  const out: StructuredRejection[] = [];
  for (const r of rejections) {
    const key = `${r.code}:${r.message}`;
    if (!seen.has(key)) {
      seen.add(key);
      out.push(r);
    }
  }
  return out;
}

function dedupeExplanations(
  explanations: readonly StructuredExplanation[],
): readonly StructuredExplanation[] {
  const seen = new Set<string>();
  const out: StructuredExplanation[] = [];
  for (const e of explanations) {
    const key = `${e.code}:${e.message}`;
    if (!seen.has(key)) {
      seen.add(key);
      out.push(e);
    }
  }
  return out;
}

function evaluateSingleDonorCandidate(params: {
  readonly asOf: string;
  readonly donor: CandidateDonorInput;
  readonly recipient: RecipientRedistributionInput["recipient"];
  readonly config: RedistributionConfig;
}): DonorEvaluationResult {
  const { asOf, donor, recipient, config } = params;

  const rejections: StructuredRejection[] = [];
  const explanations: StructuredExplanation[] = [];

  // Hard Constraint Group A: Facility eligibility (Responsibility 2)
  rejections.push(
    ...validateFacilityEligibility(donor.facility, recipient.facility),
  );

  // Hard Constraint Group B: Medicine identity, strength, dosage form (Responsibilities 3 & 4)
  rejections.push(
    ...validateMedicineCompatibility(recipient.medicine, donor.medicine),
  );

  // Hard Constraint Group C: Storage, cold-chain, handling compatibility (Responsibility 11)
  const capabilityAssessment = assessStorageAndHandlingCompatibility(
    recipient.medicine,
    recipient.facility,
    donor.transportProfile,
  );
  rejections.push(...capabilityAssessment.rejections);
  explanations.push(...capabilityAssessment.explanations);

  // Hard Constraint Group D: Route, ETA, cold-chain transit limit, delivery deadline (Responsibilities 11 & 12)
  const transportAssessment = evaluateTransportAndDeadline({
    asOf,
    donorFacility: donor.facility,
    recipient,
    route: donor.route,
    transportTiming: donor.transportTiming,
    transportProfile: donor.transportProfile,
    config,
  });
  rejections.push(...transportAssessment.rejections);
  explanations.push(...transportAssessment.explanations);

  // Hard Constraint Group E: Batch quality, expiry, usable inventory, reservations, donor safety stock (Responsibilities 5–8)
  const inventoryAssessment = evaluateDonorInventoryAndSurplus(
    donor,
    asOf,
    config,
  );
  rejections.push(...inventoryAssessment.rejections);
  explanations.push(...inventoryAssessment.explanations);

  // Responsibility 10: Recipient transfer need evaluated at expected arrival
  const recipientNeedAssessment = evaluateRecipientNeedAtArrival(
    recipient,
    asOf,
    transportAssessment.transport.expectedArrivalAt,
  );
  explanations.push(...recipientNeedAssessment.explanations);

  if (recipientNeedAssessment.need.recipientNeedQuantity <= 0) {
    rejections.push({
      code: "RECIPIENT_NO_TRANSFER_NEED",
      category: "RECIPIENT_NEED",
      message: `Recipient ${recipient.facility.code} has no projected deficit at expected arrival (${transportAssessment.transport.expectedArrivalAt ?? asOf}).`,
      metrics: {
        projectedStockAtArrival:
          recipientNeedAssessment.need.projectedStockAtArrival,
        targetStockQuantity: recipientNeedAssessment.need.targetStockQuantity,
      },
    });
  }

  // Responsibility 9: Transferable quantity & FEFO batch allocation
  const allocation = allocateTransferableBatchesFEFO({
    fefoBatches: inventoryAssessment.fefoBatches,
    donorSurplusQuantity: inventoryAssessment.inventory.donorSurplusQuantity,
    recipientNeedQuantity: recipientNeedAssessment.need.recipientNeedQuantity,
    arrivalDaysFromAsOf: recipientNeedAssessment.need.arrivalDaysFromAsOf,
    expectedArrivalAt: transportAssessment.transport.expectedArrivalAt ?? asOf,
    recipient,
    maxUnitsPerTrip: donor.transportProfile?.maxUnitsPerTrip ?? null,
    minTransferQuantity: config.minTransferQuantity,
  });
  rejections.push(...allocation.rejections);
  explanations.push(...allocation.explanations);

  const requiresHumanReview =
    allocation.requiresHumanReview ||
    transportAssessment.requiresHumanReview ||
    capabilityAssessment.requiresHumanReview;

  const allExcludedBatches = [
    ...inventoryAssessment.excludedBatches,
    ...allocation.shelfLifeExcludedBatches,
  ];

  const finalRejections = dedupeRejections(rejections);
  const feasible =
    finalRejections.length === 0 &&
    allocation.transferQuantity >= config.minTransferQuantity;

  const effectiveTransferQty = feasible ? allocation.transferQuantity : 0;

  // Transport cost (integer minor units; costPerUnitMinor is null when transferQty <= 0)
  const costAssessment = calculateTransportCost({
    medicine: recipient.medicine,
    route: transportAssessment.route,
    transportProfile: donor.transportProfile,
    transferQuantity: effectiveTransferQty,
    totalEtaMinutes: transportAssessment.transport.totalEtaMinutes,
  });
  explanations.push(...costAssessment.explanations);

  // Update donor post-transfer residual stock safety ratio.
  const postTransferMinProjectedStock = Math.max(
    0,
    inventoryAssessment.inventory.minProjectedDonorStockOverHorizon -
      effectiveTransferQty,
  );
  const postTransferSafetyBufferRatio =
    inventoryAssessment.inventory.donorSafetyStock > 0
      ? Math.round(
          (postTransferMinProjectedStock /
            inventoryAssessment.inventory.donorSafetyStock) *
            10_000,
        ) / 10_000
      : postTransferMinProjectedStock > 0
        ? 2
        : 0;

  const updatedDonorInventory = {
    ...inventoryAssessment.inventory,
    postTransferMinProjectedStock,
    postTransferSafetyBufferRatio,
  };

  // Add rejection items into structured explanations as well so explanationCodes is complete.
  for (const r of finalRejections) {
    explanations.push({
      code: r.code,
      category: r.category,
      severity: "CRITICAL",
      message: r.message,
      metrics: r.metrics,
    });
  }

  if (feasible) {
    explanations.push({
      code: "DONOR_ELIGIBLE",
      category: "RANKING",
      severity: "INFO",
      message: `Donor ${donor.facility.code} passed all hard constraints with transferable quantity ${effectiveTransferQty} units.`,
      metrics: {
        transferQuantity: effectiveTransferQty,
        requiresHumanReview,
      },
    });
  }

  const finalExplanations = dedupeExplanations(explanations);
  const rejectionCodes = Array.from(
    new Set(finalRejections.map((r) => r.code)),
  );
  const explanationCodes = Array.from(
    new Set(finalExplanations.map((e) => e.code)),
  );

  return {
    donorFacilityId: donor.facility.id,
    donorFacilityCode: donor.facility.code,
    donorFacilityName: donor.facility.name,
    feasible,
    feasibilityStatus: !feasible
      ? "REJECTED"
      : requiresHumanReview
        ? "ELIGIBLE_REQUIRES_HUMAN_REVIEW"
        : "ELIGIBLE",
    requiresHumanReview: feasible ? requiresHumanReview : false,
    transferQuantity: effectiveTransferQty,
    cappedByVehicleCapacity: allocation.cappedByVehicleCapacity,
    recipientNeed: recipientNeedAssessment.need,
    donorInventory: updatedDonorInventory,
    batchAllocations: feasible ? allocation.batchAllocations : [],
    excludedBatches: allExcludedBatches,
    route: transportAssessment.route,
    transport: transportAssessment.transport,
    cost: costAssessment.cost,
    rankPosition: null,
    rankScore: null,
    rankingCompleteness: null,
    rankingFactors: [],
    rejections: finalRejections,
    rejectionCodes,
    explanations: finalExplanations,
    explanationCodes,
  };
}

/**
 * Evaluates all candidate donors for a single recipient medicine requirement.
 * Hard constraints are strictly enforced before transparent weighted ranking.
 */
export function evaluateRedistributionForRecipient(
  input: RecipientRedistributionInput,
  configOverrides?: PartialRedistributionConfig,
): RecipientRedistributionResult {
  const config = createRedistributionConfig(configOverrides);
  const { asOf, recipient, candidateDonors } = input;

  if (Number.isNaN(Date.parse(asOf))) {
    throw new Error(`Invalid asOf timestamp: "${asOf}"`);
  }

  z.iso.datetime({ offset: true }).parse(asOf);
  recipientSafetySchema.parse(recipient);
  const donorIds = new Set<string>();
  const batchIds = new Set<string>();
  for (const donor of candidateDonors) {
    donorSafetySchema.parse(donor);
    if (donorIds.has(donor.facility.id))
      throw new Error("Duplicate candidate donor.");
    donorIds.add(donor.facility.id);
    for (const batch of donor.batches) {
      if (batchIds.has(batch.id)) throw new Error("Duplicate donor batch.");
      batchIds.add(batch.id);
    }
  }

  const baselineNeedCheck = evaluateRecipientNeedAtArrival(
    recipient,
    asOf,
    asOf,
  );
  const alreadyStockedOut = baselineNeedCheck.need.alreadyStockedOut;
  const stockoutRescueMode = alreadyStockedOut;

  const topExplanations: StructuredExplanation[] = [
    ...baselineNeedCheck.explanations,
  ];

  // Validate recipient facility & medicine active state up front.
  if (!isFacilityActive(recipient.facility)) {
    topExplanations.push({
      code: "RECIPIENT_FACILITY_INACTIVE",
      category: "FACILITY",
      severity: "CRITICAL",
      message: `Recipient facility ${recipient.facility.code} is not ACTIVE (status: ${recipient.facility.status}).`,
      metrics: {
        recipientFacilityId: recipient.facility.id,
        status: recipient.facility.status,
      },
    });
    const deduped = dedupeExplanations(topExplanations);
    return {
      asOf,
      recipientFacilityId: recipient.facility.id,
      recipientFacilityCode: recipient.facility.code,
      medicineId: recipient.medicine.id,
      medicineCanonicalCode: recipient.medicine.canonicalCode,
      feasibilityStatus: "INELIGIBLE_RECIPIENT",
      alreadyStockedOut,
      stockoutRescueMode,
      requiresHumanReview: false,
      baselineRecipientNeedQuantity:
        baselineNeedCheck.need.recipientNeedQuantity,
      bestTransferQuantity: 0,
      totalAvailableTransferQuantityAcrossEligibleDonors: 0,
      eligibleDonors: [],
      rejectedDonors: [],
      rankingWeightsUsed: config.weights,
      explanationCodes: Array.from(new Set(deduped.map((e) => e.code))),
      explanations: deduped,
      assumptions: buildAssumptions(config),
    };
  }

  if (!recipient.medicine.active) {
    topExplanations.push({
      code: "MEDICINE_INACTIVE",
      category: "MEDICINE_COMPATIBILITY",
      severity: "CRITICAL",
      message: `Requested medicine ${recipient.medicine.canonicalCode} is inactive.`,
      metrics: { medicineId: recipient.medicine.id },
    });
    const deduped = dedupeExplanations(topExplanations);
    return {
      asOf,
      recipientFacilityId: recipient.facility.id,
      recipientFacilityCode: recipient.facility.code,
      medicineId: recipient.medicine.id,
      medicineCanonicalCode: recipient.medicine.canonicalCode,
      feasibilityStatus: "INELIGIBLE_RECIPIENT",
      alreadyStockedOut,
      stockoutRescueMode,
      requiresHumanReview: false,
      baselineRecipientNeedQuantity:
        baselineNeedCheck.need.recipientNeedQuantity,
      bestTransferQuantity: 0,
      totalAvailableTransferQuantityAcrossEligibleDonors: 0,
      eligibleDonors: [],
      rejectedDonors: [],
      rankingWeightsUsed: config.weights,
      explanationCodes: Array.from(new Set(deduped.map((e) => e.code))),
      explanations: deduped,
      assumptions: buildAssumptions(config),
    };
  }

  const evaluated = candidateDonors.map((donor) =>
    evaluateSingleDonorCandidate({ asOf, donor, recipient, config }),
  );

  const rawEligible = evaluated.filter((d) => d.feasible);
  const rejectedDonors = evaluated
    .filter((d) => !d.feasible)
    .sort((a, b) => a.donorFacilityId.localeCompare(b.donorFacilityId));

  // Rank ONLY feasible donors.
  const eligibleDonors = rankEligibleDonors({
    eligibleCandidates: rawEligible,
    weights: config.weights,
    stockoutRescueMode,
  });

  const bestDonor = eligibleDonors[0] ?? null;
  const bestTransferQuantity = bestDonor ? bestDonor.transferQuantity : 0;
  const totalAvailableTransferQuantityAcrossEligibleDonors =
    eligibleDonors.reduce((sum, d) => sum + d.transferQuantity, 0);
  const requiresHumanReview = eligibleDonors.some((d) => d.requiresHumanReview);

  // Determine aggregate feasibility status.
  const anyNeedAtAnyArrival =
    baselineNeedCheck.need.recipientNeedQuantity > 0 ||
    evaluated.some((d) => (d.recipientNeed?.recipientNeedQuantity ?? 0) > 0);

  let feasibilityStatus: FeasibilityStatus;
  if (!anyNeedAtAnyArrival) {
    feasibilityStatus = "NO_NEED";
    topExplanations.push({
      code: "RECIPIENT_NO_TRANSFER_NEED",
      category: "RECIPIENT_NEED",
      severity: "INFO",
      message: `Recipient ${recipient.facility.code} has no projected transfer need.`,
    });
  } else if (eligibleDonors.length === 0) {
    feasibilityStatus = "NO_FEASIBLE_DONOR";
  } else if (eligibleDonors.every((d) => d.requiresHumanReview)) {
    feasibilityStatus = "REQUIRES_HUMAN_REVIEW";
  } else if (
    bestDonor &&
    bestDonor.recipientNeed &&
    bestDonor.transferQuantity >= bestDonor.recipientNeed.recipientNeedQuantity
  ) {
    feasibilityStatus = "FEASIBLE";
  } else {
    feasibilityStatus = "PARTIAL_COVERAGE";
  }

  // Collect all unique explanation codes across request + candidates.
  const allCodeSet = new Set<ExplanationCodeId>(
    topExplanations.map((e) => e.code),
  );
  for (const d of [...eligibleDonors, ...rejectedDonors]) {
    for (const code of d.explanationCodes) {
      allCodeSet.add(code);
    }
  }

  const dedupedTop = dedupeExplanations(topExplanations);

  return {
    asOf,
    recipientFacilityId: recipient.facility.id,
    recipientFacilityCode: recipient.facility.code,
    medicineId: recipient.medicine.id,
    medicineCanonicalCode: recipient.medicine.canonicalCode,
    feasibilityStatus,
    alreadyStockedOut,
    stockoutRescueMode,
    requiresHumanReview,
    baselineRecipientNeedQuantity: baselineNeedCheck.need.recipientNeedQuantity,
    bestTransferQuantity,
    totalAvailableTransferQuantityAcrossEligibleDonors,
    eligibleDonors,
    rejectedDonors,
    rankingWeightsUsed: config.weights,
    explanationCodes: Array.from(allCodeSet),
    explanations: dedupedTop,
    assumptions: buildAssumptions(config),
  };
}

/**
 * Evaluates multiple recipients competing for a shared pool of candidate donors.
 * Per IMPLEMENTATION_CONTRACT.md §11:
 * - Recipients are prioritized lexicographically by UrgencyTier, then emergencyPriorityScore DESC.
 * - Each selected donor's allocated batch quantities are reserved in-memory before evaluating
 *   subsequent recipients so donor safety stock and batch balances are never oversubscribed.
 */
export function evaluateMultiRecipientRedistribution(
  input: MultiRecipientRedistributionInput,
  configOverrides?: PartialRedistributionConfig,
): MultiRecipientRedistributionResult {
  const config = createRedistributionConfig(configOverrides);
  const {
    asOf,
    recipients,
    donorPool,
    routeMatrix,
    transportProfileMatrix,
    transportTimingMatrix,
  } = input;

  // Deep-clone working donor batch reservation state (pure in-memory, zero mutation of inputs).
  const workingReservedByBatchId = new Map<UUID, number>();
  for (const donor of donorPool) {
    for (const batch of donor.batches) {
      workingReservedByBatchId.set(batch.id, batch.reservedQuantity);
    }
  }

  // Sort recipients by urgency tier ASC, emergencyPriorityScore DESC, facilityId ASC.
  const orderedRecipients = [...recipients].sort((a, b) => {
    const tierA = URGENCY_TIER_ORDER[a.urgencyTier ?? "LOW"];
    const tierB = URGENCY_TIER_ORDER[b.urgencyTier ?? "LOW"];
    if (tierA !== tierB) return tierA - tierB;
    const scoreA = Math.min(1, Math.max(0, a.emergencyPriorityScore ?? 0));
    const scoreB = Math.min(1, Math.max(0, b.emergencyPriorityScore ?? 0));
    if (scoreA !== scoreB) return scoreB - scoreA;
    return a.facility.id.localeCompare(b.facility.id);
  });

  const assignments: MultiRecipientAllocationAssignment[] = [];
  const globalCodes = new Set<ExplanationCodeId>();
  let contentionAdjusted = false;

  for (const recipient of orderedRecipients) {
    // Build current snapshot of donor pool with updated working batch reservations and route/profile lookups.
    const currentDonors: CandidateDonorInput[] = donorPool.map((donor) => {
      const pairKey = `${donor.facility.id}->${recipient.facility.id}`;
      const route =
        routeMatrix && pairKey in routeMatrix
          ? routeMatrix[pairKey]
          : donor.route;
      const transportProfile =
        transportProfileMatrix && pairKey in transportProfileMatrix
          ? transportProfileMatrix[pairKey]
          : donor.transportProfile;
      const transportTiming =
        transportTimingMatrix && pairKey in transportTimingMatrix
          ? transportTimingMatrix[pairKey]
          : donor.transportTiming;

      return {
        ...donor,
        route,
        transportProfile,
        transportTiming,
        batches: donor.batches.map((batch) => {
          const updatedReserved =
            workingReservedByBatchId.get(batch.id) ?? batch.reservedQuantity;
          return {
            ...batch,
            reservedQuantity: updatedReserved,
          };
        }),
      };
    });

    const result = evaluateRedistributionForRecipient(
      {
        asOf,
        recipient,
        candidateDonors: currentDonors,
      },
      config,
    );

    for (const code of result.explanationCodes) {
      globalCodes.add(code);
    }

    const selectedDonor = result.eligibleDonors[0] ?? null;
    let allocatedTransferQuantity = 0;

    if (selectedDonor && selectedDonor.transferQuantity > 0) {
      allocatedTransferQuantity = selectedDonor.transferQuantity;
      for (const alloc of selectedDonor.batchAllocations) {
        const prev = workingReservedByBatchId.get(alloc.batchId) ?? 0;
        workingReservedByBatchId.set(
          alloc.batchId,
          prev + alloc.allocatedQuantity,
        );
      }
      if (orderedRecipients.length > 1) {
        contentionAdjusted = true;
      }
    }

    const effectiveNeed =
      selectedDonor?.recipientNeed?.recipientNeedQuantity ??
      result.baselineRecipientNeedQuantity;
    const remainingUnmetNeedQuantity = Math.max(
      0,
      effectiveNeed - allocatedTransferQuantity,
    );

    assignments.push({
      recipientFacilityId: recipient.facility.id,
      medicineId: recipient.medicine.id,
      urgencyTier: recipient.urgencyTier ?? "LOW",
      emergencyPriorityScore: recipient.emergencyPriorityScore ?? 0,
      result,
      selectedDonorFacilityId: selectedDonor?.donorFacilityId ?? null,
      allocatedTransferQuantity,
      remainingUnmetNeedQuantity,
    });
  }

  if (contentionAdjusted) {
    globalCodes.add("MULTI_RECIPIENT_CONTENTION_ADJUSTED");
  }

  // Compute remaining usable quantity per donor batch for auditability.
  const remainingDonorBatchUsable: Record<UUID, Quantity> = {};
  for (const donor of donorPool) {
    const donorAsOfDate = extractFacilityDateFromTimestamp(
      asOf,
      donor.facility.timezone,
    );
    for (const batch of donor.batches) {
      const updatedReserved =
        workingReservedByBatchId.get(batch.id) ?? batch.reservedQuantity;
      remainingDonorBatchUsable[batch.id] = computeAuthoritativeUsableQuantity(
        { ...batch, reservedQuantity: updatedReserved },
        donorAsOfDate,
      );
    }
  }

  return {
    asOf,
    assignments,
    remainingDonorBatchUsable,
    explanationCodes: Array.from(globalCodes),
  };
}

function buildAssumptions(config: RedistributionConfig): readonly string[] {
  return [
    "Hard eligibility, safety-stock, cold-chain, and delivery-deadline constraints are strictly applied before weighted ranking.",
    `Donor safety stock is protected across a default ${config.defaultDonorReviewPeriodDays}-day FEFO projection horizon (falling back to usable - safetyStock with DONOR_DEMAND_DATA_LIMITED when demand data is INSUFFICIENT).`,
    "Recipient need is evaluated at expected arrival time using confirmed inbound supply only; proposed transfers and draft POs are excluded.",
    "When recipient usable stock is zero, rescue mode activates (ALREADY_STOCKED_OUT) and feasible donors are ranked by minimum ETA.",
    "Transport costs are computed in integer minor units and labelled CONFIGURED_SIMULATION/INCOMPLETE unless a verified quote is supplied.",
  ];
}
