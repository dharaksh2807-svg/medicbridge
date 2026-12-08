import * as React from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Hospital,
  ShieldAlert,
  Stethoscope,
  Warehouse,
} from "lucide-react";
import { StatusBadge } from "@/components/shared/status-badge";
import type { SemanticTone } from "@/components/shared/types";
import type { FacilityHealthStatus } from "./types";

const FACILITY_TYPE_META: Record<
  string,
  {
    label: string;
    shortLabel: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  COMMUNITY_HOSPITAL: {
    label: "Community Hospital",
    shortLabel: "Hospital",
    icon: Hospital,
  },
  DISTRICT_HOSPITAL: {
    label: "District Hospital",
    shortLabel: "District Hosp.",
    icon: Hospital,
  },
  REGIONAL_HOSPITAL: {
    label: "Regional Hospital",
    shortLabel: "Regional Hosp.",
    icon: Hospital,
  },
  HOSPITAL: {
    label: "Hospital",
    shortLabel: "Hospital",
    icon: Hospital,
  },
  REGIONAL_DEPOT: {
    label: "Regional Depot",
    shortLabel: "Depot",
    icon: Warehouse,
  },
  WAREHOUSE: {
    label: "Regional Warehouse",
    shortLabel: "Depot",
    icon: Warehouse,
  },
  CARE_CENTRE: {
    label: "Care Centre",
    shortLabel: "Care Centre",
    icon: Stethoscope,
  },
  CLINIC: {
    label: "Polyclinic / Clinic",
    shortLabel: "Clinic",
    icon: Stethoscope,
  },
  PRIMARY_HEALTH_CENTRE: {
    label: "Primary Health Centre",
    shortLabel: "PHC",
    icon: Stethoscope,
  },
  SPECIALTY_CLINIC: {
    label: "Specialty Clinic",
    shortLabel: "Specialty",
    icon: Stethoscope,
  },
};

export function formatFacilityTypeLabel(type: string): string {
  return (
    FACILITY_TYPE_META[type]?.label ??
    type
      .replaceAll("_", " ")
      .toLowerCase()
      .replace(/\b\w/g, (c) => c.toUpperCase())
  );
}

export function FacilityTypeBadge({
  type,
  compact = false,
}: {
  type: string;
  compact?: boolean;
}) {
  const cfg = FACILITY_TYPE_META[type] ?? {
    label: formatFacilityTypeLabel(type),
    shortLabel: formatFacilityTypeLabel(type),
    icon: Building2,
  };
  return (
    <StatusBadge
      tone="neutral"
      label={compact ? cfg.shortLabel : cfg.label}
      icon={cfg.icon}
      compact={compact}
    />
  );
}

const HEALTH_META: Record<
  FacilityHealthStatus,
  {
    label: string;
    tone: SemanticTone;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  CRITICAL: {
    label: "Critical Shortage",
    tone: "critical",
    icon: ShieldAlert,
  },
  AT_RISK: {
    label: "Watch / Expiring",
    tone: "warning",
    icon: AlertTriangle,
  },
  SURPLUS: {
    label: "Donor Surplus",
    tone: "surplus",
    icon: ArrowUpRight,
  },
  HEALTHY: {
    label: "Healthy Cover",
    tone: "healthy",
    icon: CheckCircle2,
  },
};

export function FacilityHealthBadge({
  status,
  compact = false,
}: {
  status: FacilityHealthStatus;
  compact?: boolean;
}) {
  const cfg = HEALTH_META[status];
  return (
    <StatusBadge
      tone={cfg.tone}
      label={cfg.label}
      icon={cfg.icon}
      compact={compact}
    />
  );
}

export function ShortageIndicatorBadge({
  criticalCount,
  highCount,
  compact = false,
}: {
  criticalCount: number;
  highCount: number;
  compact?: boolean;
}) {
  const total = criticalCount + highCount;
  if (total === 0) {
    return (
      <StatusBadge
        tone="healthy"
        label="No Shortages"
        icon={CheckCircle2}
        compact={compact}
      />
    );
  }
  const tone: SemanticTone = criticalCount > 0 ? "critical" : "warning";
  const label =
    criticalCount > 0 && highCount > 0
      ? `${criticalCount} Crit · ${highCount} High`
      : criticalCount > 0
        ? `${criticalCount} Critical`
        : `${highCount} At Risk`;

  return (
    <StatusBadge
      tone={tone}
      label={label}
      icon={criticalCount > 0 ? ShieldAlert : AlertTriangle}
      compact={compact}
    />
  );
}

export function SurplusIndicatorBadge({
  surplusUnits,
  surplusSkuCount,
  compact = false,
}: {
  surplusUnits: number;
  surplusSkuCount: number;
  compact?: boolean;
}) {
  if (surplusUnits <= 0 || surplusSkuCount <= 0) {
    return (
      <span className="text-xs text-[#64748B]">No excess surplus</span>
    );
  }

  return (
    <StatusBadge
      tone="surplus"
      label={`${surplusUnits} units (${surplusSkuCount} SKU${surplusSkuCount === 1 ? "" : "s"})`}
      icon={ArrowUpRight}
      compact={compact}
    />
  );
}
