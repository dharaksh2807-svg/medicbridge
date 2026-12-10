"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  FlaskConical,
  Layers,
  RefreshCw,
  Search,
  ShieldAlert,
  Snowflake,
  Table2,
  BarChart2,
} from "lucide-react";
import { useShell } from "@/components/navigation/shell-context";
import { Button } from "@/components/shared/button";
import {
  Card,
  CardAction,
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
  StatusBadge,
} from "@/components/shared/status-badge";
import type { SemanticTone, ShellFacilitySummary } from "@/components/shared/types";
import { cn, formatMinorCurrency } from "@/components/shared/utils";
import {
  fetchExpiryIntelligence,
  IntelligenceApiError,
  triggerIntelligenceRecalculate,
} from "./api-client";
import {
  canActorProposeRedistribution,
  RedistributionProposalDialog,
} from "./redistribution-proposal-dialog";
import type {
  ActorScopeContext,
  ExpiryBatchItem,
  ExpiryIntelligencePayload,
  ExpiryWindowDays,
  ExpiryWindowFilter,
} from "./types";

export interface ExpiryFilterState {
  windowFilter: ExpiryWindowFilter;
  facilityId: string | null;
  wasteRiskOnly: boolean;
  fefoViolationOnly: boolean;
  coldChainOnly: boolean;
  hasRecipientsOnly: boolean;
  searchQuery: string;
}

export function parseExpiryWindowParam(raw: string | null): ExpiryWindowFilter {
  if (raw === "7") return 7;
  if (raw === "15") return 15;
  if (raw === "30") return 30;
  if (raw === "60") return 60;
  if (raw === "expired") return "expired";
  if (raw === "all") return "all";
  return 60;
}

export function filterExpiryBatches(
  batches: ExpiryBatchItem[],
  filters: ExpiryFilterState,
): ExpiryBatchItem[] {
  const query = filters.searchQuery.trim().toLowerCase();

  return batches.filter((batch) => {
    if (filters.facilityId && batch.facilityId !== filters.facilityId) {
      return false;
    }

    if (filters.windowFilter === "expired") {
      if (batch.daysUntilExpiry >= 0 && batch.qualityStatus !== "EXPIRED") {
        return false;
      }
    } else if (typeof filters.windowFilter === "number") {
      if (batch.daysUntilExpiry < 0 || batch.daysUntilExpiry > filters.windowFilter) {
        return false;
      }
    }

    if (filters.wasteRiskOnly && (batch.potentiallyUnusedQuantity ?? 0) <= 0) {
      return false;
    }

    if (filters.fefoViolationOnly && !batch.fefoViolationFlag) {
      return false;
    }

    if (
      filters.coldChainOnly &&
      !batch.storageRequirements.some((r) => r.toUpperCase().includes("COLD"))
    ) {
      return false;
    }

    if (filters.hasRecipientsOnly && batch.potentialRecipients.length === 0) {
      return false;
    }

    if (query) {
      const haystack = [
        batch.batchNumber,
        batch.canonicalCode,
        batch.medicineDisplayName,
        batch.facilityCode,
        batch.facilityName,
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(query)) return false;
    }

    return true;
  });
}

export function hasActiveExpiryFilters(filters: ExpiryFilterState): boolean {
  return (
    filters.windowFilter !== 60 ||
    filters.wasteRiskOnly ||
    filters.fefoViolationOnly ||
    filters.coldChainOnly ||
    filters.hasRecipientsOnly ||
    filters.searchQuery.trim().length > 0
  );
}

export interface ExpiryChartBucket {
  id: string;
  label: string;
  windowDays: ExpiryWindowDays;
  batchCount: number;
  usableUnits: number;
  consumedBeforeExpiry: number;
  potentiallyUnused: number;
  wastageCostMinor: number;
}

export function buildExpiryHorizonChartBuckets(
  batches: ExpiryBatchItem[],
): ExpiryChartBucket[] {
  const defs: Array<{
    id: string;
    label: string;
    windowDays: ExpiryWindowDays;
    min: number;
    max: number;
  }> = [
    { id: "0-7", label: "0–7 days", windowDays: 7, min: 0, max: 7 },
    { id: "8-15", label: "8–15 days", windowDays: 15, min: 8, max: 15 },
    { id: "16-30", label: "16–30 days", windowDays: 30, min: 16, max: 30 },
    { id: "31-60", label: "31–60 days", windowDays: 60, min: 31, max: 60 },
  ];

  return defs.map((def) => {
    const items = batches.filter(
      (b) => b.daysUntilExpiry >= def.min && b.daysUntilExpiry <= def.max,
    );
    return {
      id: def.id,
      label: def.label,
      windowDays: def.windowDays,
      batchCount: items.length,
      usableUnits: items.reduce((acc, b) => acc + b.usableAvailableQuantity, 0),
      consumedBeforeExpiry: items.reduce(
        (acc, b) => acc + (b.projectedConsumedBeforeExpiry ?? 0),
        0,
      ),
      potentiallyUnused: items.reduce(
        (acc, b) => acc + (b.potentiallyUnusedQuantity ?? 0),
        0,
      ),
      wastageCostMinor: items.reduce(
        (acc, b) => acc + (b.estimatedWastageCostMinor ?? 0),
        0,
      ),
    };
  });
}

