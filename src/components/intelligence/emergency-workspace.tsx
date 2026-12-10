"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Clock,
  FlaskConical,
  RefreshCw,
  Search,
  ShieldAlert,
  Siren,
  Snowflake,
  TrendingUp,
  Truck,
} from "lucide-react";
import { useShell } from "@/components/navigation/shell-context";
import { Button } from "@/components/shared/button";
import {
  AiAdvisoryCard,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  KpiStatCard,
} from "@/components/shared/card";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { ErrorBanner, ErrorState } from "@/components/shared/error-state";
import { PageContainer } from "@/components/shared/page-container";
import {
  KpiRowSkeleton,
  Skeleton,
  TableSkeleton,
} from "@/components/shared/skeletons";
import {
  ColdChainBadge,
  CriticalityBadge,
  DataQualityBadge,
  ProvenanceBadge,
  RouteSourceBadge,
  StatusBadge,
  UrgencyTierBadge,
} from "@/components/shared/status-badge";
import type {
  SemanticTone,
  ShellFacilitySummary,
  UrgencyTier,
} from "@/components/shared/types";
import { cn, formatMinorCurrency } from "@/components/shared/utils";
import {
  fetchEmergencyIntelligence,
  IntelligenceApiError,
  sortEmergencyAlertsDeterministically,
  triggerIntelligenceRecalculate,
} from "./api-client";
import type {
  ActorScopeContext,
  EmergencyAlertItem,
  EmergencyDonorPreview,
  EmergencyIntelligencePayload,
} from "./types";

export type DeadlineFeasibilityFilter = "ALL" | "ON_TIME" | "DEADLINE_BREACHED";

export interface EmergencyFilterState {
  priority: UrgencyTier | "ALL";
  feasibility: DeadlineFeasibilityFilter;
  facilityId: string | null;
  surgeOnly: boolean;
  coldChainOnly: boolean;
  simulatedOnly: boolean;
  searchQuery: string;
}

export function parseUrgencyTierParam(raw: string | null): UrgencyTier | "ALL" {
  if (
    raw === "CRITICAL_IMMINENT" ||
    raw === "HIGH" ||
    raw === "MODERATE" ||
    raw === "LOW"
  ) {
    return raw;
  }
  return "ALL";
}

export function getBestFeasibleDonor(
  alert: EmergencyAlertItem,
): EmergencyDonorPreview | null {
  return alert.donorCandidates.find((d) => d.feasible) ?? null;
}

export function hasDeadlineBreachedCandidate(
  alert: EmergencyAlertItem,
): boolean {
  const hasFeasible = alert.donorCandidates.some((d) => d.feasible);
  return (
    !hasFeasible ||
    alert.donorCandidates.some((d) => d.feasibility === "LATE")
  );
}

export function filterEmergencyAlerts(
  alerts: EmergencyAlertItem[],
  filters: EmergencyFilterState,
): EmergencyAlertItem[] {
  const query = filters.searchQuery.trim().toLowerCase();

  const filtered = alerts.filter((alert) => {
    if (filters.facilityId && alert.facilityId !== filters.facilityId) {
      return false;
    }

    if (filters.priority !== "ALL" && alert.urgencyTier !== filters.priority) {
      return false;
    }

    if (filters.feasibility === "ON_TIME") {
      if (!alert.donorCandidates.some((d) => d.feasible && d.feasibility === "ON_TIME")) {
        return false;
      }
    } else if (filters.feasibility === "DEADLINE_BREACHED") {
      if (!hasDeadlineBreachedCandidate(alert)) {
        return false;
      }
    }

    if (
      filters.surgeOnly &&
      (alert.demandSurgeRatio === null || alert.demandSurgeRatio < 1.5)
    ) {
      return false;
    }

    if (
      filters.coldChainOnly &&
      !alert.storageRequirements.some((r) => r.toUpperCase().includes("COLD"))
    ) {
      return false;
    }

    if (
      filters.simulatedOnly &&
      alert.urgencyClassificationSource !== "SIMULATED_FALLBACK" &&
      alert.criticalitySource !== "SIMULATED_FALLBACK" &&
      alert.uncertaintyFlags.length === 0
    ) {
      return false;
    }

    if (query) {
      const haystack = [
        alert.facilityCode,
        alert.facilityName,
        alert.canonicalCode,
        alert.medicineDisplayName,
        alert.recommendedResponse.headline,
        ...alert.reasonCodes,
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(query)) return false;
    }

    return true;
  });

  return sortEmergencyAlertsDeterministically(filtered);
}

export function hasActiveEmergencyFilters(
  filters: EmergencyFilterState,
): boolean {
  return (
    filters.priority !== "ALL" ||
    filters.feasibility !== "ALL" ||
    filters.surgeOnly ||
    filters.coldChainOnly ||
    filters.simulatedOnly ||
    filters.searchQuery.trim().length > 0
  );
}

function formatDeadlineMargin(marginMinutes: number | null): string {
  if (marginMinutes === null) return "Unknown";
  const sign = marginMinutes >= 0 ? "+" : "-";
  const abs = Math.abs(marginMinutes);
  const hours = Math.floor(abs / 60);
  const mins = abs % 60;
  if (hours === 0) return `${sign}${mins}m`;
  return `${sign}${hours}h ${mins}m`;
}

function formatIsoShort(iso: string | null): string {
  if (!iso) return "Not predicted";
  return iso.replace("T", " ").slice(0, 16) + " UTC";
}

