import * as React from "react";
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  ArrowUpRight,
  Ban,
  Boxes,
  Calculator,
  CheckCircle2,
  Clock,
  FlaskConical,
  HelpCircle,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Snowflake,
  Sparkles,
  Thermometer,
  Truck,
  XCircle,
} from "lucide-react";
import { cn } from "./utils";
import type {
  CanonicalRoleCode,
  CanonicalTransferStatus,
  DataProvenance,
  ForecastDataQuality,
  MedicineCriticality,
  RouteSource,
  SemanticTone,
  UrgencyTier,
} from "./types";

const TONE_STYLES: Record<SemanticTone, string> = {
  critical:
    "bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]",
  warning:
    "bg-[#FFF7ED] text-[#9A3412] border-[#FED7AA]",
  caution:
    "bg-[#FEFCE8] text-[#854D0E] border-[#FDE68A]",
  healthy:
    "bg-[#F0FDF4] text-[#166534] border-[#BBF7D0]",
  surplus:
    "bg-[#F0FDFA] text-[#0F766E] border-[#99F6E4]",
  ai:
    "bg-[#EEF2FF] text-[#3730A3] border-[#C7D2FE]",
  neutral:
    "bg-[#F8FAFC] text-[#334155] border-[#CBD5E1]",
};

const TONE_DEFAULT_ICONS: Record<SemanticTone, React.ComponentType<{ className?: string }>> = {
  critical: ShieldAlert,
  warning: AlertTriangle,
  caution: Clock,
  healthy: CheckCircle2,
  surplus: ArrowUpRight,
  ai: Sparkles,
  neutral: Archive,
};

export interface StatusBadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: SemanticTone;
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
  dashed?: boolean;
  compact?: boolean;
}

/**
 * Standardized MediBridge semantic pill. Always renders color + icon + text label
 * to comply with WCAG 2.1 AA (never encode operational state by color alone).
 */
export function StatusBadge({
  tone = "neutral",
  label,
  icon,
  dashed = false,
  compact = false,
  className,
  ...props
}: StatusBadgeProps) {
  const Icon = icon ?? TONE_DEFAULT_ICONS[tone];
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center gap-1 rounded-[5px] border font-medium whitespace-normal text-left sm:whitespace-nowrap",
        compact ? "px-1.5 py-0.5 text-[10px] leading-3.5" : "px-2 py-0.5 text-[11px] leading-4 tracking-[0.01em]",
        dashed ? "border-dashed" : "border-solid",
        TONE_STYLES[tone],
        className,
      )}
      {...props}
    >
      <Icon className={cn(compact ? "size-3" : "size-3.5", "shrink-0")} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

const PROVENANCE_CONFIG: Record<
  DataProvenance,
  {
    label: string;
    tone: SemanticTone;
    dashed?: boolean;
    icon: React.ComponentType<{ className?: string }>;
    title: string;
  }
> = {
  VERIFIED: {
    label: "VERIFIED",
    tone: "healthy",
    icon: ShieldCheck,
    title: "Grounded in authoritative PostgreSQL ledger or confirmed facility record",
  },
  ESTIMATED: {
    label: "ESTIMATED",
    tone: "warning",
    icon: Calculator,
    title: "Deterministic forecast, route model, or cost estimate",
  },
  SIMULATED: {
    label: "SIMULATED",
    tone: "surplus",
    dashed: true,
    icon: FlaskConical,
    title: "Synthetic demonstration data, simulated routing fallback, or scenario sandbox output",
  },
};

export function ProvenanceBadge({
  provenance,
  compact = false,
  className,
}: {
  provenance: DataProvenance;
  compact?: boolean;
  className?: string;
}) {
  const cfg = PROVENANCE_CONFIG[provenance];
  return (
    <StatusBadge
      tone={cfg.tone}
      label={cfg.label}
      icon={cfg.icon}
      dashed={cfg.dashed}
      compact={compact}
      title={cfg.title}
      className={cn("uppercase tracking-[0.04em]", className)}
    />
  );
}

const ROUTE_SOURCE_CONFIG: Record<
  RouteSource,
  { label: string; provenance: DataProvenance }
> = {
  OSRM: { label: "OSRM Route", provenance: "ESTIMATED" },
  OTHER_PROVIDER: { label: "Provider Route", provenance: "ESTIMATED" },
  CACHE: { label: "Cached Route", provenance: "ESTIMATED" },
  SIMULATED: { label: "Simulated Route", provenance: "SIMULATED" },
  UNAVAILABLE: { label: "Route Unavailable", provenance: "SIMULATED" },
};

export function RouteSourceBadge({
  source,
  compact = false,
}: {
  source: RouteSource;
  compact?: boolean;
}) {
  const cfg = ROUTE_SOURCE_CONFIG[source];
  const tone: SemanticTone = source === "UNAVAILABLE" ? "critical" : source === "SIMULATED" ? "surplus" : "warning";
  return (
    <StatusBadge
      tone={tone}
      label={cfg.label}
      icon={source === "UNAVAILABLE" ? AlertCircle : cfg.provenance === "SIMULATED" ? FlaskConical : Truck}
      dashed={source === "SIMULATED"}
      compact={compact}
    />
  );
}

/**
 * Canonical Phase 0C.2 transfer lifecycle badges.
 * Omits standalone APPROVED: approval atomically transitions PENDING_APPROVAL -> RESERVED.
 */
const TRANSFER_STATUS_CONFIG: Record<
  CanonicalTransferStatus,
  { label: string; tone: SemanticTone; icon: React.ComponentType<{ className?: string }> }
