import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import type { DonorCandidateDTO, RecommendationDTO } from "@/contracts/dto";
import type { IntelligenceCalculation } from "@/contracts/intelligence";
import type { RedistributionRecommendationRecord, CandidateDisplayDetails, RedistributionListPayload } from "@/contracts/redistribution-views";
import { recommendationQuerySchema, recommendationRequestSchema, revalidationRequestSchema } from "@/contracts/phase-three";
import { evaluateRedistributionForRecipient, type CandidateDonorInput, type ConfirmedInboundLine, type DonorEvaluationResult, type RecipientRequirementInput } from "@/domain/redistribution";
import { requireScope, requireTransferPermission } from "@/server/permissions/policy";
import { exists, facilityDate, fail, readSnapshot, type ServiceContext, type Tx } from "./context";
import { getIntelligenceSnapshot } from "./intelligence";
import { pricingSnapshot, resolveLogisticsRoute, selectPricing } from "./logistics";

export function recommendationIdentity(facilityId: string, medicineId: string) {
  const hex = createHash("sha256").update(`medibridge:redistribution:${facilityId}:${medicineId}`).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function inboundSnapshot(calculation: IntelligenceCalculation): ConfirmedInboundLine[] {
  return calculation.confirmedInbound.filter(i => i.expectedArrivalAt !== null).map(i => ({
    referenceId: i.id,
    sourceType: i.sourceType,
    expectedArrivalAt: i.expectedArrivalAt!,
    remainingQuantity: i.quantityRemaining,
    isConfirmed: true,
    expiryDate: i.expiryDate,
  }));
}

function domainFacility(calculation: IntelligenceCalculation) {
  return { ...calculation.facility, timezone: calculation.forecastInput.facilityTimezone!, storageCapabilities: calculation.facility.storageCapabilities };
}
function domainMedicine(calculation: IntelligenceCalculation) {
  return { ...calculation.medicine, active: calculation.medicine.active ?? false };
}

export function recipientSnapshot(calculation: IntelligenceCalculation): RecipientRequirementInput {
  const { inventory, policy, forecast } = calculation;
  return {
    facility: domainFacility(calculation), medicine: domainMedicine(calculation),
    currentUsableStock: inventory.usableAvailableQuantity,
    batches: calculation.forecastInput.batches,
    targetStockQuantity: Math.ceil(policy.safetyStockQuantity + forecast.forecastDemand.exactForecastDailyDemand * policy.reviewPeriodDays),
    safetyStockQuantity: policy.safetyStockQuantity,
    averageDailyUsage: forecast.forecast.dataQuality === "INSUFFICIENT" ? null : forecast.forecastDemand.exactForecastDailyDemand,
    demandDataQuality: forecast.forecast.dataQuality,
    confirmedInbound: inboundSnapshot(calculation),
    openProposedQuantity: calculation.unconfirmedInbound.filter(i => i.sourceType === "TRANSFER").reduce((s, i) => s + i.quantity, 0),
    predictedStockoutAt: forecast.forecast.projectedStockoutAt,
    deliverySafetyBufferMinutes: policy.deliverySafetyBufferMinutes,
    minRemainingShelfLifeDays: policy.minRemainingShelfLifeDays,
    urgencyTier: calculation.emergency.eligibilityAndSafety.urgencyTier,
    emergencyPriorityScore: calculation.emergency.priorityScore.totalScore,
  };
}

function candidateDTO(result: DonorEvaluationResult, donor: IntelligenceCalculation, scoped: boolean): DonorCandidateDTO {
  return {
    donorFacility: donor.facility, feasible: result.feasible,
    rejectionCodes: [...result.rejectionCodes], transferableQuantity: result.transferQuantity,
    // Cross-facility summaries contain eligible allocation quantities, never raw batch identity.
    batchAllocations: scoped ? result.batchAllocations.map(b => ({ batchId: b.batchId, quantity: b.allocatedQuantity, expiryDate: b.expiryDate })) : [],
    route: result.route, transport: result.transport, cost: result.cost,
    rankScore: result.rankScore,
    rankFactors: Object.fromEntries(result.rankingFactors.map(f => [f.factor, f.weightedContribution])),
  };
}
function displayDetails(result: DonorEvaluationResult, donor: IntelligenceCalculation, recipient: IntelligenceCalculation, profile: ReturnType<typeof pricingSnapshot>, scoped: boolean): CandidateDisplayDetails {
  const inventory = result.donorInventory;
  const adu = donor.forecast.forecastDemand.exactForecastDailyDemand;
  const recipientAdu = recipient.forecast.forecastDemand.exactForecastDailyDemand;
  const remaining = result.batchAllocations.length ? Math.min(...result.batchAllocations.map(b => b.remainingShelfLifeAtArrivalDays)) : null;
  const expiryByBatchId = new Map(donor.expiry.fefoOrderedEligibleBatches.map(b => [b.batchId, b]));
  const expiryRescueUnits = result.batchAllocations.reduce((sum, alloc) => {
    const exp = expiryByBatchId.get(alloc.batchId);
    if (exp && (exp.daysUntilExpiry <= 60 || exp.potentiallyUnusedQuantity > 0)) {
      return sum + alloc.allocatedQuantity;
    }
    return sum;
  }, 0);
  return {
    donorFacilityId: donor.facility.id,
    donorUsableQuantity: inventory?.totalUsableAvailable ?? 0,
    donorSafetyStockQuantity: donor.policy.safetyStockQuantity,
    donorSevenDayDemand: result.donorInventory?.usedInsufficientDemandFallback ? null : adu * donor.policy.donorReviewPeriodDays,
    donorDemandDataLimited: inventory?.usedInsufficientDemandFallback ?? true,
    donorPostTransferUsable: inventory?.postTransferMinProjectedStock ?? 0,
    donorDaysOfSupplyBefore: adu > 0 ? (inventory?.totalUsableAvailable ?? 0) / adu : null,
    donorDaysOfSupplyAfter: adu > 0 ? (inventory?.postTransferMinProjectedStock ?? 0) / adu : null,
    recipientDaysOfSupplyBefore: recipientAdu > 0 ? (result.recipientNeed?.projectedStockAtArrival ?? 0) / recipientAdu : null,
    recipientDaysOfSupplyAfter: recipientAdu > 0 ? ((result.recipientNeed?.projectedStockAtArrival ?? 0) + result.transferQuantity) / recipientAdu : null,
    batchDetails: scoped ? result.batchAllocations.map(b => ({
      batchId: b.batchId, batchNumber: b.batchNumber, expiryDate: b.expiryDate, quantity: b.allocatedQuantity,
      daysUntilExpiryAtAsOf: Math.round((Date.parse(b.expiryDate) - Date.parse(facilityDate(new Date(recipient.inventory.asOf), donor.forecastInput.facilityTimezone!))) / 86400000),
      remainingShelfLifeDaysAtArrival: b.remainingShelfLifeAtArrivalDays,
      shelfLifeEligible: recipient.policy.minRemainingShelfLifeDays === null ? null : b.remainingShelfLifeAtArrivalDays >= recipient.policy.minRemainingShelfLifeDays,
      qualityStatus: "RELEASED",
    })) : [],
    remainingShelfLifeDaysAtArrival: remaining,
    shelfLifeEligible: recipient.policy.minRemainingShelfLifeDays === null ? null : remaining === null ? false : remaining >= recipient.policy.minRemainingShelfLifeDays,
    coldChainCompatible: !result.rejectionCodes.some(c => c.startsWith("COLD_CHAIN")),
    maxColdChainTransitMinutes: profile?.maxColdChainTransitMinutes ?? null,
    transportProfileKey: profile?.id ?? "unavailable", transportProfileName: profile?.name ?? "Unavailable pricing profile",
    maxUnitsPerTrip: profile?.maxUnitsPerTrip ?? 0, cappedByVehicleCapacity: result.cappedByVehicleCapacity,
    detourRatio: result.route.straightLineDistanceKm && result.route.roadDistanceKm ? result.route.roadDistanceKm / result.route.straightLineDistanceKm : null,
    routeNotes: `${result.route.source}. ETA estimated. Costs simulated or incomplete.`,
    rejectionExplanations: result.rejections.map(r => scoped ? r.message : `Donor eligibility constraint: ${r.code}.`),
    rankFactorLabels: result.rankingFactors.map(f => ({ key: f.factor, label: f.factor, valueDisplay: f.rawValue === null ? "Unavailable" : `${f.rawValue} ${f.unit}`, weightDisplay: String(f.effectiveWeight) })),
    expiryRescueUnits,
  };
}

/** Loads network inventory internally and emits scoped recipient data and donor summaries only. */
export async function loadRedistribution(ctx: ServiceContext, rawQuery: unknown = {}, selection?: z.infer<typeof recommendationRequestSchema>, txOverride?: Tx): Promise<RedistributionListPayload> {
  const query = recommendationQuerySchema.parse(rawQuery);
  if (query.facilityId) requireScope(ctx.actor, query.facilityId);
  if (selection) requireScope(ctx.actor, selection.recipientFacilityId);
  const load = async (tx: Tx): Promise<RedistributionListPayload> => {
    const snapshot = await getIntelligenceSnapshot(ctx, { medicineId: selection?.medicineId ?? query.medicineId }, {}, { tx, networkSummary: true });
    const [profiles, persisted, facilities, cachedRoutes] = await Promise.all([
      tx.transportPricingProfile.findMany({ orderBy: { id: "asc" } }),
      tx.recommendation.findMany({ orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true, facilityId: true, medicineId: true } }),
      tx.facility.findMany({ where: { status: "ACTIVE" } }),
      tx.routeCache.findMany(),
    ]);
    const inScope = (id: string) => ctx.actor.roles.includes("PLATFORM_ADMIN") || ctx.actor.facilityIds.includes(id);
    const scoped = snapshot.calculations.filter(c => inScope(c.facility.id) && (!query.facilityId || c.facility.id === query.facilityId) && (!selection || c.facility.id === selection.recipientFacilityId));
    const records: RedistributionRecommendationRecord[] = [];
    const routes = new Map<string, ReturnType<typeof resolveLogisticsRoute>>();
    for (const calculation of scoped) {
      const recipient = recipientSnapshot(calculation);
      const requestedProfile = selection?.pricingProfileId ?? query.pricingProfileId;
      const profile = pricingSnapshot(selectPricing(profiles, calculation.medicine.storageRequirements.includes("COLD_CHAIN"), requestedProfile));
      const donorCalculations = snapshot.calculations.filter(c => c.medicine.id === calculation.medicine.id && c.facility.id !== calculation.facility.id);
      const donors: CandidateDonorInput[] = [];
      for (const donor of donorCalculations) {
        const key = `${donor.facility.id}:${calculation.facility.id}`;
        let resolved = routes.get(key);
        if (!resolved) {
          resolved = resolveLogisticsRoute(facilities, donor.facility.id, calculation.facility.id, snapshot.asOf, cachedRoutes);
          routes.set(key, resolved);
        }
        const { route } = await resolved;
        donors.push({
          facility: domainFacility(donor), medicine: domainMedicine(donor), batches: donor.batches,
          safetyStockQuantity: donor.policy.safetyStockQuantity, donorReviewPeriodDays: donor.policy.donorReviewPeriodDays,
          averageDailyUsage: donor.forecast.forecastDemand.exactForecastDailyDemand,
          demandDataQuality: donor.forecast.forecast.dataQuality,
          confirmedInbound: inboundSnapshot(donor).filter(i => i.expiryDate !== undefined),
          // Reserved buckets already contain all committed allocations. Never deduct them twice.
          existingReservations: [], route, transportProfile: profile,
        });
      }
      const result = evaluateRedistributionForRecipient({
        asOf: snapshot.asOf, recipient: { ...recipient, explicitDeliveryDeadlineAt: selection?.requiredBy }, candidateDonors: donors,
      });
      if (selection?.requiredQuantity && selection.requiredQuantity > Math.max(result.baselineRecipientNeedQuantity, ...result.eligibleDonors.map(d => d.recipientNeed?.recipientNeedQuantity ?? 0)))
        fail(422, "QUANTITY_EXCEEDS_NEED", "Requested quantity exceeds calculated recipient need.");
      if (!selection && result.feasibilityStatus === "NO_NEED" && !calculation.forecast.forecast.projectedStockoutAt) continue;
      const id = persisted.find(r => r.facilityId === calculation.facility.id && r.medicineId === calculation.medicine.id)?.id ?? recommendationIdentity(calculation.facility.id, calculation.medicine.id);
      const allEvaluations = [...result.eligibleDonors, ...result.rejectedDonors];
      const evaluations = selection?.maxCandidates ? allEvaluations.slice(0, selection.maxCandidates) : allEvaluations;
      const donorById = new Map(donorCalculations.map(donor => [donor.facility.id, donor]));
      const candidates = evaluations.map(d => candidateDTO(d, exists(donorById.get(d.donorFacilityId) ?? null), inScope(d.donorFacilityId)));
      const recommendation: RecommendationDTO = {
        id, recipientFacilityId: calculation.facility.id, medicineId: calculation.medicine.id,
        requiredQuantity: Math.max(result.baselineRecipientNeedQuantity, ...evaluations.map(d => d.recipientNeed?.recipientNeedQuantity ?? 0)),
        predictedStockoutAt: recipient.predictedStockoutAt,
        priority: calculation.emergency.eligibilityAndSafety.urgencyTier,
        reasonCodes: [...new Set([...result.explanationCodes, ...calculation.uncertaintyFlags])],
        candidates, createdAt: snapshot.asOf,
      };
      const facts = { recipient: calculation.facility.code, medicine: calculation.medicine.canonicalCode, requiredQuantity: recommendation.requiredQuantity, bestTransferQuantity: result.bestTransferQuantity, eligibleDonors: result.eligibleDonors.length, requiresHumanReview: result.requiresHumanReview, asOf: snapshot.asOf };
      const safety = {
        requiresHumanReview:
          result.requiresHumanReview ||
          calculation.forecast.forecast.dataQuality === "INSUFFICIENT" ||
          calculation.uncertaintyFlags.includes("INBOUND_BATCH_EXPIRY_UNKNOWN") ||
          calculation.uncertaintyFlags.includes("CONFIRMED_INBOUND_ETA_MISSING"),
        feasibilityStatus: result.feasibilityStatus,
        uncertaintyFlags: calculation.uncertaintyFlags,
      };
      const hasProposePermission =
        ctx.actor.roles.includes("PLATFORM_ADMIN") ||
        (ctx.actor.roles.some(
          (r) => r === "FACILITY_MANAGER" || r === "INVENTORY_OFFICER",
        ) &&
          (ctx.actor.facilityIds.includes(calculation.facility.id) ||
            result.eligibleDonors.some((d) =>
              ctx.actor.facilityIds.includes(d.donorFacilityId),
            )));
      const hasEligibleTransfer = result.eligibleDonors.some(
        (d) =>
          d.feasible &&
          d.transferQuantity > 0 &&
          d.cost.source !== "INCOMPLETE",
      );
      const record: RedistributionRecommendationRecord = {
        recommendation, code: `REC-${id.slice(0, 8).toUpperCase()}`, status: "OPEN", expiresAt: null,
        recipientFacility: calculation.facility, medicine: calculation.medicine,
        recipientContext: {
          usableAvailableQuantity: recipient.currentUsableStock, safetyStockQuantity: recipient.safetyStockQuantity,
          confirmedInboundQuantity: calculation.confirmedInbound.reduce((s, i) => s + i.quantityRemaining, 0),
          openProposedQuantity: recipient.openProposedQuantity ?? 0, averageDailyUsage: recipient.averageDailyUsage,
          daysOfSupply: calculation.forecast.forecast.daysOfSupply, dataQuality: calculation.forecast.forecast.dataQuality,
          safetyStockBreachAt: calculation.forecast.forecast.safetyStockBreachAt,
          deliverySafetyBufferMinutes: recipient.deliverySafetyBufferMinutes,
          deliveryDeadlineAt: candidates[0]?.transport.deliveryDeadlineAt ?? (calculation.emergencyInput.requiredDeliveryDeadlineAt ? String(calculation.emergencyInput.requiredDeliveryDeadlineAt) : null),
          minRemainingShelfLifeDays: recipient.minRemainingShelfLifeDays, alreadyStockedOut: result.alreadyStockedOut,
          recipientTargetCoverDays: calculation.policy.reviewPeriodDays,
        },
        candidateDetails: Object.fromEntries(evaluations.map(d => [d.donorFacilityId, displayDetails(d, exists(donorById.get(d.donorFacilityId) ?? null), calculation, profile, inScope(d.donorFacilityId))])),
        explanation: { provider: "DETERMINISTIC_TEMPLATE", generatedAt: snapshot.asOf, facts,
          text: `${facts.recipient} requires ${facts.requiredQuantity} units of ${facts.medicine}. ${facts.eligibleDonors} eligible donor options. Best transfer ${facts.bestTransferQuantity} units. ${result.explanations.map(e => e.message).join(" ")} Estimates use persisted synthetic inventory, inclusive local expiry, configured safety policies and simulated transport pricing.` },
        dataSource: "api",
        operationsAvailable: hasProposePermission && !safety.requiresHumanReview && hasEligibleTransfer,
        safety,
      };
      records.push(record);
    }
    const tier = { CRITICAL_IMMINENT: 0, HIGH: 1, MODERATE: 2, LOW: 3 };
    records.sort((a, b) => tier[a.recommendation.priority] - tier[b.recommendation.priority] ||
      (snapshot.calculations.find(c => c.facility.id === b.recipientFacility.id && c.medicine.id === b.medicine.id)?.emergency.priorityScore.totalScore ?? 0) -
      (snapshot.calculations.find(c => c.facility.id === a.recipientFacility.id && c.medicine.id === a.medicine.id)?.emergency.priorityScore.totalScore ?? 0) || a.recommendation.id.localeCompare(b.recommendation.id));
    return {
      asOf: snapshot.asOf, currency: "INR", recommendations: query.status && query.status !== "OPEN" ? [] : records,
      routingHealth: records.some(r => r.recommendation.candidates.some(c => c.route.source === "OSRM" || c.route.source === "OTHER_PROVIDER")) ? "OSRM_LIVE" : records.some(r => r.recommendation.candidates.some(c => (c.route.source === "SIMULATED" || c.route.originalSource === "SIMULATED"))) ? "SIMULATED_FALLBACK" : "UNAVAILABLE",
      dataSource: "api", unavailable: snapshot.unavailable.filter(u => inScope(u.facilityId)),
      endpointStatusNote: "Database-backed advisory calculations. Eligible transfer proposals and transitions are active via /api/v1/transfers with RBAC and safety validation.",
    };
  };
  return txOverride ? load(txOverride) : readSnapshot(ctx, load);
}

