"use client";

import * as React from "react";
import { useFacilityLink } from "@/components/shared/use-facility-link";
import Link from "next/link";
import {
  ArrowRight,
  Banknote,
  Boxes,
  Clock,
  ExternalLink,
  PackageCheck,
  RefreshCw,
  Search,
  Siren,
  Snowflake,
  X,
} from "lucide-react";
import { ShellSyncBridge, type ShellBridgeState } from "@/components/facilities/shell-sync-bridge";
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
import { ErrorBanner, ErrorState } from "@/components/shared/error-state";
import { PageContainer } from "@/components/shared/page-container";
import { KpiRowSkeleton, Skeleton } from "@/components/shared/skeletons";
import {
  ColdChainBadge,
  ProvenanceBadge,
  StatusBadge,
  UrgencyTierBadge,
} from "@/components/shared/status-badge";
import type { ShellFacilitySummary, UrgencyTier } from "@/components/shared/types";
import { cn, formatMinorCurrency } from "@/components/shared/utils";
import { toClientErrorState } from "@/lib/api-response";
import {
  fetchRedistributionRecommendations,
  filterRecommendations,
  formatMinutesDuration,
  formatUtcTimestamp,
  getRecommendedCandidate,
  hasActiveRedistributionFilters,
} from "./api-client";
import { RecommendationInspector } from "./recommendation-inspector";
import {
  FeasibilityStatusBadge,
  RecommendationStatusBadge,
} from "./redistribution-badges";
import type {
  FeasibilityFilterMode,
  RecommendationReviewStatus,
  RedistributionActorScope,
  RedistributionFilterState,
  RedistributionListPayload,
  RedistributionRecommendationRecord,
} from "./types";

export interface RedistributionCentreClientProps {
  actorScope: RedistributionActorScope;
  facilities: ShellFacilitySummary[];
  initialPayload?: RedistributionListPayload;
  initialFilters?: Partial<RedistributionFilterState>;
  initialSelectedId?: string | null;
}

