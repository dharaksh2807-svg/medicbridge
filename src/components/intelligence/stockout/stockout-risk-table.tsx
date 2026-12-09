"use client";

import * as React from "react";
import { ChevronRight, PackageCheck, Truck } from "lucide-react";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import {
  ColdChainBadge,
  CriticalityBadge,
  DataQualityBadge,
} from "@/components/shared/status-badge";
import type { ErrorStateProps } from "@/components/shared/error-state";
import { formatShortUtcDate, formatUtcDate } from "./api-client";
import {
  ConditionStatusBadge,
  DaysOfCoverMeter,
  RiskLevelBadge,
} from "./stockout-badges";
import type { StockoutRiskItem } from "./types";

export interface StockoutRiskTableProps {
  items: StockoutRiskItem[];
  selectedId: string | null;
  isLoading?: boolean;
  error?: ErrorStateProps | null;
  hasActiveFilters?: boolean;
  onSelectRow: (item: StockoutRiskItem) => void;
  onResetFilters?: () => void;
}

const RISK_SORT_WEIGHT: Record<StockoutRiskItem["riskLevel"], number> = {
  CRITICAL: 0,
  HIGH: 1,
  MODERATE: 2,
  LOW: 3,
};

function renderStockoutTimelineCell(item: StockoutRiskItem): React.ReactNode {
  if (item.conditionStatus === "ACTUAL_STOCKOUT") {
    return (
      <div className="space-y-0.5">
        <p className="text-xs font-semibold text-[#991B1B]">
          Stocked out now
        </p>
        {item.forecast.safetyStockBreachAt ? (
          <p className="text-[11px] text-[#475569]">
            Breached {formatShortUtcDate(item.forecast.safetyStockBreachAt)}
          </p>
        ) : null}
      </div>
    );
  }

  if (item.conditionStatus === "INSUFFICIENT_DATA") {
    return (
      <div className="space-y-0.5">
        <p className="text-xs font-medium text-[#475569]">
          Not predicted
        </p>
        <p className="text-[11px] text-[#475569]">
          Insufficient history
        </p>
      </div>
    );
  }

  if (item.conditionStatus === "SAFETY_STOCK_BREACH") {
    return (
      <div className="space-y-0.5">
        <p className="text-xs font-semibold text-[#854D0E]">
          Breach: {formatUtcDate(item.forecast.safetyStockBreachAt)}
        </p>
        <p className="text-[11px] text-[#475569]">
          {item.forecast.projectedStockoutAt
            ? `Depletes ${formatShortUtcDate(item.forecast.projectedStockoutAt)} (outside window)`
            : "No stockout in horizon"}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-0.5">
      <p className="mb-tabular text-xs font-semibold text-[#0F172A]">
        {item.forecast.projectedStockoutAt
          ? formatUtcDate(item.forecast.projectedStockoutAt)
          : "Not predicted"}
      </p>
      {item.forecast.safetyStockBreachAt ? (
        <p className="text-[11px] text-[#475569]">
          Safety breach: {formatShortUtcDate(item.forecast.safetyStockBreachAt)}
        </p>
      ) : null}
    </div>
  );
}

export function StockoutRiskTable({
  items,
  selectedId,
  isLoading = false,
  error = null,
  hasActiveFilters = false,
  onSelectRow,
  onResetFilters,
}: StockoutRiskTableProps) {
  const columns = React.useMemo<DataTableColumn<StockoutRiskItem>[]>(
    () => [
      {
        id: "medicineFacility",
        header: "Medicine & Facility",
        minWidthClass: "min-w-[240px]",
        sortable: true,
        hideable: false,
        sortValue: (row) => `${row.medicine.displayName} ${row.facility.code}`,
        renderCell: (row) => {
          const isCold = row.medicine.storageRequirements.some((r) =>
            r.toUpperCase().includes("COLD"),
          );
          return (
            <div className="space-y-1 py-0.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-[#0F172A]">
                  {row.medicine.displayName}
                </span>
                <CriticalityBadge criticality={row.effectiveCriticality ?? row.medicine.criticality} compact />
                {isCold ? (
                  <ColdChainBadge requirement="COLD_CHAIN" compact />
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#475569]">
                <span className="mb-mono rounded bg-[#F1F5F9] px-1.5 py-0.5 text-[11px] font-semibold text-[#1E40AF]">
                  {row.facility.code}
                </span>
                <span className="truncate max-w-[210px]">{row.facility.name}</span>
                <span className="text-[#94A3B8]">·</span>
                <span className="mb-mono text-[11px] text-[#475569]">
                  {row.medicine.canonicalCode}
                </span>
              </div>
            </div>
          );
        },
      },
      {
        id: "riskLevel",
        header: "Risk Level",
        sortable: true,
        sortValue: (row) => RISK_SORT_WEIGHT[row.riskLevel],
        renderCell: (row) => <RiskLevelBadge level={row.riskLevel} />,
      },
      {
        id: "conditionStatus",
        header: "Prediction State",
        sortable: true,
        sortValue: (row) => row.conditionStatus,
        renderCell: (row) => <ConditionStatusBadge status={row.conditionStatus} />,
      },
      {
        id: "usableVsSafety",
        header: "Usable / Safety",
        align: "right",
        numeric: true,
        sortable: true,
        sortValue: (row) => row.inventory.usableAvailableQuantity,
        renderCell: (row) => {
          const usable = row.inventory.usableAvailableQuantity;
          const safety = row.safetyStockQuantity;
          const delta = usable - safety;
          return (
            <div className="space-y-0.5 text-right">
              <div className="mb-tabular font-semibold text-[#0F172A]">
                {usable}{" "}
                <span className="font-normal text-[#475569]">/ {safety}</span>
              </div>
              <p
                className={
                  delta < 0
                    ? "mb-tabular text-[11px] font-medium text-[#991B1B]"
                    : "mb-tabular text-[11px] text-[#475569]"
                }
              >
                {delta < 0 ? `${delta} below floor` : `+${delta} above floor`}
              </p>
            </div>
          );
        },
      },
      {
        id: "confirmedInbound",
        header: "Confirmed Supply",
        align: "right",
        numeric: true,
        sortable: true,
        sortValue: (row) => row.confirmedInboundTotal,
        renderCell: (row) => {
          if (row.confirmedInboundTotal <= 0) {
            return (
              <div className="text-right">
                <span className="mb-tabular text-xs text-[#475569]">0</span>
                {row.unconfirmedSupply.length > 0 ? (
                  <p className="text-[11px] text-[#9A3412]">
                    {row.unconfirmedSupply.length} unconfirmed
                  </p>
                ) : null}
              </div>
            );
          }
          return (
            <div className="space-y-0.5 text-right">
              <span className="inline-flex items-center gap-1 font-semibold text-[#075985] mb-tabular">
                <Truck className="size-3.5" aria-hidden="true" />+
                {row.confirmedInboundTotal}
              </span>
              {row.nextConfirmedArrivalAt ? (
                <p className="text-[11px] text-[#475569]">
                  ETA {formatShortUtcDate(row.nextConfirmedArrivalAt)}
                </p>
              ) : null}
            </div>
          );
        },
      },
      {
        id: "adu",
        header: "Avg Daily Usage",
        align: "right",
        numeric: true,
        sortable: true,
        sortValue: (row) => row.averageDailyUsageDisplay ?? -1,
        renderCell: (row) => {
          if (row.averageDailyUsageDisplay === null) {
            return (
              <div className="text-right">
                <span className="text-xs font-medium text-[#475569]">
                  Unavailable
                </span>
                <p className="text-[11px] text-[#475569]">Sparse history</p>
              </div>
            );
          }
          return (
            <div className="text-right">
              <span className="mb-tabular font-semibold text-[#0F172A]">
                {row.averageDailyUsageDisplay.toFixed(1)}
              </span>{" "}
              <span className="text-[11px] text-[#475569]">/ day</span>
              <p className="text-[11px] text-[#475569]">
                {row.forecast.method === "ROLLING_AVERAGE"
                  ? "Rolling Avg"
                  : "Exp. Smooth"}
              </p>
            </div>
          );
        },
      },
      {
        id: "daysRemaining",
        header: "Days Remaining",
        align: "right",
        numeric: true,
        sortable: true,
        sortValue: (row) => row.forecast.daysOfSupply ?? Number.MAX_SAFE_INTEGER,
        renderCell: (row) => (
          <DaysOfCoverMeter
            daysOfSupply={row.forecast.daysOfSupply}
            horizonDays={row.forecast.horizonDays}
            conditionStatus={row.conditionStatus}
          />
        ),
      },
      {
        id: "stockoutDate",
        header: "Predicted Stockout",
        sortable: true,
        sortValue: (row) =>
          row.conditionStatus === "ACTUAL_STOCKOUT"
            ? "0000"
            : row.forecast.projectedStockoutAt ?? "9999",
        renderCell: (row) => renderStockoutTimelineCell(row),
      },
      {
        id: "dataQuality",
        header: "Data Quality",
        sortable: true,
        sortValue: (row) => row.forecast.dataQuality,
        renderCell: (row) => (
          <div className="space-y-0.5">
            <DataQualityBadge quality={row.forecast.dataQuality} compact />
            <p className="mb-tabular text-[11px] text-[#475569]">
              {row.dataCoverage.observedDays}/{row.dataCoverage.totalWindowDays}d
            </p>
          </div>
        ),
      },
      {
        id: "action",
        header: "Actions",
        align: "right",
        hideable: false,
        renderCell: (row) => (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelectRow(row);
            }}
            aria-label={`Inspect prediction for ${row.medicine.displayName} at ${row.facility.code}`}
            className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-medium text-[#1E40AF] transition-colors hover:border-[#2563EB] hover:bg-[#EFF6FF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
          >
            <span>Inspect</span>
            <ChevronRight className="size-3.5" aria-hidden="true" />
          </button>
        ),
      },
    ],
    [onSelectRow],
  );

  return (
    <DataTable
      data={items}
      columns={columns}
      getRowId={(row) => row.id}
      caption="Stockout intelligence risk table ranked by clinical urgency and days of stock remaining"
      isLoading={isLoading}
      error={error}
      selectedRowId={selectedId}
      onRowClick={onSelectRow}
      clientPagination
      defaultPageSize={25}
      emptyState={
        hasActiveFilters
          ? {
              variant: "filtered",
              title: "No stockout risks match active filters",
              description:
                "Broaden your medicine, facility, risk tier, or condition status filters to view monitored items.",
              actionLabel: onResetFilters ? "Reset Filters" : undefined,
              onAction: onResetFilters,
            }
          : {
              variant: "healthy",
              icon: PackageCheck,
              title: "No monitored stockout risks in active scope",
              description:
                "All accessible facility-medicine pairs are stocked or no inventory records exist in this facility scope.",
            }
      }
      renderMobileCard={(row) => (
        <div className="space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#0F172A]">
                {row.medicine.displayName}
              </p>
              <p className="mt-0.5 text-xs text-[#475569]">
                <span className="mb-mono font-semibold text-[#1E40AF]">
                  {row.facility.code}
                </span>{" "}
                · {row.facility.name}
              </p>
            </div>
            <RiskLevelBadge level={row.riskLevel} compact />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <ConditionStatusBadge status={row.conditionStatus} compact />
            <DataQualityBadge quality={row.forecast.dataQuality} compact />
          </div>

          <div className="grid grid-cols-2 gap-2 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 text-xs">
            <div>
              <p className="text-[11px] text-[#475569]">Usable / Safety</p>
              <p className="mb-tabular font-semibold text-[#0F172A]">
                {row.inventory.usableAvailableQuantity} / {row.safetyStockQuantity}{" "}
                {row.medicine.unitOfMeasure}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[#475569]">Days Remaining</p>
              <p className="mb-tabular font-semibold text-[#0F172A]">
                {row.conditionStatus === "ACTUAL_STOCKOUT"
                  ? "0.0 d (Stocked Out)"
                  : row.forecast.daysOfSupply !== null
                    ? `${row.forecast.daysOfSupply.toFixed(1)} days`
                    : "Unknown"}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[#475569]">Avg Daily Usage</p>
              <p className="mb-tabular font-medium text-[#0F172A]">
                {row.averageDailyUsageDisplay !== null
                  ? `${row.averageDailyUsageDisplay.toFixed(1)} / day`
                  : "Unavailable"}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[#475569]">Confirmed Supply</p>
              <p className="mb-tabular font-medium text-[#075985]">
                {row.confirmedInboundTotal > 0
                  ? `+${row.confirmedInboundTotal} (${formatShortUtcDate(row.nextConfirmedArrivalAt ?? "")})`
                  : "None"}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs">
            <div className="text-[#475569]">
              {renderStockoutTimelineCell(row)}
            </div>
            <span className="inline-flex items-center gap-1 font-semibold text-[#2563EB]">
              Inspect <ChevronRight className="size-3.5" aria-hidden="true" />
            </span>
          </div>
        </div>
      )}
    />
  );
}
