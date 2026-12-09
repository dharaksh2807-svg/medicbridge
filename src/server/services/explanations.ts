import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { uuidSchema } from "@/contracts/common";
import {
  explanationFactBundleSchema,
  type ExplanationFactBundle,
  type ExplanationOutput,
} from "@/contracts/explanations";
import {
  computeFactBundleHash,
  redactFactBundleForVisibility,
} from "@/domain/explanations";
import { createOptionalGeminiProviderFromEnv } from "@/server/providers/gemini-explanation-provider";
import { requireScope } from "@/server/permissions/policy";
import { ApiFailure } from "@/server/api/errors";
import { redistributionDetail } from "./redistribution";
import { batchDTO } from "./dto";
import { readCachedExplanation } from "./explanation-cache";
import { requestExplanationOrchestrator } from "./explanation-circuit";
import { toJsonObject } from "@/server/db/json";
import { getIntelligenceCalculation } from "./intelligence";
import {
  dateOnly,
  facilityDate,
  exists,
  readSnapshot,
  type ServiceContext,
} from "./context";

/**
 * Strict server-side explanation request schema.
 * Accepts ONLY authoritative entity IDs (never client-supplied fact bundles)
 * to prevent client-controlled facts from contaminating persisted explanations.
 * Preserves Phase 3H `{ recommendationId }` compatibility while supporting
 * `{ transferId }` and optional `mode`.
 */
export const secureExplanationRequestSchema = z
  .object({
    recommendationId: uuidSchema.optional(),
    transferId: uuidSchema.optional(),
    mode: z.enum(["AUTO", "DETERMINISTIC_ONLY"]).default("AUTO"),
  })
  .strict()
  .refine(
    (v) => Boolean(v.recommendationId) !== Boolean(v.transferId),
    "Provide exactly one of recommendationId or transferId.",
  );

export type SecureExplanationResponse = ExplanationOutput & {
  id: string;
  explanationId: string;
  cached: boolean;
  text: string;
  facts: Record<string, unknown>;
  createdAt: string;
};

function visibilityScopeTag(ctx: ServiceContext): string {
  if (ctx.actor.roles.includes("PLATFORM_ADMIN")) return "PLATFORM_ADMIN";
  const sorted = [...new Set(ctx.actor.facilityIds)].sort().join(",");
  return createHash("sha256")
    .update(`scope:${sorted}`)
    .digest("hex")
    .slice(0, 16);
}

