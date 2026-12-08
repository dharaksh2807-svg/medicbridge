/** Adapters from redistribution inputs to authoritative Phase 3A–3C calculators. */
import type {
  CostEstimateDTO,
  Quantity,
  RouteDTO,
  TransportEstimateDTO,
} from "@/contracts/dto";
import {
  calculateFacilityStraightLineDistance,
  isRoadDistanceGeographicallyValid,
} from "../logistics/distance";
import { calculateTransportTime } from "../logistics/transport-time";
import { evaluateTransportCost } from "../logistics/transport-cost";
import { medicineRequiresColdChain } from "./compatibility";
import type {
  FacilityProfile,
  MedicineSpecification,
  RecipientRequirementInput,
  RedistributionConfig,
  RouteInput,
  StructuredExplanation,
  StructuredRejection,
  TransportPricingProfileInput,
  TransportTimingInput,
} from "./types";

export function calculateHaversineDistanceKm(
  origin: Pick<FacilityProfile, "latitude" | "longitude">,
  destination: Pick<FacilityProfile, "latitude" | "longitude">,
): number | null {
  return (
    calculateFacilityStraightLineDistance(
      { ...origin, facilityId: "origin" },
      { ...destination, facilityId: "destination" },
    )?.straightLineDistanceKm ?? null
  );
}

export interface TransportDeadlineAssessment {
  readonly route: RouteDTO;
  readonly transport: TransportEstimateDTO;
  readonly stockoutRescueMode: boolean;
  readonly requiresHumanReview: boolean;
  readonly rejections: readonly StructuredRejection[];
  readonly explanations: readonly StructuredExplanation[];
}

export function evaluateTransportAndDeadline(params: {
  readonly asOf: string;
  readonly donorFacility: FacilityProfile;
  readonly recipient: RecipientRequirementInput;
  readonly route: RouteInput | null;
  readonly transportTiming: TransportTimingInput | null | undefined;
  readonly transportProfile: TransportPricingProfileInput | null;
  readonly config: RedistributionConfig;
}): TransportDeadlineAssessment {
  const {
    asOf,
    donorFacility,
    recipient,
    route,
    transportTiming,
    transportProfile,
    config,
  } = params;
  const rejections: StructuredRejection[] = [];
  const explanations: StructuredExplanation[] = [];
  const straightLineDistanceKm = calculateHaversineDistanceKm(
    donorFacility,
    recipient.facility,
  );
  const routeDto: RouteDTO = {
    originFacilityId: donorFacility.id,
    destinationFacilityId: recipient.facility.id,
    straightLineDistanceKm,
    roadDistanceKm: route?.roadDistanceKm ?? null,
    travelDurationMinutes: route?.travelDurationMinutes ?? null,
    source: route?.source ?? "UNAVAILABLE",
    originalSource: route?.originalSource,
    retrievedAt: route?.retrievedAt ?? null,
  };
  const effectiveSource =
    route?.source === "CACHE" ? route.originalSource : route?.source;
  if (
    route &&
    (route.originFacilityId !== donorFacility.id ||
      route.destinationFacilityId !== recipient.facility.id)
  ) {
    rejections.push({
      code: "TRANSPORT_ROUTE_UNAVAILABLE",
      category: "TRANSPORT_COLD_CHAIN",
      message: "Route endpoints do not match the candidate pair.",
    });
  }
  if (
    route &&
    (effectiveSource === "OSRM" || effectiveSource === "OTHER_PROVIDER") &&
    straightLineDistanceKm !== null &&
    route.roadDistanceKm !== null &&
    !isRoadDistanceGeographicallyValid(
      route.roadDistanceKm,
      straightLineDistanceKm,
    )
  ) {
    rejections.push({
      code: "TRANSPORT_ROUTE_UNAVAILABLE",
      category: "TRANSPORT_COLD_CHAIN",
      message: "Provider road distance is below the geographic lower bound.",
    });
  }
  const limits = [
    transportProfile?.maxColdChainTransitMinutes,
    recipient.medicine.maxColdChainTransitMinutes,
  ].filter((value): value is number => value != null);
  const maxColdChainTransitMinutes =
    limits.length > 0 ? Math.min(...limits) : null;
  const alreadyStockedOut = recipient.currentUsableStock <= 0;
  const result = calculateTransportTime({
    asOf,
    plannedDispatchAt: transportTiming?.departureAt ?? asOf,
    route,
    predictedStockoutAt: recipient.predictedStockoutAt,
    explicitDeliveryDeadlineAt: recipient.explicitDeliveryDeadlineAt,
    safetyBufferMinutes: recipient.deliverySafetyBufferMinutes,
    isAlreadyStockedOut: alreadyStockedOut,
    operationalOverrides: {
      dispatchPreparationMinutes:
        transportTiming?.dispatchPreparationMinutes ??
        config.defaultDispatchPreparationMinutes,
      loadingHandlingMinutes:
        transportTiming?.loadingHandlingMinutes ??
        config.defaultLoadingHandlingMinutes,
      receivingMinutes:
        transportTiming?.receivingHandlingMinutes ??
        config.defaultReceivingHandlingMinutes,
    },
    handlingContext: {
      requiresColdChain: medicineRequiresColdChain(recipient.medicine),
      maxColdChainTransitMinutes,
    },
  });
  if (!route || route.source === "UNAVAILABLE") {
    rejections.push({
      code: "TRANSPORT_ROUTE_UNAVAILABLE",
      category: "TRANSPORT_COLD_CHAIN",
      message: "Transport route is unavailable.",
    });
  } else if (result.deadline.feasibility === "UNKNOWN") {
    rejections.push({
      code: "TRANSPORT_ETA_UNAVAILABLE",
      category: "DELIVERY_DEADLINE",
      message: "Required ETA or deadline inputs are missing or invalid.",
    });
  }
  if (result.deadline.exceedsColdChainTransitLimit) {
    rejections.push({
      code: "COLD_CHAIN_MAX_TRANSIT_EXCEEDED",
      category: "TRANSPORT_COLD_CHAIN",
      message:
        "Total delivery duration exceeds the effective medicine/vehicle cold-chain limit.",
      metrics: {
        totalEtaMinutes: result.breakdown.totalEtaMinutes,
        maxColdChainTransitMinutes,
      },
    });
  }
  const requiresHumanReview = result.reasonCodes.some(
    (reason) => reason.code === "COLD_CHAIN_TRANSIT_UNVERIFIED",
  );
  if (requiresHumanReview) {
    explanations.push({
      code: "COLD_CHAIN_TRANSIT_UNVERIFIED",
      category: "TRANSPORT_COLD_CHAIN",
      severity: "HIGH",
      message:
        "Cold-chain duration or limit is unverified. Human review is required.",
    });
  }
  if (alreadyStockedOut) {
    explanations.push({
      code: "STOCKOUT_RESCUE_ETA_RANKING",
      category: "DELIVERY_DEADLINE",
      severity: "CRITICAL",
      message:
        "Recipient is stocked out. Feasible donors are ordered by minimum ETA.",
    });
  } else if (
    result.deadline.feasibility === "LATE" &&
    (recipient.deadlineMandatory ?? true)
  ) {
    rejections.push({
      code: "DELIVERY_DEADLINE_MISSED",
      category: "DELIVERY_DEADLINE",
      message: "Expected arrival misses the delivery deadline.",
      metrics: { deadlineMarginMinutes: result.deadline.deadlineMarginMinutes },
    });
  }
  return {
    route: routeDto,
    transport: result.transportEstimateDto,
    stockoutRescueMode: alreadyStockedOut,
    requiresHumanReview,
    rejections,
    explanations,
  };
}

