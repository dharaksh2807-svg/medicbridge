import { z } from "zod";
import { usableQuantity } from "@/domain/inventory/quantities";
import type {
  BatchEligibilityResult,
  ExclusionReasonCode,
  ExpiryBatchInput,
} from "./types";

const MS_PER_DAY = 86_400_000;

export function parseIsoDateUtc(isoDate: string, fieldName: string): number {
  const parsed = z.iso.date().safeParse(isoDate);
  if (!parsed.success) {
    throw new Error(
      `Invalid ISO date (YYYY-MM-DD) for ${fieldName}: "${isoDate}"`,
    );
  }
  return Date.parse(`${parsed.data}T00:00:00.000Z`);
}

export function calculateDaysUntilExpiry(
  expiryDate: string,
  asOfFacilityDate: string,
): number {
  const expiryMs = parseIsoDateUtc(expiryDate, "expiryDate");
  const asOfMs = parseIsoDateUtc(asOfFacilityDate, "asOfFacilityDate");
  return Math.round((expiryMs - asOfMs) / MS_PER_DAY);
}

export function evaluateBatchEligibility(
  batch: ExpiryBatchInput,
  asOfFacilityDate: string,
): BatchEligibilityResult {
  const daysUntilExpiry = calculateDaysUntilExpiry(
    batch.expiryDate,
    asOfFacilityDate,
  );
  const isExpired = batch.expiryDate < asOfFacilityDate;
  const exclusionReasons: ExclusionReasonCode[] = [];

  let authoritativeUsableQuantity = 0;
  try {
    authoritativeUsableQuantity = usableQuantity(
      {
        physicalQuantity: batch.physicalQuantity,
        reservedQuantity: batch.reservedQuantity,
        quarantinedQuantity: batch.quarantinedQuantity,
        expiredQuantity: batch.expiredQuantity,
        expiryDate: batch.expiryDate,
        qualityStatus: batch.qualityStatus,
      },
      asOfFacilityDate,
    );
  } catch {
    exclusionReasons.push("INVALID_BUCKETS");
  }

  if (isExpired) {
    exclusionReasons.push("EXPIRED");
  }

  if (batch.qualityStatus !== "RELEASED") {
    exclusionReasons.push("NOT_QUALITY_RELEASED");
  }

  if (
    !isExpired &&
    batch.qualityStatus === "RELEASED" &&
    authoritativeUsableQuantity === 0 &&
    !exclusionReasons.includes("INVALID_BUCKETS")
  ) {
    if (
      batch.physicalQuantity > 0 &&
      batch.quarantinedQuantity >= batch.physicalQuantity
    ) {
      exclusionReasons.push("FULLY_QUARANTINED");
    } else if (
      batch.physicalQuantity > 0 &&
      batch.reservedQuantity >= batch.physicalQuantity
    ) {
      exclusionReasons.push("FULLY_RESERVED");
    } else {
      exclusionReasons.push("ZERO_USABLE_QUANTITY");
    }
  }

  const isEligible =
    exclusionReasons.length === 0 && authoritativeUsableQuantity > 0;

  return {
    batch,
    isEligible,
    isExpired,
    daysUntilExpiry,
    authoritativeUsableQuantity,
    exclusionReasons,
  };
}
