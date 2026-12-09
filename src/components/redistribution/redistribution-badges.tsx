import * as React from "react";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  HelpCircle,
  Send,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import { StatusBadge } from "@/components/shared/status-badge";
import type { SemanticTone } from "@/components/shared/types";
import type {
  RecommendationReviewStatus,
  TransportEstimateDTO,
} from "./types";

export function FeasibilityStatusBadge({
  feasibility,
  compact = false,
}: {
  feasibility: TransportEstimateDTO["feasibility"];
  compact?: boolean;
}) {
  if (feasibility === "ON_TIME") {
    return (
      <StatusBadge
        tone="healthy"
        label="On Time"
        icon={CheckCircle2}
        compact={compact}
      />
    );
  }
  if (feasibility === "LATE") {
    return (
      <StatusBadge
        tone="critical"
        label="Late · Breach"
        icon={XCircle}
        compact={compact}
      />
    );
  }
  return (
    <StatusBadge
      tone="caution"
      label="Unknown ETA"
      icon={HelpCircle}
      compact={compact}
    />
  );
}

export function ShelfLifeEligibilityBadge({
  eligible,
  remainingDays,
  minDays,
  evaluated = true,
  compact = false,
}: {
  eligible: boolean | null;
  remainingDays: number | null;
  minDays: number | null;
  evaluated?: boolean;
  compact?: boolean;
}) {
  if (!evaluated) {
    return (
      <StatusBadge
        tone="neutral"
        label="Not Evaluated"
        icon={Clock}
        compact={compact}
      />
    );
  }
  if (eligible === null) {
    return (
      <StatusBadge
        tone="warning"
        label="Policy Missing · Review"
        icon={AlertTriangle}
        compact={compact}
      />
    );
  }
  if (eligible) {
    const suffix =
      remainingDays !== null && minDays !== null
        ? ` (${remainingDays}d >= ${minDays}d)`
        : remainingDays !== null
          ? ` (${remainingDays}d)`
          : "";
    return (
      <StatusBadge
        tone="healthy"
        label={`Shelf-Life OK${suffix}`}
        icon={CheckCircle2}
        compact={compact}
      />
    );
  }
  const suffix =
    remainingDays !== null && minDays !== null
      ? ` (${remainingDays}d < ${minDays}d)`
      : "";
  return (
    <StatusBadge
      tone="critical"
      label={`Shelf-Life Rejected${suffix}`}
      icon={XCircle}
      compact={compact}
    />
  );
}

const REVIEW_STATUS_META: Record<
  RecommendationReviewStatus,
  { label: string; tone: SemanticTone; icon: React.ComponentType<{ className?: string }> }
> = {
  OPEN: { label: "Open Recommendation", tone: "surplus", icon: Clock },
  SUBMITTED_FOR_APPROVAL: {
    label: "Submitted for Approval",
    tone: "healthy",
    icon: Send,
  },
  REJECTED: { label: "Rejected", tone: "critical", icon: Ban },
  EXPIRED: { label: "Expired Snapshot", tone: "neutral", icon: AlertTriangle },
};

export function RecommendationStatusBadge({
  status,
  compact = false,
}: {
  status: RecommendationReviewStatus;
  compact?: boolean;
}) {
  const cfg = REVIEW_STATUS_META[status];
  return (
    <StatusBadge
      tone={cfg.tone}
      label={cfg.label}
      icon={cfg.icon}
      compact={compact}
    />
  );
}

const REASON_CODE_LABELS: Record<string, string> = {
  CAPPED_BY_DONOR_PROJECTED_SAFETY_STOCK: "Capped by Donor Safety Floor",
  CAPPED_BY_VEHICLE_CAPACITY: "Capped by Vehicle Capacity",
  FULL_NEED_COVERAGE: "Full Need Covered",
  PARTIAL_NEED_COVERAGE: "Partial Need Covered",
  DONOR_ELIGIBLE: "Donor Eligible",
  TRANSPORT_COST_INCOMPLETE: "Incomplete Cost Data",
  TRANSPORT_ROUTE_UNAVAILABLE: "Route Unavailable",
  PROJECTED_STOCKOUT_WITHIN_HORIZON: "Projected Stockout",
  SAFETY_STOCK_BREACH_PROJECTED: "Safety Breach Projected",
  THERAPEUTIC_SUBSTITUTE_UNRECORDED_NO_MITIGATION: "No Substitute Recorded",
  DEADLINE_MISSED: "Deadline Missed",
  INSUFFICIENT_SHELF_LIFE: "Insufficient Shelf Life",
  INSUFFICIENT_SURPLUS: "Insufficient Donor Surplus",
  COLD_CHAIN_UNSUPPORTED: "Cold-Chain Unsupported",
  SHELF_LIFE_POLICY_MISSING: "Shelf-Life Policy Unset",
  FEFO_EXPIRY_RESCUE: "FEFO Expiry Rescue",
  ALREADY_STOCKED_OUT: "Already Stocked Out",
};

function formatReasonCodeLabel(code: string): string {
  if (REASON_CODE_LABELS[code]) return REASON_CODE_LABELS[code];
  return code
    .toLowerCase()
    .split("_")
    .map((word) => (word ? word[0].toUpperCase() + word.slice(1) : ""))
    .join(" ");
}

export function ReasonCodeTag({
  code,
  tone,
}: {
  code: string;
  tone?: SemanticTone;
}) {
  const inferredTone: SemanticTone =
    tone ??
    (code.includes("MISSED") ||
    code.includes("INSUFFICIENT_SHELF") ||
    code.includes("INSUFFICIENT_SURPLUS") ||
    code.includes("UNSUPPORTED") ||
    code.includes("STOCKOUT") ||
    code.includes("BREACH")
      ? "critical"
      : code.includes("POLICY_MISSING") ||
          code.includes("LIMITED") ||
          code.includes("CAPPED") ||
          code.includes("PARTIAL") ||
          code.includes("EXCLUDED") ||
          code.includes("OPEN_PROPOSED")
        ? "warning"
        : code.includes("FEFO") || code.includes("RESCUE") || code.includes("SURPLUS")
          ? "surplus"
          : "neutral");

  const Icon =
    inferredTone === "critical"
      ? ShieldAlert
      : inferredTone === "warning"
        ? AlertTriangle
        : CheckCircle2;

  return (
    <StatusBadge
      tone={inferredTone}
      label={formatReasonCodeLabel(code)}
      title={code}
      data-code={code}
      icon={Icon}
      compact
    />
  );
}
