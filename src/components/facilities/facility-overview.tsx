"use client";

import Link from "next/link";
import {
  Activity,
  CalendarClock,
  Clock,
  MapPin,
  Route,
  TrendingDown,
} from "lucide-react";
import { Button } from "@/components/shared/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/shared/card";

import { EmptyState } from "@/components/shared/empty-state";

import {
  ColdChainBadge,
  ProvenanceBadge,
  RouteSourceBadge,
  StatusBadge,
} from "@/components/shared/status-badge";

import type {
  FacilityExpiryAlert,
  FacilityShortageAlert,
  LedgerEntryDTO,
} from "./types";

import type { FacilityDirectoryRecord } from "./types";
import type { FacilityDetailTab } from "./types";
import {
  ShortageRowCard,
  OperationalPendingCard,
  ScopeRestrictedOperationalCard,
} from "./facility-operational-cards";
interface FacilityOverviewProps {
  summary: FacilityDirectoryRecord;
  hasOperationalData: boolean;
  detailLoadState: "loading" | "loaded" | "error";
  ledgerLiveSource: boolean;
  ledgerPending: boolean;
  displayLedger: LedgerEntryDTO[];
  activeShortages: FacilityShortageAlert[];
  expiryAlerts: FacilityExpiryAlert[];
  selectTab: (tab: FacilityDetailTab) => void;
}

