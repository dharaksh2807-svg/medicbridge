import type {
  ExpiryBatchInput,
  ExpiryPolicyConfig,
  RedistributionAssessment,
  RedistributionContext,
  RiskExplanation,
} from "./types";
import { z } from "zod";
import { calculateDaysUntilExpiry } from "./eligibility";
import { extractFacilityDateFromTimestamp } from "../forecasting/date-utils";

function isColdChainRequirement(requirement: string): boolean {
  return /COLD_CHAIN|REFRIGERATED|FROZEN/i.test(requirement);
}

export function evaluateRedistributionSuitability(
  batch: ExpiryBatchInput,
  daysUntilExpiry: number,
  potentiallyUnusedQuantity: number,
  context: RedistributionContext,
  policy: ExpiryPolicyConfig,
): RedistributionAssessment {
  z.object({
    expectedDeliveryDays: z.number().nonnegative(),
    expectedTransitMinutes: z.number().nonnegative().nullish(),
    expectedArrivalAt: z.iso.datetime({ offset: true }).optional(),
    recipientTimezone: z.string().min(1).optional(),
    recipientDailyConsumptionRate: z.number().nullable(),
    minRemainingShelfLifeAtArrivalDays: z.number().nonnegative().nullish(),
  }).parse(context);
  z.number().nonnegative().nullish().parse(batch.maxColdChainTransitMinutes);
  if (
    context.expectedArrivalAt !== undefined &&
    context.recipientTimezone === undefined
  ) {
    throw new Error("Exact arrival requires the recipient facility timezone.");
  }
  const blockers: RiskExplanation[] = [];
  const notes: RiskExplanation[] = [];

  const expectedDeliveryDays = Math.max(0, context.expectedDeliveryDays);
  const calendarDaysUntilExpiryAtArrival =
    context.expectedArrivalAt !== undefined
      ? calculateDaysUntilExpiry(
          batch.expiryDate,
          extractFacilityDateFromTimestamp(
            context.expectedArrivalAt,
            context.recipientTimezone,
          ),
        )
      : daysUntilExpiry - Math.floor(expectedDeliveryDays);
  const remainingShelfLifeAtArrivalDays = Math.max(
    0,
    calendarDaysUntilExpiryAtArrival + 1,
  );

  let requiresHumanReview = false;

  // Phase 2K C-04: Unconditionally block batches that expire before arrival,
  // even when shelf-life policy or recipient demand rate is null.
  if (calendarDaysUntilExpiryAtArrival < 0) {
    blockers.push({
      code: "EXPIRES_BEFORE_ARRIVAL",
      severity: "CRITICAL",
      message: `Batch expiry date precedes the recipient's expected local arrival date by ${Math.abs(calendarDaysUntilExpiryAtArrival)} day(s).`,
      metrics: {
        daysUntilExpiry,
        expectedDeliveryDays,
        remainingShelfLifeAtArrivalDays,
      },
    });
  } else if (
    context.minRemainingShelfLifeAtArrivalDays === null ||
    context.minRemainingShelfLifeAtArrivalDays === undefined
  ) {
    requiresHumanReview = true;
    notes.push({
      code: "SHELF_LIFE_POLICY_MISSING",
      severity: "WARNING",
      message:
        "Recipient minimum remaining shelf-life policy is not configured; human review required before redistribution.",
      metrics: { remainingShelfLifeAtArrivalDays },
    });
  } else if (
    remainingShelfLifeAtArrivalDays < context.minRemainingShelfLifeAtArrivalDays
  ) {
    blockers.push({
      code: "INSUFFICIENT_POST_DELIVERY_SHELF_LIFE",
      severity: "CRITICAL",
      message: `Remaining shelf life at arrival (${remainingShelfLifeAtArrivalDays}d) is below recipient minimum (${context.minRemainingShelfLifeAtArrivalDays}d).`,
      metrics: {
        expectedDeliveryDays,
        remainingShelfLifeAtArrivalDays,
        minRequiredDays: context.minRemainingShelfLifeAtArrivalDays,
      },
    });
  }

  // Phase 2K C-03: Fail closed when storage requirements exist and transport or recipient capabilities are omitted.
  const requiredStorage = batch.storageRequirements ?? [];
  if (requiredStorage.length > 0) {
    const transportStorage = context.transportSupportedStorage;
    const recipientStorage = context.recipientSupportedStorage;

    if (transportStorage === undefined || recipientStorage === undefined) {
      requiresHumanReview = true;
      notes.push({
        code: "STORAGE_CAPABILITY_UNVERIFIED",
        severity: "WARNING",
        message: `Storage capabilities unverified for required storage [${requiredStorage.join(", ")}] (transport=${transportStorage === undefined ? "UNVERIFIED" : "PROVIDED"}, recipient=${recipientStorage === undefined ? "UNVERIFIED" : "PROVIDED"}); failing closed for human review.`,
        metrics: {
          transportUnverified: transportStorage === undefined,
          recipientUnverified: recipientStorage === undefined,
          requiredStorageCount: requiredStorage.length,
        },
      });
    }

    const missingTransport = transportStorage
      ? requiredStorage.filter((req) => !transportStorage.includes(req))
      : [];
    const missingRecipient = recipientStorage
      ? requiredStorage.filter((req) => !recipientStorage.includes(req))
      : [];

    if (missingTransport.length > 0 || missingRecipient.length > 0) {
      blockers.push({
        code: "STORAGE_REQUIREMENT_MISMATCH",
        severity: "CRITICAL",
        message: `Storage requirements not met (transport missing: [${missingTransport.join(", ")}], recipient missing: [${missingRecipient.join(", ")}]).`,
        metrics: {
          missingTransportCount: missingTransport.length,
          missingRecipientCount: missingRecipient.length,
        },
      });
    }

    const requiresColdChain = requiredStorage.some(isColdChainRequirement);
    if (requiresColdChain && batch.maxColdChainTransitMinutes == null) {
      requiresHumanReview = true;
      notes.push({
        code: "COLD_CHAIN_TRANSIT_UNVERIFIED",
        severity: "WARNING",
        message:
          "Cold-chain transit limit is unconfigured. Human review is required before redistribution.",
      });
    }
    if (
      requiresColdChain &&
      batch.maxColdChainTransitMinutes !== null &&
      batch.maxColdChainTransitMinutes !== undefined
    ) {
      if (
        context.expectedTransitMinutes !== null &&
        context.expectedTransitMinutes !== undefined
      ) {
        if (context.expectedTransitMinutes > batch.maxColdChainTransitMinutes) {
          blockers.push({
            code: "COLD_CHAIN_TRANSIT_LIMIT_EXCEEDED",
            severity: "CRITICAL",
            message: `Expected transit duration (${context.expectedTransitMinutes} min) exceeds cold-chain limit (${batch.maxColdChainTransitMinutes} min).`,
            metrics: {
              expectedTransitMinutes: context.expectedTransitMinutes,
              maxColdChainTransitMinutes: batch.maxColdChainTransitMinutes,
            },
          });
        }
      } else if (
        expectedDeliveryDays * 1440 >
        batch.maxColdChainTransitMinutes
      ) {
        requiresHumanReview = true;
        notes.push({
          code: "COLD_CHAIN_TRANSIT_UNVERIFIED",
          severity: "WARNING",
          message: `Cold-chain transit duration is unverified while expectedDeliveryDays (${expectedDeliveryDays}d) may exceed maxColdChainTransitMinutes (${batch.maxColdChainTransitMinutes} min); failing closed for human review.`,
          metrics: {
            expectedDeliveryDays,
            maxColdChainTransitMinutes: batch.maxColdChainTransitMinutes,
          },
        });
      }
    }
  }

  // Phase 2K C-03: Fail closed when active handling restrictions exist and capabilities are omitted.
  const activeRestrictions = (batch.handlingRestrictions ?? []).filter(
    (r) => r !== "NONE",
  );
  if (activeRestrictions.length > 0) {
    const transportHandling = context.transportHandlingCapabilities;
    const recipientHandling = context.recipientHandlingCapabilities;

    if (transportHandling === undefined || recipientHandling === undefined) {
      requiresHumanReview = true;
      notes.push({
        code: "HANDLING_CAPABILITY_UNVERIFIED",
        severity: "WARNING",
        message: `Handling capabilities unverified for restrictions [${activeRestrictions.join(", ")}] (transport=${transportHandling === undefined ? "UNVERIFIED" : "PROVIDED"}, recipient=${recipientHandling === undefined ? "UNVERIFIED" : "PROVIDED"}); failing closed for human review.`,
        metrics: {
          transportUnverified: transportHandling === undefined,
          recipientUnverified: recipientHandling === undefined,
          activeRestrictionCount: activeRestrictions.length,
        },
      });
    }

    const missingTransport = transportHandling
      ? activeRestrictions.filter((r) => !transportHandling.includes(r))
      : [];
    const missingRecipient = recipientHandling
      ? activeRestrictions.filter((r) => !recipientHandling.includes(r))
      : [];

    if (missingTransport.length > 0 || missingRecipient.length > 0) {
      blockers.push({
        code: "HANDLING_RESTRICTION_MISMATCH",
        severity: "CRITICAL",
        message: `Handling restrictions not met (transport missing: [${missingTransport.join(", ")}], recipient missing: [${missingRecipient.join(", ")}]).`,
        metrics: {
          missingTransportCount: missingTransport.length,
          missingRecipientCount: missingRecipient.length,
        },
      });
    }
  }

  const unusedWholeUnits = Math.floor(Math.max(0, potentiallyUnusedQuantity));
  const recipientAdu = context.recipientDailyConsumptionRate;
  let recipientProjectedConsumableQuantity: number | null = null;
  let maxRedistributableQuantity = unusedWholeUnits;

  if (recipientAdu !== null && recipientAdu > 0) {
    const usableDays = remainingShelfLifeAtArrivalDays;
    recipientProjectedConsumableQuantity = Math.floor(
      usableDays * recipientAdu,
    );
    maxRedistributableQuantity = Math.min(
      unusedWholeUnits,
      recipientProjectedConsumableQuantity,
    );

    if (
      unusedWholeUnits >= policy.minRedistributionQuantity &&
      maxRedistributableQuantity < policy.minRedistributionQuantity
    ) {
      blockers.push({
        code: "RECIPIENT_CANNOT_CONSUME_IN_TIME",
        severity: "WARNING",
        message: `Recipient can consume at most ${recipientProjectedConsumableQuantity} units before expiry, below minimum redistribution threshold (${policy.minRedistributionQuantity}).`,
        metrics: {
          recipientAdu,
          usableDays,
          recipientProjectedConsumableQuantity,
        },
      });
    }
  } else {
    notes.push({
      code: "RECIPIENT_DEMAND_UNKNOWN",
      severity: "WARNING",
      message:
        "Recipient daily consumption rate is unknown or zero; demand-based shelf-life cap skipped.",
    });
  }

  if (
    blockers.length > 0 ||
    maxRedistributableQuantity < policy.minRedistributionQuantity
  ) {
    return {
      status: "UNSUITABLE",
      requiresHumanReview: false,
      remainingShelfLifeAtArrivalDays,
      recipientProjectedConsumableQuantity,
      maxRedistributableQuantity: 0,
      recommendedRedistributionQuantity: 0,
      blockers,
      notes,
    };
  }

  if (requiresHumanReview) {
    return {
      status: "UNKNOWN",
      requiresHumanReview: true,
      remainingShelfLifeAtArrivalDays,
      recipientProjectedConsumableQuantity,
      maxRedistributableQuantity,
      recommendedRedistributionQuantity: 0,
      blockers,
      notes,
    };
  }

  notes.push({
    code: "SUITABLE_FOR_REDISTRIBUTION",
    severity: "INFO",
    message: `Batch can safely redistribute up to ${maxRedistributableQuantity} units with ${remainingShelfLifeAtArrivalDays}d shelf life remaining at arrival.`,
    metrics: {
      recommendedRedistributionQuantity: maxRedistributableQuantity,
      remainingShelfLifeAtArrivalDays,
    },
  });

  return {
    status: "SUITABLE",
    requiresHumanReview: false,
    remainingShelfLifeAtArrivalDays,
    recipientProjectedConsumableQuantity,
    maxRedistributableQuantity,
    recommendedRedistributionQuantity: maxRedistributableQuantity,
    blockers,
    notes,
  };
}