> = {
  PROPOSED: { label: "Proposed", tone: "neutral", icon: Boxes },
  PENDING_APPROVAL: { label: "Pending Approval", tone: "caution", icon: Clock },
  RESERVED: { label: "Reserved", tone: "surplus", icon: Lock },
  DISPATCHED: { label: "Dispatched", tone: "surplus", icon: Truck },
  IN_TRANSIT: { label: "In Transit", tone: "warning", icon: Truck },
  PARTIALLY_RECEIVED: { label: "Partially Received", tone: "caution", icon: AlertTriangle },
  COMPLETED: { label: "Completed", tone: "healthy", icon: CheckCircle2 },
  REJECTED: { label: "Rejected", tone: "critical", icon: XCircle },
  CANCELLED: { label: "Cancelled", tone: "neutral", icon: Ban },
  EXCEPTION: { label: "Exception", tone: "critical", icon: ShieldAlert },
};

export function TransferStatusBadge({
  status,
  compact = false,
  className,
}: {
  status: CanonicalTransferStatus;
  compact?: boolean;
  className?: string;
}) {
  const cfg = TRANSFER_STATUS_CONFIG[status];
  return (
    <StatusBadge
      tone={cfg.tone}
      label={cfg.label}
      icon={cfg.icon}
      compact={compact}
      className={className}
    />
  );
}

const CRITICALITY_CONFIG: Record<
  MedicineCriticality,
  { label: string; tone: SemanticTone }
> = {
  CRITICAL: { label: "Critical", tone: "critical" },
  HIGH: { label: "High", tone: "warning" },
  NORMAL: { label: "Normal", tone: "neutral" },
  LOW: { label: "Low", tone: "neutral" },
};

export function CriticalityBadge({
  criticality,
  compact = false,
}: {
  criticality: MedicineCriticality;
  compact?: boolean;
}) {
  const cfg = CRITICALITY_CONFIG[criticality];
  return <StatusBadge tone={cfg.tone} label={cfg.label} compact={compact} />;
}

const URGENCY_CONFIG: Record<
  UrgencyTier,
  { label: string; tone: SemanticTone }
> = {
  CRITICAL_IMMINENT: { label: "Tier 1 · Imminent", tone: "critical" },
  HIGH: { label: "Tier 2 · High", tone: "warning" },
  MODERATE: { label: "Tier 3 · Moderate", tone: "caution" },
  LOW: { label: "Tier 4 · Low", tone: "neutral" },
};

export function UrgencyTierBadge({
  tier,
  compact = false,
}: {
  tier: UrgencyTier;
  compact?: boolean;
}) {
  const cfg = URGENCY_CONFIG[tier];
  return <StatusBadge tone={cfg.tone} label={cfg.label} compact={compact} />;
}

export function ColdChainBadge({
  requirement,
  compact = false,
}: {
  requirement: "COLD_CHAIN" | "FROZEN" | "AMBIENT" | string;
  compact?: boolean;
}) {
  const normalized = requirement.toUpperCase();
  if (normalized.includes("COLD") || normalized.includes("2-8")) {
    return (
      <StatusBadge
        tone="surplus"
        label="2–8°C Cold Chain"
        icon={Snowflake}
        compact={compact}
      />
    );
  }
  if (normalized.includes("FROZEN")) {
    return (
      <StatusBadge
        tone="ai"
        label="Frozen Storage"
        icon={Snowflake}
        compact={compact}
      />
    );
  }
  return (
    <StatusBadge
      tone="neutral"
      label="Ambient"
      icon={Thermometer}
      compact={compact}
    />
  );
}

const QUALITY_CONFIG: Record<
  ForecastDataQuality,
  { label: string; tone: SemanticTone; icon: React.ComponentType<{ className?: string }> }
> = {
  SUFFICIENT: { label: "Sufficient Data", tone: "healthy", icon: CheckCircle2 },
  LIMITED: { label: "Limited History", tone: "caution", icon: AlertTriangle },
  INSUFFICIENT: { label: "Insufficient Data", tone: "warning", icon: HelpCircle },
};

export function DataQualityBadge({
  quality,
  compact = false,
}: {
  quality: ForecastDataQuality;
  compact?: boolean;
}) {
  const cfg = QUALITY_CONFIG[quality];
  return (
    <StatusBadge
      tone={cfg.tone}
      label={cfg.label}
      icon={cfg.icon}
      compact={compact}
    />
  );
}

export const ROLE_DISPLAY_LABELS: Record<CanonicalRoleCode, string> = {
  PLATFORM_ADMIN: "Platform Admin",
  FACILITY_MANAGER: "Facility Manager",
  INVENTORY_OFFICER: "Inventory Officer",
  LOGISTICS_COORDINATOR: "Logistics Coordinator",
  PROCUREMENT_OFFICER: "Procurement Officer",
  AUDITOR: "Read-Only Auditor",
};

export function RoleBadge({
  role,
  compact = false,
}: {
  role: CanonicalRoleCode;
  compact?: boolean;
}) {
  const tone: SemanticTone =
    role === "PLATFORM_ADMIN"
      ? "ai"
      : role === "AUDITOR"
        ? "neutral"
        : role === "FACILITY_MANAGER"
          ? "surplus"
          : "healthy";

  return (
    <StatusBadge
      tone={tone}
      label={ROLE_DISPLAY_LABELS[role]}
      icon={ShieldCheck}
      compact={compact}
    />
  );
}
