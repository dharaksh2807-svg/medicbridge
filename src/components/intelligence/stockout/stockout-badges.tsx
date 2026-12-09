import * as React from "react";
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Clock,
  HelpCircle,
  ShieldAlert,
  ShieldMinus,
  TrendingDown,
} from "lucide-react";
import { StatusBadge } from "@/components/shared/status-badge";
import type { SemanticTone } from "@/components/shared/types";
import { cn } from "@/components/shared/utils";
import type { StockoutConditionStatus, StockoutRiskLevel } from "./types";

const RISK_LEVEL_CONFIG: Record<
  StockoutRiskLevel,
  {
    label: string;
    tone: SemanticTone;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  CRITICAL: { label: "Critical", tone: "critical", icon: ShieldAlert },
  HIGH: { label: "High", tone: "warning", icon: AlertTriangle },
  MODERATE: { label: "Moderate", tone: "caution", icon: Clock },
  LOW: { label: "Low", tone: "healthy", icon: CheckCircle2 },
};

export function RiskLevelBadge({
  level,
  compact = false,
  className,
}: {
  level: StockoutRiskLevel;
  compact?: boolean;
  className?: string;
}) {
  const cfg = RISK_LEVEL_CONFIG[level];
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

const CONDITION_STATUS_CONFIG: Record<
  StockoutConditionStatus,
  {
    label: string;
    shortDescription: string;
    tone: SemanticTone;
    dashed?: boolean;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  ACTUAL_STOCKOUT: {
    label: "Actual Stockout",
    shortDescription: "0 usable units currently on hand",
    tone: "critical",
    icon: AlertOctagon,
  },
  PREDICTED_STOCKOUT: {
    label: "Predicted Stockout",
    shortDescription: "Forecasted to reach 0 units within horizon",
    tone: "warning",
    icon: TrendingDown,
  },
  SAFETY_STOCK_BREACH: {
    label: "Safety-Stock Breach",
    shortDescription: "Dips below safety floor without hitting 0",
    tone: "caution",
    icon: ShieldMinus,
  },
  INSUFFICIENT_DATA: {
    label: "Insufficient Data",
    shortDescription: "Too few historical days to predict stockout",
    tone: "neutral",
    dashed: true,
    icon: HelpCircle,
  },
  HEALTHY: {
    label: "Within Policy",
    shortDescription: "Above safety stock across planning horizon",
    tone: "healthy",
    icon: CheckCircle2,
  },
};

export function getConditionMeta(status: StockoutConditionStatus) {
  return CONDITION_STATUS_CONFIG[status];
}

export function ConditionStatusBadge({
  status,
  compact = false,
  className,
}: {
  status: StockoutConditionStatus;
  compact?: boolean;
  className?: string;
}) {
  const cfg = CONDITION_STATUS_CONFIG[status];
  return (
    <StatusBadge
      tone={cfg.tone}
      label={cfg.label}
      icon={cfg.icon}
      dashed={cfg.dashed}
      compact={compact}
      title={cfg.shortDescription}
      className={className}
    />
  );
}

export function DaysOfCoverMeter({
  daysOfSupply,
  horizonDays,
  conditionStatus,
}: {
  daysOfSupply: number | null;
  horizonDays: number;
  conditionStatus: StockoutConditionStatus;
}) {
  if (conditionStatus === "INSUFFICIENT_DATA" || daysOfSupply === null) {
    return (
      <div className="flex flex-col items-end gap-1">
        <span className="mb-tabular text-xs font-medium text-[#64748B]">
          Unknown
        </span>
        <div
          role="img"
          className="h-1.5 w-20 overflow-hidden rounded-full border border-dashed border-[#CBD5E1] bg-[#F8FAFC]"
          aria-label="Days of stock remaining unknown due to insufficient data"
        />
      </div>
    );
  }

  const maxScale = Math.max(horizonDays, 14);
  const ratio = Math.max(0, Math.min(1, daysOfSupply / maxScale));
  const barColor =
    conditionStatus === "ACTUAL_STOCKOUT" || daysOfSupply <= 3
      ? "bg-[#DC2626]"
      : daysOfSupply <= 7
        ? "bg-[#EA580C]"
        : conditionStatus === "SAFETY_STOCK_BREACH"
          ? "bg-[#CA8A04]"
          : "bg-[#16A34A]";

  const textColor =
    conditionStatus === "ACTUAL_STOCKOUT" || daysOfSupply <= 3
      ? "text-[#991B1B]"
      : daysOfSupply <= 7
        ? "text-[#9A3412]"
        : conditionStatus === "SAFETY_STOCK_BREACH"
          ? "text-[#854D0E]"
          : "text-[#166534]";

  return (
    <div className="flex flex-col items-end gap-1">
      <span className={cn("mb-tabular text-[13px] font-semibold", textColor)}>
        {conditionStatus === "ACTUAL_STOCKOUT"
          ? "0.0 d (Out)"
          : `${daysOfSupply.toFixed(1)} d`}
      </span>
      <div
        className="h-1.5 w-20 overflow-hidden rounded-full bg-[#E2E8F0]"
        role="progressbar"
        aria-valuenow={Math.round(daysOfSupply * 10) / 10}
        aria-valuemin={0}
        aria-valuemax={maxScale}
        aria-label={`${daysOfSupply.toFixed(1)} days of stock remaining`}
      >
        <div
          className={cn("h-full rounded-full transition-all", barColor)}
          style={{ width: `${Math.round(ratio * 100)}%` }}
        />
      </div>
    </div>
  );
}
