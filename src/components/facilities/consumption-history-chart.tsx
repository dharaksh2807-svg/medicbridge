"use client";

import * as React from "react";
import { AlertTriangle, BarChart3, Table2 } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/shared/card";
import { DataQualityBadge, ProvenanceBadge } from "@/components/shared/status-badge";
import { cn } from "@/components/shared/utils";
import type { FacilityConsumptionSeries } from "./types";

interface ConsumptionHistoryChartProps {
  seriesList: FacilityConsumptionSeries[];
  className?: string;
}

export function ConsumptionHistoryChart({
  seriesList,
  className,
}: ConsumptionHistoryChartProps) {
  const [selectedMedicineId, setSelectedMedicineId] = React.useState(
    () => seriesList[0]?.medicineId ?? "",
  );
  const [windowDays, setWindowDays] = React.useState<7 | 14 | 30>(30);
  const [showTable, setShowTable] = React.useState(false);
  const [hoveredDate, setHoveredDate] = React.useState<string | null>(null);

  const activeSeries =
    seriesList.find((s) => s.medicineId === selectedMedicineId) ??
    seriesList[0] ??
    null;

  if (!activeSeries) {
    return (
      <Card className={className}>
        <CardContent className="py-10 text-center text-sm text-[#475569]">
          No consumption history records are available for this facility.
        </CardContent>
      </Card>
    );
  }

  const visiblePoints = activeSeries.points.slice(-windowDays);
  const maxVal = Math.max(
    activeSeries.averageDailyUsage * 1.25,
    activeSeries.baselineAdu * 1.25,
    ...visiblePoints.map((p) => p.quantity ?? 0),
    1,
  );
  const missingCount = visiblePoints.filter((p) => p.isMissing).length;
  const activePoint =
    visiblePoints.find((p) => p.date === hoveredDate) ??
    visiblePoints[visiblePoints.length - 1] ??
    null;

  const chartHeight = 190;
  const chartWidth = 640;
  const padLeft = 36;
  const padRight = 16;
  const padTop = 16;
  const padBottom = 26;
  const innerWidth = chartWidth - padLeft - padRight;
  const innerHeight = chartHeight - padTop - padBottom;
  const baselineY =
    padTop + innerHeight - (activeSeries.averageDailyUsage / maxVal) * innerHeight;

  return (
    <Card className={className}>
      <CardHeader className="flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle>Consumption History & Demand Baseline</CardTitle>
            <ProvenanceBadge provenance="VERIFIED" compact />
            <DataQualityBadge quality={activeSeries.dataQuality} compact />
          </div>
          <CardDescription>{activeSeries.notes}</CardDescription>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="facility-consumption-medicine">
            Select medicine series
          </label>
          <select
            id="facility-consumption-medicine"
            name="consumptionMedicine"
            value={activeSeries.medicineId}
            onChange={(e) => {
              setSelectedMedicineId(e.target.value);
              setHoveredDate(null);
            }}
            className="h-8 rounded-md border border-[#CBD5E1] bg-white px-2.5 text-xs font-medium text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
          >
            {seriesList.map((series) => (
              <option key={series.medicineId} value={series.medicineId}>
                {series.medicineCode} · {series.medicineName}
              </option>
            ))}
          </select>

          <div
            role="group"
            aria-label="Consumption history window"
            className="inline-flex rounded-md border border-[#CBD5E1] bg-[#F8FAFC] p-0.5"
          >
            {([7, 14, 30] as const).map((days) => (
              <button
                key={days}
                type="button"
                aria-pressed={windowDays === days}
                onClick={() => setWindowDays(days)}
                className={cn(
                  "mb-tabular rounded px-2 py-1 text-xs font-semibold transition-colors",
                  windowDays === days
                    ? "bg-[#0F172A] text-white"
                    : "text-[#475569] hover:text-[#0F172A]",
                )}
              >
                {days}d
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowTable((prev) => !prev)}
            aria-pressed={showTable}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-2.5 text-xs font-medium text-[#0F172A] hover:bg-[#F1F5F9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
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
        {/* Metric Summary Strip */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
              Current ADU
            </p>
            <p className="mb-tabular mt-0.5 text-lg font-bold text-[#0F172A]">
              {activeSeries.averageDailyUsage.toFixed(1)}{" "}
              <span className="text-xs font-normal text-[#64748B]">
                {activeSeries.unitOfMeasure.toLowerCase()}/d
              </span>
            </p>
          </div>
          <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
              Forecast Method
            </p>
            <p className="mt-1 text-xs font-semibold text-[#0F172A]">
              {activeSeries.method === "EXPONENTIAL_SMOOTHING"
                ? "Exponential Smoothing"
                : "Rolling Average"}
            </p>
          </div>
          <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
              Surge Ratio
            </p>
            <p
              className={cn(
                "mb-tabular mt-0.5 text-lg font-bold",
                activeSeries.surgeRatio && activeSeries.surgeRatio >= 2
                  ? "text-[#991B1B]"
                  : "text-[#0F172A]",
              )}
            >
              {activeSeries.surgeRatio !== null
                ? `${activeSeries.surgeRatio.toFixed(1)}×`
                : "Unknown"}
            </p>
          </div>
          <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
              Missing Observations
            </p>
            <p className="mb-tabular mt-0.5 text-lg font-bold text-[#0F172A]">
              {missingCount}{" "}
              <span className="text-xs font-normal text-[#64748B]">
                of {visiblePoints.length}d
              </span>
            </p>
          </div>
        </div>

        {missingCount > 0 ? (
          <div className="flex items-start gap-2 rounded-md border border-[#FEF08A] bg-[#FEFCE8] px-3 py-2 text-xs text-[#854D0E]">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>
              Missing consumption days are explicitly preserved as gaps and excluded
              from the ADU denominator rather than silently treated as zero.
            </span>
          </div>
        ) : null}

        {showTable ? (
          <div className="max-h-72 overflow-y-auto rounded-lg border border-[#E2E8F0]">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 bg-[#F1F5F9] text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]">
                <tr className="border-b border-[#E2E8F0]">
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2 text-right">Consumed</th>
                  <th className="px-3 py-2 text-right">ADU Baseline</th>
                  <th className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {[...visiblePoints].reverse().map((pt) => (
                  <tr key={pt.date} className="h-9">
                    <td className="mb-mono px-3 py-1.5 text-[#0F172A]">
                      {pt.date}
                    </td>
                    <td className="mb-tabular px-3 py-1.5 text-right font-semibold text-[#0F172A]">
                      {pt.quantity === null
                        ? "Missing"
                        : `${pt.quantity} ${activeSeries.unitOfMeasure.toLowerCase()}`}
                    </td>
                    <td className="mb-tabular px-3 py-1.5 text-right text-[#475569]">
                      {pt.baselineAdu.toFixed(1)}
                    </td>
                    <td className="px-3 py-1.5">
                      {pt.isMissing ? (
                        <span className="text-[#854D0E]">Missing Observation</span>
                      ) : pt.isSurge ? (
                        <span className="font-semibold text-[#991B1B]">
                          Demand Surge
                        </span>
                      ) : (
                        <span className="text-[#166534]">Verified Record</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="space-y-2">
            <svg
              viewBox={`0 0 ${chartWidth} ${chartHeight}`}
              role="img"
              aria-label={`Daily consumption chart for ${activeSeries.medicineName} over the last ${windowDays} days`}
              className="h-52 w-full"
            >
              {[0, 0.25, 0.5, 0.75, 1].map((tick) => {
                const y = padTop + innerHeight - tick * innerHeight;
                const val = Math.round(tick * maxVal);
                return (
                  <g key={tick}>
                    <line
                      x1={padLeft}
                      y1={y}
                      x2={chartWidth - padRight}
                      y2={y}
                      stroke="#E2E8F0"
                      strokeDasharray="4 4"
                      strokeWidth={1}
                    />
                    <text
                      x={padLeft - 6}
                      y={y + 3}
                      textAnchor="end"
                      className="fill-[#64748B] text-[10px]"
                    >
                      {val}
                    </text>
                  </g>
                );
              })}

              {/* Daily Consumption Bars */}
              {visiblePoints.map((pt, index) => {
                const slotWidth = innerWidth / visiblePoints.length;
                const barWidth = Math.max(4, slotWidth * 0.64);
                const x = padLeft + index * slotWidth + (slotWidth - barWidth) / 2;

                if (pt.quantity === null) {
                  return (
                    <rect
                      key={pt.date}
                      x={x}
                      y={padTop + innerHeight - 16}
                      width={barWidth}
                      height={16}
                      rx={2}
                      fill="#FEFCE8"
                      stroke="#CA8A04"
                      strokeDasharray="2 2"
                      strokeWidth={1}
                      onMouseEnter={() => setHoveredDate(pt.date)}
                      className="cursor-pointer"
                    />
                  );
                }

                const height = (pt.quantity / maxVal) * innerHeight;
                const y = padTop + innerHeight - height;
                const fill = pt.isSurge ? "#DC2626" : "#1E40AF";

                return (
                  <rect
                    key={pt.date}
                    x={x}
                    y={y}
                    width={barWidth}
                    height={Math.max(2, height)}
                    rx={2}
                    fill={fill}
                    opacity={activePoint?.date === pt.date ? 1 : 0.85}
                    onMouseEnter={() => setHoveredDate(pt.date)}
                    className="cursor-pointer transition-opacity"
                  />
                );
              })}

              {/* Rolling ADU Line */}
              <line
                x1={padLeft}
                y1={baselineY}
                x2={chartWidth - padRight}
                y2={baselineY}
                stroke="#D97706"
                strokeDasharray="6 3"
                strokeWidth={2}
              />

              {/* X-axis boundary labels */}
              {visiblePoints.length > 0 ? (
                <>
                  <text
                    x={padLeft}
                    y={chartHeight - 6}
                    textAnchor="start"
                    className="fill-[#64748B] text-[10px]"
                  >
                    {visiblePoints[0].date}
                  </text>
                  <text
                    x={chartWidth - padRight}
                    y={chartHeight - 6}
                    textAnchor="end"
                    className="fill-[#64748B] text-[10px]"
                  >
                    {visiblePoints[visiblePoints.length - 1].date}
                  </text>
                </>
              ) : null}
            </svg>

            {/* Footer Readout & Legend */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs">
              <div className="flex flex-wrap items-center gap-4 text-[#475569]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2.5 rounded-xs bg-[#1E40AF]" aria-hidden="true" />
                  Verified Daily Consumption
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2.5 rounded-xs bg-[#DC2626]" aria-hidden="true" />
                  Active Surge
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-0.5 w-3.5 bg-[#D97706]" aria-hidden="true" />
                  Current ADU ({activeSeries.averageDailyUsage.toFixed(1)}/d)
                </span>
              </div>

              {activePoint ? (
                <div className="mb-tabular font-medium text-[#0F172A]">
                  <span className="mb-mono mr-2 text-[#475569]">
                    {activePoint.date}:
                  </span>
                  {activePoint.quantity === null
                    ? "Missing day (excluded)"
                    : `${activePoint.quantity} ${activeSeries.unitOfMeasure.toLowerCase()}`}
                </div>
              ) : null}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
