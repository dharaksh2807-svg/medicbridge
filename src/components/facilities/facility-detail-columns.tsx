"use client";

import Link from "next/link";
import { ArrowLeftRight, CalendarClock, CheckCircle2 } from "lucide-react";

import { type DataTableColumn } from "@/components/shared/data-table";

import {
  ColdChainBadge,
  CriticalityBadge,
  ProvenanceBadge,
  RouteSourceBadge,
  StatusBadge,
  TransferStatusBadge,
  UrgencyTierBadge,
} from "@/components/shared/status-badge";
import { cn, formatMinorCurrency } from "@/components/shared/utils";

import type {
  FacilityExpiryAlert,
  FacilityMedicineStockRow,
  FacilityTransferRow,
} from "./types";

export const stockColumns: DataTableColumn<FacilityMedicineStockRow>[] = [
  {
    id: "medicine",
    header: "Medicine",
    sortable: true,
    hideable: false,
    minWidthClass: "min-w-[220px]",
    sortValue: (r) => r.medicine.displayName,
    renderCell: (r) => (
      <div className="space-y-0.5 py-0.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mb-mono text-xs font-semibold text-[#0F766E]">
            {r.medicine.canonicalCode}
          </span>
          <CriticalityBadge criticality={r.medicine.criticality} compact />
          {r.medicine.storageRequirements.some((s) =>
            s.toUpperCase().includes("COLD"),
          ) ? (
            <ColdChainBadge requirement="COLD_CHAIN" compact />
          ) : null}
        </div>
        <p className="font-medium text-[#0F172A]">{r.medicine.displayName}</p>
        <p className="text-[11px] text-[#64748B]">
          {r.medicine.strength} · {r.medicine.dosageForm}
        </p>
      </div>
    ),
  },
  {
    id: "usable",
    header: "Usable",
    align: "right",
    numeric: true,
    sortable: true,
    sortValue: (r) => r.position.usableAvailableQuantity,
    renderCell: (r) => (
      <span className="font-bold text-[#0F172A]">
        {r.position.usableAvailableQuantity}
      </span>
    ),
  },
  {
    id: "physical",
    header: "Physical",
    align: "right",
    numeric: true,
    sortable: true,
    sortValue: (r) => r.position.physicalQuantity,
    renderCell: (r) => <span>{r.position.physicalQuantity}</span>,
  },
  {
    id: "buckets",
    header: "Res / Quar / Exp",
    align: "right",
    numeric: true,
    renderCell: (r) => (
      <span className="text-xs text-[#475569]">
        {r.position.reservedQuantity} / {r.position.quarantinedQuantity} /{" "}
        {r.position.expiredQuantity}
      </span>
    ),
  },
  {
    id: "inbound",
    header: "Confirmed Inbound",
    align: "right",
    numeric: true,
    sortable: true,
    sortValue: (r) => r.position.inTransitInboundQuantity,
    renderCell: (r) => (
      <div className="text-right">
        <span className="font-semibold text-[#0F172A]">
          {r.position.inTransitInboundQuantity}
        </span>
        {r.openProposedQuantity > 0 ? (
          <p className="text-[10px] text-[#64748B]">
            +{r.openProposedQuantity} proposed
          </p>
        ) : null}
      </div>
    ),
  },
  {
    id: "cover",
    header: "ADU / Cover",
    align: "right",
    numeric: true,
    sortable: true,
    sortValue: (r) => r.daysOfSupply ?? 9999,
    renderCell: (r) => (
      <div className="text-right">
        <p className="font-semibold text-[#0F172A]">
          {r.daysOfSupply !== null
            ? `${r.daysOfSupply.toFixed(1)}d`
            : "Unknown"}
        </p>
        <p className="text-[11px] text-[#64748B]">
          {r.averageDailyUsage.toFixed(1)}/d · SS {r.safetyStockQuantity}
        </p>
      </div>
    ),
  },
  {
    id: "status",
    header: "Status",
    renderCell: (r) =>
      r.stockStatus === "SHORTAGE" ? (
        <UrgencyTierBadge tier={r.urgencyTier} compact />
      ) : r.stockStatus === "EXPIRY_RISK" ? (
        <StatusBadge
          tone="warning"
          label={`Expiring (${r.expiringSoonQuantity})`}
          icon={CalendarClock}
          compact
        />
      ) : r.stockStatus === "SURPLUS" ? (
        <StatusBadge
          tone="surplus"
          label={`Surplus (${r.surplusAvailableQuantity})`}
          compact
        />
      ) : (
        <StatusBadge
          tone="healthy"
          label="Healthy"
          icon={CheckCircle2}
          compact
        />
      ),
  },
];

