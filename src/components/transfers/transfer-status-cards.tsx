"use client";

import * as React from "react";
import {
  AlertTriangle,
  Banknote,
  Boxes,
  CheckCircle2,
  Clock,
  Lock,
  PackageCheck,
  Route,
  ShieldAlert,
  Truck,
  XCircle,
} from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/shared/card";
import {
  ProvenanceBadge,
  RouteSourceBadge,
  StatusBadge,
  TransferStatusBadge,
} from "@/components/shared/status-badge";
import { cn, formatMinorCurrency } from "@/components/shared/utils";
import {
  computeEtaDeadlineMarginMinutes,
  formatDeadlineMargin,
  formatMinutesDuration,
  formatUtcTimestamp,
  getDispatchStatusMeta,
  getReceiptStatusMeta,
  getReservationStatusMeta,
} from "./api-client";
import type { TransferRecordView, TransferStatus } from "./types";

const STEP_ORDER: Array<{
  key: string;
  label: string;
  description: string;
}> = [
  {
    key: "REQUEST",
    label: "1. Proposal & Queue",
    description: "Proposed & submitted for review",
  },
  {
    key: "RESERVE",
    label: "2. Approved & Reserved",
    description: "FEFO donor stock locked",
  },
  {
    key: "DISPATCH",
    label: "3. Dispatched",
    description: "Donor handoff & TRANSFER_OUT",
  },
  {
    key: "TRANSIT",
    label: "4. In Transit",
    description: "Corridor SLA monitoring",
  },
  {
    key: "RECEIVE",
    label: "5. Delivered & Reconciled",
    description: "Recipient receipt & TRANSFER_IN",
  },
];

function getStepIndex(status: TransferStatus): number {
  switch (status) {
    case "PROPOSED":
    case "PENDING_APPROVAL":
      return 0;
    case "RESERVED":
      return 1;
    case "DISPATCHED":
      return 2;
    case "IN_TRANSIT":
    case "PARTIALLY_RECEIVED":
      return 3;
    case "COMPLETED":
      return 4;
    case "REJECTED":
    case "CANCELLED":
    case "EXCEPTION":
      return -1;
  }
}

