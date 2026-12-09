"use client";

import * as React from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  ArrowUpRight,
  Building2,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Filter,
  Pill,
  RotateCcw,
  ShieldAlert,
  ShoppingCart,
  Snowflake,
} from "lucide-react";
import { SignOutButton } from "@/components/sign-out-button";
import { Button } from "@/components/shared/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  KpiStatCard,
} from "@/components/shared/card";
import { EmptyState } from "@/components/shared/empty-state";
import { ErrorBanner } from "@/components/shared/error-state";
import { PageContainer } from "@/components/shared/page-container";
import {
  CriticalityBadge,
  ProvenanceBadge,
  RoleBadge,
  StatusBadge,
  TransferStatusBadge,
  UrgencyTierBadge,
} from "@/components/shared/status-badge";
import { cn, formatMinorCurrency } from "@/components/shared/utils";
import type {
  CanonicalRoleCode,
  ForecastHorizonDays,
  MedicineCriticality,
} from "@/components/shared/types";
import {
  FacilityHealthBadge,
  FacilityTypeBadge,
  ShortageIndicatorBadge,
  SurplusIndicatorBadge,
} from "@/components/facilities/facility-badges";
import { fetchLiveFacilitiesDirectoryFromApi } from "@/components/facilities/live-hydration";
import {
  ShellSyncBridge,
  type ShellBridgeState,
} from "@/components/facilities/shell-sync-bridge";
import type { FacilityDTO } from "@/components/facilities/types";
import { ExpiryDistributionChart } from "./expiry-distribution-chart";
import type { DashboardDatasetSnapshot } from "./types";
import { StockoutTrendChart } from "./stockout-trend-chart";
import type { ActivityCategory, DashboardAssignedFacility } from "./types";

export interface ExecutiveDashboardProps {
  initialSnapshot?: DashboardDatasetSnapshot;
  roles: CanonicalRoleCode[];
  globalScope: boolean;
  assignedFacilities: DashboardAssignedFacility[];
  assignedFacilityIds: string[];
  initialFacilityId?: string | null;
  initialHorizon?: ForecastHorizonDays;
}

type HealthTabFilter = "ALL" | "AT_RISK" | "SURPLUS" | "HEALTHY";

