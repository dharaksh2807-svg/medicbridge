"use client";
import type * as React from "react";

import Link from "next/link";

import { Card, CardContent } from "@/components/shared/card";

import { ErrorState } from "@/components/shared/error-state";

import {
  CriticalityBadge,
  DataQualityBadge,
  UrgencyTierBadge,
} from "@/components/shared/status-badge";

import type { FacilityShortageAlert } from "./types";

export function ShortageRowCard({
  item,
  expanded = false,
}: {
  item: FacilityShortageAlert;
  expanded?: boolean;
}) {
  return (
    <div className="rounded-lg border border-[#E2E8F0] bg-white p-4 space-y-2.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mb-mono text-xs font-bold text-[#1E40AF]">
              {item.medicine.canonicalCode}
            </span>
            <UrgencyTierBadge tier={item.urgencyTier} compact />
            <CriticalityBadge criticality={item.medicine.criticality} compact />
            <DataQualityBadge quality={item.dataQuality} compact />
          </div>
          <p className="text-sm font-semibold text-[#0F172A]">
            {item.medicine.displayName}
          </p>
        </div>

        <div className="mb-tabular text-right text-xs">
          <p className="font-bold text-[#991B1B]">
            {item.daysOfSupply !== null
              ? `${item.daysOfSupply.toFixed(1)} days supply`
              : "Supply unknown"}
          </p>
          <p className="text-[#64748B]">
            Need: {item.recipientNeedQuantity}{" "}
            {item.medicine.unitOfMeasure.toLowerCase()}
          </p>
        </div>
      </div>

      <div className="mb-tabular grid grid-cols-2 gap-2 rounded-md border border-[#F1F5F9] bg-[#F8FAFC] px-3 py-2 text-xs sm:grid-cols-4">
        <div>
          <span className="text-[#64748B]">Usable: </span>
          <strong className="text-[#0F172A]">
            {item.usableAvailableQuantity}
          </strong>
        </div>
        <div>
          <span className="text-[#64748B]">Safety Stock: </span>
          <strong className="text-[#0F172A]">{item.safetyStockQuantity}</strong>
        </div>
        <div>
          <span className="text-[#64748B]">Confirmed In: </span>
          <strong className="text-[#0F172A]">
            {item.confirmedInboundQuantity}
          </strong>
        </div>
        <div>
          <span className="text-[#64748B]">ADU: </span>
          <strong className="text-[#0F172A]">
            {item.averageDailyUsage.toFixed(1)}/d
          </strong>
        </div>
      </div>

      <p className="text-xs text-[#334155]">{item.recommendedSummary}</p>

      {expanded ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#F1F5F9] pt-2 text-[11px] text-[#64748B]">
          <div className="flex flex-wrap items-center gap-1.5">
            {item.reasonCodes.map((code) => (
              <span
                key={code}
                className="mb-mono rounded border border-[#CBD5E1] bg-[#F8FAFC] px-1.5 py-0.5 text-[10px] font-semibold text-[#334155]"
              >
                {code}
              </span>
            ))}
          </div>
          {item.donorCandidateCode ? (
            <Link
              href={`/facilities/${item.donorCandidateCode}`}
              className="font-semibold text-[#1E40AF] hover:underline"
            >
              Inspect Donor {item.donorCandidateCode}
            </Link>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function OperationalPendingCard({
  facilityCode,
  state,
}: {
  facilityCode: string;
  state: "loading" | "unavailable";
}) {
  return (
    <Card>
      <CardContent className="py-10 text-center text-sm text-[#475569]">
        {state === "loading"
          ? `Loading authoritative operational metrics for ${facilityCode}...`
          : `Operational snapshot for ${facilityCode} is currently unavailable.`}
      </CardContent>
    </Card>
  );
}

export function ScopeRestrictedOperationalCard({
  facilityCode,
}: {
  facilityCode: string;
}) {
  return (
    <ErrorState
      kind="forbidden"
      title={`Operational records for ${facilityCode} are scope-restricted`}
      message={`Active facility membership in ${facilityCode} or PLATFORM_ADMIN is required to inspect raw batch inventory, consumption history, internal transfers, and append-only ledger records.`}
      backHref="/facilities"
      backLabel="Return to Facility Directory"
    />
  );
}

export function FacilityOperationalPanel({
  facilityCode,
  inScope,
  available,
  loadState,
  children,
}: {
  facilityCode: string;
  inScope: boolean;
  available: boolean;
  loadState: "loading" | "loaded" | "error";
  children?: React.ReactNode;
}) {
  if (!inScope)
    return <ScopeRestrictedOperationalCard facilityCode={facilityCode} />;
  if (!available)
    return (
      <OperationalPendingCard
        facilityCode={facilityCode}
        state={loadState === "error" ? "unavailable" : "loading"}
      />
    );
  return <>{children}</>;
}