export function FacilityOverview({
  summary,
  hasOperationalData,
  detailLoadState,
  ledgerLiveSource,
  ledgerPending,
  displayLedger,
  activeShortages,
  expiryAlerts,
  selectTab,
}: FacilityOverviewProps) {
  const { facility } = summary;
  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Profile & Storage Overview */}
        <Card className="lg:col-span-5">
          <CardHeader>
            <div>
              <CardTitle>Facility Profile & Capabilities</CardTitle>
              <CardDescription>
                Verified master directory record and storage compliance
              </CardDescription>
            </div>
            <ProvenanceBadge provenance="VERIFIED" compact />
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <dl className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <dt className="font-semibold uppercase tracking-[0.04em] text-[#64748B]">
                  Facility Code
                </dt>
                <dd className="mb-mono mt-0.5 font-bold text-[#0F172A]">
                  {facility.code}
                </dd>
              </div>
              <div>
                <dt className="font-semibold uppercase tracking-[0.04em] text-[#64748B]">
                  Status & Timezone
                </dt>
                <dd className="mt-0.5 font-medium text-[#0F172A]">
                  {facility.status} · {summary.timezone}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="font-semibold uppercase tracking-[0.04em] text-[#475569]">
                  Simulated Coordinates & Address
                </dt>
                <dd className="mt-0.5 text-[#0F172A]">
                  <div className="flex flex-wrap items-center gap-2">
                    <MapPin
                      className="size-3.5 text-[#0F766E]"
                      aria-hidden="true"
                    />
                    <span className="mb-mono font-medium">
                      {facility.latitude !== null && facility.longitude !== null
                        ? `${facility.latitude.toFixed(4)}° N, ${facility.longitude.toFixed(4)}° E`
                        : "Unset"}
                    </span>
                    <ProvenanceBadge provenance="SIMULATED" compact />
                  </div>
                  <p className="mt-0.5 text-xs text-[#475569]">
                    {facility.address ?? summary.region}
                  </p>
                </dd>
              </div>
            </dl>

            <div className="space-y-1.5 border-t border-[#E2E8F0] pt-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
                Storage Capabilities
              </p>
              <div className="flex flex-wrap gap-1.5">
                {facility.storageCapabilities.map((cap) => (
                  <ColdChainBadge key={cap} requirement={cap} compact />
                ))}
              </div>
            </div>

            <div className="space-y-1.5 border-t border-[#E2E8F0] pt-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#475569]">
                  Storage Utilization
                </span>
                <span className="mb-tabular font-bold text-[#0F172A]">
                  {!summary.isInUserScope
                    ? "Restricted"
                    : summary.metricsState === "loading"
                      ? "Loading..."
                      : summary.storageUtilizationPct < 0
                        ? "Unavailable"
                        : `${summary.storageUtilizationPct}%`}
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-[#E2E8F0]">
                <div
                  className="h-full rounded-full bg-[#0F766E]"
                  style={{
                    width:
                      !summary.isInUserScope ||
                      summary.storageUtilizationPct < 0
                        ? "0%"
                        : `${summary.storageUtilizationPct}%`,
                  }}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Persisted Supply Corridors */}
        <Card className="lg:col-span-7">
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-2">
                <Route className="size-4 text-[#0F766E]" aria-hidden="true" />
                <span>Primary Supply Corridors</span>
              </CardTitle>
              <CardDescription>
                Haversine straight-line vs. cached road distance & ETA
              </CardDescription>
            </div>
            <ProvenanceBadge provenance="SIMULATED" compact />
          </CardHeader>
          <CardContent className="space-y-3">
            {!summary.isInUserScope ? (
              <p className="text-xs text-[#64748B]">
                Operational corridor records for {facility.code} require active
                facility membership or PLATFORM_ADMIN.
              </p>
            ) : !hasOperationalData && detailLoadState === "loading" ? (
              <p className="text-xs text-[#64748B]">
                Loading persisted supply corridors...
              </p>
            ) : summary.corridors.length === 0 ? (
              <p className="text-xs text-[#64748B]">
                No persisted supply corridors recorded for this facility.
              </p>
            ) : (
              summary.corridors.map((corridor) => (
                <div
                  key={`${corridor.partnerCode}-${corridor.direction}`}
                  className="flex flex-col gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge
                        tone={
                          corridor.direction === "INBOUND_DONOR"
                            ? "surplus"
                            : "neutral"
                        }
                        label={
                          corridor.direction === "INBOUND_DONOR"
                            ? "Donor Corridor"
                            : "Recipient Corridor"
                        }
                        compact
                      />
                      <Link
                        href={`/facilities/${corridor.partnerCode}`}
                        className="mb-mono text-xs font-bold text-[#0F766E] hover:underline"
                      >
                        {corridor.partnerCode}
                      </Link>
                      <RouteSourceBadge source={corridor.source} compact />
                    </div>
                    <p className="text-xs font-medium text-[#0F172A]">
                      {corridor.partnerName}
                    </p>
                  </div>
                  <div className="mb-tabular flex flex-wrap items-center gap-3 text-xs text-[#475569]">
                    <span>
                      Straight:{" "}
                      <strong>{corridor.straightLineDistanceKm} km</strong>
                    </span>
                    <span>
                      Road: <strong>{corridor.roadDistanceKm} km</strong>
                    </span>
                    <span className="inline-flex items-center gap-1 font-semibold text-[#0F172A]">
                      <Clock
                        className="size-3.5 text-[#0F766E]"
                        aria-hidden="true"
                      />
                      {corridor.etaMinutes} min ETA
                    </span>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Operational Snapshots on Overview when In Scope */}
      {summary.isInUserScope ? (
        !hasOperationalData ? (
          <OperationalPendingCard
            facilityCode={facility.code}
            state={detailLoadState === "error" ? "unavailable" : "loading"}
          />
        ) : (
          <>
            <div className="grid gap-5 lg:grid-cols-2">
              {/* Active Shortages Quick Card */}
              <Card>
                <CardHeader>
                  <div>
                    <CardTitle className="flex items-center gap-2">
                      <TrendingDown
                        className="size-4 text-[#DC2626]"
                        aria-hidden="true"
                      />
                      <span>Active Shortages</span>
                    </CardTitle>
                    <CardDescription>
                      Forecasted stockouts and safety-stock breaches
                    </CardDescription>
                  </div>
                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={() => selectTab("shortages")}
                  >
                    View All ({activeShortages.length})
                  </Button>
                </CardHeader>
                <CardContent className="space-y-3">
                  {activeShortages.length === 0 ? (
                    <EmptyState
                      variant="healthy"
                      title="No active shortages at this facility"
                      description="All monitored medicines meet or exceed safety stock levels for the active horizon."
                    />
                  ) : (
                    activeShortages
                      .slice(0, 3)
                      .map((item) => (
                        <ShortageRowCard key={item.id} item={item} />
                      ))
                  )}
                </CardContent>
              </Card>

              {/* Expiry Alerts Quick Card */}
              <Card>
                <CardHeader>
                  <div>
                    <CardTitle className="flex items-center gap-2">
                      <CalendarClock
                        className="size-4 text-[#D97706]"
                        aria-hidden="true"
                      />
                      <span>Expiry Alerts</span>
                    </CardTitle>
                    <CardDescription>
                      Near-expiry and expired FEFO batches
                    </CardDescription>
                  </div>
                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={() => selectTab("expiry")}
                  >
                    View All ({expiryAlerts.length})
                  </Button>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {expiryAlerts.length === 0 ? (
                    <EmptyState
                      variant="healthy"
                      title="No near-expiry batches flagged"
                      description="All released batches at this facility have >60 days remaining shelf life."
                    />
                  ) : (
                    expiryAlerts.slice(0, 3).map((alert) => (
                      <div
                        key={alert.id}
                        className="flex items-center justify-between gap-3 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="mb-mono font-bold text-[#0F766E]">
                              {alert.batch.batchNumber}
                            </span>
                            <StatusBadge
                              tone={
                                alert.exposureStatus === "EXPIRED"
                                  ? "critical"
                                  : "warning"
                              }
                              label={
                                alert.daysToExpiry < 0
                                  ? "Expired"
                                  : `${alert.daysToExpiry}d left`
                              }
                              compact
                            />
                          </div>
                          <p className="mt-0.5 truncate font-medium text-[#0F172A]">
                            {alert.medicine.displayName}
                          </p>
                        </div>
                        <div className="mb-tabular shrink-0 text-right">
                          <p className="font-bold text-[#9A3412]">
                            {alert.potentiallyUnusedQuantity} est. unused
                          </p>
                          <p className="text-[11px] text-[#64748B]">
                            {alert.batch.usableAvailableQuantity} usable
                          </p>
                        </div>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Recent Facility Ledger Preview */}
            <Card>
              <CardHeader>
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Activity
                      className="size-4 text-[#0F766E]"
                      aria-hidden="true"
                    />
                    <span>Recent Facility Ledger Movements</span>
                  </CardTitle>
                  <CardDescription>
                    Append-only batch deltas via{" "}
                    <code className="mb-mono text-xs">
                      GET /api/v1/facilities/{facility.code}/ledger
                    </code>
                  </CardDescription>
                </div>
                <ProvenanceBadge
                  provenance={ledgerLiveSource ? "VERIFIED" : "ESTIMATED"}
                  compact
                />
              </CardHeader>
              <CardContent>
                {ledgerPending && detailLoadState === "loading" ? (
                  <p className="py-4 text-xs text-[#64748B]">
                    Loading facility ledger movements...
                  </p>
                ) : displayLedger.length === 0 ? (
                  <EmptyState
                    title="No recent ledger events"
                    description="Ledger mutations will appear here once stock receipts or consumption occur."
                  />
                ) : (
                  <div className="divide-y divide-[#E2E8F0] text-xs">
                    {displayLedger.slice(0, 5).map((entry) => (
                      <div
                        key={entry.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <StatusBadge
                              tone={
                                entry.physicalDelta < 0
                                  ? "warning"
                                  : entry.physicalDelta > 0
                                    ? "healthy"
                                    : "neutral"
                              }
                              label={entry.eventType}
                              compact
                            />
                            <span className="mb-mono text-[11px] text-[#64748B]">
                              {entry.referenceId}
                            </span>
                          </div>
                          <p className="text-[#0F172A]">{entry.reason}</p>
                        </div>
                        <div className="mb-tabular shrink-0 text-right">
                          <p className="font-semibold text-[#0F172A]">
                            Physical:{" "}
                            {entry.physicalDelta >= 0
                              ? `+${entry.physicalDelta}`
                              : entry.physicalDelta}
                          </p>
                          <p className="mb-mono text-[11px] text-[#64748B]">
                            {entry.createdAt.slice(0, 16).replace("T", " ")} UTC
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </>
        )
      ) : (
        <ScopeRestrictedOperationalCard facilityCode={facility.code} />
      )}
    </div>
  );
}