async function buildAuthoritativeRecommendationBundle(
  ctx: ServiceContext,
  recommendationId: string,
): Promise<ExplanationFactBundle> {
  // Enforces facility scope and ownership (403/404) via verified Phase 3H service
  const detail = await redistributionDetail(ctx, recommendationId);
  const rec = detail.recommendation;

  return readSnapshot(ctx, async (tx) => {
    const now = ctx.clock.now();
    const [recipient, medicine, policy] = await Promise.all([
      tx.facility.findUnique({ where: { id: rec.recipientFacilityId } }),
      tx.medicine.findUnique({ where: { id: rec.medicineId } }),
      tx.stockPolicy.findUnique({
        where: {
          facilityId_medicineId: {
            facilityId: rec.recipientFacilityId,
            medicineId: rec.medicineId,
          },
        },
      }),
    ]);

    const calculation = await getIntelligenceCalculation(
      ctx,
      rec.recipientFacilityId,
      rec.medicineId,
    );
    const recipientFac = exists(recipient);
    const med = exists(medicine);
    const usableQty = detail.recipientContext.usableAvailableQuantity;
    const inboundQty = detail.recipientContext.confirmedInboundQuantity;
    const asOfIso = now.toISOString();
    const asOfDate = facilityDate(now, recipientFac.timezone);

    const bestFeasible = rec.candidates.find((c) => c.feasible) ?? null;
    const primaryCandidate = bestFeasible ?? rec.candidates[0] ?? null;
    const isRejectedOnly = !bestFeasible && rec.candidates.length > 0;
    const explanationType = isRejectedOnly
      ? "REJECTED_DONOR"
      : "DONOR_SELECTION";

    const isAdmin = ctx.actor.roles.includes("PLATFORM_ADMIN");
    const canSeeDonor =
      primaryCandidate !== null &&
      (isAdmin ||
        ctx.actor.facilityIds.includes(primaryCandidate.donorFacility.id));

    const donorFacility = primaryCandidate
      ? {
          id: primaryCandidate.donorFacility.id,
          code: primaryCandidate.donorFacility.code,
          name: primaryCandidate.donorFacility.name,
          type: primaryCandidate.donorFacility.type,
          status: primaryCandidate.donorFacility.status,
          storageCapabilities:
            primaryCandidate.donorFacility.storageCapabilities,
        }
      : null;

    const allocations =
      primaryCandidate && canSeeDonor
        ? (detail.candidateDetails[primaryCandidate.donorFacility.id]
            ?.batchDetails ?? [])
        : [];
    const donorBatches = allocations.length
      ? await tx.medicineBatch.findMany({
          where: {
            id: { in: allocations.map((b) => b.batchId) },
            facilityId: donorFacility?.id,
          },
          include: { facility: { select: { timezone: true } } },
        })
      : [];
    const donorBatchById = new Map(donorBatches.map((b) => [b.id, b]));
    const batches = allocations.flatMap((b, idx) => {
      const row = donorBatchById.get(b.batchId);
      if (!row) return [];
      return [
        {
          batchId: row.id,
          batchNumber: row.batchNumber,
          expiryDate: dateOnly(row.expiryDate),
          qualityStatus: row.qualityStatus,
          usableQuantity: batchDTO(row, row.facility.timezone, now)
            .usableAvailableQuantity,
          allocatedQuantity: b.quantity,
          fefoRank: idx + 1,
        },
      ];
    });

    const constraintsPassed = primaryCandidate?.feasible
      ? [
          {
            code: "DONOR_ELIGIBLE",
            category: "ELIGIBILITY" as const,
            severity: "INFO" as const,
            summary: `Donor ${primaryCandidate.donorFacility.code} passes the configured hard eligibility checks. Review policy and uncertainty warnings.`,
            metrics: {
              transferableQuantity: primaryCandidate.transferableQuantity,
            },
          },
        ]
      : [];

    const constraintsFailed = (primaryCandidate?.rejectionCodes ?? []).map(
      (code) => ({
        code,
        category: "ELIGIBILITY" as const,
        severity: "WARNING" as const,
        summary: `Candidate donor rejected with code ${code}.`,
        metrics: {},
      }),
    );

    const bundle: ExplanationFactBundle = {
      schemaVersion: "1.0",
      explanationType,
      asOf: asOfIso,
      recommendationId: rec.id,
      transferId: null,
      transferCode: null,
      purchaseOrderId: null,
      recipientFacility: {
        id: recipientFac.id,
        code: recipientFac.code,
        name: recipientFac.name,
        type: recipientFac.type,
        timezone: recipientFac.timezone,
        storageCapabilities: recipientFac.storageCapabilities,
      },
      donorFacility,
      medicineAndBatch: {
        medicineId: med.id,
        canonicalCode: med.canonicalCode,
        displayName: med.displayName,
        genericName: med.genericName,
        strength: med.strength,
        dosageForm: med.dosageForm,
        unitOfMeasure: med.unitOfMeasure,
        configuredCriticality: med.configuredCriticality,
        storageRequirements: med.storageRequirements,
        batches,
      },
      shortageCause: {
        primaryCause: rec.predictedStockoutAt
          ? "BASELINE_DEPLETION"
          : "REORDER_POINT_BREACH",
        urgencyTier: rec.priority,
        priorityScore: null,
        demandSurgeRatio: null,
        // Recommendation-wide codes include rejected donors. This section describes the recipient.
        reasonCodes: calculation.uncertaintyFlags,
      },
      stockoutPrediction: {
        usableAvailableQuantity: usableQty,
        confirmedInboundQuantity: inboundQty,
        openProposedQuantity: detail.recipientContext.openProposedQuantity,
        averageDailyUsage: detail.recipientContext.averageDailyUsage,
        forecastMethod: calculation.forecast.forecast.method,
        daysOfSupply: detail.recipientContext.daysOfSupply,
        isCurrentlyStockedOut: usableQty === 0,
        willStockoutWithinHorizon: Boolean(rec.predictedStockoutAt),
        projectedStockoutAt: rec.predictedStockoutAt,
        daysUntilStockout:
          calculation.forecast.predictedStockout.daysUntilStockout,
        safetyStockQuantity: policy?.safetyStockQuantity ?? null,
        safetyStockBreachAt: detail.recipientContext.safetyStockBreachAt,
        horizonDays: policy?.forecastHorizonDays ?? 14,
        dataQuality: detail.recipientContext.dataQuality,
        uncertaintyLevel:
          calculation.forecast.dataQualityIndicator.uncertaintyLevel,
        clinicalValidationStatus: "UNVALIDATED_PROTOTYPE_BASELINE",
        provenance: "ESTIMATED",
      },
      transferQuantity: {
        requiredQuantityAtArrival: rec.requiredQuantity,
        transferableQuantity: primaryCandidate?.transferableQuantity ?? null,
        recommendedTransferQuantity: primaryCandidate?.feasible
          ? Math.min(
              rec.requiredQuantity,
              primaryCandidate.transferableQuantity,
            )
          : null,
        cappedByVehicleCapacity: primaryCandidate
          ? (detail.candidateDetails[primaryCandidate.donorFacility.id]
              ?.cappedByVehicleCapacity ?? false)
          : false,
        maxUnitsPerTrip: null,
        suggestedOrderQuantity: null,
        supplierName: null,
        supplierLeadTimeDays: null,
        minimumOrderQuantity: null,
        packSize: null,
        unitOfMeasure: med.unitOfMeasure,
      },
      donorSafetyInformation: primaryCandidate
        ? {
            donorSafetyStockQuantity: null,
            donorReviewPeriodDays: null,
            donorMinProjectedStockOverHorizon: null,
            donorPostTransferResidualStock: null,
            donorSafetyProtected: primaryCandidate.feasible,
            donorDemandDataLimited:
              detail.candidateDetails[primaryCandidate.donorFacility.id]
                ?.donorDemandDataLimited ?? true,
            visibilityTier: canSeeDonor
              ? "SCOPED_FACILITY_DETAIL"
              : "AGGREGATED_CANDIDATE_SUMMARY",
            provenance: "SIMULATED",
          }
        : null,
      expiryInformation: {
        asOfFacilityDate: asOfDate,
        earliestBatchExpiryDate: batches[0]?.expiryDate ?? null,
        daysUntilExpiry: null,
        remainingShelfLifeAtArrivalDays: null,
        minRemainingShelfLifePolicyDays:
          policy?.minRemainingShelfLifeDays ?? null,
        shelfLifePolicyMissing: policy?.minRemainingShelfLifeDays == null,
        potentiallyUnusedQuantity: null,
        expiryExposureValueMinor: null,
        expiryRiskLevel: null,
        redistributionSuitability: primaryCandidate?.feasible
          ? "SUITABLE"
          : "UNSUITABLE",
        requiresHumanReview: detail.safety?.requiresHumanReview ?? true,
      },
      distance: primaryCandidate
        ? {
            straightLineDistanceKm:
              primaryCandidate.route.straightLineDistanceKm,
            roadDistanceKm: primaryCandidate.route.roadDistanceKm,
            routeSource: primaryCandidate.route.source,
            retrievedAt: primaryCandidate.route.retrievedAt,
            provenance:
              primaryCandidate.route.source === "OSRM"
                ? "ESTIMATED"
                : "SIMULATED",
          }
        : null,
      eta: primaryCandidate
        ? {
            preparationMinutes: primaryCandidate.transport.preparationMinutes,
            handlingMinutes: primaryCandidate.transport.handlingMinutes,
            travelMinutes: primaryCandidate.transport.travelMinutes,
            receivingMinutes: primaryCandidate.transport.receivingMinutes,
            totalEtaMinutes: primaryCandidate.transport.totalEtaMinutes,
            expectedArrivalAt: primaryCandidate.transport.expectedArrivalAt,
            originalExpectedArrivalAt: null,
            delayMinutes: null,
            isEstimate: true,
            provenance: "ESTIMATED",
          }
        : null,
      deliveryDeadline: primaryCandidate
        ? {
            deliveryDeadlineAt: primaryCandidate.transport.deliveryDeadlineAt,
            deliverySafetyBufferMinutes:
              policy?.deliverySafetyBufferMinutes ?? 180,
            deadlineMarginMinutes:
              primaryCandidate.transport.deadlineMarginMinutes,
            feasibility: primaryCandidate.transport.feasibility,
            isAlreadyStockedOutRescue: usableQty === 0,
          }
        : null,
      transportationCost: primaryCandidate
        ? {
            currency: primaryCandidate.cost.currency,
            fixedVehicleMinor: primaryCandidate.cost.fixedVehicleMinor,
            distanceCostMinor: primaryCandidate.cost.distanceCostMinor,
            handlingCostMinor: primaryCandidate.cost.handlingCostMinor,
            specialHandlingMinor: primaryCandidate.cost.specialHandlingMinor,
            coldChainCostMinor: primaryCandidate.cost.coldChainCostMinor,
            totalCostMinor: primaryCandidate.cost.totalCostMinor,
            costPerUnitMinor: primaryCandidate.cost.costPerUnitMinor,
            source: primaryCandidate.cost.source,
            provenance: "SIMULATED",
          }
        : null,
      constraintsPassed,
      constraintsFailed,
      recommendedNextAction: bestFeasible
        ? {
            actionCode: "PROPOSE_TRANSFER_FOR_HUMAN_APPROVAL",
            summary: `Propose transfer from ${bestFeasible.donorFacility.code} for human approval.`,
            requiredRoles: ["FACILITY_MANAGER", "INVENTORY_OFFICER"],
            requiresHumanApproval: true,
            isAutomatedExecutionPermitted: false,
          }
        : {
            actionCode: "INITIATE_PROCUREMENT_PROPOSAL",
            summary:
              "No feasible internal donor; initiate external procurement review.",
            requiredRoles: ["PROCUREMENT_OFFICER", "FACILITY_MANAGER"],
            requiresHumanApproval: true,
            isAutomatedExecutionPermitted: false,
          },
      uncertaintyAndProvenance: {
        hasSimulatedData: true,
        hasEstimatedData: true,
        missingFields:
          policy?.minRemainingShelfLifeDays == null
            ? ["minRemainingShelfLifeDays"]
            : [],
        mandatoryDisclosures: [
          "Synthetic prototype data only; ETAs and transport costs are estimated/simulated.",
        ],
      },
    };

    return explanationFactBundleSchema.parse(bundle);
  });
}

