"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Ban,
  Boxes,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  PackageCheck,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Truck,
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
} from "@/components/shared/card";
import { ErrorBanner, ErrorState } from "@/components/shared/error-state";
import { PageContainer } from "@/components/shared/page-container";
import {
  DetailDrawerSkeleton,
  KpiRowSkeleton,
} from "@/components/shared/skeletons";
import {
  ColdChainBadge,
  CriticalityBadge,
  ProvenanceBadge,
  StatusBadge,
  TransferStatusBadge,
  UrgencyTierBadge,
} from "@/components/shared/status-badge";
import type { ShellFacilitySummary } from "@/components/shared/types";
import { cn } from "@/components/shared/utils";
import {
  fetchTransferDetail,
  formatUtcTimestamp,
  getReceiptStatusMeta,
  getTransferActorPermissions,
  TransferApiError,
} from "./api-client";
import {
  ApproveTransferModal,
  CancelOrExceptionModal,
  DispatchTransferModal,
  ReceiveTransferModal,
  RejectTransferModal,
  SubmitProposalModal,
} from "./transfer-modals";
import { TransferRecommendationCard } from "./transfer-recommendation-card";
import {
  PartialDeliveryBanner,
  RejectionReasonBanner,
  SlaAndCostCard,
  ThreeAxisStatusStrip,
  TransferLifecycleStepper,
} from "./transfer-status-cards";
import { TransferTimeline } from "./transfer-timeline";
import type {
  TransferActorScope,
  TransferDetailPayload,
  TransferRecordView,
} from "./types";

export interface TransferDetailClientProps {
  transferId: string;
  actorScope: TransferActorScope;
  facilities: ShellFacilitySummary[];
  initialPayload?: TransferDetailPayload;
  fetchImpl?: typeof fetch;
}

type ActiveModalState =
  | "submit"
  | "approve"
  | "reject"
  | "dispatch"
  | "receive"
  | "cancel"
  | "close-exception"
  | null;

