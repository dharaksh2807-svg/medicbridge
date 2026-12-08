"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  ExternalLink,
  FilterX,
  Lock,
  PackageCheck,
  Plus,
  RefreshCw,
  Search,
  Truck,
  X,
  XCircle,
} from "lucide-react";
import {
  ShellSyncBridge,
  type ShellBridgeState,
} from "@/components/facilities/shell-sync-bridge";
import { Button } from "@/components/shared/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  KpiStatCard,
} from "@/components/shared/card";
import {
  DataTable,
  type DataTableColumn,
} from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { ErrorBanner, ErrorState } from "@/components/shared/error-state";
import { PageContainer } from "@/components/shared/page-container";
import { KpiRowSkeleton, TableSkeleton } from "@/components/shared/skeletons";
import {
  ColdChainBadge,
  ProvenanceBadge,
  StatusBadge,
  TransferStatusBadge,
  UrgencyTierBadge,
} from "@/components/shared/status-badge";
import type { ShellFacilitySummary, UrgencyTier } from "@/components/shared/types";
import { cn, formatMinorCurrency } from "@/components/shared/utils";
import {
  computeEtaDeadlineMarginMinutes,
  fetchTransferDetail,
  fetchTransfers,
  filterTransfers,
  formatDeadlineMargin,
  formatUtcTimestamp,
  getDispatchStatusMeta,
  getReceiptStatusMeta,
  getReservationStatusMeta,
  getTransferActorPermissions,
  getTransferQueueTabCounts,
  sortTransfersByOperationalPriority,
  TransferApiError,
} from "./api-client";
import {
  ApproveTransferModal,
  DispatchTransferModal,
  ReceiveTransferModal,
  RejectTransferModal,
} from "./transfer-modals";
import { RejectionReasonBanner } from "./transfer-status-cards";
import { TransferTimeline } from "./transfer-timeline";
import type {
  FacilityScopeRoleFilter,
  TransferActorScope,
  TransferDetailPayload,
  TransferFilterState,
  TransferListPayload,
  TransferQueueTab,
  TransferRecordView,
} from "./types";

export interface TransfersPipelineClientProps {
  actorScope: TransferActorScope;
  facilities: ShellFacilitySummary[];
  initialPayload?: TransferListPayload;
  initialFilters?: Partial<TransferFilterState>;
  initialSelectedId?: string | null;
  fetchImpl?: typeof fetch;
}

