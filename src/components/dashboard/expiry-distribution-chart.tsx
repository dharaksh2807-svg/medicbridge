"use client";

import * as React from "react";
import { BarChart3, CalendarClock, Table2 } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/shared/card";
import { ProvenanceBadge } from "@/components/shared/status-badge";
import { cn } from "@/components/shared/utils";
import type { ExpiryDistributionBucket } from "./types";

interface ExpiryDistributionChartProps {
  buckets: ExpiryDistributionBucket[];
  className?: string;
}

export function ExpiryDistributionChart({
  buckets,
  className,
}: ExpiryDistributionChartProps) {
  const [showTable, setShowTable] = React.useState(false);
  const [metricMode, setMetricMode] = React.useState<"units" | "batches">(
    "units",
  );

  const totalUnits = buckets.reduce((sum, b) => sum + b.unitCount, 0);
  const totalBatches = buckets.reduce((sum, b) => sum + b.batchCount, 0);
  const maxMetric = Math.max(
    1,
    ...buckets.map((b) =>
      metricMode === "units" ? b.unitCount : b.batchCount,
    ),
  );

  return (
    <Card className={className}>
      <CardHeader className="flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle className="flex items-center gap-2">
              <CalendarClock className="size-4 text-[#D97706]" aria-hidden="true" />
              <span>Expiry Horizon Distribution</span>
            </CardTitle>
            <ProvenanceBadge provenance="ESTIMATED" compact />
          </div>
          <CardDescription>
            Batch & unit shelf-life distribution relative to 2026-12-06 facility clock
          </CardDescription>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <div
            role="group"
            aria-label="Expiry metric mode"
            className="inline-flex rounded-md border border-[#CBD5E1] bg-[#F8FAFC] p-0.5"
          >
            <button
              type="button"
              aria-pressed={metricMode === "units"}
              onClick={() => setMetricMode("units")}
              className={cn(
                "rounded px-2 py-1 text-xs font-semibold transition-colors",
                metricMode === "units"
                  ? "bg-[#0F172A] text-white"
                  : "text-[#475569] hover:text-[#0F172A]",
              )}
            >
              Units
            </button>
            <button
              type="button"
              aria-pressed={metricMode === "batches"}
              onClick={() => setMetricMode("batches")}
              className={cn(
                "rounded px-2 py-1 text-xs font-semibold transition-colors",
                metricMode === "batches"
                  ? "bg-[#0F172A] text-white"
                  : "text-[#475569] hover:text-[#0F172A]",
              )}
            >
              Batches
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowTable((prev) => !prev)}
            aria-pressed={showTable}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-2.5 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
          >
            {showTable ? (
              <>
                <BarChart3 className="size-3.5" aria-hidden="true" />
                <span>Chart</span>
              </>
            ) : (
              <>
                <Table2 className="size-3.5" aria-hidden="true" />
                <span>Data Table</span>
              </>
            )}
          </button>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {totalBatches === 0 ? (
          <p className="py-12 text-center text-sm text-[#64748B]">
            No batch expiry distribution records in active scope.
          </p>
        ) : showTable ? (
          <div className="overflow-hidden rounded-lg border border-[#E2E8F0]">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="bg-[#F1F5F9] text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]">
                <tr className="border-b border-[#E2E8F0]">
                  <th className="px-3 py-2">Expiry Bucket</th>
                  <th className="px-3 py-2 text-right">Batches</th>
                  <th className="px-3 py-2 text-right">Units</th>
                  <th className="px-3 py-2 text-right">Est. Unused</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {buckets.map((bucket) => (
                  <tr key={bucket.id} className="h-9">
                    <td className="px-3 py-1.5 font-medium text-[#0F172A]">
                      <span className="inline-flex items-center gap-2">
                        <span
                          className="size-2.5 rounded-xs"
                          style={{ backgroundColor: bucket.colorHex }}
                          aria-hidden="true"
                        />
                        {bucket.label}
                      </span>
                    </td>
                    <td className="mb-tabular px-3 py-1.5 text-right font-semibold text-[#0F172A]">
                      {bucket.batchCount}
                    </td>
                    <td className="mb-tabular px-3 py-1.5 text-right text-[#0F172A]">
                      {bucket.unitCount.toLocaleString()}
                    </td>
                    <td className="mb-tabular px-3 py-1.5 text-right font-semibold text-[#9A3412]">
                      {bucket.potentiallyUnusedUnits > 0
                        ? bucket.potentiallyUnusedUnits.toLocaleString()
                        : "0"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="space-y-3" role="img" aria-label="Expiry distribution bar chart">
            {buckets.map((bucket) => {
              const value =
                metricMode === "units" ? bucket.unitCount : bucket.batchCount;
              const pctWidth = Math.max(
                value > 0 ? 4 : 0,
                Math.round((value / maxMetric) * 100),
              );
              const sharePct =
                metricMode === "units"
                  ? totalUnits > 0
                    ? Math.round((bucket.unitCount / totalUnits) * 100)
                    : 0
                  : totalBatches > 0
                    ? Math.round((bucket.batchCount / totalBatches) * 100)
                    : 0;

              return (
                <div key={bucket.id} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span
                        className="size-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: bucket.colorHex }}
                        aria-hidden="true"
                      />
                      <span className="font-semibold text-[#0F172A]">
                        {bucket.label}
                      </span>
                      {bucket.potentiallyUnusedUnits > 0 ? (
                        <span className="rounded bg-[#FFF7ED] px-1.5 py-0.5 text-[10px] font-semibold text-[#9A3412]">
                          {bucket.potentiallyUnusedUnits} est. unused
                        </span>
                      ) : null}
                    </div>

                    <div className="mb-tabular shrink-0 text-right font-medium text-[#334155]">
                      <strong className="text-[#0F172A]">
                        {value.toLocaleString()}
                      </strong>{" "}
                      {metricMode === "units" ? "units" : "batches"} ({sharePct}%)
                    </div>
                  </div>

                  <div className="h-3 w-full overflow-hidden rounded-full bg-[#F1F5F9]">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${pctWidth}%`,
                        backgroundColor: bucket.colorHex,
                      }}
                    />
                  </div>
                </div>
              );
            })}

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs text-[#475569]">
              <span className="mb-tabular">
                Total Tracked: <strong className="text-[#0F172A]">{totalBatches}</strong> batches ·{" "}
                <strong className="text-[#0F172A]">{totalUnits.toLocaleString()}</strong> physical units
              </span>
              <span className="text-[11px] text-[#64748B]">
                FEFO priority applies to released stock ≥ 2026-12-06
              </span>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