export function TransferDetailClient({
  transferId,
  actorScope,
  facilities,
  initialPayload,
  fetchImpl,
}: TransferDetailClientProps) {
  const [shellFacilityId, setShellFacilityId] = React.useState<string | null>(null);
  const [refreshTick, setRefreshTick] = React.useState(0);
  const requestKey = `${transferId}:${refreshTick}`;

  const [payloadState, setPayloadState] = React.useState<{
    key: string;
    payload: TransferDetailPayload | null;
    error: {
      kind: "error" | "forbidden" | "not_found";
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

  const [activeModal, setActiveModal] = React.useState<ActiveModalState>(null);
  const [actionConfirmation, setActionConfirmation] = React.useState<string | null>(
    null,
  );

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
    if (initialPayload && refreshTick === 0) return;
    let cancelled = false;

    async function load() {
      try {
        const nextPayload = await fetchTransferDetail({
          id: transferId,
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
              kind:
                err.status === 403
                  ? "forbidden"
                  : err.status === 404 && !err.unmountedRoute
                    ? "not_found"
                    : "error",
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
              message: "Unable to load transfer detail.",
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
    transferId,
  ]);

  const isLoading = payloadState.key !== requestKey;
  const payload = payloadState.payload;
  const loadError = payloadState.error;
  const record = payload?.transfer ?? null;
  const asOfIso = payload?.asOf ?? actorScope.scenarioAsOf;

  function handleMutationConfirmed(updated: TransferRecordView, message: string) {
    setActiveModal(null);
    setActionConfirmation(message);

    // Immediately preserve display metadata while re-fetching authoritative state from backend.
    if (payload) {
      setPayloadState((prev) =>
        prev.payload
          ? {
              ...prev,
              payload: {
                ...prev.payload,
                transfer: {
                  ...prev.payload.transfer,
                  ...updated,
                  donorFacility:
                    updated.donorFacility.name.startsWith("Facility ")
                      ? prev.payload.transfer.donorFacility
                      : updated.donorFacility,
                  recipientFacility:
                    updated.recipientFacility.name.startsWith("Facility ")
                      ? prev.payload.transfer.recipientFacility
                      : updated.recipientFacility,
                  medicine: updated.medicine.displayName.startsWith("Medicine ")
                    ? prev.payload.transfer.medicine
                    : updated.medicine,
                },
              },
            }
          : prev,
      );
    }

    setRefreshTick((t) => t + 1);
  }

  function jumpToTimeline() {
    const el = document.getElementById("transfer-audit-timeline");
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const canInspectDonorBatch =
    record !== null &&
    (actorScope.isAdmin ||
      actorScope.facilityIds.includes(record.transfer.donorFacilityId) ||
      facilities.some((f) => f.id === record.transfer.donorFacilityId));

  const canInspectRecipientBatch =
    record !== null &&
    (actorScope.isAdmin ||
      actorScope.facilityIds.includes(record.transfer.recipientFacilityId) ||
      facilities.some((f) => f.id === record.transfer.recipientFacilityId));

  if (isLoading) {
    return (
      <PageContainer
        title="Transfer Tracking & Reconciliation"
        description="Loading authoritative transfer state, FEFO batch manifest, and event timeline..."
      >
        <ShellSyncBridge
          breadcrumbKey={`/transfers/${transferId}`}
          breadcrumbLabel="Transfer Detail"
          onSync={handleShellSync}
        />
        <KpiRowSkeleton count={3} />
        <DetailDrawerSkeleton />
      </PageContainer>
    );
  }

  if (loadError || !record) {
    return (
      <PageContainer title="Transfer Tracking & Reconciliation">
        <ShellSyncBridge
          breadcrumbKey={`/transfers/${transferId}`}
          breadcrumbLabel="Transfer Detail"
          onSync={handleShellSync}
        />
        <ErrorState
          kind={loadError?.kind ?? "error"}
          code={loadError?.code}
          requestId={loadError?.requestId}
          title={
            loadError?.unmounted
              ? "Transfer detail endpoint awaits Phase 4A backend mount"
              : undefined
          }
          message={loadError?.message}
          onRetry={() => setRefreshTick((t) => t + 1)}
          backHref={withShellParams("/transfers")}
          backLabel="Return to Transfers Pipeline"
        />
      </PageContainer>
    );
  }

  const perms = getTransferActorPermissions(actorScope, record);
  const receiptMeta = getReceiptStatusMeta(record);
  const { transfer, donorFacility, recipientFacility, medicine, lineBatches } =
    record;

  const isColdChain = medicine.storageRequirements.some((r) =>
    r.toUpperCase().includes("COLD"),
  );

  // Determine the clearest authorization message for the current lifecycle stage
  let currentStageAuthorityNote = perms.reasons.approve;
  if (transfer.status === "PROPOSED") {
    currentStageAuthorityNote = perms.reasons.submit;
  } else if (transfer.status === "RESERVED") {
    currentStageAuthorityNote = perms.reasons.dispatch;
  } else if (
    transfer.status === "DISPATCHED" ||
    transfer.status === "IN_TRANSIT" ||
    transfer.status === "PARTIALLY_RECEIVED"
  ) {
    currentStageAuthorityNote = perms.reasons.receive;
  } else if (
    transfer.status === "COMPLETED" ||
    transfer.status === "REJECTED" ||
    transfer.status === "CANCELLED" ||
    transfer.status === "EXCEPTION"
  ) {
    currentStageAuthorityNote = `Transfer is in terminal status ${transfer.status}. All stock ledger entries and transition events remain preserved.`;
  }

  const hasAuthorisedPrimaryAction =
    perms.canSubmit ||
    perms.canApprove ||
    perms.canDispatch ||
    perms.canReceive;

  return (
    <PageContainer
      title={`Transfer ${transfer.code}`}
      description={`${donorFacility.code} (${donorFacility.name}) → ${recipientFacility.code} (${recipientFacility.name}) · ${medicine.displayName}`}
      provenance="VERIFIED"
      badge={
        <div className="flex flex-wrap items-center gap-2">
          <TransferStatusBadge status={transfer.status} />
          <UrgencyTierBadge tier={record.priority} compact />
          {isColdChain ? (
            <ColdChainBadge requirement="COLD_CHAIN" compact />
          ) : null}
        </div>
      }
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link href={withShellParams("/transfers")}>
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              <span>Transfers</span>
            </Link>
          </Button>
          <Button variant="outline" size="sm" asChild>
            <Link href={withShellParams("/approvals")}>
              <ClipboardCheck className="size-3.5" aria-hidden="true" />
              <span>Approvals</span>
            </Link>
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setRefreshTick((t) => t + 1)}
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
            <span>Refresh</span>
          </Button>

          {transfer.status === "PROPOSED" ? (
            <Button
              size="sm"
              disabled={!perms.canSubmit}
              onClick={() => setActiveModal("submit")}
            >
              Submit for Approval
            </Button>
          ) : null}

          {transfer.status === "PENDING_APPROVAL" ? (
            <>
              <Button
                size="sm"
                disabled={!perms.canApprove}
                onClick={() => setActiveModal("approve")}
              >
                <CheckCircle2 className="size-3.5" aria-hidden="true" />
                <span>Approve &amp; Reserve</span>
              </Button>
              <Button
                size="sm"
                variant="destructive"
                disabled={!perms.canReject}
                onClick={() => setActiveModal("reject")}
              >
                <XCircle className="size-3.5" aria-hidden="true" />
                <span>Reject</span>
              </Button>
            </>
          ) : null}

          {transfer.status === "RESERVED" ? (
            <Button
              size="sm"
              disabled={!perms.canDispatch}
              onClick={() => setActiveModal("dispatch")}
            >
              <Truck className="size-3.5" aria-hidden="true" />
              <span>Record Dispatch</span>
            </Button>
          ) : null}

          {(transfer.status === "DISPATCHED" ||
            transfer.status === "IN_TRANSIT" ||
            transfer.status === "PARTIALLY_RECEIVED") &&
          receiptMeta.remainingUnreceivedQuantity > 0 ? (
            <Button
              size="sm"
              disabled={!perms.canReceive}
              onClick={() => setActiveModal("receive")}
            >
              <PackageCheck className="size-3.5" aria-hidden="true" />
              <span>Record Receipt</span>
            </Button>
          ) : null}

          {["PROPOSED", "PENDING_APPROVAL", "RESERVED"].includes(
            transfer.status,
          ) ? (
            <Button
              size="sm"
              variant="outline"
              disabled={!perms.canCancel}
              onClick={() => setActiveModal("cancel")}
            >
              <Ban className="size-3.5" aria-hidden="true" />
              <span>Cancel Transfer</span>
            </Button>
          ) : null}

          {["DISPATCHED", "IN_TRANSIT", "PARTIALLY_RECEIVED"].includes(
            transfer.status,
          ) && receiptMeta.remainingUnreceivedQuantity > 0 ? (
            <Button
              size="sm"
              variant="outline"
              disabled={!perms.canCloseException}
              onClick={() => setActiveModal("close-exception")}
            >
              <ShieldAlert className="size-3.5" aria-hidden="true" />
              <span>Close Exception</span>
            </Button>
          ) : null}
        </div>
      }
      banner={
        <div className="space-y-3">
          {actionConfirmation ? (
            <ErrorBanner
              tone="ai"
              title="Backend State Transition Confirmed"
              message={actionConfirmation}
            />
          ) : null}
          <RejectionReasonBanner
            record={record}
            onInspectTimeline={jumpToTimeline}
          />
          <PartialDeliveryBanner
            record={record}
            canReceive={perms.canReceive}
            onRecordRemainingReceipt={() => setActiveModal("receive")}
          />
          {perms.isReservationExpired ? (
            <ErrorBanner
              tone="warning"
              title="Reservation Expired Against Scenario Clock"
              message={`Reservation window expired at ${formatUtcTimestamp(record.reservationExpiresAt)}. Dispatch is blocked (422 RESERVATION_EXPIRED) until cancelled and re-approved.`}
            />
          ) : null}
        </div>
      }
    >
      <ShellSyncBridge
        breadcrumbKey={`/transfers/${transferId}`}
        breadcrumbLabel={transfer.code}
        onSync={handleShellSync}
      />

      {/* Role & Scope Guardrail Explanation Strip */}
      <div
        role="status"
        className={cn(
          "flex flex-col gap-2 rounded-lg border px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between",
          hasAuthorisedPrimaryAction
            ? "border-[#BBF7D0] bg-[#F0FDF4] text-[#166534]"
            : "border-[#E2E8F0] bg-white text-[#334155]",
        )}
      >
        <div className="flex items-start gap-2.5">
          {hasAuthorisedPrimaryAction ? (
            <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          ) : (
            <ShieldAlert
              className="mt-0.5 size-4 shrink-0 text-[#475569]"
              aria-hidden="true"
            />
          )}
          <div>
            <span className="font-semibold">Stage Authority &amp; RBAC Status: </span>
            <span>{currentStageAuthorityNote}</span>
          </div>
        </div>
        <span className="mb-mono shrink-0 text-[11px] text-[#64748B]">
          v{record.version} · ID {transfer.id.slice(0, 8)}
        </span>
      </div>

      {/* 5-Stage Lifecycle Stepper */}
      <TransferLifecycleStepper record={record} />

      {/* Explicit 3-Axis Status Strip (Reservation / Dispatch / Receipt) */}
      <ThreeAxisStatusStrip record={record} asOfIso={asOfIso} />

      {/* 12-Column Split Operational Workspace */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Left 7 Columns: Facilities, Medicine, Quantities, Batch Manifest, Recommendation */}
        <div className="space-y-5 xl:col-span-7">
          {/* Donor, Recipient, Medicine & Quantities */}
          <Card>
            <CardHeader className="py-3.5">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Building2 className="size-4 text-[#1E40AF]" aria-hidden="true" />
                  <span>Donor, Recipient &amp; Medicine Specification</span>
                </CardTitle>
                <CardDescription>
                  Verified facility capabilities, formulation details, and quantity
                  reconciliation counters
                </CardDescription>
              </div>
              <ProvenanceBadge provenance="VERIFIED" compact />
            </CardHeader>

            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#075985]">
                      Donor Facility (Source)
                    </span>
                    <Link
                      href={withShellParams(`/facilities/${donorFacility.id}`)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1E40AF] hover:underline"
                    >
                      <span>View</span>
                      <ExternalLink className="size-3" aria-hidden="true" />
                    </Link>
                  </div>
                  <p className="mt-1 text-sm font-semibold text-[#0F172A]">
                    {donorFacility.code} · {donorFacility.name}
                  </p>
                  <p className="mt-0.5 text-xs text-[#475569]">
                    {donorFacility.type} · Storage:{" "}
                    {donorFacility.storageCapabilities.join(", ") || "AMBIENT"}
                  </p>
                </div>

                <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#9A3412]">
                      Recipient Facility (Destination)
                    </span>
                    <Link
                      href={withShellParams(`/facilities/${recipientFacility.id}`)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1E40AF] hover:underline"
                    >
                      <span>View</span>
                      <ExternalLink className="size-3" aria-hidden="true" />
                    </Link>
                  </div>
                  <p className="mt-1 text-sm font-semibold text-[#0F172A]">
                    {recipientFacility.code} · {recipientFacility.name}
                  </p>
                  <p className="mt-0.5 text-xs text-[#475569]">
                    {recipientFacility.type} · Storage:{" "}
                    {recipientFacility.storageCapabilities.join(", ") || "AMBIENT"}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#E2E8F0] p-3.5">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-[#0F172A]">
                      {medicine.displayName}
                    </span>
                    <span className="mb-mono text-xs text-[#64748B]">
                      {medicine.canonicalCode}
                    </span>
                  </div>
                  <p className="text-xs text-[#475569]">
                    {medicine.genericName}
                    {medicine.strength ? ` · ${medicine.strength}` : ""} ·{" "}
                    {medicine.dosageForm} · Unit: {medicine.unitOfMeasure}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <CriticalityBadge criticality={medicine.criticality} compact />
                  <ColdChainBadge
                    requirement={medicine.storageRequirements[0] ?? "AMBIENT"}
                    compact
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
                {(
                  [
                    { label: "Proposed", value: transfer.proposedQuantity },
                    {
                      label: "Approved",
                      value: transfer.approvedQuantity ?? "—",
                    },
                    {
                      label: "Dispatched",
                      value: transfer.dispatchedQuantity ?? "—",
                    },
                    {
                      label: "Good Rec.",
                      value: receiptMeta.receivedGoodQuantity,
                    },
                    {
                      label: "Damaged",
                      value: receiptMeta.receivedDamagedQuantity,
                    },
                    {
                      label:
                        receiptMeta.discrepancyQuantity > 0
                          ? "Discrepancy"
                          : "Open Transit",
                      value:
                        receiptMeta.discrepancyQuantity > 0
                          ? receiptMeta.discrepancyQuantity
                          : receiptMeta.remainingUnreceivedQuantity,
                    },
                  ] as const
                ).map((cell) => (
                  <div
                    key={cell.label}
                    className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 text-center"
                  >
                    <span className="block text-[10px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
                      {cell.label}
                    </span>
                    <span className="mb-tabular mt-1 block text-base font-bold text-[#0F172A]">
                      {cell.value}
                    </span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Batch Manifest & Partial Receipt Reconciliation Table */}
          <Card>
            <CardHeader className="py-3.5">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Boxes className="size-4 text-[#1E40AF]" aria-hidden="true" />
                  <span>Batch Manifest &amp; Receipt Reconciliation</span>
                </CardTitle>
                <CardDescription>
                  FEFO donor batch snapshots and line-by-line good, damaged, and
                  discrepancy reconciliation
                </CardDescription>
              </div>
              <StatusBadge
                tone={lineBatches.length > 0 ? "healthy" : "caution"}
                label={
                  lineBatches.length > 0
                    ? `${lineBatches.length} Batch Line(s)`
                    : "Awaiting Approval Lock"
                }
                compact
              />
            </CardHeader>

            <CardContent className="p-0">
              {lineBatches.length === 0 ? (
                <div className="p-5 text-xs leading-5 text-[#475569]">
                  {transfer.status === "REJECTED"
                    ? "Proposal was rejected before any donor batch allocations were created."
                    : "No donor batches are locked yet. Upon approval (PENDING_APPROVAL → RESERVED), PostgreSQL atomically selects FEFO-eligible donor batches and creates TransferLineBatch rows."}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="bg-[#F1F5F9] text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]">
                      <tr className="border-b border-[#E2E8F0]">
                        <th className="px-4 py-2.5">Donor Batch</th>
                        <th className="px-3 py-2.5">Expiry Date</th>
                        <th className="px-3 py-2.5 text-right">Allocated</th>
                        <th className="px-3 py-2.5 text-right">Dispatched</th>
                        <th className="px-3 py-2.5 text-right">Good</th>
                        <th className="px-3 py-2.5 text-right">Damaged</th>
                        <th className="px-3 py-2.5 text-right">Discrepancy</th>
                        <th className="px-3 py-2.5 text-right">Open</th>
                        <th className="px-4 py-2.5">Recipient Batch</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {lineBatches.map((line) => {
                        const base =
                          line.dispatchedQuantity || line.allocatedQuantity;
                        const accounted =
                          line.receivedGoodQuantity +
                          line.receivedDamagedQuantity +
                          line.discrepancyQuantity;
                        const open =
                          transfer.status === "RESERVED"
                            ? 0
                            : Math.max(0, base - accounted);

                        return (
                          <tr key={line.id || line.donorBatchId}>
                            <td className="px-4 py-2.5">
                              {canInspectDonorBatch && line.donorBatchId ? (
                                <Link
                                  href={withShellParams(
                                    `/inventory/batches/${line.donorBatchId}`,
                                  )}
                                  className="mb-mono font-semibold text-[#1E40AF] hover:underline"
                                >
                                  {line.batchNumberSnapshot}
                                </Link>
                              ) : (
                                <span className="mb-mono font-semibold text-[#0F172A]">
                                  {line.batchNumberSnapshot}
                                </span>
                              )}
                            </td>
                            <td className="mb-tabular px-3 py-2.5 text-[#475569]">
                              {line.batchExpirySnapshot || "—"}
                            </td>
                            <td className="mb-tabular px-3 py-2.5 text-right font-medium text-[#0F172A]">
                              {line.allocatedQuantity}
                            </td>
                            <td className="mb-tabular px-3 py-2.5 text-right font-medium text-[#0F172A]">
                              {line.dispatchedQuantity}
                            </td>
                            <td className="mb-tabular px-3 py-2.5 text-right font-semibold text-[#166534]">
                              {line.receivedGoodQuantity}
                            </td>
                            <td className="mb-tabular px-3 py-2.5 text-right font-semibold text-[#9A3412]">
                              {line.receivedDamagedQuantity}
                            </td>
                            <td className="mb-tabular px-3 py-2.5 text-right font-semibold text-[#991B1B]">
                              {line.discrepancyQuantity}
                            </td>
                            <td className="mb-tabular px-3 py-2.5 text-right font-semibold text-[#0F172A]">
                              {open}
                            </td>
                            <td className="px-4 py-2.5">
                              {line.recipientBatchId ? (
                                canInspectRecipientBatch ? (
                                  <Link
                                    href={withShellParams(
                                      `/inventory/batches/${line.recipientBatchId}`,
                                    )}
                                    className="mb-mono inline-flex items-center gap-1 text-[#1E40AF] hover:underline"
                                  >
                                    <span>
                                      {line.recipientBatchId.slice(0, 8)}
                                    </span>
                                    <ArrowRight
                                      className="size-3"
                                      aria-hidden="true"
                                    />
                                  </Link>
                                ) : (
                                  <span className="mb-mono text-[#475569]">
                                    {line.recipientBatchId.slice(0, 8)}
                                  </span>
                                )
                              ) : (
                                <span className="text-[#64748B]">Pending</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Linked Recommendation Details */}
          <TransferRecommendationCard
            record={record}
            recommendationDetail={payload?.recommendationDetail ?? null}
            withShellParams={withShellParams}
          />
        </div>

        {/* Right 5 Columns: ETA, Deadline, Cost + Approval History & Timeline */}
        <div className="space-y-5 xl:col-span-5">
          <SlaAndCostCard record={record} asOfIso={asOfIso} />
          <TransferTimeline id="transfer-audit-timeline" record={record} />
        </div>
      </div>

      {/* Modals (all wait for backend confirmation before closing or mutating state) */}
      {activeModal === "submit" ? (
        <SubmitProposalModal
          record={record}
          fetchImpl={fetchImpl}
          onClose={() => setActiveModal(null)}
          onConfirmed={handleMutationConfirmed}
        />
      ) : null}

      {activeModal === "approve" ? (
        <ApproveTransferModal
          record={record}
          fetchImpl={fetchImpl}
          onClose={() => setActiveModal(null)}
          onConfirmed={handleMutationConfirmed}
        />
      ) : null}

      {activeModal === "reject" ? (
        <RejectTransferModal
          record={record}
          fetchImpl={fetchImpl}
          onClose={() => setActiveModal(null)}
          onConfirmed={handleMutationConfirmed}
        />
      ) : null}

      {activeModal === "dispatch" ? (
        <DispatchTransferModal
          record={record}
          asOfIso={asOfIso}
          fetchImpl={fetchImpl}
          onClose={() => setActiveModal(null)}
          onConfirmed={handleMutationConfirmed}
        />
      ) : null}

      {activeModal === "receive" ? (
        <ReceiveTransferModal
          record={record}
          fetchImpl={fetchImpl}
          onClose={() => setActiveModal(null)}
          onConfirmed={handleMutationConfirmed}
        />
      ) : null}

      {activeModal === "cancel" || activeModal === "close-exception" ? (
        <CancelOrExceptionModal
          mode={activeModal}
          record={record}
          fetchImpl={fetchImpl}
          onClose={() => setActiveModal(null)}
          onConfirmed={handleMutationConfirmed}
        />
      ) : null}
    </PageContainer>
  );
}