export function RedistributionCentreClient({
  actorScope,
  facilities,
  initialPayload,
  initialFilters,
  initialSelectedId = null,
}: RedistributionCentreClientProps) {
  const [shellFacilityId, setShellFacilityId] = React.useState<string | null>(
    initialFilters?.facilityId ?? null,
  );
  const [recipientFacilityId, setRecipientFacilityId] = React.useState<string | null>(
    initialFilters?.recipientFacilityId ?? null,
  );
  const [medicineId, setMedicineId] = React.useState<string | null>(
    initialFilters?.medicineId ?? null,
  );
  const [donorBatchId, setDonorBatchId] = React.useState<string | null>(
    initialFilters?.donorBatchId ?? null,
  );
  const [priority, setPriority] = React.useState<UrgencyTier | "ALL">(
    initialFilters?.priority ?? "ALL",
  );
  const [feasibility, setFeasibility] = React.useState<FeasibilityFilterMode>(
    initialFilters?.feasibility ?? "ALL",
  );
  const [statusFilter, setStatusFilter] = React.useState<
    RecommendationReviewStatus | "ALL"
  >(initialFilters?.status ?? "ALL");
  const [coldChainOnly, setColdChainOnly] = React.useState<boolean>(
    initialFilters?.coldChainOnly ?? false,
  );
  const [searchQuery, setSearchQuery] = React.useState<string>(
    initialFilters?.searchQuery ?? "",
  );

  const [refreshTick, setRefreshTick] = React.useState(0);
  const requestKey = `${shellFacilityId ?? "all"}:${refreshTick}`;

  const [payloadState, setPayloadState] = React.useState<{
    key: string;
    payload: RedistributionListPayload;
    error: {
      kind: "error" | "forbidden";
      code: string;
      message: string;
      requestId?: string;
    } | null;
  }>(() => ({
    key: initialPayload ? requestKey : "__initial__",
    payload:
      initialPayload ??
      { asOf: actorScope.scenarioAsOf, currency: "INR", routingHealth: "UNAVAILABLE", recommendations: [], dataSource: "api" },
    error: null,
  }));

  const payload = payloadState.payload;
  const loading = !initialPayload && payloadState.key !== requestKey;
  const loadError = payloadState.error;

  const [selectedId, setSelectedId] = React.useState<string | null>(
    initialSelectedId,
  );
  const [showAllQueue, setShowAllQueue] = React.useState(false);

  const handleShellSync = React.useCallback(
    (shell: ShellBridgeState) => {
      if (shell.activeFacilityId !== shellFacilityId) {
        setShellFacilityId(shell.activeFacilityId);
      }
    },
    [shellFacilityId],
  );

  const withShellParams = useFacilityLink(shellFacilityId);

  React.useEffect(() => {
    if (initialPayload) return;
    let cancelled = false;

    fetchRedistributionRecommendations({
      scope: actorScope,
      facilityId: shellFacilityId,
    })
      .then((res) => {
        if (cancelled) return;
        setPayloadState((prev) => {
          const merged =
            res.dataSource === "mock_preview" &&
            prev.payload.dataSource === "mock_preview"
              ? {
                  ...res,
                  recommendations: res.recommendations.map((nextRec) => {
                    const existing = prev.payload.recommendations.find(
                      (r) => r.recommendation.id === nextRec.recommendation.id,
                    );
                    return existing && existing.status !== "OPEN"
                      ? existing
                      : nextRec;
                  }),
                }
              : res;
          return { key: requestKey, payload: merged, error: null };
        });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setPayloadState((prev) => ({
          ...prev,
          key: requestKey,
          error: toClientErrorState(
            error,
            "Unable to load redistribution recommendations.",
          ),
        }));
      });

    return () => {
      cancelled = true;
    };
  }, [actorScope, initialPayload, requestKey, shellFacilityId]);

  const reloadRecommendations = React.useCallback(() => {
    setRefreshTick((t) => t + 1);
  }, []);

  const filters: RedistributionFilterState = React.useMemo(
    () => ({
      facilityId: shellFacilityId,
      recipientFacilityId,
      medicineId,
      donorBatchId,
      priority,
      feasibility,
      status: statusFilter,
      coldChainOnly,
      searchQuery,
    }),
    [
      shellFacilityId,
      recipientFacilityId,
      medicineId,
      donorBatchId,
      priority,
      feasibility,
      statusFilter,
      coldChainOnly,
      searchQuery,
    ],
  );

  const filteredRecords = React.useMemo(
    () => filterRecommendations(payload.recommendations, filters),
    [payload.recommendations, filters],
  );

  const activeRecord = React.useMemo(() => {
    if (filteredRecords.length === 0) return null;
    if (selectedId) {
      const match = filteredRecords.find(
        (r) => r.recommendation.id === selectedId,
      );
      if (match) return match;
    }
    return filteredRecords[0];
  }, [filteredRecords, selectedId]);

  const visibleQueueRecords = React.useMemo(() => {
    if (showAllQueue || filteredRecords.length <= 8) return filteredRecords;
    const topEight = filteredRecords.slice(0, 8);
    if (
      activeRecord &&
      !topEight.some((r) => r.recommendation.id === activeRecord.recommendation.id)
    ) {
      return [...topEight.slice(0, 7), activeRecord];
    }
    return topEight;
  }, [filteredRecords, showAllQueue, activeRecord]);

  function handleRecordUpdated(updated: RedistributionRecommendationRecord) {
    setPayloadState((prev) => ({
      ...prev,
      payload: {
        ...prev.payload,
        recommendations: prev.payload.recommendations.map((item) =>
          item.recommendation.id === updated.recommendation.id ? updated : item,
        ),
      },
    }));
  }

  function resetLocalFilters() {
    setRecipientFacilityId(null);
    setMedicineId(null);
    setDonorBatchId(null);
    setPriority("ALL");
    setFeasibility("ALL");
    setStatusFilter("ALL");
    setColdChainOnly(false);
    setSearchQuery("");
  }

  // KPI Metrics (Strictly summarizing backend recommendation fields, zero client ranking)
  const kpis = React.useMemo(() => {
    const criticalCount = filteredRecords.filter(
      (r) => r.recommendation.priority === "CRITICAL_IMMINENT",
    ).length;

    let totalTransferableUnits = 0;
    let totalExpiryRescueUnits = 0;
    let totalSimulatedCostMinor = 0;

    for (const rec of filteredRecords) {
      const top = getRecommendedCandidate(rec.recommendation);
      if (top) {
        totalTransferableUnits += top.transferableQuantity;
        totalSimulatedCostMinor += top.cost.totalCostMinor ?? 0;
        const details = rec.candidateDetails[top.donorFacility.id];
        totalExpiryRescueUnits += details?.expiryRescueUnits ?? 0;
      }
    }

    return {
      queueCount: filteredRecords.length,
      criticalCount,
      totalTransferableUnits,
      totalExpiryRescueUnits,
      totalSimulatedCostMinor,
    };
  }, [filteredRecords]);

  const anyFilterActive = hasActiveRedistributionFilters(filters);

  return (
    <PageContainer
      title="Redistribution Centre"
      description="Inspect backend-ranked donor-recipient recommendations, evaluate expiry and deadline feasibility, adjust safe transfer quantities, and submit proposals for human approval."
      provenance={payload.dataSource === "api" ? "ESTIMATED" : "SIMULATED"}
      badge={
        <StatusBadge
          tone={
            payload.routingHealth === "OSRM_LIVE"
              ? "healthy"
              : payload.routingHealth === "UNAVAILABLE"
                ? "critical"
                : "surplus"
          }
          label={
            payload.routingHealth === "OSRM_LIVE"
              ? "OSRM Routing"
              : payload.routingHealth === "UNAVAILABLE"
                ? "Routing Unavailable"
                : "Simulated Routes"
          }
          dashed={payload.routingHealth === "SIMULATED_FALLBACK"}
          compact
        />
      }
      actions={
        <>
          <Button
            variant="outline"
            size="sm"
            loading={loading}
            loadingText="Refreshing..."
            onClick={reloadRecommendations}
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
            Reload Queue
          </Button>
          <Button variant="outline" size="sm" asChild>
            <Link href={withShellParams("/procurement")} prefetch={false}>
              Procurement Centre
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Link>
          </Button>
        </>
      }
      banner={
        payload.dataSource === "mock_preview" ? (
          <ErrorBanner
            tone="caution"
            title="Mock Recommendation Preview Active (Tasks 3A–3D Parallel Integration)"
            message={
              payload.endpointStatusNote ??
              "Displaying isolated typed RecommendationDTO synthetic fixtures matching Phase 0 contracts while backend logistics endpoints are developed."
            }
          />
        ) : undefined
      }
    >
      <ShellSyncBridge
        breadcrumbKey="/redistribution"
        breadcrumbLabel="Redistribution Centre"
        onSync={handleShellSync}
      />

      {/* KPI Summary Strip */}
      {loading && payload.recommendations.length === 0 ? (
        <KpiRowSkeleton count={4} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiStatCard
            label="Critical Recipient Queue"
            value={kpis.queueCount}
            sublabel={`${kpis.criticalCount} Tier 1 imminent`}
            tone={kpis.criticalCount > 0 ? "critical" : "healthy"}
            statusLabel={
              kpis.criticalCount > 0
                ? `${kpis.criticalCount} Tier 1 Critical`
                : "No Imminent"
            }
            provenance="ESTIMATED"
            icon={Siren}
          />
          <KpiStatCard
            label="Feasible Matched Units"
            value={kpis.totalTransferableUnits.toLocaleString("en-US")}
            unit="units"
            sublabel="Sum of #1 recommended donor capacities"
            tone="surplus"
            provenance="ESTIMATED"
            icon={Boxes}
          />
          <KpiStatCard
            label="Expiring Units Rescuable"
            value={kpis.totalExpiryRescueUnits.toLocaleString("en-US")}
            unit="units"
            sublabel="FEFO shelf-life eligible matches"
            tone="healthy"
            provenance="ESTIMATED"
            icon={PackageCheck}
          />
          <KpiStatCard
            label="Simulated Transport Spend"
            value={formatMinorCurrency(
              kpis.totalSimulatedCostMinor,
              payload.currency,
            )}
            sublabel="Across #1 recommended corridors"
            tone="warning"
            provenance="SIMULATED"
            icon={Banknote}
          />
        </div>
      )}

      {/* Filter Toolbar */}
      <Card>
        <CardContent className="space-y-3 p-4">
          <div className="grid gap-3 md:grid-cols-12">
            <div className="relative md:col-span-4">
              <Search
                className="pointer-events-none absolute top-2.5 left-3 size-4 text-[#64748B]"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Search recommendations by medicine, facility, code, or reason"
                placeholder="Search medicine, facility, code, or reason..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-9 w-full rounded-md border border-[#CBD5E1] bg-white pr-3 pl-9 text-xs text-[#0F172A] placeholder:text-[#64748B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
              />
            </div>

            <div className="md:col-span-2">
              <select
                aria-label="Filter by emergency priority tier"
                value={priority}
                onChange={(e) =>
                  setPriority(e.target.value as UrgencyTier | "ALL")
                }
                className="h-9 w-full rounded-md border border-[#CBD5E1] bg-white px-2.5 text-xs text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
              >
                <option value="ALL">All Priorities</option>
                <option value="CRITICAL_IMMINENT">Tier 1 · Imminent</option>
                <option value="HIGH">Tier 2 · High</option>
                <option value="MODERATE">Tier 3 · Moderate</option>
                <option value="LOW">Tier 4 · Low</option>
              </select>
            </div>

            <div className="md:col-span-3">
              <select
                aria-label="Filter by donor feasibility"
                value={feasibility}
                onChange={(e) =>
                  setFeasibility(e.target.value as FeasibilityFilterMode)
                }
                className="h-9 w-full rounded-md border border-[#CBD5E1] bg-white px-2.5 text-xs text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
              >
                <option value="ALL">All Feasibility States</option>
                <option value="FEASIBLE_ONLY">Feasible Donor Available</option>
                <option value="ESCALATION_OR_CONSTRAINED">
                  Constrained / Rejected Donors
                </option>
              </select>
            </div>

            <div className="md:col-span-3">
              <select
                aria-label="Filter by review workflow status"
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(
                    e.target.value as RecommendationReviewStatus | "ALL",
                  )
                }
                className="h-9 w-full rounded-md border border-[#CBD5E1] bg-white px-2.5 text-xs text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
              >
                <option value="ALL">All Review Statuses</option>
                <option value="OPEN">Open Recommendation</option>
                <option value="SUBMITTED_FOR_APPROVAL">
                  Submitted for Approval
                </option>
                <option value="REJECTED">Rejected</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant={coldChainOnly ? "default" : "outline"}
                size="xs"
                onClick={() => setColdChainOnly((prev) => !prev)}
                aria-pressed={coldChainOnly}
              >
                <Snowflake className="size-3.5" aria-hidden="true" />
                2–8°C Cold-Chain Only
              </Button>

              {recipientFacilityId ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-[#BAE6FD] bg-[#F0F9FF] px-2.5 py-0.5 text-[11px] font-medium text-[#075985]">
                  Recipient filtered
                  <button
                    type="button"
                    aria-label="Clear recipient filter"
                    onClick={() => setRecipientFacilityId(null)}
                    className="rounded-full hover:bg-[#BAE6FD]/60"
                  >
                    <X className="size-3" aria-hidden="true" />
                  </button>
                </span>
              ) : null}

              {medicineId ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-[#BAE6FD] bg-[#F0F9FF] px-2.5 py-0.5 text-[11px] font-medium text-[#075985]">
                  Medicine filtered
                  <button
                    type="button"
                    aria-label="Clear medicine filter"
                    onClick={() => setMedicineId(null)}
                    className="rounded-full hover:bg-[#BAE6FD]/60"
                  >
                    <X className="size-3" aria-hidden="true" />
                  </button>
                </span>
              ) : null}

              {donorBatchId ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-[#BAE6FD] bg-[#F0F9FF] px-2.5 py-0.5 text-[11px] font-medium text-[#075985]">
                  Batch filtered
                  <button
                    type="button"
                    aria-label="Clear batch filter"
                    onClick={() => setDonorBatchId(null)}
                    className="rounded-full hover:bg-[#BAE6FD]/60"
                  >
                    <X className="size-3" aria-hidden="true" />
                  </button>
                </span>
              ) : null}

              <span className="text-[#64748B]">
                Scope:{" "}
                <strong className="text-[#0F172A]">
                  {actorScope.isAdmin
                    ? "All Active Network Facilities"
                    : `${facilities.length} Authorised Facility Scope`}
                </strong>{" "}
                · As of {formatUtcTimestamp(payload.asOf)}
              </span>
            </div>

            {anyFilterActive ? (
              <Button variant="ghost" size="xs" onClick={resetLocalFilters}>
                <X className="size-3.5" aria-hidden="true" />
                Clear Filters
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {/* Main Content Area */}
      {loadError ? (
        <ErrorState
          kind={loadError.kind}
          code={loadError.code}
          message={loadError.message}
          requestId={loadError.requestId}
          onRetry={reloadRecommendations}
        />
      ) : loading && payload.recommendations.length === 0 ? (
        <Card>
          <CardContent className="space-y-3 p-6">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </CardContent>
        </Card>
      ) : filteredRecords.length === 0 ? (
        anyFilterActive ? (
          <EmptyState
            variant="filtered"
            title="No redistribution recommendations match active filters"
            description="Adjust priority tier, cold-chain toggle, facility filter, or search criteria."
            actionLabel="Clear Filters"
            onAction={resetLocalFilters}
          />
        ) : (
          <EmptyState
            variant="healthy"
            title={
              actorScope.facilityIds.length === 0 && !actorScope.isAdmin
                ? "No facility memberships assigned to this account"
                : "No open redistribution matches required"
            }
            description={
              actorScope.facilityIds.length === 0 && !actorScope.isAdmin
                ? "Your role has no active facility memberships; request facility scope from an administrator."
                : "All monitored facilities within your authorised scope have adequate stock or no pending recommendations."
            }
            secondaryAction={
              <Button variant="outline" size="sm" asChild>
                <Link href={withShellParams("/procurement")} prefetch={false}>
                  Review Procurement Centre
                </Link>
              </Button>
            }
          />
        )
      ) : (
        <div className="grid gap-5 xl:grid-cols-12">
          {/* Left Column: Critical Recipient Queue */}
          <section
            aria-label="Critical recipient queue"
            className="min-w-0 space-y-3 xl:col-span-5"
            data-testid="critical-recipient-queue"
          >
            <Card>
              <CardHeader className="flex-wrap gap-2 py-3.5">
                <div>
                  <CardTitle>
                    Critical Recipient Queue ({filteredRecords.length})
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Ordered strictly by backend emergency priority &amp; stockout horizon.
                  </CardDescription>
                </div>
                <ProvenanceBadge provenance="ESTIMATED" compact />
              </CardHeader>

              <CardContent className="space-y-2.5 p-3">
                {loading ? (
                  <div className="space-y-2.5 p-2">
                    <Skeleton className="h-24 w-full" />
                    <Skeleton className="h-24 w-full" />
                  </div>
                ) : (
                  visibleQueueRecords.map((rec) => {
                    const isSelected =
                      activeRecord?.recommendation.id === rec.recommendation.id;
                    const topDonor = getRecommendedCandidate(rec.recommendation);
                    const rejectedCount = rec.recommendation.candidates.filter(
                      (c) => !c.feasible,
                    ).length;

                    return (
                      <div
                        key={rec.recommendation.id}
                        data-testid={`queue-item-${rec.code}`}
                        className={cn(
                          "rounded-lg border p-3.5 transition-colors",
                          isSelected
                            ? "border-[#2563EB] bg-[#EFF6FF]/60"
                            : "border-[#E2E8F0] bg-white hover:bg-[#F8FAFC]",
                        )}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedId(rec.recommendation.id)}
                            aria-pressed={isSelected}
                            className="min-w-0 flex-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
                          >
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="mb-mono text-xs font-semibold text-[#1E40AF]">
                                {rec.code}
                              </span>
                              <UrgencyTierBadge
                                tier={rec.recommendation.priority}
                                compact
                              />
                              <RecommendationStatusBadge
                                status={rec.status}
                                compact
                              />
                              {rec.medicine.storageRequirements.some((s) =>
                                s.toUpperCase().includes("COLD"),
                              ) ? (
                                <ColdChainBadge requirement="COLD_CHAIN" compact />
                              ) : null}
                            </div>

                            <p className="mt-1.5 text-sm font-semibold text-[#0F172A]">
                              {rec.medicine.displayName}
                            </p>
                            <p className="text-xs text-[#475569]">
                              Recipient:{" "}
                              <strong className="text-[#0F172A]">
                                {rec.recipientFacility.code}
                              </strong>{" "}
                              · {rec.recipientFacility.name}
                            </p>
                          </button>

                          <Button variant="outline" size="xs" asChild>
                            <Link
                              href={withShellParams(
                                `/redistribution/${rec.recommendation.id}`,
                              )}
                              aria-label={`Open full recommendation detail for ${rec.code}`}
                            >
                              <ExternalLink className="size-3" aria-hidden="true" />
                              Detail
                            </Link>
                          </Button>
                        </div>

                        <div className="mb-tabular mt-3 grid grid-cols-3 gap-2 border-t border-[#E2E8F0] pt-2.5 text-[11px]">
                          <div>
                            <span className="text-[#64748B]">Need / Cover</span>
                            <p className="font-semibold text-[#0F172A]">
                              {rec.recommendation.requiredQuantity}{" "}
                              {rec.medicine.unitOfMeasure} ·{" "}
                              <span className="text-[#991B1B]">
                                {rec.recipientContext.daysOfSupply !== null
                                  ? `${rec.recipientContext.daysOfSupply.toFixed(1)}d`
                                  : "?"}
                              </span>
                            </p>
                          </div>

                          <div>
                            <span className="text-[#64748B]">Top Donor</span>
                            <p className="font-semibold text-[#0F172A]">
                              {topDonor ? (
                                <>
                                  <span className="mb-mono">
                                    {topDonor.donorFacility.code}
                                  </span>{" "}
                                  ({topDonor.transferableQuantity})
                                </>
                              ) : (
                                <span className="text-[#991B1B]">None</span>
                              )}
                            </p>
                          </div>

                          <div className="text-right">
                            <span className="text-[#64748B]">ETA / Cost</span>
                            <p className="font-semibold text-[#0F172A]">
                              {topDonor
                                ? `${formatMinutesDuration(topDonor.transport.totalEtaMinutes)} · ${formatMinorCurrency(topDonor.cost.totalCostMinor, topDonor.cost.currency)}`
                                : "Escalate"}
                            </p>
                          </div>
                        </div>

                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748B]">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="size-3" aria-hidden="true" />
                            Deadline:{" "}
                            {formatUtcTimestamp(
                              rec.recipientContext.deliveryDeadlineAt,
                            )}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {topDonor ? (
                              <FeasibilityStatusBadge
                                feasibility={topDonor.transport.feasibility}
                                compact
                              />
                            ) : null}
                            {rejectedCount > 0 ? (
                              <StatusBadge
                                tone="warning"
                                label={`${rejectedCount} rejected`}
                                compact
                              />
                            ) : null}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                {!loading && filteredRecords.length > 8 ? (
                  <div className="pt-1">
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full"
                      onClick={() => setShowAllQueue((prev) => !prev)}
                    >
                      {showAllQueue
                        ? "Show top 8 recommendations"
                        : `Show all ${filteredRecords.length} recommendations`}
                    </Button>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          </section>

          {/* Right Column: Active Recommendation Inspector */}
          <section
            aria-label="Active recommendation inspector"
            className="min-w-0 xl:col-span-7"
          >
            {activeRecord ? (
              <RecommendationInspector
                key={activeRecord.recommendation.id}
                record={activeRecord}
                scope={actorScope}
                variant="split"
                withShellParams={withShellParams}
                onRecordUpdated={handleRecordUpdated}
              />
            ) : null}
          </section>
        </div>
      )}
    </PageContainer>
  );
}
