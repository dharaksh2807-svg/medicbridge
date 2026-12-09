/**
 * MediBridge — Phase 3D: Facility, Medicine & Storage Compatibility Validators
 * Pure hard-constraint validators evaluated before weighted ranking.
 */

import type {
  FacilityProfile,
  MedicineSpecification,
  StructuredRejection,
  StructuredExplanation,
  TransportPricingProfileInput,
} from "./types";

const COLD_CHAIN_KEYWORDS = [
  "COLD_CHAIN",
  "COLDCHAIN",
  "REFRIGERATED",
  "REFRIGERATED_2_8C",
  "2_8C",
  "2-8C",
  "FROZEN",
  "ULTRA_COLD",
  "MINUS_20C",
  "MINUS_70C",
] as const;

export function normalizeToken(value: string): string {
  return value
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "_");
}

export function normalizeStrength(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, "");
}

export function isColdChainToken(requirement: string): boolean {
  const token = normalizeToken(requirement);
  return COLD_CHAIN_KEYWORDS.some(
    (keyword) =>
      token === keyword ||
      token.includes("COLD") ||
      token.includes("REFRIG") ||
      token.includes("FROZEN"),
  );
}

export function medicineRequiresColdChain(
  medicine: MedicineSpecification,
): boolean {
  return medicine.storageRequirements.some(isColdChainToken);
}

export function isFacilityActive(facility: FacilityProfile): boolean {
  if (facility.active === false) {
    return false;
  }
  return normalizeToken(facility.status) === "ACTIVE";
}

/**
 * Responsibility 2: Validate candidate donor facility against recipient facility.
 */
export function validateFacilityEligibility(
  donor: FacilityProfile,
  recipient: FacilityProfile,
): readonly StructuredRejection[] {
  const rejections: StructuredRejection[] = [];

  if (donor.id === recipient.id) {
    rejections.push({
      code: "DONOR_EQUALS_RECIPIENT",
      category: "FACILITY",
      message: `Donor facility ${donor.code} cannot be the same as recipient facility ${recipient.code}.`,
      metrics: { facilityId: donor.id },
    });
  }

  if (!isFacilityActive(donor)) {
    rejections.push({
      code: "DONOR_FACILITY_INACTIVE",
      category: "FACILITY",
      message: `Donor facility ${donor.code} is not ACTIVE (status: ${donor.status}).`,
      metrics: { donorFacilityId: donor.id, status: donor.status },
    });
  }

  if (donor.eligibleAsDonor === false) {
    rejections.push({
      code: "DONOR_FACILITY_NOT_ELIGIBLE",
      category: "FACILITY",
      message: `Facility ${donor.code} is marked ineligible to act as a donor.`,
      metrics: { donorFacilityId: donor.id },
    });
  }

  return rejections;
}

/**
 * Responsibilities 3 & 4: Validate medicine identity, strength, and dosage form.
 */
