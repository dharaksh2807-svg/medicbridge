"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  Building2,
  CheckCircle2,
  Clock,
  ExternalLink,
  FlaskConical,
  GitCompareArrows,
  Lock,
  MapPin,
  PackageCheck,
  Route,
  ShieldAlert,
  Snowflake,
  Truck,
  X,
} from "lucide-react";
import { Button } from "@/components/shared/button";
import {
  ColdChainBadge,
  CriticalityBadge,
  ProvenanceBadge,
  RouteSourceBadge,
  StatusBadge,
  UrgencyTierBadge,
} from "@/components/shared/status-badge";
import { cn, formatMinorCurrency } from "@/components/shared/utils";
import { buildProfileVariantForCandidate } from "./mock-logistics-data";
import type {
  ActiveTransferCorridor,
  EnrichedDonorCandidate,
  InspectorTab,
  LogisticsMapActorScope,
  MapFacilityNode,
  RouteAlternativeComparisonRow,
  RouteGeometryCorridor,
  ShortageRecommendationCase,
  TransportProfileOption,
} from "./types";

export function formatMinutesLabel(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined || !Number.isFinite(minutes)) {
    return "Unknown";
  }
  const abs = Math.abs(Math.round(minutes));
  const hours = Math.floor(abs / 60);
  const mins = abs % 60;
  const formatted = hours > 0 ? `${hours}h ${mins}m` : `${mins}m`;
  if (minutes < 0) return `-${formatted}`;
  return formatted;
}

export function computeDetourRatio(
  roadKm: number | null,
  straightKm: number | null,
): number | null {
  if (
    roadKm === null ||
    straightKm === null ||
    straightKm <= 0 ||
    !Number.isFinite(roadKm) ||
    !Number.isFinite(straightKm)
  ) {
    return null;
  }
  return Number((roadKm / straightKm).toFixed(2));
}

export function canActorDraftTransfer(
  scope: LogisticsMapActorScope,
  donorFacilityId: string,
  recipientFacilityId: string,
): boolean {
  if (scope.isAdmin) return true;
  const hasProposeRole =
    scope.roles.includes("FACILITY_MANAGER") ||
    scope.roles.includes("INVENTORY_OFFICER");
  if (!hasProposeRole) return false;
  return (
    scope.facilityIds.includes(donorFacilityId) ||
    scope.facilityIds.includes(recipientFacilityId)
  );
}

export function buildAlternativeComparisonRows(params: {
  shortage: ShortageRecommendationCase;
  transportProfiles: TransportProfileOption[];
  selectedCandidate: EnrichedDonorCandidate | null;
}): RouteAlternativeComparisonRow[] {
  const { shortage, transportProfiles, selectedCandidate } = params;

  const baseRows: EnrichedDonorCandidate[] = [...shortage.candidates];

  // Also include alternative transport profile variants for the currently selected donor
  // so operators can compare e.g. Standard Ambient Van vs Heavy Truck or Cold-Chain Van vs Express Courier.
  if (selectedCandidate && shortage.dataSource !== "api") {
    const requiresColdChain = shortage.medicine.storageRequirements.some((r) =>
      r.toUpperCase().includes("COLD_CHAIN"),
    );
    const altProfiles = transportProfiles.filter(
      (p) =>
        p.key !== selectedCandidate.transportProfileKey &&
        (requiresColdChain ? p.supportsColdChain : !p.supportsColdChain),
    );
    for (const profile of altProfiles) {
      baseRows.push(
        buildProfileVariantForCandidate({
          shortage,
          donorCandidate: selectedCandidate,
          profile,
        }),
      );
    }
  }

  const feasibleRows = baseRows.filter((r) => r.candidate.feasible);
  const minEta = feasibleRows.reduce<number | null>((best, r) => {
    const eta = r.candidate.transport.totalEtaMinutes;
    if (eta === null) return best;
    return best === null || eta < best ? eta : best;
  }, null);

  const minCost = feasibleRows.reduce<number | null>((best, r) => {
    const cost = r.candidate.cost.totalCostMinor;
    if (cost === null) return best;
    return best === null || cost < best ? cost : best;
  }, null);

  const maxRank = feasibleRows.reduce<number | null>((best, r) => {
    const score = r.candidate.rankScore;
    if (score === null) return best;
    return best === null || score > best ? score : best;
  }, null);

  return baseRows.map((row) => ({
    id: `${row.candidate.donorFacility.id}:${row.transportProfileKey}`,
    donorFacility: row.candidate.donorFacility,
    donorCode: row.donorCode,
    donorName: row.donorName,
    transportProfileKey: row.transportProfileKey,
    transportProfileName: row.transportProfileName,
    feasible: row.candidate.feasible,
    rejectionCodes: row.candidate.rejectionCodes,
    transferableQuantity: row.candidate.transferableQuantity,
    route: row.candidate.route,
    transport: row.candidate.transport,
    cost: row.candidate.cost,
    rankScore: row.candidate.rankScore,
    detourRatio: computeDetourRatio(
      row.candidate.route.roadDistanceKm,
      row.candidate.route.straightLineDistanceKm,
    ),
    isFastestOnTime:
      row.candidate.feasible &&
      row.candidate.transport.feasibility === "ON_TIME" &&
      row.candidate.transport.totalEtaMinutes !== null &&
      row.candidate.transport.totalEtaMinutes === minEta,
    isLowestCost:
      row.candidate.feasible &&
      row.candidate.cost.totalCostMinor !== null &&
      row.candidate.cost.totalCostMinor === minCost,
    isTopRanked:
      row.candidate.feasible &&
      row.candidate.rankScore !== null &&
      row.candidate.rankScore === maxRank,
    provenance: row.provenance,
  }));
}

export interface TransferRecommendationDialogProps {
  shortage: ShortageRecommendationCase;
  donorCandidate: EnrichedDonorCandidate;
  scope: LogisticsMapActorScope;
  withShellParams: (href: string) => string;
  onClose: () => void;
}