async function buildAuthoritativeTransferBundle(
  ctx: ServiceContext,
  transferId: string,
): Promise<ExplanationFactBundle> {
  return readSnapshot(ctx, async (tx) => {
    const tr = exists(
      await tx.transfer.findUnique({
        where: { id: transferId },
        include: {
          donorFacility: true,
          recipientFacility: true,
          medicine: true,
          transferLineBatch_transfer: true,
        },
      }),
    );

    const isAdmin = ctx.actor.roles.includes("PLATFORM_ADMIN");
    const hasDonorScope = ctx.actor.facilityIds.includes(tr.donorFacilityId);
    const hasRecipientScope = ctx.actor.facilityIds.includes(
      tr.recipientFacilityId,
    );
    if (!isAdmin && !hasDonorScope && !hasRecipientScope) {
      throw new ApiFailure(403, "FORBIDDEN", "Transfer access denied.");
    }

    const now = ctx.clock.now();
    const asOfIso = now.toISOString();
    const calculation =
      isAdmin || hasRecipientScope
        ? await getIntelligenceCalculation(
            ctx,
            tr.recipientFacilityId,
            tr.medicineId,
          )
        : null;
    const asOfDate = facilityDate(now, tr.recipientFacility.timezone);

    const bundle: ExplanationFactBundle = {
      schemaVersion: "1.0",
      explanationType: "DONOR_SELECTION",
      asOf: asOfIso,
      recommendationId: tr.recommendationId,
      transferId: tr.id,
      transferCode: tr.code,
      purchaseOrderId: null,
      recipientFacility: {
        id: tr.recipientFacility.id,
        code: tr.recipientFacility.code,
        name: tr.recipientFacility.name,
        type: tr.recipientFacility.type,
        timezone: tr.recipientFacility.timezone,
        storageCapabilities: tr.recipientFacility.storageCapabilities,
      },
      donorFacility: {
        id: tr.donorFacility.id,
        code: tr.donorFacility.code,
        name: tr.donorFacility.name,
        type: tr.donorFacility.type,
        status: tr.donorFacility.status,
        storageCapabilities: tr.donorFacility.storageCapabilities,
      },
      medicineAndBatch: {
        medicineId: tr.medicine.id,
        canonicalCode: tr.medicine.canonicalCode,
        displayName: tr.medicine.displayName,
        genericName: tr.medicine.genericName,
        strength: tr.medicine.strength,
        dosageForm: tr.medicine.dosageForm,
        unitOfMeasure: tr.medicine.unitOfMeasure,
        configuredCriticality: tr.medicine.configuredCriticality,
        storageRequirements: tr.medicine.storageRequirements,
        batches: [],
      },
      shortageCause: {
        primaryCause: "UNKNOWN_INSUFFICIENT_DATA",
        urgencyTier: tr.priority,
        priorityScore: null,
        demandSurgeRatio: null,
        reasonCodes: [`TRANSFER_STATUS_${tr.status}`],
      },
      stockoutPrediction: {
        usableAvailableQuantity:
          calculation?.inventory.usableAvailableQuantity ?? null,
        confirmedInboundQuantity: calculation
          ? calculation.confirmedInbound.reduce(
              (sum, item) => sum + item.quantityRemaining,
              0,
            )
          : null,
        openProposedQuantity: calculation
          ? calculation.unconfirmedInbound
              .filter((i) => i.sourceType === "TRANSFER")
              .reduce((sum, item) => sum + item.quantity, 0)
          : null,
        averageDailyUsage:
          calculation &&
          calculation.forecast.forecast.dataQuality !== "INSUFFICIENT"
            ? calculation.forecast.forecast.averageDailyUsage
            : null,
        forecastMethod: calculation?.forecast.forecast.method ?? null,
        daysOfSupply: calculation?.forecast.forecast.daysOfSupply ?? null,
        isCurrentlyStockedOut: calculation
          ? calculation.inventory.usableAvailableQuantity === 0
          : null,
        willStockoutWithinHorizon: calculation
          ? Boolean(calculation.forecast.forecast.projectedStockoutAt)
          : null,
        projectedStockoutAt:
          calculation?.forecast.forecast.projectedStockoutAt ?? null,
        daysUntilStockout:
          calculation?.forecast.predictedStockout.daysUntilStockout ?? null,
        safetyStockQuantity: calculation?.policy.safetyStockQuantity ?? null,
        safetyStockBreachAt:
          calculation?.forecast.forecast.safetyStockBreachAt ?? null,
        horizonDays: calculation?.policy.forecastHorizonDays ?? null,
        dataQuality:
          calculation?.forecast.forecast.dataQuality ?? "INSUFFICIENT",
        uncertaintyLevel:
          calculation?.forecast.dataQualityIndicator.uncertaintyLevel ??
          "INSUFFICIENT_DATA",
        clinicalValidationStatus: "UNVALIDATED_PROTOTYPE_BASELINE",
        provenance: "ESTIMATED",
      },
      transferQuantity: {
        requiredQuantityAtArrival: null,
        transferableQuantity: null,
        recommendedTransferQuantity: tr.approvedQuantity ?? tr.proposedQuantity,
        cappedByVehicleCapacity: false,
        maxUnitsPerTrip: null,
        suggestedOrderQuantity: null,
        supplierName: null,
        supplierLeadTimeDays: null,
        minimumOrderQuantity: null,
        packSize: null,
        unitOfMeasure: tr.medicine.unitOfMeasure,
      },
      donorSafetyInformation: null,
      expiryInformation: {
        asOfFacilityDate: asOfDate,
        earliestBatchExpiryDate:
          tr.transferLineBatch_transfer
            .map((l) => dateOnly(l.batchExpirySnapshot))
            .sort()[0] ?? null,
        daysUntilExpiry: null,
        remainingShelfLifeAtArrivalDays: null,
        minRemainingShelfLifePolicyDays:
          calculation?.policy.minRemainingShelfLifeDays ?? null,
        shelfLifePolicyMissing: calculation
          ? calculation.policy.minRemainingShelfLifeDays === null
          : null,
        potentiallyUnusedQuantity: null,
        expiryExposureValueMinor: null,
        expiryRiskLevel: null,
        redistributionSuitability: "UNKNOWN",
        requiresHumanReview: true,
      },
      distance: null,
      eta: tr.estimatedArrivalAt
        ? {
            preparationMinutes: null,
            handlingMinutes: null,
            travelMinutes: null,
            receivingMinutes: null,
            totalEtaMinutes: null,
            expectedArrivalAt: tr.estimatedArrivalAt.toISOString(),
            originalExpectedArrivalAt: null,
            delayMinutes: null,
            isEstimate: true,
            provenance: "ESTIMATED",
          }
        : null,
      deliveryDeadline: tr.requiredBy
        ? {
            deliveryDeadlineAt: tr.requiredBy.toISOString(),
            deliverySafetyBufferMinutes: null,
            deadlineMarginMinutes: null,
            feasibility: "UNKNOWN",
            isAlreadyStockedOutRescue: false,
          }
        : null,
      transportationCost: null,
      constraintsPassed: [],
      constraintsFailed: [],
      recommendedNextAction: {
        actionCode: "REVIEW_AND_APPROVE_OR_REJECT_TRANSFER",
        summary: `Review transfer ${tr.code} (${tr.status}) for authorized lifecycle progression.`,
        requiredRoles: ["FACILITY_MANAGER", "LOGISTICS_COORDINATOR"],
        requiresHumanApproval: true,
        isAutomatedExecutionPermitted: false,
      },
      uncertaintyAndProvenance: {
        hasSimulatedData: true,
        hasEstimatedData: Boolean(tr.estimatedArrivalAt),
        missingFields: [],
        mandatoryDisclosures: [
          "Synthetic operational transfer record; human authorization required for every state transition.",
          ...(!calculation
            ? [
                "Recipient operational stock, demand and policy details are redacted because this viewer has donor-only scope.",
              ]
            : []),
        ],
      },
    };

    return explanationFactBundleSchema.parse(bundle);
  });
}

