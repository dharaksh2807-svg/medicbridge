"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  FileEdit,
  Lock,
  PackageCheck,
  PackagePlus,
  Send,
  ShieldCheck,
  Truck,
} from "lucide-react";
import { Button } from "@/components/shared/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/shared/card";
import { ErrorBanner } from "@/components/shared/error-state";
import {
  ColdChainBadge,
  CriticalityBadge,
  DataQualityBadge,
  ProvenanceBadge,
  StatusBadge,
} from "@/components/shared/status-badge";
import { cn, formatMinorCurrency } from "@/components/shared/utils";
import {
  canActorApprovePO,
  canActorCreateOrSubmitPO,
  canActorReceivePO,
  canActorRejectPO,
  createProcurementIdempotencyKey,
  formatUtcDateTime,
  ProcurementApiError,
  receivePurchaseOrderLines,
  rejectPurchaseOrderRequest,
  transitionPurchaseOrderRequest,
} from "./api-client";
import {
  InboundConfirmationBadge,
  PurchaseOrderStatusBadge,
} from "./procurement-badges";
import type {
  ProcurementActorScope,
  ProcurementDetailResolution,
  PurchaseOrderDTO,
  PurchaseOrderViewRecord,
} from "./types";

export interface PurchaseOrderDetailPanelProps {
  view: PurchaseOrderViewRecord;
  relatedStockContext: ProcurementDetailResolution["relatedStockContext"];
  scope: ProcurementActorScope;
  withShellParams?: (href: string) => string;
  onUpdated: (nextOrder: PurchaseOrderDTO) => void;
}

const LIFECYCLE_STEPS: Array<{
  key: "PROPOSED" | "APPROVED" | "DISPATCHED" | "RECEIVED";
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    key: "PROPOSED",
    title: "1. Proposed Order",
    subtitle: "DRAFT / SUBMITTED · Excluded from confirmed supply",
    icon: FileEdit,
  },
  {
    key: "APPROVED",
    title: "2. Approved Order",
    subtitle: "APPROVED · Confirmed inbound (SoD verified)",
    icon: CheckCircle2,
  },
  {
    key: "DISPATCHED",
    title: "3. Dispatched / Ordered",
    subtitle: "ORDERED · Confirmed inbound in transit",
    icon: Truck,
  },
  {
    key: "RECEIVED",
    title: "4. Received Order",
    subtitle: "RECEIVED · Stock added to facility batches & ledger",
    icon: PackageCheck,
  },
];

function stepState(
  stepKey: "PROPOSED" | "APPROVED" | "DISPATCHED" | "RECEIVED",
  order: PurchaseOrderDTO,
): "done" | "current" | "upcoming" | "bypassed" {
  const rank: Record<PurchaseOrderDTO["status"], number> = {
    DRAFT: 0,
    SUBMITTED: 0,
    APPROVED: 1,
    ORDERED: 2,
    RECEIVED: 3,
  };
  const stepRank: Record<typeof stepKey, number> = {
    PROPOSED: 0,
    APPROVED: 1,
    DISPATCHED: 2,
    RECEIVED: 3,
  };
  const currentRank = rank[order.status];
  const targetRank = stepRank[stepKey];

  if (stepKey === "DISPATCHED" && order.status === "RECEIVED" && !order.orderedAt) {
    return "bypassed";
  }
  if (targetRank < currentRank) return "done";
  if (targetRank === currentRank) return "current";
  return "upcoming";
}

