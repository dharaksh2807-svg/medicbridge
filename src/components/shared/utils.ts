import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/**
 * Combines conditional class strings and resolves Tailwind utility conflicts.
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/**
 * Formats integer minor currency units (e.g. INR paise) for display.
 * Clearly separates display formatting from authoritative calculation.
 */
export function formatMinorCurrency(
  amountMinor: number | null | undefined,
  currency = "INR",
): string {
  if (amountMinor === null || amountMinor === undefined) {
    return "Unknown";
  }
  const major = amountMinor / 100;
  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
    }).format(major);
  } catch {
    return `${currency} ${major.toFixed(2)}`;
  }
}