export function validateMedicineCompatibility(
  recipientMedicine: MedicineSpecification,
  donorMedicine: MedicineSpecification,
): readonly StructuredRejection[] {
  const rejections: StructuredRejection[] = [];

  if (!recipientMedicine.active || !donorMedicine.active) {
    rejections.push({
      code: "MEDICINE_INACTIVE",
      category: "MEDICINE_COMPATIBILITY",
      message: `Medicine ${recipientMedicine.canonicalCode} / ${donorMedicine.canonicalCode} is inactive.`,
      metrics: {
        recipientActive: recipientMedicine.active,
        donorActive: donorMedicine.active,
      },
    });
  }

  const sameId = recipientMedicine.id === donorMedicine.id;
  const sameCanonical =
    normalizeToken(recipientMedicine.canonicalCode) ===
    normalizeToken(donorMedicine.canonicalCode);
  const sameGeneric =
    normalizeToken(recipientMedicine.genericName) ===
    normalizeToken(donorMedicine.genericName);

  if (!sameId && !(sameCanonical && sameGeneric)) {
    rejections.push({
      code: "MEDICINE_IDENTITY_MISMATCH",
      category: "MEDICINE_COMPATIBILITY",
      message: `Donor medicine (${donorMedicine.canonicalCode} / ${donorMedicine.genericName}) does not match recipient requirement (${recipientMedicine.canonicalCode} / ${recipientMedicine.genericName}).`,
      metrics: {
        recipientMedicineId: recipientMedicine.id,
        donorMedicineId: donorMedicine.id,
        recipientCanonicalCode: recipientMedicine.canonicalCode,
        donorCanonicalCode: donorMedicine.canonicalCode,
      },
    });
  }

  if (
    normalizeStrength(recipientMedicine.strength) !==
    normalizeStrength(donorMedicine.strength)
  ) {
    rejections.push({
      code: "STRENGTH_MISMATCH",
      category: "MEDICINE_COMPATIBILITY",
      message: `Donor strength (${donorMedicine.strength}) does not match recipient strength (${recipientMedicine.strength}).`,
      metrics: {
        recipientStrength: recipientMedicine.strength,
        donorStrength: donorMedicine.strength,
      },
    });
  }

  if (
    normalizeToken(recipientMedicine.dosageForm) !==
    normalizeToken(donorMedicine.dosageForm)
  ) {
    rejections.push({
      code: "DOSAGE_FORM_MISMATCH",
      category: "MEDICINE_COMPATIBILITY",
      message: `Donor dosage form (${donorMedicine.dosageForm}) does not match recipient dosage form (${recipientMedicine.dosageForm}).`,
      metrics: {
        recipientDosageForm: recipientMedicine.dosageForm,
        donorDosageForm: donorMedicine.dosageForm,
      },
    });
  }

  return rejections;
}

function capabilitiesSatisfyRequirement(
  capabilities: readonly string[],
  requirement: string,
): boolean {
  const normReq = normalizeToken(requirement);
  if (normReq === "NONE") {
    return true;
  }
  const normCaps = capabilities.map(normalizeToken);
  if (normCaps.includes(normReq)) {
    return true;
  }
  // If medicine asks for generic COLD_CHAIN, any specific cold-chain capability satisfies it;
  // conversely if medicine asks for specific FROZEN or ULTRA_COLD, require exact match.
  if (normReq === "COLD_CHAIN") {
    return normCaps.some(isColdChainToken);
  }
  return false;
}

/**
 * Responsibility 11 (storage & cold-chain hard constraints):
 * Validates cold-chain, storage, and handling compatibility across transport and recipient.
 */
