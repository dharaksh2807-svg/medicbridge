"use client";

import * as React from "react";
import {
  CheckCircle2,
  Clock,
  FileText,
  History,
  ShieldCheck,
  Truck,
  UserCheck,
  XCircle,
} from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/shared/card";
import { ProvenanceBadge, TransferStatusBadge } from "@/components/shared/status-badge";
import { formatUtcTimestamp } from "./api-client";
import type { TransferEventView, TransferRecordView } from "./types";

function formatActorLabel(
  name: string | null | undefined,
  userId: string | null | undefined,
  emptyLabel: string,
): string {
  if (name) return name;
  if (userId) return `User ${userId.slice(0, 8)}`;
  return emptyLabel;
}

function getEventDotColor(evt: TransferEventView): string {
  switch (evt.toStatus) {
    case "COMPLETED":
      return "border-[#16A34A] bg-[#F0FDF4] text-[#166534]";
    case "REJECTED":
    case "EXCEPTION":
      return "border-[#DC2626] bg-[#FEF2F2] text-[#991B1B]";
    case "RESERVED":
    case "DISPATCHED":
      return "border-[#0284C7] bg-[#F0F9FF] text-[#075985]";
    case "IN_TRANSIT":
    case "PARTIALLY_RECEIVED":
      return "border-[#D97706] bg-[#FFF7ED] text-[#9A3412]";
    case "PENDING_APPROVAL":
      return "border-[#CA8A04] bg-[#FEFCE8] text-[#854D0E]";
    default:
      return "border-[#CBD5E1] bg-[#F1F5F9] text-[#334155]";
  }
}