export const expiryColumns: DataTableColumn<FacilityExpiryAlert>[] = [
  {
    id: "batch",
    header: "Batch & FEFO",
    sortable: true,
    hideable: false,
    sortValue: (r) => r.daysToExpiry,
    renderCell: (r) => (
      <div>
        <div className="flex items-center gap-1.5">
          <span className="mb-mono font-semibold text-[#0F766E]">
            {r.batch.batchNumber}
          </span>
          <StatusBadge tone="neutral" label={`FEFO #${r.fefoRank}`} compact />
        </div>
        <p className="mt-0.5 font-medium text-[#0F172A]">
          {r.medicine.displayName}
        </p>
      </div>
    ),
  },
  {
    id: "expiry",
    header: "Expiry Date",
    sortable: true,
    sortValue: (r) => r.daysToExpiry,
    renderCell: (r) => (
      <div>
        <p className="mb-mono text-xs font-semibold text-[#0F172A]">
          {r.batch.expiryDate}
        </p>
        <p
          className={cn(
            "mb-tabular text-[11px] font-medium",
            r.daysToExpiry < 0
              ? "text-[#991B1B]"
              : r.daysToExpiry <= 15
                ? "text-[#9A3412]"
                : "text-[#854D0E]",
          )}
        >
          {r.daysToExpiry < 0
            ? `Expired ${Math.abs(r.daysToExpiry)}d ago`
            : `${r.daysToExpiry}d remaining`}
        </p>
      </div>
    ),
  },
  {
    id: "quality",
    header: "Quality",
    renderCell: (r) => (
      <StatusBadge
        tone={
          r.batch.qualityStatus === "EXPIRED"
            ? "critical"
            : r.batch.qualityStatus === "QUARANTINED"
              ? "warning"
              : "healthy"
        }
        label={r.batch.qualityStatus}
        compact
      />
    ),
  },
  {
    id: "usable",
    header: "Usable Qty",
    align: "right",
    numeric: true,
    renderCell: (r) => (
      <span className="font-semibold text-[#0F172A]">
        {r.batch.usableAvailableQuantity}
      </span>
    ),
  },
  {
    id: "unused",
    header: "Est. Unused",
    align: "right",
    numeric: true,
    sortable: true,
    sortValue: (r) => r.potentiallyUnusedQuantity,
    renderCell: (r) => (
      <div className="text-right">
        <span className="font-bold text-[#9A3412]">
          {r.potentiallyUnusedQuantity}
        </span>
        <p className="text-[10px] text-[#64748B]">
          Est. local use: {r.projectedLocalConsumption}
        </p>
      </div>
    ),
  },
  {
    id: "action",
    header: "Recommended Action",
    renderCell: (r) => (
      <div className="flex items-center gap-1.5">
        <StatusBadge
          tone={
            r.recommendedAction === "QUARANTINE_OR_WRITEOFF"
              ? "critical"
              : r.recommendedAction === "REDISTRIBUTE_SURPLUS"
                ? "surplus"
                : "warning"
          }
          label={r.recommendedAction.replaceAll("_", " ")}
          compact
        />
        <ProvenanceBadge provenance={r.provenance} compact />
      </div>
    ),
  },
];

export const transferColumns: DataTableColumn<FacilityTransferRow>[] = [
  {
    id: "code",
    header: "Transfer",
    sortable: true,
    hideable: false,
    sortValue: (r) => r.transfer.code,
    renderCell: (r) => (
      <div>
        <span className="mb-mono text-xs font-bold text-[#0F766E]">
          {r.transfer.code}
        </span>
        <p className="mt-0.5 font-medium text-[#0F172A]">{r.medicineName}</p>
      </div>
    ),
  },
  {
    id: "direction",
    header: "Direction & Route",
    renderCell: (r) => {
      const counterpartyId =
        r.direction === "INCOMING"
          ? r.transfer.donorFacilityId
          : r.transfer.recipientFacilityId;
      const counterpartyCode =
        r.direction === "INCOMING"
          ? r.donorFacilityCode
          : r.recipientFacilityCode;
      const counterpartyName =
        r.direction === "INCOMING"
          ? r.donorFacilityName
          : r.recipientFacilityName;

      return (
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusBadge
              tone={r.direction === "INCOMING" ? "surplus" : "neutral"}
              label={r.direction === "INCOMING" ? "Incoming" : "Outgoing"}
              icon={ArrowLeftRight}
              compact
            />
            <Link
              href={`/facilities/${counterpartyId}`}
              className="mb-mono text-xs font-semibold text-[#0F766E] hover:underline"
            >
              {r.direction === "INCOMING" ? "From" : "To"} {counterpartyCode}
            </Link>
          </div>
          <p className="text-xs text-[#64748B]">{counterpartyName}</p>
        </div>
      );
    },
  },
  {
    id: "qty",
    header: "Quantities",
    align: "right",
    numeric: true,
    renderCell: (r) => (
      <div className="text-right">
        <p className="font-semibold text-[#0F172A]">
          {r.transfer.approvedQuantity ?? r.transfer.proposedQuantity}{" "}
          <span className="text-xs font-normal text-[#64748B]">
            {r.unitOfMeasure.toLowerCase()}
          </span>
        </p>
        <p className="text-[11px] text-[#64748B]">
          Disp: {r.transfer.dispatchedQuantity ?? 0} · Rec:{" "}
          {r.transfer.receivedQuantity}
        </p>
      </div>
    ),
  },
  {
    id: "status",
    header: "Lifecycle Status",
    renderCell: (r) => (
      <div className="space-y-1">
        <TransferStatusBadge status={r.transfer.status} compact />
        {r.reservationExpiresAt ? (
          <p className="mb-mono text-[10px] text-[#075985]">
            Res. exp: {r.reservationExpiresAt.slice(0, 10)}
          </p>
        ) : null}
      </div>
    ),
  },
  {
    id: "logistics",
    header: "Logistics & Est. Cost",
    renderCell: (r) => (
      <div className="space-y-0.5 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <RouteSourceBadge source={r.routeSource} compact />
          {r.roadDistanceKm !== null ? (
            <span className="mb-tabular font-medium text-[#0F172A]">
              {r.roadDistanceKm.toFixed(1)} km
            </span>
          ) : null}
        </div>
        <p className="mb-tabular text-[#475569]">
          {formatMinorCurrency(r.estimatedCostMinor, r.currency)} (Simulated)
        </p>
      </div>
    ),
  },
];
