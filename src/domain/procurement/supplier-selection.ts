/**
 * MediBridge — Phase 4D: Deterministic Supplier Selection & Lead-Time Resolution.
 *
 * Filters active compatible supplier offers, resolves supplier lead times with
 * explicit fallback when missing, and breaks ties deterministically.
 */

import type { UUID } from "@/contracts/dto";
import type {
  ResolvedProcurementConfig,
  SupplierMedicineOffer,
  SupplierSelectionResult,
} from "./types";

function isValidPositiveInt(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

function isValidNonNegativeInt(
  value: number | null | undefined,
): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function compareNullableAsc(
  a: number | null | undefined,
  b: number | null | undefined,
  validator: (v: number | null | undefined) => v is number,
): number {
  const aValid = validator(a);
  const bValid = validator(b);
  if (aValid && bValid) return a - b;
  if (aValid && !bValid) return -1;
  if (!aValid && bValid) return 1;
  return 0;
}

function compareOffers(
  a: SupplierMedicineOffer,
  b: SupplierMedicineOffer,
  strategy: ResolvedProcurementConfig["supplierSelectionStrategy"],
): number {
  if (strategy === "FASTEST_LEAD_TIME") {
    const leadCmp = compareNullableAsc(
      a.leadTimeDays,
      b.leadTimeDays,
      isValidPositiveInt,
    );
    if (leadCmp !== 0) return leadCmp;

    const costCmp = compareNullableAsc(
      a.unitCostMinor,
      b.unitCostMinor,
      isValidNonNegativeInt,
    );
    if (costCmp !== 0) return costCmp;
  } else {
    // Default: LOWEST_COST
    const costCmp = compareNullableAsc(
      a.unitCostMinor,
      b.unitCostMinor,
      isValidNonNegativeInt,
    );
    if (costCmp !== 0) return costCmp;

    const leadCmp = compareNullableAsc(
      a.leadTimeDays,
      b.leadTimeDays,
      isValidPositiveInt,
    );
    if (leadCmp !== 0) return leadCmp;
  }

  const moqCmp = compareNullableAsc(
    a.minimumOrderQuantity,
    b.minimumOrderQuantity,
    isValidPositiveInt,
  );
  if (moqCmp !== 0) return moqCmp;

  const packCmp = compareNullableAsc(a.packSize, b.packSize, isValidPositiveInt);
  if (packCmp !== 0) return packCmp;

  return a.supplierId.localeCompare(b.supplierId);
}

export function selectSupplierOffer(
  medicineId: UUID,
  offers: readonly SupplierMedicineOffer[] | undefined,
  config: ResolvedProcurementConfig,
): SupplierSelectionResult {
  const list = offers ?? [];
  const eligible: SupplierMedicineOffer[] = [];
  const rejectedOffers: SupplierSelectionResult["rejectedOffers"] = [];

  for (let i = 0; i < list.length; i += 1) {
    const offer = list[i];
    if (offer.medicineId !== medicineId) {
      rejectedOffers.push({
        supplierId: offer.supplierId,
        reason: "MEDICINE_MISMATCH",
      });
      continue;
    }
    if (offer.supplierStatus.toUpperCase() !== "ACTIVE") {
      rejectedOffers.push({
        supplierId: offer.supplierId,
        reason: "INACTIVE_SUPPLIER",
      });
      continue;
    }
    if (offer.isAvailable === false) {
      rejectedOffers.push({
        supplierId: offer.supplierId,
        reason: "OFFER_UNAVAILABLE",
      });
      continue;
    }
    eligible.push(offer);
  }

  if (eligible.length === 0) {
    return {
      status: "UNAVAILABLE",
      selectedOffer: null,
      supplierId: null,
      effectiveLeadTimeDays: config.fallbackLeadTimeDays,
      leadTimeSource: "FALLBACK_CONFIG",
      effectiveMinimumOrderQuantity: 1,
      effectivePackSize: 1,
      eligibleOfferCount: 0,
      rejectedOffers,
    };
  }

  let selected: SupplierMedicineOffer | undefined;
  if (config.preferredSupplierId !== null) {
    selected = eligible.find(
      (o) => o.supplierId === config.preferredSupplierId,
    );
  }

  if (!selected) {
    const sorted = [...eligible].sort((a, b) =>
      compareOffers(a, b, config.supplierSelectionStrategy),
    );
    selected = sorted[0];
  }

  const hasValidLeadTime = isValidPositiveInt(selected.leadTimeDays);
  const effectiveLeadTimeDays = isValidPositiveInt(selected.leadTimeDays)
    ? selected.leadTimeDays
    : config.fallbackLeadTimeDays;
  const leadTimeSource = hasValidLeadTime
    ? "SUPPLIER_OFFER"
    : "FALLBACK_CONFIG";

  const effectiveMinimumOrderQuantity = isValidPositiveInt(
    selected.minimumOrderQuantity,
  )
    ? selected.minimumOrderQuantity
    : 1;
  const effectivePackSize = isValidPositiveInt(selected.packSize)
    ? selected.packSize
    : 1;

  return {
    status: hasValidLeadTime ? "SELECTED" : "SELECTED_MISSING_LEAD_TIME",
    selectedOffer: selected,
    supplierId: selected.supplierId,
    effectiveLeadTimeDays,
    leadTimeSource,
    effectiveMinimumOrderQuantity,
    effectivePackSize,
    eligibleOfferCount: eligible.length,
    rejectedOffers,
  };
}