export function TransferLifecycleStepper({
  record,
}: {
  record: TransferRecordView;
}) {
  const status = record.transfer.status;
  const activeIndex = getStepIndex(status);
  const isTerminalInterruption =
    status === "REJECTED" || status === "CANCELLED" || status === "EXCEPTION";

  return (
    <Card>
      <CardHeader className="py-3.5">
        <div>
          <CardTitle>Transfer Lifecycle Stage</CardTitle>
          <CardDescription>
            Authoritative backend state progression (approval atomically creates FEFO reservation)
          </CardDescription>
        </div>
        <div className="flex items-center gap-2">
          <TransferStatusBadge status={status} />
          <ProvenanceBadge provenance="VERIFIED" compact />
        </div>
      </CardHeader>
      <CardContent className="pt-4">
        <ol
          aria-label="Transfer lifecycle steps"
          className="grid grid-cols-1 gap-3 md:grid-cols-5"
        >
          {STEP_ORDER.map((step, idx) => {
            const isComplete =
              !isTerminalInterruption &&
              (status === "COMPLETED" ? idx <= 4 : idx < activeIndex);
            const isCurrent =
              !isTerminalInterruption &&
              status !== "COMPLETED" &&
              idx === activeIndex;

            return (
              <li
                key={step.key}
                aria-current={isCurrent ? "step" : undefined}
                className={cn(
                  "rounded-lg border p-3 transition-colors",
                  isComplete && "border-[#BBF7D0] bg-[#F0FDF4]",
                  isCurrent && "border-[#2563EB] bg-[#EFF6FF]",
                  !isComplete &&
                    !isCurrent &&
                    "border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B]",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={cn(
                      "text-xs font-semibold",
                      isComplete
                        ? "text-[#166534]"
                        : isCurrent
                          ? "text-[#1E40AF]"
                          : "text-[#475569]",
                    )}
                  >
                    {step.label}
                  </span>
                  {isComplete ? (
                    <CheckCircle2
                      className="size-4 shrink-0 text-[#166534]"
                      aria-hidden="true"
                    />
                  ) : isCurrent ? (
                    <Clock
                      className="size-4 shrink-0 text-[#2563EB]"
                      aria-hidden="true"
                    />
                  ) : null}
                </div>
                <p className="mt-1 text-[11px] leading-4 text-[#475569]">
                  {step.description}
                </p>
              </li>
            );
          })}
        </ol>

        {isTerminalInterruption ? (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]">
            <ShieldAlert className="size-4 shrink-0" aria-hidden="true" />
            <span>
              {status === "REJECTED"
                ? "Workflow halted at approval review: proposal was rejected prior to stock reservation."
                : status === "CANCELLED"
                  ? "Workflow cancelled prior to dispatch; any active reservations were released."
                  : "Shipment closed with transit discrepancy exception; unreceived balance recorded without inflating recipient stock."}
            </span>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

export function ThreeAxisStatusStrip({
  record,
  asOfIso,
}: {
  record: TransferRecordView;
  asOfIso: string;
}) {
  const reservation = getReservationStatusMeta(record, asOfIso);
  const dispatch = getDispatchStatusMeta(record);
  const receipt = getReceiptStatusMeta(record);

  return (
    <div
      className="grid grid-cols-1 gap-4 lg:grid-cols-3"
      aria-label="Reservation, dispatch, and receipt status"
    >
      <Card>
        <CardContent className="space-y-2.5 p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]">
              <Lock className="size-3.5 text-[#075985]" aria-hidden="true" />
              Reservation Status
            </span>
            <StatusBadge
              tone={reservation.tone}
              label={reservation.label}
              compact
            />
          </div>
          <p className="text-xs leading-5 text-[#334155]">{reservation.detail}</p>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#F1F5F9] pt-2 text-[11px] text-[#64748B]">
            <span>
              Approved:{" "}
              <strong className="mb-tabular text-[#0F172A]">
                {record.transfer.approvedQuantity ?? "—"}
              </strong>{" "}
              / {record.transfer.proposedQuantity} {record.medicine.unitOfMeasure}
            </span>
            {record.reservationExpiresAt ? (
              <span
                className={cn(
                  "mb-tabular",
                  reservation.isExpired && "font-semibold text-[#991B1B]",
                )}
              >
                Expires: {formatUtcTimestamp(record.reservationExpiresAt)}
              </span>
            ) : null}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="space-y-2.5 p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]">
              <Truck className="size-3.5 text-[#1E40AF]" aria-hidden="true" />
              Dispatch Status
            </span>
            <StatusBadge tone={dispatch.tone} label={dispatch.label} compact />
          </div>
          <p className="text-xs leading-5 text-[#334155]">{dispatch.detail}</p>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#F1F5F9] pt-2 text-[11px] text-[#64748B]">
            <span>
              Dispatched Qty:{" "}
              <strong className="mb-tabular text-[#0F172A]">
                {record.transfer.dispatchedQuantity ?? "—"}
              </strong>
            </span>
            <span>
              Donor: <strong className="text-[#0F172A]">{record.donorFacility.code}</strong>
            </span>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="space-y-2.5 p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]">
              <PackageCheck
                className="size-3.5 text-[#166534]"
                aria-hidden="true"
              />
              Receipt Status
            </span>
            <StatusBadge tone={receipt.tone} label={receipt.label} compact />
          </div>
          <p className="text-xs leading-5 text-[#334155]">{receipt.detail}</p>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#F1F5F9] pt-2 text-[11px] text-[#64748B]">
            <span className="mb-tabular">
              Good:{" "}
              <strong className="text-[#166534]">
                {receipt.receivedGoodQuantity}
              </strong>{" "}
              · Damaged:{" "}
              <strong className="text-[#9A3412]">
                {receipt.receivedDamagedQuantity}
              </strong>
              {receipt.discrepancyQuantity > 0 ? (
                <>
                  {" "}
                  · Loss:{" "}
                  <strong className="text-[#991B1B]">
                    {receipt.discrepancyQuantity}
                  </strong>
                </>
              ) : null}
            </span>
            <span className="mb-tabular">
              Open: <strong className="text-[#0F172A]">{receipt.remainingUnreceivedQuantity}</strong>
            </span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export function RejectionReasonBanner({
  record,
  onInspectTimeline,
}: {
  record: TransferRecordView;
  onInspectTimeline?: () => void;
}) {
  if (record.transfer.status !== "REJECTED") return null;
  const rejectedEvt = [...record.events]
    .reverse()
    .find((e) => e.toStatus === "REJECTED");

  return (
    <div
      role="region"
      aria-label="Rejection reason details"
      className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-4 text-[#991B1B]"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <XCircle className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          <div className="space-y-1">
            <h3 className="text-sm font-semibold">
              Proposal Rejected — Mandatory Reason Recorded
            </h3>
            <p className="text-sm leading-5 text-[#0F172A]">
              {record.rejectionReason ??
                "Rejected during approval review without additional narrative."}
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#64748B]">
              <span>
                Reviewer:{" "}
                <strong className="text-[#0F172A]">
                  {rejectedEvt?.actorName ??
                    (rejectedEvt?.actorUserId
                      ? rejectedEvt.actorUserId.slice(0, 8)
                      : record.approvedByName ?? "Authorised Reviewer")}
                </strong>
              </span>
              {rejectedEvt?.createdAt ? (
                <span className="mb-tabular">
                  Recorded: {formatUtcTimestamp(rejectedEvt.createdAt)}
                </span>
              ) : null}
            </div>
          </div>
        </div>

        {onInspectTimeline ? (
          <button
            type="button"
            onClick={onInspectTimeline}
            className="shrink-0 rounded-md border border-[#FECACA] bg-white px-3 py-1.5 text-xs font-medium text-[#991B1B] hover:bg-[#FEF2F2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
          >
            Jump to Approval Timeline
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function PartialDeliveryBanner({
  record,
  onRecordRemainingReceipt,
  canReceive,
}: {
  record: TransferRecordView;
  onRecordRemainingReceipt?: () => void;
  canReceive?: boolean;
}) {
  const receipt = getReceiptStatusMeta(record);
  if (!receipt.isPartialDelivery) return null;

  const totalDispatched = Math.max(1, receipt.dispatchedOrApprovedQuantity);
  const goodPct = Math.min(
    100,
    Math.round((receipt.receivedGoodQuantity / totalDispatched) * 100),
  );
  const dmgPct = Math.min(
    100 - goodPct,
    Math.round((receipt.receivedDamagedQuantity / totalDispatched) * 100),
  );

  return (
    <div
      role="region"
      aria-label="Partial delivery reconciliation summary"
      className="rounded-lg border border-[#FEF08A] bg-[#FEFCE8] p-4 text-[#854D0E]"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          <div className="space-y-2">
            <div>
              <h3 className="text-sm font-semibold">
                Partial Delivery Recorded — {receipt.remainingUnreceivedQuantity}{" "}
                {record.medicine.unitOfMeasure} Still Open In Transit
              </h3>
              <p className="mt-0.5 text-xs leading-5 text-[#475569]">
                Recipient inventory has been credited only for accepted good units (
                {receipt.receivedGoodQuantity}). Damaged units (
                {receipt.receivedDamagedQuantity}) are quarantined on arrival and
                excluded from usable stock.
              </p>
            </div>

            <div className="max-w-lg space-y-1">
              <div
                className="flex h-2.5 w-full overflow-hidden rounded-full bg-[#E2E8F0]"
                aria-label="Partial receipt progress"
              >
                <div
                  className="bg-[#16A34A]"
                  style={{ width: `${goodPct}%` }}
                  title={`Good received: ${receipt.receivedGoodQuantity}`}
                />
                <div
                  className="bg-[#D97706]"
                  style={{ width: `${dmgPct}%` }}
                  title={`Damaged quarantined: ${receipt.receivedDamagedQuantity}`}
                />
              </div>
              <div className="mb-tabular flex flex-wrap gap-3 text-[11px] text-[#475569]">
                <span>Dispatched: {receipt.dispatchedOrApprovedQuantity}</span>
                <span className="text-[#166534]">
                  Good: {receipt.receivedGoodQuantity}
                </span>
                <span className="text-[#9A3412]">
                  Damaged (Quarantined): {receipt.receivedDamagedQuantity}
                </span>
                <span className="font-semibold text-[#854D0E]">
                  Remaining Unreceived: {receipt.remainingUnreceivedQuantity}
                </span>
              </div>
            </div>
          </div>
        </div>

        {canReceive && onRecordRemainingReceipt ? (
          <button
            type="button"
            onClick={onRecordRemainingReceipt}
            className="shrink-0 rounded-md bg-[#2563EB] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1D4ED8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
          >
            Record Remaining Receipt
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function SlaAndCostCard({
  record,
  asOfIso,
}: {
  record: TransferRecordView;
  asOfIso: string;
}) {
  const { transfer, routeSnapshot, costSnapshot, recommendationSummary } = record;
  const marginMinutes =
    recommendationSummary?.deadlineMarginMinutes ??
    computeEtaDeadlineMarginMinutes(
      transfer.estimatedArrivalAt,
      transfer.requiredBy,
    );
  const currency = costSnapshot?.currency ?? "INR";
  const costSourceLabel =
    costSnapshot?.source === "QUOTE"
      ? "ESTIMATED"
      : "SIMULATED";

  const hasCostComponents =
    costSnapshot &&
    (costSnapshot.totalCostMinor !== null ||
      costSnapshot.fixedVehicleMinor !== null ||
      costSnapshot.distanceCostMinor !== null);

  return (
    <Card>
      <CardHeader className="py-3.5">
        <div>
          <CardTitle>ETA, Delivery Deadline &amp; Transport Cost</CardTitle>
          <CardDescription>
            Deterministic corridor timing and simulated INR logistics snapshot
          </CardDescription>
        </div>
        <div className="flex items-center gap-1.5">
          {routeSnapshot ? (
            <RouteSourceBadge
              source={
                routeSnapshot.source === "CACHE" && routeSnapshot.originalSource
                  ? routeSnapshot.originalSource
                  : routeSnapshot.source
              }
              compact
            />
          ) : null}
          <ProvenanceBadge provenance={costSourceLabel} compact />
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* ETA & Deadline Block */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
              <Clock className="size-3.5" aria-hidden="true" />
              Expected Arrival (ETA)
            </span>
            <p className="mb-tabular mt-1 text-sm font-semibold text-[#0F172A]">
              {formatUtcTimestamp(transfer.estimatedArrivalAt)}
            </p>
            {routeSnapshot?.travelDurationMinutes != null ? (
              <p className="mb-tabular mt-0.5 text-xs text-[#475569]">
                Road travel: {formatMinutesDuration(routeSnapshot.travelDurationMinutes)}
              </p>
            ) : null}
          </div>

          <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
              <Boxes className="size-3.5" aria-hidden="true" />
              Hard Delivery Deadline
            </span>
            <p className="mb-tabular mt-1 text-sm font-semibold text-[#0F172A]">
              {formatUtcTimestamp(transfer.requiredBy)}
            </p>
            <p
              className={cn(
                "mb-tabular mt-0.5 text-xs font-medium",
                marginMinutes === null
                  ? "text-[#64748B]"
                  : marginMinutes >= 0
                    ? "text-[#166534]"
                    : "text-[#991B1B]",
              )}
            >
              Margin: {formatDeadlineMargin(marginMinutes)}
            </p>
          </div>
        </div>

        {/* Distance & Reservation Expiry */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-md border border-[#E2E8F0] px-3 py-2.5">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
              <Route className="size-3.5" aria-hidden="true" />
              Corridor Distance
            </span>
            <div className="mb-tabular mt-1 flex flex-wrap items-baseline gap-2 text-xs text-[#0F172A]">
              <span>
                Road:{" "}
                <strong>
                  {routeSnapshot?.roadDistanceKm != null
                    ? `${routeSnapshot.roadDistanceKm.toFixed(1)} km`
                    : "Unavailable"}
                </strong>
              </span>
              <span className="text-[#64748B]">
                (Straight:{" "}
                {routeSnapshot?.straightLineDistanceKm != null
                  ? `${routeSnapshot.straightLineDistanceKm.toFixed(2)} km`
                  : "Unknown"}
                )
              </span>
            </div>
          </div>

          <div className="rounded-md border border-[#E2E8F0] px-3 py-2.5">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
              <Lock className="size-3.5" aria-hidden="true" />
              Reservation Window
            </span>
            <p className="mb-tabular mt-1 text-xs font-medium text-[#0F172A]">
              {record.reservationExpiresAt
                ? formatUtcTimestamp(record.reservationExpiresAt)
                : "Set on approval (min(deadline, +48h))"}
            </p>
            {record.reservationExpiresAt &&
            transfer.status === "RESERVED" &&
            Date.parse(asOfIso) > Date.parse(record.reservationExpiresAt) ? (
              <p className="mt-0.5 text-[11px] font-semibold text-[#991B1B]">
                Expired against scenario clock ({formatUtcTimestamp(asOfIso)})
              </p>
            ) : null}
          </div>
        </div>

        {/* Transportation Cost Breakdown */}
        <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-[#0F172A]">
              <Banknote className="size-4 text-[#1E40AF]" aria-hidden="true" />
              Transportation Cost Snapshot
            </span>
            <span className="rounded bg-white px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.04em] text-[#075985] border border-[#BAE6FD]">
              {costSnapshot?.source ?? "CONFIGURED_SIMULATION"} · {currency}
            </span>
          </div>

          {hasCostComponents ? (
            <div className="mt-2.5 space-y-1.5 text-xs">
              <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-1.5">
                <span className="font-medium text-[#475569]">
                  Total Estimated Transport Cost
                </span>
                <span className="mb-tabular text-sm font-bold text-[#0F172A]">
                  {formatMinorCurrency(costSnapshot?.totalCostMinor, currency)}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1 pt-1 text-[11px] text-[#475569]">
                <div className="flex justify-between">
                  <span>Fixed vehicle</span>
                  <span className="mb-tabular font-medium text-[#0F172A]">
                    {formatMinorCurrency(costSnapshot?.fixedVehicleMinor, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Distance fee</span>
                  <span className="mb-tabular font-medium text-[#0F172A]">
                    {formatMinorCurrency(costSnapshot?.distanceCostMinor, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Handling fee</span>
                  <span className="mb-tabular font-medium text-[#0F172A]">
                    {formatMinorCurrency(costSnapshot?.handlingCostMinor, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Cold-chain / special</span>
                  <span className="mb-tabular font-medium text-[#0F172A]">
                    {formatMinorCurrency(
                      costSnapshot?.coldChainCostMinor != null ||
                        costSnapshot?.specialHandlingMinor != null
                        ? (costSnapshot?.coldChainCostMinor ?? 0) +
                            (costSnapshot?.specialHandlingMinor ?? 0)
                        : null,
                      currency,
                    )}
                  </span>
                </div>
              </div>
              {costSnapshot?.costPerUnitMinor != null ? (
                <div className="flex justify-between border-t border-[#E2E8F0] pt-1.5 text-[11px] text-[#475569]">
                  <span>Cost per unit</span>
                  <span className="mb-tabular font-semibold text-[#0F172A]">
                    {formatMinorCurrency(costSnapshot.costPerUnitMinor, currency)} /{" "}
                    {record.medicine.unitOfMeasure}
                  </span>
                </div>
              ) : null}
            </div>
          ) : (
            <p className="mt-2 text-xs text-[#64748B]">
              Simulated cost rate card snapshot recorded ({currency}); itemized line-item
              amounts were not attached to this transfer snapshot.
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
