"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowUpRight,
  Building2,
  Hospital,
  LayoutGrid,
  MapPin,
  RotateCcw,
  Search,
  ShieldAlert,
  Snowflake,
  SplitSquareHorizontal,
  Stethoscope,
  Table2,
} from "lucide-react";
import { Button } from "@/components/shared/button";
import {
  Card,
  CardContent,
  KpiStatCard,
} from "@/components/shared/card";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { ErrorBanner } from "@/components/shared/error-state";
import { PageContainer } from "@/components/shared/page-container";
import { StatusBadge } from "@/components/shared/status-badge";
import { cn } from "@/components/shared/utils";
import {
  FacilityHealthBadge,
  FacilityTypeBadge,
  formatFacilityTypeLabel,
  ShortageIndicatorBadge,
  SurplusIndicatorBadge,
} from "./facility-badges";
import { FacilityNetworkPlot } from "./facility-network-plot";
import {
  applyLiveHealthToRecord,
  buildDirectoryRecordFromMetadata,
  fetchExecutiveDirectoryHealth,
  fetchLiveFacilitiesDirectoryFromApi,
  type DirectoryLiveMetricsMap,
} from "./live-hydration";
import { ShellSyncBridge, type ShellBridgeState } from "./shell-sync-bridge";
import type {
  FacilityDirectoryRecord,
  FacilityDTO,
  FacilityHealthStatus,
  PrincipalViewScope,
} from "./types";

type IndicatorFilter =
  | "ALL"
  | "SHORTAGES"
  | "SURPLUS"
  | "EXPIRY_RISK"
  | "COLD_CHAIN"
  | "MY_SCOPE";

interface FacilityDirectoryViewProps {
  initialFacilities?: FacilityDTO[];
  initialLiveHealthMap?: DirectoryLiveMetricsMap | null;
  principalScope: PrincipalViewScope;
  initialQuery?: string;
  initialType?: string;
  initialRegion?: string;
  initialHealth?: string;
  initialIndicator?: string;
}

function parseHealthFilter(raw?: string): "ALL" | FacilityHealthStatus {
  if (
    raw === "CRITICAL" ||
    raw === "AT_RISK" ||
    raw === "SURPLUS" ||
    raw === "HEALTHY"
  ) {
    return raw;
  }
  return "ALL";
}

function parseIndicatorFilter(raw?: string): IndicatorFilter {
  if (
    raw === "SHORTAGES" ||
    raw === "SURPLUS" ||
    raw === "EXPIRY_RISK" ||
    raw === "COLD_CHAIN" ||
    raw === "MY_SCOPE"
  ) {
    return raw;
  }
  return "ALL";
}

