"use client";

import * as React from "react";
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  MapPin,
  Route,
  Truck,
} from "lucide-react";
import { Button } from "@/components/shared/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/shared/card";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import {
  ColdChainBadge,
  ProvenanceBadge,
  RouteSourceBadge,
  StatusBadge,
  TransferStatusBadge,
  UrgencyTierBadge,
} from "@/components/shared/status-badge";
import { formatMinorCurrency } from "@/components/shared/utils";
import type {
  ActiveTransferCorridor,
  EnrichedDonorCandidate,
  MapFacilityNode,
  ShortageRecommendationCase,
} from "./types";

export interface NetworkListViewProps {
  facilities: MapFacilityNode[];
  shortages: ShortageRecommendationCase[];
  activeTransfers: ActiveTransferCorridor[];
  selectedFacilityId: string | null;
  selectedShortage: ShortageRecommendationCase | null;
  selectedDonor: EnrichedDonorCandidate | null;
  onSelectFacility: (facilityId: string) => void;
  onSelectShortage: (recommendationId: string) => void;
  onSelectDonor: (donorFacilityId: string) => void;
  onSwitchToMapView: () => void;
  onOpenRecommendation: () => void;
  isLoading?: boolean;
}

/**
 * WCAG 2.1 AA keyboard-accessible sibling list/table view for `/logistics/map`
 * so no map interaction or donor-route workflow depends exclusively on pointer map clicks.
 */