export function PurchaseOrderDetailPanel({
  view,
  relatedStockContext,
  scope,
  withShellParams = (href) => href,
  onUpdated,
}: PurchaseOrderDetailPanelProps) {
  const { order } = view;
  const [modalMode, setModalMode] = React.useState<
    "submit" | "approve" | "reject" | "receive" | null
  >(null);
  const [actionReason, setActionReason] = React.useState("");
  const [receiptLines, setReceiptLines] = React.useState<
    Record<
      string,
      { quantity: number; batchNumber: string; expiryDate: string; include: boolean }
    >
  >({});
  const [busy, setBusy] = React.useState(false);
  const [banner, setBanner] = React.useState<{
    tone: "caution" | "warning" | "critical";
    title: string;
    message: string;
    requestId?: string;
  } | null>(null);

  const canSubmit = canActorCreateOrSubmitPO(scope, order.facilityId);
  const canApprove = canActorApprovePO(scope, order.facilityId, order.createdById);
  const canReject = canActorRejectPO(scope, order.facilityId, order.createdById);
  const canReceive = canActorReceivePO(scope, order.facilityId);
  const isSelfApproverConflict =
    order.status === "SUBMITTED" &&
    order.createdById === scope.userId;

  function openModal(mode: "submit" | "approve" | "reject" | "receive") {
    setBanner(null);
    if (mode === "submit") {
      setActionReason(
        `Submit purchase order ${view.code} for independent approval.`,
      );
    } else if (mode === "approve") {
      setActionReason(
        `Approve purchase order ${view.code} after verifying facility need and supplier terms.`,
      );
    } else if (mode === "reject") {
      setActionReason("");
    } else if (mode === "receive") {
      const initial: Record<
        string,
        { quantity: number; batchNumber: string; expiryDate: string; include: boolean }
      > = {};
      view.lines.forEach((line, idx) => {
        if (line.remainingQuantity > 0) {
          initial[line.id] = {
            quantity: line.remainingQuantity,
            batchNumber: `LOT-${view.code.slice(-4)}-${idx + 1}`,
            expiryDate: "2027-06-30",
            include: true,
          };
        }
      });
      setReceiptLines(initial);
      setActionReason(`Receive supplier delivery for ${view.code}.`);
    }
    setModalMode(mode);
  }

  async function handleConfirmModal(e: React.FormEvent) {
    e.preventDefault();
    if (!modalMode || !actionReason.trim()) return;
    setBusy(true);
    setBanner(null);
    const idempotencyKey = createProcurementIdempotencyKey(`po-${modalMode}`);

    try {
      if (modalMode === "submit" || modalMode === "approve") {
        const updated = await transitionPurchaseOrderRequest({
          id: order.id,
          action: modalMode,
          reason: actionReason.trim(),
          idempotencyKey,
        });
        onUpdated(updated);
        setBanner({
          tone: "caution",
          title:
            modalMode === "submit"
              ? "Purchase Request Submitted"
              : "Purchase Order Approved",
          message:
            modalMode === "submit"
              ? `${view.code} is now SUBMITTED (Proposed — awaiting independent approval).`
              : `${view.code} is now APPROVED and counted as confirmed incoming supply.`,
        });
      } else if (modalMode === "reject") {
        const res = await rejectPurchaseOrderRequest({
          id: order.id,
          reason: actionReason.trim(),
          idempotencyKey,
        });
        if (res.status === "rejected" && res.purchaseOrder) {
          onUpdated(res.purchaseOrder);
        }
        setBanner({
          tone: res.status === "rejected" ? "caution" : "warning",
          title:
            res.status === "rejected"
              ? "Purchase Order Rejected"
              : "PO Rejection Endpoint Pending Phase 4",
          message: res.message,
        });
      } else if (modalMode === "receive") {
        const selectedLines = Object.entries(receiptLines)
          .filter(([, val]) => val.include && val.quantity > 0)
          .map(([lineId, val]) => ({
            lineId,
            quantity: val.quantity,
            batchNumber: val.batchNumber.trim(),
            expiryDate: val.expiryDate,
          }));
        if (selectedLines.length === 0) {
          setBanner({
            tone: "critical",
            title: "No receipt lines selected",
            message: "Select at least one open order line with quantity > 0.",
          });
          setBusy(false);
          return;
        }
        const updated = await receivePurchaseOrderLines({
          id: order.id,
          lines: selectedLines,
          reason: actionReason.trim(),
          idempotencyKey,
        });
        onUpdated(updated);
        setBanner({
          tone: "caution",
          title:
            updated.status === "RECEIVED"
              ? "Purchase Order Fully Received"
              : "Partial Purchase Receipt Recorded",
          message:
            updated.status === "RECEIVED"
              ? `${view.code} is now RECEIVED and batches have been committed to the inventory ledger.`
              : `Partial receipt committed to inventory ledger. Remaining units stay tracked in confirmed inbound.`,
        });
      }
      setModalMode(null);
    } catch (error) {
      if (error instanceof ProcurementApiError) {
        setBanner({
          tone: "critical",
          title: `Action Failed (${error.code})`,
          message: error.message,
          requestId: error.requestId,
        });
      } else {
        setBanner({
          tone: "critical",
          title: "Action Failed",
          message: "Unexpected error while updating purchase order.",
        });
      }
    } finally {
      setBusy(false);
    }
  }

  const partiallyReceived =
    view.totalReceived > 0 && view.totalRemaining > 0;

  return (
    <div className="space-y-5" data-testid="purchase-order-detail-panel">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="outline" size="sm" asChild>
          <Link href={withShellParams("/procurement?tab=orders")}>
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            <span>Back to Procurement Centre</span>
          </Link>
        </Button>

        <div className="flex flex-wrap items-center gap-2">
          {order.status === "DRAFT" ? (
            <Button
              variant="default"
              size="sm"
              disabled={!canSubmit || busy}
              onClick={() => openModal("submit")}
            >
              <Send className="size-3.5" aria-hidden="true" />
              <span>Submit Purchase Request</span>
            </Button>
          ) : null}

          {order.status === "SUBMITTED" ? (
            <>
              <Button
                variant="default"
                size="sm"
                disabled={!canApprove || busy}
                onClick={() => openModal("approve")}
              >
                <CheckCircle2 className="size-3.5" aria-hidden="true" />
                <span>Approve Order</span>
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={!canReject || busy}
                onClick={() => openModal("reject")}
              >
                <Ban className="size-3.5" aria-hidden="true" />
                <span>Reject</span>
              </Button>
            </>
          ) : null}

          {(order.status === "APPROVED" || order.status === "ORDERED") &&
          view.totalRemaining > 0 ? (
            <Button
              variant="default"
              size="sm"
              disabled={!canReceive || busy}
              onClick={() => openModal("receive")}
            >
              <PackagePlus className="size-3.5" aria-hidden="true" />
              <span>Receive Delivery</span>
            </Button>
          ) : null}
        </div>
      </div>

      {banner ? (
        <ErrorBanner
          tone={banner.tone}
          title={banner.title}
          message={banner.message}
          requestId={banner.requestId}
        />
      ) : null}

      {isSelfApproverConflict ? (
        <ErrorBanner
          tone="caution"
          title="Separation of Duties Enforced"
          message="You created this purchase request. A different authorised approver (Facility Manager, another Procurement Officer, or Platform Admin) must approve or reject it."
        />
      ) : null}

      {/* Header & 4-Stage Lifecycle Stepper */}
      <Card>
        <CardHeader className="flex-wrap gap-3">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="mb-mono rounded bg-[#0F172A] px-2.5 py-0.5 text-xs font-semibold text-white">
                {view.code}
              </span>
              <PurchaseOrderStatusBadge
                status={order.status}
                partiallyReceived={partiallyReceived}
              />
              <InboundConfirmationBadge
                confirmed={view.isConfirmedInbound}
                statusLabel={
                  order.status === "RECEIVED"
                    ? "Completed · Received in Stock"
                    : view.isConfirmedInbound
                      ? `Confirmed Inbound (+${view.totalRemaining} remaining)`
                      : "Unconfirmed · Excluded from Supply"
                }
              />
              <ProvenanceBadge provenance="SIMULATED" compact />
            </div>
            <CardTitle className="text-lg">
              {view.supplier?.name ?? `Supplier ${order.supplierId.slice(0, 8)}`}
            </CardTitle>
            <CardDescription className="text-xs">
              Destination Facility:{" "}
              <strong className="text-[#0F172A]">
                {view.facility
                  ? `${view.facility.code} — ${view.facility.name}`
                  : order.facilityId}
              </strong>{" "}
              · Order ID <span className="mb-mono">{order.id}</span>
            </CardDescription>
          </div>
          <div className="text-left sm:text-right">
            <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
              Order Subtotal
            </p>
            <p className="mb-tabular text-2xl font-bold text-[#0F172A]">
              {formatMinorCurrency(order.subtotalMinor, order.currency)}
            </p>
            <p className="text-[11px] text-[#64748B]">
              SYNTHETIC catalog valuation
            </p>
          </div>
        </CardHeader>

        <CardContent className="space-y-5">
          {/* Explicit 4-Stage Stepper: Proposed -> Approved -> Dispatched -> Received */}
          <div
            className="grid gap-3 md:grid-cols-4"
            aria-label="Purchase order lifecycle stages"
          >
            {LIFECYCLE_STEPS.map((step) => {
              const state = stepState(step.key, order);
              const Icon = step.icon;
              return (
                <div
                  key={step.key}
                  className={cn(
                    "rounded-lg border p-3 transition-colors",
                    state === "current"
                      ? "border-[#2563EB] bg-[#EFF6FF]/60"
                      : state === "done"
                        ? "border-[#BBF7D0] bg-[#F0FDF4]/60"
                        : "border-[#E2E8F0] bg-[#F8FAFC]",
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={cn(
                        "flex items-center gap-1.5 text-xs font-semibold",
                        state === "current"
                          ? "text-[#1E40AF]"
                          : state === "done"
                            ? "text-[#166534]"
                            : "text-[#64748B]",
                      )}
                    >
                      <Icon className="size-4 shrink-0" aria-hidden="true" />
                      <span>{step.title}</span>
                    </span>
                    <StatusBadge
                      tone={
                        state === "done"
                          ? "healthy"
                          : state === "current"
                            ? "surplus"
                            : "neutral"
                      }
                      label={
                        state === "done"
                          ? "Done"
                          : state === "current"
                            ? order.status
                            : state === "bypassed"
                              ? "Direct Receipt"
                              : "Pending"
                      }
                      compact
                    />
                  </div>
                  <p className="mt-1.5 text-[11px] leading-4 text-[#475569]">
                    {step.subtitle}
                  </p>
                </div>
              );
            })}
          </div>

          {/* Order Metadata Row */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
                Supplier Lead Time
              </p>
              <p className="mb-tabular mt-1 flex items-center gap-1.5 text-sm font-bold text-[#0F172A]">
                <Clock className="size-4 text-[#2563EB]" aria-hidden="true" />
                <span>
                  {view.supplier ? `${view.supplier.leadTimeDays} days` : "Unknown"}
                </span>
              </p>
            </div>
            <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
                Ordered / Dispatched At
              </p>
              <p className="mb-tabular mt-1 text-xs font-semibold text-[#0F172A]">
                {formatUtcDateTime(order.orderedAt)}
              </p>
            </div>
            <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
                Expected Delivery
              </p>
              <p className="mb-tabular mt-1 flex items-center gap-1.5 text-xs font-semibold text-[#0F172A]">
                <Calendar className="size-3.5 text-[#475569]" aria-hidden="true" />
                <span>{formatUtcDateTime(order.expectedDeliveryAt)}</span>
              </p>
            </div>
            <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
                Receipt Progress
              </p>
              <p className="mb-tabular mt-1 text-sm font-bold text-[#0F172A]">
                {view.totalReceived} / {view.totalOrdered} received
              </p>
              <p className="text-[11px] text-[#475569]">
                {view.totalRemaining} remaining
              </p>
            </div>
          </div>

          {/* Line Items Table */}
          <div className="overflow-x-auto rounded-lg border border-[#E2E8F0]">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="bg-[#F1F5F9]">
                <tr className="border-b border-[#E2E8F0] text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]">
                  <th className="px-3.5 py-2.5">Medicine</th>
                  <th className="px-3.5 py-2.5 text-right">Ordered</th>
                  <th className="px-3.5 py-2.5 text-right">Received</th>
                  <th className="px-3.5 py-2.5 text-right">Remaining</th>
                  <th className="px-3.5 py-2.5 text-right">Pack</th>
                  <th className="px-3.5 py-2.5 text-right">Unit Cost</th>
                  <th className="px-3.5 py-2.5 text-right">Line Subtotal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] bg-white text-[#0F172A]">
                {view.lines.map((line) => (
                  <tr key={line.id}>
                    <td className="px-3.5 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold">
                          {line.medicine?.displayName ?? line.medicineId}
                        </span>
                        {line.medicine ? (
                          <>
                            <CriticalityBadge
                              criticality={line.medicine.criticality}
                              compact
                            />
                            {line.medicine.storageRequirements.map((req) => (
                              <ColdChainBadge
                                key={req}
                                requirement={req}
                                compact
                              />
                            ))}
                          </>
                        ) : null}
                      </div>
                      <p className="mb-mono mt-0.5 text-[11px] text-[#64748B]">
                        {line.medicine?.canonicalCode ?? line.medicineId}
                      </p>
                    </td>
                    <td className="mb-tabular px-3.5 py-3 text-right font-semibold">
                      {line.quantityOrdered.toLocaleString("en-US")}
                    </td>
                    <td className="mb-tabular px-3.5 py-3 text-right text-[#166534]">
                      {line.quantityReceived.toLocaleString("en-US")}
                    </td>
                    <td className="mb-tabular px-3.5 py-3 text-right font-semibold">
                      {line.remainingQuantity.toLocaleString("en-US")}
                    </td>
                    <td className="mb-tabular px-3.5 py-3 text-right text-[#475569]">
                      {line.packSizeSnapshot}
                    </td>
                    <td className="mb-tabular px-3.5 py-3 text-right">
                      {formatMinorCurrency(line.unitCostMinor, order.currency)}
                    </td>
                    <td className="mb-tabular px-3.5 py-3 text-right font-semibold">
                      {formatMinorCurrency(line.lineSubtotalMinor, order.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Facility Stock & Inbound Context */}
      {relatedStockContext ? (
        <Card>
          <CardHeader className="py-3.5">
            <div className="flex items-center gap-2">
              <Building2 className="size-4 text-[#1E40AF]" aria-hidden="true" />
              <div>
                <CardTitle className="text-sm">
                  Facility Replenishment & Inbound Context
                </CardTitle>
                <CardDescription className="text-xs">
                  Live database intelligence snapshot for destination facility.
                </CardDescription>
              </div>
            </div>
            <DataQualityBadge quality={relatedStockContext.dataQuality} compact />
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                <p className="text-[11px] font-semibold uppercase text-[#64748B]">
                  Usable Stock
                </p>
                <p className="mb-tabular mt-1 text-base font-bold text-[#0F172A]">
                  {relatedStockContext.usableAvailableQuantity}
                </p>
              </div>
              <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                <p className="text-[11px] font-semibold uppercase text-[#64748B]">
                  Safety Stock
                </p>
                <p className="mb-tabular mt-1 text-base font-bold text-[#0F172A]">
                  {relatedStockContext.safetyStockQuantity}
                </p>
              </div>
              <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                <p className="text-[11px] font-semibold uppercase text-[#64748B]">
                  Avg Daily Usage
                </p>
                <p className="mb-tabular mt-1 text-base font-bold text-[#0F172A]">
                  {relatedStockContext.averageDailyUsage !== null
                    ? `${relatedStockContext.averageDailyUsage}/d`
                    : "Unknown"}
                </p>
              </div>
              <div className="rounded-md border border-[#BBF7D0] bg-[#F0FDF4]/60 p-3">
                <p className="text-[11px] font-semibold uppercase text-[#166534]">
                  Confirmed Orders
                </p>
                <p className="mb-tabular mt-1 text-base font-bold text-[#166534]">
                  +{relatedStockContext.confirmedIncomingOrdersQuantity}
                </p>
              </div>
              <div className="rounded-md border border-[#BAE6FD] bg-[#F0F9FF]/60 p-3">
                <p className="text-[11px] font-semibold uppercase text-[#075985]">
                  Approved Transfers
                </p>
                <p className="mb-tabular mt-1 text-base font-bold text-[#075985]">
                  +{relatedStockContext.approvedIncomingTransfersQuantity}
                </p>
              </div>
            </div>

            {relatedStockContext.unapprovedItems.length > 0 ? (
              <div className="rounded-md border border-dashed border-[#FED7AA] bg-[#FFF7ED]/70 p-3 text-xs text-[#9A3412]">
                <p className="font-semibold">
                  Excluded Unapproved Pipeline ({relatedStockContext.unapprovedTransfersQuantity} transfer units, {relatedStockContext.unapprovedOrdersQuantity} draft/submitted PO units — 0 counted as guaranteed supply):
                </p>
                <ul className="mt-1 space-y-1">
                  {relatedStockContext.unapprovedItems.map((item) => (
                    <li key={item.id}>
                      <span className="mb-mono font-semibold">
                        {item.referenceCode}
                      </span>{" "}
                      ({item.sourceType} · {item.status}): {item.quantity} units —{" "}
                      {item.note}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {/* Audit / Governance Metadata */}
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4 text-xs text-[#475569]">
          <div className="flex flex-wrap items-center gap-4">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="size-4 text-[#166534]" aria-hidden="true" />
              <span>
                Created By:{" "}
                <span className="mb-mono text-[#0F172A]">
                  {order.createdById.slice(0, 8)}
                </span>
              </span>
            </span>
            <span>
              Approved By:{" "}
              <span className="mb-mono text-[#0F172A]">
                {order.approvedById ? order.approvedById.slice(0, 8) : "Pending"}
              </span>
            </span>
          </div>
          {!canReceive &&
          (order.status === "APPROVED" || order.status === "ORDERED") &&
          view.totalRemaining > 0 ? (
            <span className="flex items-center gap-1.5 text-[#64748B]">
              <Lock className="size-3.5" aria-hidden="true" />
              <span>
                Receipt requires scoped Inventory Officer, Facility Manager, or Platform Admin.
              </span>
            </span>
          ) : null}
        </CardContent>
      </Card>

      {/* Action Modal */}
      {modalMode ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="po-action-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/50 p-4"
        >
          <form
            onSubmit={handleConfirmModal}
            className="max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-lg border border-[#E2E8F0] bg-white p-5 shadow-lg"
          >
            <div className="flex items-start gap-2.5">
              {modalMode === "reject" ? (
                <AlertTriangle
                  className="mt-0.5 size-5 shrink-0 text-[#991B1B]"
                  aria-hidden="true"
                />
              ) : (
                <CheckCircle2
                  className="mt-0.5 size-5 shrink-0 text-[#2563EB]"
                  aria-hidden="true"
                />
              )}
              <div>
                <h3
                  id="po-action-modal-title"
                  className="text-base font-semibold text-[#0F172A]"
                >
                  {modalMode === "submit"
                    ? `Submit Purchase Request ${view.code}`
                    : modalMode === "approve"
                      ? `Approve Purchase Order ${view.code}`
                      : modalMode === "reject"
                        ? `Reject Purchase Order ${view.code}`
                        : `Receive Delivery for ${view.code}`}
                </h3>
                <p className="mt-0.5 text-xs text-[#475569]">
                  {modalMode === "submit"
                    ? "Transitions DRAFT → SUBMITTED. An independent approver is required to approve."
                    : modalMode === "approve"
                      ? "Transitions SUBMITTED → APPROVED with separation-of-duties verification. Remaining units become confirmed inbound supply."
                      : modalMode === "reject"
                        ? "Provide a mandatory operational reason for rejection."
                        : "Commits received batch quantities atomically to facility inventory and append-only ledger."}
                </p>
              </div>
            </div>

            {modalMode === "receive" ? (
              <div className="space-y-3">
                {view.lines
                  .filter((l) => l.remainingQuantity > 0)
                  .map((line) => {
                    const entry = receiptLines[line.id];
                    if (!entry) return null;
                    return (
                      <div
                        key={line.id}
                        className="space-y-2 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <label className="flex items-center gap-2 font-semibold text-[#0F172A]">
                            <input
                              type="checkbox"
                              checked={entry.include}
                              onChange={(e) =>
                                setReceiptLines((prev) => ({
                                  ...prev,
                                  [line.id]: {
                                    ...entry,
                                    include: e.target.checked,
                                  },
                                }))
                              }
                              className="size-4 accent-[#2563EB]"
                            />
                            <span>
                              {line.medicine?.displayName ?? line.medicineId}
                            </span>
                          </label>
                          <span className="mb-tabular text-[#475569]">
                            Remaining: {line.remainingQuantity}
                          </span>
                        </div>
                        <div className="grid gap-2 sm:grid-cols-3">
                          <div>
                            <label className="text-[11px] font-semibold text-[#475569]">
                              Receive Qty
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={line.remainingQuantity}
                              value={entry.quantity}
                              onChange={(e) =>
                                setReceiptLines((prev) => ({
                                  ...prev,
                                  [line.id]: {
                                    ...entry,
                                    quantity: Number.parseInt(
                                      e.target.value || "0",
                                      10,
                                    ),
                                  },
                                }))
                              }
                              className="mb-tabular mt-1 h-8 w-full rounded border border-[#CBD5E1] bg-white px-2 text-xs"
                            />
                          </div>
                          <div>
                            <label className="text-[11px] font-semibold text-[#475569]">
                              Batch Number
                            </label>
                            <input
                              type="text"
                              required={entry.include}
                              value={entry.batchNumber}
                              onChange={(e) =>
                                setReceiptLines((prev) => ({
                                  ...prev,
                                  [line.id]: {
                                    ...entry,
                                    batchNumber: e.target.value,
                                  },
                                }))
                              }
                              className="mb-mono mt-1 h-8 w-full rounded border border-[#CBD5E1] bg-white px-2 text-xs"
                            />
                          </div>
                          <div>
                            <label className="text-[11px] font-semibold text-[#475569]">
                              Expiry Date
                            </label>
                            <input
                              type="date"
                              required={entry.include}
                              value={entry.expiryDate}
                              onChange={(e) =>
                                setReceiptLines((prev) => ({
                                  ...prev,
                                  [line.id]: {
                                    ...entry,
                                    expiryDate: e.target.value,
                                  },
                                }))
                              }
                              className="mb-tabular mt-1 h-8 w-full rounded border border-[#CBD5E1] bg-white px-2 text-xs"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
              </div>
            ) : null}

            <div>
              <label
                htmlFor="po-modal-reason"
                className="text-xs font-semibold text-[#334155]"
              >
                Audited Reason (Required)
              </label>
              <textarea
                id="po-modal-reason"
                required
                rows={3}
                value={actionReason}
                onChange={(e) => setActionReason(e.target.value)}
                placeholder="Enter operational reason for audit log..."
                className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0F172A]"
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => setModalMode(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant={modalMode === "reject" ? "destructive" : "default"}
                size="sm"
                loading={busy}
                disabled={!actionReason.trim()}
              >
                {modalMode === "submit"
                  ? "Confirm Submit"
                  : modalMode === "approve"
                    ? "Confirm Approval"
                    : modalMode === "reject"
                      ? "Confirm Rejection"
                      : "Confirm Receipt"}
              </Button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
