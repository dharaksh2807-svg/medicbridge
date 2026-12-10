"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  ShieldAlert,
  Truck,
  X,
} from "lucide-react";
import { Button } from "@/components/shared/button";
import {
  ColdChainBadge,
  CriticalityBadge,
  ProvenanceBadge,
  StatusBadge,
} from "@/components/shared/status-badge";
import { ErrorBanner } from "@/components/shared/error-state";
import { useDialogFocus } from "@/components/shared/use-dialog-focus";
import { formatMinorCurrency } from "@/components/shared/utils";
import { IntelligenceApiError, submitRedistributionProposal } from "./api-client";
import type {
  ActorScopeContext,
  ExpiryBatchItem,
  PotentialRecipientFacility,
  RedistributionProposalSubmissionResult,
} from "./types";

export function canActorProposeRedistribution(
  scope: ActorScopeContext,
  donorFacilityId: string,
  recipientFacilityId?: string | null,
): boolean {
  if (scope.isAdmin) return true;
  const hasProposeRole =
    scope.roles.includes("FACILITY_MANAGER") ||
    scope.roles.includes("INVENTORY_OFFICER");
  if (!hasProposeRole) return false;
  return (
    scope.facilityIds.includes(donorFacilityId) ||
    Boolean(recipientFacilityId && scope.facilityIds.includes(recipientFacilityId))
  );
}

function createProposalIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `expiry-prop-${crypto.randomUUID()}`;
  }
  return `expiry-prop-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function defaultProposalQuantity(
  batch: ExpiryBatchItem,
  recipient: PotentialRecipientFacility | null,
): number {
  const surplusPool =
    batch.potentiallyUnusedQuantity && batch.potentiallyUnusedQuantity > 0
      ? batch.potentiallyUnusedQuantity
      : batch.usableAvailableQuantity;
  if (!recipient) return Math.max(1, surplusPool);
  return Math.max(1, Math.min(surplusPool, recipient.recipientNeedQuantity));
}

export interface RedistributionProposalDialogProps {
  batch: ExpiryBatchItem;
  initialRecipientId?: string | null;
  scope: ActorScopeContext;
  withShellParams: (href: string) => string;
  onClose: () => void;
  onSuccess?: (result: RedistributionProposalSubmissionResult) => void;
}

export function RedistributionProposalDialog({
  batch,
  initialRecipientId,
  scope,
  withShellParams,
  onClose,
  onSuccess,
}: RedistributionProposalDialogProps) {
  const defaultRecipient =
    batch.potentialRecipients.find((r) => r.facilityId === initialRecipientId) ??
    batch.potentialRecipients.find(
      (r) => r.storageCompatible && r.shelfLifeEligible === true,
    ) ??
    batch.potentialRecipients[0] ??
    null;

  const [selectedRecipientId, setSelectedRecipientId] = React.useState<string>(
    defaultRecipient?.facilityId ?? "",
  );
  const selectedRecipient =
    batch.potentialRecipients.find((r) => r.facilityId === selectedRecipientId) ??
    null;

  const [proposedQuantity, setProposedQuantity] = React.useState<number>(() =>
    defaultProposalQuantity(batch, defaultRecipient),
  );
  const [reason, setReason] = React.useState<string>(() => {
    const unused = batch.potentiallyUnusedQuantity ?? batch.usableAvailableQuantity;
    return `FEFO expiry prevention for batch ${batch.batchNumber} (${batch.expiryDate}, ${unused} potentially unused ${batch.unitOfMeasure.toLowerCase()}).`;
  });
  const [submitting, setSubmitting] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<{
    code: string;
    message: string;
    requestId?: string;
  } | null>(null);
  const [submissionResult, setSubmissionResult] =
    React.useState<RedistributionProposalSubmissionResult | null>(null);

  const dialogRef = React.useRef<HTMLDivElement>(null);
  const closeBtnRef = React.useRef<HTMLButtonElement>(null);

  useDialogFocus({
    containerRef: dialogRef,
    initialFocusRef: closeBtnRef,
    onClose,
  });

  const canPropose = canActorProposeRedistribution(
    scope,
    batch.facilityId,
    selectedRecipient?.facilityId,
  );

  const isHardBlockedRecipient = Boolean(
    selectedRecipient &&
      (!selectedRecipient.storageCompatible ||
        selectedRecipient.shelfLifeEligible === false),
  );

  const maxAllowed = Math.max(1, batch.usableAvailableQuantity);
  const qtyInvalid =
    !Number.isInteger(proposedQuantity) ||
    proposedQuantity <= 0 ||
    proposedQuantity > maxAllowed;
  const reasonInvalid = reason.trim().length === 0;

  function handleRecipientChange(nextId: string) {
    setSelectedRecipientId(nextId);
    const nextRecipient =
      batch.potentialRecipients.find((r) => r.facilityId === nextId) ?? null;
    setProposedQuantity(defaultProposalQuantity(batch, nextRecipient));
    setSubmitError(null);
    setSubmissionResult(null);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!selectedRecipient || qtyInvalid || reasonInvalid || !canPropose) return;

    setSubmitting(true);
    setSubmitError(null);
    setSubmissionResult(null);

    try {
      const idempotencyKey = createProposalIdempotencyKey();

      const result = await submitRedistributionProposal({
        donorFacilityId: batch.facilityId,
        recipientFacilityId: selectedRecipient.facilityId,
        medicineId: batch.medicineId,
        proposedQuantity,
        reason: reason.trim(),
        idempotencyKey,
      });

      setSubmissionResult(result);
      onSuccess?.(result);
    } catch (error) {
      if (error instanceof IntelligenceApiError) {
        setSubmitError({
          code: error.code,
          message: error.message,
          requestId: error.requestId,
        });
      } else {
        setSubmitError({
          code: "INTERNAL_ERROR",
          message:
            error instanceof Error
              ? error.message
              : "Unable to submit redistribution proposal.",
        });
      }
    } finally {
      setSubmitting(false);
    }
  }

  const redistributionHref = withShellParams(
    `/redistribution?donorBatchId=${encodeURIComponent(batch.batchId)}&facilityId=${encodeURIComponent(batch.facilityId)}&medicineId=${encodeURIComponent(batch.medicineId)}`,
  );

  const fullTransferHref = withShellParams(
    `/transfers/new?donorFacilityId=${encodeURIComponent(batch.facilityId)}${
      selectedRecipient
        ? `&recipientFacilityId=${encodeURIComponent(selectedRecipient.facilityId)}`
        : ""
    }&medicineId=${encodeURIComponent(batch.medicineId)}&donorBatchId=${encodeURIComponent(batch.batchId)}&proposedQuantity=${proposedQuantity}`,
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-slate-950/60 backdrop-blur-[1px]"
      />

      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="redistribution-proposal-title"
        className="relative z-10 max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-[#E2E8F0] bg-white shadow-lg"
      >
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-[#E2E8F0] bg-white px-5 py-4">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="redistribution-proposal-title"
                className="text-[18px] leading-[26px] font-semibold text-[#0F172A]"
              >
                Propose Expiry Redistribution
              </h2>
              <ProvenanceBadge provenance="ESTIMATED" compact />
            </div>
            <p className="text-xs text-[#475569]">
              Creates a transfer proposal in <span className="mb-mono font-semibold">PROPOSED</span>{" "}
              status. Approval and FEFO batch reservation remain strictly human-gated.
            </p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close redistribution proposal dialog"
            className="rounded-md p-1.5 text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 p-5">
          {/* Donor Batch Summary */}
          <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="mb-mono rounded border border-[#CBD5E1] bg-white px-2 py-0.5 text-xs font-semibold text-[#0F766E]">
                  {batch.batchNumber}
                </span>
                <span className="text-sm font-semibold text-[#0F172A]">
                  {batch.medicineDisplayName}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <CriticalityBadge criticality={batch.criticality} compact />
                {batch.storageRequirements.map((req) => (
                  <ColdChainBadge key={req} requirement={req} compact />
                ))}
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
              <div>
                <p className="text-[#64748B]">Donor Facility</p>
                <p className="mt-0.5 font-semibold text-[#0F172A]">
                  <span className="mb-mono">{batch.facilityCode}</span>
                </p>
              </div>
              <div>
                <p className="text-[#64748B]">Expiry / FEFO</p>
                <p className="mb-tabular mt-0.5 font-semibold text-[#0F172A]">
                  {batch.expiryDate} ({batch.daysUntilExpiry}d) ·{" "}
                  {batch.fefoOrder ? `FEFO #${batch.fefoOrder}` : "Ineligible"}
                </p>
              </div>
              <div>
                <p className="text-[#64748B]">Usable / Unused Est.</p>
                <p className="mb-tabular mt-0.5 font-semibold text-[#0F172A]">
                  {batch.usableAvailableQuantity} /{" "}
                  {batch.potentiallyUnusedQuantity ?? "Unknown"} {batch.unitOfMeasure}
                </p>
              </div>
              <div>
                <p className="text-[#64748B]">Est. Wastage Value</p>
                <p className="mb-tabular mt-0.5 font-semibold text-[#9A3412]">
                  {formatMinorCurrency(batch.estimatedWastageCostMinor, batch.currency)}
                </p>
              </div>
            </div>
          </div>

          {/* Role / Scope Gate */}
          {!canPropose ? (
            <ErrorBanner
              tone="caution"
              title="Read-only scope for redistribution proposal"
              message="Submitting a transfer proposal requires PLATFORM_ADMIN, FACILITY_MANAGER, or INVENTORY_OFFICER scoped to the donor or recipient facility. Server APIs enforce authorization."
            />
          ) : null}

          {/* Potential Recipient Selection */}
          {batch.potentialRecipients.length === 0 ? (
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4 text-sm text-[#475569]">
              <p className="font-semibold text-[#0F172A]">
                No pre-matched recipient facilities in current snapshot
              </p>
              <p className="mt-1 text-xs">
                Open the Redistribution Centre to evaluate network-wide donor-recipient
                matching and route feasibility for this batch.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              <label
                htmlFor="proposal-recipient-select"
                className="block text-xs font-semibold uppercase tracking-[0.04em] text-[#475569]"
              >
                Potential Recipient Facility ({batch.potentialRecipients.length})
              </label>

              <select
                id="proposal-recipient-select"
                value={selectedRecipientId}
                onChange={(e) => handleRecipientChange(e.target.value)}
                className="h-9 w-full rounded-md border border-[#CBD5E1] bg-white px-3 text-sm text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
              >
                {batch.potentialRecipients.map((recipient) => (
                  <option key={recipient.facilityId} value={recipient.facilityId}>
                    {recipient.facilityCode} — {recipient.facilityName} (Need{" "}
                    {recipient.recipientNeedQuantity} · ETA{" "}
                    {recipient.etaMinutes ?? "?"}m)
                  </option>
                ))}
              </select>

              {selectedRecipient ? (
                <div className="rounded-lg border border-[#E2E8F0] bg-white p-3.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Truck className="size-4 text-[#0F766E]" aria-hidden="true" />
                      <span className="font-semibold text-[#0F172A]">
                        {batch.facilityCode} → {selectedRecipient.facilityCode}
                      </span>
                      <ProvenanceBadge provenance="SIMULATED" compact />
                    </div>
                    {selectedRecipient.shelfLifeEligible === true &&
                    selectedRecipient.storageCompatible ? (
                      <StatusBadge tone="healthy" label="Shelf-Life & Storage OK" compact />
                    ) : selectedRecipient.shelfLifeEligible === null ? (
                      <StatusBadge tone="caution" label="Policy Missing · Review" compact />
                    ) : (
                      <StatusBadge tone="critical" label="Constraint Blocked" compact />
                    )}
                  </div>

                  <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    <div>
                      <span className="text-[#64748B]">Recipient Need</span>
                      <p className="mb-tabular font-semibold text-[#0F172A]">
                        {selectedRecipient.recipientNeedQuantity} {batch.unitOfMeasure}
                      </p>
                    </div>
                    <div>
                      <span className="text-[#64748B]">Shelf-Life at Arrival</span>
                      <p className="mb-tabular font-semibold text-[#0F172A]">
                        {selectedRecipient.remainingShelfLifeDaysAtArrival ?? "Unknown"}d /{" "}
                        {selectedRecipient.minRemainingShelfLifeDays !== null
                          ? `min ${selectedRecipient.minRemainingShelfLifeDays}d`
                          : "No policy"}
                      </p>
                    </div>
                    <div>
                      <span className="text-[#64748B]">Simulated Road / ETA</span>
                      <p className="mb-tabular font-semibold text-[#0F172A]">
                        {selectedRecipient.roadDistanceKm ?? "—"} km ·{" "}
                        {selectedRecipient.etaMinutes ?? "—"} min
                      </p>
                    </div>
                    <div>
                      <span className="text-[#64748B]">Est. Transport Cost</span>
                      <p className="mb-tabular font-semibold text-[#0F172A]">
                        {formatMinorCurrency(
                          selectedRecipient.estimatedCostMinor,
                          selectedRecipient.currency,
                        )}
                      </p>
                    </div>
                  </div>

                  <p className="mt-2 rounded bg-[#F8FAFC] px-2.5 py-1.5 text-[11px] text-[#334155]">
                    {selectedRecipient.feasibilityNote}
                  </p>
                </div>
              ) : null}

              {isHardBlockedRecipient ? (
                <ErrorBanner
                  tone="critical"
                  title="Hard eligibility constraint blocked"
                  message={
                    selectedRecipient?.feasibilityNote ??
                    "Selected recipient violates shelf-life or cold-chain storage compatibility rules."
                  }
                />
              ) : null}

              {selectedRecipient?.shelfLifeEligible === null ? (
                <ErrorBanner
                  tone="warning"
                  title="SHELF_LIFE_POLICY_MISSING — Human Review Required"
                  message="Recipient StockPolicy.minRemainingShelfLifeDays is unset. MediBridge will not invent a clinical minimum shelf-life default."
                />
              ) : null}

              {/* Quantity and Reason */}
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="proposal-quantity-input"
                    className="block text-xs font-semibold text-[#0F172A]"
                  >
                    Proposed Quantity ({batch.unitOfMeasure})
                  </label>
                  <input
                    id="proposal-quantity-input"
                    type="number"
                    min={1}
                    max={maxAllowed}
                    step={1}
                    value={proposedQuantity}
                    onChange={(e) => setProposedQuantity(Number(e.target.value))}
                    className="mb-tabular mt-1 h-9 w-full rounded-md border border-[#CBD5E1] bg-white px-3 text-sm text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                  />
                  <p className="mt-1 text-[11px] text-[#64748B]">
                    Max batch usable: {maxAllowed} (safety stock validated server-side)
                  </p>
                  {qtyInvalid ? (
                    <p className="mt-1 text-[11px] font-medium text-[#991B1B]">
                      Enter a whole quantity between 1 and {maxAllowed}.
                    </p>
                  ) : null}
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="proposal-reason-input"
                    className="block text-xs font-semibold text-[#0F172A]"
                  >
                    Operational Reason (Mandatory)
                  </label>
                  <textarea
                    id="proposal-reason-input"
                    rows={2}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                  />
                  {reasonInvalid ? (
                    <p className="mt-1 text-[11px] font-medium text-[#991B1B]">
                      A non-empty operational reason is required for the audit trail.
                    </p>
                  ) : null}
                </div>
              </div>
            </div>
          )}

          {/* Submission Errors or Results */}
          {submitError ? (
            <ErrorBanner
              tone="critical"
              title={`Proposal Rejected (${submitError.code})`}
              message={submitError.message}
              requestId={submitError.requestId}
            />
          ) : null}

          {submissionResult?.status === "created" ? (
            <div className="rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] p-3.5 text-xs text-[#166534]">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <div className="space-y-1">
                  <p className="font-semibold">{submissionResult.message}</p>
                  {submissionResult.transfer ? (
                    <Link
                      href={withShellParams(`/transfers/${submissionResult.transfer.id}`)}
                      className="inline-flex items-center gap-1 font-semibold underline"
                    >
                      Inspect Transfer {submissionResult.transfer.code}
                      <ArrowRight className="size-3.5" aria-hidden="true" />
                    </Link>
                  ) : null}
                </div>
              </div>
            </div>
          ) : null}

          {submissionResult?.status === "endpoint_unavailable" ? (
            <div className="rounded-lg border border-[#FED7AA] bg-[#FFF7ED] p-3.5 text-xs text-[#9A3412]">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <div className="space-y-1">
                  <p className="font-semibold">Transfer API awaiting Phase 4 integration</p>
                  <p>{submissionResult.message}</p>
                </div>
              </div>
            </div>
          ) : null}

          {/* Footer Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" asChild>
                <Link href={redistributionHref}>
                  <ExternalLink className="size-3.5" aria-hidden="true" />
                  Redistribution Centre
                </Link>
              </Button>
              {canPropose ? (
                <Button variant="outline" size="sm" asChild>
                  <Link href={fullTransferHref}>
                    Full Transfer Form
                  </Link>
                </Button>
              ) : null}
            </div>

            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" onClick={onClose}>
                Close
              </Button>
              {batch.potentialRecipients.length > 0 ? (
                <Button
                  type="submit"
                  size="sm"
                  loading={submitting}
                  loadingText="Submitting..."
                  disabled={
                    !canPropose ||
                    !selectedRecipient ||
                    isHardBlockedRecipient ||
                    qtyInvalid ||
                    reasonInvalid ||
                    submissionResult?.status === "created"
                  }
                >
                  <ShieldAlert className="size-3.5" aria-hidden="true" />
                  Submit Transfer Proposal
                </Button>
              ) : null}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