function countdownTone(daysUntilExpiry: number): SemanticTone {
  if (daysUntilExpiry < 0 || daysUntilExpiry <= 7) return "critical";
  if (daysUntilExpiry <= 15) return "warning";
  if (daysUntilExpiry <= 30) return "warning";
  return "caution";
}

function countdownLabel(daysUntilExpiry: number): string {
  if (daysUntilExpiry < 0) return `Expired ${Math.abs(daysUntilExpiry)}d ago`;
  if (daysUntilExpiry === 0) return "Expires today (0d)";
  return `${daysUntilExpiry}d left`;
}

export interface ExpiryWorkspaceProps {
  actorScope: ActorScopeContext;
  facilities: ShellFacilitySummary[];
  initialPayload?: ExpiryIntelligencePayload;
}

export function ExpiryWorkspace({
  actorScope,
  facilities,
  initialPayload,
}: ExpiryWorkspaceProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { activeFacilityId, setActiveFacilityId, withShellParams } = useShell();

  const effectiveFacilityId = activeFacilityId;

  const [windowFilter, setWindowFilter] = React.useState<ExpiryWindowFilter>(() =>
    parseExpiryWindowParam(searchParams.get("withinDays")),
  );
  const [wasteRiskOnly, setWasteRiskOnly] = React.useState(
    () => searchParams.get("wasteRisk") === "1",
  );
  const [fefoViolationOnly, setFefoViolationOnly] = React.useState(
    () => searchParams.get("fefoViolation") === "1",
  );
  const [coldChainOnly, setColdChainOnly] = React.useState(false);
  const [hasRecipientsOnly, setHasRecipientsOnly] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState(
    () => searchParams.get("q") ?? "",
  );
  const [chartAsTable, setChartAsTable] = React.useState(false);

  const [payloadState, setPayloadState] = React.useState<{
    key: string | null;
    payload: ExpiryIntelligencePayload | null;
    error: IntelligenceApiError | null;
  }>(() => ({
    key: initialPayload ? `${windowFilter}:${effectiveFacilityId ?? "all"}:0` : null,
    payload: initialPayload ?? null,
    error: null,
  }));
  const [refreshTick, setRefreshTick] = React.useState(0);
  const [recalcNotice, setRecalcNotice] = React.useState<string | null>(null);
  const [recalculating, setRecalculating] = React.useState(false);

  const [proposalModalState, setProposalModalState] = React.useState<{
    batch: ExpiryBatchItem;
    recipientId?: string | null;
  } | null>(null);

  const requestKey = `${windowFilter}:${effectiveFacilityId ?? "all"}:${refreshTick}`;
  const isLoading = !initialPayload && payloadState.key !== requestKey;
  const payload = initialPayload ?? payloadState.payload;
  const loadError = initialPayload ? null : payloadState.error;

  React.useEffect(() => {
    if (initialPayload) return;
    let cancelled = false;

    fetchExpiryIntelligence({
      scope: actorScope,
      allowMockFallback: false,
      facilityId: effectiveFacilityId,
      withinDays: windowFilter,
    })
      .then((result) => {
        if (!cancelled) {
          setPayloadState({ key: requestKey, payload: result, error: null });
        }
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
                  : "Failed to load expiry intelligence.",
              );
        setPayloadState({ key: requestKey, payload: null, error: normalized });
      });

    return () => {
      cancelled = true;
    };
  }, [initialPayload, actorScope, effectiveFacilityId, windowFilter, requestKey]);

  function reloadData() {
    setRefreshTick((prev) => prev + 1);
  }

  function updateWindowFilter(next: ExpiryWindowFilter) {
    setWindowFilter(next);
    const params = new URLSearchParams(searchParams.toString());
    if (next === 60) params.delete("withinDays");
    else params.set("withinDays", String(next));
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  function resetLocalFilters() {
    setWindowFilter(60);
    setWasteRiskOnly(false);
    setFefoViolationOnly(false);
    setColdChainOnly(false);
    setHasRecipientsOnly(false);
    setSearchQuery("");
    const params = new URLSearchParams(searchParams.toString());
    params.delete("withinDays");
    params.delete("wasteRisk");
    params.delete("fefoViolation");
    params.delete("q");
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  async function handleRecalculate() {
    setRecalculating(true);
    setRecalcNotice(null);
    try {
      const res = await triggerIntelligenceRecalculate({
        facilityIds: effectiveFacilityId ? [effectiveFacilityId] : undefined,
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

  const filterState = React.useMemo<ExpiryFilterState>(
    () => ({
      windowFilter,
      facilityId: effectiveFacilityId,
      wasteRiskOnly,
      fefoViolationOnly,
      coldChainOnly,
      hasRecipientsOnly,
      searchQuery,
    }),
    [
      windowFilter,
      effectiveFacilityId,
      wasteRiskOnly,
      fefoViolationOnly,
      coldChainOnly,
      hasRecipientsOnly,
      searchQuery,
    ],
  );

  const allBatches = React.useMemo(() => payload?.batches ?? [], [payload]);
  const filteredBatches = React.useMemo(
    () => filterExpiryBatches(allBatches, filterState),
    [allBatches, filterState],
  );

  const horizonSummaries = React.useMemo(() => {
    if (payload?.horizonSummaries && payload.horizonSummaries.length === 4) {
      return payload.horizonSummaries;
    }
    const windows: ExpiryWindowDays[] = [7, 15, 30, 60];
    return windows.map((withinDays) => {
      const matching = allBatches.filter(
        (b) => b.daysUntilExpiry >= 0 && b.daysUntilExpiry <= withinDays,
      );
      return {
        withinDays,
        batchCount: matching.length,
        usableUnits: matching.reduce((acc, b) => acc + b.usableAvailableQuantity, 0),
        potentiallyUnusedUnits: matching.reduce(
          (acc, b) => acc + (b.potentiallyUnusedQuantity ?? 0),
          0,
        ),
        estimatedWastageCostMinor: matching.reduce(
          (acc, b) => acc + (b.estimatedWastageCostMinor ?? 0),
          0,
        ),
        currency: payload?.currency ?? "INR",
      };
    });
  }, [allBatches, payload]);

  const chartBuckets = React.useMemo(
    () => buildExpiryHorizonChartBuckets(allBatches),
    [allBatches],
  );
  const hasBatchValuation = allBatches.some((b) => b.estimatedWastageCostMinor !== null);
  const maxChartUnits = Math.max(
    1,
    ...chartBuckets.map((b) => b.consumedBeforeExpiry + b.potentiallyUnused),
  );

  const fefoEligibleCount = allBatches.filter(
    (b) => b.fefoEligibilityStatus === "ELIGIBLE",
  ).length;
  const fefoExcludedCount = allBatches.filter(
    (b) => b.fefoEligibilityStatus !== "ELIGIBLE",
  ).length;
  const fefoViolationCount = allBatches.filter((b) => b.fefoViolationFlag).length;
  const missingPolicyCount = allBatches.filter(
    (b) => b.shelfLifePolicyMissing,
  ).length;

  const canRecalc =
    actorScope.isAdmin || actorScope.roles.includes("FACILITY_MANAGER");
  const filtersActive = hasActiveExpiryFilters(filterState);

  const columns: DataTableColumn<ExpiryBatchItem>[] = [
    {
      id: "fefoOrder",
      header: "FEFO Order",
      sortable: true,
      sortValue: (row) => row.fefoOrder ?? 999,
      renderCell: (row) => (
        <div className="space-y-1">
          {row.fefoOrder !== null ? (
            <StatusBadge
              tone={row.fefoOrder === 1 ? "healthy" : "caution"}
              label={`FEFO #${row.fefoOrder}`}
              compact
            />
          ) : (
            <StatusBadge
              tone="neutral"
              label={`Excluded · ${row.fefoEligibilityStatus}`}
              compact
            />
          )}
          {row.fefoViolationFlag ? (
            <p className="text-[11px] font-medium text-[#9A3412]">
              FEFO sequence alert
            </p>
          ) : null}
        </div>
      ),
    },
    {
      id: "batchMedicine",
      header: "Batch & Medicine",
      sortable: true,
      sortValue: (row) => `${row.canonicalCode}-${row.batchNumber}`,
      minWidthClass: "min-w-[145px]",
      renderCell: (row) => (
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <Link
              href={withShellParams(`/inventory/batches/${row.batchId}`)}
              onClick={(e) => e.stopPropagation()}
              className="mb-mono font-semibold text-[#0F766E] hover:underline"
            >
              {row.batchNumber}
            </Link>
            <CriticalityBadge criticality={row.criticality} compact />
            {row.storageRequirements.some((r) => r.includes("COLD")) ? (
              <ColdChainBadge requirement="COLD_CHAIN" compact />
            ) : null}
          </div>
          <p className="text-xs font-medium text-[#0F172A]">
            {row.medicineDisplayName}
          </p>
          <p className="mb-mono text-[11px] text-[#64748B]">
            {row.canonicalCode} · {row.strength} {row.dosageForm}
          </p>
        </div>
      ),
    },
    {
      id: "facility",
      header: "Facility",
      sortable: true,
      sortValue: (row) => row.facilityCode,
      renderCell: (row) => (
        <div className="space-y-0.5">
          <Link
            href={withShellParams(`/facilities/${row.facilityId}`)}
            onClick={(e) => e.stopPropagation()}
            className="mb-mono font-semibold text-[#0F172A] hover:text-[#0F766E] hover:underline"
          >
            {row.facilityCode}
          </Link>
          <p className="max-w-[85px] truncate text-[11px] text-[#475569]">
            {row.facilityName}
          </p>
        </div>
      ),
    },
    {
      id: "expiryDate",
      header: "Expiry & Countdown",
      sortable: true,
      sortValue: (row) => row.daysUntilExpiry,
      renderCell: (row) => (
        <div className="space-y-1">
          <div className="flex items-center gap-1.5">
            <span className="mb-tabular font-medium text-[#0F172A]">
              {row.expiryDate}
            </span>
          </div>
          <StatusBadge
            tone={countdownTone(row.daysUntilExpiry)}
            label={countdownLabel(row.daysUntilExpiry)}
            compact
          />
          <p className="text-[10px] text-[#64748B]">{row.facilityTimezone}</p>
        </div>
      ),
    },
    {
      id: "usable",
      header: "Usable Qty",
      align: "right",
      numeric: true,
      sortable: true,
      sortValue: (row) => row.usableAvailableQuantity,
      renderCell: (row) => (
        <div className="space-y-0.5 text-right">
          <span className="mb-tabular font-semibold text-[#0F172A]">
            {row.usableAvailableQuantity}
          </span>{" "}
          <span className="text-[11px] text-[#64748B]">{row.unitOfMeasure}</span>
          <p className="mb-tabular text-[10px] text-[#64748B]">
            Phys {row.physicalQuantity} · Res {row.reservedQuantity} · Quar{" "}
            {row.quarantinedQuantity}
          </p>
        </div>
      ),
    },
    {
      id: "potentiallyUnused",
      header: "Potentially Unused",
      align: "right",
      numeric: true,
      sortable: true,
      sortValue: (row) => row.potentiallyUnusedQuantity ?? -1,
      renderCell: (row) => {
        if (row.potentiallyUnusedQuantity === null) {
          return (
            <div className="space-y-1 text-right">
              <StatusBadge tone="caution" label="Unavailable (No ADU)" compact />
              <p className="text-[10px] text-[#64748B]">
                Raw expiry countdown only
              </p>
            </div>
          );
        }
        const pct =
          row.usableAvailableQuantity > 0
            ? Math.round(
                (row.potentiallyUnusedQuantity / row.usableAvailableQuantity) * 100,
              )
            : 0;
        return (
          <div className="space-y-1 text-right">
            <div className="flex items-center justify-end gap-1.5">
              <span
                className={cn(
                  "mb-tabular font-semibold",
                  row.potentiallyUnusedQuantity > 0
                    ? "text-[#9A3412]"
                    : "text-[#166534]",
                )}
              >
                {row.potentiallyUnusedQuantity}
              </span>
              <span className="text-[11px] text-[#64748B]">
                / {row.usableAvailableQuantity}
              </span>
            </div>
            <div
              className="ml-auto h-1.5 w-16 overflow-hidden rounded-full bg-[#E2E8F0]"
              aria-hidden="true"
            >
              <div
                className={cn(
                  "h-full",
                  row.potentiallyUnusedQuantity > 0
                    ? "bg-[#D97706]"
                    : "bg-[#16A34A]",
                )}
                style={{ width: `${Math.min(100, Math.max(4, pct))}%` }}
              />
            </div>
            <div className="flex items-center justify-end gap-1">
              <DataQualityBadge quality={row.dataQuality} compact />
            </div>
          </div>
        );
      },
    },
    {
      id: "wastageCost",
      header: "Est. Wastage Cost",
      align: "right",
      numeric: true,
      sortable: true,
      defaultHidden: true,
      sortValue: (row) => row.estimatedWastageCostMinor ?? -1,
      renderCell: (row) => (
        <div className="space-y-1 text-right">
          <p className="mb-tabular font-semibold text-[#0F172A]">
            {formatMinorCurrency(row.estimatedWastageCostMinor, row.currency)}
          </p>
          <ProvenanceBadge
            provenance={
              row.costProvenance === "CONFIGURED_SIMULATION"
                ? "SIMULATED"
                : "ESTIMATED"
            }
            compact
          />
        </div>
      ),
    },
    {
      id: "recipients",
      header: "Potential Recipient Facilities",
      minWidthClass: "min-w-[140px]",
      renderCell: (row) => {
        if (row.potentialRecipients.length === 0) {
          return (
            <span className="text-xs text-[#64748B]">
              {row.potentiallyUnusedQuantity === 0
                ? "Expected local consumption"
                : "No matched recipient in window"}
            </span>
          );
        }
        return (
          <div className="space-y-1.5">
            {row.potentialRecipients.map((rec) => {
              const eligible =
                rec.storageCompatible && rec.shelfLifeEligible === true;
              const missingPolicy = rec.shelfLifeEligible === null;
              return (
                <button
                  key={rec.facilityId}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setProposalModalState({ batch: row, recipientId: rec.facilityId });
                  }}
                  className={cn(
                    "flex w-full items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-left text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]",
                    eligible
                      ? "border-[#BAE6FD] bg-[#F0F9FF] text-[#075985] hover:bg-[#E0F2FE]"
                      : missingPolicy
                        ? "border-[#FEF08A] bg-[#FEFCE8] text-[#854D0E] hover:bg-[#FEF9C3]"
                        : "border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:bg-[#F1F5F9]",
                  )}
                >
                  <span className="min-w-0 truncate">
                    <strong className="mb-mono">{rec.facilityCode}</strong> · Need{" "}
                    {rec.recipientNeedQuantity} · ETA {rec.etaMinutes ?? "?"}m
                  </span>
                  <span className="shrink-0 font-semibold">
                    {eligible
                      ? "Eligible"
                      : missingPolicy
                        ? "Review"
                        : "Blocked"}
                  </span>
                </button>
              );
            })}
          </div>
        );
      },
    },
    {
      id: "actions",
      header: "Redistribution Action",
      align: "right",
      renderCell: (row) => {
        const canPropose = canActorProposeRedistribution(
          actorScope,
          row.facilityId,
          row.potentialRecipients[0]?.facilityId,
        );
        const isEligibleForProposal =
          row.fefoEligibilityStatus === "ELIGIBLE" &&
          row.usableAvailableQuantity > 0;

        return (
          <div className="flex flex-col items-end gap-1.5">
            {isEligibleForProposal ? (
              <Button
                variant={row.potentialRecipients.some((r) => r.shelfLifeEligible === true) ? "default" : "outline"}
                size="xs"
                onClick={(e) => {
                  e.stopPropagation();
                  setProposalModalState({ batch: row });
                }}
                title={
                  canPropose
                    ? "Open redistribution proposal dialog"
                    : "View redistribution compatibility (read-only role)"
                }
              >
                {canPropose ? "Propose Redistribution" : "Inspect Proposal"}
              </Button>
            ) : (
              <Button variant="outline" size="xs" asChild>
                <Link
                  href={withShellParams(`/inventory/batches/${row.batchId}`)}
                  onClick={(e) => e.stopPropagation()}
                >
                  Inspect Batch
                </Link>
              </Button>
            )}
          </div>
        );
      },
    },
  ];

  const isUnscopedEmpty =
    !actorScope.isAdmin && actorScope.facilityIds.length === 0;

  return (
    <PageContainer
      title="Expiry Intelligence & FEFO"
      description="Monitor expiring batches across 7, 15, 30, and 60 days, compare FEFO order and potentially unused wastage cost, and propose redistributions to recipient facilities."
      provenance="ESTIMATED"
      badge={<ProvenanceBadge provenance="SIMULATED" />}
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
          {payload?.hasMissingConsumptionFallback ? (
            <ErrorBanner
              tone="warning"
              title="Partial consumption history notice"
              message="Consumption history is limited or missing for some batches. Their projections are unavailable or uncertain. Chart totals include only available estimates."
            />
          ) : null}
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
                ? "Recalculate expiry and FEFO projections"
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
      {/* 4 Expiry Horizon KPI Cards (7, 15, 30, 60 days) */}
      {isLoading ? (
        <KpiRowSkeleton count={4} />
      ) : (
        <section
          aria-label="Expiry horizon summaries"
          className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
        >
          {horizonSummaries.map((summary) => {
            const active = windowFilter === summary.withinDays;
            const tone: SemanticTone =
              summary.withinDays === 7
                ? "critical"
                : summary.withinDays <= 30
                  ? "warning"
                  : "caution";
            return (
              <button
                key={summary.withinDays}
                type="button"
                aria-pressed={active}
                onClick={() => updateWindowFilter(summary.withinDays)}
                className={cn(
                  "text-left rounded-lg transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]",
                  active && "ring-2 ring-[#0F766E] ring-offset-2",
                )}
              >
                <KpiStatCard
                  label={`Expiring <= ${summary.withinDays} Days`}
                  value={
                    summary.potentiallyUnusedUnits !== null
                      ? summary.potentiallyUnusedUnits
                      : summary.usableUnits
                  }
                  unit={
                    summary.potentiallyUnusedUnits !== null
                      ? "unused est."
                      : "usable units"
                  }
                  tone={tone}
                  statusLabel={
                    summary.potentiallyUnusedUnits !== null
                      ? `${summary.batchCount} ${summary.batchCount === 1 ? "batch" : "batches"} · ${formatMinorCurrency(summary.estimatedWastageCostMinor, summary.currency)}`
                      : `${summary.batchCount} ${summary.batchCount === 1 ? "batch" : "batches"} · Unused est. partial`
                  }
                  provenance="ESTIMATED"
                  icon={CalendarClock}
                />
              </button>
            );
          })}
        </section>
      )}

      {/* Horizon Chart + FEFO Compliance Summary */}
      {!isLoading && !loadError && !isUnscopedEmpty ? (
        <div className="grid gap-5 lg:grid-cols-12">
          <Card className="lg:col-span-7">
            <CardHeader>
              <div>
                <CardTitle>Expiry Horizon Exposure Breakdown</CardTitle>
                <CardDescription>
                  Projected local consumption before expiry vs. potentially unused
                  units across 7, 15, 30, and 60-day horizons
                </CardDescription>
              </div>
              <CardAction>
                <Button
                  variant="outline"
                  size="xs"
                  aria-pressed={chartAsTable}
                  onClick={() => setChartAsTable((prev) => !prev)}
                >
                  {chartAsTable ? (
                    <>
                      <BarChart2 className="size-3.5" aria-hidden="true" />
                      View Chart
                    </>
                  ) : (
                    <>
                      <Table2 className="size-3.5" aria-hidden="true" />
                      View as Data Table
                    </>
                  )}
                </Button>
              </CardAction>
            </CardHeader>
            <CardContent>
              {chartAsTable ? (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E2E8F0] text-[11px] uppercase tracking-[0.04em] text-[#475569]">
                        <th className="py-2 pr-3">Window</th>
                        <th className="py-2 px-3 text-right">Batches</th>
                        <th className="py-2 px-3 text-right">Consumed Est.</th>
                        <th className="py-2 px-3 text-right">Unused Est.</th>
                        <th className="py-2 pl-3 text-right">Est. Wastage (INR)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {chartBuckets.map((bucket) => (
                        <tr key={bucket.id}>
                          <td className="py-2 pr-3 font-medium text-[#0F172A]">
                            {bucket.label}
                          </td>
                          <td className="mb-tabular py-2 px-3 text-right">
                            {bucket.batchCount}
                          </td>
                          <td className="mb-tabular py-2 px-3 text-right text-[#166534]">
                            {bucket.consumedBeforeExpiry}
                          </td>
                          <td className="mb-tabular py-2 px-3 text-right font-semibold text-[#9A3412]">
                            {bucket.potentiallyUnused}
                          </td>
                          <td className="mb-tabular py-2 pl-3 text-right font-semibold">
                            {formatMinorCurrency(hasBatchValuation ? bucket.wastageCostMinor : null, "INR")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div
                  role="img"
                  aria-label="Expiry exposure bar breakdown by 7, 15, 30, and 60 day buckets"
                  className="space-y-4"
                >
                  {chartBuckets.map((bucket) => {
                    const consumedPct =
                      (bucket.consumedBeforeExpiry / maxChartUnits) * 100;
                    const unusedPct =
                      (bucket.potentiallyUnused / maxChartUnits) * 100;
                    return (
                      <div key={bucket.id} className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-[#0F172A]">
                            {bucket.label}{" "}
                            <span className="font-normal text-[#64748B]">
                              ({bucket.batchCount}{" "}
                              {bucket.batchCount === 1 ? "batch" : "batches"})
                            </span>
                          </span>
                          <span className="mb-tabular text-[#475569]">
                            <strong className="text-[#166534]">
                              {bucket.consumedBeforeExpiry}
                            </strong>{" "}
                            consumed ·{" "}
                            <strong className="text-[#9A3412]">
                              {bucket.potentiallyUnused}
                            </strong>{" "}
                            unused ({formatMinorCurrency(hasBatchValuation ? bucket.wastageCostMinor : null, "INR")})
                          </span>
                        </div>
                        <div className="flex h-3 w-full overflow-hidden rounded-full bg-[#F1F5F9]">
                          <div
                            className="bg-[#0D9488] transition-all"
                            style={{ width: `${consumedPct}%` }}
                            title={`Projected local consumption: ${bucket.consumedBeforeExpiry}`}
                          />
                          <div
                            className="bg-[#D97706] transition-all"
                            style={{ width: `${unusedPct}%` }}
                            title={`Potentially unused: ${bucket.potentiallyUnused}`}
                          />
                        </div>
                      </div>
                    );
                  })}

                  <div className="flex flex-wrap items-center gap-4 pt-1 text-[11px] text-[#475569]">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="size-2.5 rounded-sm bg-[#0D9488]" aria-hidden="true" />
                      Expected local consumption (ESTIMATED)
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="size-2.5 rounded-sm bg-[#D97706]" aria-hidden="true" />
                      Potentially unused before expiry (ESTIMATED)
                    </span>
                  </div>
                </div>
              )}
            </CardContent>
            <CardFooter>
              <span>
                Clock: <span className="mb-mono">{payload?.asOf ?? actorScope.scenarioAsOf}</span>
              </span>
              <ProvenanceBadge provenance="SIMULATED" compact />
            </CardFooter>
          </Card>

          <Card className="lg:col-span-5">
            <CardHeader>
              <div>
                <CardTitle>FEFO Eligibility & Compliance Rules</CardTitle>
                <CardDescription>
                  Earliest expiry first, then received timestamp, then stable ID
                </CardDescription>
              </div>
              <CardAction>
                <Layers className="size-4 text-[#0F766E]" aria-hidden="true" />
              </CardAction>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <div className="rounded-md border border-[#BBF7D0] bg-[#F0FDF4] p-2.5">
                  <p className="text-[11px] font-medium text-[#166534]">
                    FEFO Eligible
                  </p>
                  <p className="mb-tabular mt-1 text-lg font-bold text-[#166534]">
                    {fefoEligibleCount}
                  </p>
                </div>
                <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
                  <p className="text-[11px] font-medium text-[#475569]">
                    Excluded
                  </p>
                  <p className="mb-tabular mt-1 text-lg font-bold text-[#0F172A]">
                    {fefoExcludedCount}
                  </p>
                </div>
                <div className="rounded-md border border-[#FED7AA] bg-[#FFF7ED] p-2.5">
                  <p className="text-[11px] font-medium text-[#9A3412]">
                    FEFO Alerts
                  </p>
                  <p className="mb-tabular mt-1 text-lg font-bold text-[#9A3412]">
                    {fefoViolationCount}
                  </p>
                </div>
              </div>

              <ul className="space-y-2 text-[#334155]">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-[#166534]" aria-hidden="true" />
                  <span>
                    Expired, quarantined, and non-<span className="mb-mono">RELEASED</span>{" "}
                    batches carry zero usable quantity and are excluded from FEFO issue.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-[#9A3412]" aria-hidden="true" />
                  <span>
                    Potentially unused quantity is an estimate derived from rolling
                    ADU; not all near-expiry stock is unavoidable waste.
                  </span>
                </li>
                {missingPolicyCount > 0 ? (
                  <li className="flex items-start gap-2 rounded-md border border-[#FEF08A] bg-[#FEFCE8] p-2 text-[#854D0E]">
                    <ShieldAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      <strong>{missingPolicyCount}</strong> batch(es) lack a recipient{" "}
                      <span className="mb-mono">minRemainingShelfLifeDays</span> policy
                      and require explicit human review.
                    </span>
                  </li>
                ) : null}
              </ul>
            </CardContent>
            <CardFooter>
              <span className="inline-flex items-center gap-1">
                <FlaskConical className="size-3.5 text-[#0F766E]" aria-hidden="true" />
                Synthetic INR unit prices (CONFIGURED_SIMULATION)
              </span>
            </CardFooter>
          </Card>
        </div>
      ) : null}

      {/* Filter Toolbar */}
      <Card>
        <CardContent className="space-y-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Horizon Pills */}
            <div
              role="group"
              aria-label="Filter by expiry window"
              className="flex flex-wrap items-center gap-1.5"
            >
              {(
                [
                  { id: 7, label: "Within 7d" },
                  { id: 15, label: "Within 15d" },
                  { id: 30, label: "Within 30d" },
                  { id: 60, label: "Within 60d" },
                  { id: "expired", label: "Expired" },
                  { id: "all", label: "All Batches" },
                ] as const
              ).map((opt) => {
                const active = windowFilter === opt.id;
                return (
                  <button
                    key={String(opt.id)}
                    type="button"
                    aria-pressed={active}
                    onClick={() => updateWindowFilter(opt.id)}
                    className={cn(
                      "rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]",
                      active
                        ? "border-[#0F172A] bg-[#0F172A] text-white"
                        : "border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#F1F5F9]",
                    )}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {/* Facility Scope Filter & Search */}
            <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto">
              <label className="sr-only" htmlFor="expiry-facility-filter">
                Filter by facility
              </label>
              <select
                id="expiry-facility-filter"
                value={effectiveFacilityId ?? ""}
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

              <div className="relative w-full min-w-0 sm:w-56">
                <Search
                  className="pointer-events-none absolute top-2.5 left-2.5 size-3.5 text-[#64748B]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search batch, medicine, facility..."
                  aria-label="Search expiring batches"
                  className="h-9 w-full rounded-md border border-[#CBD5E1] bg-white pr-3 pl-8 text-xs text-[#0F172A] placeholder:text-[#64748B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#F1F5F9] pt-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-pressed={wasteRiskOnly}
                onClick={() => setWasteRiskOnly((p) => !p)}
                className={cn(
                  "rounded-full border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]",
                  wasteRiskOnly
                    ? "border-[#9A3412] bg-[#FFF7ED] text-[#9A3412]"
                    : "border-[#CBD5E1] bg-white text-[#475569] hover:bg-[#F8FAFC]",
                )}
              >
                Potentially Unused Only
              </button>

              <button
                type="button"
                aria-pressed={fefoViolationOnly}
                onClick={() => setFefoViolationOnly((p) => !p)}
                className={cn(
                  "rounded-full border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]",
                  fefoViolationOnly
                    ? "border-[#854D0E] bg-[#FEFCE8] text-[#854D0E]"
                    : "border-[#CBD5E1] bg-white text-[#475569] hover:bg-[#F8FAFC]",
                )}
              >
                FEFO Sequence Alerts Only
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
                aria-pressed={hasRecipientsOnly}
                onClick={() => setHasRecipientsOnly((p) => !p)}
                className={cn(
                  "rounded-full border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]",
                  hasRecipientsOnly
                    ? "border-[#0F766E] bg-[#F0FDFA] text-[#0F766E]"
                    : "border-[#CBD5E1] bg-white text-[#475569] hover:bg-[#F8FAFC]",
                )}
              >
                Has Potential Recipients
              </button>
            </div>

            <div className="flex items-center gap-3 text-xs text-[#475569]">
              <span aria-live="polite" className="mb-tabular">
                Showing <strong>{filteredBatches.length}</strong>{" "}
                {filteredBatches.length === 1 ? "batch" : "batches"}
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

      {/* Main Content / States */}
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
        <div className="space-y-4">
          <Skeleton className="h-40 w-full" />
          <TableSkeleton rows={6} columns={8} />
        </div>
      ) : (
        <DataTable
          data={filteredBatches}
          columns={columns}
          getRowId={(row) => row.batchId}
          caption="Batch-level expiry intelligence and FEFO ordering table"
          clientPagination
          defaultPageSize={25}
          emptyState={
            filtersActive
              ? {
                  variant: "filtered",
                  title: "No batches match active filters",
                  description:
                    "Try broadening the expiry window (7d / 15d / 30d / 60d) or clearing search and risk filters.",
                  actionLabel: "Clear Filters",
                  onAction: resetLocalFilters,
                }
              : {
                  variant: "healthy",
                  title: "No batches expiring within the selected window",
                  description:
                    "All monitored released batches in your authorised facility scope sit outside the active expiry threshold.",
                  actionLabel: "View All Monitored Batches",
                  onAction: () => updateWindowFilter("all"),
                }
          }
          renderMobileCard={(row) => (
            <div className="space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="mb-mono text-xs font-semibold text-[#0F766E]">
                    {row.batchNumber}
                  </span>
                  <p className="text-sm font-semibold text-[#0F172A]">
                    {row.medicineDisplayName}
                  </p>
                  <p className="text-xs text-[#475569]">
                    {row.facilityCode} · {row.expiryDate}
                  </p>
                </div>
                <StatusBadge
                  tone={countdownTone(row.daysUntilExpiry)}
                  label={countdownLabel(row.daysUntilExpiry)}
                  compact
                />
              </div>

              <div className="grid grid-cols-1 gap-2 rounded bg-[#F8FAFC] p-2 text-xs sm:grid-cols-3">
                <div>
                  <p className="text-[10px] text-[#64748B]">FEFO</p>
                  <p className="font-semibold">
                    {row.fefoOrder ? `#${row.fefoOrder}` : "Excluded"}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] text-[#64748B]">Unused Est.</p>
                  <p className="mb-tabular font-semibold text-[#9A3412]">
                    {row.potentiallyUnusedQuantity ?? "N/A"} / {row.usableAvailableQuantity}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] text-[#64748B]">Wastage</p>
                  <p className="mb-tabular font-semibold">
                    {formatMinorCurrency(row.estimatedWastageCostMinor, row.currency)}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <Link
                  href={withShellParams(`/inventory/batches/${row.batchId}`)}
                  className="text-xs font-medium text-[#0F766E] hover:underline"
                >
                  Batch Detail
                </Link>
                {row.fefoEligibilityStatus === "ELIGIBLE" &&
                row.usableAvailableQuantity > 0 ? (
                  <Button
                    size="xs"
                    onClick={() => setProposalModalState({ batch: row })}
                  >
                    Propose Redistribution
                  </Button>
                ) : null}
              </div>
            </div>
          )}
        />
      )}

      {proposalModalState ? (
        <RedistributionProposalDialog
          batch={proposalModalState.batch}
          initialRecipientId={proposalModalState.recipientId}
          scope={actorScope}
          withShellParams={withShellParams}
          onClose={() => setProposalModalState(null)}
        />
      ) : null}
    </PageContainer>
  );
}
