"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeftRight,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  ExternalLink,
  History,
  Lock,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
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
import { EmptyState } from "@/components/shared/empty-state";
import { ErrorBanner, ErrorState } from "@/components/shared/error-state";
import { PageContainer } from "@/components/shared/page-container";
import { KpiRowSkeleton, Skeleton } from "@/components/shared/skeletons";
import {
  ColdChainBadge,
  CriticalityBadge,
  ProvenanceBadge,
  RouteSourceBadge,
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
  formatDeadlineMargin,
  formatUtcTimestamp,
  getApprovalQueueTabCounts,
  getDispatchStatusMeta,
  getReceiptStatusMeta,
  getReservationStatusMeta,
  getTransferActorPermissions,
  matchesApprovalQueueTab,
  sortTransfersByOperationalPriority,
  TransferApiError,
} from "./api-client";
import {
  ApproveTransferModal,
  RejectTransferModal,
  SubmitProposalModal,
} from "./transfer-modals";
import { TransferRecommendationCard } from "./transfer-recommendation-card";
import { RejectionReasonBanner } from "./transfer-status-cards";
import { TransferTimeline } from "./transfer-timeline";
import type {
  ApprovalQueueTab,
  TransferActorScope,
  TransferDetailPayload,
  TransferListPayload,
  TransferRecordView,
} from "./types";

export interface ApprovalsWorkspaceClientProps {
  actorScope: TransferActorScope;
  facilities: ShellFacilitySummary[];
  initialPayload?: TransferListPayload;
  initialTab?: ApprovalQueueTab;
  initialSelectedId?: string | null;
  fetchImpl?: typeof fetch;
}

