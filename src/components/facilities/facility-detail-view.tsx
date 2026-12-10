"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, Lock, Search } from "lucide-react";
import { Button } from "@/components/shared/button";
import { Card, CardContent } from "@/components/shared/card";
import { DataTable } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { ErrorBanner, ErrorState } from "@/components/shared/error-state";
import { PageContainer } from "@/components/shared/page-container";
import { StatusBadge } from "@/components/shared/status-badge";
import { cn } from "@/components/shared/utils";
import { ConsumptionHistoryChart } from "./consumption-history-chart";
import { FacilityHealthBadge, FacilityTypeBadge } from "./facility-badges";
import {
  buildDirectoryRecordFromMetadata,
  fetchFacilityLedgerFromApi,
  fetchLiveFacilitiesDirectoryFromApi,
  fetchLiveFacilityDetailPatch,
} from "./live-hydration";
import { ShellSyncBridge, type ShellBridgeState } from "./shell-sync-bridge";
import type {
  FacilityDTO,
  FacilityOperationalDetail,
  LedgerEntryDTO,
  PrincipalViewScope,
} from "./types";

import { FacilityKpis } from "./facility-kpis";
import { FacilityOverview } from "./facility-overview";
import {
  stockColumns,
  expiryColumns,
  transferColumns,
} from "./facility-detail-columns";
import {
  ShortageRowCard,
  FacilityOperationalPanel,
} from "./facility-operational-cards";

import type { FacilityDetailTab } from "./types";
export type { FacilityDetailTab } from "./types";

function parseTab(raw?: string): FacilityDetailTab {
  if (
    raw === "stock" ||
    raw === "shortages" ||
    raw === "expiry" ||
    raw === "consumption" ||
    raw === "transfers"
  ) {
    return raw;
  }
  return "overview";
}

interface FacilityDetailViewProps {
  facilityIdOrCode: string;
  initialFacilities?: FacilityDTO[];
  initialDetail?: FacilityOperationalDetail | null;
  principalScope: PrincipalViewScope;
  initialTab?: string;
}

