"use client";

import * as React from "react";
import {
  AlertTriangle,
  Archive,
  ArrowDownLeft,
  ArrowUpRight,
  Building2,
  CalendarClock,
  CheckCircle2,
  FlaskConical,
  Lock,
  PackageCheck,
  ShieldAlert,
  ShieldCheck,
  Truck,
} from "lucide-react";
import type { BatchDTO, InventoryPositionDTO } from "@/contracts/dto";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/shared/card";
import {
  ErrorBanner,
} from "@/components/shared/error-state";
import {
  ProvenanceBadge,
  StatusBadge,
} from "@/components/shared/status-badge";
import type {
  CanonicalRoleCode,
  DataProvenance,
  SemanticTone,
  ShellFacilitySummary,
} from "@/components/shared/types";
import { cn } from "@/components/shared/utils";

/**
 * Advisory UI permission helper matching src/server/permissions/policy.ts.
 * Authoritative enforcement always happens on the server.
 */
export function canRecordInventoryEvents(
  roles: CanonicalRoleCode[],
  facilityId: string | null,
  memberFacilityIds: string[],
): { allowed: boolean; reason: string } {
  if (!facilityId) {
    return {
      allowed: false,
      reason: "Select a specific facility before recording stock movements.",
    };
  }
  if (roles.includes("PLATFORM_ADMIN")) {
    return {
      allowed: true,
      reason: "Platform Admin permitted across active facilities.",
    };
  }
  if (!memberFacilityIds.includes(facilityId)) {
    return {
      allowed: false,
      reason: "Active facility membership is required to mutate stock here.",
    };
  }
  if (roles.includes("INVENTORY_OFFICER")) {
    return {
      allowed: true,
      reason: "Inventory Officer permitted for assigned facility stock events.",
    };
  }
  return {
    allowed: false,
    reason:
      "Read-only in inventory module: only Inventory Officer (assigned facility) or Platform Admin may post stock mutations.",
  };
}