export function calculateTransportCost(params: {
  readonly medicine: MedicineSpecification;
  readonly route: RouteDTO;
  readonly transportProfile: TransportPricingProfileInput | null;
  readonly transferQuantity: Quantity;
  readonly totalEtaMinutes?: number | null;
}): {
  readonly cost: CostEstimateDTO;
  readonly explanations: readonly StructuredExplanation[];
} {
  const {
    medicine,
    route,
    transportProfile: profile,
    transferQuantity,
    totalEtaMinutes,
  } = params;
  const limits = [
    profile?.maxColdChainTransitMinutes,
    medicine.maxColdChainTransitMinutes,
  ].filter((value): value is number => value != null);
  const result = evaluateTransportCost({
    currency: profile?.currency,
    roadDistanceKm: route.roadDistanceKm,
    roadDistanceProvenance: "ESTIMATED",
    deliveredQuantity: transferQuantity,
    routeFeasible: route.source !== "UNAVAILABLE",
    requiresColdChain: medicineRequiresColdChain(medicine),
    requiresSpecialHandling: (medicine.handlingRestrictions ?? []).some(
      (value) => value.trim().toUpperCase() !== "NONE",
    ),
    estimatedTransitMinutes: totalEtaMinutes,
    pricingProfile: profile
      ? {
          ...profile,
          vehicleType: "CUSTOM",
          maxColdChainTransitMinutes:
            limits.length > 0 ? Math.min(...limits) : null,
          source:
            profile.source === "QUOTE"
              ? "VERIFIED_QUOTE"
              : "CONFIGURED_SIMULATION",
          isSynthetic: profile.source !== "QUOTE",
          isEligible: profile.source !== "INCOMPLETE",
        }
      : null,
  });
  const explanations: StructuredExplanation[] =
    result.totalEstimatedCostMinor === null
      ? [
          {
            code: "TRANSPORT_COST_INCOMPLETE",
            category: "COST",
            severity: "MEDIUM",
            message: "Transport cost inputs are incomplete or invalid.",
            metrics: { reasons: result.reasonCodes.join(",") },
          },
        ]
      : [];
  return { cost: result.dto, explanations };
}