export function FacilityDetailView({
  facilityIdOrCode,
  initialFacilities,
  initialDetail = null,
  principalScope,
  initialTab,
}: FacilityDetailViewProps) {
  const [facilities, setFacilities] = React.useState<FacilityDTO[]>(
    () => initialFacilities ?? [],
  );
  const [facilitiesLoaded, setFacilitiesLoaded] = React.useState(
    initialFacilities !== undefined,
  );
  const [activeTab, setActiveTab] = React.useState<FacilityDetailTab>(() =>
    parseTab(initialTab),
  );
  const [stockSearch, setStockSearch] = React.useState("");
  const [stockStatusFilter, setStockStatusFilter] = React.useState<
    "ALL" | "SHORTAGE" | "EXPIRY_RISK" | "SURPLUS" | "HEALTHY"
  >("ALL");
  const [transferDirectionFilter, setTransferDirectionFilter] = React.useState<
    "ALL" | "INCOMING" | "OUTGOING"
  >("ALL");
  const [transferStatusFilter, setTransferStatusFilter] = React.useState<
    "ALL" | "ACTIVE" | "TERMINAL"
  >("ALL");

  const [liveLedger, setLiveLedger] = React.useState<LedgerEntryDTO[] | null>(
    () => initialDetail?.recentLedger ?? null,
  );
  const [ledgerLiveSource, setLedgerLiveSource] = React.useState(
    Boolean(initialDetail),
  );
  const [livePatch, setLivePatch] = React.useState<Partial<
    Pick<
      FacilityOperationalDetail,
      | "summary"
      | "stockSummary"
      | "activeShortages"
      | "expiryAlerts"
      | "transfers"
    >
  > | null>(null);
  const [detailLoadState, setDetailLoadState] = React.useState<
    "loading" | "loaded" | "error"
  >(() => (initialDetail ? "loaded" : "loading"));
  const [hydrationWarnings, setHydrationWarnings] = React.useState<string[]>([]);

  const handleShellSync = React.useCallback((_state: ShellBridgeState) => {
    void _state;
  }, []);

  React.useEffect(() => {
    if (initialFacilities !== undefined) return;
    let active = true;
    async function syncFromApi() {
      const result = await fetchLiveFacilitiesDirectoryFromApi();
      if (!active) return;
      if (result.live) {
        setFacilities(result.facilities);
      }
      setFacilitiesLoaded(true);
    }
    void syncFromApi();
    return () => {
      active = false;
    };
  }, [initialFacilities]);

  const matchedFacility = React.useMemo(() => {
    const normalized = facilityIdOrCode.trim();
    return (
      facilities.find(
        (f) =>
          f.id === normalized ||
          f.code.toUpperCase() === normalized.toUpperCase(),
      ) ?? null
    );
  }, [facilityIdOrCode, facilities]);

  const isInUserScope = React.useMemo(() => {
    if (!matchedFacility) return false;
    return (
      principalScope.globalScope ||
      principalScope.facilityIds.includes(matchedFacility.id)
    );
  }, [matchedFacility, principalScope]);

  // Sync tab selection to URL query string
  const selectTab = React.useCallback((tab: FacilityDetailTab) => {
    setActiveTab(tab);
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (tab === "overview") params.delete("tab");
      else params.set("tab", tab);
      const qs = params.toString();
      window.history.replaceState(
        null,
        "",
        qs ? `${window.location.pathname}?${qs}` : window.location.pathname,
      );
    }
  }, []);

  // Fetch real ledger rows and live operational intelligence when facility is in user scope
  React.useEffect(() => {
    if (!matchedFacility || !isInUserScope || initialDetail) return;
    let active = true;
    const facId = matchedFacility.id;
    const facCode = matchedFacility.code;
    const baseSummary = buildDirectoryRecordFromMetadata(
      matchedFacility,
      principalScope,
      "loading",
    );
    async function loadLiveOperationalData() {
      setDetailLoadState("loading");
      const [ledgerRes, patch] = await Promise.all([
        fetchFacilityLedgerFromApi(facId),
        fetchLiveFacilityDetailPatch({
          facilityId: facId,
          facilityCode: facCode,
          baseSummary,
          principalScope,
        }),
      ]);
      if (!active) return;
      if (ledgerRes.live && !ledgerRes.forbidden && ledgerRes.entries) {
        setLiveLedger(ledgerRes.entries);
        setLedgerLiveSource(true);
      }
      const nextWarnings: string[] = [];
      if (!ledgerRes.live) {
        nextWarnings.push("facility ledger");
      }
      if (patch) {
        if (patch.partialWarnings?.length) {
          nextWarnings.push(...patch.partialWarnings);
        }
        setLivePatch(patch);
        setHydrationWarnings(nextWarnings);
        setDetailLoadState("loaded");
      } else {
        setHydrationWarnings(nextWarnings);
        setDetailLoadState("error");
      }
    }
    void loadLiveOperationalData();
    return () => {
      active = false;
    };
  }, [matchedFacility, isInUserScope, initialDetail, principalScope]);

  if (!matchedFacility && !facilitiesLoaded) {
    return (
      <PageContainer
        title="Loading Facility..."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/facilities">
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              Back to Directory
            </Link>
          </Button>
        }
      >
        <Card>
          <CardContent className="py-10 text-center text-sm text-[#475569]">
            Loading authoritative facility metadata...
          </CardContent>
        </Card>
      </PageContainer>
    );
  }

  if (!matchedFacility) {
    return (
      <PageContainer
        title="Facility Not Found"
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/facilities">
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              Back to Directory
            </Link>
          </Button>
        }
      >
        <ErrorState
          kind="not_found"
          title="Facility record not found (404)"
          message={`No active facility matching "${facilityIdOrCode}" was found in the MediBridge directory.`}
          backHref="/facilities"
          backLabel="Return to Facility Directory"
        />
      </PageContainer>
    );
  }

  const fallbackSummary = buildDirectoryRecordFromMetadata(
    matchedFacility,
    principalScope,
    !isInUserScope
      ? "restricted"
      : detailLoadState === "error"
        ? "unavailable"
        : "loading",
  );
  const summary =
    livePatch?.summary ?? initialDetail?.summary ?? fallbackSummary;
  const hasOperationalData =
    isInUserScope && (initialDetail !== null || livePatch !== null);
  const stockSummary =
    livePatch?.stockSummary ?? initialDetail?.stockSummary ?? [];
  const activeShortages =
    livePatch?.activeShortages ?? initialDetail?.activeShortages ?? [];
  const expiryAlerts =
    livePatch?.expiryAlerts ?? initialDetail?.expiryAlerts ?? [];
  const consumptionSeries = initialDetail?.consumptionSeries ?? [];
  const transfers = livePatch?.transfers ?? initialDetail?.transfers ?? [];
  const { facility } = summary;
  const displayLedger = liveLedger ?? initialDetail?.recentLedger ?? [];

  const filteredStockRows = stockSummary.filter((row) => {
    if (stockStatusFilter !== "ALL" && row.stockStatus !== stockStatusFilter) {
      return false;
    }
    const q = stockSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      row.medicine.canonicalCode.toLowerCase().includes(q) ||
      row.medicine.genericName.toLowerCase().includes(q) ||
      row.medicine.displayName.toLowerCase().includes(q) ||
      row.medicine.category.toLowerCase().includes(q)
    );
  });

  const filteredTransfers = transfers.filter((item) => {
    if (
      transferDirectionFilter !== "ALL" &&
      item.direction !== transferDirectionFilter
    ) {
      return false;
    }
    const isTerminal = ["COMPLETED", "REJECTED", "CANCELLED"].includes(
      item.transfer.status,
    );
    if (transferStatusFilter === "ACTIVE" && isTerminal) return false;
    if (transferStatusFilter === "TERMINAL" && !isTerminal) return false;
    return true;
  });

  const tabs: Array<{
    id: FacilityDetailTab;
    label: string;
    count?: number;
  }> = [
    { id: "overview", label: "Facility Overview" },
    {
      id: "stock",
      label: "Medicine Stock Summary",
      count: hasOperationalData ? stockSummary.length : undefined,
    },
    {
      id: "shortages",
      label: "Active Shortages",
      count: hasOperationalData ? activeShortages.length : undefined,
    },
    {
      id: "expiry",
      label: "Expiry Alerts",
      count: hasOperationalData ? expiryAlerts.length : undefined,
    },
    {
      id: "consumption",
      label: "Consumption History",
      count: hasOperationalData ? consumptionSeries.length : undefined,
    },
    {
      id: "transfers",
      label: "Transfers",
      count: hasOperationalData ? transfers.length : undefined,
    },
  ];

  return (
    <PageContainer
      title={`${facility.code} — ${facility.name}`}
      description={`${summary.region} · ${facility.address ?? "Simulated regional address"}`}
      provenance="VERIFIED"
      badge={
        <div className="flex flex-wrap items-center gap-1.5">
          <FacilityTypeBadge type={facility.type} />
          {!summary.isInUserScope ? (
            <StatusBadge tone="caution" label="Scope Restricted" compact />
          ) : summary.metricsState === "loading" ? (
            <StatusBadge tone="neutral" label="Loading Metrics..." compact />
          ) : summary.metricsState === "unavailable" ? (
            <StatusBadge tone="neutral" label="Metrics Unavailable" compact />
          ) : (
            <FacilityHealthBadge status={summary.healthStatus} />
          )}
          {summary.isInUserScope ? (
            <StatusBadge tone="ai" label="Assigned Scope" />
          ) : (
            <StatusBadge tone="neutral" label="Directory View" icon={Lock} />
          )}
        </div>
      }
      actions={
        <>
          <Button variant="outline" size="sm" asChild>
            <Link href="/facilities">
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              Directory
            </Link>
          </Button>
          {summary.isInUserScope ? (
            <Button variant="default" size="sm" asChild>
              <Link href={`/dashboard?facilityId=${facility.id}`}>
                Focus on Dashboard
              </Link>
            </Button>
          ) : null}
        </>
      }
      banner={
        !summary.isInUserScope ? (
          <ErrorBanner
            tone="warning"
            title="Facility Operational Scope Restricted (Directory View)"
            message={`Your current memberships do not include ${facility.code}. Network directory profile and simulated donor corridor metadata are displayed; raw batch quantities, consumption history, and internal ledger records require active membership in ${facility.code} or PLATFORM_ADMIN.`}
          />
        ) : detailLoadState === "error" || hydrationWarnings.length > 0 ? (
          <ErrorBanner
            tone={detailLoadState === "error" ? "critical" : "warning"}
            title={
              detailLoadState === "error"
                ? "Live operational telemetry failed to load"
                : "Partial operational telemetry failure"
            }
            message={
              hydrationWarnings.length > 0
                ? `Unavailable live feeds: ${hydrationWarnings.join(", ")}. Reload or verify backend health before relying on displayed counts.`
                : "One or more operational feeds failed to load for this facility."
            }
          />
        ) : undefined
      }
    >
      <ShellSyncBridge
        breadcrumbKey={facilityIdOrCode}
        breadcrumbLabel={`${facility.code} — ${facility.name}`}
        onSync={handleShellSync}
      />

      <FacilityKpis
        summary={summary}
        hasOperationalData={hasOperationalData}
        detailLoadState={detailLoadState}
      />

      {/* Workspace Tabs */}
      <div
        role="tablist"
        aria-label="Facility operational sections"
        className="flex gap-1 overflow-x-auto border-b border-[#E2E8F0]"
      >
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => selectTab(tab.id)}
              className={cn(
                "inline-flex shrink-0 items-center gap-2 border-b-2 px-3.5 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]",
                active
                  ? "border-[#0F766E] font-semibold text-[#0F766E]"
                  : "border-transparent text-[#475569] hover:border-[#CBD5E1] hover:text-[#0F172A]",
              )}
            >
              <span>{tab.label}</span>
              {typeof tab.count === "number" ? (
                <span
                  className={cn(
                    "mb-tabular rounded-[5px] px-1.5 py-0.5 text-[11px] font-semibold",
                    active
                      ? "bg-[#F0FDFA] text-[#0F766E]"
                      : "bg-[#F1F5F9] text-[#475569]",
                  )}
                >
                  {tab.count}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* Tab Panel: Overview */}
      {activeTab === "overview" ? (
        <FacilityOverview
          summary={summary}
          hasOperationalData={hasOperationalData}
          detailLoadState={detailLoadState}
          ledgerLiveSource={ledgerLiveSource}
          ledgerPending={liveLedger === null}
          displayLedger={displayLedger}
          activeShortages={activeShortages}
          expiryAlerts={expiryAlerts}
          selectTab={selectTab}
        />
      ) : null}

      {activeTab !== "overview" ? (
        <FacilityOperationalPanel
          facilityCode={facility.code}
          inScope={summary.isInUserScope}
          available={hasOperationalData}
          loadState={detailLoadState}
        >
          {/* Tab Panel: Medicine Stock Summary */}
          {activeTab === "stock" ? (
            <DataTable
              data={filteredStockRows}
              columns={stockColumns}
              getRowId={(r) => r.medicine.id}
              caption={`Medicine stock summary for ${facility.code}`}
              toolbar={
                <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto">
                  <div className="relative w-full min-w-0 sm:w-56">
                    <Search
                      className="pointer-events-none absolute top-2 left-2.5 size-3.5 text-[#64748B]"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      aria-label="Filter facility medicines"
                      value={stockSearch}
                      onChange={(e) => setStockSearch(e.target.value)}
                      placeholder="Filter medicine code or name..."
                      className="h-8 w-full min-w-0 rounded-md border border-[#CBD5E1] bg-white pr-2.5 pl-8 text-xs text-[#0F172A] placeholder:text-[#475569] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                    />
                  </div>
                  <select
                    aria-label="Filter stock status"
                    value={stockStatusFilter}
                    onChange={(e) =>
                      setStockStatusFilter(
                        e.target.value as typeof stockStatusFilter,
                      )
                    }
                    className="h-8 w-full min-w-0 rounded-md border border-[#CBD5E1] bg-white px-2.5 text-xs text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] sm:w-auto"
                  >
                    <option value="ALL">All Statuses</option>
                    <option value="SHORTAGE">Shortage</option>
                    <option value="EXPIRY_RISK">Expiry Risk</option>
                    <option value="SURPLUS">Donor Surplus</option>
                    <option value="HEALTHY">Healthy</option>
                  </select>
                </div>
              }
              emptyState={{
                variant: "filtered",
                title: "No medicines match active filters",
                actionLabel: "Reset Filters",
                onAction: () => {
                  setStockSearch("");
                  setStockStatusFilter("ALL");
                },
              }}
            />
          ) : null}

          {/* Tab Panel: Active Shortages */}
          {activeTab === "shortages" ? (
            activeShortages.length === 0 ? (
              <EmptyState
                variant="healthy"
                title="No active shortages at this facility"
                description="All stocked medicines at this facility meet safety-stock thresholds."
              />
            ) : (
              <div className="space-y-4">
                {activeShortages.map((item) => (
                  <ShortageRowCard key={item.id} item={item} expanded />
                ))}
              </div>
            )
          ) : null}

          {/* Tab Panel: Expiry Alerts */}
          {activeTab === "expiry" ? (
            <DataTable
              data={expiryAlerts}
              columns={expiryColumns}
              getRowId={(r) => r.id}
              caption={`Expiry alerts for ${facility.code}`}
              emptyState={{
                variant: "healthy",
                title: "No expired or near-expiry batches",
                description:
                  "No batches at this facility expire within the 60-day monitoring window.",
              }}
            />
          ) : null}

          {/* Tab Panel: Consumption History */}
          {activeTab === "consumption" ? (
            <ConsumptionHistoryChart seriesList={consumptionSeries} />
          ) : null}

          {/* Tab Panel: Incoming & Outgoing Transfers */}
          {activeTab === "transfers" ? (
            <DataTable
              data={filteredTransfers}
              columns={transferColumns}
              getRowId={(r) => r.transfer.id}
              caption={`Incoming and outgoing transfers for ${facility.code}`}
              toolbar={
                <div className="flex flex-wrap items-center gap-2">
                  <div
                    role="group"
                    aria-label="Transfer direction filter"
                    className="inline-flex rounded-md border border-[#CBD5E1] bg-white p-0.5"
                  >
                    {(["ALL", "INCOMING", "OUTGOING"] as const).map((dir) => (
                      <button
                        key={dir}
                        type="button"
                        aria-pressed={transferDirectionFilter === dir}
                        onClick={() => setTransferDirectionFilter(dir)}
                        className={cn(
                          "rounded px-2.5 py-1 text-xs font-semibold transition-colors",
                          transferDirectionFilter === dir
                            ? "bg-[#0F172A] text-white"
                            : "text-[#475569] hover:text-[#0F172A]",
                        )}
                      >
                        {dir === "ALL"
                          ? "All"
                          : dir === "INCOMING"
                            ? "Incoming"
                            : "Outgoing"}
                      </button>
                    ))}
                  </div>
                  <select
                    aria-label="Transfer lifecycle filter"
                    value={transferStatusFilter}
                    onChange={(e) =>
                      setTransferStatusFilter(
                        e.target.value as typeof transferStatusFilter,
                      )
                    }
                    className="h-8 w-full min-w-0 rounded-md border border-[#CBD5E1] bg-white px-2.5 text-xs text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] sm:w-auto"
                  >
                    <option value="ALL">All Statuses</option>
                    <option value="ACTIVE">Active Pipeline</option>
                    <option value="TERMINAL">Completed / Closed</option>
                  </select>
                </div>
              }
              emptyState={{
                variant: "default",
                title: "No transfers match selected filters",
                description:
                  "No incoming or outgoing transfers recorded for the chosen filter.",
              }}
            />
          ) : null}
        </FacilityOperationalPanel>
      ) : null}
    </PageContainer>
  );
}