export function formatCategoryLabel(category: string): string {
  return category
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function diffCalendarDays(
  targetIsoDate: string,
  referenceIsoDate: string,
): number | null {
  const targetMs = Date.parse(`${targetIsoDate.slice(0, 10)}T00:00:00.000Z`);
  const refMs = Date.parse(`${referenceIsoDate.slice(0, 10)}T00:00:00.000Z`);
  if (!Number.isFinite(targetMs) || !Number.isFinite(refMs)) return null;
  return Math.round((targetMs - refMs) / 86_400_000);
}

export function ExpiryStatusPill({
  expiryDate,
  expiredQuantity,
  referenceDate,
  compact = false,
}: {
  expiryDate: string;
  expiredQuantity?: number;
  referenceDate?: string | null;
  compact?: boolean;
}) {
  const ref = referenceDate ? referenceDate.slice(0, 10) : null;
  const days = ref ? diffCalendarDays(expiryDate, ref) : null;
  const isExpired =
    (expiredQuantity ?? 0) > 0 || (days !== null && days < 0);

  let tone: SemanticTone = "healthy";
  let label = expiryDate.slice(0, 10);

  if (isExpired) {
    tone = "critical";
    label =
      days !== null && days < 0
        ? `Expired (${Math.abs(days)}d ago)`
        : "Expired";
  } else if (days !== null && days <= 15) {
    tone = "warning";
    label = `${days}d left`;
  } else if (days !== null && days <= 30) {
    tone = "caution";
    label = `${days}d left`;
  } else if (days !== null) {
    tone = "healthy";
    label = `${days}d left`;
  }

  return (
    <div className="inline-flex flex-wrap items-center gap-1.5">
      <span className="mb-mono text-xs font-medium text-[#0F172A]">
        {expiryDate.slice(0, 10)}
      </span>
      <StatusBadge
        tone={tone}
        label={label}
        icon={isExpired ? ShieldAlert : CalendarClock}
        compact={compact}
      />
    </div>
  );
}

export function BatchQualityBadge({
  batch,
  referenceDate,
  compact = false,
}: {
  batch: Pick<
    BatchDTO,
    | "qualityStatus"
    | "expiryDate"
    | "physicalQuantity"
    | "reservedQuantity"
    | "quarantinedQuantity"
    | "expiredQuantity"
    | "usableAvailableQuantity"
  >;
  referenceDate?: string | null;
  compact?: boolean;
}) {
  const ref = referenceDate ? referenceDate.slice(0, 10) : null;
  const isDateExpired = ref ? batch.expiryDate.slice(0, 10) < ref : false;

  if (batch.expiredQuantity > 0 || isDateExpired || batch.qualityStatus === "EXPIRED") {
    return (
      <StatusBadge
        tone="critical"
        label="Expired"
        icon={ShieldAlert}
        compact={compact}
      />
    );
  }
  if (batch.qualityStatus !== "RELEASED") {
    return (
      <StatusBadge
        tone="warning"
        label={batch.qualityStatus}
        icon={AlertTriangle}
        compact={compact}
      />
    );
  }
  if (batch.physicalQuantity === 0) {
    return (
      <StatusBadge
        tone="neutral"
        label="Depleted"
        icon={Archive}
        compact={compact}
      />
    );
  }
  if (batch.quarantinedQuantity > 0 && batch.usableAvailableQuantity === 0) {
    return (
      <StatusBadge
        tone="warning"
        label="Quarantined"
        icon={AlertTriangle}
        compact={compact}
      />
    );
  }
  if (batch.quarantinedQuantity > 0) {
    return (
      <StatusBadge
        tone="caution"
        label="Partial Quarantine"
        icon={AlertTriangle}
        compact={compact}
      />
    );
  }
  if (batch.reservedQuantity > 0 && batch.usableAvailableQuantity === 0) {
    return (
      <StatusBadge
        tone="surplus"
        label="Fully Reserved"
        icon={Lock}
        compact={compact}
      />
    );
  }
  return (
    <StatusBadge
      tone="healthy"
      label="Released · Eligible"
      icon={CheckCircle2}
      compact={compact}
    />
  );
}

const LEDGER_EVENT_STYLE: Record<
  string,
  { tone: SemanticTone; label: string; icon: React.ComponentType<{ className?: string }> }
> = {
  RECEIPT: { tone: "healthy", label: "Receipt", icon: ArrowDownLeft },
  TRANSFER_RECEIPT: { tone: "healthy", label: "Transfer Receipt", icon: PackageCheck },
  CONSUMPTION: { tone: "neutral", label: "Consumption", icon: ArrowUpRight },
  ADJUSTMENT_IN: { tone: "surplus", label: "Adjustment (+)", icon: ArrowDownLeft },
  ADJUSTMENT_OUT: { tone: "warning", label: "Adjustment (−)", icon: ArrowUpRight },
  RESERVE: { tone: "surplus", label: "Reserve", icon: Lock },
  RELEASE_RESERVATION: { tone: "neutral", label: "Release Reserve", icon: CheckCircle2 },
  QUARANTINE: { tone: "warning", label: "Quarantine", icon: AlertTriangle },
  RELEASE_QUARANTINE: { tone: "healthy", label: "Release Quarantine", icon: ShieldCheck },
  EXPIRE: { tone: "critical", label: "Expire", icon: ShieldAlert },
  DISPATCH: { tone: "surplus", label: "Dispatch", icon: Truck },
  WRITE_OFF: { tone: "critical", label: "Write Off", icon: Archive },
};

export function LedgerEventBadge({
  eventType,
  compact = false,
}: {
  eventType: string;
  compact?: boolean;
}) {
  const cfg = LEDGER_EVENT_STYLE[eventType] ?? {
    tone: "neutral" as SemanticTone,
    label: eventType,
    icon: Archive,
  };
  return (
    <StatusBadge
      tone={cfg.tone}
      label={cfg.label}
      icon={cfg.icon}
      compact={compact}
    />
  );
}

export function SignedDeltaCell({ delta }: { delta: number }) {
  if (delta === 0) {
    return <span className="mb-tabular mb-mono text-xs text-[#94A3B8]">0</span>;
  }
  return (
    <span
      className={cn(
        "mb-tabular mb-mono text-xs font-semibold",
        delta > 0 ? "text-[#166534]" : "text-[#9A3412]",
      )}
    >
      {delta > 0 ? `+${delta}` : String(delta)}
    </span>
  );
}

/**
 * Displays physical on-hand vs disjoint blocked/reserved buckets and separately
 * displays confirmed incoming / in-transit stock without combining them.
 */
export function InventoryPositionSummaryCards({
  position,
  unitOfMeasure,
  provenance = "VERIFIED",
}: {
  position: Pick<
    InventoryPositionDTO,
    | "physicalQuantity"
    | "usableAvailableQuantity"
    | "reservedQuantity"
    | "quarantinedQuantity"
    | "expiredQuantity"
    | "inTransitInboundQuantity"
    | "asOf"
  >;
  unitOfMeasure?: string;
  provenance?: DataProvenance;
}) {
  const unit = unitOfMeasure ? ` ${unitOfMeasure}` : " units";

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      {/* Physical & Disjoint Allocation Buckets */}
      <Card className="lg:col-span-9">
        <CardHeader className="py-3.5">
          <div>
            <CardTitle>Facility Stock Balances (On-Hand vs Reserved vs Blocked)</CardTitle>
            <CardDescription>
              {position.asOf ? (
                <>
                  Authoritative API buckets as of{" "}
                  <span className="mb-mono text-xs text-[#0F172A]">
                    {position.asOf}
                  </span>
                  .
                </>
              ) : (
                "No recorded stock position at this facility yet."
              )}{" "}
              Reserved, quarantined, and expired quantities are subsets of physical on-hand.
            </CardDescription>
          </div>
          <ProvenanceBadge provenance={provenance} compact />
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]">
                On-Hand (Physical)
              </p>
              <p className="mb-tabular mt-1 text-2xl font-bold text-[#0F172A]">
                {position.physicalQuantity.toLocaleString()}
              </p>
              <p className="text-[11px] text-[#64748B]">
                Physically held{unit}
              </p>
            </div>

            <div className="rounded-md border border-[#BBF7D0] bg-[#F0FDF4] p-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#166534]">
                Available (Usable)
              </p>
              <p className="mb-tabular mt-1 text-2xl font-bold text-[#166534]">
                {position.usableAvailableQuantity.toLocaleString()}
              </p>
              <p className="text-[11px] text-[#166534]/80">
                Eligible for issue/transfer
              </p>
            </div>

            <div className="rounded-md border border-[#BAE6FD] bg-[#F0F9FF] p-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#075985]">
                Reserved
              </p>
              <p className="mb-tabular mt-1 text-2xl font-bold text-[#075985]">
                {position.reservedQuantity.toLocaleString()}
              </p>
              <p className="text-[11px] text-[#075985]/80">
                Committed, not dispatched
              </p>
            </div>

            <div className="rounded-md border border-[#FED7AA] bg-[#FFF7ED] p-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#9A3412]">
                Quarantined
              </p>
              <p className="mb-tabular mt-1 text-2xl font-bold text-[#9A3412]">
                {position.quarantinedQuantity.toLocaleString()}
              </p>
              <p className="text-[11px] text-[#9A3412]/80">
                Blocked pending release
              </p>
            </div>

            <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] p-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#991B1B]">
                Expired
              </p>
              <p className="mb-tabular mt-1 text-2xl font-bold text-[#991B1B]">
                {position.expiredQuantity.toLocaleString()}
              </p>
              <p className="text-[11px] text-[#991B1B]/80">
                Unusable past expiry
              </p>
            </div>
          </div>

          <QuantityBreakdownBar
            physicalQuantity={position.physicalQuantity}
            usableAvailableQuantity={position.usableAvailableQuantity}
            reservedQuantity={position.reservedQuantity}
            quarantinedQuantity={position.quarantinedQuantity}
            expiredQuantity={position.expiredQuantity}
          />
        </CardContent>
      </Card>

      {/* Distinct Incoming / In-Transit Card (Never Added to On-Hand) */}
      <Card className="border-[#BAE6FD] bg-[#F0F9FF]/45 lg:col-span-3">
        <CardHeader className="border-[#BAE6FD] py-3.5">
          <div>
            <CardTitle className="text-[#075985]">Incoming / In-Transit</CardTitle>
            <CardDescription className="text-[#075985]/80">
              Projected inbound supply only
            </CardDescription>
          </div>
          <Truck className="size-4 shrink-0 text-[#075985]" aria-hidden="true" />
        </CardHeader>
        <CardContent className="flex flex-col justify-between gap-3">
          <div>
            <p className="mb-tabular text-3xl font-bold text-[#075985]">
              {position.inTransitInboundQuantity.toLocaleString()}
            </p>
            <p className="mt-1 text-xs font-medium text-[#075985]/90">
              Confirmed inbound{unit}
            </p>
          </div>

          <div className="rounded-md border border-[#BAE6FD] bg-white/80 p-2.5 text-[11px] leading-4 text-[#334155]">
            Includes reserved/dispatched/in-transit transfer lines &amp; approved/ordered PO lines.{" "}
            <strong className="text-[#0F172A]">Not included in physical on-hand.</strong>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

