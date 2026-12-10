import {
  ArrowLeftRight,
  CalendarClock,
  Package,
  ShieldAlert,
} from "lucide-react";
import { KpiStatCard } from "@/components/shared/card";
import type { FacilityDirectoryRecord, SemanticTone } from "./types";

function riskTone(
  available: boolean,
  criticalCount: number,
  warningCount: number,
): SemanticTone {
  if (!available) return "neutral";
  if (criticalCount > 0) return "critical";
  return warningCount > 0 ? "warning" : "healthy";
}

/** Apply the same scope/loading policy to every facility KPI. */
export function FacilityKpis({
  summary,
  hasOperationalData,
  detailLoadState,
}: {
  summary: FacilityDirectoryRecord;
  hasOperationalData: boolean;
  detailLoadState: "loading" | "loaded" | "error";
}) {
  const available = summary.isInUserScope && hasOperationalData;
  const unavailableValue = !summary.isInUserScope
    ? "Restricted"
    : !hasOperationalData
      ? detailLoadState === "error"
        ? "Unavailable"
        : "Loading..."
      : null;
  const unavailableStatus = !summary.isInUserScope
    ? "Scope Restricted"
    : !hasOperationalData
      ? detailLoadState === "error"
        ? "Metrics Unavailable"
        : "Loading..."
      : null;
  const surplusAvailable =
    available && summary.surplusMetricsAvailable !== false;
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <KpiStatCard
        label="Stocked Medicines"
        value={unavailableValue ?? summary.stockedMedicineCount}
        sublabel={
          !summary.isInUserScope
            ? "Authorised facility scope required"
            : !hasOperationalData
              ? detailLoadState === "error"
                ? "Operational metrics unavailable"
                : "Syncing live inventory..."
              : `${summary.totalUsableUnits.toLocaleString()} usable units`
        }
        tone="neutral"
        provenance="VERIFIED"
        icon={Package}
      />
      <KpiStatCard
        label="Active Shortages"
        value={
          unavailableValue ??
          summary.criticalShortageCount + summary.highShortageCount
        }
        statusLabel={
          unavailableStatus ??
          (summary.criticalShortageCount > 0
            ? `${summary.criticalShortageCount} Critical Imminent`
            : summary.highShortageCount > 0
              ? `${summary.highShortageCount} High Risk`
              : "Thresholds Met")
        }
        tone={riskTone(
          available,
          summary.criticalShortageCount,
          summary.highShortageCount,
        )}
        provenance="ESTIMATED"
        icon={ShieldAlert}
      />
      <KpiStatCard
        label="Expiry Alerts (≤30d)"
        value={
          unavailableValue ??
          summary.expiringBatchCount + summary.expiredBatchCount
        }
        statusLabel={
          unavailableStatus ??
          (summary.expiredBatchCount > 0
            ? `${summary.expiredBatchCount} Expired · ${summary.expiringBatchCount} Near`
            : summary.expiringBatchCount > 0
              ? `${summary.expiringBatchCount} Batches Expiring`
              : "No Near-Term Expiry")
        }
        tone={riskTone(
          available,
          summary.expiredBatchCount,
          summary.expiringBatchCount,
        )}
        provenance="ESTIMATED"
        icon={CalendarClock}
      />
      <KpiStatCard
        label="Donor Surplus & Transfers"
        value={
          unavailableValue ??
          (summary.surplusMetricsAvailable === false
            ? "Unavailable"
            : summary.surplusTotalUnits)
        }
        unit={surplusAvailable ? "units" : undefined}
        statusLabel={
          unavailableStatus ??
          `${summary.pendingIncomingCount} in · ${summary.pendingOutgoingCount} out`
        }
        tone={
          surplusAvailable && summary.surplusTotalUnits > 0
            ? "surplus"
            : "neutral"
        }
        provenance="ESTIMATED"
        icon={ArrowLeftRight}
      />
    </div>
  );
}