export function NetworkListView({
  facilities,
  shortages,
  activeTransfers,
  selectedFacilityId,
  selectedShortage,
  selectedDonor,
  onSelectFacility,
  onSelectShortage,
  onSelectDonor,
  onSwitchToMapView,
  onOpenRecommendation,
  isLoading = false,
}: NetworkListViewProps) {
  const facilityColumns: DataTableColumn<MapFacilityNode>[] = [
    {
      id: "code",
      header: "Code",
      mono: true,
      sortable: true,
      sortValue: (row) => row.facility.code,
      renderCell: (row) => (
        <span className="mb-mono font-semibold text-[#0F172A]">
          {row.facility.code}
        </span>
      ),
    },
    {
      id: "name",
      header: "Facility & Region",
      sortable: true,
      sortValue: (row) => row.facility.name,
      renderCell: (row) => (
        <div className="min-w-[180px]">
          <div className="font-medium text-[#0F172A]">{row.facility.name}</div>
          <div className="text-xs text-[#64748B]">
            {row.facility.type.replaceAll("_", " ")} · {row.region}
          </div>
        </div>
      ),
    },
    {
      id: "coordinates",
      header: "Coordinates",
      mono: true,
      renderCell: (row) =>
        row.coordinatesValid &&
        row.facility.latitude !== null &&
        row.facility.longitude !== null ? (
          <span className="mb-mono text-xs text-[#334155]">
            {row.facility.latitude.toFixed(4)}, {row.facility.longitude.toFixed(4)}
          </span>
        ) : (
          <StatusBadge
            tone="warning"
            label="Coordinates Missing"
            icon={AlertTriangle}
            compact
          />
        ),
    },
    {
      id: "severity",
      header: "Shortage Severity",
      sortable: true,
      sortValue: (row) => row.worstSeverity,
      renderCell: (row) =>
        row.worstSeverity !== "NONE" ? (
          <UrgencyTierBadge tier={row.worstSeverity} compact />
        ) : row.surplusMedicineCount > 0 ? (
          <StatusBadge
            tone="surplus"
            label={`Donor Surplus (${row.surplusTotalUnits})`}
            compact
          />
        ) : (
          <StatusBadge
            tone="healthy"
            label="Balanced"
            icon={CheckCircle2}
            compact
          />
        ),
    },
    {
      id: "capabilities",
      header: "Storage",
      renderCell: (row) =>
        row.hasColdChain ? (
          <ColdChainBadge requirement="COLD_CHAIN" compact />
        ) : (
          <StatusBadge tone="neutral" label="Ambient Only" compact />
        ),
    },
    {
      id: "actions",
      header: "Inspect",
      align: "right",
      renderCell: (row) => (
        <Button
          variant="outline"
          size="xs"
          onClick={(e) => {
            e.stopPropagation();
            onSelectFacility(row.facility.id);
          }}
        >
          Facility Details
        </Button>
      ),
    },
  ];

  const donorCandidates = selectedShortage?.candidates ?? [];

  return (
    <div
      data-testid="logistics-accessible-list-view"
      className="space-y-5 p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E2E8F0] bg-white px-4 py-3">
        <div className="space-y-0.5">
          <h2 className="text-sm font-semibold text-[#0F172A]">
            Accessible Network Directory & Corridor Table
          </h2>
          <p className="text-xs text-[#475569]">
            Full keyboard-navigable view of all healthcare facilities, shortage recipients, eligible donors, and active routes.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={onSwitchToMapView}>
          <MapPin className="size-3.5" aria-hidden="true" />
          Return to Map Canvas
        </Button>
      </div>

      {/* Shortage Recipient Selector Cards */}
      <Card>
        <CardHeader className="pb-3">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Building2 className="size-4 text-[#1E40AF]" aria-hidden="true" />
              <span>Shortage Recipients Requiring Redistribution</span>
            </CardTitle>
            <CardDescription>
              Select a shortage recipient to inspect eligible donors, road distances, ETAs, and cost comparisons.
            </CardDescription>
          </div>
          <ProvenanceBadge provenance="SIMULATED" compact />
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-2">
          {shortages.map((item) => {
            const isSelected =
              selectedShortage?.recommendation.id === item.recommendation.id;
            const feasibleCount = item.candidates.filter(
              (c) => c.candidate.feasible,
            ).length;
            return (
              <button
                key={item.recommendation.id}
                type="button"
                onClick={() => onSelectShortage(item.recommendation.id)}
                className={`flex flex-col gap-2 rounded-lg border p-3.5 text-left transition-colors ${
                  isSelected
                    ? "border-[#2563EB] bg-[#EFF6FF]/60 ring-1 ring-[#2563EB]"
                    : "border-[#E2E8F0] bg-white hover:bg-[#F8FAFC]"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="mb-mono text-xs font-bold text-[#0F172A]">
                    {item.recipientCode} · {item.medicine.canonicalCode}
                  </span>
                  <UrgencyTierBadge tier={item.recommendation.priority} compact />
                </div>
                <div className="text-sm font-semibold text-[#0F172A]">
                  {item.medicine.displayName}
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs text-[#475569] mb-tabular">
                  <span>Need: {item.recommendation.requiredQuantity} {item.medicine.unitOfMeasure}</span>
                  <span>Cover: {item.daysOfSupply ?? "--"}d</span>
                  <span>Eligible Donors: {feasibleCount}/{item.candidates.length}</span>
                </div>
              </button>
            );
          })}
        </CardContent>
      </Card>

      {/* Donor Candidates for Selected Shortage */}
      {selectedShortage ? (
        <Card>
          <CardHeader className="flex-wrap gap-3 pb-3">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Route className="size-4 text-[#1E40AF]" aria-hidden="true" />
                <span>
                  Candidate Donors for {selectedShortage.recipientCode} (
                  {selectedShortage.medicine.canonicalCode})
                </span>
              </CardTitle>
              <CardDescription>
                Distinguishes road distance from straight-line Haversine distance and provider vs simulated fallback routes.
              </CardDescription>
            </div>
            {selectedDonor ? (
              <Button size="sm" onClick={onOpenRecommendation}>
                Open Transfer Recommendation
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </Button>
            ) : null}
          </CardHeader>
          <CardContent className="space-y-2.5">
            {donorCandidates.map((cand) => {
              const isSelected =
                selectedDonor?.candidate.donorFacility.id ===
                cand.candidate.donorFacility.id;
              return (
                <div
                  key={cand.candidate.donorFacility.id}
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 ${
                    isSelected
                      ? "border-[#2563EB] bg-[#EFF6FF]/60"
                      : "border-[#E2E8F0] bg-white"
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="mb-mono text-xs font-bold text-[#0F172A]">
                        {cand.donorCode}
                      </span>
                      <span className="text-sm font-medium text-[#0F172A]">
                        {cand.donorName}
                      </span>
                      <StatusBadge
                        tone={cand.candidate.feasible ? "healthy" : "critical"}
                        label={
                          cand.candidate.feasible
                            ? `Eligible (${cand.candidate.transferableQuantity} units)`
                            : cand.candidate.rejectionCodes[0] ?? "Ineligible"
                        }
                        compact
                      />
                      <RouteSourceBadge
                        source={cand.candidate.route.source}
                        compact
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-4 text-xs text-[#475569] mb-tabular">
                      <span>
                        Road:{" "}
                        {cand.candidate.route.roadDistanceKm !== null
                          ? `${cand.candidate.route.roadDistanceKm.toFixed(1)} km`
                          : "Unavailable"}
                      </span>
                      <span>
                        Straight-Line:{" "}
                        {cand.candidate.route.straightLineDistanceKm !== null
                          ? `${cand.candidate.route.straightLineDistanceKm.toFixed(2)} km`
                          : "--"}
                      </span>
                      <span>
                        ETA:{" "}
                        {cand.candidate.transport.totalEtaMinutes !== null
                          ? `${cand.candidate.transport.totalEtaMinutes} min (${cand.candidate.transport.feasibility})`
                          : "Unknown"}
                      </span>
                      <span>
                        Cost:{" "}
                        {formatMinorCurrency(
                          cand.candidate.cost.totalCostMinor,
                          cand.candidate.cost.currency,
                        )}
                      </span>
                    </div>
                  </div>

                  <Button
                    variant={isSelected ? "default" : "outline"}
                    size="sm"
                    onClick={() => onSelectDonor(cand.candidate.donorFacility.id)}
                  >
                    {isSelected ? "Selected Route" : "Select Donor & Route"}
                  </Button>
                </div>
              );
            })}
          </CardContent>
        </Card>
      ) : null}

      {/* All Healthcare Facilities Table */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-0.5">
          <h2 className="text-sm font-semibold text-[#0F172A]">
            All Healthcare Facilities in Network ({facilities.length})
          </h2>
        </div>
        <DataTable
          data={facilities}
          columns={facilityColumns}
          getRowId={(row) => row.facility.id}
          caption="All Healthcare Facilities in Network"
          isLoading={isLoading}
          selectedRowId={selectedFacilityId}
          onRowClick={(row) => onSelectFacility(row.facility.id)}
          enableColumnToggle={false}
          defaultCompact
        />
      </div>

      {/* Active Pipeline Transfers */}
      <Card>
        <CardHeader className="pb-3">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Truck className="size-4 text-[#0D9488]" aria-hidden="true" />
              <span>Active Pipeline Corridors ({activeTransfers.length})</span>
            </CardTitle>
            <CardDescription>
              In-transit, reserved, and proposed transfers currently plotted on the logistics network.
            </CardDescription>
          </div>
          <ProvenanceBadge provenance="SIMULATED" compact />
        </CardHeader>
        <CardContent className="grid gap-2.5 md:grid-cols-2">
          {activeTransfers.map((trf) => (
            <div
              key={trf.transfer.id}
              className="flex items-center justify-between gap-3 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 text-xs"
            >
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="mb-mono font-semibold text-[#0F172A]">
                    {trf.transfer.code}
                  </span>
                  <TransferStatusBadge status={trf.transfer.status} compact />
                </div>
                <div className="text-[#475569]">
                  {trf.donorCode} → {trf.recipientCode} · {trf.medicineCode} (
                  {trf.transfer.proposedQuantity} {trf.unitOfMeasure})
                </div>
              </div>
              <div className="text-right mb-tabular text-[#475569]">
                <div>{trf.roadDistanceKm ?? "--"} km</div>
                <div>{trf.etaMinutes ?? "--"} min ETA</div>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