/**
 * Proportional visual allocation bar for authoritative API bucket figures.
 */
export function QuantityBreakdownBar({
  physicalQuantity,
  usableAvailableQuantity,
  reservedQuantity,
  quarantinedQuantity,
  expiredQuantity,
}: {
  physicalQuantity: number;
  usableAvailableQuantity: number;
  reservedQuantity: number;
  quarantinedQuantity: number;
  expiredQuantity: number;
}) {
  const denom = physicalQuantity > 0 ? physicalQuantity : 1;
  const pct = (val: number) =>
    physicalQuantity > 0 ? `${Math.min(100, Math.max(0, (val / denom) * 100)).toFixed(1)}%` : "0%";

  return (
    <div className="space-y-2">
      <div
        className="flex h-3 w-full overflow-hidden rounded-full bg-[#E2E8F0]"
        role="img"
        aria-label={`Physical stock allocation: ${usableAvailableQuantity} usable available, ${reservedQuantity} reserved, ${quarantinedQuantity} quarantined, ${expiredQuantity} expired`}
      >
        {usableAvailableQuantity > 0 ? (
          <div
            style={{ width: pct(usableAvailableQuantity) }}
            className="bg-[#16A34A]"
            title={`Usable Available: ${usableAvailableQuantity}`}
          />
        ) : null}
        {reservedQuantity > 0 ? (
          <div
            style={{ width: pct(reservedQuantity) }}
            className="bg-[#0284C7]"
            title={`Reserved: ${reservedQuantity}`}
          />
        ) : null}
        {quarantinedQuantity > 0 ? (
          <div
            style={{ width: pct(quarantinedQuantity) }}
            className="bg-[#D97706]"
            title={`Quarantined: ${quarantinedQuantity}`}
          />
        ) : null}
        {expiredQuantity > 0 ? (
          <div
            style={{ width: pct(expiredQuantity) }}
            className="bg-[#DC2626]"
            title={`Expired: ${expiredQuantity}`}
          />
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#475569]">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-[#16A34A]" aria-hidden="true" />
          Usable ({usableAvailableQuantity})
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-[#0284C7]" aria-hidden="true" />
          Reserved ({reservedQuantity})
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-[#D97706]" aria-hidden="true" />
          Quarantined ({quarantinedQuantity})
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-[#DC2626]" aria-hidden="true" />
          Expired ({expiredQuantity})
        </span>
      </div>
    </div>
  );
}

export function FacilityScopeSelectBar({
  id,
  label = "Facility",
  facilities,
  selectedFacilityId,
  onSelectFacility,
  allowAll = false,
  allLabel = "All Accessible Facilities",
  className,
}: {
  id: string;
  label?: string;
  facilities: ShellFacilitySummary[];
  selectedFacilityId: string | null;
  onSelectFacility: (facilityId: string | null) => void;
  allowAll?: boolean;
  allLabel?: string;
  className?: string;
}) {
  return (
    <div className={cn("flex min-w-0 max-w-full flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-2", className)}>
      <label
        htmlFor={id}
        className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.04em] text-[#475569]"
      >
        <Building2 className="size-3.5 text-[#0F766E]" aria-hidden="true" />
        <span>{label}</span>
      </label>
      <select
        id={id}
        name={id}
        value={selectedFacilityId ?? ""}
        onChange={(event) => {
          const val = event.target.value;
          onSelectFacility(val ? val : null);
        }}
        className="h-9 w-full min-w-0 max-w-full rounded-md border border-[#CBD5E1] bg-white px-2.5 text-xs font-medium text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] sm:w-auto sm:min-w-[220px]"
      >
        {allowAll ? <option value="">{allLabel}</option> : null}
        {facilities.map((facility) => (
          <option key={facility.id} value={facility.id}>
            {facility.code} — {facility.name}
          </option>
        ))}
      </select>
    </div>
  );
}

export function PreIntegrationBanner({
  endpoints,
}: {
  endpoints: string[];
}) {
  return (
    <ErrorBanner
      tone="caution"
      title="Pre-integration SIMULATED contract preview active"
      message={`Approved endpoint(s) ${endpoints.join(", ")} returned HTTP 404 (not yet mounted in this UI branch). Displaying static SIMULATED contract DTO snapshots aligned to API_CONTRACTS.md; live ledger and RBAC checks remain active.`}
      action={
        <StatusBadge
          tone="surplus"
          label="SIMULATED PREVIEW"
          icon={FlaskConical}
          dashed
          compact
        />
      }
    />
  );
}