export function FacilityDirectoryView({
  initialFacilities,
  initialLiveHealthMap = null,
  principalScope,
  initialQuery = "",
  initialType = "ALL",
  initialRegion = "ALL",
  initialHealth,
  initialIndicator,
}: FacilityDirectoryViewProps) {
  const [liveFacilities, setLiveFacilities] = React.useState<FacilityDTO[]>(
    () => initialFacilities ?? [],
  );
  const [apiLive, setApiLive] = React.useState(Boolean(initialFacilities?.length));
  const [directoryError, setDirectoryError] = React.useState<string | null>(null);
  const [liveHealthMap, setLiveHealthMap] =
    React.useState<DirectoryLiveMetricsMap | null>(initialLiveHealthMap);
  const [healthFetchState, setHealthFetchState] = React.useState<
    "loading" | "loaded" | "error"
  >(() => (initialLiveHealthMap ? "loaded" : "loading"));
  const [isLoading, setIsLoading] = React.useState(!initialFacilities);

  const [searchQuery, setSearchQuery] = React.useState(initialQuery);
  const [typeFilter, setTypeFilter] = React.useState(initialType);
  const [regionFilter, setRegionFilter] = React.useState(initialRegion);
  const [healthFilter, setHealthFilter] = React.useState<
    "ALL" | FacilityHealthStatus
  >(() => parseHealthFilter(initialHealth));
  const [indicatorFilter, setIndicatorFilter] = React.useState<IndicatorFilter>(
    () => parseIndicatorFilter(initialIndicator),
  );
  const [viewMode, setViewMode] = React.useState<"table" | "split">("table");
  const [selectedMapFacilityId, setSelectedMapFacilityId] = React.useState<
    string | null
  >(null);

  const handleShellSync = React.useCallback((_state: ShellBridgeState) => {
    // Directory filters are screen-local while respecting principal scope.
    void _state;
  }, []);

  React.useEffect(() => {
    if (initialFacilities && initialFacilities.length > 0 && initialLiveHealthMap) {
      return;
    }
    let active = true;
    async function loadDirectory() {
      if (!initialFacilities || initialFacilities.length === 0) {
        setIsLoading(true);
      }
      if (!initialLiveHealthMap) {
        setHealthFetchState("loading");
      }
      const [result, liveHealth] = await Promise.all([
        initialFacilities && initialFacilities.length > 0
          ? Promise.resolve<{
              facilities: FacilityDTO[];
              live: boolean;
              error?: string;
            }>({ facilities: initialFacilities, live: true })
          : fetchLiveFacilitiesDirectoryFromApi(),
        initialLiveHealthMap
          ? Promise.resolve(initialLiveHealthMap)
          : fetchExecutiveDirectoryHealth(),
      ]);
      if (!active) return;
      if (result.live) {
        setLiveFacilities(result.facilities);
        setApiLive(true);
        setDirectoryError(null);
      } else if (!initialFacilities) {
        setApiLive(false);
        setDirectoryError(
          result.error ?? "Failed to load authoritative facility directory.",
        );
      }
      if (liveHealth) {
        setLiveHealthMap(liveHealth);
        setHealthFetchState("loaded");
      } else if (!initialLiveHealthMap) {
        setHealthFetchState("error");
      }
      setIsLoading(false);
    }
    void loadDirectory();
    return () => {
      active = false;
    };
  }, [initialFacilities, initialLiveHealthMap]);

  const records = React.useMemo(() => {
    const fallbackState =
      healthFetchState === "error" ? "unavailable" : "loading";
    return liveFacilities.map((facility) => {
      const base = buildDirectoryRecordFromMetadata(
        facility,
        principalScope,
        fallbackState,
      );
      if (!base.isInUserScope) return base;
      if (!liveHealthMap) return base;
      const liveRow = liveHealthMap.byFacilityId[facility.id];
      if (!liveRow) {
        return { ...base, metricsState: "unavailable" as const };
      }
      return applyLiveHealthToRecord(base, liveRow);
    });
  }, [liveFacilities, liveHealthMap, healthFetchState, principalScope]);

  const availableTypes = React.useMemo(
    () => Array.from(new Set(records.map((r) => r.facility.type))).sort(),
    [records],
  );

  const availableRegions = React.useMemo(
    () => Array.from(new Set(records.map((r) => r.region))).sort(),
    [records],
  );

  const filteredRecords = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((record) => {
      if (q) {
        const haystack = [
          record.facility.code,
          record.facility.name,
          record.facility.address ?? "",
          record.region,
          formatFacilityTypeLabel(record.facility.type),
          ...record.facility.storageCapabilities,
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      if (typeFilter !== "ALL" && record.facility.type !== typeFilter) {
        return false;
      }

      if (regionFilter !== "ALL" && record.region !== regionFilter) {
        return false;
      }

      if (
        healthFilter !== "ALL" &&
        (!record.isInUserScope ||
          record.metricsState !== "authoritative" ||
          record.healthStatus !== healthFilter)
      ) {
        return false;
      }

      if (
        indicatorFilter === "SHORTAGES" &&
        (!record.isInUserScope ||
          record.metricsState !== "authoritative" ||
          record.criticalShortageCount + record.highShortageCount === 0)
      ) {
        return false;
      }
      if (
        indicatorFilter === "SURPLUS" &&
        (!record.isInUserScope ||
          record.metricsState !== "authoritative" ||
          record.surplusMetricsAvailable === false ||
          record.surplusTotalUnits <= 0)
      ) {
        return false;
      }
      if (
        indicatorFilter === "EXPIRY_RISK" &&
        (!record.isInUserScope ||
          record.metricsState !== "authoritative" ||
          record.expiringBatchCount + record.expiredBatchCount === 0)
      ) {
        return false;
      }
      if (indicatorFilter === "COLD_CHAIN" && !record.hasColdChain) {
        return false;
      }
      if (indicatorFilter === "MY_SCOPE" && !record.isInUserScope) {
        return false;
      }

      return true;
    });
  }, [
    records,
    searchQuery,
    typeFilter,
    regionFilter,
    healthFilter,
    indicatorFilter,
  ]);

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    typeFilter !== "ALL" ||
    regionFilter !== "ALL" ||
    healthFilter !== "ALL" ||
    indicatorFilter !== "ALL";

  const resetFilters = React.useCallback(() => {
    setSearchQuery("");
    setTypeFilter("ALL");
    setRegionFilter("ALL");
    setHealthFilter("ALL");
    setIndicatorFilter("ALL");
  }, []);

  // Sync directory filters to browser query params cleanly when interacting
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const setOrDel = (key: string, value: string, def = "ALL") => {
      if (!value || value === def) params.delete(key);
      else params.set(key, value);
    };
    setOrDel("q", searchQuery.trim(), "");
    setOrDel("type", typeFilter);
    setOrDel("region", regionFilter);
    setOrDel("health", healthFilter);
    setOrDel("indicator", indicatorFilter);
    const qs = params.toString();
    const nextUrl = qs
      ? `${window.location.pathname}?${qs}`
      : window.location.pathname;
    window.history.replaceState(null, "", nextUrl);
  }, [searchQuery, typeFilter, regionFilter, healthFilter, indicatorFilter]);

  const summaryCounts = React.useMemo(() => {
    const hospitalsAndDepots = records.filter(
      (r) =>
        r.facility.type.includes("HOSPITAL") ||
        r.facility.type.includes("DEPOT"),
    ).length;
    const clinicsAndPhcs = records.length - hospitalsAndDepots;
    const inScopeAuthoritative = records.filter(
      (r) => r.isInUserScope && r.metricsState === "authoritative",
    );
    const shortageSites =
      liveHealthMap !== null
        ? inScopeAuthoritative.filter(
            (r) => r.criticalShortageCount + r.highShortageCount > 0,
          ).length
        : null;
    const hasSurplusMetrics = inScopeAuthoritative.some(
      (r) => r.surplusMetricsAvailable === true,
    );
    const surplusSites =
      liveHealthMap !== null && hasSurplusMetrics
        ? inScopeAuthoritative.filter((r) => r.surplusTotalUnits > 0).length
        : null;
    const coldChainSites = records.filter((r) => r.hasColdChain).length;
    return {
      total: records.length,
      hospitalsAndDepots,
      clinicsAndPhcs,
      shortageSites,
      surplusSites,
      coldChainSites,
    };
  }, [records, liveHealthMap]);

  const columns: DataTableColumn<FacilityDirectoryRecord>[] = React.useMemo(
    () => [
      {
        id: "facility",
        header: "Facility",
        sortable: true,
        hideable: false,
        minWidthClass: "min-w-[240px]",
        sortValue: (row) => row.facility.code,
        renderCell: (row) => (
          <div className="space-y-0.5 py-0.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <Link
                href={`/facilities/${row.facility.id}`}
                onClick={(e) => e.stopPropagation()}
                className="mb-mono font-semibold text-[#0F766E] hover:underline"
              >
                {row.facility.code}
              </Link>
              {row.isInUserScope ? (
                <StatusBadge tone="ai" label="In Scope" compact />
              ) : null}
              {row.hasColdChain ? (
                <span
                  title="2–8°C Cold Chain Capable"
                  className="inline-flex items-center gap-0.5 rounded border border-[#BAE6FD] bg-[#F0F9FF] px-1.5 py-0.5 text-[10px] font-semibold text-[#075985]"
                >
                  <Snowflake className="size-2.5" aria-hidden="true" />
                  2–8°C
                </span>
              ) : null}
            </div>
            <p className="font-medium text-[#0F172A]">{row.facility.name}</p>
          </div>
        ),
      },
      {
        id: "type",
        header: "Type",
        sortable: true,
        sortValue: (row) => formatFacilityTypeLabel(row.facility.type),
        renderCell: (row) => (
          <FacilityTypeBadge type={row.facility.type} compact />
        ),
      },
      {
        id: "location",
        header: "Location (Simulated)",
        sortable: true,
        minWidthClass: "min-w-[160px]",
        sortValue: (row) => row.region,
        renderCell: (row) => (
          <div className="space-y-0.5">
            <div className="flex items-center gap-1 font-medium text-[#0F172A]">
              <MapPin className="size-3.5 shrink-0 text-[#64748B]" aria-hidden="true" />
              <span>{row.region}</span>
            </div>
            <p className="mb-mono text-[11px] text-[#64748B]">
              {row.facility.latitude !== null && row.facility.longitude !== null
                ? `${row.facility.latitude.toFixed(4)}°N, ${row.facility.longitude.toFixed(4)}°E`
                : "Coordinates unset"}
            </p>
          </div>
        ),
      },
      {
        id: "health",
        header: "Inventory Health",
        sortable: true,
        minWidthClass: "min-w-[165px]",
        sortValue: (row) => row.healthScore,
        renderCell: (row) => {
          if (!row.isInUserScope) {
            return (
              <StatusBadge tone="neutral" label="Scope Restricted" compact />
            );
          }
          if (row.metricsState === "loading") {
            return <StatusBadge tone="neutral" label="Loading..." compact />;
          }
          if (row.metricsState === "unavailable") {
            return <StatusBadge tone="neutral" label="Unavailable" compact />;
          }
          const scoreUnavailable = row.healthScore < 0;
          return (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <FacilityHealthBadge status={row.healthStatus} compact />
                <span className="mb-tabular text-xs font-semibold text-[#0F172A]">
                  {scoreUnavailable ? "Unavailable" : `${row.healthScore}%`}
                </span>
              </div>
              <div
                role="progressbar"
                aria-valuenow={scoreUnavailable ? 0 : row.healthScore}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={
                  scoreUnavailable
                    ? "Health score unavailable"
                    : `Health score ${row.healthScore}%`
                }
                className="h-1.5 w-full overflow-hidden rounded-full bg-[#E2E8F0]"
              >
                <div
                  className={cn(
                    "h-full rounded-full",
                    row.healthStatus === "CRITICAL"
                      ? "bg-[#DC2626]"
                      : row.healthStatus === "AT_RISK"
                        ? "bg-[#D97706]"
                        : row.healthStatus === "SURPLUS"
                          ? "bg-[#0284C7]"
                          : "bg-[#16A34A]",
                  )}
                  style={{
                    width: scoreUnavailable ? "0%" : `${row.healthScore}%`,
                  }}
                />
              </div>
            </div>
          );
        },
      },
      {
        id: "shortage",
        header: "Shortage Indicator",
        sortable: true,
        sortValue: (row) =>
          row.criticalShortageCount * 100 + row.highShortageCount,
        renderCell: (row) =>
          !row.isInUserScope ? (
            <span className="text-xs text-[#64748B]">Restricted</span>
          ) : row.metricsState === "loading" ? (
            <span className="text-xs text-[#64748B]">Loading...</span>
          ) : row.metricsState === "unavailable" ? (
            <span className="text-xs text-[#64748B]">Unavailable</span>
          ) : (
            <div className="space-y-0.5">
              <ShortageIndicatorBadge
                criticalCount={row.criticalShortageCount}
                highCount={row.highShortageCount}
                compact
              />
              {row.minDaysOfSupply !== null ? (
                <p className="mb-tabular text-[11px] text-[#64748B]">
                  Min cover: {row.minDaysOfSupply.toFixed(1)}d
                </p>
              ) : null}
            </div>
          ),
      },
      {
        id: "surplus",
        header: "Surplus Indicator",
        sortable: true,
        sortValue: (row) => row.surplusTotalUnits,
        renderCell: (row) =>
          !row.isInUserScope ? (
            <span className="text-xs text-[#64748B]">Restricted</span>
          ) : row.metricsState === "loading" ? (
            <span className="text-xs text-[#64748B]">Loading...</span>
          ) : row.metricsState === "unavailable" ||
            row.surplusMetricsAvailable === false ? (
            <span className="text-xs text-[#64748B]">Unavailable</span>
          ) : (
            <SurplusIndicatorBadge
              surplusUnits={row.surplusTotalUnits}
              surplusSkuCount={row.surplusSkuCount}
              compact
            />
          ),
      },
      {
        id: "skus",
        header: "Stocked SKUs",
        align: "right",
        numeric: true,
        sortable: true,
        defaultHidden: true,
        sortValue: (row) => row.stockedMedicineCount,
        renderCell: (row) => (
          <span className="font-semibold text-[#0F172A]">
            {!row.isInUserScope || row.metricsState !== "authoritative"
              ? "—"
              : row.stockedMedicineCount}
          </span>
        ),
      },
      {
        id: "action",
        header: "Detail",
        align: "right",
        hideable: false,
        renderCell: (row) => (
          <Link
            href={`/facilities/${row.facility.id}`}
            onClick={(e) => e.stopPropagation()}
            className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-semibold text-[#0F766E] hover:bg-[#F0FDFA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
          >
            <span>View</span>
            <ArrowUpRight className="size-3.5" aria-hidden="true" />
          </Link>
        ),
      },
    ],
    [],
  );

  return (
    <PageContainer
      title="Facility Network Directory"
      description="Browse active hospitals, clinics, health centres, and regional depots with inventory health, shortage alerts, and eligible donor surplus indicators."
      provenance={apiLive ? "VERIFIED" : "ESTIMATED"}
      badge={
        <StatusBadge
          tone="neutral"
          label={`${filteredRecords.length} of ${records.length} Facilities`}
          icon={Building2}
          compact
        />
      }
      actions={
        <>
          <div
            role="group"
            aria-label="Directory layout view"
            className="inline-flex rounded-md border border-[#CBD5E1] bg-white p-0.5"
          >
            <button
              type="button"
              aria-pressed={viewMode === "table"}
              onClick={() => setViewMode("table")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-semibold transition-colors",
                viewMode === "table"
                  ? "bg-[#0F172A] text-white"
                  : "text-[#475569] hover:text-[#0F172A]",
              )}
            >
              <Table2 className="size-3.5" aria-hidden="true" />
              <span>Table</span>
            </button>
            <button
              type="button"
              aria-pressed={viewMode === "split"}
              onClick={() => setViewMode("split")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-semibold transition-colors",
                viewMode === "split"
                  ? "bg-[#0F172A] text-white"
                  : "text-[#475569] hover:text-[#0F172A]",
              )}
            >
              <SplitSquareHorizontal className="size-3.5" aria-hidden="true" />
              <span>Split Map</span>
            </button>
          </div>
          <Button variant="outline" size="sm" asChild>
            <Link href="/dashboard">Back to Dashboard</Link>
          </Button>
        </>
      }
      banner={
        directoryError || healthFetchState === "error" ? (
          <div className="space-y-2">
            {directoryError ? (
              <ErrorBanner
                tone="critical"
                title="Facility directory feed unavailable"
                message={directoryError}
              />
            ) : null}
            {healthFetchState === "error" ? (
              <ErrorBanner
                tone="warning"
                title="Facility health metrics feed unavailable"
                message="Authoritative /api/v1/dashboard/executive health metrics did not load. Site metadata remains visible without simulated scores."
              />
            ) : null}
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#BAE6FD] bg-[#F0F9FF] px-4 py-2.5 text-xs text-[#075985]">
            <span className="font-medium">
              SYNTHETIC DEMONSTRATION · Network directory metadata is visible to
              all authenticated roles; raw batch, ledger, and consumption details
              remain facility-scoped.
            </span>
            <span className="mb-mono font-semibold">
              {principalScope.globalScope
                ? "Scope: Global Admin"
                : `Assigned Scope: ${principalScope.facilityIds.length} facilit${principalScope.facilityIds.length === 1 ? "y" : "ies"}`}
            </span>
          </div>
        )
      }
    >
      <ShellSyncBridge onSync={handleShellSync} />

      {/* 5-Up Facility Summary Strip */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-5">
        <KpiStatCard
          label="Total Facilities"
          value={summaryCounts.total}
          sublabel={`${summaryCounts.coldChainSites} cold-chain capable`}
          tone="neutral"
          provenance={apiLive ? "VERIFIED" : "ESTIMATED"}
          icon={Building2}
        />
        <KpiStatCard
          label="Hospitals & Depots"
          value={summaryCounts.hospitalsAndDepots}
          sublabel="Community, district & regional"
          tone="neutral"
          icon={Hospital}
        />
        <KpiStatCard
          label="Clinics & PHCs"
          value={summaryCounts.clinicsAndPhcs}
          sublabel="Care centres & primary units"
          tone="neutral"
          icon={Stethoscope}
        />
        <KpiStatCard
          label="Shortage Sites"
          value={summaryCounts.shortageSites ?? "—"}
          statusLabel={
            summaryCounts.shortageSites === null
              ? healthFetchState === "error"
                ? "Metrics Unavailable"
                : "Loading Metrics..."
              : summaryCounts.shortageSites > 0
                ? `${summaryCounts.shortageSites} Require Triage`
                : "No Active Shortages"
          }
          tone={
            summaryCounts.shortageSites !== null && summaryCounts.shortageSites > 0
              ? "critical"
              : summaryCounts.shortageSites === 0
                ? "healthy"
                : "neutral"
          }
          provenance="ESTIMATED"
          icon={ShieldAlert}
        />
        <KpiStatCard
          label="Donor Surplus Sites"
          value={summaryCounts.surplusSites ?? "Unavailable"}
          statusLabel={
            summaryCounts.surplusSites === null
              ? healthFetchState === "loading"
                ? "Loading Metrics..."
                : "Evaluated in Redistribution"
              : `${summaryCounts.surplusSites} Eligible Donors`
          }
          tone={
            summaryCounts.surplusSites !== null && summaryCounts.surplusSites > 0
              ? "surplus"
              : "neutral"
          }
          provenance="ESTIMATED"
          icon={ArrowUpRight}
          className="col-span-2 sm:col-span-1"
        />
      </div>

      {/* Filter Toolbar Card */}
      <Card>
        <CardContent className="space-y-3 p-4">
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {/* Search */}
            <div className="relative">
              <label
                htmlFor="facility-directory-search"
                className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]"
              >
                Search Facilities
              </label>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-[#64748B]"
                  aria-hidden="true"
                />
                <input
                  id="facility-directory-search"
                  name="facilitySearch"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Code, facility name, region, capability..."
                  className="h-9 w-full rounded-md border border-[#CBD5E1] bg-white pr-3 pl-9 text-sm text-[#0F172A] placeholder:text-[#64748B] focus-visible:border-[#0F766E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                />
              </div>
            </div>

            {/* Facility Type */}
            <div>
              <label
                htmlFor="facility-type-filter"
                className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]"
              >
                Facility Type
              </label>
              <select
                id="facility-type-filter"
                name="facilityType"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="h-9 w-full rounded-md border border-[#CBD5E1] bg-white px-2.5 text-sm text-[#0F172A] focus-visible:border-[#0F766E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
              >
                <option value="ALL">All Types ({records.length})</option>
                {availableTypes.map((type) => (
                  <option key={type} value={type}>
                    {formatFacilityTypeLabel(type)}
                  </option>
                ))}
              </select>
            </div>

            {/* Location / Region */}
            <div>
              <label
                htmlFor="facility-region-filter"
                className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]"
              >
                Location / Region
              </label>
              <select
                id="facility-region-filter"
                name="facilityRegion"
                value={regionFilter}
                onChange={(e) => setRegionFilter(e.target.value)}
                className="h-9 w-full rounded-md border border-[#CBD5E1] bg-white px-2.5 text-sm text-[#0F172A] focus-visible:border-[#0F766E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
              >
                <option value="ALL">All Locations</option>
                {availableRegions.map((region) => (
                  <option key={region} value={region}>
                    {region}
                  </option>
                ))}
              </select>
            </div>

            {/* Inventory Health */}
            <div>
              <label
                htmlFor="facility-health-filter"
                className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]"
              >
                Inventory Health
              </label>
              <select
                id="facility-health-filter"
                name="facilityHealth"
                value={healthFilter}
                onChange={(e) =>
                  setHealthFilter(parseHealthFilter(e.target.value))
                }
                className="h-9 w-full rounded-md border border-[#CBD5E1] bg-white px-2.5 text-sm text-[#0F172A] focus-visible:border-[#0F766E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
              >
                <option value="ALL">All Health Tiers</option>
                <option value="CRITICAL">Critical Shortage</option>
                <option value="AT_RISK">Watch / Expiring</option>
                <option value="SURPLUS">Donor Surplus</option>
                <option value="HEALTHY">Healthy Cover</option>
              </select>
            </div>
          </div>

          {/* Quick-Filter Pills & Reset */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#F1F5F9] pt-3">
            <div
              role="group"
              aria-label="Facility indicator quick filters"
              className="flex flex-wrap items-center gap-1.5"
            >
              {(
                [
                  { id: "ALL", label: "All Facilities", icon: LayoutGrid },
                  { id: "SHORTAGES", label: "Shortage Alerts", icon: ShieldAlert },
                  { id: "SURPLUS", label: "Donor Surplus", icon: ArrowUpRight },
                  { id: "EXPIRY_RISK", label: "Expiry Watch", icon: AlertTriangle },
                  { id: "COLD_CHAIN", label: "Cold-Chain 2–8°C", icon: Snowflake },
                  { id: "MY_SCOPE", label: "My Assigned Scope", icon: Building2 },
                ] as const
              ).map((pill) => {
                const Icon = pill.icon;
                const active = indicatorFilter === pill.id;
                return (
                  <button
                    key={pill.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setIndicatorFilter(pill.id)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]",
                      active
                        ? "border-[#0F766E] bg-[#F0FDFA] text-[#0F766E]"
                        : "border-[#CBD5E1] bg-white text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]",
                    )}
                  >
                    <Icon className="size-3.5" aria-hidden="true" />
                    <span>{pill.label}</span>
                  </button>
                );
              })}
            </div>

            {hasActiveFilters ? (
              <Button variant="ghost" size="sm" onClick={resetFilters}>
                <RotateCcw className="size-3.5" aria-hidden="true" />
                Reset Filters
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {/* Main Directory Table or Split Table + Coordinate Plot */}
      <DirectoryResultsWorkspace
        filteredRecords={filteredRecords}
        columns={columns}
        isLoading={isLoading}
        viewMode={viewMode}
        selectedMapFacilityId={selectedMapFacilityId}
        onSelectMapFacility={setSelectedMapFacilityId}
        hasActiveFilters={hasActiveFilters}
        onResetFilters={resetFilters}
      />
    </PageContainer>
  );
}