export function TransfersPipelineClient({
  actorScope,
  facilities,
  initialPayload,
  initialFilters,
  initialSelectedId = null,
  fetchImpl,
}: TransfersPipelineClientProps) {
  const [shellFacilityId, setShellFacilityId] = React.useState<string | null>(
    initialFilters?.facilityId ?? null,
  );
  const [tab, setTab] = React.useState<TransferQueueTab>(
    initialFilters?.tab ?? "ALL",
  );
  const [priority, setPriority] = React.useState<UrgencyTier | "ALL">(
    initialFilters?.priority ?? "ALL",
  );
  const [facilityRole, setFacilityRole] = React.useState<FacilityScopeRoleFilter>(
    initialFilters?.facilityRole ?? "ALL",
  );
  const [searchQuery, setSearchQuery] = React.useState<string>(
    initialFilters?.searchQuery ?? "",
  );
  const [refreshTick, setRefreshTick] = React.useState(0);

  const requestKey = `${shellFacilityId ?? "all"}:${refreshTick}`;

  const [payloadState, setPayloadState] = React.useState<{
    key: string;
    payload: TransferListPayload | null;
    error: {
      kind: "error" | "forbidden";
      code: string;
      message: string;
      requestId?: string;
      unmounted?: boolean;
    } | null;
  }>(() => ({
    key: initialPayload ? requestKey : "__initial__",
    payload: initialPayload ?? null,
    error: null,
  }));

  const [inspectedId, setInspectedId] = React.useState<string | null>(
    initialSelectedId,
  );
  const [detailEnrichment, setDetailEnrichment] = React.useState<{
    id: string;
    detail: TransferDetailPayload;
  } | null>(null);
  const [actionBanner, setActionBanner] = React.useState<string | null>(null);
  const [modalState, setModalState] = React.useState<{
    type: "approve" | "reject" | "dispatch" | "receive";
    record: TransferRecordView;
  } | null>(null);

  const withShellParams = React.useCallback(
    (href: string): string => {
      if (!shellFacilityId) return href;
      const [base, query] = href.split("?");
      const sp = new URLSearchParams(query ?? "");
      if (!sp.has("facilityId")) sp.set("facilityId", shellFacilityId);
      const qs = sp.toString();
      return qs ? `${base}?${qs}` : base;
    },
    [shellFacilityId],
  );

  const handleShellSync = React.useCallback((state: ShellBridgeState) => {
    setShellFacilityId((prev) =>
      prev === state.activeFacilityId ? prev : state.activeFacilityId,
    );
  }, []);

  React.useEffect(() => {
    if (initialPayload && refreshTick === 0 && !shellFacilityId) {
      return;
    }
    let cancelled = false;

    async function load() {
      try {
        const nextPayload = await fetchTransfers({
          facilityId: shellFacilityId,
          page: 1,
          pageSize: 100,
          asOf: actorScope.scenarioAsOf,
          fetchImpl,
        });
        if (!cancelled) {
          setPayloadState({
            key: requestKey,
            payload: nextPayload,
            error: null,
          });
        }
      } catch (err) {
        if (cancelled) return;
        if (err instanceof TransferApiError) {
          setPayloadState({
            key: requestKey,
            payload: null,
            error: {
              kind: err.status === 403 ? "forbidden" : "error",
              code: err.code,
              message: err.message,
              requestId: err.requestId,
              unmounted: err.unmountedRoute,
            },
          });
        } else {
          setPayloadState({
            key: requestKey,
            payload: null,
            error: {
              kind: "error",
              code: "INTERNAL_ERROR",
              message: "Unable to load transfer pipeline.",
            },
          });
        }
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [
    actorScope.scenarioAsOf,
    fetchImpl,
    initialPayload,
    refreshTick,
    requestKey,
    shellFacilityId,
  ]);

  const isLoading = payloadState.key !== requestKey;
  const payload = payloadState.payload;
  const loadError = payloadState.error;

  const sortedAll = React.useMemo(() => {
    if (!payload) return [];
    const scoped = shellFacilityId
      ? payload.transfers.filter(
          (t) =>
            t.transfer.donorFacilityId === shellFacilityId ||
            t.transfer.recipientFacilityId === shellFacilityId,
        )
      : payload.transfers;
    return sortTransfersByOperationalPriority(scoped);
  }, [payload, shellFacilityId]);

  const tabCounts = React.useMemo(
    () => getTransferQueueTabCounts(sortedAll),
    [sortedAll],
  );

  const filteredTransfers = React.useMemo(
    () =>
      filterTransfers(sortedAll, {
        tab,
        priority,
        facilityId: shellFacilityId,
        facilityRole,
        searchQuery,
      }),
    [sortedAll, tab, priority, shellFacilityId, facilityRole, searchQuery],
  );

  const inspectedBase = React.useMemo(
    () =>
      inspectedId
        ? sortedAll.find((t) => t.transfer.id === inspectedId) ?? null
        : null,
    [sortedAll, inspectedId],
  );

  React.useEffect(() => {
    if (!inspectedBase || initialPayload) return;
    const targetId = inspectedBase.transfer.id;
    if (detailEnrichment?.id === targetId) return;

    let cancelled = false;
    fetchTransferDetail({
      id: targetId,
      asOf: actorScope.scenarioAsOf,
      fetchImpl,
    })
      .then((detail) => {
        if (!cancelled) setDetailEnrichment({ id: targetId, detail });
      })
      .catch(() => {
        // Keep list-level record intact on transient detail fetch error.
      });

    return () => {
      cancelled = true;
    };
  }, [
    actorScope.scenarioAsOf,
    detailEnrichment?.id,
    fetchImpl,
    initialPayload,
    inspectedBase,
  ]);

  const inspectedRecord = React.useMemo(() => {
    if (!inspectedBase) return null;
    if (detailEnrichment?.id === inspectedBase.transfer.id) {
      return detailEnrichment.detail.transfer;
    }
    return inspectedBase;
  }, [inspectedBase, detailEnrichment]);

  const asOfIso = payload?.asOf ?? actorScope.scenarioAsOf;

  function handleMutationConfirmed(updated: TransferRecordView, message: string) {
    const targetId = updated.transfer.id;
    setModalState(null);
    setActionBanner(message);
    setInspectedId(targetId);

    if (payload) {
      setPayloadState((prev) =>
        prev.payload
          ? {
              ...prev,
              payload: {
                ...prev.payload,
                transfers: prev.payload.transfers.map((item) =>
                  item.transfer.id === targetId
                    ? {
                        ...item,
                        ...updated,
                        donorFacility:
                          updated.donorFacility.name.startsWith("Facility ")
                            ? item.donorFacility
                            : updated.donorFacility,
                        recipientFacility:
                          updated.recipientFacility.name.startsWith("Facility ")
                            ? item.recipientFacility
                            : updated.recipientFacility,
                        medicine: updated.medicine.displayName.startsWith("Medicine ")
                          ? item.medicine
                          : updated.medicine,
                      }
                    : item,
                ),
              },
            }
          : prev,
      );
    }

    setDetailEnrichment(null);
    setRefreshTick((t) => t + 1);
  }

  const columns: DataTableColumn<TransferRecordView>[] = React.useMemo(
    () => [
      {
        id: "code",
        header: "Transfer & Priority",
        sortable: true,
        sortValue: (row) => row.transfer.code,
        minWidthClass: "min-w-[165px]",
        renderCell: (row) => (
          <div className="space-y-1">
            <div className="flex items-center gap-1.5">
              <Link
                href={withShellParams(`/transfers/${row.transfer.id}`)}
                onClick={(e) => e.stopPropagation()}
                className="mb-mono font-semibold text-[#1E40AF] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] rounded"
              >
                {row.transfer.code}
              </Link>
              {row.recommendationId ? (
                <span className="rounded border border-[#CBD5E1] bg-[#F8FAFC] px-1.5 py-0.5 text-[10px] font-medium text-[#475569]">
                  REC
                </span>
              ) : null}
            </div>
            <UrgencyTierBadge tier={row.priority} compact />
          </div>
        ),
      },
      {
        id: "corridor",
        header: "Donor → Recipient",
        sortable: true,
        sortValue: (row) =>
          `${row.donorFacility.code}-${row.recipientFacility.code}`,
        minWidthClass: "min-w-[200px]",
        renderCell: (row) => (
          <div className="space-y-0.5 text-xs">
            <div className="flex items-center gap-1.5 font-semibold text-[#0F172A]">
              <span>{row.donorFacility.code}</span>
              <ArrowRight className="size-3 text-[#64748B]" aria-hidden="true" />
              <span>{row.recipientFacility.code}</span>
            </div>
            <p className="max-w-[220px] truncate text-[11px] text-[#64748B]">
              {row.donorFacility.name} → {row.recipientFacility.name}
            </p>
          </div>
        ),
      },
      {
        id: "medicine",
        header: "Medicine & Batch",
        sortable: true,
        sortValue: (row) => row.medicine.displayName,
        minWidthClass: "min-w-[200px]",
        renderCell: (row) => (
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-medium text-[#0F172A]">
                {row.medicine.displayName}
              </span>
              {row.medicine.storageRequirements.some((r) =>
                r.toUpperCase().includes("COLD"),
              ) ? (
                <ColdChainBadge requirement="COLD_CHAIN" compact />
              ) : null}
            </div>
            <p className="mb-mono text-[11px] text-[#64748B]">
              {row.medicine.canonicalCode}
              {row.lineBatches.length > 0
                ? ` · ${row.lineBatches
                    .map((b) => b.batchNumberSnapshot)
                    .join(", ")}`
                : " · Pending FEFO lock"}
            </p>
          </div>
        ),
      },
      {
        id: "quantity",
        header: "Quantity Pipeline",
        align: "right",
        numeric: true,
        sortable: true,
        sortValue: (row) => row.transfer.proposedQuantity,
        minWidthClass: "min-w-[155px]",
        renderCell: (row) => {
          const receipt = getReceiptStatusMeta(row);
          return (
            <div className="space-y-0.5 text-right text-xs">
              <p className="font-semibold text-[#0F172A]">
                Prop: {row.transfer.proposedQuantity} · Appr:{" "}
                {row.transfer.approvedQuantity ?? "—"}
              </p>
              <p className="text-[11px] text-[#475569]">
                Disp: {row.transfer.dispatchedQuantity ?? "—"} · Rec:{" "}
                {row.transfer.receivedQuantity} {row.medicine.unitOfMeasure}
              </p>
              {receipt.isPartialDelivery ? (
                <p className="text-[10px] font-semibold text-[#854D0E]">
                  Open in transit: {receipt.remainingUnreceivedQuantity}
                </p>
              ) : null}
            </div>
          );
        },
      },
      {
        id: "eta",
        header: "ETA & Deadline",
        sortable: true,
        sortValue: (row) => row.transfer.requiredBy ?? "",
        minWidthClass: "min-w-[165px]",
        renderCell: (row) => {
          const margin = computeEtaDeadlineMarginMinutes(
            row.transfer.estimatedArrivalAt,
            row.transfer.requiredBy,
          );
          return (
            <div className="mb-tabular space-y-0.5 text-xs">
              <p className="text-[#0F172A]">
                ETA: {formatUtcTimestamp(row.transfer.estimatedArrivalAt)}
              </p>
              <p className="text-[11px] text-[#64748B]">
                Due: {formatUtcTimestamp(row.transfer.requiredBy)}
              </p>
              <p
                className={cn(
                  "text-[11px] font-medium",
                  margin === null
                    ? "text-[#64748B]"
                    : margin >= 0
                      ? "text-[#166534]"
                      : "text-[#991B1B]",
                )}
              >
                {formatDeadlineMargin(margin)}
              </p>
            </div>
          );
        },
      },
      {
        id: "cost",
        header: "Transport Cost",
        align: "right",
        numeric: true,
        sortable: true,
        sortValue: (row) => row.costSnapshot?.totalCostMinor ?? -1,
        minWidthClass: "min-w-[130px]",
        renderCell: (row) => (
          <div className="space-y-1 text-right">
            <p className="mb-tabular text-xs font-semibold text-[#0F172A]">
              {formatMinorCurrency(
                row.costSnapshot?.totalCostMinor,
                row.costSnapshot?.currency ?? "INR",
              )}
            </p>
            <ProvenanceBadge provenance="SIMULATED" compact />
          </div>
        ),
      },
      {
        id: "status",
        header: "Lifecycle & 3-Axis Status",
        sortable: true,
        sortValue: (row) => row.transfer.status,
        minWidthClass: "min-w-[205px]",
        renderCell: (row) => {
          const reservation = getReservationStatusMeta(row, asOfIso);
          const dispatch = getDispatchStatusMeta(row);
          const receipt = getReceiptStatusMeta(row);
          return (
            <div className="space-y-1">
              <TransferStatusBadge status={row.transfer.status} compact />
              <div className="flex flex-wrap gap-1 text-[10px] text-[#475569]">
                <span>Res: {reservation.label}</span>
                <span>·</span>
                <span>Disp: {dispatch.label}</span>
                <span>·</span>
                <span>Rec: {receipt.label}</span>
              </div>
            </div>
          );
        },
      },
      {
        id: "actions",
        header: "Actions",
        align: "right",
        hideable: false,
        minWidthClass: "min-w-[175px]",
        renderCell: (row) => (
          <div
            className="flex items-center justify-end gap-1.5"
            onClick={(e) => e.stopPropagation()}
          >
            <Button
              size="xs"
              variant="outline"
              onClick={() => setInspectedId(row.transfer.id)}
            >
              {row.transfer.status === "REJECTED"
                ? "Inspect Reason"
                : "Quick View"}
            </Button>
            <Button size="xs" asChild>
              <Link href={withShellParams(`/transfers/${row.transfer.id}`)}>
                <span>Open</span>
                <ExternalLink className="size-3" aria-hidden="true" />
              </Link>
            </Button>
          </div>
        ),
      },
    ],
    [asOfIso, withShellParams],
  );

  const hasFilters =
    tab !== "ALL" ||
    priority !== "ALL" ||
    facilityRole !== "ALL" ||
    searchQuery.trim().length > 0;

  const activeFacilityName = shellFacilityId
    ? facilities.find((f) => f.id === shellFacilityId)?.code ?? "Scoped Facility"
    : actorScope.isAdmin
      ? "All Network Facilities"
      : `${facilities.length} Authorised Facility(ies)`;

  return (
    <PageContainer
      title="Transfers & Tracking Pipeline"
      description="Track end-to-end inter-facility transfers across approval, FEFO reservation, dispatch handoff, in-transit SLA, partial receipt, and reconciliation."
      provenance="VERIFIED"
      badge={
        <StatusBadge
          tone="neutral"
          label={`Scope: ${activeFacilityName}`}
          compact
        />
      }
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {actorScope.isAdmin ||
          actorScope.roles.includes("FACILITY_MANAGER") ||
          actorScope.roles.includes("INVENTORY_OFFICER") ? (
            <Button size="sm" asChild>
              <Link href={withShellParams("/transfers/new")}>
                <Plus className="size-3.5" aria-hidden="true" />
                <span>New Transfer</span>
              </Link>
            </Button>
          ) : null}
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setDetailEnrichment(null);
              setRefreshTick((t) => t + 1);
            }}
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
            <span>Refresh</span>
          </Button>
          <Button variant="outline" size="sm" asChild>
            <Link href={withShellParams("/approvals")}>
              <ClipboardCheck className="size-3.5" aria-hidden="true" />
              <span>Pending Approvals ({tabCounts.PENDING_APPROVAL})</span>
            </Link>
          </Button>
          <Button variant="outline" size="sm" asChild>
            <Link href={withShellParams("/redistribution")}>
              <ArrowLeftRight className="size-3.5" aria-hidden="true" />
              <span>Redistribution Centre</span>
            </Link>
          </Button>
        </div>
      }
      banner={
        actionBanner ? (
          <ErrorBanner
            tone="ai"
            title="Backend Transaction Confirmed"
            message={actionBanner}
            action={
              inspectedRecord ? (
                <Button variant="outline" size="xs" asChild>
                  <Link
                    href={withShellParams(
                      `/transfers/${inspectedRecord.transfer.id}`,
                    )}
                  >
                    Open Full Tracking
                  </Link>
                </Button>
              ) : null
            }
          />
        ) : null
      }
    >
      <ShellSyncBridge
        breadcrumbKey="/transfers"
        breadcrumbLabel="Transfers & Tracking"
        onSync={handleShellSync}
      />

      {isLoading ? (
        <div className="space-y-5">
          <KpiRowSkeleton count={5} />
          <TableSkeleton rows={6} columns={7} />
        </div>
      ) : loadError ? (
        <ErrorState
          kind={loadError.kind}
          code={loadError.code}
          requestId={loadError.requestId}
          title={
            loadError.unmounted
              ? "Transfer pipeline endpoints await Phase 4A backend mount"
              : undefined
          }
          message={loadError.message}
          onRetry={() => setRefreshTick((t) => t + 1)}
          backHref={withShellParams("/redistribution")}
          backLabel="Return to Redistribution Centre"
        />
      ) : (
        <>
          {/* 5 KPI Summary Cards */}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-5">
            <KpiStatCard
              label="Pending Approval"
              value={tabCounts.PENDING_APPROVAL}
              sublabel="Awaiting review"
              tone={tabCounts.PENDING_APPROVAL > 0 ? "caution" : "healthy"}
              icon={Clock}
              provenance="VERIFIED"
            />
            <KpiStatCard
              label="Reserved"
              value={tabCounts.RESERVED}
              sublabel="Ready for dispatch"
              tone="surplus"
              icon={Lock}
              provenance="VERIFIED"
            />
            <KpiStatCard
              label="In Transit / Dispatched"
              value={tabCounts.IN_TRANSIT}
              sublabel="Active shipments"
              tone="warning"
              icon={Truck}
              provenance="VERIFIED"
            />
            <KpiStatCard
              label="Partial Delivery"
              value={tabCounts.PARTIALLY_RECEIVED}
              sublabel="Open balance remaining"
              tone={tabCounts.PARTIALLY_RECEIVED > 0 ? "caution" : "neutral"}
              icon={AlertTriangle}
              provenance="VERIFIED"
            />
            <KpiStatCard
              label="Completed"
              value={tabCounts.COMPLETED}
              sublabel="Reconciled into inventory"
              tone="healthy"
              icon={PackageCheck}
              provenance="VERIFIED"
            />
          </div>

          {/* Lifecycle Tabs & Filter Controls */}
          <Card>
            <CardContent className="space-y-3 p-4">
              <div
                role="tablist"
                aria-label="Transfer lifecycle filter tabs"
                className="flex flex-wrap items-center gap-1.5"
              >
                {(
                  [
                    { id: "ALL" as const, label: "All Transfers" },
                    { id: "PENDING_APPROVAL" as const, label: "Pending Approval" },
                    { id: "RESERVED" as const, label: "Reserved" },
                    { id: "IN_TRANSIT" as const, label: "Dispatched / Transit" },
                    {
                      id: "PARTIALLY_RECEIVED" as const,
                      label: "Partial Delivery",
                    },
                    { id: "COMPLETED" as const, label: "Completed" },
                    {
                      id: "CLOSED_OR_REJECTED" as const,
                      label: "Rejected / Closed",
                    },
                  ] as const
                ).map((item) => {
                  const active = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setTab(item.id)}
                      className={cn(
                        "inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]",
                        active
                          ? "border-[#2563EB] bg-[#EFF6FF] text-[#1E40AF]"
                          : "border-[#E2E8F0] bg-white text-[#475569] hover:bg-[#F8FAFC]",
                      )}
                    >
                      <span>{item.label}</span>
                      <span
                        className={cn(
                          "mb-tabular rounded-full px-1.5 py-0.5 text-[10px] font-semibold",
                          active
                            ? "bg-[#2563EB] text-white"
                            : "bg-[#F1F5F9] text-[#334155]",
                        )}
                      >
                        {tabCounts[item.id]}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[#F1F5F9] pt-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute left-2.5 top-2.5 size-3.5 text-[#64748B]"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search code, batch, facility, medicine..."
                      aria-label="Search transfers"
                      className="h-8 w-64 rounded-md border border-[#CBD5E1] bg-white pl-8 pr-2.5 text-xs text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
                    />
                  </div>

                  <select
                    aria-label="Filter by emergency priority"
                    value={priority}
                    onChange={(e) =>
                      setPriority(e.target.value as UrgencyTier | "ALL")
                    }
                    className="h-8 rounded-md border border-[#CBD5E1] bg-white px-2.5 text-xs text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
                  >
                    <option value="ALL">All Priorities</option>
                    <option value="CRITICAL_IMMINENT">Tier 1 · Imminent</option>
                    <option value="HIGH">Tier 2 · High</option>
                    <option value="MODERATE">Tier 3 · Moderate</option>
                    <option value="LOW">Tier 4 · Low</option>
                  </select>

                  {shellFacilityId ? (
                    <select
                      aria-label="Filter by facility direction"
                      value={facilityRole}
                      onChange={(e) =>
                        setFacilityRole(e.target.value as FacilityScopeRoleFilter)
                      }
                      className="h-8 rounded-md border border-[#CBD5E1] bg-white px-2.5 text-xs text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
                    >
                      <option value="ALL">Donor or Recipient</option>
                      <option value="DONOR">Outbound (Donor)</option>
                      <option value="RECIPIENT">Inbound (Recipient)</option>
                    </select>
                  ) : null}
                </div>

                {hasFilters ? (
                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={() => {
                      setTab("ALL");
                      setPriority("ALL");
                      setFacilityRole("ALL");
                      setSearchQuery("");
                    }}
                  >
                    <FilterX className="size-3.5" aria-hidden="true" />
                    <span>Reset Filters</span>
                  </Button>
                ) : null}
              </div>
            </CardContent>
          </Card>

          {/* Main Table + Optional Quick-Inspect Split */}
          <div
            className={cn(
              "grid gap-5",
              inspectedRecord ? "grid-cols-1 xl:grid-cols-12" : "grid-cols-1",
            )}
          >
            <div className={inspectedRecord ? "xl:col-span-8" : ""}>
              {filteredTransfers.length === 0 ? (
                <EmptyState
                  variant={sortedAll.length === 0 ? "default" : "filtered"}
                  title={
                    sortedAll.length === 0
                      ? "No transfers recorded in this facility scope"
                      : "No transfers match active filters"
                  }
                  description={
                    sortedAll.length === 0
                      ? "Create a transfer proposal from Redistribution Centre to start the approval and tracking pipeline."
                      : "Adjust your lifecycle tab, priority filter, or search term."
                  }
                  actionLabel={
                    hasFilters ? "Clear Active Filters" : "Go to Redistribution"
                  }
                  onAction={
                    hasFilters
                      ? () => {
                          setTab("ALL");
                          setPriority("ALL");
                          setFacilityRole("ALL");
                          setSearchQuery("");
                        }
                      : undefined
                  }
                />
              ) : (
                <DataTable
                  data={filteredTransfers}
                  columns={columns}
                  getRowId={(row) => row.transfer.id}
                  selectedRowId={inspectedRecord?.transfer.id ?? null}
                  onRowClick={(row) => setInspectedId(row.transfer.id)}
                  caption="Inter-facility medicine transfers pipeline"
                  clientPagination
                  defaultPageSize={25}
                  renderMobileCard={(row) => {
                    const receipt = getReceiptStatusMeta(row);
                    const reservation = getReservationStatusMeta(row, asOfIso);
                    return (
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <Link
                              href={withShellParams(
                                `/transfers/${row.transfer.id}`,
                              )}
                              onClick={(e) => e.stopPropagation()}
                              className="mb-mono text-sm font-semibold text-[#1E40AF] hover:underline"
                            >
                              {row.transfer.code}
                            </Link>
                            <p className="text-xs font-medium text-[#0F172A]">
                              {row.medicine.displayName}
                            </p>
                          </div>
                          <TransferStatusBadge
                            status={row.transfer.status}
                            compact
                          />
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#475569]">
                          <UrgencyTierBadge tier={row.priority} compact />
                          <span>
                            {row.donorFacility.code} → {row.recipientFacility.code}
                          </span>
                        </div>

                        <div className="mb-tabular flex flex-wrap justify-between gap-2 text-xs text-[#334155]">
                          <span>
                            Qty: {row.transfer.proposedQuantity} (Rec:{" "}
                            {row.transfer.receivedQuantity})
                          </span>
                          <span>
                            {formatMinorCurrency(
                              row.costSnapshot?.totalCostMinor,
                              row.costSnapshot?.currency ?? "INR",
                            )}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#F1F5F9] pt-2">
                          <StatusBadge
                            tone={reservation.tone}
                            label={reservation.label}
                            compact
                          />
                          {receipt.isPartialDelivery ? (
                            <span className="text-[11px] font-semibold text-[#854D0E]">
                              {receipt.remainingUnreceivedQuantity} open
                            </span>
                          ) : null}
                          <Button size="xs" asChild>
                            <Link
                              href={withShellParams(
                                `/transfers/${row.transfer.id}`,
                              )}
                            >
                              Open Tracking
                            </Link>
                          </Button>
                        </div>
                      </div>
                    );
                  }}
                />
              )}
            </div>

            {inspectedRecord ? (
              <div className="space-y-4 xl:col-span-4">
                <Card>
                  <CardHeader className="py-3.5">
                    <div>
                      <CardTitle className="flex items-center gap-2">
                        <span className="mb-mono">
                          {inspectedRecord.transfer.code}
                        </span>
                        <TransferStatusBadge
                          status={inspectedRecord.transfer.status}
                          compact
                        />
                      </CardTitle>
                      <CardDescription>
                        Quick operational inspector
                      </CardDescription>
                    </div>
                    <button
                      type="button"
                      aria-label="Close quick inspector"
                      onClick={() => setInspectedId(null)}
                      className="rounded p-1 text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
                    >
                      <X className="size-4" aria-hidden="true" />
                    </button>
                  </CardHeader>
                  <CardContent className="space-y-3.5 text-xs">
                    <RejectionReasonBanner record={inspectedRecord} />

                    <div className="rounded border border-[#E2E8F0] bg-[#F8FAFC] p-3 space-y-1">
                      <p className="font-semibold text-[#0F172A]">
                        {inspectedRecord.medicine.displayName}
                      </p>
                      <p className="text-[#475569]">
                        {inspectedRecord.donorFacility.code} →{" "}
                        {inspectedRecord.recipientFacility.code}
                      </p>
                      <p className="mb-tabular text-[#334155]">
                        Proposed: {inspectedRecord.transfer.proposedQuantity} ·
                        Approved:{" "}
                        {inspectedRecord.transfer.approvedQuantity ?? "—"} ·
                        Dispatched:{" "}
                        {inspectedRecord.transfer.dispatchedQuantity ?? "—"} ·
                        Received: {inspectedRecord.transfer.receivedQuantity}
                      </p>
                    </div>

                    {(() => {
                      const perms = getTransferActorPermissions(
                        actorScope,
                        inspectedRecord,
                      );
                      return (
                        <div className="flex flex-wrap items-center gap-2">
                          {inspectedRecord.transfer.status ===
                            "PENDING_APPROVAL" && perms.canApprove ? (
                            <>
                              <Button
                                size="xs"
                                onClick={() =>
                                  setModalState({
                                    type: "approve",
                                    record: inspectedRecord,
                                  })
                                }
                              >
                                <CheckCircle2
                                  className="size-3.5"
                                  aria-hidden="true"
                                />
                                <span>Approve</span>
                              </Button>
                              <Button
                                size="xs"
                                variant="destructive"
                                onClick={() =>
                                  setModalState({
                                    type: "reject",
                                    record: inspectedRecord,
                                  })
                                }
                              >
                                <XCircle
                                  className="size-3.5"
                                  aria-hidden="true"
                                />
                                <span>Reject</span>
                              </Button>
                            </>
                          ) : null}

                          {inspectedRecord.transfer.status === "RESERVED" &&
                          perms.canDispatch ? (
                            <Button
                              size="xs"
                              onClick={() =>
                                setModalState({
                                  type: "dispatch",
                                  record: inspectedRecord,
                                })
                              }
                            >
                              <Truck className="size-3.5" aria-hidden="true" />
                              <span>Record Dispatch</span>
                            </Button>
                          ) : null}

                          {perms.canReceive ? (
                            <Button
                              size="xs"
                              onClick={() =>
                                setModalState({
                                  type: "receive",
                                  record: inspectedRecord,
                                })
                              }
                            >
                              <PackageCheck
                                className="size-3.5"
                                aria-hidden="true"
                              />
                              <span>Record Receipt</span>
                            </Button>
                          ) : null}

                          <Button size="xs" variant="outline" asChild>
                            <Link
                              href={withShellParams(
                                `/transfers/${inspectedRecord.transfer.id}`,
                              )}
                            >
                              <span>Open Full Page</span>
                              <ExternalLink
                                className="size-3"
                                aria-hidden="true"
                              />
                            </Link>
                          </Button>
                        </div>
                      );
                    })()}
                  </CardContent>
                </Card>

                <TransferTimeline record={inspectedRecord} compact />
              </div>
            ) : null}
          </div>
        </>
      )}

      {modalState?.type === "approve" ? (
        <ApproveTransferModal
          record={modalState.record}
          fetchImpl={fetchImpl}
          onClose={() => setModalState(null)}
          onConfirmed={handleMutationConfirmed}
        />
      ) : null}

      {modalState?.type === "reject" ? (
        <RejectTransferModal
          record={modalState.record}
          fetchImpl={fetchImpl}
          onClose={() => setModalState(null)}
          onConfirmed={handleMutationConfirmed}
        />
      ) : null}

      {modalState?.type === "dispatch" ? (
        <DispatchTransferModal
          record={modalState.record}
          asOfIso={asOfIso}
          fetchImpl={fetchImpl}
          onClose={() => setModalState(null)}
          onConfirmed={handleMutationConfirmed}
        />
      ) : null}

      {modalState?.type === "receive" ? (
        <ReceiveTransferModal
          record={modalState.record}
          fetchImpl={fetchImpl}
          onClose={() => setModalState(null)}
          onConfirmed={handleMutationConfirmed}
        />
      ) : null}
    </PageContainer>
  );
}
