import { createHash } from "node:crypto";
import type { ExplanationFactBundle } from "@/contracts/explanations";
import { EXPLANATION_TEMPLATE_VERSION } from "./templates";

export interface VisibilityContext {
  readonly isPlatformAdmin: boolean;
  readonly allowedFacilityIds: readonly string[];
}

/**
 * Enforces IMPLEMENTATION_CONTRACT.md §1.2 visibility tiers on ExplanationFactBundle:
 * - Users without active membership in the donor facility (and not PLATFORM_ADMIN)
 *   only receive AGGREGATED_CANDIDATE_SUMMARY donor safety metadata.
 * - Raw internal notes or free-text fields are never included in the structured bundle.
 */
export function redactFactBundleForVisibility(
  bundle: ExplanationFactBundle,
  visibility: VisibilityContext,
): ExplanationFactBundle {
  if (!bundle.donorFacility || !bundle.donorSafetyInformation) {
    return bundle;
  }

  const hasDonorScope =
    visibility.isPlatformAdmin ||
    visibility.allowedFacilityIds.includes(bundle.donorFacility.id);

  if (hasDonorScope) {
    return {
      ...bundle,
      donorSafetyInformation: {
        ...bundle.donorSafetyInformation,
        visibilityTier: "SCOPED_FACILITY_DETAIL",
      },
    };
  }

  return {
    ...bundle,
    donorSafetyInformation: {
      ...bundle.donorSafetyInformation,
      donorSafetyStockQuantity: null,
      donorMinProjectedStockOverHorizon: null,
      donorPostTransferResidualStock: null,
      visibilityTier: "AGGREGATED_CANDIDATE_SUMMARY",
    },
  };
}

function stableSortJson(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(stableSortJson);
  }
  if (value && typeof value === "object") {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      sorted[key] = stableSortJson((value as Record<string, unknown>)[key]);
    }
    return sorted;
  }
  return value;
}

export function computeFactBundleHash(
  bundle: ExplanationFactBundle,
  modelId: string | null,
): string {
  const canonical = JSON.stringify(
    stableSortJson({
      templateVersion: EXPLANATION_TEMPLATE_VERSION,
      modelId: modelId ?? "DETERMINISTIC_TEMPLATE",
      bundle,
    }),
  );
  return createHash("sha256").update(canonical).digest("hex");
}