export function ExecutiveDashboard({
  initialSnapshot,
  roles,
  globalScope,
  assignedFacilities,
  assignedFacilityIds,
  initialFacilityId = null,
  initialHorizon = 14,
}: ExecutiveDashboardProps) {
  const [directoryFacilities, setDirectoryFacilities] = React.useState<
    FacilityDTO[]
  >([]);

  const [selectedFacilityId, setSelectedFacilityId] = React.useState<
    string | null
  >(initialFacilityId);
  const [horizonDays, setHorizonDays] =
    React.useState<ForecastHorizonDays>(initialHorizon);
  const [criticality, setCriticality] = React.useState<
    "ALL" | MedicineCriticality
  >("ALL");
  const [healthTab, setHealthTab] = React.useState<HealthTabFilter>("ALL");
  const [activityFilter, setActivityFilter] = React.useState<
    "ALL" | ActivityCategory
  >("ALL");

  const shellActionsRef = React.useRef<Pick<
    ShellBridgeState,
    "setActiveFacilityId" | "setForecastHorizon" | "resetGlobalFilters"
  > | null>(null);

  const handleShellSync = React.useCallback((state: ShellBridgeState) => {
    shellActionsRef.current = {
      setActiveFacilityId: state.setActiveFacilityId,
      setForecastHorizon: state.setForecastHorizon,
      resetGlobalFilters: state.resetGlobalFilters,
    };

    if (state.allFacilities.length > 0) {
      setDirectoryFacilities((prev) =>
        state.allFacilities.map((shellFac) => {
          const fallback = prev.find((p) => p.id === shellFac.id);
          return {
            id: shellFac.id,
            code: shellFac.code,
            name: shellFac.name,
            type: shellFac.type,
            status: shellFac.status,
            latitude: fallback?.latitude ?? null,
            longitude: fallback?.longitude ?? null,
            address: fallback?.address ?? null,
            storageCapabilities: shellFac.storageCapabilities,
          };
        }),
      );
    }

    setSelectedFacilityId(state.activeFacilityId);
    setHorizonDays(state.forecastHorizon);
  }, []);

  // Also refresh from live GET /api/v1/facilities for global admins
  React.useEffect(() => {
    if (!globalScope) return;
    let active = true;
    async function load() {
      const result = await fetchLiveFacilitiesDirectoryFromApi();
      if (!active || !result.live) return;
      setDirectoryFacilities(result.facilities);
    }
    void load();
    return () => {
      active = false;
    };
  }, [globalScope]);

  const effectiveAssignedIds = React.useMemo(() => {
    if (globalScope) return [];
    if (assignedFacilities.length > 0) {
      return assignedFacilities.map((f) => f.id);
    }
    return assignedFacilityIds;
  }, [globalScope, assignedFacilities, assignedFacilityIds]);

  const selectionKey = `${selectedFacilityId ?? "ALL"}:${horizonDays}:${criticality}`;
  const [loadedSnapshot, setLoadedSnapshot] = React.useState({
    key: selectionKey,
    data: initialSnapshot ?? null,
  });
  const snapshot =
    loadedSnapshot.key === selectionKey ? loadedSnapshot.data : null;
  const [loadError, setLoadError] = React.useState<string | null>(null);
  React.useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({
      horizonDays: String(horizonDays),
      criticality,
    });
    if (selectedFacilityId) query.set("facilityId", selectedFacilityId);
    fetch(`/api/v1/dashboard/executive?${query}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok)
          throw new Error("Unable to load authoritative dashboard data.");
        return response.json() as Promise<{ data: DashboardDatasetSnapshot }>;
      })
      .then(({ data }) => {
        setLoadedSnapshot({ key: selectionKey, data });
        setLoadError(null);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted)
          setLoadError(
            error instanceof Error ? error.message : "Dashboard unavailable.",
          );
      });
    return () => controller.abort();
  }, [selectedFacilityId, horizonDays, criticality, selectionKey]);

  const accessibleSelectOptions = React.useMemo(() => {
    if (globalScope) return directoryFacilities;
    return directoryFacilities.filter((f) =>
      effectiveAssignedIds.includes(f.id),
    );
  }, [directoryFacilities, globalScope, effectiveAssignedIds]);

  const filteredHealthRows = React.useMemo(() => {
    return (
      snapshot?.facilityHealth.filter((row) => {
        if (healthTab === "AT_RISK") {
          return (
            row.healthStatus === "CRITICAL" || row.healthStatus === "AT_RISK"
          );
        }
        if (healthTab === "SURPLUS") {
          return row.surplusTotalUnits !== null && row.surplusTotalUnits > 0;
        }
        if (healthTab === "HEALTHY") {
          return (
            row.hasSufficientDemandData !== false &&
            row.healthStatus === "HEALTHY"
          );
        }
        return true;
      }) ?? []
    );
  }, [snapshot?.facilityHealth, healthTab]);

  const filteredActivity = React.useMemo(() => {
    if (activityFilter === "ALL") return snapshot?.recentActivity ?? [];
    return (
      snapshot?.recentActivity.filter(
        (item) => item.category === activityFilter,
      ) ?? []
    );
  }, [snapshot?.recentActivity, activityFilter]);

  const handleFacilityChange = (nextId: string | null) => {
    setSelectedFacilityId(nextId);
    shellActionsRef.current?.setActiveFacilityId(nextId);
  };

  const handleHorizonChange = (nextDays: ForecastHorizonDays) => {
    setHorizonDays(nextDays);
    shellActionsRef.current?.setForecastHorizon(nextDays);
  };

  const handleResetFilters = () => {
    setSelectedFacilityId(null);
    setHorizonDays(14);
    setCriticality("ALL");
    setHealthTab("ALL");
    setActivityFilter("ALL");
    shellActionsRef.current?.resetGlobalFilters();
  };

  const hasNonDefaultFilters =
    selectedFacilityId !== null ||
    horizonDays !== 14 ||
    criticality !== "ALL" ||
    healthTab !== "ALL" ||
    activityFilter !== "ALL";

  if (!snapshot || loadError)
    return (
      <PageContainer title="Executive Supply Command">
        <ShellSyncBridge onSync={handleShellSync} />
        <ErrorBanner
          title={loadError ? "Dashboard unavailable" : "Loading dashboard"}
          message={
            loadError ??
            "Loading authorized database records and deterministic projections."
          }
        />
      </PageContainer>
    );
  const { kpis } = snapshot;

  return (
    <PageContainer
      title="Executive Supply Command"
      description="Multi-facility medicine availability, deterministic shortage projections, expiry exposure, and active transfer intelligence."
      provenance="ESTIMATED"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link href="/facilities">
              <Building2 className="size-3.5" aria-hidden="true" />
              Facility Directory
            </Link>
          </Button>
          <SignOutButton />
        </div>
      }
      banner={
        <div className="space-y-2.5">
          <ErrorBanner
            tone="caution"
            title="Authoritative synthetic-data dashboard"
            message={`Summaries use authorized database records and deterministic intelligence. Donor surplus, historical activity and health percentages are unavailable in this summary. ${snapshot.unavailableCalculationCount ?? 0} facility-medicine calculations unavailable.`}
          />
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#BAE6FD] bg-[#F0F9FF] px-4 py-2 text-xs text-[#075985]">
            <p className="font-semibold">
              SYNTHETIC DEMONSTRATION · Fixed Scenario Clock: 2026-12-06
              (Asia/Kolkata) · Simulated INR Rate Cards
            </p>
            <span className="mb-mono font-semibold">
              Horizon: {horizonDays}d
            </span>
          </div>

          {kpis.criticalShortageCount > 0 &&
          snapshot.topCriticalHighlights.length > 0 ? (
            <ErrorBanner
              tone="critical"
              title={`${kpis.criticalShortageCount} Critical Shortage Alert${kpis.criticalShortageCount === 1 ? "" : "s"} Inside ${horizonDays}d Horizon`}
              message={snapshot.topCriticalHighlights
                .slice(0, 3)
                .map(
                  (h) =>
                    `${h.facilityCode}: ${h.medicineName} (${h.daysOfSupply.toFixed(1)}d cover)`,
                )
                .join(" · ")}
              action={
                <Button variant="outline" size="sm" asChild>
                  <Link
                    href={`/facilities/${snapshot.topCriticalHighlights[0].facilityId}?tab=shortages`}
                  >
                    Triage {snapshot.topCriticalHighlights[0].facilityCode}
                  </Link>
                </Button>
              }
            />
          ) : null}
        </div>
      }
    >
      <ShellSyncBridge onSync={handleShellSync} />

      {/* Functional Dashboard Filter Toolbar */}
      <Card>
        <CardContent className="flex flex-wrap items-end justify-between gap-3 p-4">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label
                htmlFor="dashboard-facility-filter"
                className="mb-1 flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]"
              >
                <Filter className="size-3" aria-hidden="true" />
                <span>Facility Scope</span>
              </label>
              <select
                id="dashboard-facility-filter"
                name="dashboardFacilityScope"
                value={selectedFacilityId ?? "ALL"}
                onChange={(e) =>
                  handleFacilityChange(
                    e.target.value === "ALL" ? null : e.target.value,
                  )
                }
                className="h-9 w-full max-w-full rounded-md border border-[#CBD5E1] bg-white px-2.5 text-sm text-[#0F172A] focus-visible:border-[#2563EB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] sm:w-auto sm:min-w-[220px]"
              >
                {globalScope || accessibleSelectOptions.length > 1 ? (
                  <option value="ALL">
                    All Accessible Facilities ({accessibleSelectOptions.length})
                  </option>
                ) : null}
                {accessibleSelectOptions.length === 0 ? (
                  <option value="ALL">No Assigned Facilities</option>
                ) : (
                  accessibleSelectOptions.map((fac) => (
                    <option key={fac.id} value={fac.id}>
                      {fac.code} — {fac.name}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <span className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]">
                Forecast Horizon
              </span>
              <div
                role="group"
                aria-label="Dashboard forecast horizon"
                className="inline-flex max-w-full flex-wrap items-center rounded-md border border-[#CBD5E1] bg-[#F8FAFC] p-0.5"
              >
                {([7, 14, 30] as const).map((days) => (
                  <button
                    key={days}
                    type="button"
                    aria-pressed={horizonDays === days}
                    onClick={() => handleHorizonChange(days)}
                    className={cn(
                      "mb-tabular rounded px-3 py-1 text-xs font-semibold transition-colors",
                      horizonDays === days
                        ? "bg-[#0F172A] text-white"
                        : "text-[#475569] hover:text-[#0F172A]",
                    )}
                  >
                    {days} days
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="dashboard-criticality-filter"
                className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]"
              >
                Medicine Criticality
              </label>
              <select
                id="dashboard-criticality-filter"
                name="dashboardCriticality"
                value={criticality}
                onChange={(e) =>
                  setCriticality(e.target.value as typeof criticality)
                }
                className="h-9 rounded-md border border-[#CBD5E1] bg-white px-2.5 text-sm text-[#0F172A] focus-visible:border-[#2563EB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
              >
                <option value="ALL">All Criticalities</option>
                <option value="CRITICAL">Critical Only</option>
                <option value="HIGH">High</option>
                <option value="NORMAL">Normal</option>
                <option value="LOW">Low</option>
              </select>
            </div>
          </div>

          {hasNonDefaultFilters ? (
            <Button variant="outline" size="sm" onClick={handleResetFilters}>
              <RotateCcw className="size-3.5" aria-hidden="true" />
              Reset Filters
            </Button>
          ) : null}
        </CardContent>
      </Card>

      {/* 6 Executive KPI Summary Cards */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        <KpiStatCard
          label="Total Facilities"
          value={kpis.totalFacilities}
          sublabel={globalScope ? "Active network nodes" : "In assigned scope"}
          tone="neutral"
          provenance="VERIFIED"
          icon={Building2}
          href="/facilities"
        />
        <KpiStatCard
          label="Total Medicines"
          value={kpis.totalMedicines}
          sublabel={`${kpis.trackedBatches} active ${kpis.trackedBatches === 1 ? "batch" : "batches"}`}
          tone="neutral"
          provenance="VERIFIED"
          icon={Pill}
        />
        <KpiStatCard
          label="Critical Shortages"
          value={kpis.criticalShortageCount}
          statusLabel={
            kpis.criticalShortageCount > 0
              ? `${kpis.criticalShortageCount} Imminent`
              : "No Critical Risk"
          }
          tone={kpis.criticalShortageCount > 0 ? "critical" : "healthy"}
          provenance="ESTIMATED"
          icon={ShieldAlert}
          href={
            snapshot.topCriticalHighlights[0]
              ? `/facilities/${snapshot.topCriticalHighlights[0].facilityId}?tab=shortages`
              : "/facilities?indicator=SHORTAGES"
          }
        />
        <KpiStatCard
          label="Expiry Risk"
          value={kpis.expiryRiskCount}
          unit={kpis.expiryRiskCount === 1 ? "batch" : "batches"}
          statusLabel={
            kpis.expiredBatchCount > 0
              ? `${kpis.expiredBatchCount} Expired · ≤30d`
              : kpis.expiryRiskCount > 0
                ? "FEFO Review ≤30d"
                : "Shelf Life Healthy"
          }
          tone={
            kpis.expiredBatchCount > 0
              ? "critical"
              : kpis.expiryRiskCount > 0
                ? "warning"
                : "healthy"
          }
          provenance="ESTIMATED"
          icon={CalendarClock}
          href="/facilities?indicator=EXPIRY_RISK"
        />
        <KpiStatCard
          label="Pending Transfers"
          value={kpis.pendingTransferCount}
          statusLabel={
            kpis.pendingTransferCount > 0
              ? `${kpis.awaitingApprovalTransferCount} Action · ${kpis.inTransitTransferCount} Transit`
              : "Queue Clear"
          }
          tone={kpis.pendingTransferCount > 0 ? "caution" : "healthy"}
          provenance="VERIFIED"
          icon={ArrowLeftRight}
          href={
            snapshot.activeTransfers[0]
              ? `/facilities/${snapshot.activeTransfers[0].transfer.recipientFacilityId}?tab=transfers`
              : "/facilities"
          }
        />
        <KpiStatCard
          label="Procurement Alerts"
          value={kpis.procurementAlertCount}
          statusLabel={
            kpis.procurementAlertCount > 0
              ? "Replenishment Needed"
              : "No Open Alerts"
          }
          tone={kpis.procurementAlertCount > 0 ? "warning" : "healthy"}
          provenance="ESTIMATED"
          icon={ShoppingCart}
        />
      </div>

      {/* Main Split Workspace: Facility Inventory Health + Procurement & Pending Transfers */}
      <div className="grid items-start gap-5 xl:grid-cols-12">
        {/* Facility Inventory Health Matrix */}
        <Card className="xl:col-span-7">
          <CardHeader className="flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>Facility Inventory Health</CardTitle>
              <CardDescription>
                Live stock health, shortage watch, and eligible donor surplus
                across {snapshot.facilityHealth.length} scoped facilit
                {snapshot.facilityHealth.length === 1 ? "y" : "ies"}
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Facility health filter tabs"
                className="inline-flex max-w-full flex-wrap rounded-md border border-[#CBD5E1] bg-[#F8FAFC] p-0.5 text-xs"
              >
                {(
                  [
                    { id: "ALL", label: "All" },
                    { id: "AT_RISK", label: "At Risk" },
                    { id: "SURPLUS", label: "Surplus" },
                    { id: "HEALTHY", label: "Healthy" },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    disabled={tab.id === "SURPLUS"}
                    title={
                      tab.id === "SURPLUS"
                        ? "Donor surplus unavailable in this summary"
                        : undefined
                    }
                    aria-pressed={healthTab === tab.id}
                    onClick={() => setHealthTab(tab.id)}
                    className={cn(
                      "rounded px-2 py-1 font-semibold whitespace-nowrap transition-colors",
                      healthTab === tab.id
                        ? "bg-[#0F172A] text-white"
                        : "text-[#475569] hover:text-[#0F172A]",
                    )}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <Button variant="outline" size="xs" asChild>
                <Link href="/facilities">View All</Link>
              </Button>
            </div>
          </CardHeader>

          <CardContent>
            {snapshot.facilityHealth.length === 0 ? (
              <EmptyState
                variant="default"
                title="No facilities in assigned scope"
                description="Your current user has no active facility memberships. Contact a Platform Admin to request facility scope."
              />
            ) : filteredHealthRows.length === 0 ? (
              <EmptyState
                variant="filtered"
                title="No facilities match this health filter"
                actionLabel="Show All Facilities"
                onAction={() => setHealthTab("ALL")}
              />
            ) : (
              <div className="divide-y divide-[#E2E8F0]">
                {filteredHealthRows.map((row) => (
                  <Link
                    key={row.facility.id}
                    href={`/facilities/${row.facility.id}`}
                    className="group flex flex-col gap-3 py-3 transition-colors hover:bg-[#F8FAFC] sm:flex-row sm:items-center sm:justify-between sm:px-2 sm:rounded-md"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="mb-mono text-xs font-bold text-[#1E40AF] group-hover:underline">
                          {row.facility.code}
                        </span>
                        <FacilityTypeBadge type={row.facility.type} compact />
                        {row.hasSufficientDemandData === false ? (
                          <span className="text-xs text-[#475569]">
                            Demand data limited
                          </span>
                        ) : (
                          <FacilityHealthBadge
                            status={row.healthStatus}
                            compact
                          />
                        )}
                        {row.hasColdChain ? (
                          <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[#075985]">
                            <Snowflake className="size-3" aria-hidden="true" />
                            2–8°C
                          </span>
                        ) : null}
                      </div>
                      <p className="truncate text-sm font-semibold text-[#0F172A]">
                        {row.facility.name}
                      </p>
                      <p className="text-xs text-[#64748B]">
                        {row.region} · {row.stockedMedicineCount} SKUs ·{" "}
                        {row.totalUsableUnits.toLocaleString()} usable units
                      </p>
                    </div>

                    <div className="flex shrink-0 flex-col items-start gap-1.5 sm:items-end">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <ShortageIndicatorBadge
                          criticalCount={row.criticalShortageCount}
                          highCount={row.highShortageCount}
                          compact
                        />
                        {row.surplusTotalUnits !== null &&
                        row.surplusTotalUnits > 0 && row.surplusSkuCount !== null ? (
                          <SurplusIndicatorBadge
                            surplusUnits={row.surplusTotalUnits}
                            surplusSkuCount={row.surplusSkuCount}
                            compact
                          />
                        ) : null}
                      </div>

                      <div className="flex items-center gap-2 text-xs">
                        <div className="h-1.5 w-24 overflow-hidden rounded-full bg-[#E2E8F0]">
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
                            style={{ width: "0%" }}
                          />
                        </div>
                        <span className="mb-tabular font-semibold text-[#0F172A]">
                          Unavailable
                        </span>
                        <ArrowUpRight
                          className="size-3.5 text-[#64748B] group-hover:text-[#1E40AF]"
                          aria-hidden="true"
                        />
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Right Column: Procurement Alerts + Pending Transfers */}
        <div className="min-w-0 space-y-5 xl:col-span-5">
          {/* Procurement Alerts */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle className="flex items-center gap-2">
                  <ShoppingCart
                    className="size-4 text-[#D97706]"
                    aria-hidden="true"
                  />
                  <span>Procurement Alerts</span>
                </CardTitle>
                <CardDescription>
                  Lead-time replenishment alerts & unconfirmed PO exclusions
                </CardDescription>
              </div>
              <ProvenanceBadge provenance="ESTIMATED" compact />
            </CardHeader>
            <CardContent>
              {snapshot.procurementAlerts.length === 0 ? (
                <EmptyState
                  variant="healthy"
                  title="No procurement alerts in scope"
                  description="Active redistribution options and current balances cover near-term lead times."
                />
              ) : (
                <div className="max-h-[420px] space-y-3 overflow-y-auto pr-1">
                  {snapshot.procurementAlerts.map((alert) => (
                  <div
                    key={alert.id}
                    className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Link
                          href={`/facilities/${alert.facilityId}?tab=shortages`}
                          className="mb-mono text-xs font-bold text-[#1E40AF] hover:underline"
                        >
                          {alert.facilityCode}
                        </Link>
                        <CriticalityBadge
                          criticality={alert.criticality}
                          compact
                        />
                      </div>
                      <span className="mb-tabular text-xs font-bold text-[#0F172A]">
                        Suggest: {alert.recommendation.suggestedOrderQuantity}{" "}
                        units
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-[#0F172A]">
                      {alert.medicineName}
                    </p>
                    <p className="text-xs text-[#475569]">{alert.summary}</p>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-[#64748B]">
                      <span className="mb-tabular">
                        Est.{" "}
                        {formatMinorCurrency(
                          alert.recommendation.estimatedCostMinor,
                          alert.recommendation.currency ?? "INR",
                        )}{" "}
                        (Simulated)
                      </span>
                      <Link
                        href={`/facilities/${alert.facilityId}?tab=shortages`}
                        className="font-semibold text-[#1E40AF] hover:underline"
                      >
                        Inspect Facility
                      </Link>
                    </div>
                  </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Pending Transfers Pipeline */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle className="flex items-center gap-2">
                  <ClipboardCheck
                    className="size-4 text-[#1E40AF]"
                    aria-hidden="true"
                  />
                  <span>Pending & Active Transfers</span>
                </CardTitle>
                <CardDescription>
                  Phase 0C.2 atomic reserve & transit pipeline
                </CardDescription>
              </div>
              <Link
                href="/transfers"
                prefetch={false}
                className="text-xs font-semibold text-[#1E40AF] hover:underline"
              >
                Pipeline →
              </Link>
            </CardHeader>
            <CardContent>
              {snapshot.activeTransfers.length === 0 ? (
                <EmptyState
                  variant="default"
                  title="No active transfers in scope"
                  description="No proposed, reserved, or in-transit transfers for the selected facility scope."
                />
              ) : (
                <div className="max-h-[340px] space-y-2.5 overflow-y-auto pr-1">
                  {snapshot.activeTransfers.map((row) => (
                  <div
                    key={row.transfer.id}
                    className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-[#E2E8F0] bg-white p-3 text-xs sm:flex-nowrap"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="mb-mono font-bold text-[#1E40AF]">
                          {row.transfer.code}
                        </span>
                        <TransferStatusBadge
                          status={row.transfer.status}
                          compact
                        />
                        <UrgencyTierBadge tier={row.priority} compact />
                      </div>
                      <p className="font-medium text-[#0F172A]">
                        {row.medicineName}
                      </p>
                      <p className="text-[#64748B]">
                        <Link
                          href={`/facilities/${row.transfer.donorFacilityId}?tab=transfers`}
                          className="mb-mono font-semibold text-[#334155] hover:text-[#1E40AF] hover:underline"
                        >
                          {row.donorFacilityCode}
                        </Link>{" "}
                        →{" "}
                        <Link
                          href={`/facilities/${row.transfer.recipientFacilityId}?tab=transfers`}
                          className="mb-mono font-semibold text-[#334155] hover:text-[#1E40AF] hover:underline"
                        >
                          {row.recipientFacilityCode}
                        </Link>
                      </p>
                    </div>
                    <div className="mb-tabular shrink-0 text-right">
                      <p className="font-bold text-[#0F172A]">
                        {row.transfer.approvedQuantity ??
                          row.transfer.proposedQuantity}{" "}
                        {row.unitOfMeasure.toLowerCase()}
                      </p>
                      <p className="text-[11px] text-[#64748B]">
                        {row.roadDistanceKm
                          ? `${row.roadDistanceKm} km`
                          : "Route"}
                      </p>
                    </div>
                  </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Analytics Row: Stockout Trend Chart + Expiry Distribution Chart */}
      <div className="grid gap-5 lg:grid-cols-2">
        <StockoutTrendChart
          points={snapshot.stockoutTrend}
          horizonDays={horizonDays}
        />
        <ExpiryDistributionChart buckets={snapshot.expiryDistribution} />
      </div>

      {/* Bottom Row: Recent Activity + Server-Verified Authorised Scope */}
      <div className="grid gap-5 xl:grid-cols-12">
        {/* Recent Activity */}
        <Card className="xl:col-span-8">
          <CardHeader className="flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Activity
                  className="size-4 text-[#1E40AF]"
                  aria-hidden="true"
                />
                <span>Recent Operational Activity</span>
              </CardTitle>
              <CardDescription>
                Scoped ledger events, forecast alerts, transfer transitions, and
                procurement milestones
              </CardDescription>
            </div>
            <div
              role="group"
              aria-label="Recent activity category filter"
              className="inline-flex flex-wrap rounded-md border border-[#CBD5E1] bg-[#F8FAFC] p-0.5 text-xs"
            >
              {(
                [
                  { id: "ALL", label: "All" },
                  { id: "ALERT", label: "Alerts" },
                  { id: "TRANSFER", label: "Transfers" },
                  { id: "INVENTORY", label: "Inventory" },
                  { id: "PROCUREMENT", label: "Procurement" },
                ] as const
              ).map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  aria-pressed={activityFilter === cat.id}
                  onClick={() => setActivityFilter(cat.id)}
                  className={cn(
                    "rounded px-2 py-1 font-semibold transition-colors",
                    activityFilter === cat.id
                      ? "bg-[#0F172A] text-white"
                      : "text-[#475569] hover:text-[#0F172A]",
                  )}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </CardHeader>

          <CardContent>
            {filteredActivity.length === 0 ? (
              <EmptyState
                variant={
                  snapshot.facilityHealth.length === 0 ? "default" : "filtered"
                }
                title={
                  snapshot.facilityHealth.length === 0
                    ? "Operational activity unavailable in this summary"
                    : "Operational activity unavailable in this summary"
                }
                actionLabel={
                  activityFilter !== "ALL" ? "Show All Activity" : undefined
                }
                onAction={
                  activityFilter !== "ALL"
                    ? () => setActivityFilter("ALL")
                    : undefined
                }
              />
            ) : (
              <div className="divide-y divide-[#E2E8F0]">
                {filteredActivity.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Link
                          href={`/facilities/${item.facilityId}`}
                          className="mb-mono text-xs font-bold text-[#1E40AF] hover:underline"
                        >
                          {item.facilityCode}
                        </Link>
                        {item.transferStatus ? (
                          <TransferStatusBadge
                            status={item.transferStatus}
                            compact
                          />
                        ) : item.urgency ? (
                          <UrgencyTierBadge tier={item.urgency} compact />
                        ) : (
                          <StatusBadge
                            tone={
                              item.category === "PROCUREMENT"
                                ? "warning"
                                : "neutral"
                            }
                            label={item.category}
                            icon={
                              item.category === "ALERT"
                                ? AlertTriangle
                                : CheckCircle2
                            }
                            compact
                          />
                        )}
                        <ProvenanceBadge provenance={item.provenance} compact />
                      </div>
                      <p className="text-sm font-semibold text-[#0F172A]">
                        {item.title}
                      </p>
                      <p className="text-xs text-[#475569]">{item.detail}</p>
                    </div>
                    <div className="shrink-0 text-left text-[11px] text-[#64748B] sm:text-right">
                      <p className="font-medium text-[#334155]">
                        {item.actorLabel}
                      </p>
                      <p className="mb-mono">{item.timestampLabel}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Server-Verified Authorised Session & Facility Scope (Preserves Phase 1 Contract) */}
        <Card className="xl:col-span-4">
          <CardHeader>
            <div>
              <h2
                id="facility-scope"
                className="text-[15px] leading-[22px] font-semibold text-[#0F172A]"
              >
                Authorised facility scope
              </h2>
              <CardDescription>
                Server-verified roles and active PostgreSQL facility memberships
              </CardDescription>
            </div>
            <ProvenanceBadge provenance="VERIFIED" compact />
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <p className="text-xs font-medium text-[#475569]">
                Signed in with {roles.join(", ")}.
              </p>
              <div className="flex flex-wrap gap-1.5">
                {roles.map((role) => (
                  <RoleBadge key={role} role={role} compact />
                ))}
              </div>
            </div>

            <section
              aria-labelledby="facility-scope"
              className="border-t border-[#E2E8F0] pt-3"
            >
              {globalScope ? (
                <p className="text-sm font-medium text-[#0F172A]">
                  All facilities (platform-wide access).
                </p>
              ) : assignedFacilities.length ? (
                <ul className="space-y-2 text-sm text-[#0F172A]">
                  {assignedFacilities.map((facility) => (
                    <li key={facility.id}>
                      <Link
                        href={`/facilities/${facility.id}`}
                        className="flex items-center justify-between rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 font-medium transition-colors hover:border-[#CBD5E1] hover:bg-[#EFF6FF]"
                      >
                        <span>
                          {facility.code} — {facility.name}
                        </span>
                        <ArrowUpRight
                          className="size-3.5 text-[#1E40AF]"
                          aria-hidden="true"
                        />
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm font-medium text-[#991B1B]">
                  No active facility memberships.
                </p>
              )}
            </section>
          </CardContent>
        </Card>
      </div>
    </PageContainer>
  );
}