const emptySubscribe = () => () => {};

function DirectoryResultsWorkspace({
  filteredRecords,
  columns,
  isLoading,
  viewMode,
  selectedMapFacilityId,
  onSelectMapFacility,
  hasActiveFilters,
  onResetFilters,
}: {
  filteredRecords: FacilityDirectoryRecord[];
  columns: DataTableColumn<FacilityDirectoryRecord>[];
  isLoading: boolean;
  viewMode: "table" | "split";
  selectedMapFacilityId: string | null;
  onSelectMapFacility: (id: string) => void;
  hasActiveFilters: boolean;
  onResetFilters: () => void;
}) {
  const mounted = React.useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const tableElement = mounted ? (
    <ClientNavigableFacilityTable
      records={filteredRecords}
      columns={columns}
      isLoading={isLoading}
      selectedRowId={selectedMapFacilityId}
      hasActiveFilters={hasActiveFilters}
      onResetFilters={onResetFilters}
    />
  ) : (
    <DataTable
      data={filteredRecords}
      columns={columns}
      getRowId={(row) => row.facility.id}
      caption="MediBridge Facility Network Directory"
      isLoading={isLoading}
      clientPagination
      defaultPageSize={25}
      emptyState={
        hasActiveFilters
          ? {
              variant: "filtered",
              title: "No facilities match your active filters",
              actionLabel: "Reset Filters",
              onAction: onResetFilters,
            }
          : { variant: "default" }
      }
      renderMobileCard={(row) => <FacilityMobileCard row={row} />}
    />
  );

  if (viewMode === "split") {
    return (
      <div className="grid gap-5 xl:grid-cols-12">
        <div className="min-w-0 xl:col-span-7">{tableElement}</div>
        <div className="min-w-0 xl:col-span-5">
          <FacilityNetworkPlot
            records={filteredRecords}
            selectedFacilityId={selectedMapFacilityId}
            onSelectFacility={onSelectMapFacility}
          />
        </div>
      </div>
    );
  }

  return tableElement;
}