export function TransferTimeline({
  record,
  compact = false,
  id,
}: {
  record: TransferRecordView;
  compact?: boolean;
  id?: string;
}) {
  const isRejected = record.transfer.status === "REJECTED";
  const decisionEvent = [...record.events]
    .reverse()
    .find(
      (e) =>
        e.toStatus === "RESERVED" ||
        e.toStatus === "REJECTED" ||
        e.toStatus === "CANCELLED",
    );

  return (
    <Card id={id}>
      <CardHeader className="py-3.5">
        <div>
          <CardTitle className="flex items-center gap-2">
            <History className="size-4 text-[#1E40AF]" aria-hidden="true" />
            <span>Approval History &amp; Transfer Timeline</span>
          </CardTitle>
          <CardDescription>
            Append-only transfer state events and separation-of-duties actors
          </CardDescription>
        </div>
        <ProvenanceBadge provenance="VERIFIED" compact />
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Approval & Lifecycle Actor Summary */}
        <div
          aria-label="Approval and custody actors"
          className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
        >
          <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
              <FileText className="size-3.5" aria-hidden="true" />
              Requested By
            </span>
            <p className="mt-1 text-xs font-semibold text-[#0F172A]">
              {formatActorLabel(
                record.requestedByName,
                record.requestedById,
                "Unknown Requester",
              )}
            </p>
            <p className="mb-tabular mt-0.5 text-[11px] text-[#64748B]">
              {formatUtcTimestamp(record.createdAt)}
            </p>
          </div>

          <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
              {isRejected ? (
                <XCircle className="size-3.5 text-[#991B1B]" aria-hidden="true" />
              ) : (
                <UserCheck className="size-3.5 text-[#166534]" aria-hidden="true" />
              )}
              {isRejected ? "Rejected By" : "Approved / Reserved By"}
            </span>
            <p className="mt-1 text-xs font-semibold text-[#0F172A]">
              {isRejected
                ? formatActorLabel(
                    decisionEvent?.actorName ?? record.approvedByName,
                    decisionEvent?.actorUserId ?? record.approvedById,
                    "Recorded Reviewer",
                  )
                : formatActorLabel(
                    record.approvedByName ?? decisionEvent?.actorName,
                    record.approvedById,
                    "Awaiting Donor Approval",
                  )}
            </p>
            <p className="mb-tabular mt-0.5 text-[11px] text-[#64748B]">
              {record.approvedAt
                ? formatUtcTimestamp(record.approvedAt)
                : decisionEvent?.createdAt
                  ? formatUtcTimestamp(decisionEvent.createdAt)
                  : "Pending review"}
            </p>
          </div>

          {!compact ? (
            <>
              <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
                  <Truck className="size-3.5 text-[#1E40AF]" aria-hidden="true" />
                  Dispatched By
                </span>
                <p className="mt-1 text-xs font-semibold text-[#0F172A]">
                  {formatActorLabel(
                    record.dispatchedByName,
                    record.dispatchedById,
                    "Not Dispatched",
                  )}
                </p>
                {record.transfer.dispatchedQuantity != null ? (
                  <p className="mb-tabular mt-0.5 text-[11px] text-[#64748B]">
                    Qty: {record.transfer.dispatchedQuantity}{" "}
                    {record.medicine.unitOfMeasure}
                  </p>
                ) : null}
              </div>

              <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
                  <ShieldCheck
                    className="size-3.5 text-[#166534]"
                    aria-hidden="true"
                  />
                  Received By
                </span>
                <p className="mt-1 text-xs font-semibold text-[#0F172A]">
                  {formatActorLabel(
                    record.receivedByName,
                    record.receivedById,
                    "Awaiting Receipt",
                  )}
                </p>
                <p className="mb-tabular mt-0.5 text-[11px] text-[#64748B]">
                  Received: {record.transfer.receivedQuantity}{" "}
                  {record.medicine.unitOfMeasure}
                </p>
              </div>
            </>
          ) : null}
        </div>

        {/* Chronological Event Timeline */}
        {record.events.length === 0 ? (
          <div className="rounded-md border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-4 py-4 text-xs text-[#64748B]">
            No persisted transition events returned yet for this transfer record.
          </div>
        ) : (
          <ol
            aria-label="Chronological transfer event timeline"
            className="relative space-y-3 border-l-2 border-[#E2E8F0] pl-4"
          >
            {record.events.map((evt, index) => (
              <li
                key={evt.id || `${evt.toStatus}-${evt.createdAt}-${index}`}
                className="relative rounded-md border border-[#E2E8F0] bg-white p-3"
              >
                <span
                  aria-hidden="true"
                  className={`absolute -left-[25px] top-3.5 flex size-4 items-center justify-center rounded-full border ${getEventDotColor(evt)}`}
                >
                  {evt.toStatus === "COMPLETED" ? (
                    <CheckCircle2 className="size-2.5" />
                  ) : evt.toStatus === "REJECTED" ? (
                    <XCircle className="size-2.5" />
                  ) : (
                    <Clock className="size-2.5" />
                  )}
                </span>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {evt.fromStatus ? (
                      <>
                        <span className="mb-mono text-[11px] text-[#64748B]">
                          {evt.fromStatus}
                        </span>
                        <span className="text-xs text-[#94A3B8]">→</span>
                      </>
                    ) : null}
                    <TransferStatusBadge status={evt.toStatus} compact />
                  </div>
                  <span className="mb-tabular text-[11px] text-[#64748B]">
                    {formatUtcTimestamp(evt.createdAt)}
                  </span>
                </div>

                {evt.note ? (
                  <p className="mt-1.5 text-xs leading-5 text-[#1E293B]">
                    {evt.note}
                  </p>
                ) : null}

                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#64748B]">
                  <span>
                    Actor:{" "}
                    <strong className="text-[#334155]">
                      {evt.actorName ??
                        (evt.actorUserId
                          ? evt.actorUserId.slice(0, 8)
                          : "System")}
                    </strong>
                    {evt.actorRoleLabel ? ` (${evt.actorRoleLabel})` : ""}
                  </span>
                  {evt.idempotencyKey ? (
                    <span className="mb-mono">Key: {evt.idempotencyKey}</span>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