function canActorInitiateFastTrackTransfer(
  scope: ActorScopeContext,
  recipientFacilityId: string,
  donorFacilityId?: string,
): boolean {
  if (scope.isAdmin) return true;
  const hasRole =
    scope.roles.includes("FACILITY_MANAGER") ||
    scope.roles.includes("INVENTORY_OFFICER");
  if (!hasRole) return false;
  return (
    scope.facilityIds.includes(recipientFacilityId) ||
    Boolean(donorFacilityId && scope.facilityIds.includes(donorFacilityId))
  );
}

export interface EmergencyWorkspaceProps {
  actorScope: ActorScopeContext;
  facilities: ShellFacilitySummary[];
  initialPayload?: EmergencyIntelligencePayload;
}

export function EmergencyWorkspace({
  actorScope,
  facilities,
  initialPayload,
}: EmergencyWorkspaceProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { activeFacilityId, setActiveFacilityId, withShellParams } = useShell();

  const [priorityFilter, setPriorityFilter] = React.useState<UrgencyTier | "ALL">(
    () => parseUrgencyTierParam(searchParams.get("priority")),
  );
  const [feasibilityFilter, setFeasibilityFilter] =
    React.useState<DeadlineFeasibilityFilter>("ALL");
  const [surgeOnly, setSurgeOnly] = React.useState(false);
  const [coldChainOnly, setColdChainOnly] = React.useState(false);
  const [simulatedOnly, setSimulatedOnly] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState(
    () => searchParams.get("q") ?? "",
  );

  const [payloadState, setPayloadState] = React.useState<{
    key: string | null;
    payload: EmergencyIntelligencePayload | null;
    error: IntelligenceApiError | null;
  }>(() => ({
    key: initialPayload ? `${priorityFilter}:${activeFacilityId ?? "all"}:0` : null,
    payload: initialPayload ?? null,
    error: null,
  }));
  const [refreshTick, setRefreshTick] = React.useState(0);
  const [selectedAlertId, setSelectedAlertId] = React.useState<string | null>(
    () => initialPayload?.alerts[0]?.id ?? null,
  );
  const [recalcNotice, setRecalcNotice] = React.useState<string | null>(null);
  const [recalculating, setRecalculating] = React.useState(false);

  const requestKey = `${priorityFilter}:${activeFacilityId ?? "all"}:${refreshTick}`;
  const isLoading = !initialPayload && payloadState.key !== requestKey;
  const payload = initialPayload ?? payloadState.payload;
  const loadError = initialPayload ? null : payloadState.error;

  React.useEffect(() => {
    if (initialPayload) return;
    let cancelled = false;

    fetchEmergencyIntelligence({
      scope: actorScope,
      allowMockFallback: false,
      facilityId: activeFacilityId,
      priority: priorityFilter,
    })
      .then((result) => {
        if (cancelled) return;
        setPayloadState({ key: requestKey, payload: result, error: null });
        setSelectedAlertId((prev) =>
          prev && result.alerts.some((a) => a.id === prev)
            ? prev
            : result.alerts[0]?.id ?? null,
        );
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        const normalized =
          error instanceof IntelligenceApiError
            ? error
            : new IntelligenceApiError(
                500,
                "INTERNAL_ERROR",
                error instanceof Error
                  ? error.message
                  : "Failed to load emergency intelligence.",
              );
        setPayloadState({ key: requestKey, payload: null, error: normalized });
      });

    return () => {
      cancelled = true;
    };
  }, [initialPayload, actorScope, activeFacilityId, priorityFilter, requestKey]);

  function reloadData() {
    setRefreshTick((prev) => prev + 1);
  }

  function updatePriorityFilter(next: UrgencyTier | "ALL") {
    setPriorityFilter(next);
    const params = new URLSearchParams(searchParams.toString());
    if (next === "ALL") params.delete("priority");
    else params.set("priority", next);
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  function resetLocalFilters() {
    setPriorityFilter("ALL");
    setFeasibilityFilter("ALL");
    setSurgeOnly(false);
    setColdChainOnly(false);
    setSimulatedOnly(false);
    setSearchQuery("");
    const params = new URLSearchParams(searchParams.toString());
    params.delete("priority");
    params.delete("q");
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  async function handleRecalculate() {
    setRecalculating(true);
    setRecalcNotice(null);
    try {
      const res = await triggerIntelligenceRecalculate({
        facilityIds: activeFacilityId ? [activeFacilityId] : undefined,
      });
      setRecalcNotice(res.message);
      reloadData();
    } catch (error) {
      setRecalcNotice(
        error instanceof Error ? error.message : "Recalculation request failed.",
      );
    } finally {
      setRecalculating(false);
    }
  }

  const filterState = React.useMemo<EmergencyFilterState>(
    () => ({
      priority: priorityFilter,
      feasibility: feasibilityFilter,
      facilityId: activeFacilityId,
      surgeOnly,
      coldChainOnly,
      simulatedOnly,
      searchQuery,
    }),
    [
      priorityFilter,
      feasibilityFilter,
      activeFacilityId,
      surgeOnly,
      coldChainOnly,
      simulatedOnly,
      searchQuery,
    ],
  );

  const allAlerts = React.useMemo(() => payload?.alerts ?? [], [payload]);
  const filteredAlerts = React.useMemo(
    () => filterEmergencyAlerts(allAlerts, filterState),
    [allAlerts, filterState],
  );

  const selectedAlert =
    filteredAlerts.find((a) => a.id === selectedAlertId) ??
    filteredAlerts[0] ??
    null;

  const tierCounts = React.useMemo(() => {
    return {
      CRITICAL_IMMINENT: allAlerts.filter(
        (a) => a.urgencyTier === "CRITICAL_IMMINENT",
      ).length,
      HIGH: allAlerts.filter((a) => a.urgencyTier === "HIGH").length,
      MODERATE: allAlerts.filter((a) => a.urgencyTier === "MODERATE").length,
      LOW: allAlerts.filter((a) => a.urgencyTier === "LOW").length,
      SURGES: allAlerts.filter(
        (a) => a.demandSurgeRatio !== null && a.demandSurgeRatio >= 1.5,
      ).length,
    };
  }, [allAlerts]);

  const canRecalc =
    actorScope.isAdmin || actorScope.roles.includes("FACILITY_MANAGER");
  const filtersActive = hasActiveEmergencyFilters(filterState);
  const isUnscopedEmpty =
    !actorScope.isAdmin && actorScope.facilityIds.length === 0;

  const columns: DataTableColumn<EmergencyAlertItem>[] = [
    {
      id: "urgency",
      header: "Urgency & Score",
      minWidthClass: "min-w-[200px]",
      renderCell: (row) => (
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <UrgencyTierBadge tier={row.urgencyTier} compact />
            <span className="mb-tabular rounded border border-[#CBD5E1] bg-[#F8FAFC] px-1.5 py-0.5 text-[11px] font-bold text-[#0F172A]">
              {row.urgencyScore.toFixed(2)}
            </span>
          </div>
          <p className="text-[11px] text-[#475569]">Score breakdown in triage details</p>
        </div>
      ),
    },
    {
      id: "alertItem",
      header: "Critical Shortage Alert",
      minWidthClass: "min-w-[220px]",
      renderCell: (row) => (
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <Link
              href={withShellParams(`/facilities/${row.facilityId}`)}
              onClick={(e) => e.stopPropagation()}
              className="mb-mono font-semibold text-[#0F766E] hover:underline"
            >
              {row.facilityCode}
            </Link>
            <CriticalityBadge criticality={row.medicineCriticality} compact />
            {row.storageRequirements.some((r) => r.includes("COLD")) ? (
              <ColdChainBadge requirement="COLD_CHAIN" compact />
            ) : null}
          </div>
          <p className="text-xs font-semibold text-[#0F172A]">
            {row.medicineDisplayName}
          </p>
          <p className="mb-tabular text-[11px] text-[#475569]">
            Usable <strong>{row.usableAvailableQuantity}</strong> / Safety{" "}
            {row.safetyStockQuantity} {row.unitOfMeasure} · Need{" "}
            <strong>{row.recipientNeedAtArrival ?? "Unavailable"}</strong>
          </p>
          {row.criticalitySource === "SIMULATED_FALLBACK" ||
          row.uncertaintyFlags.length > 0 ? (
            <ProvenanceBadge provenance="SIMULATED" compact />
          ) : null}
        </div>
      ),
    },
    {
      id: "stockoutEta",
      header: "Stockout ETA & Deadline",
      minWidthClass: "min-w-[180px]",
      renderCell: (row) => (
        <div className="space-y-1">
          <div className="flex items-center gap-1.5">
            <span className="mb-tabular font-semibold text-[#991B1B]">
              {row.daysOfSupply !== null
                ? `${row.daysOfSupply.toFixed(1)}d (${row.hoursToStockout ?? Math.round(row.daysOfSupply * 24)}h)`
                : "Not predicted"}
            </span>
            <DataQualityBadge quality={row.dataQuality} compact />
          </div>
          <p className="mb-tabular text-[11px] text-[#475569]">
            ETA: {formatIsoShort(row.stockoutEtaAt)}
          </p>
          <p className="mb-tabular text-[11px] text-[#9A3412]">
            Deadline: {formatIsoShort(row.deliveryDeadlineAt)}
          </p>
        </div>
      ),
    },
    {
      id: "surgeDisruption",
      header: "Surge & Disruption Risk",
      minWidthClass: "min-w-[180px]",
      renderCell: (row) => (
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-1">
            {row.demandSurgeRatio !== null ? (
              <StatusBadge
                tone={
                  row.demandSurgeRatio >= 2
                    ? "critical"
                    : row.demandSurgeRatio >= 1.5
                      ? "warning"
                      : "neutral"
                }
                label={`${row.demandSurgeRatio.toFixed(2)}x surge`}
                icon={TrendingUp}
                compact
              />
            ) : (
              <StatusBadge
                tone="caution"
                label="Surge Unknown"
                dashed
                compact
              />
            )}
          </div>
          <StatusBadge
            tone={
              row.serviceDisruptionRisk === "HIGH_DISRUPTION_RISK"
                ? "critical"
                : row.serviceDisruptionRisk === "MODERATE_DISRUPTION_RISK"
                  ? "warning"
                  : "neutral"
            }
            label={
              row.serviceDependencyScore !== null
                ? `Risk ${row.serviceDependencyScore.toFixed(2)} · Simulated`
                : "Simulated Risk"
            }
            dashed
            compact
          />
        </div>
      ),
    },
    {
      id: "response",
      header: "Recommended Response",
      minWidthClass: "min-w-[210px]",
      renderCell: (row) => {
        const bestDonor = getBestFeasibleDonor(row);
        return (
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[#0F172A]">
              {row.recommendedResponse.primaryLabel}
            </p>
            <p className="line-clamp-2 text-[11px] text-[#475569]">
              {bestDonor
                ? `${bestDonor.donorFacilityCode} · ETA ${bestDonor.etaMinutes}m (${formatDeadlineMargin(bestDonor.deadlineMarginMinutes)}) · ${formatMinorCurrency(bestDonor.estimatedCostMinor, bestDonor.currency)}`
                : row.recommendedResponse.headline}
            </p>
          </div>
        );
      },
    },
  ];

  const bestSelectedDonor = selectedAlert
    ? getBestFeasibleDonor(selectedAlert)
    : null;
  const canFastTrackSelected = selectedAlert
    ? canActorInitiateFastTrackTransfer(
        actorScope,
        selectedAlert.facilityId,
        bestSelectedDonor?.donorFacilityId,
      )
    : false;

  return (
    <PageContainer
      title="Emergency Intelligence & Triage"
      description="Deterministic shortage ranking combining stockout ETA, configured medicine criticality, demand surge, service disruption dependency, and hard delivery deadlines."
      provenance="ESTIMATED"
      badge={
        <StatusBadge
          tone="surplus"
          label="Simulated Classifications Explicit"
          icon={FlaskConical}
          dashed
        />
      }
      banner={
        <div className="space-y-2.5">
          {payload?.endpointStatusNote &&
          !(
            payload.dataSource === "api" &&
            /\b0\b.*unavailable/i.test(payload.endpointStatusNote)
          ) ? (
            <ErrorBanner
              tone="caution"
              title={payload.dataSource === "api" ? "Database-backed intelligence" : "Isolated Synthetic Fixture Mode"}
              message={payload.endpointStatusNote}
            />
          ) : null}
          <div
            role="note"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E2E8F0] bg-white px-4 py-2 text-xs text-[#475569]"
          >
            <span>
              <strong className="text-[#0F172A]">Operational Policy:</strong> Where clinically approved data is
              unavailable, MediBridge uses explicit{" "}
              <span className="mb-mono font-semibold text-[#0F766E]">SIMULATED</span> classifications
              and never predicts or invents clinical outcomes.
            </span>
            <ProvenanceBadge provenance="SIMULATED" compact />
          </div>
          {recalcNotice ? (
            <ErrorBanner
              tone="ai"
              title="Recalculation Status"
              message={recalcNotice}
            />
          ) : null}
        </div>
      }
      actions={
        <>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void handleRecalculate()}
            loading={recalculating}
            loadingText="Recalculating..."
            disabled={!canRecalc}
            title={
              canRecalc
                ? "Recalculate emergency priority scores"
                : "Restricted to Platform Admin or Facility Manager"
            }
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
            Recalculate
          </Button>
          <Button variant="default" size="sm" asChild>
            <Link href={withShellParams("/redistribution")}>
              Redistribution Centre
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Link>
          </Button>
        </>
      }
    >
      {/* Urgency Tier Summary Cards */}
      {isLoading ? (
        <KpiRowSkeleton count={4} />
      ) : (
        <section
          aria-label="Urgency tier summary counts"
          className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
        >
          {(
            [
              {
                tier: "CRITICAL_IMMINENT" as const,
                label: "Tier 1 · Imminent",
                count: tierCounts.CRITICAL_IMMINENT,
                tone: "critical" as SemanticTone,
                sub: "Stockout <= 2d or Critical/Surge <= 3d",
              },
              {
                tier: "HIGH" as const,
                label: "Tier 2 · High",
                count: tierCounts.HIGH,
                tone: "warning" as SemanticTone,
                sub: "Stockout horizon <= 5 days",
              },
              {
                tier: "MODERATE" as const,
                label: "Tier 3 · Moderate",
                count: tierCounts.MODERATE,
                tone: "caution" as SemanticTone,
                sub: "Stockout <= 10d or sparse fallback",
              },
            ] as const
          ).map((card) => {
            const active = priorityFilter === card.tier;
            return (
              <button
                key={card.tier}
                type="button"
                aria-pressed={active}
                onClick={() =>
                  updatePriorityFilter(active ? "ALL" : card.tier)
                }
                className={cn(
                  "text-left rounded-lg transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]",
                  active && "ring-2 ring-[#0F766E] ring-offset-2",
                )}
              >
                <KpiStatCard
                  label={card.label}
                  value={card.count}
                  unit={card.count === 1 ? "alert" : "alerts"}
                  tone={card.tone}
                  sublabel={card.sub}
                  provenance="ESTIMATED"
                  icon={Siren}
                />
              </button>
            );
          })}

          <button
            type="button"
            aria-pressed={surgeOnly}
            onClick={() => setSurgeOnly((prev) => !prev)}
            className={cn(
              "text-left rounded-lg transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]",
              surgeOnly && "ring-2 ring-[#0F766E] ring-offset-2",
            )}
          >
            <KpiStatCard
              label="Active Demand Surges"
              value={tierCounts.SURGES}
              unit=">= 1.5x"
              tone={tierCounts.SURGES > 0 ? "critical" : "healthy"}
              sublabel="Recent demand vs 90d baseline"
              provenance="ESTIMATED"
              icon={TrendingUp}
            />
          </button>
        </section>
      )}

      {/* Filter Bar */}
      <Card>
        <CardContent className="space-y-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Urgency Tier Pills */}
            <div
              role="group"
              aria-label="Filter by urgency classification"
              className="flex flex-wrap items-center gap-1.5"
            >
              {(
                [
                  { id: "ALL", label: "All Tiers" },
                  { id: "CRITICAL_IMMINENT", label: "Tier 1 · Imminent" },
                  { id: "HIGH", label: "Tier 2 · High" },
                  { id: "MODERATE", label: "Tier 3 · Moderate" },
                  { id: "LOW", label: "Tier 4 · Low" },
                ] as const
              ).map((opt) => {
                const active = priorityFilter === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => updatePriorityFilter(opt.id)}
                    className={cn(
                      "rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]",
                      active
                        ? "border-[#0F172A] bg-[#0F172A] text-white"
                        : "border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#F8FAFC]",
                    )}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {/* Facility + Feasibility + Search */}
            <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto">
              <label className="sr-only" htmlFor="emergency-facility-filter">
                Filter by facility
              </label>
              <select
                id="emergency-facility-filter"
                value={activeFacilityId ?? ""}
                onChange={(e) =>
                  setActiveFacilityId(e.target.value ? e.target.value : null)
                }
                className="h-9 w-full min-w-0 max-w-full rounded-md border border-[#CBD5E1] bg-white px-2.5 text-xs text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] sm:w-auto"
              >
                {actorScope.isAdmin || facilities.length > 1 ? (
                  <option value="">All Accessible Facilities</option>
                ) : null}
                {facilities.map((fac) => (
                  <option key={fac.id} value={fac.id}>
                    {fac.code} — {fac.name}
                  </option>
                ))}
              </select>

              <label className="sr-only" htmlFor="emergency-feasibility-filter">
                Filter by delivery deadline feasibility
              </label>
              <select
                id="emergency-feasibility-filter"
                value={feasibilityFilter}
                onChange={(e) =>
                  setFeasibilityFilter(e.target.value as DeadlineFeasibilityFilter)
                }
                className="h-9 w-full min-w-0 max-w-full rounded-md border border-[#CBD5E1] bg-white px-2.5 text-xs text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] sm:w-auto"
              >
                <option value="ALL">All Deadline States</option>
                <option value="ON_TIME">Feasible Donor Meets Deadline</option>
                <option value="DEADLINE_BREACHED">Has Late / Missing Donor</option>
              </select>

              <div className="relative w-full min-w-0 sm:w-56">
                <Search
                  className="pointer-events-none absolute top-2.5 left-2.5 size-3.5 text-[#64748B]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search facility, medicine, code..."
                  aria-label="Search emergency alerts"
                  className="h-9 w-full rounded-md border border-[#CBD5E1] bg-white pr-3 pl-8 text-xs text-[#0F172A] placeholder:text-[#64748B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#F1F5F9] pt-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-pressed={surgeOnly}
                onClick={() => setSurgeOnly((p) => !p)}
                className={cn(
                  "rounded-full border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]",
                  surgeOnly
                    ? "border-[#991B1B] bg-[#FEF2F2] text-[#991B1B]"
                    : "border-[#CBD5E1] bg-white text-[#475569] hover:bg-[#F8FAFC]",
                )}
              >
                Demand Surge (&gt;= 1.5x)
              </button>

              <button
                type="button"
                aria-pressed={coldChainOnly}
                onClick={() => setColdChainOnly((p) => !p)}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]",
                  coldChainOnly
                    ? "border-[#075985] bg-[#F0F9FF] text-[#075985]"
                    : "border-[#CBD5E1] bg-white text-[#475569] hover:bg-[#F8FAFC]",
                )}
              >
                <Snowflake className="size-3" aria-hidden="true" />
                Cold-Chain Only
              </button>

              <button
                type="button"
                aria-pressed={simulatedOnly}
                onClick={() => setSimulatedOnly((p) => !p)}
                className={cn(
                  "rounded-full border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]",
                  simulatedOnly
                    ? "border-[#0F766E] bg-[#F0FDFA] text-[#0F766E]"
                    : "border-[#CBD5E1] bg-white text-[#475569] hover:bg-[#F8FAFC]",
                )}
              >
                Simulated / Uncertain Only
              </button>
            </div>

            <div className="flex items-center gap-3 text-xs text-[#475569]">
              <span aria-live="polite" className="mb-tabular">
                Showing <strong>{filteredAlerts.length}</strong>{" "}
                {filteredAlerts.length === 1 ? "alert" : "alerts"} (tier-first order)
              </span>
              {filtersActive ? (
                <Button variant="ghost" size="xs" onClick={resetLocalFilters}>
                  Clear Filters
                </Button>
              ) : null}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Main Content */}
      {loadError ? (
        <ErrorState
          kind={
            loadError.status === 403
              ? "forbidden"
              : loadError.status === 404
                ? "not_found"
                : "error"
          }
          code={loadError.code}
          message={loadError.message}
          requestId={loadError.requestId}
          onRetry={reloadData}
          backHref="/dashboard"
        />
      ) : isUnscopedEmpty ? (
        <EmptyState
          variant="default"
          title="No active facility memberships"
          description="Your account currently has no active facility scope assigned. Contact an administrator to review FacilityMembership access."
        />
      ) : isLoading ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-7">
            <TableSkeleton rows={5} columns={5} />
          </div>
          <div className="lg:col-span-5">
            <Skeleton className="h-[520px] w-full" />
          </div>
        </div>
      ) : filteredAlerts.length === 0 ? (
        <EmptyState
          variant={filtersActive ? "filtered" : "healthy"}
          title={
            filtersActive
              ? "No emergency alerts match active filters"
              : "No active emergency shortages across monitored facilities"
          }
          description={
            filtersActive
              ? "Clear urgency tier, feasibility, or search filters to view all active operational alerts."
              : "All monitored medicines meet safety-stock and horizon cover targets. Run stress tests in the Scenario Simulator or inspect broader forecasts."
          }
          actionLabel={filtersActive ? "Clear Filters" : undefined}
          onAction={filtersActive ? resetLocalFilters : undefined}
          secondaryAction={
            !filtersActive ? (
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" asChild>
                  <Link href={withShellParams("/intelligence/stockouts")}>
                    Stockout Intelligence
                  </Link>
                </Button>
                <Button variant="outline" size="sm" asChild>
                  <Link href={withShellParams("/simulator")}>
                    Scenario Simulator
                  </Link>
                </Button>
              </div>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left 7-col Deterministic Emergency Queue */}
          <div className="min-w-0 lg:col-span-7">
            <DataTable
              data={filteredAlerts}
              clientPagination
              defaultPageSize={10}
              columns={columns}
              getRowId={(row) => row.id}
              caption="Priority-ranked emergency shortage queue ordered by urgency tier then weighted score"
              selectedRowId={selectedAlert?.id ?? null}
              onRowClick={(row) => setSelectedAlertId(row.id)}
              enableDensityToggle
              enableColumnToggle
              renderMobileCard={(row) => (
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <UrgencyTierBadge tier={row.urgencyTier} compact />
                        <span className="mb-tabular text-xs font-bold text-[#0F172A]">
                          Score {row.urgencyScore.toFixed(2)}
                        </span>
                      </div>
                      <p className="mt-1 text-sm font-semibold text-[#0F172A]">
                        {row.medicineDisplayName}
                      </p>
                      <p className="mb-mono text-xs text-[#0F766E]">
                        {row.facilityCode} · {row.facilityName}
                      </p>
                    </div>
                    <CriticalityBadge criticality={row.medicineCriticality} compact />
                  </div>



                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#991B1B]">
                      {row.daysOfSupply !== null
                        ? `${row.daysOfSupply.toFixed(1)}d to stockout`
                        : "ETA unknown"}
                    </span>
                    <span className="font-medium text-[#0F766E]">
                      Inspect Triage →
                    </span>
                  </div>
                </div>
              )}
            />
          </div>

          {/* Right 5-col Active Triage & Score Breakdown Inspector */}
          {selectedAlert ? (
            <aside
              aria-label="Selected emergency triage inspector"
              className="min-w-0 space-y-4 lg:col-span-5"
            >
              <Card>
                <CardHeader>
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <UrgencyTierBadge tier={selectedAlert.urgencyTier} />
                      <span className="mb-tabular rounded-md border border-[#CBD5E1] bg-[#F8FAFC] px-2 py-0.5 text-xs font-bold text-[#0F172A]">
                        Score {selectedAlert.urgencyScore.toFixed(2)}
                      </span>
                      <ProvenanceBadge
                        provenance={
                          selectedAlert.urgencyClassificationSource ===
                          "SIMULATED_FALLBACK"
                            ? "SIMULATED"
                            : "ESTIMATED"
                        }
                        compact
                      />
                    </div>
                    <CardTitle className="pt-1">
                      {selectedAlert.medicineDisplayName}
                    </CardTitle>
                    <CardDescription>
                      <Link
                        href={withShellParams(`/facilities/${selectedAlert.facilityId}`)}
                        className="mb-mono font-semibold text-[#0F766E] hover:underline"
                      >
                        {selectedAlert.facilityCode}
                      </Link>{" "}
                      — {selectedAlert.facilityName}
                    </CardDescription>
                  </div>
                </CardHeader>

                <CardContent className="space-y-4">
                  {/* Simulated Routing Alert inside Triage Card */}
                  {payload?.routingHealth === "SIMULATED_FALLBACK" ? (
                    <ErrorBanner
                      tone="warning"
                      title="Simulated Routing Fallback Active"
                      message="Road distances, travel durations, and INR transport costs are computed from deterministic simulated fixtures. Verify delivery margins before dispatch."
                    />
                  ) : null}

                  {/* Core Emergency Dimensions Grid */}
                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2]/60 p-2.5">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.04em] text-[#991B1B]">
                        Stockout ETA
                      </p>
                      <p className="mb-tabular mt-1 text-sm font-bold text-[#0F172A]">
                        {selectedAlert.daysOfSupply !== null
                          ? `${selectedAlert.daysOfSupply.toFixed(1)} days (${selectedAlert.hoursToStockout}h)`
                          : "Unknown (ADU ≤ 0)"}
                      </p>
                      <p className="mb-tabular text-[11px] text-[#475569]">
                        {formatIsoShort(selectedAlert.stockoutEtaAt)}
                      </p>
                    </div>

                    <div className="rounded-md border border-[#FED7AA] bg-[#FFF7ED]/60 p-2.5">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.04em] text-[#9A3412]">
                        Hard Delivery Deadline
                      </p>
                      <p className="mb-tabular mt-1 text-sm font-bold text-[#0F172A]">
                        {formatIsoShort(selectedAlert.deliveryDeadlineAt)}
                      </p>
                      <p className="mb-tabular text-[11px] text-[#475569]">
                        Safety buffer: {selectedAlert.deliverySafetyBufferMinutes} min
                      </p>
                    </div>

                    <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.04em] text-[#475569]">
                        Medicine Criticality
                      </p>
                      <div className="mt-1 flex items-center gap-1.5">
                        <CriticalityBadge
                          criticality={selectedAlert.medicineCriticality}
                          compact
                        />
                      </div>
                      <p className="mt-1 text-[10px] text-[#64748B]">
                        {selectedAlert.criticalityClassificationLabel}
                      </p>
                    </div>

                    <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.04em] text-[#475569]">
                        Demand Surge & Service Risk
                      </p>
                      <p className="mb-tabular mt-1 text-sm font-bold text-[#0F172A]">
                        {selectedAlert.demandSurgeRatio !== null
                          ? `${selectedAlert.demandSurgeRatio.toFixed(2)}x surge`
                          : "Surge unknown"}
                      </p>
                      <p className="text-[10px] text-[#64748B]">
                        {selectedAlert.serviceDisruptionLabel}
                      </p>
                    </div>
                  </div>

                  {/* Actual Contributing Factors Breakdown */}
                  <section
                    aria-label="Urgency score contributing factors"
                    className="space-y-2.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.04em] text-[#0F172A]">
                        <Activity className="size-3.5 text-[#0F766E]" aria-hidden="true" />
                        Urgency Score Contributing Factors
                      </h3>
                      <span className="mb-tabular text-xs font-bold text-[#0F766E]">
                        Weighted Sum = {selectedAlert.urgencyScore.toFixed(2)}
                      </span>
                    </div>

                    <p className="text-[11px] text-[#475569]">
                      Tier classification sorts lexicographically (Tier 1–4) first;
                      the clamped weighted score below breaks ties within a tier.
                    </p>

                    <div className="space-y-2.5">
                      {selectedAlert.scoreFactors.map((factor) => (
                        <div
                          key={factor.key}
                          className="rounded-md border border-[#E2E8F0] bg-white p-2.5 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <span className="font-semibold text-[#0F172A]">
                              {factor.label}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <ProvenanceBadge provenance={factor.provenance} compact />
                              <span className="mb-tabular font-bold text-[#0F766E]">
                                +{factor.weightedContribution.toFixed(3)}
                              </span>
                            </div>
                          </div>

                          <div className="mt-1.5 flex items-center gap-2">
                            <div
                              className="h-2 flex-1 overflow-hidden rounded-full bg-[#E2E8F0]"
                              aria-hidden="true"
                            >
                              <div
                                className={cn(
                                  "h-full rounded-full",
                                  factor.dataStatus === "MISSING" ||
                                    factor.dataStatus === "SIMULATED_FALLBACK"
                                    ? "bg-[#0284C7]"
                                    : "bg-[#0F766E]",
                                )}
                                style={{
                                  width: `${Math.min(100, Math.round(factor.normalizedValue * 100))}%`,
                                }}
                              />
                            </div>
                            <span className="mb-tabular text-[11px] text-[#475569]">
                              norm {factor.normalizedValue.toFixed(2)} × w{" "}
                              {factor.weight.toFixed(2)}
                            </span>
                          </div>

                          <p className="mt-1 text-[11px] font-medium text-[#334155]">
                            Input: {factor.rawValueDisplay}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[#64748B]">
                            {factor.explanation}
                          </p>
                        </div>
                      ))}
                    </div>

                    {selectedAlert.uncertaintyFlags.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        {selectedAlert.uncertaintyFlags.map((flag) => (
                          <StatusBadge
                            key={flag}
                            className="max-w-full [&>span]:whitespace-normal [&>span]:break-all"
                            tone="caution"
                            label={flag}
                            icon={AlertTriangle}
                            dashed
                            compact
                          />
                        ))}
                      </div>
                    ) : null}
                  </section>

                  {/* Delivery Deadline vs Donor ETA Timeline */}
                  <section
                    aria-label="Donor feasibility and delivery deadline comparison"
                    className="space-y-2.5"
                  >
                    <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.04em] text-[#0F172A]">
                      <Clock className="size-3.5 text-[#0F766E]" aria-hidden="true" />
                      Candidate Donors vs. Hard Deadline
                    </h3>

                    {selectedAlert.donorCandidates.length === 0 ? (
                      <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[#991B1B]">
                        No candidate donors available. Escalate to external
                        procurement.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {selectedAlert.donorCandidates.map((donor) => (
                          <div
                            key={donor.donorFacilityId}
                            className={cn(
                              "rounded-md border p-3 text-xs",
                              donor.feasible
                                ? "border-[#BBF7D0] bg-[#F0FDF4]/60"
                                : "border-[#FECACA] bg-[#FEF2F2]/60",
                            )}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5">
                                <Truck className="size-3.5 text-[#0F172A]" aria-hidden="true" />
                                <span className="mb-mono font-semibold text-[#0F172A]">
                                  {donor.donorFacilityCode}
                                </span>
                                <span className="text-[#475569]">
                                  {donor.donorFacilityName}
                                </span>
                              </div>
                              <StatusBadge
                                tone={
                                  donor.feasible && donor.feasibility === "ON_TIME"
                                    ? "healthy"
                                    : "critical"
                                }
                                label={
                                  donor.feasible
                                    ? `${donor.feasibility} (${formatDeadlineMargin(donor.deadlineMarginMinutes)})`
                                    : donor.rejectionCodes[0] ?? "INFEASIBLE"
                                }
                                compact
                              />
                            </div>

                            <div className="mt-2 grid grid-cols-3 gap-2 text-[11px]">
                              <div>
                                <span className="text-[#64748B]">Transferable</span>
                                <p className="mb-tabular font-semibold text-[#0F172A]">
                                  {donor.transferableQuantity}{" "}
                                  {selectedAlert.unitOfMeasure}
                                </p>
                              </div>
                              <div>
                                <span className="text-[#64748B]">Road / ETA</span>
                                <p className="mb-tabular font-semibold text-[#0F172A]">
                                  {donor.roadDistanceKm ?? "—"} km ·{" "}
                                  {donor.etaMinutes ?? "—"}m
                                </p>
                              </div>
                              <div>
                                <span className="text-[#64748B]">Sim. Cost (INR)</span>
                                <p className="mb-tabular font-semibold text-[#0F172A]">
                                  {formatMinorCurrency(
                                    donor.estimatedCostMinor,
                                    donor.currency,
                                  )}
                                </p>
                              </div>
                            </div>

                            <div className="mt-1.5 flex items-center justify-between gap-2">
                              <span className="mb-tabular text-[10px] text-[#64748B]">
                                Straight-line: {donor.straightLineDistanceKm ?? "—"} km
                              </span>
                              <RouteSourceBadge source={donor.routeSource} compact />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  {/* Recommended Response Action Bar */}
                  <section
                    aria-label="Recommended operational response"
                    className="space-y-2.5 rounded-lg border border-[#CBD5E1] bg-white p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]">
                        Recommended Response
                      </span>
                      <StatusBadge
                        tone={
                          selectedAlert.recommendedResponse.actionType ===
                          "ESCALATE_EXTERNAL_PROCUREMENT"
                            ? "critical"
                            : selectedAlert.recommendedResponse.actionType ===
                                "HUMAN_REVIEW_REQUIRED"
                              ? "caution"
                              : "surplus"
                        }
                        label={selectedAlert.recommendedResponse.actionType.replaceAll(
                          "_",
                          " ",
                        )}
                        compact
                      />
                    </div>
                    <p className="text-xs font-semibold text-[#0F172A]">
                      {selectedAlert.recommendedResponse.headline}
                    </p>
                    <p className="text-xs text-[#475569]">
                      {selectedAlert.recommendedResponse.detail}
                    </p>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {canFastTrackSelected ? (
                        <Button size="sm" asChild>
                          <Link
                            href={withShellParams(
                              selectedAlert.recommendedResponse.primaryHref,
                            )}
                          >
                            <ShieldAlert className="size-3.5" aria-hidden="true" />
                            {selectedAlert.recommendedResponse.primaryLabel}
                          </Link>
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          disabled
                          title="Transfer initiation requires PLATFORM_ADMIN, FACILITY_MANAGER, or INVENTORY_OFFICER scoped to facility."
                        >
                          {selectedAlert.recommendedResponse.primaryLabel}
                        </Button>
                      )}

                      {selectedAlert.recommendedResponse.secondaryHref ? (
                        <Button variant="outline" size="sm" asChild>
                          <Link
                            href={withShellParams(
                              selectedAlert.recommendedResponse.secondaryHref,
                            )}
                          >
                            {selectedAlert.recommendedResponse.secondaryLabel ??
                              "Compare Options"}
                          </Link>
                        </Button>
                      ) : null}
                    </div>
                  </section>

                  {/* Read-only Grounded Advisory Card */}
                  <AiAdvisoryCard
                    title="Triage Explanation (Read-Only)"
                    subtitle="Grounded strictly in deterministic score factors and donor feasibility"
                    disclaimer={selectedAlert.clinicalDisclaimer}
                  >
                    <p className="text-xs">
                      <strong>{selectedAlert.facilityCode}</strong> holds{" "}
                      <strong>
                        {selectedAlert.usableAvailableQuantity}{" "}
                        {selectedAlert.unitOfMeasure}
                      </strong>{" "}
                      of {selectedAlert.medicineDisplayName} (confirmed inbound:{" "}
                      {selectedAlert.confirmedInboundQuantity}; open proposed:{" "}
                      {selectedAlert.openProposedQuantity}). Top factor:{" "}
                      <strong>{selectedAlert.scoreFactors[0]?.label}</strong> (
                      +{selectedAlert.scoreFactors[0]?.weightedContribution.toFixed(3)}
                      ).
                    </p>
                  </AiAdvisoryCard>
                </CardContent>
                <CardFooter>
                  <span>
                    As of: <span className="mb-mono">{payload?.asOf ?? actorScope.scenarioAsOf}</span>
                  </span>
                  <span className="mb-mono min-w-0 break-all">
                    {selectedAlert.reasonCodes.slice(0, 2).join(" · ")}
                  </span>
                </CardFooter>
              </Card>
            </aside>
          ) : null}
        </div>
      )}
    </PageContainer>
  );
}
