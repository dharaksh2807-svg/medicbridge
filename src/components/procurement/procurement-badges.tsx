import * as React from "react";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  FileEdit,
  PackageCheck,
  Send,
  ShieldAlert,
  ShieldCheck,
  ShoppingCart,
  Truck,
} from "lucide-react";
import { StatusBadge } from "@/components/shared/status-badge";
import type { SemanticTone } from "@/components/shared/types";
import type {
  ProcurementRecommendationReviewStatus,
  PurchaseOrderDTO,
} from "./types";

const PO_STATUS_CONFIG: Record<
  PurchaseOrderDTO["status"],
  {
    label: string;
    stageLabel: string;
    tone: SemanticTone;
    icon: React.ComponentType<{ className?: string }>;
    dashed?: boolean;
  }
> = {
  DRAFT: {
    label: "Proposed · Draft",
    stageLabel: "Proposed",
    tone: "neutral",
    icon: FileEdit,
    dashed: true,
  },
  SUBMITTED: {
    label: "Proposed · Submitted",
    stageLabel: "Proposed",
    tone: "caution",
    icon: Send,
  },
  APPROVED: {
    label: "Approved Order",
    stageLabel: "Approved",
    tone: "surplus",
    icon: CheckCircle2,
  },
  ORDERED: {
    label: "Dispatched / Ordered",
    stageLabel: "Dispatched",
    tone: "warning",
    icon: Truck,
  },
  RECEIVED: {
    label: "Received Order",
    stageLabel: "Received",
    tone: "healthy",
    icon: PackageCheck,
  },
};

export function PurchaseOrderStatusBadge({
  status,
  partiallyReceived = false,
  compact = false,
}: {
  status: PurchaseOrderDTO["status"];
  partiallyReceived?: boolean;
  compact?: boolean;
}) {
  const cfg = PO_STATUS_CONFIG[status];
  const label =
    partiallyReceived && (status === "APPROVED" || status === "ORDERED")
      ? `${cfg.label} (Partial)`
      : cfg.label;
  return (
    <StatusBadge
      tone={cfg.tone}
      label={label}
      icon={cfg.icon}
      dashed={cfg.dashed}
      compact={compact}
    />
  );
}

export function InboundConfirmationBadge({
  confirmed,
  statusLabel,
  compact = false,
}: {
  confirmed: boolean;
  statusLabel?: string;
  compact?: boolean;
}) {
  if (confirmed) {
    return (
      <StatusBadge
        tone="healthy"
        label={statusLabel ?? "Confirmed Supply"}
        icon={ShieldCheck}
        compact={compact}
      />
    );
  }
  return (
    <StatusBadge
      tone="warning"
      label={statusLabel ?? "Unconfirmed · Excluded"}
      icon={AlertTriangle}
      dashed
      compact={compact}
    />
  );
}

const REVIEW_STATUS_CONFIG: Record<
  ProcurementRecommendationReviewStatus,
  {
    label: string;
    tone: SemanticTone;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  RECOMMENDED: {
    label: "Recommended",
    tone: "warning",
    icon: ShoppingCart,
  },
  DRAFTED: {
    label: "Proposed · Drafted",
    tone: "neutral",
    icon: FileEdit,
  },
  SUBMITTED: {
    label: "Proposed · Submitted",
    tone: "caution",
    icon: Clock,
  },
  ORDERED: {
    label: "Confirmed Order",
    tone: "healthy",
    icon: CheckCircle2,
  },
  DISMISSED: {
    label: "Dismissed",
    tone: "neutral",
    icon: Ban,
  },
};

export function RecommendationReviewBadge({
  status,
  compact = false,
}: {
  status: ProcurementRecommendationReviewStatus;
  compact?: boolean;
}) {
  const cfg = REVIEW_STATUS_CONFIG[status];
  return (
    <StatusBadge
      tone={cfg.tone}
      label={cfg.label}
      icon={cfg.icon}
      compact={compact}
    />
  );
}

export function TriggerReasonBadge({
  code,
  compact = true,
}: {
  code: string;
  compact?: boolean;
}) {
  const upper = code.toUpperCase();
  let tone: SemanticTone = "neutral";
  let icon: React.ComponentType<{ className?: string }> = AlertTriangle;
  let label = code.replaceAll("_", " ");

  if (upper.includes("STOCKOUT_BEFORE_DELIVERY")) {
    tone = "critical";
    icon = ShieldAlert;
    label = "Stockout Before Delivery";
  } else if (upper.includes("PACK_SIZE_ROUNDING")) {
    tone = "neutral";
    icon = PackageCheck;
    label = "Pack Size Rounded";
  } else if (upper.includes("MOQ_CONSTRAINT")) {
    tone = "caution";
    icon = ShoppingCart;
    label = "MOQ Applied";
  } else if (upper.includes("IMMINENT") || upper.includes("DEADLINE")) {
    tone = "critical";
    icon = ShieldAlert;
    label = upper.includes("DEADLINE") ? "Deadline Risk" : "Imminent Stockout";
  } else if (upper.includes("SURGE")) {
    tone = "critical";
    icon = ShieldAlert;
    label = "Demand Surge";
  } else if (upper.includes("UNAPPROVED_TRANSFER")) {
    tone = "warning";
    icon = AlertTriangle;
    label = "Unapproved Transfer Excluded";
  } else if (upper.includes("UNCONFIRMED")) {
    tone = "caution";
    icon = Clock;
    label = "Draft/Submitted PO Excluded";
  } else if (upper.includes("BELOW_SAFETY") || upper.includes("BELOW_TARGET")) {
    tone = "warning";
    icon = AlertTriangle;
    label = upper.includes("SAFETY") ? "Below Safety Stock" : "Below Target";
  } else if (upper.includes("COVERED_BY")) {
    tone = "healthy";
    icon = CheckCircle2;
    label = "Covered by Confirmed PO";
  } else if (upper.includes("NO_FEASIBLE_DONOR")) {
    tone = "surplus";
    icon = ShoppingCart;
    label = "No Feasible Donor";
  } else if (upper.includes("LIMITED_DEMAND")) {
    tone = "caution";
    icon = Clock;
    label = "Limited History";
  } else if (upper.includes("COLD_CHAIN")) {
    tone = "surplus";
    icon = PackageCheck;
    label = "Cold Chain";
  }

  return (
    <StatusBadge
      tone={tone}
      label={label}
      icon={icon}
      title={code}
      compact={compact}
    />
  );
}