export async function redistributionDetail(ctx: ServiceContext, id: string) {
  // Resolve persisted recommendation or (facility, medicine) policy pair before loading operational data.
  let facilityId: string | undefined;
  let medicineId: string | undefined;
  const persisted = await ctx.db.recommendation.findUnique({ where: { id }, select: { facilityId: true, medicineId: true } });
  if (persisted) {
    facilityId = persisted.facilityId;
    medicineId = persisted.medicineId;
  } else {
    const policies = await ctx.db.stockPolicy.findMany({ select: { facilityId: true, medicineId: true } });
    const pair = policies.find(p => recommendationIdentity(p.facilityId, p.medicineId) === id);
    if (pair) {
      facilityId = pair.facilityId;
      medicineId = pair.medicineId;
    }
  }
  if (!facilityId || !medicineId) {
    return exists<RedistributionRecommendationRecord>(null);
  }
  requireScope(ctx.actor, facilityId);
  const list = await loadRedistribution(ctx, { facilityId, medicineId });
  const record = list.recommendations.find(r => r.recommendation.id === id) ?? list.recommendations[0] ?? null;
  return exists(record);
}

export async function generateRedistribution(ctx: ServiceContext, body: unknown) {
  const request = recommendationRequestSchema.parse(body);
  requireTransferPermission(ctx.actor, "propose", { donorFacilityId: request.recipientFacilityId, recipientFacilityId: request.recipientFacilityId, requestedById: ctx.actor.id, status: "PROPOSED" });
  const list = await loadRedistribution(ctx, {}, request);
  if (list.recommendations.length === 0 && list.unavailable?.length) {
    fail(422, "INTELLIGENCE_UNAVAILABLE", "Insufficient active policy, inventory or forecast snapshot for recommendation generation.");
  }
  return exists(list.recommendations[0] ?? null);
}

/** Advisory freshness check. Phase 4 must call equivalent evaluation inside its locked mutation transaction. */
export async function revalidateRecommendation(ctx: ServiceContext, id: string, body: unknown) {
  const input = revalidationRequestSchema.parse(body);
  const record = await redistributionDetail(ctx, id);
  requireTransferPermission(ctx.actor, "propose", { ...record.recommendation, donorFacilityId: input.donorFacilityId, requestedById: ctx.actor.id, status: "PROPOSED" });
  const candidate = exists(record.recommendation.candidates.find(c => c.donorFacility.id === input.donorFacilityId) ?? null);
  if (!candidate.feasible || candidate.transferableQuantity < input.proposedQuantity)
    fail(409, "RECOMMENDATION_INELIGIBLE", "Fresh safety evaluation does not permit this quantity.");
  if (record.safety?.requiresHumanReview || candidate.cost.source === "INCOMPLETE")
    fail(422, "HUMAN_REVIEW_REQUIRED", "Missing safety or transport evidence requires human review.");
  return { asOf: record.recommendation.createdAt, eligible: true, candidate, operationsAvailable: true };
}