export function ApprovalsWorkspaceClient({
  actorScope,
  facilities,
  initialPayload,
  initialTab = "PENDING_APPROVAL",
  initialSelectedId = null,
  fetchImpl,
}: ApprovalsWorkspaceClientProps) {
  const [shellFacilityId, setShellFacilityId] = React.useState<string | null>(null);
  const [activeTab, setActiveTab] = React.useState<ApprovalQueueTab>(initialTab);
  const [priorityFilter, setPriorityFilter] = React.useState<UrgencyTier | "ALL">(
    "ALL",
  );
  const [searchQuery, setSearchQuery] = React.useState("");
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

  const [selectedId, setSelectedId] = React.useState<string | null>(
    initialSelectedId,
  );
  const [detailEnrichment, setDetailEnrichment] = React.useState<{
    id: string;
    detail: TransferDetailPayload;
  } | null>(null);
  const [detailFailedId, setDetailFailedId] = React.useState<string | null>(null);
  const [actionBanner, setActionBanner] = React.useState<string | null>(null);
  const [modalState, setModalState] = React.useState<{
    type: "approve" | "reject" | "submit";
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
              message: "Unable to load transfer approval queue.",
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

  const allTransfers = React.useMemo(() => {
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
    () => getApprovalQueueTabCounts(allTransfers),
    [allTransfers],
  );

  const visibleTransfers = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allTransfers.filter((record) => {
      if (!matchesApprovalQueueTab(record.transfer.status, activeTab)) {
        return false;
      }
      if (priorityFilter !== "ALL" && record.priority !== priorityFilter) {
        return false;
      }
      if (q) {
        const haystack = [
          record.transfer.code,
          record.transfer.id,
          record.donorFacility.code,
          record.donorFacility.name,
          record.recipientFacility.code,
          record.recipientFacility.name,
          record.medicine.canonicalCode,
          record.medicine.displayName,
          record.rejectionReason ?? "",
          record.recommendationSummary?.code ?? "",
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [allTransfers, activeTab, priorityFilter, searchQuery]);

  const selectedBase = React.useMemo(() => {
    if (visibleTransfers.length === 0) return null;
    if (selectedId) {
      const match = visibleTransfers.find((t) => t.transfer.id === selectedId);
      if (match) return match;
    }
    return visibleTransfers[0];
  }, [visibleTransfers, selectedId]);

  // Fetch authoritative detail (events, lineBatches, linked recommendation) for selected item
  React.useEffect(() => {
    if (!selectedBase || initialPayload) return;
    const targetId = selectedBase.transfer.id;
    if (detailEnrichment?.id === targetId || detailFailedId === targetId) return;

    let cancelled = false;

    fetchTransferDetail({
      id: targetId,
      asOf: actorScope.scenarioAsOf,
      fetchImpl,
    })
      .then((detail) => {
        if (!cancelled) {
          setDetailEnrichment({ id: targetId, detail });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setDetailFailedId(targetId);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    actorScope.scenarioAsOf,
    detailEnrichment?.id,
    detailFailedId,
    fetchImpl,
    initialPayload,
    selectedBase,
  ]);

  const isSyncingSelectedDetail =
    !initialPayload &&
    Boolean(selectedBase) &&
    detailEnrichment?.id !== selectedBase?.transfer.id &&
    detailFailedId !== selectedBase?.transfer.id;

  const selectedRecord = React.useMemo(() => {
    if (!selectedBase) return null;
    if (detailEnrichment?.id === selectedBase.transfer.id) {
      return detailEnrichment.detail.transfer;
    }
    return selectedBase;
  }, [selectedBase, detailEnrichment]);

  const selectedRecommendationDetail =
    selectedBase && detailEnrichment?.id === selectedBase.transfer.id
      ? detailEnrichment.detail.recommendationDetail ?? null
      : null;

  const pendingAuthorisedCount = React.useMemo(
    () =>
      allTransfers.filter(
        (t) =>
          t.transfer.status === "PENDING_APPROVAL" &&
          getTransferActorPermissions(actorScope, t).canApprove,
      ).length,
    [allTransfers, actorScope],
  );

  const urgentPendingCount = React.useMemo(
    () =>
      allTransfers.filter(
        (t) =>
          t.transfer.status === "PENDING_APPROVAL" &&
          (t.priority === "CRITICAL_IMMINENT" || t.priority === "HIGH"),
      ).length,
    [allTransfers],
  );

  const reservedCount = React.useMemo(
    () => allTransfers.filter((t) => t.transfer.status === "RESERVED").length,
    [allTransfers],
  );

  const asOfIso = payload?.asOf ?? actorScope.scenarioAsOf;

  async function handleMutationConfirmed(
    updated: TransferRecordView,
    message: string,
  ) {
    const targetId = updated.transfer.id;
    setModalState(null);
    setActionBanner(message);
    setSelectedId(targetId);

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
    setDetailFailedId(null);
    setRefreshTick((t) => t + 1);
  }

  const activeFacilityName = shellFacilityId
    ? facilities.find((f) => f.id === shellFacilityId)?.code ?? "Scoped Facility"
    : actorScope.isAdmin
      ? "All Network Facilities"
      : `${facilities.length} Authorised Facility(ies)`;

  const selectedPermissions = selectedRecord
    ? getTransferActorPermissions(actorScope, selectedRecord)
    : null;

  return (
    <PageContainer
      title="Transfer Approval Queue"
      description="Review redistribution transfer proposals, enforce donor-side separation of duties, reserve FEFO stock atomically, and inspect approval/rejection history."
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
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setDetailEnrichment(null);
              setDetailFailedId(null);
              setRefreshTick((t) => t + 1);
            }}
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
            <span>Refresh Queue</span>
          </Button>
          <Button variant="outline" size="sm" asChild>
            <Link href={withShellParams("/transfers")}>
              <ClipboardCheck className="size-3.5" aria-hidden="true" />
              <span>Transfers Pipeline</span>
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
              selectedRecord ? (
                <Button variant="outline" size="xs" asChild>
                  <Link href={withShellParams(`/transfers/${selectedRecord.transfer.id}`)}>
                    Open Transfer Detail
                  </Link>
                </Button>
              ) : null
            }
          />
        ) : null
      }
    >
      <ShellSyncBridge
        breadcrumbKey="/approvals"
        breadcrumbLabel="Approvals"
        onSync={handleShellSync}
      />

      {isLoading ? (
        <div className="space-y-5">
          <KpiRowSkeleton count={4} />
          <Skeleton className="h-96 rounded-lg" />
        </div>
      ) : loadError ? (
        <ErrorState
          kind={loadError.kind}
          code={loadError.code}
          requestId={loadError.requestId}
          title={
            loadError.unmounted
              ? "Transfer approval endpoints await Phase 4A backend mount"
              : undefined
          }
          message={loadError.message}
          onRetry={() => setRefreshTick((t) => t + 1)}
          backHref={withShellParams("/redistribution")}
          backLabel="Return to Redistribution Centre"
        />
      ) : (
        <>
          {/* 4 KPI Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiStatCard
              label="Pending Approval Queue"
              value={tabCounts.PENDING_APPROVAL}
              unit="requests"
              sublabel={`${pendingAuthorisedCount} actionable by you`}
              tone={tabCounts.PENDING_APPROVAL > 0 ? "caution" : "healthy"}
              icon={Clock}
              provenance="VERIFIED"
            />
            <KpiStatCard
              label="Tier 1 / 2 Urgent Pending"
              value={urgentPendingCount}
              unit="urgent"
              sublabel="Emergency & high-priority queue"
              tone={urgentPendingCount > 0 ? "critical" : "healthy"}
              icon={ShieldAlert}
              provenance="VERIFIED"
            />
            <KpiStatCard
              label="Reserved & Ready"
              value={reservedCount}
              unit="transfers"
              sublabel="FEFO donor stock locked"
              tone="surplus"
              icon={Lock}
              provenance="VERIFIED"
            />
            <KpiStatCard
              label="Rejected Proposals"
              value={tabCounts.REJECTED}
              unit="declined"
              sublabel="Click to inspect recorded reasons"
              tone={tabCounts.REJECTED > 0 ? "critical" : "neutral"}
              icon={XCircle}
              provenance="VERIFIED"
            />
          </div>

          {/* Queue Tabs & Filter Bar */}
          <Card>
            <CardContent className="space-y-4 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div
                  role="tablist"
                  aria-label="Approval queue stages"
                  className="flex flex-wrap items-center gap-1.5"
                >
                  {(
                    [
                      {
                        id: "PENDING_APPROVAL" as const,
                        label: "Pending Approval",
                        count: tabCounts.PENDING_APPROVAL,
                      },
                      {
                        id: "PROPOSED" as const,
                        label: "Awaiting Submission",
                        count: tabCounts.PROPOSED,
                      },
                      {
                        id: "DECISION_HISTORY" as const,
                        label: "Approval History",
                        count: tabCounts.DECISION_HISTORY,
                      },
                      {
                        id: "REJECTED" as const,
                        label: "Rejected Reasons",
                        count: tabCounts.REJECTED,
                      },
                    ] as const
                  ).map((tab) => {
                    const active = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setActiveTab(tab.id)}
                        className={cn(
                          "inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]",
                          active
                            ? "border-[#2563EB] bg-[#EFF6FF] text-[#1E40AF]"
                            : "border-[#E2E8F0] bg-white text-[#475569] hover:bg-[#F8FAFC]",
                        )}
                      >
                        <span>{tab.label}</span>
                        <span
                          className={cn(
                            "mb-tabular rounded-full px-1.5 py-0.5 text-[10px] font-semibold",
                            active
                              ? "bg-[#2563EB] text-white"
                              : "bg-[#F1F5F9] text-[#334155]",
                          )}
                        >
                          {tab.count}
                        </span>
                      </button>
                    );
                  })}
                </div>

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
                      placeholder="Search code, medicine, facility..."
                      aria-label="Search approval queue"
                      className="h-8 w-56 rounded-md border border-[#CBD5E1] bg-white pl-8 pr-2.5 text-xs text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
                    />
                  </div>

                  <select
                    aria-label="Filter by emergency priority"
                    value={priorityFilter}
                    onChange={(e) =>
                      setPriorityFilter(e.target.value as UrgencyTier | "ALL")
                    }
                    className="h-8 rounded-md border border-[#CBD5E1] bg-white px-2.5 text-xs text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
                  >
                    <option value="ALL">All Priorities</option>
                    <option value="CRITICAL_IMMINENT">Tier 1 · Imminent</option>
                    <option value="HIGH">Tier 2 · High</option>
                    <option value="MODERATE">Tier 3 · Moderate</option>
                    <option value="LOW">Tier 4 · Low</option>
                  </select>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Split-Pane Queue + Proposal Review Inspector */}
          {visibleTransfers.length === 0 ? (
            <EmptyState
              variant={allTransfers.length === 0 ? "healthy" : "filtered"}
              headingLevel="h2"
              title={
                activeTab === "PENDING_APPROVAL" && allTransfers.length > 0
                  ? "No proposals awaiting approval in this scope"
                  : undefined
              }
              description={
                activeTab === "PENDING_APPROVAL"
                  ? "All pending transfer proposals have been reviewed. Switch to Approval History or Rejected Reasons to inspect past decisions."
                  : "No transfer records match your current tab or search filter."
              }
              actionLabel={
                searchQuery || priorityFilter !== "ALL"
                  ? "Clear Filters"
                  : activeTab !== "DECISION_HISTORY"
                    ? "View Approval History"
                    : undefined
              }
              onAction={
                searchQuery || priorityFilter !== "ALL"
                  ? () => {
                      setSearchQuery("");
                      setPriorityFilter("ALL");
                    }
                  : activeTab !== "DECISION_HISTORY"
                    ? () => setActiveTab("DECISION_HISTORY")
                    : undefined
              }
            />
          ) : (
            <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
              {/* Left Queue Table / List */}
              <div className="space-y-3 xl:col-span-7">
                <Card>
                  <CardHeader className="py-3.5">
                    <div>
                      <CardTitle>
                        {activeTab === "PENDING_APPROVAL"
                          ? "Pending Approval Queue"
                          : activeTab === "PROPOSED"
                            ? "Draft Proposals Awaiting Submission"
                            : activeTab === "REJECTED"
                              ? "Rejected Proposals & Recorded Reasons"
                              : "Approval & Lifecycle Decision History"}
                      </CardTitle>
                      <CardDescription>
                        Sorted deterministically by emergency tier then delivery
                        deadline ({visibleTransfers.length} shown)
                      </CardDescription>
                    </div>
                  </CardHeader>
                  <CardContent className="p-0">
                    <div className="divide-y divide-[#E2E8F0]">
                      {visibleTransfers.map((item) => {
                        const selected =
                          selectedRecord?.transfer.id === item.transfer.id;
                        const perms = getTransferActorPermissions(
                          actorScope,
                          item,
                        );
                        const margin = computeEtaDeadlineMarginMinutes(
                          item.transfer.estimatedArrivalAt,
                          item.transfer.requiredBy,
                        );
                        const reservation = getReservationStatusMeta(
                          item,
                          asOfIso,
                        );

                        return (
                          <div
                            key={item.transfer.id}
                            className={cn(
                              "flex flex-col gap-3 p-4 transition-colors",
                              selected ? "bg-[#EFF6FF]/70" : "hover:bg-[#F8FAFC]",
                            )}
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setSelectedId(item.transfer.id)}
                                    className="mb-mono text-sm font-semibold text-[#1E40AF] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] rounded"
                                  >
                                    {item.transfer.code}
                                  </button>
                                  <UrgencyTierBadge tier={item.priority} compact />
                                  <TransferStatusBadge
                                    status={item.transfer.status}
                                    compact
                                  />
                                  {item.medicine.storageRequirements.some((r) =>
                                    r.toUpperCase().includes("COLD"),
                                  ) ? (
                                    <ColdChainBadge
                                      requirement="COLD_CHAIN"
                                      compact
                                    />
                                  ) : null}
                                </div>

                                <p className="text-sm font-medium text-[#0F172A]">
                                  {item.medicine.displayName}{" "}
                                  <span className="mb-mono text-xs text-[#64748B]">
                                    ({item.medicine.canonicalCode})
                                  </span>
                                </p>

                                <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#475569]">
                                  <span className="font-semibold text-[#0F172A]">
                                    {item.donorFacility.code}
                                  </span>
                                  <span className="text-[#64748B]">
                                    ({item.donorFacility.name})
                                  </span>
                                  <ArrowRight
                                    className="size-3.5 text-[#64748B]"
                                    aria-hidden="true"
                                  />
                                  <span className="font-semibold text-[#0F172A]">
                                    {item.recipientFacility.code}
                                  </span>
                                  <span className="text-[#64748B]">
                                    ({item.recipientFacility.name})
                                  </span>
                                </div>
                              </div>

                              <div className="text-right">
                                <p className="mb-tabular text-sm font-bold text-[#0F172A]">
                                  {item.transfer.proposedQuantity}{" "}
                                  {item.medicine.unitOfMeasure}
                                </p>
                                <p className="mb-tabular text-[11px] text-[#64748B]">
                                  Cost:{" "}
                                  {formatMinorCurrency(
                                    item.costSnapshot?.totalCostMinor,
                                    item.costSnapshot?.currency ?? "INR",
                                  )}
                                </p>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#F1F5F9] pt-2.5 text-xs">
                              <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#475569]">
                                <StatusBadge
                                  tone={reservation.tone}
                                  label={`Reservation: ${reservation.label}`}
                                  compact
                                />
                                <span
                                  className={cn(
                                    "mb-tabular",
                                    margin !== null && margin < 0
                                      ? "font-semibold text-[#991B1B]"
                                      : "text-[#475569]",
                                  )}
                                >
                                  Deadline: {formatDeadlineMargin(margin)}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5">
                                {item.transfer.status === "PENDING_APPROVAL" &&
                                perms.canApprove ? (
                                  <>
                                    <Button
                                      size="xs"
                                      onClick={() =>
                                        setModalState({
                                          type: "approve",
                                          record: item,
                                        })
                                      }
                                    >
                                      Approve
                                    </Button>
                                    <Button
                                      size="xs"
                                      variant="outline"
                                      onClick={() =>
                                        setModalState({
                                          type: "reject",
                                          record: item,
                                        })
                                      }
                                    >
                                      Reject
                                    </Button>
                                  </>
                                ) : null}
                                {item.transfer.status === "PROPOSED" &&
                                perms.canSubmit ? (
                                  <Button
                                    size="xs"
                                    onClick={() =>
                                      setModalState({
                                        type: "submit",
                                        record: item,
                                      })
                                    }
                                  >
                                    Submit
                                  </Button>
                                ) : null}
                                <Button
                                  size="xs"
                                  variant={selected ? "navy" : "outline"}
                                  onClick={() => setSelectedId(item.transfer.id)}
                                >
                                  {item.transfer.status === "REJECTED"
                                    ? "Inspect Reason"
                                    : selected
                                      ? "Reviewing"
                                      : "Review Proposal"}
                                </Button>
                                <Button size="xs" variant="ghost" asChild>
                                  <Link
                                    href={withShellParams(
                                      `/transfers/${item.transfer.id}`,
                                    )}
                                  >
                                    <span>Tracking</span>
                                    <ExternalLink
                                      className="size-3"
                                      aria-hidden="true"
                                    />
                                  </Link>
                                </Button>
                              </div>
                            </div>

                            {item.transfer.status === "REJECTED" &&
                            item.rejectionReason ? (
                              <div className="rounded border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-1.5 text-xs text-[#991B1B]">
                                <strong>Rejection Reason:</strong>{" "}
                                {item.rejectionReason}
                              </div>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  </CardContent>
                </Card>
              </div>

              {/* Right Proposal Review Inspector */}
              <div className="space-y-4 xl:col-span-5">
                {selectedRecord && selectedPermissions ? (
                  <>
                    <Card>
                      <CardHeader className="py-4">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="mb-mono text-base font-bold text-[#0F172A]">
                              {selectedRecord.transfer.code}
                            </span>
                            <TransferStatusBadge
                              status={selectedRecord.transfer.status}
                            />
                            <UrgencyTierBadge
                              tier={selectedRecord.priority}
                              compact
                            />
                          </div>
                          <CardDescription>
                            Proposal review &amp; authorization readiness
                            {isSyncingSelectedDetail
                              ? " · Syncing live details..."
                              : ""}
                          </CardDescription>
                        </div>
                        <Button variant="outline" size="xs" asChild>
                          <Link
                            href={withShellParams(
                              `/transfers/${selectedRecord.transfer.id}`,
                            )}
                          >
                            <span>Full Lifecycle</span>
                            <ExternalLink className="size-3" aria-hidden="true" />
                          </Link>
                        </Button>
                      </CardHeader>

                      <CardContent className="space-y-4">
                        {/* Rejection banner if rejected */}
                        <RejectionReasonBanner record={selectedRecord} />

                        {/* Donor -> Recipient + Medicine */}
                        <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[#0F172A]">
                              {selectedRecord.medicine.displayName}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <CriticalityBadge
                                criticality={selectedRecord.medicine.criticality}
                                compact
                              />
                              <ColdChainBadge
                                requirement={
                                  selectedRecord.medicine.storageRequirements[0] ??
                                  "AMBIENT"
                                }
                                compact
                              />
                            </div>
                          </div>
                          <p className="text-xs text-[#475569]">
                            {selectedRecord.donorFacility.code} (
                            {selectedRecord.donorFacility.name}) →{" "}
                            {selectedRecord.recipientFacility.code} (
                            {selectedRecord.recipientFacility.name})
                          </p>
                          <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
                            <div className="rounded border border-[#E2E8F0] bg-white px-2.5 py-1.5">
                              <span className="text-[11px] text-[#64748B]">
                                Proposed / Approved
                              </span>
                              <p className="mb-tabular font-semibold text-[#0F172A]">
                                {selectedRecord.transfer.proposedQuantity} /{" "}
                                {selectedRecord.transfer.approvedQuantity ?? "—"}{" "}
                                {selectedRecord.medicine.unitOfMeasure}
                              </p>
                            </div>
                            <div className="rounded border border-[#E2E8F0] bg-white px-2.5 py-1.5">
                              <span className="text-[11px] text-[#64748B]">
                                Dispatched / Received
                              </span>
                              <p className="mb-tabular font-semibold text-[#0F172A]">
                                {selectedRecord.transfer.dispatchedQuantity ?? "—"}{" "}
                                / {selectedRecord.transfer.receivedQuantity}{" "}
                                {selectedRecord.medicine.unitOfMeasure}
                              </p>
                            </div>
                          </div>
                        </div>

                        {/* ETA, Deadline, Route & Cost Summary */}
                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 text-xs">
                          <div className="rounded border border-[#E2E8F0] p-2.5">
                            <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
                              ETA vs Delivery Deadline
                            </span>
                            <p className="mb-tabular mt-1 font-semibold text-[#0F172A]">
                              ETA:{" "}
                              {formatUtcTimestamp(
                                selectedRecord.transfer.estimatedArrivalAt,
                              )}
                            </p>
                            <p className="mb-tabular text-[#475569]">
                              Due:{" "}
                              {formatUtcTimestamp(
                                selectedRecord.transfer.requiredBy,
                              )}
                            </p>
                          </div>

                          <div className="rounded border border-[#E2E8F0] p-2.5">
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
                                Route &amp; Cost
                              </span>
                              <ProvenanceBadge provenance="SIMULATED" compact />
                            </div>
                            <p className="mb-tabular mt-1 font-semibold text-[#0F172A]">
                              {formatMinorCurrency(
                                selectedRecord.costSnapshot?.totalCostMinor,
                                selectedRecord.costSnapshot?.currency ?? "INR",
                              )}
                            </p>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#475569]">
                              <span>
                                {selectedRecord.routeSnapshot?.roadDistanceKm !=
                                null
                                  ? `${selectedRecord.routeSnapshot.roadDistanceKm.toFixed(1)} km road`
                                  : "Route snapshot"}
                              </span>
                              {selectedRecord.routeSnapshot ? (
                                <RouteSourceBadge
                                  source={
                                    selectedRecord.routeSnapshot.source ===
                                      "CACHE" &&
                                    selectedRecord.routeSnapshot.originalSource
                                      ? selectedRecord.routeSnapshot
                                          .originalSource
                                      : selectedRecord.routeSnapshot.source
                                  }
                                  compact
                                />
                              ) : null}
                            </div>
                          </div>
                        </div>

                        {/* 3-Axis Status Snapshot */}
                        <div className="grid grid-cols-3 gap-2 text-[11px]">
                          {(
                            [
                              {
                                label: "Reservation",
                                meta: getReservationStatusMeta(
                                  selectedRecord,
                                  asOfIso,
                                ),
                              },
                              {
                                label: "Dispatch",
                                meta: getDispatchStatusMeta(selectedRecord),
                              },
                              {
                                label: "Receipt",
                                meta: getReceiptStatusMeta(selectedRecord),
                              },
                            ] as const
                          ).map(({ label, meta }) => (
                            <div
                              key={label}
                              className="rounded border border-[#E2E8F0] bg-[#F8FAFC] p-2"
                            >
                              <span className="block font-semibold uppercase tracking-[0.04em] text-[#64748B]">
                                {label}
                              </span>
                              <div className="mt-1">
                                <StatusBadge
                                  tone={meta.tone}
                                  label={meta.label}
                                  compact
                                />
                              </div>
                            </div>
                          ))}
                        </div>

                        {/* Batches Preview */}
                        <div className="space-y-1.5">
                          <h4 className="text-xs font-semibold uppercase tracking-[0.04em] text-[#475569]">
                            Batch Allocations
                          </h4>
                          {selectedRecord.lineBatches.length > 0 ? (
                            <div className="divide-y divide-[#E2E8F0] rounded-md border border-[#E2E8F0] text-xs">
                              {selectedRecord.lineBatches.map((line) => (
                                <div
                                  key={line.id || line.donorBatchId}
                                  className="flex items-center justify-between px-3 py-2"
                                >
                                  <div>
                                    <span className="mb-mono font-semibold text-[#0F172A]">
                                      {line.batchNumberSnapshot}
                                    </span>
                                    <span className="ml-2 text-[#64748B]">
                                      Exp: {line.batchExpirySnapshot || "—"}
                                    </span>
                                  </div>
                                  <span className="mb-tabular font-semibold text-[#0F172A]">
                                    {line.allocatedQuantity}{" "}
                                    {selectedRecord.medicine.unitOfMeasure}
                                  </span>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <p className="rounded-md border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2 text-xs text-[#64748B]">
                              FEFO donor batches are allocated and locked
                              atomically inside PostgreSQL when approved.
                            </p>
                          )}
                        </div>

                        {/* Separation of Duties & Authority Check */}
                        <div
                          className={cn(
                            "rounded-md border p-3 text-xs",
                            selectedPermissions.canApprove ||
                              selectedPermissions.canSubmit
                              ? "border-[#BBF7D0] bg-[#F0FDF4] text-[#166534]"
                              : "border-[#FED7AA] bg-[#FFF7ED] text-[#9A3412]",
                          )}
                        >
                          <div className="flex items-start gap-2">
                            {selectedPermissions.canApprove ||
                            selectedPermissions.canSubmit ? (
                              <ShieldCheck
                                className="mt-0.5 size-4 shrink-0"
                                aria-hidden="true"
                              />
                            ) : (
                              <ShieldAlert
                                className="mt-0.5 size-4 shrink-0"
                                aria-hidden="true"
                              />
                            )}
                            <div>
                              <p className="font-semibold">
                                Authorization &amp; Separation-of-Duties Check
                              </p>
                              <p className="mt-0.5 leading-5">
                                {selectedRecord.transfer.status === "PROPOSED"
                                  ? selectedPermissions.reasons.submit
                                  : selectedPermissions.reasons.approve}
                              </p>
                            </div>
                          </div>
                        </div>

                        {/* Action Buttons */}
                        <div className="flex flex-wrap items-center gap-2 border-t border-[#E2E8F0] pt-3">
                          {selectedRecord.transfer.status === "PROPOSED" ? (
                            <Button
                              size="sm"
                              disabled={!selectedPermissions.canSubmit}
                              onClick={() =>
                                setModalState({
                                  type: "submit",
                                  record: selectedRecord,
                                })
                              }
                            >
                              Submit for Approval
                            </Button>
                          ) : null}

                          {selectedRecord.transfer.status ===
                          "PENDING_APPROVAL" ? (
                            <>
                              <Button
                                size="sm"
                                disabled={!selectedPermissions.canApprove}
                                onClick={() =>
                                  setModalState({
                                    type: "approve",
                                    record: selectedRecord,
                                  })
                                }
                              >
                                <CheckCircle2
                                  className="size-3.5"
                                  aria-hidden="true"
                                />
                                <span>Approve &amp; Reserve</span>
                              </Button>
                              <Button
                                size="sm"
                                variant="destructive"
                                disabled={!selectedPermissions.canReject}
                                onClick={() =>
                                  setModalState({
                                    type: "reject",
                                    record: selectedRecord,
                                  })
                                }
                              >
                                <XCircle
                                  className="size-3.5"
                                  aria-hidden="true"
                                />
                                <span>Reject Proposal</span>
                              </Button>
                            </>
                          ) : null}

                          <Button size="sm" variant="outline" asChild>
                            <Link
                              href={withShellParams(
                                `/transfers/${selectedRecord.transfer.id}`,
                              )}
                            >
                              <History className="size-3.5" aria-hidden="true" />
                              <span>Open Dispatch &amp; Tracking</span>
                            </Link>
                          </Button>
                        </div>
                      </CardContent>
                    </Card>

                    <TransferRecommendationCard
                      record={selectedRecord}
                      recommendationDetail={selectedRecommendationDetail}
                      withShellParams={withShellParams}
                    />

                    <TransferTimeline record={selectedRecord} compact />
                  </>
                ) : null}
              </div>
            </div>
          )}
        </>
      )}

      {modalState?.type === "submit" ? (
        <SubmitProposalModal
          record={modalState.record}
          fetchImpl={fetchImpl}
          onClose={() => setModalState(null)}
          onConfirmed={handleMutationConfirmed}
        />
      ) : null}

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
    </PageContainer>
  );
}
