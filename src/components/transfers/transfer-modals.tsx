"use client";

import * as React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Lock,
  PackageCheck,
  ShieldAlert,
  Truck,
  X,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/shared/button";
import { ErrorBanner } from "@/components/shared/error-state";
import { cn } from "@/components/shared/utils";
import {
  approveTransfer,
  cancelTransfer,
  closeTransferException,
  createTransferIdempotencyKey,
  dispatchTransfer,
  formatUtcTimestamp,
  getReceiptStatusMeta,
  isReservationExpired,
  receiveTransfer,
  rejectTransfer,
  submitTransfer,
  TransferApiError,
} from "./api-client";
import type { TransferRecordView } from "./types";

const REJECTION_CATEGORIES = [
  "Donor Safety Stock Constraint",
  "External Procurement Preferred",
  "Demand / Clinical Plan Changed",
  "Shelf-Life / Cold-Chain Hold",
  "Duplicate / Superseded Proposal",
] as const;

type ModalErrorState = {
  code: string;
  message: string;
  requestId?: string;
} | null;

function ModalShell({
  title,
  subtitle,
  icon,
  onClose,
  disabled,
  children,
}: {
  title: string;
  subtitle?: string;
  icon: React.ReactNode;
  onClose: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  const closeRef = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    closeRef.current?.focus();
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !disabled) onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose, disabled]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-[#E2E8F0] bg-white shadow-lg">
        <div className="flex items-start justify-between gap-3 border-b border-[#E2E8F0] px-5 py-4">
          <div className="flex items-start gap-2.5">
            <span className="mt-0.5 shrink-0">{icon}</span>
            <div>
              <h2 className="text-[16px] font-semibold text-[#0F172A]">
                {title}
              </h2>
              {subtitle ? (
                <p className="mt-0.5 text-xs text-[#475569]">{subtitle}</p>
              ) : null}
            </div>
          </div>
          <button
            ref={closeRef}
            type="button"
            disabled={disabled}
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="rounded-md p-1 text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A] disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

function toModalError(error: unknown, fallbackMessage: string): ModalErrorState {
  if (error instanceof TransferApiError) {
    return {
      code: error.code,
      message: error.message,
      requestId: error.requestId,
    };
  }
  return {
    code: "INTERNAL_ERROR",
    message: error instanceof Error ? error.message : fallbackMessage,
  };
}

export function SubmitProposalModal({
  record,
  onClose,
  onConfirmed,
  fetchImpl,
}: {
  record: TransferRecordView;
  onClose: () => void;
  onConfirmed: (updated: TransferRecordView, message: string) => void;
  fetchImpl?: typeof fetch;
}) {
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<ModalErrorState>(null);
  const [idempotencyKey] = React.useState(() =>
    createTransferIdempotencyKey("trf-submit"),
  );

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const updated = await submitTransfer({
        id: record.transfer.id,
        idempotencyKey,
        fetchImpl,
      });
      onConfirmed(
        updated,
        `Transfer ${record.transfer.code} submitted to the pending approval queue (PENDING_APPROVAL).`,
      );
    } catch (err) {
      setError(toModalError(err, "Failed to submit transfer proposal."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalShell
      title={`Submit ${record.transfer.code} for Approval`}
      subtitle="Moves transfer from PROPOSED to PENDING_APPROVAL without reserving stock yet."
      icon={<CheckCircle2 className="size-5 text-[#2563EB]" aria-hidden="true" />}
      onClose={onClose}
      disabled={submitting}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs text-[#334155]">
          <p>
            <strong>Route:</strong> {record.donorFacility.code} →{" "}
            {record.recipientFacility.code}
          </p>
          <p className="mt-1">
            <strong>Medicine &amp; Proposed Qty:</strong>{" "}
            {record.medicine.displayName} ({record.transfer.proposedQuantity}{" "}
            {record.medicine.unitOfMeasure})
          </p>
          <p className="mb-mono mt-1 text-[11px] text-[#64748B]">
            Idempotency Key: {idempotencyKey}
          </p>
        </div>

        {error ? (
          <ErrorBanner
            tone="critical"
            title={`Backend Rejected Submission (${error.code})`}
            message={error.message}
            requestId={error.requestId}
          />
        ) : null}

        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[#E2E8F0] pt-4">
          <Button
            type="button"
            variant="outline"
            disabled={submitting}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            loading={submitting}
            loadingText="Confirming with backend..."
          >
            Confirm &amp; Submit for Approval
          </Button>
        </div>
      </form>
    </ModalShell>
  );
}

export function ApproveTransferModal({
  record,
  onClose,
  onConfirmed,
  fetchImpl,
}: {
  record: TransferRecordView;
  onClose: () => void;
  onConfirmed: (updated: TransferRecordView, message: string) => void;
  fetchImpl?: typeof fetch;
}) {
  const maxQty = record.transfer.proposedQuantity;
  const [approvedQuantity, setApprovedQuantity] = React.useState<number>(maxQty);
  const [note, setNote] = React.useState<string>("");
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<ModalErrorState>(null);
  const [idempotencyKey, setIdempotencyKey] = React.useState(() =>
    createTransferIdempotencyKey("trf-approve"),
  );

  const qtyValid =
    Number.isInteger(approvedQuantity) &&
    approvedQuantity >= 1 &&
    approvedQuantity <= maxQty;
  const isPartialApproval = qtyValid && approvedQuantity < maxQty;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!qtyValid) return;
    setSubmitting(true);
    setError(null);
    try {
      const updated = await approveTransfer({
        id: record.transfer.id,
        approvedQuantity,
        note,
        idempotencyKey,
        fetchImpl,
      });
      onConfirmed(
        updated,
        `Transfer ${record.transfer.code} approved for ${approvedQuantity} ${record.medicine.unitOfMeasure} and donor stock atomically RESERVED.`,
      );
    } catch (err) {
      setError(toModalError(err, "Failed to approve transfer."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalShell
      title={`Approve & Reserve Stock · ${record.transfer.code}`}
      subtitle="Atomically transitions PENDING_APPROVAL → RESERVED and locks donor FEFO batches."
      icon={<Lock className="size-5 text-[#075985]" aria-hidden="true" />}
      onClose={onClose}
      disabled={submitting}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="rounded-md border border-[#BAE6FD] bg-[#F0F9FF] p-3 text-xs text-[#075985]">
          <p className="font-semibold">Atomic Server Reservation Rules</p>
          <p className="mt-1 leading-5">
            Backend locks donor batches inside a database transaction, checks safety
            stock &amp; FEFO eligibility, creates{" "}
            <span className="mb-mono">RESERVE</span> ledger entries, and sets the
            reservation expiry window (
            <span className="mb-mono">min(requiredBy, approvedAt + 48h)</span>).
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
          <div className="rounded border border-[#E2E8F0] bg-[#F8FAFC] p-3">
            <span className="text-[#64748B]">Donor → Recipient</span>
            <p className="mt-0.5 font-semibold text-[#0F172A]">
              {record.donorFacility.code} → {record.recipientFacility.code}
            </p>
          </div>
          <div className="rounded border border-[#E2E8F0] bg-[#F8FAFC] p-3">
            <span className="text-[#64748B]">Medicine &amp; Proposed Quantity</span>
            <p className="mb-tabular mt-0.5 font-semibold text-[#0F172A]">
              {record.medicine.displayName} · {maxQty}{" "}
              {record.medicine.unitOfMeasure}
            </p>
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="approve-qty-input"
            className="block text-xs font-semibold text-[#0F172A]"
          >
            Approved Quantity ({record.medicine.unitOfMeasure}) *
          </label>
          <input
            id="approve-qty-input"
            type="number"
            min={1}
            max={maxQty}
            step={1}
            disabled={submitting}
            value={Number.isNaN(approvedQuantity) ? "" : approvedQuantity}
            onChange={(e) => {
              setApprovedQuantity(Math.floor(Number(e.target.value)));
              setIdempotencyKey(createTransferIdempotencyKey("trf-approve"));
            }}
            className="mb-tabular h-9 w-full rounded-md border border-[#CBD5E1] bg-white px-3 text-sm text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
          />
          <p className="text-[11px] text-[#64748B]">
            Must be between 1 and proposed quantity ({maxQty}).
          </p>
          {!qtyValid ? (
            <p className="text-xs font-medium text-[#991B1B]">
              Enter a whole number between 1 and {maxQty}.
            </p>
          ) : isPartialApproval ? (
            <p className="text-xs font-medium text-[#9A3412]">
              Partial approval: {approvedQuantity} of {maxQty} units will be
              reserved; remaining {maxQty - approvedQuantity} units stay unfulfilled.
            </p>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="approve-note-input"
            className="block text-xs font-semibold text-[#0F172A]"
          >
            Approval Note (Optional)
          </label>
          <textarea
            id="approve-note-input"
            rows={2}
            disabled={submitting}
            value={note}
            onChange={(e) => {
              setNote(e.target.value);
              setIdempotencyKey(createTransferIdempotencyKey("trf-approve"));
            }}
            placeholder="Optional operational instructions for donor dispatch team..."
            className="w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
          />
        </div>

        {error ? (
          <ErrorBanner
            tone="critical"
            title={`Approval Failed (${error.code})`}
            message={error.message}
            requestId={error.requestId}
          />
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] pt-4">
          <span className="mb-mono text-[11px] text-[#64748B]">
            Key: {idempotencyKey}
          </span>
          <div className="flex items-center gap-2.5">
            <Button
              type="button"
              variant="outline"
              disabled={submitting}
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={!qtyValid}
              loading={submitting}
              loadingText="Reserving donor stock..."
            >
              Approve &amp; Reserve Stock
            </Button>
          </div>
        </div>
      </form>
    </ModalShell>
  );
}

export function RejectTransferModal({
  record,
  onClose,
  onConfirmed,
  fetchImpl,
}: {
  record: TransferRecordView;
  onClose: () => void;
  onConfirmed: (updated: TransferRecordView, message: string) => void;
  fetchImpl?: typeof fetch;
}) {
  const [category, setCategory] = React.useState<string>(
    REJECTION_CATEGORIES[0],
  );
  const [reasonDetail, setReasonDetail] = React.useState<string>("");
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<ModalErrorState>(null);
  const [idempotencyKey, setIdempotencyKey] = React.useState(() =>
    createTransferIdempotencyKey("trf-reject"),
  );

  const reasonInvalid = reasonDetail.trim().length === 0;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (reasonInvalid) return;
    setSubmitting(true);
    setError(null);
    const composedReason = `[${category}] ${reasonDetail.trim()}`;
    try {
      const updated = await rejectTransfer({
        id: record.transfer.id,
        reason: composedReason,
        idempotencyKey,
        fetchImpl,
      });
      onConfirmed(
        updated,
        `Transfer ${record.transfer.code} rejected and reason recorded in audit timeline.`,
      );
    } catch (err) {
      setError(toModalError(err, "Failed to reject transfer."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalShell
      title={`Reject Transfer Proposal · ${record.transfer.code}`}
      subtitle="Transitions PENDING_APPROVAL → REJECTED with a permanent audit reason."
      icon={<XCircle className="size-5 text-[#991B1B]" aria-hidden="true" />}
      onClose={onClose}
      disabled={submitting}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label
            htmlFor="reject-category-select"
            className="block text-xs font-semibold text-[#0F172A]"
          >
            Rejection Category
          </label>
          <select
            id="reject-category-select"
            disabled={submitting}
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setIdempotencyKey(createTransferIdempotencyKey("trf-reject"));
            }}
            className="h-9 w-full rounded-md border border-[#CBD5E1] bg-white px-3 text-xs text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
          >
            {REJECTION_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="reject-reason-textarea"
            className="block text-xs font-semibold text-[#0F172A]"
          >
            Mandatory Rejection Reason *
          </label>
          <textarea
            id="reject-reason-textarea"
            rows={3}
            required
            disabled={submitting}
            value={reasonDetail}
            onChange={(e) => {
              setReasonDetail(e.target.value);
              setIdempotencyKey(createTransferIdempotencyKey("trf-reject"));
            }}
            placeholder="Explain why this transfer proposal is being declined..."
            className="w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
          />
          {reasonInvalid ? (
            <p className="text-[11px] text-[#64748B]">
              A non-empty operational reason is required for the audit log.
            </p>
          ) : null}
        </div>

        {error ? (
          <ErrorBanner
            tone="critical"
            title={`Rejection Failed (${error.code})`}
            message={error.message}
            requestId={error.requestId}
          />
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] pt-4">
          <span className="mb-mono text-[11px] text-[#64748B]">
            Key: {idempotencyKey}
          </span>
          <div className="flex items-center gap-2.5">
            <Button
              type="button"
              variant="outline"
              disabled={submitting}
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="destructive"
              disabled={reasonInvalid}
              loading={submitting}
              loadingText="Recording rejection..."
            >
              Confirm Rejection
            </Button>
          </div>
        </div>
      </form>
    </ModalShell>
  );
}

export function DispatchTransferModal({
  record,
  asOfIso,
  onClose,
  onConfirmed,
  fetchImpl,
}: {
  record: TransferRecordView;
  asOfIso: string;
  onClose: () => void;
  onConfirmed: (updated: TransferRecordView, message: string) => void;
  fetchImpl?: typeof fetch;
}) {
  const [note, setNote] = React.useState<string>("");
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<ModalErrorState>(null);
  const [idempotencyKey, setIdempotencyKey] = React.useState(() =>
    createTransferIdempotencyKey("trf-dispatch"),
  );

  const expired = isReservationExpired(record, asOfIso);
  const batchAllocations = React.useMemo(
    () =>
      record.lineBatches
        .filter((line) => line.allocatedQuantity > 0 && line.donorBatchId)
        .map((line) => ({
          batchId: line.donorBatchId,
          quantity: line.allocatedQuantity,
        })),
    [record.lineBatches],
  );
  const missingAllocations = batchAllocations.length === 0;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (missingAllocations) return;
    setSubmitting(true);
    setError(null);
    try {
      const updated = await dispatchTransfer({
        id: record.transfer.id,
        batchAllocations,
        note,
        idempotencyKey,
        fetchImpl,
      });
      onConfirmed(
        updated,
        `Dispatch confirmed for ${record.transfer.code}. Donor physical & reserved stock decremented via DISPATCH ledger entries.`,
      );
    } catch (err) {
      setError(toModalError(err, "Failed to record dispatch."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalShell
      title={`Record Dispatch Handoff · ${record.transfer.code}`}
      subtitle="Consumes reserved FEFO batch allocations and writes donor TRANSFER_OUT / DISPATCH ledger entries."
      icon={<Truck className="size-5 text-[#1E40AF]" aria-hidden="true" />}
      onClose={onClose}
      disabled={submitting}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {expired ? (
          <ErrorBanner
            tone="warning"
            title="Reservation Window Expired"
            message={`Reservation expired at ${formatUtcTimestamp(record.reservationExpiresAt)}. Attempting dispatch will enforce backend 422 RESERVATION_EXPIRED unless cancelled and re-approved.`}
          />
        ) : null}

        <div className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-[0.04em] text-[#475569]">
            Reserved FEFO Batch Allocations (Immutable at Dispatch)
          </h3>
          {missingAllocations ? (
            <ErrorBanner
              tone="critical"
              title="No Reserved Batch Allocations Present"
              message="Transfer detail did not return reserved TransferLineBatch rows. Refresh the transfer before dispatching."
            />
          ) : (
            <div className="overflow-hidden rounded-md border border-[#E2E8F0]">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="bg-[#F1F5F9] text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]">
                  <tr>
                    <th className="px-3 py-2">Batch Number</th>
                    <th className="px-3 py-2">Expiry Date</th>
                    <th className="px-3 py-2 text-right">Allocated Qty</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {record.lineBatches.map((line) => (
                    <tr key={line.id || line.donorBatchId}>
                      <td className="mb-mono px-3 py-2 font-medium text-[#0F172A]">
                        {line.batchNumberSnapshot}
                      </td>
                      <td className="mb-tabular px-3 py-2 text-[#475569]">
                        {line.batchExpirySnapshot || "—"}
                      </td>
                      <td className="mb-tabular px-3 py-2 text-right font-semibold text-[#0F172A]">
                        {line.allocatedQuantity} {record.medicine.unitOfMeasure}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="dispatch-note-input"
            className="block text-xs font-semibold text-[#0F172A]"
          >
            Dispatch Handoff Note (Optional)
          </label>
          <textarea
            id="dispatch-note-input"
            rows={2}
            disabled={submitting}
            value={note}
            onChange={(e) => {
              setNote(e.target.value);
              setIdempotencyKey(createTransferIdempotencyKey("trf-dispatch"));
            }}
            placeholder="Courier / vehicle seal / cold-chain verification note..."
            className="w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
          />
        </div>

        {error ? (
          <ErrorBanner
            tone="critical"
            title={`Dispatch Failed (${error.code})`}
            message={error.message}
            requestId={error.requestId}
          />
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] pt-4">
          <span className="mb-mono text-[11px] text-[#64748B]">
            Key: {idempotencyKey}
          </span>
          <div className="flex items-center gap-2.5">
            <Button
              type="button"
              variant="outline"
              disabled={submitting}
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={missingAllocations}
              loading={submitting}
              loadingText="Recording dispatch..."
            >
              Confirm Dispatch Handoff
            </Button>
          </div>
        </div>
      </form>
    </ModalShell>
  );
}

export function ReceiveTransferModal({
  record,
  onClose,
  onConfirmed,
  fetchImpl,
}: {
  record: TransferRecordView;
  onClose: () => void;
  onConfirmed: (updated: TransferRecordView, message: string) => void;
  fetchImpl?: typeof fetch;
}) {
  const openLines = React.useMemo(
    () =>
      record.lineBatches
        .map((line) => {
          const dispatched = line.dispatchedQuantity || line.allocatedQuantity;
          const accounted =
            line.receivedGoodQuantity +
            line.receivedDamagedQuantity +
            line.discrepancyQuantity;
          const remaining = Math.max(0, dispatched - accounted);
          return { line, dispatched, accounted, remaining };
        })
        .filter((item) => item.remaining > 0),
    [record.lineBatches],
  );

  const [inputs, setInputs] = React.useState<
    Record<string, { goodQuantity: number; damagedQuantity: number }>
  >(() => {
    const initial: Record<string, { goodQuantity: number; damagedQuantity: number }> =
      {};
    for (const item of openLines) {
      initial[item.line.id] = {
        goodQuantity: item.remaining,
        damagedQuantity: 0,
      };
    }
    return initial;
  });
  const [reason, setReason] = React.useState<string>(
    `Delivery verification at ${record.recipientFacility.code} for ${record.transfer.code}.`,
  );
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<ModalErrorState>(null);
  const [idempotencyKey, setIdempotencyKey] = React.useState(() =>
    createTransferIdempotencyKey("trf-receive"),
  );

  const receiptMeta = getReceiptStatusMeta(record);

  let totalEnteringGood = 0;
  let totalEnteringDamaged = 0;
  let totalRemainingBefore = 0;
  let hasInvalidLine = false;

  for (const item of openLines) {
    totalRemainingBefore += item.remaining;
    const entry = inputs[item.line.id] ?? { goodQuantity: 0, damagedQuantity: 0 };
    const good = entry.goodQuantity;
    const damaged = entry.damagedQuantity;
    if (
      !Number.isInteger(good) ||
      !Number.isInteger(damaged) ||
      good < 0 ||
      damaged < 0 ||
      good + damaged > item.remaining
    ) {
      hasInvalidLine = true;
    }
    totalEnteringGood += Math.max(0, good);
    totalEnteringDamaged += Math.max(0, damaged);
  }

  const totalEntering = totalEnteringGood + totalEnteringDamaged;
  const remainingAfter = Math.max(0, totalRemainingBefore - totalEntering);
  const reasonInvalid = reason.trim().length === 0;
  const canSubmitReceipt =
    openLines.length > 0 &&
    !hasInvalidLine &&
    totalEntering > 0 &&
    !reasonInvalid;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!canSubmitReceipt) return;
    setSubmitting(true);
    setError(null);

    const batchReceipts = openLines
      .map((item) => {
        const entry = inputs[item.line.id] ?? {
          goodQuantity: 0,
          damagedQuantity: 0,
        };
        return {
          transferLineBatchId: item.line.id,
          goodQuantity: entry.goodQuantity,
          damagedQuantity: entry.damagedQuantity,
        };
      })
      .filter((r) => r.goodQuantity + r.damagedQuantity > 0);

    try {
      const updated = await receiveTransfer({
        id: record.transfer.id,
        receiptReference: `DEL-${record.transfer.code}-${idempotencyKey.slice(-8)}`,
        verified: true,
        batchReceipts,
        reason: reason.trim(),
        idempotencyKey,
        fetchImpl,
      });
      onConfirmed(
        updated,
        remainingAfter > 0
          ? `Partial receipt recorded for ${record.transfer.code} (${totalEnteringGood} good, ${totalEnteringDamaged} damaged). ${remainingAfter} units remain open.`
          : `Final receipt confirmed for ${record.transfer.code} (${totalEnteringGood} good, ${totalEnteringDamaged} damaged).`,
      );
    } catch (err) {
      setError(toModalError(err, "Failed to record transfer receipt."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalShell
      title={`Record Delivery Receipt · ${record.transfer.code}`}
      subtitle={`Reconcile good & damaged quantities at ${record.recipientFacility.code}.`}
      icon={<PackageCheck className="size-5 text-[#166534]" aria-hidden="true" />}
      onClose={onClose}
      disabled={submitting}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs text-[#334155]">
          <p>
            <strong>Dispatched:</strong> {receiptMeta.dispatchedOrApprovedQuantity}{" "}
            {record.medicine.unitOfMeasure} ·{" "}
            <strong>Previously Received:</strong>{" "}
            {receiptMeta.receivedGoodQuantity} good /{" "}
            {receiptMeta.receivedDamagedQuantity} damaged ·{" "}
            <strong>Open Balance:</strong> {receiptMeta.remainingUnreceivedQuantity}
          </p>
          <p className="mt-1 text-[11px] text-[#64748B]">
            Accepted good units credit recipient usable stock; damaged units enter{" "}
            <span className="mb-mono">quarantinedQuantity</span> directly.
          </p>
        </div>

        {openLines.length === 0 ? (
          <ErrorBanner
            tone="warning"
            title="No Open Shipment Lines"
            message="No unreceived TransferLineBatch lines remain on this transfer."
          />
        ) : (
          <div className="space-y-3">
            {openLines.map(({ line, dispatched, remaining }) => {
              const val = inputs[line.id] ?? { goodQuantity: 0, damagedQuantity: 0 };
              const lineTotal = val.goodQuantity + val.damagedQuantity;
              const lineInvalid =
                !Number.isInteger(val.goodQuantity) ||
                !Number.isInteger(val.damagedQuantity) ||
                val.goodQuantity < 0 ||
                val.damagedQuantity < 0 ||
                lineTotal > remaining;

              return (
                <div
                  key={line.id}
                  className={cn(
                    "rounded-md border p-3 text-xs",
                    lineInvalid
                      ? "border-[#FECACA] bg-[#FEF2F2]"
                      : "border-[#E2E8F0] bg-white",
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="mb-mono font-semibold text-[#0F172A]">
                        Batch {line.batchNumberSnapshot}
                      </span>
                      <span className="ml-2 text-[#64748B]">
                        Exp: {line.batchExpirySnapshot || "—"}
                      </span>
                    </div>
                    <span className="mb-tabular text-[#475569]">
                      Open: <strong>{remaining}</strong> / {dispatched}{" "}
                      {record.medicine.unitOfMeasure}
                    </span>
                  </div>

                  <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor={`good-${line.id}`}
                        className="block text-[11px] font-semibold text-[#166534]"
                      >
                        Good Units (Usable Receipt)
                      </label>
                      <input
                        id={`good-${line.id}`}
                        type="number"
                        min={0}
                        max={remaining}
                        step={1}
                        disabled={submitting}
                        value={val.goodQuantity}
                        onChange={(e) => {
                          const next = Math.max(
                            0,
                            Math.floor(Number(e.target.value) || 0),
                          );
                          setInputs((prev) => ({
                            ...prev,
                            [line.id]: {
                              goodQuantity: next,
                              damagedQuantity: prev[line.id]?.damagedQuantity ?? 0,
                            },
                          }));
                          setIdempotencyKey(
                            createTransferIdempotencyKey("trf-receive"),
                          );
                        }}
                        className="mb-tabular mt-1 h-9 w-full rounded-md border border-[#CBD5E1] bg-white px-3 text-sm text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={`damaged-${line.id}`}
                        className="block text-[11px] font-semibold text-[#9A3412]"
                      >
                        Damaged Units (Auto-Quarantined)
                      </label>
                      <input
                        id={`damaged-${line.id}`}
                        type="number"
                        min={0}
                        max={remaining}
                        step={1}
                        disabled={submitting}
                        value={val.damagedQuantity}
                        onChange={(e) => {
                          const next = Math.max(
                            0,
                            Math.floor(Number(e.target.value) || 0),
                          );
                          setInputs((prev) => ({
                            ...prev,
                            [line.id]: {
                              goodQuantity: prev[line.id]?.goodQuantity ?? 0,
                              damagedQuantity: next,
                            },
                          }));
                          setIdempotencyKey(
                            createTransferIdempotencyKey("trf-receive"),
                          );
                        }}
                        className="mb-tabular mt-1 h-9 w-full rounded-md border border-[#CBD5E1] bg-white px-3 text-sm text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
                      />
                    </div>
                  </div>
                  {lineInvalid ? (
                    <p className="mt-1.5 text-[11px] font-medium text-[#991B1B]">
                      Good + damaged ({lineTotal}) cannot exceed open dispatched
                      units ({remaining}).
                    </p>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}

        {totalEntering > 0 && !hasInvalidLine ? (
          <div
            className={cn(
              "flex items-start gap-2 rounded-md border px-3 py-2.5 text-xs",
              remainingAfter > 0
                ? "border-[#FEF08A] bg-[#FEFCE8] text-[#854D0E]"
                : "border-[#BBF7D0] bg-[#F0FDF4] text-[#166534]",
            )}
          >
            {remainingAfter > 0 ? (
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            )}
            <span>
              {remainingAfter > 0
                ? `Partial delivery preview: ${totalEntering} units recorded now; ${remainingAfter} units will stay open under PARTIALLY_RECEIVED.`
                : `Full reconciliation preview: all ${totalRemainingBefore} remaining units accounted for (backend will transition to COMPLETED).`}
            </span>
          </div>
        ) : null}

        <div className="space-y-1.5">
          <label
            htmlFor="receive-reason-input"
            className="block text-xs font-semibold text-[#0F172A]"
          >
            Receipt Verification Reason *
          </label>
          <textarea
            id="receive-reason-input"
            rows={2}
            required
            disabled={submitting}
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              setIdempotencyKey(createTransferIdempotencyKey("trf-receive"));
            }}
            className="w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
          />
        </div>

        {error ? (
          <ErrorBanner
            tone="critical"
            title={`Receipt Failed (${error.code})`}
            message={error.message}
            requestId={error.requestId}
          />
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] pt-4">
          <span className="mb-mono text-[11px] text-[#64748B]">
            Key: {idempotencyKey}
          </span>
          <div className="flex items-center gap-2.5">
            <Button
              type="button"
              variant="outline"
              disabled={submitting}
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={!canSubmitReceipt}
              loading={submitting}
              loadingText="Reconciling receipt..."
            >
              Confirm Delivery Receipt
            </Button>
          </div>
        </div>
      </form>
    </ModalShell>
  );
}

export function CancelOrExceptionModal({
  mode,
  record,
  onClose,
  onConfirmed,
  fetchImpl,
}: {
  mode: "cancel" | "close-exception";
  record: TransferRecordView;
  onClose: () => void;
  onConfirmed: (updated: TransferRecordView, message: string) => void;
  fetchImpl?: typeof fetch;
}) {
  const [reason, setReason] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<ModalErrorState>(null);
  const [idempotencyKey, setIdempotencyKey] = React.useState(() =>
    createTransferIdempotencyKey(
      mode === "cancel" ? "trf-cancel" : "trf-exception",
    ),
  );

  const isCancel = mode === "cancel";
  const reasonInvalid = reason.trim().length === 0;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (reasonInvalid) return;
    setSubmitting(true);
    setError(null);
    try {
      const updated = isCancel
        ? await cancelTransfer({
            id: record.transfer.id,
            reason: reason.trim(),
            idempotencyKey,
            fetchImpl,
          })
        : await closeTransferException({
            id: record.transfer.id,
            reason: reason.trim(),
            discrepancies: record.lineBatches
              .map((line) => ({
                transferLineBatchId: line.id,
                quantity: Math.max(
                  0,
                  line.dispatchedQuantity -
                    line.receivedGoodQuantity -
                    line.receivedDamagedQuantity -
                    line.discrepancyQuantity,
                ),
              }))
              .filter((d) => d.quantity > 0),
            idempotencyKey,
            fetchImpl,
          });
      onConfirmed(
        updated,
        isCancel
          ? `Transfer ${record.transfer.code} cancelled and any reserved donor stock released.`
          : `Transfer ${record.transfer.code} closed with transit discrepancy recorded (EXCEPTION).`,
      );
    } catch (err) {
      setError(
        toModalError(
          err,
          isCancel ? "Failed to cancel transfer." : "Failed to close exception.",
        ),
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalShell
      title={
        isCancel
          ? `Cancel Transfer · ${record.transfer.code}`
          : `Close Transit Exception · ${record.transfer.code}`
      }
      subtitle={
        isCancel
          ? "Pre-dispatch cancellation releases any active donor batch reservations."
          : "Records remaining unreceived units as transit discrepancy and closes open inbound supply."
      }
      icon={<ShieldAlert className="size-5 text-[#991B1B]" aria-hidden="true" />}
      onClose={onClose}
      disabled={submitting}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label
            htmlFor="cancel-exception-reason"
            className="block text-xs font-semibold text-[#0F172A]"
          >
            Mandatory Audit Reason *
          </label>
          <textarea
            id="cancel-exception-reason"
            rows={3}
            required
            disabled={submitting}
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              setIdempotencyKey(
                createTransferIdempotencyKey(
                  isCancel ? "trf-cancel" : "trf-exception",
                ),
              );
            }}
            placeholder={
              isCancel
                ? "Explain why this pre-dispatch transfer is being cancelled..."
                : "Document missing/short-shipped units before closing as EXCEPTION..."
            }
            className="w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
          />
        </div>

        {error ? (
          <ErrorBanner
            tone="critical"
            title={`Operation Failed (${error.code})`}
            message={error.message}
            requestId={error.requestId}
          />
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] pt-4">
          <span className="mb-mono text-[11px] text-[#64748B]">
            Key: {idempotencyKey}
          </span>
          <div className="flex items-center gap-2.5">
            <Button
              type="button"
              variant="outline"
              disabled={submitting}
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="destructive"
              disabled={reasonInvalid}
              loading={submitting}
              loadingText="Confirming with backend..."
            >
              {isCancel ? "Confirm Cancellation" : "Confirm Exception Closure"}
            </Button>
          </div>
        </div>
      </form>
    </ModalShell>
  );
}