export function assessStorageAndHandlingCompatibility(
  medicine: MedicineSpecification,
  recipientFacility: FacilityProfile,
  transportProfile: TransportPricingProfileInput | null,
) {
  const rejections: StructuredRejection[] = [];
  const explanations: StructuredExplanation[] = [];
  const requiresColdChain = medicineRequiresColdChain(medicine);
  const activeStorageReqs = medicine.storageRequirements.filter(
    (req) => normalizeToken(req) !== "NONE",
  );

  // 1. Cold-chain support on transport profile is a hard constraint.
  if (
    activeStorageReqs.length > 0 &&
    transportProfile?.supportedStorageCapabilities === undefined
  ) {
    explanations.push({
      code: "STORAGE_CAPABILITY_UNVERIFIED",
      category: "TRANSPORT_COLD_CHAIN",
      severity: "HIGH",
      message:
        "Transport storage capabilities are unverified. Human review is required.",
    });
  }
  const hasHandlingRestrictions = (medicine.handlingRestrictions ?? []).some(
    (value) => normalizeToken(value) !== "NONE",
  );
  if (
    hasHandlingRestrictions &&
    (transportProfile?.supportedHandlingCapabilities === undefined ||
      recipientFacility.handlingCapabilities === undefined)
  ) {
    explanations.push({
      code: "HANDLING_CAPABILITY_UNVERIFIED",
      category: "TRANSPORT_COLD_CHAIN",
      severity: "HIGH",
      message:
        "Required handling capabilities are unverified. Human review is required.",
    });
  }

  if (requiresColdChain) {
    if (!transportProfile || !transportProfile.supportsColdChain) {
      rejections.push({
        code: "COLD_CHAIN_INCOMPATIBLE",
        category: "TRANSPORT_COLD_CHAIN",
        message: `Medicine ${medicine.canonicalCode} requires cold-chain transport, but ${transportProfile ? `transport profile "${transportProfile.name}" does not support cold chain` : "no cold-chain transport profile is available"}.`,
        metrics: {
          requiresColdChain: true,
          transportSupportsColdChain:
            transportProfile?.supportsColdChain ?? false,
        },
      });
    }
  }

  const supportedStorage = transportProfile?.supportedStorageCapabilities;
  const supportedHandling = transportProfile?.supportedHandlingCapabilities;
  const recipientHandling = recipientFacility.handlingCapabilities;

  // 2. Transport-level explicit storage capability checks (when configured on profile).
  if (
    supportedStorage &&
    activeStorageReqs.length > 0
  ) {
    const missingTransportStorage = activeStorageReqs.filter(
      (req) =>
        !capabilitiesSatisfyRequirement(
          supportedStorage,
          req,
        ),
    );
    if (missingTransportStorage.length > 0) {
      const onlyColdChain = missingTransportStorage.every(isColdChainToken);
      const alreadyRejectedColdChain = rejections.some(
        (r) => r.code === "COLD_CHAIN_INCOMPATIBLE",
      );
      if (!(onlyColdChain && alreadyRejectedColdChain)) {
        rejections.push({
          code: onlyColdChain
            ? "COLD_CHAIN_INCOMPATIBLE"
            : "TRANSPORT_STORAGE_INCOMPATIBLE",
          category: "TRANSPORT_COLD_CHAIN",
          message: `Transport profile "${transportProfile.name}" lacks required storage capabilities: ${missingTransportStorage.join(", ")}.`,
          metrics: {
            missingCapabilities: missingTransportStorage.join(","),
          },
        });
      }
    }
  }

  // 3. Recipient facility storage capability checks.
  if (activeStorageReqs.length > 0) {
    const missingRecipientStorage = activeStorageReqs.filter(
      (req) =>
        !capabilitiesSatisfyRequirement(
          recipientFacility.storageCapabilities,
          req,
        ),
    );
    if (missingRecipientStorage.length > 0) {
      const hasColdChainGap = missingRecipientStorage.some(isColdChainToken);
      rejections.push({
        code: hasColdChainGap
          ? "COLD_CHAIN_INCOMPATIBLE"
          : "RECIPIENT_STORAGE_INCOMPATIBLE",
        category: "TRANSPORT_COLD_CHAIN",
        message: `Recipient facility ${recipientFacility.code} lacks required storage capabilities: ${missingRecipientStorage.join(", ")}.`,
        metrics: {
          recipientFacilityId: recipientFacility.id,
          missingCapabilities: missingRecipientStorage.join(","),
        },
      });
    }
  }

  // 4. Special handling restrictions.
  const activeHandlingRestrictions = (
    medicine.handlingRestrictions ?? []
  ).filter((r) => normalizeToken(r) !== "NONE");

  if (activeHandlingRestrictions.length > 0) {
    const missingTransportHandling =
      supportedHandling
        ? activeHandlingRestrictions.filter(
            (r) =>
              !capabilitiesSatisfyRequirement(
                supportedHandling,
                r,
              ),
          )
        : [];
    const missingRecipientHandling = recipientHandling
      ? activeHandlingRestrictions.filter(
          (r) =>
            !capabilitiesSatisfyRequirement(
              recipientHandling,
              r,
            ),
        )
      : [];

    if (
      missingTransportHandling.length > 0 ||
      missingRecipientHandling.length > 0
    ) {
      rejections.push({
        code: "HANDLING_RESTRICTION_INCOMPATIBLE",
        category: "TRANSPORT_COLD_CHAIN",
        message: `Handling restrictions incompatible (transport missing: [${missingTransportHandling.join(", ")}], recipient missing: [${missingRecipientHandling.join(", ")}]).`,
        metrics: {
          missingTransportCount: missingTransportHandling.length,
          missingRecipientCount: missingRecipientHandling.length,
        },
      });
    }
  }

  return {
    rejections,
    explanations,
    requiresHumanReview: explanations.length > 0,
  };
}

/** Compatibility entry point retained for existing pure callers. */
export function validateStorageAndHandlingCompatibility(
  medicine: MedicineSpecification,
  recipientFacility: FacilityProfile,
  transportProfile: TransportPricingProfileInput | null,
): readonly StructuredRejection[] {
  return assessStorageAndHandlingCompatibility(
    medicine,
    recipientFacility,
    transportProfile,
  ).rejections;
}