/**
 * Generates and persists a read-only decision explanation from an authoritative
 * server-constructed ExplanationFactBundle. Never trusts client-supplied facts
 * and enforces strict ownership, RBAC, redaction, and cache isolation.
 */
export async function generateDecisionExplanation(
  ctx: ServiceContext,
  rawInput: unknown,
): Promise<SecureExplanationResponse> {
  const input = secureExplanationRequestSchema.parse(rawInput);

  const authoritativeBundle = input.recommendationId
    ? await buildAuthoritativeRecommendationBundle(ctx, input.recommendationId)
    : await buildAuthoritativeTransferBundle(
        ctx,
        uuidSchema.parse(input.transferId),
      );

  // Double-check recipient scope for recommendations; transfers already verified donor|recipient above
  if (input.recommendationId) {
    requireScope(ctx.actor, authoritativeBundle.recipientFacility.id);
  }

  const redactedBundle = redactFactBundleForVisibility(authoritativeBundle, {
    isPlatformAdmin: ctx.actor.roles.includes("PLATFORM_ADMIN"),
    allowedFacilityIds: ctx.actor.facilityIds,
  });

  const optionalLlm =
    input.mode === "DETERMINISTIC_ONLY"
      ? null
      : createOptionalGeminiProviderFromEnv();

  const scopeTag = visibilityScopeTag(ctx);
  const expectedHash = computeFactBundleHash(
    redactedBundle,
    `${optionalLlm?.modelId ?? "deterministic"}:${scopeTag}`,
  );

  // Cache lookup isolated by entity ID + redacted factBundleHash + visibilityScope
  const existing = await ctx.db.decisionExplanation.findFirst({
    where: {
      ...(redactedBundle.transferId
        ? { transferId: redactedBundle.transferId }
        : {}),
      facts: {
        path: ["factBundleHash"],
        equals: expectedHash,
      },
    },
    orderBy: { createdAt: "desc" },
  });

  const existingFacts = existing
    ? readCachedExplanation(existing.facts, {
        bundle: redactedBundle,
        expectedHash,
        scopeTag,
        createdAt: existing.createdAt,
        nowMs: Date.now(),
      })
    : null;
  if (
    existing &&
    existingFacts &&
    (!ctx.actor.isEvaluator || existingFacts.output.provider === "GEMINI_API")
  ) {
    return {
      ...existingFacts.output,
      id: existing.id,
      explanationId: existing.id,
      cached: true,
      text: `${existingFacts.output.headline}\n\n${existingFacts.output.summary}`,
      facts: existingFacts,
      createdAt: existing.createdAt.toISOString(),
    };
  }

  const orchestrator = requestExplanationOrchestrator(
    ctx.actor.isEvaluator ? null : optionalLlm,
    ctx.clock,
  );
  const result = await orchestrator.generate(redactedBundle, {
    mode: input.mode,
  });

  const factsPayload: Record<string, unknown> = {
    asOf: redactedBundle.asOf,
    factBundleHash: expectedHash,
    visibilityScope: scopeTag,
    explanationType: redactedBundle.explanationType,
    fallbackUsed: result.explanation.fallbackUsed,
    fallbackReason: result.explanation.fallbackReason,
    safetyViolations: [...result.safetyViolations],
    output: result.explanation,
  };

  if (ctx.actor.isEvaluator) {
    const previewId = `${expectedHash.slice(0, 8)}-${expectedHash.slice(8, 12)}-5${expectedHash.slice(13, 16)}-a${expectedHash.slice(17, 20)}-${expectedHash.slice(20, 32)}`;
    const explanation = {
      ...result.explanation,
      uncertaintyDisclosures: [
        ...result.explanation.uncertaintyDisclosures,
        "Read-only evaluator deterministic preview. Generated without an LLM call or persistent explanation write.",
      ],
    };
    return {
      ...explanation,
      id: previewId,
      explanationId: previewId,
      cached: false,
      text: `Read-only deterministic preview.\n\n${explanation.headline}\n\n${explanation.summary}`,
      facts: { ...factsPayload, output: explanation, ephemeralPreview: true },
      createdAt: redactedBundle.asOf,
    };
  }

  const persistedRecommendationId = redactedBundle.recommendationId
    ? ((
        await ctx.db.recommendation.findUnique({
          where: { id: redactedBundle.recommendationId },
          select: { id: true },
        })
      )?.id ?? null)
    : null;

  const saved = await ctx.db.$transaction(async (tx) => {
    const saved = await tx.decisionExplanation.create({
      data: {
        provider: result.explanation.modelId
          ? `${result.explanation.provider}:${result.explanation.modelId}`
          : result.explanation.provider,
        text: `${result.explanation.headline}\n\n${result.explanation.summary}`,
        facts: toJsonObject(factsPayload),
        recommendationId: persistedRecommendationId,
        transferId: redactedBundle.transferId,
      },
    });

    if (result.safetyFallbackTriggered) {
      await tx.auditEvent.create({
        data: {
          action: "EXPLANATION_SAFETY_FALLBACK",
          entityType: "DecisionExplanation",
          entityId: saved.id,
          reason: `LLM explanation rejected by safety verifier: ${result.safetyViolations.join(", ")}`,
          metadata: {
            factBundleHash: expectedHash,
            violations: [...result.safetyViolations],
            explanationType: redactedBundle.explanationType,
          },
          requestId: ctx.requestId,
          actorUserId: ctx.actor.id,
          facilityId: redactedBundle.recipientFacility.id,
        },
      });
    }

    return saved;
  });

  return {
    ...result.explanation,
    id: saved.id,
    explanationId: saved.id,
    cached: false,
    text: saved.text,
    facts: factsPayload,
    createdAt: saved.createdAt.toISOString(),
  };
}