function ClientNavigableFacilityTable({
  records,
  columns,
  isLoading,
  selectedRowId,
  hasActiveFilters,
  onResetFilters,
}: {
  records: FacilityDirectoryRecord[];
  columns: DataTableColumn<FacilityDirectoryRecord>[];
  isLoading: boolean;
  selectedRowId: string | null;
  hasActiveFilters: boolean;
  onResetFilters: () => void;
}) {
  const router = useRouter();
  return (
    <DataTable
      data={records}
      columns={columns}
      getRowId={(row) => row.facility.id}
      caption="MediBridge Facility Network Directory"
      isLoading={isLoading}
      selectedRowId={selectedRowId}
      onRowClick={(row) => router.push(`/facilities/${row.facility.id}`)}
      clientPagination
      defaultPageSize={25}
      emptyState={
        hasActiveFilters
          ? {
              variant: "filtered",
              title: "No facilities match your active filters",
              actionLabel: "Reset Filters",
              onAction: onResetFilters,
            }
          : { variant: "default" }
      }
      renderMobileCard={(row) => <FacilityMobileCard row={row} />}
    />
  );
}

function FacilityMobileCard({ row }: { row: FacilityDirectoryRecord }) {
  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mb-mono text-xs font-bold text-[#0F766E]">
              {row.facility.code}
            </span>
            <FacilityTypeBadge type={row.facility.type} compact />
          </div>
          <p className="mt-1 text-sm font-semibold text-[#0F172A]">
            {row.facility.name}
          </p>
          <p className="text-xs text-[#64748B]">{row.region}</p>
        </div>
        {!row.isInUserScope ? (
          <StatusBadge tone="neutral" label="Scope Restricted" compact />
        ) : row.metricsState === "loading" ? (
          <StatusBadge tone="neutral" label="Loading..." compact />
        ) : row.metricsState === "unavailable" ? (
          <StatusBadge tone="neutral" label="Unavailable" compact />
        ) : (
          <FacilityHealthBadge status={row.healthStatus} compact />
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {!row.isInUserScope ? (
          <StatusBadge tone="neutral" label="Scope Restricted" compact />
        ) : row.metricsState === "authoritative" ? (
          <>
            <ShortageIndicatorBadge
              criticalCount={row.criticalShortageCount}
              highCount={row.highShortageCount}
              compact
            />
            {row.surplusMetricsAvailable !== false ? (
              <SurplusIndicatorBadge
                surplusUnits={row.surplusTotalUnits}
                surplusSkuCount={row.surplusSkuCount}
                compact
              />
            ) : (
              <StatusBadge tone="neutral" label="Surplus Unavailable" compact />
            )}
          </>
        ) : (
          <StatusBadge
            tone="neutral"
            label={row.metricsState === "loading" ? "Loading..." : "Unavailable"}
            compact
          />
        )}
      </div>

      <div className="flex items-center justify-between border-t border-[#F1F5F9] pt-2 text-xs">
        <span className="mb-tabular text-[#475569]">
          {!row.isInUserScope
            ? "Authorised scope required"
            : row.metricsState === "loading"
              ? "Loading operational metrics..."
              : row.metricsState === "unavailable"
                ? "Operational metrics unavailable"
                : row.healthScore < 0
                  ? `Health Unavailable · ${row.stockedMedicineCount} SKUs`
                  : `Health ${row.healthScore}% · ${row.stockedMedicineCount} SKUs`}
        </span>
        <Link
          href={`/facilities/${row.facility.id}`}
          className="inline-flex items-center gap-1 font-semibold text-[#0F766E]"
        >
          <span>Inspect Facility</span>
          <ArrowUpRight className="size-3.5" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}