export function TransferRecommendationDialog({
  shortage,
  donorCandidate,
  scope,
  withShellParams,
  onClose,
}: TransferRecommendationDialogProps) {
  const closeRef = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    closeRef.current?.focus();
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const cand = donorCandidate.candidate;
  const canDraft = canActorDraftTransfer(
    scope,
    cand.donorFacility.id,
    shortage.recommendation.recipientFacilityId,
  );
  const transferQty = cand.transferableQuantity;
  const isProviderRoute =
    cand.route.source === "OSRM" ||
    cand.route.source === "OTHER_PROVIDER" ||
    (cand.route.source === "CACHE" && cand.route.originalSource !== "SIMULATED");

  const redistributionHref = withShellParams(
    `/redistribution?recipientFacilityId=${encodeURIComponent(shortage.recommendation.recipientFacilityId)}&medicineId=${encodeURIComponent(shortage.medicine.id)}&donorFacilityId=${encodeURIComponent(cand.donorFacility.id)}`,
  );
  const newTransferHref = withShellParams(
    `/transfers/new?recommendationId=${encodeURIComponent(shortage.recommendation.id)}&recipientFacilityId=${encodeURIComponent(shortage.recommendation.recipientFacilityId)}&donorFacilityId=${encodeURIComponent(cand.donorFacility.id)}&medicineId=${encodeURIComponent(shortage.medicine.id)}&quantity=${encodeURIComponent(String(transferQty))}`,
  );
  const transportCompareHref = withShellParams(
    `/logistics/transport?recipientFacilityId=${encodeURIComponent(shortage.recommendation.recipientFacilityId)}&medicineId=${encodeURIComponent(shortage.medicine.id)}`,
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="transfer-rec-dialog-title"
      data-testid="transfer-recommendation-dialog"
      className="fixed inset-0 z-[1200] flex items-center justify-center bg-[#0F172A]/60 p-4"
    >
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-[#CBD5E1] bg-white shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-[#E2E8F0] px-5 py-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="transfer-rec-dialog-title"
                className="text-base font-semibold text-[#0F172A]"
              >
                Transfer Recommendation Summary
              </h2>
              <UrgencyTierBadge tier={shortage.recommendation.priority} compact />
              <ProvenanceBadge provenance={donorCandidate.provenance} compact />
            </div>
            <p className="text-xs text-[#475569]">
              {donorCandidate.donorCode} ({donorCandidate.donorName}) →{" "}
              {shortage.recipientCode} ({shortage.recipientName}) ·{" "}
              {shortage.medicine.displayName}
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            aria-label="Close transfer recommendation summary"
            onClick={onClose}
            className="rounded-md p-1.5 text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A]"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-4 p-5 text-xs">
          {/* Governance notice */}
          <div className="flex items-start gap-2.5 rounded-md border border-[#C7D2FE] bg-[#EEF2FF] p-3 text-[#3730A3]">
            <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <div>
              <div className="font-semibold">
                Human Approval & Server Validation Required
              </div>
              <p className="mt-0.5 leading-relaxed">
                {shortage.dataSource === "api"
                  ? "This recommendation is advisory decision support derived from persisted database snapshots and server safety rules. Authoritative stock reservation, separation-of-duties approval, and ledger mutations execute strictly server-side after human submission."
                  : "This recommendation is advisory decision support derived from deterministic fixtures. Authoritative stock reservation, separation-of-duties approval, and ledger mutations execute strictly server-side after human submission."}
              </p>
            </div>
          </div>

          {/* Core quantities & donor safety stock check */}
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <div className="text-[11px] font-medium text-[#64748B]">
                Recommended Transfer Qty
              </div>
              <div className="mt-1 text-lg font-bold text-[#0F172A] mb-tabular">
                {cand.feasible ? transferQty : 0} {shortage.medicine.unitOfMeasure}
              </div>
              <div className="mt-0.5 text-[11px] text-[#475569]">
                Recipient need: {shortage.recommendation.requiredQuantity}
              </div>
            </div>

            <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <div className="text-[11px] font-medium text-[#64748B]">
                Donor Post-Transfer Buffer
              </div>
              <div className="mt-1 text-lg font-bold text-[#166534] mb-tabular">
                {donorCandidate.donorPostTransferUsable} units
              </div>
              <div className="mt-0.5 text-[11px] text-[#475569]">
                Safety stock floor: {donorCandidate.donorSafetyStock} (
                {donorCandidate.donorDaysOfSupplyAfter ?? "--"}d)
              </div>
            </div>

            <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <div className="text-[11px] font-medium text-[#64748B]">
                Estimated Transport Cost
              </div>
              <div className="mt-1 text-lg font-bold text-[#0F172A] mb-tabular">
                {formatMinorCurrency(cand.cost.totalCostMinor, cand.cost.currency)}
              </div>
              <div className="mt-0.5 text-[11px] text-[#475569]">
                {cand.cost.costPerUnitMinor !== null
                  ? `${formatMinorCurrency(cand.cost.costPerUnitMinor, cand.cost.currency)} / unit`
                  : "Incomplete rate"}
              </div>
            </div>
          </div>

          {/* Route, ETA, Deadline & Provenance */}
          <div className="rounded-md border border-[#E2E8F0] p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-[#0F172A]">
                Logistics Corridor & Feasibility
              </span>
              <div className="flex items-center gap-1.5">
                <RouteSourceBadge source={cand.route.source} compact />
                <StatusBadge
                  tone={
                    cand.transport.feasibility === "ON_TIME"
                      ? "healthy"
                      : cand.transport.feasibility === "LATE"
                        ? "critical"
                        : "warning"
                  }
                  label={
                    cand.transport.feasibility === "ON_TIME"
                      ? `ON TIME (${formatMinutesLabel(cand.transport.deadlineMarginMinutes)} slack)`
                      : cand.transport.feasibility === "LATE"
                        ? `LATE (${formatMinutesLabel(cand.transport.deadlineMarginMinutes)})`
                        : "ETA UNKNOWN"
                  }
                  compact
                />
              </div>
            </div>

            <div className="grid gap-2 sm:grid-cols-2 mb-tabular text-[#334155]">
              <div>
                Road Distance:{" "}
                <strong>
                  {cand.route.roadDistanceKm !== null
                    ? `${cand.route.roadDistanceKm.toFixed(1)} km`
                    : "Unavailable"}
                </strong>
              </div>
              <div>
                Straight-Line (Haversine):{" "}
                <strong>
                  {cand.route.straightLineDistanceKm !== null
                    ? `${cand.route.straightLineDistanceKm.toFixed(2)} km`
                    : "--"}
                </strong>
              </div>
              <div>
                Total ETA:{" "}
                <strong>
                  {cand.transport.totalEtaMinutes !== null
                    ? `${cand.transport.totalEtaMinutes} min`
                    : "Unknown"}
                </strong>{" "}
                ({donorCandidate.transportProfileName})
              </div>
              <div>
                Provenance:{" "}
                <strong>
                  {isProviderRoute
                    ? "Provider / Cached Routing"
                    : "Deterministic Simulated Fixture"}
                </strong>
              </div>
            </div>

            {cand.batchAllocations.length > 0 ? (
              <div className="border-t border-[#E2E8F0] pt-2.5">
                <div className="font-semibold text-[#0F172A] mb-1">
                  FEFO Batch Allocations
                </div>
                <div className="flex flex-wrap gap-2">
                  {cand.batchAllocations.map((alloc) => (
                    <span
                      key={alloc.batchId}
                      className="inline-flex items-center gap-1.5 rounded border border-[#CBD5E1] bg-[#F8FAFC] px-2.5 py-1 mb-mono text-[11px] text-[#0F172A]"
                    >
                      <PackageCheck className="size-3.5 text-[#16A34A]" aria-hidden="true" />
                      {donorCandidate.batchNumbers[alloc.batchId] ?? alloc.batchId}:{" "}
                      <strong>{alloc.quantity}</strong> (exp {alloc.expiryDate})
                    </span>
                  ))}
                </div>
              </div>
            ) : null}

            {!cand.feasible && cand.rejectionCodes.length > 0 ? (
              <div className="rounded border border-[#FECACA] bg-[#FEF2F2] p-2.5 text-[#991B1B]">
                <span className="font-semibold">Blocked by Hard Constraint: </span>
                <span className="mb-mono">{cand.rejectionCodes.join(", ")}</span>
              </div>
            ) : null}
          </div>

          {!canDraft ? (
            <div className="flex items-start gap-2 rounded-md border border-[#FED7AA] bg-[#FFF7ED] p-3 text-[#9A3412]">
              <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>
                Your active role ({scope.roles.join(", ")}) or facility scope does not authorize initiating transfer proposals for this donor/recipient pair.
              </span>
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href={redistributionHref}>
                Open Redistribution Centre
                <ExternalLink className="size-3.5" aria-hidden="true" />
              </Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href={transportCompareHref}>
                Transport Comparison
                <ExternalLink className="size-3.5" aria-hidden="true" />
              </Link>
            </Button>
          </div>

          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={onClose}>
              Close
            </Button>
            {canDraft && cand.feasible ? (
              <Button size="sm" asChild>
                <Link href={newTransferHref}>
                  Draft Transfer Request
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
              </Button>
            ) : (
              <Button size="sm" disabled>
                Draft Transfer Request
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export interface MapEntityInspectorDrawerProps {
  activeTab: InspectorTab;
  onTabChange: (tab: InspectorTab) => void;
  selectedFacility: MapFacilityNode | null;
  shortagesForFacility: ShortageRecommendationCase[];
  allShortages: ShortageRecommendationCase[];
  selectedShortage: ShortageRecommendationCase | null;
  selectedDonor: EnrichedDonorCandidate | null;
  selectedTransportProfileKey: string;
  transportProfiles: TransportProfileOption[];
  activeTransfersForFacility: ActiveTransferCorridor[];
  adHocCorridor: RouteGeometryCorridor | null;
  scope: LogisticsMapActorScope;
  withShellParams: (href: string) => string;
  onSelectShortage: (recommendationId: string) => void;
  onSelectDonor: (donorFacilityId: string) => void;
  onChangeTransportProfile: (profileKey: string) => void;
  onOpenRecommendation: () => void;
}

export function MapEntityInspectorDrawer({
  activeTab,
  onTabChange,
  selectedFacility,
  shortagesForFacility,
  allShortages,
  selectedShortage,
  selectedDonor,
  selectedTransportProfileKey,
  transportProfiles,
  activeTransfersForFacility,
  adHocCorridor,
  withShellParams,
  onSelectShortage,
  onSelectDonor,
  onChangeTransportProfile,
  onOpenRecommendation,
}: MapEntityInspectorDrawerProps) {
  const comparisonRows = React.useMemo(() => {
    if (!selectedShortage) return [];
    return buildAlternativeComparisonRows({
      shortage: selectedShortage,
      transportProfiles,
      selectedCandidate: selectedDonor,
    });
  }, [selectedShortage, transportProfiles, selectedDonor]);

  const effectiveSelectedDonor = React.useMemo(() => {
    if (!selectedShortage || !selectedDonor) return null;
    if (selectedTransportProfileKey === selectedDonor.transportProfileKey) {
      return selectedDonor;
    }
    const profile = transportProfiles.find(
      (p) => p.key === selectedTransportProfileKey,
    );
    if (!profile || selectedShortage.dataSource === "api") return selectedDonor;
    return buildProfileVariantForCandidate({
      shortage: selectedShortage,
      donorCandidate: selectedDonor,
      profile,
    });
  }, [
    selectedShortage,
    selectedDonor,
    selectedTransportProfileKey,
    transportProfiles,
  ]);

  const eligibleDonors =
    selectedShortage?.candidates.filter((c) => c.candidate.feasible) ?? [];
  const constrainedDonors =
    selectedShortage?.candidates.filter((c) => !c.candidate.feasible) ?? [];

  const candidateMatchForSelectedFacility =
    selectedFacility && selectedShortage
      ? selectedShortage.candidates.find(
          (c) =>
            c.candidate.donorFacility.id === selectedFacility.facility.id ||
            c.donorCode === selectedFacility.facility.code,
        ) ?? null
      : null;

  return (
    <aside
      aria-label="Logistics network inspector"
      data-testid="map-entity-inspector"
      className="flex w-full flex-col border-t border-[#E2E8F0] bg-white lg:w-[440px] lg:shrink-0 lg:border-t-0 lg:border-l xl:w-[470px]"
    >
      {/* Inspector Tab Switcher */}
      <div
        role="tablist"
        aria-label="Inspector views"
        className="grid grid-cols-3 border-b border-[#E2E8F0] bg-[#F8FAFC] p-1"
      >
        {(
          [
            { id: "facility", label: "Facility Details" },
            { id: "donors", label: "Donors & Route" },
            { id: "alternatives", label: "Compare Routes" },
          ] as const
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onTabChange(tab.id)}
              className={cn(
                "rounded-md px-2.5 py-2 text-xs font-semibold transition-colors",
                active
                  ? "bg-white text-[#1E40AF] shadow-sm ring-1 ring-[#E2E8F0]"
                  : "text-[#475569] hover:text-[#0F172A]",
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* TAB 1: FACILITY DETAILS */}
        {activeTab === "facility" ? (
          selectedFacility ? (
            <div className="space-y-4" data-testid="facility-details-panel">
              <div className="space-y-2 border-b border-[#E2E8F0] pb-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="mb-mono rounded bg-[#F1F5F9] px-2 py-0.5 text-xs font-bold text-[#0F172A]">
                    {selectedFacility.facility.code}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {selectedFacility.worstSeverity !== "NONE" ? (
                      <UrgencyTierBadge
                        tier={selectedFacility.worstSeverity}
                        compact
                      />
                    ) : selectedFacility.surplusMedicineCount > 0 ? (
                      <StatusBadge tone="surplus" label="Surplus Donor" compact />
                    ) : (
                      <StatusBadge
                        tone="healthy"
                        label="Balanced"
                        icon={CheckCircle2}
                        compact
                      />
                    )}
                    <StatusBadge
                      tone={selectedFacility.isInUserScope ? "healthy" : "neutral"}
                      label={
                        selectedFacility.isInUserScope
                          ? "In Your Scope"
                          : "Network Summary"
                      }
                      compact
                    />
                  </div>
                </div>

                <h2 className="text-base font-semibold text-[#0F172A]">
                  {selectedFacility.facility.name}
                </h2>

                <div className="flex flex-wrap items-center gap-2 text-xs text-[#475569]">
                  <span className="inline-flex items-center gap-1">
                    <Building2 className="size-3.5" aria-hidden="true" />
                    {selectedFacility.facility.type.replaceAll("_", " ")}
                  </span>
                  <span>·</span>
                  <span>{selectedFacility.region}</span>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {selectedFacility.coordinatesValid &&
                  selectedFacility.facility.latitude !== null &&
                  selectedFacility.facility.longitude !== null ? (
                    <span className="mb-mono inline-flex items-center gap-1 text-[#334155]">
                      <MapPin className="size-3.5 text-[#1E40AF]" aria-hidden="true" />
                      {selectedFacility.facility.latitude.toFixed(4)}° N,{" "}
                      {selectedFacility.facility.longitude.toFixed(4)}° E
                    </span>
                  ) : (
                    <StatusBadge
                      tone="warning"
                      label="Coordinates Missing / Invalid"
                      icon={AlertTriangle}
                      compact
                    />
                  )}
                  <ColdChainBadge
                    requirement={selectedFacility.hasColdChain ? "COLD_CHAIN" : "AMBIENT"}
                    compact
                  />
                </div>

                {selectedFacility.facility.address ? (
                  <p className="text-xs text-[#64748B]">
                    {selectedFacility.facility.address}
                  </p>
                ) : null}
              </div>

              {/* Quick Donor Context Banner if this facility is a candidate for active shortage */}
              {candidateMatchForSelectedFacility && selectedShortage ? (
                <div className="rounded-lg border border-[#BAE6FD] bg-[#F0F9FF] p-3 text-xs space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#075985]">
                      Donor Candidate for {selectedShortage.recipientCode}
                    </span>
                    <StatusBadge
                      tone={
                        candidateMatchForSelectedFacility.candidate.feasible
                          ? "healthy"
                          : "critical"
                      }
                      label={
                        candidateMatchForSelectedFacility.candidate.feasible
                          ? `${candidateMatchForSelectedFacility.candidate.transferableQuantity} units eligible`
                          : "Constrained"
                      }
                      compact
                    />
                  </div>
                  <p className="text-[#0C4A6E]">
                    {candidateMatchForSelectedFacility.reasonSummary}
                  </p>
                  <Button
                    size="xs"
                    onClick={() => {
                      onSelectDonor(selectedFacility.facility.id);
                      onTabChange("donors");
                    }}
                  >
                    Inspect Donor Route & ETA
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </Button>
                </div>
              ) : null}

              {/* Active Shortages at This Facility */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-[#475569]">
                    Active Shortages ({shortagesForFacility.length})
                  </h3>
                </div>

                {shortagesForFacility.length > 0 ? (
                  <div className="space-y-2">
                    {shortagesForFacility.map((item) => {
                      const isCurrent =
                        selectedShortage?.recommendation.id ===
                        item.recommendation.id;
                      const eligibleCount = item.candidates.filter(
                        (c) => c.candidate.feasible,
                      ).length;

                      return (
                        <div
                          key={item.recommendation.id}
                          className={cn(
                            "rounded-lg border p-3 text-xs space-y-2",
                            isCurrent
                              ? "border-[#2563EB] bg-[#EFF6FF]/60"
                              : "border-[#E2E8F0] bg-[#F8FAFC]",
                          )}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="mb-mono text-[11px] font-semibold text-[#475569]">
                                {item.medicine.canonicalCode}
                              </div>
                              <div className="font-semibold text-[#0F172A]">
                                {item.medicine.displayName}
                              </div>
                            </div>
                            <UrgencyTierBadge
                              tier={item.recommendation.priority}
                              compact
                            />
                          </div>

                          <div className="flex flex-wrap items-center gap-3 text-[#475569] mb-tabular">
                            <span>
                              Usable:{" "}
                              <strong>{item.usableAvailableQuantity}</strong>
                            </span>
                            <span>
                              Cover: <strong>{item.daysOfSupply ?? "--"}d</strong>
                            </span>
                            <span>
                              Need:{" "}
                              <strong>
                                {item.recommendation.requiredQuantity}
                              </strong>
                            </span>
                            <span>
                              Donors: <strong>{eligibleCount}</strong> eligible
                            </span>
                          </div>

                          <Button
                            variant={isCurrent ? "default" : "outline"}
                            size="xs"
                            className="w-full"
                            onClick={() => onSelectShortage(item.recommendation.id)}
                          >
                            Select Shortage Recipient & Find Donors
                            <ArrowRight className="size-3.5" aria-hidden="true" />
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 text-xs text-[#64748B]">
                    No active medicine shortages assigned at this facility.
                  </div>
                )}
              </div>

              {/* Surplus Stock Highlights */}
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-[#475569]">
                  Donor Surplus Highlights (
                  {selectedFacility.surplusHighlights.length})
                </h3>
                {selectedFacility.surplusHighlights.length > 0 ? (
                  <div className="space-y-1.5">
                    {selectedFacility.surplusHighlights.map((item) => (
                      <div
                        key={item.medicineId}
                        className="flex items-center justify-between rounded-md border border-[#BAE6FD] bg-[#F0F9FF]/60 px-3 py-2 text-xs"
                      >
                        <div>
                          <div className="font-medium text-[#0F172A]">
                            {item.displayName}
                          </div>
                          <div className="mb-mono text-[11px] text-[#075985]">
                            {item.canonicalCode}
                          </div>
                        </div>
                        <span className="font-bold text-[#075985] mb-tabular">
                          +{item.availableSurplus} {item.unitOfMeasure}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs text-[#64748B]">
                    No surplus redistribution capacity listed above safety stock.
                  </div>
                )}
              </div>

              {/* Active Pipeline Transfers touching facility */}
              {activeTransfersForFacility.length > 0 ? (
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-[#475569]">
                    Pipeline Transfers ({activeTransfersForFacility.length})
                  </h3>
                  <div className="space-y-1.5">
                    {activeTransfersForFacility.map((trf) => (
                      <div
                        key={trf.transfer.id}
                        className="flex items-center justify-between rounded-md border border-[#E2E8F0] bg-white px-3 py-2 text-xs"
                      >
                        <div>
                          <div className="mb-mono font-semibold text-[#0F172A]">
                            {trf.transfer.code}
                          </div>
                          <div className="text-[#475569]">
                            {trf.donorCode} → {trf.recipientCode} ·{" "}
                            {trf.transfer.proposedQuantity} {trf.unitOfMeasure}
                          </div>
                        </div>
                        <StatusBadge
                          tone="neutral"
                          label={trf.transfer.status}
                          compact
                        />
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {/* Ad-hoc Point-to-Point Corridor info when present */}
              {adHocCorridor ? (
                <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#0F172A]">
                      Corridor Probe: {adHocCorridor.originCode} →{" "}
                      {adHocCorridor.destinationCode}
                    </span>
                    <RouteSourceBadge source={adHocCorridor.source} compact />
                  </div>
                  <div className="text-[#475569] mb-tabular">
                    Straight-line:{" "}
                    {adHocCorridor.straightLineDistanceKm ?? "--"} km · Road:{" "}
                    {adHocCorridor.roadDistanceKm !== null
                      ? `${adHocCorridor.roadDistanceKm} km`
                      : "Unavailable"}
                  </div>
                </div>
              ) : null}

              {/* Deep-link to Facility Detail */}
              <div className="pt-1">
                <Button variant="outline" size="sm" className="w-full" asChild>
                  <Link
                    href={withShellParams(
                      `/facilities/${selectedFacility.facility.id}`,
                    )}
                  >
                    Open Full Facility Detail
                    <ExternalLink className="size-3.5" aria-hidden="true" />
                  </Link>
                </Button>
              </div>
            </div>
          ) : (
            <div className="py-10 text-center text-xs text-[#64748B]">
              Click any facility marker on the map to open its details.
            </div>
          )
        ) : null}

        {/* TAB 2: DONORS & ROUTE DETAILS */}
        {activeTab === "donors" ? (
          selectedShortage ? (
            <div className="space-y-4" data-testid="donors-and-route-panel">
              {/* Recipient Shortage Header */}
              <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2]/60 p-3.5 text-xs space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-[#991B1B]">
                      Selected Shortage Recipient
                    </div>
                    <div className="mt-0.5 text-sm font-semibold text-[#0F172A]">
                      {selectedShortage.recipientCode} —{" "}
                      {selectedShortage.recipientName}
                    </div>
                  </div>
                  <UrgencyTierBadge
                    tier={selectedShortage.recommendation.priority}
                    compact
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-[#0F172A]">
                    {selectedShortage.medicine.displayName}
                  </span>
                  <CriticalityBadge
                    criticality={selectedShortage.medicine.criticality}
                    compact
                  />
                  {selectedShortage.medicine.storageRequirements.some((r) =>
                    r.includes("COLD_CHAIN"),
                  ) ? (
                    <ColdChainBadge requirement="COLD_CHAIN" compact />
                  ) : null}
                </div>

                <div className="grid grid-cols-3 gap-2 pt-1 text-[11px] text-[#334155] mb-tabular">
                  <div>
                    Usable:{" "}
                    <strong>{selectedShortage.usableAvailableQuantity}</strong>
                  </div>
                  <div>
                    Cover:{" "}
                    <strong>{selectedShortage.daysOfSupply ?? "--"}d</strong>
                  </div>
                  <div>
                    Need:{" "}
                    <strong>
                      {selectedShortage.recommendation.requiredQuantity}{" "}
                      {selectedShortage.medicine.unitOfMeasure}
                    </strong>
                  </div>
                </div>
                <p className="text-[11px] text-[#475569]">
                  {selectedShortage.summaryNote}
                </p>
              </div>

              {/* Eligible Donors */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-semibold uppercase tracking-wide text-[#075985]">
                    Eligible Donor Facilities ({eligibleDonors.length})
                  </h2>
                  <ProvenanceBadge
                    provenance={selectedShortage.provenance}
                    compact
                  />
                </div>

                {eligibleDonors.length > 0 ? (
                  <div className="space-y-2">
                    {eligibleDonors.map((cand) => {
                      const isSelected =
                        selectedDonor?.candidate.donorFacility.id ===
                        cand.candidate.donorFacility.id;

                      return (
                        <button
                          key={cand.candidate.donorFacility.id}
                          type="button"
                          onClick={() =>
                            onSelectDonor(cand.candidate.donorFacility.id)
                          }
                          className={cn(
                            "w-full rounded-lg border p-3 text-left text-xs transition-colors space-y-1.5",
                            isSelected
                              ? "border-[#2563EB] bg-[#EFF6FF]/70 ring-1 ring-[#2563EB]"
                              : "border-[#E2E8F0] bg-white hover:bg-[#F8FAFC]",
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[#0F172A]">
                              <span className="mb-mono mr-1.5">
                                {cand.donorCode}
                              </span>
                              {cand.donorName}
                            </span>
                            <StatusBadge
                              tone="healthy"
                              label={`+${cand.candidate.transferableQuantity} ${selectedShortage.medicine.unitOfMeasure}`}
                              compact
                            />
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#475569] mb-tabular">
                            <span>
                              Road:{" "}
                              {cand.candidate.route.roadDistanceKm !== null
                                ? `${cand.candidate.route.roadDistanceKm.toFixed(1)} km`
                                : "Unavailable"}{" "}
                              (SL:{" "}
                              {cand.candidate.route.straightLineDistanceKm?.toFixed(
                                1,
                              ) ?? "--"}{" "}
                              km)
                            </span>
                            <span>
                              ETA:{" "}
                              {cand.candidate.transport.totalEtaMinutes !== null
                                ? `${cand.candidate.transport.totalEtaMinutes}m`
                                : "Unknown"}
                            </span>
                            <span className="font-semibold text-[#0F172A]">
                              {formatMinorCurrency(
                                cand.candidate.cost.totalCostMinor,
                                cand.candidate.cost.currency,
                              )}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="rounded-md border border-[#FED7AA] bg-[#FFF7ED] p-3 text-xs text-[#9A3412]">
                    No feasible donor satisfies all hard eligibility and deadline constraints. Review constrained candidates below or escalate to Procurement.
                  </div>
                )}
              </div>

              {/* Constrained / Ineligible Donors */}
              {constrainedDonors.length > 0 ? (
                <div className="space-y-2">
                  <h2 className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
                    Constrained / Ineligible Candidates (
                    {constrainedDonors.length})
                  </h2>
                  <div className="space-y-2">
                    {constrainedDonors.map((cand) => {
                      const isSelected =
                        selectedDonor?.candidate.donorFacility.id ===
                        cand.candidate.donorFacility.id;
                      return (
                        <button
                          key={cand.candidate.donorFacility.id}
                          type="button"
                          onClick={() =>
                            onSelectDonor(cand.candidate.donorFacility.id)
                          }
                          className={cn(
                            "w-full rounded-lg border p-3 text-left text-xs transition-colors space-y-1.5",
                            isSelected
                              ? "border-[#DC2626] bg-[#FEF2F2]/70 ring-1 ring-[#DC2626]"
                              : "border-[#E2E8F0] bg-[#F8FAFC] hover:bg-[#F1F5F9]",
                          )}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-[#0F172A]">
                              <span className="mb-mono mr-1.5">
                                {cand.donorCode}
                              </span>
                              {cand.donorName}
                            </span>
                            <StatusBadge
                              tone="critical"
                              label={
                                cand.candidate.rejectionCodes[0] ?? "INELIGIBLE"
                              }
                              compact
                            />
                          </div>
                          <p className="text-[11px] text-[#475569]">
                            {cand.reasonSummary}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {/* SELECTED ROUTE DETAILS CARD */}
              {effectiveSelectedDonor ? (
                <div
                  data-testid="selected-route-details"
                  className="rounded-lg border border-[#CBD5E1] bg-white p-4 space-y-3.5 shadow-sm"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#E2E8F0] pb-2.5">
                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-[#1E40AF]">
                        Selected Donor–Recipient Route
                      </div>
                      <div className="text-sm font-semibold text-[#0F172A]">
                        {effectiveSelectedDonor.donorCode} →{" "}
                        {selectedShortage.recipientCode}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <RouteSourceBadge
                        source={effectiveSelectedDonor.candidate.route.source}
                        compact
                      />
                      <ProvenanceBadge
                        provenance={effectiveSelectedDonor.provenance}
                        compact
                      />
                    </div>
                  </div>

                  {/* Provenance & timestamp callout */}
                  <div className="flex items-start gap-2 rounded-md border border-[#BAE6FD] bg-[#F0F9FF] px-2.5 py-2 text-[11px] text-[#075985]">
                    <FlaskConical
                      className="mt-0.5 size-3.5 shrink-0"
                      aria-hidden="true"
                    />
                    <span>
                      {effectiveSelectedDonor.candidate.route.source === "SIMULATED"
                        ? "Deterministic simulated corridor fixture — not live traffic or OSRM API output."
                        : effectiveSelectedDonor.candidate.route.source ===
                            "UNAVAILABLE"
                          ? "Routing provider unavailable — displaying Haversine straight-line reference only."
                          : "Routing-provider / cached corridor result — travel duration remains an operational estimate."}
                      {effectiveSelectedDonor.candidate.route.retrievedAt
                        ? ` Snapshot: ${effectiveSelectedDonor.candidate.route.retrievedAt}`
                        : ""}
                    </span>
                  </div>

                  {/* Transport profile mode switcher */}
                  <div className="space-y-1">
                    <label
                      htmlFor="logistics-transport-profile"
                      className="block text-[11px] font-semibold text-[#475569]"
                    >
                      Vehicle / Cold-Chain Profile (Alternative Mode)
                    </label>
                    <select
                      id="logistics-transport-profile"
                      value={effectiveSelectedDonor.transportProfileKey}
                      disabled={selectedShortage?.dataSource === "api"}
                      title={
                        selectedShortage?.dataSource === "api"
                          ? "Server selects the matching pricing profile from configured transport rules."
                          : undefined
                      }
                      onChange={(e) =>
                        onChangeTransportProfile(e.target.value)
                      }
                      className="w-full rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] focus:border-[#2563EB] focus:outline-none disabled:cursor-not-allowed disabled:bg-[#F1F5F9] disabled:text-[#64748B]"
                    >
                      {transportProfiles.map((p) => (
                        <option key={p.key} value={p.key}>
                          {p.name} ({p.supportsColdChain ? "2–8°C Cold-Chain" : "Ambient"} · max {p.maxUnitsPerTrip} units)
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Distance & ETA Grid */}
                  <div className="grid grid-cols-2 gap-2.5 text-xs mb-tabular">
                    <div className="rounded border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
                      <div className="flex items-center gap-1 text-[11px] text-[#64748B]">
                        <Route className="size-3.5" aria-hidden="true" />
                        Road Distance
                      </div>
                      <div className="mt-0.5 text-sm font-bold text-[#0F172A]">
                        {effectiveSelectedDonor.candidate.route.roadDistanceKm !==
                        null
                          ? `${effectiveSelectedDonor.candidate.route.roadDistanceKm.toFixed(1)} km`
                          : "Unavailable"}
                      </div>
                      <div className="text-[11px] text-[#64748B]">
                        Haversine:{" "}
                        {effectiveSelectedDonor.candidate.route
                          .straightLineDistanceKm !== null
                          ? `${effectiveSelectedDonor.candidate.route.straightLineDistanceKm.toFixed(2)} km`
                          : "--"}{" "}
                        (
                        {computeDetourRatio(
                          effectiveSelectedDonor.candidate.route.roadDistanceKm,
                          effectiveSelectedDonor.candidate.route
                            .straightLineDistanceKm,
                        ) ?? "--"}
                        x)
                      </div>
                    </div>

                    <div className="rounded border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
                      <div className="flex items-center gap-1 text-[11px] text-[#64748B]">
                        <Clock className="size-3.5" aria-hidden="true" />
                        Estimated Transit Time
                      </div>
                      <div className="mt-0.5 text-sm font-bold text-[#0F172A]">
                        {effectiveSelectedDonor.candidate.transport
                          .totalEtaMinutes !== null
                          ? `${formatMinutesLabel(effectiveSelectedDonor.candidate.transport.totalEtaMinutes)} Total ETA`
                          : "Unknown ETA"}
                      </div>
                      <div className="text-[11px] text-[#64748B]">
                        Margin:{" "}
                        <strong
                          className={
                            effectiveSelectedDonor.candidate.transport
                              .feasibility === "LATE"
                              ? "text-[#991B1B]"
                              : "text-[#166534]"
                          }
                        >
                          {formatMinutesLabel(
                            effectiveSelectedDonor.candidate.transport
                              .deadlineMarginMinutes,
                          )}{" "}
                          ({effectiveSelectedDonor.candidate.transport.feasibility})
                        </strong>
                      </div>
                    </div>
                  </div>

                  {/* ETA component breakdown */}
                  <div className="rounded border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 text-[11px] text-[#334155] mb-tabular space-y-1">
                    <div className="font-semibold text-[#0F172A]">
                      ETA Component Breakdown (Estimated)
                    </div>
                    <div className="flex flex-wrap justify-between gap-2">
                      <span>
                        Prep:{" "}
                        {effectiveSelectedDonor.candidate.transport.preparationMinutes}
                        m
                      </span>
                      <span>
                        Handling:{" "}
                        {effectiveSelectedDonor.candidate.transport.handlingMinutes}
                        m
                      </span>
                      <span>
                        Road:{" "}
                        {effectiveSelectedDonor.candidate.route
                          .travelDurationMinutes ?? "--"}
                        m
                      </span>
                      <span>
                        Receiving:{" "}
                        {effectiveSelectedDonor.candidate.transport.receivingMinutes}
                        m
                      </span>
                    </div>
                  </div>

                  {/* Transport cost itemized */}
                  <div className="rounded border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 text-[11px] text-[#334155] mb-tabular space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1 font-semibold text-[#0F172A]">
                        <Banknote className="size-3.5" aria-hidden="true" />
                        Estimated Transport Cost ({effectiveSelectedDonor.candidate.cost.source})
                      </span>
                      <span className="font-bold text-[#0F172A]">
                        {formatMinorCurrency(
                          effectiveSelectedDonor.candidate.cost.totalCostMinor,
                          effectiveSelectedDonor.candidate.cost.currency,
                        )}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[#475569]">
                      <span>
                        Fixed:{" "}
                        {formatMinorCurrency(
                          effectiveSelectedDonor.candidate.cost.fixedVehicleMinor,
                          effectiveSelectedDonor.candidate.cost.currency,
                        )}
                      </span>
                      <span>
                        Distance:{" "}
                        {formatMinorCurrency(
                          effectiveSelectedDonor.candidate.cost.distanceCostMinor,
                          effectiveSelectedDonor.candidate.cost.currency,
                        )}
                      </span>
                      <span>
                        Handling:{" "}
                        {formatMinorCurrency(
                          effectiveSelectedDonor.candidate.cost.handlingCostMinor +
                            effectiveSelectedDonor.candidate.cost
                              .specialHandlingMinor,
                          effectiveSelectedDonor.candidate.cost.currency,
                        )}
                      </span>
                      <span>
                        Cold-Chain:{" "}
                        {formatMinorCurrency(
                          effectiveSelectedDonor.candidate.cost.coldChainCostMinor,
                          effectiveSelectedDonor.candidate.cost.currency,
                        )}
                      </span>
                    </div>
                    <div className="pt-0.5 text-[#475569]">
                      Cost / Unit:{" "}
                      <strong>
                        {formatMinorCurrency(
                          effectiveSelectedDonor.candidate.cost.costPerUnitMinor,
                          effectiveSelectedDonor.candidate.cost.currency,
                        )}
                      </strong>
                    </div>
                  </div>

                  {!effectiveSelectedDonor.coldChainCompatible ? (
                    <div className="flex items-start gap-2 rounded border border-[#FECACA] bg-[#FEF2F2] p-2.5 text-xs text-[#991B1B]">
                      <Snowflake className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                      <span>
                        Cold-chain compatibility violation: this vehicle profile does not support 2–8°C refrigeration.
                      </span>
                    </div>
                  ) : null}

                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button
                      size="sm"
                      className="flex-1"
                      onClick={onOpenRecommendation}
                    >
                      Open Transfer Recommendation
                      <ArrowRight className="size-3.5" aria-hidden="true" />
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => onTabChange("alternatives")}
                    >
                      <GitCompareArrows className="size-3.5" aria-hidden="true" />
                      Compare
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="space-y-3 py-4 text-xs">
              <p className="text-[#475569]">
                Select a shortage recipient to inspect eligible donors and routes:
              </p>
              {allShortages.map((s) => (
                <button
                  key={s.recommendation.id}
                  type="button"
                  onClick={() => onSelectShortage(s.recommendation.id)}
                  className="flex w-full items-center justify-between rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-left hover:bg-[#EFF6FF]"
                >
                  <div>
                    <div className="font-semibold text-[#0F172A]">
                      {s.recipientCode} · {s.medicine.displayName}
                    </div>
                    <div className="text-[#64748B]">
                      Need {s.recommendation.requiredQuantity} {s.medicine.unitOfMeasure}
                    </div>
                  </div>
                  <UrgencyTierBadge tier={s.recommendation.priority} compact />
                </button>
              ))}
            </div>
          )
        ) : null}

        {/* TAB 3: COMPARE ROUTE ALTERNATIVES */}
        {activeTab === "alternatives" ? (
          selectedShortage ? (
            <div className="space-y-3" data-testid="compare-alternatives-panel">
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-[#0F172A]">
                  Route & Donor Alternatives ({comparisonRows.length})
                </h3>
                <p className="text-xs text-[#475569]">
                  Comparing eligible/constrained donors and alternative vehicle profiles for{" "}
                  <strong>{selectedShortage.recipientCode}</strong> (
                  {selectedShortage.medicine.canonicalCode}).
                </p>
              </div>

              <div className="space-y-2.5">
                {comparisonRows.map((row) => {
                  const isActiveRow =
                    effectiveSelectedDonor?.candidate.donorFacility.id ===
                      row.donorFacility.id &&
                    effectiveSelectedDonor?.transportProfileKey ===
                      row.transportProfileKey;

                  return (
                    <div
                      key={row.id}
                      className={cn(
                        "rounded-lg border p-3 text-xs space-y-2",
                        isActiveRow
                          ? "border-[#2563EB] bg-[#EFF6FF]/60 ring-1 ring-[#2563EB]"
                          : "border-[#E2E8F0] bg-white",
                      )}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="mb-mono font-bold text-[#0F172A]">
                              {row.donorCode}
                            </span>
                            <span className="font-semibold text-[#0F172A]">
                              {row.donorName}
                            </span>
                          </div>
                          <div className="mt-0.5 flex items-center gap-1 text-[11px] text-[#475569]">
                            <Truck className="size-3" aria-hidden="true" />
                            {row.transportProfileName}
                          </div>
                        </div>
                        <RouteSourceBadge source={row.route.source} compact />
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {row.isTopRanked ? (
                          <StatusBadge tone="ai" label="Top Ranked" compact />
                        ) : null}
                        {row.isFastestOnTime ? (
                          <StatusBadge
                            tone="healthy"
                            label="Fastest On-Time"
                            compact
                          />
                        ) : null}
                        {row.isLowestCost ? (
                          <StatusBadge
                            tone="surplus"
                            label="Lowest Cost"
                            compact
                          />
                        ) : null}
                        {!row.feasible ? (
                          <StatusBadge
                            tone="critical"
                            label={row.rejectionCodes[0] ?? "INELIGIBLE"}
                            compact
                          />
                        ) : null}
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-[11px] text-[#334155] mb-tabular">
                        <div>
                          Road:{" "}
                          <strong>
                            {row.route.roadDistanceKm !== null
                              ? `${row.route.roadDistanceKm.toFixed(1)} km`
                              : "Unavailable"}
                          </strong>{" "}
                          (SL: {row.route.straightLineDistanceKm?.toFixed(1) ?? "--"} km)
                        </div>
                        <div>
                          ETA:{" "}
                          <strong>
                            {formatMinutesLabel(row.transport.totalEtaMinutes)}
                          </strong>{" "}
                          ({row.transport.feasibility})
                        </div>
                        <div>
                          Qty:{" "}
                          <strong>
                            {row.transferableQuantity}{" "}
                            {selectedShortage.medicine.unitOfMeasure}
                          </strong>
                        </div>
                        <div>
                          Total Cost:{" "}
                          <strong>
                            {formatMinorCurrency(
                              row.cost.totalCostMinor,
                              row.cost.currency,
                            )}
                          </strong>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <Button
                          variant={isActiveRow ? "default" : "outline"}
                          size="xs"
                          onClick={() => {
                            onSelectDonor(row.donorFacility.id);
                            onChangeTransportProfile(row.transportProfileKey);
                          }}
                        >
                          {isActiveRow ? "Selected on Map" : "Display Route"}
                        </Button>
                        {row.feasible ? (
                          <Button
                            variant="ghost"
                            size="xs"
                            onClick={() => {
                              onSelectDonor(row.donorFacility.id);
                              onChangeTransportProfile(row.transportProfileKey);
                              onOpenRecommendation();
                            }}
                          >
                            Open Recommendation
                            <ArrowRight className="size-3" aria-hidden="true" />
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="py-10 text-center text-xs text-[#64748B]">
              Select a shortage recipient first to compare alternative routes.
            </div>
          )
        ) : null}
      </div>
    </aside>
  );
}
