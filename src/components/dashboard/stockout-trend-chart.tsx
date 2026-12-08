"use client";

import * as React from "react";
import { BarChart3, Table2, TrendingDown } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/shared/card";
import { ProvenanceBadge } from "@/components/shared/status-badge";
import type { ForecastHorizonDays } from "@/components/shared/types";
import type { StockoutTrendPoint } from "./types";

interface StockoutTrendChartProps {
  points: StockoutTrendPoint[];
  horizonDays: ForecastHorizonDays;
  className?: string;
}

export function StockoutTrendChart({
  points,
  horizonDays,
  className,
}: StockoutTrendChartProps) {
  const [showTable, setShowTable] = React.useState(false);
  const [hoveredIdx, setHoveredIdx] = React.useState<number | null>(null);

  const maxVal = Math.max(
    4,
    ...points.map((p) =>
      Math.max(p.criticalShortages, p.safetyBreaches, p.coveredByInbound),
    ),
  );

  const width = 560;
  const height = 210;
  const padLeft = 34;
  const padRight = 18;
  const padTop = 18;
  const padBottom = 26;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const coord = (idx: number, val: number) => {
    const x =
      points.length <= 1
        ? padLeft + innerW / 2
        : padLeft + (idx / (points.length - 1)) * innerW;
    const y = padTop + innerH - (val / maxVal) * innerH;
    return { x, y };
  };

  const buildPath = (selector: (p: StockoutTrendPoint) => number) =>
    points
      .map((pt, idx) => {
        const { x, y } = coord(idx, selector(pt));
        return `${idx === 0 ? "M" : "L"} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(" ");

  const buildAreaPath = (selector: (p: StockoutTrendPoint) => number) => {
    if (points.length === 0) return "";
    const line = buildPath(selector);
    const last = coord(points.length - 1, 0);
    const first = coord(0, 0);
    return `${line} L ${last.x.toFixed(1)} ${(padTop + innerH).toFixed(1)} L ${first.x.toFixed(1)} ${(padTop + innerH).toFixed(1)} Z`;
  };

  const activePoint =
    hoveredIdx !== null && points[hoveredIdx]
      ? points[hoveredIdx]
      : points[points.length - 1] ?? null;

  return (
    <Card className={className}>
      <CardHeader className="flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle className="flex items-center gap-2">
              <TrendingDown className="size-4 text-[#DC2626]" aria-hidden="true" />
              <span>Projected Stockout Trend ({horizonDays}d Horizon)</span>
            </CardTitle>
            <ProvenanceBadge provenance="ESTIMATED" compact />
          </div>
          <CardDescription>
            Projected critical shortages, safety-stock breaches, and inbound/redistribution coverage
          </CardDescription>
        </div>

        <button
          type="button"
          onClick={() => setShowTable((prev) => !prev)}
          aria-pressed={showTable}
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-2.5 text-xs font-medium text-[#0F172A] hover:bg-[#F1F5F9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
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
      </CardHeader>

      <CardContent className="space-y-3">
        {points.length === 0 ? (
          <p className="py-12 text-center text-sm text-[#64748B]">
            No facilities in active scope to project stockout trends.
          </p>
        ) : showTable ? (
          <div className="max-h-64 overflow-y-auto rounded-lg border border-[#E2E8F0]">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 bg-[#F1F5F9] text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]">
                <tr className="border-b border-[#E2E8F0]">
                  <th className="px-3 py-2">Horizon Day</th>
                  <th className="px-3 py-2 text-right">Critical Shortages</th>
                  <th className="px-3 py-2 text-right">Safety Breaches</th>
                  <th className="px-3 py-2 text-right">Confirmed Arrivals</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {points.map((pt) => (
                  <tr key={pt.date} className="h-9">
                    <td className="mb-mono px-3 py-1.5 text-[#0F172A]">
                      {pt.date} ({pt.label})
                    </td>
                    <td className="mb-tabular px-3 py-1.5 text-right font-bold text-[#991B1B]">
                      {pt.criticalShortages}
                    </td>
                    <td className="mb-tabular px-3 py-1.5 text-right font-semibold text-[#9A3412]">
                      {pt.safetyBreaches}
                    </td>
                    <td className="mb-tabular px-3 py-1.5 text-right font-semibold text-[#0F766E]">
                      {pt.coveredByInbound}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <>
            <svg
              viewBox={`0 0 ${width} ${height}`}
              role="img"
              aria-label={`Projected stockout trend chart over ${horizonDays} days`}
              className="h-52 w-full"
            >
              {[0, 0.25, 0.5, 0.75, 1].map((tick) => {
                const y = padTop + innerH - tick * innerH;
                const val = Math.round(tick * maxVal);
                return (
                  <g key={tick}>
                    <line
                      x1={padLeft}
                      y1={y}
                      x2={width - padRight}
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

              {/* Area Fills */}
              <path
                d={buildAreaPath((p) => p.safetyBreaches)}
                fill="#D97706"
                fillOpacity={0.08}
              />
              <path
                d={buildAreaPath((p) => p.criticalShortages)}
                fill="#DC2626"
                fillOpacity={0.12}
              />

              {/* Series Lines (UI_SPECIFICATION §3.4 palette) */}
              <path
                d={buildPath((p) => p.safetyBreaches)}
                fill="none"
                stroke="#D97706"
                strokeWidth={2}
              />
              <path
                d={buildPath((p) => p.criticalShortages)}
                fill="none"
                stroke="#DC2626"
                strokeWidth={2.5}
              />
              <path
                d={buildPath((p) => p.coveredByInbound)}
                fill="none"
                stroke="#0D9488"
                strokeDasharray="5 3"
                strokeWidth={2}
              />

              {/* Interactive Hover Targets */}
              {points.map((pt, idx) => {
                const crit = coord(idx, pt.criticalShortages);
                const breach = coord(idx, pt.safetyBreaches);
                const cov = coord(idx, pt.coveredByInbound);
                const isActive =
                  activePoint?.date === pt.date;

                return (
                  <g
                    key={pt.date}
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onFocus={() => setHoveredIdx(idx)}
                    tabIndex={0}
                    role="button"
                    aria-label={`${pt.date}: ${pt.criticalShortages} critical shortages, ${pt.safetyBreaches} safety breaches, ${pt.coveredByInbound} with confirmed arrivals`}
                    className="cursor-pointer outline-none"
                  >
                    <rect
                      x={crit.x - 10}
                      y={padTop}
                      width={20}
                      height={innerH}
                      fill="transparent"
                    />
                    {isActive ? (
                      <line
                        x1={crit.x}
                        y1={padTop}
                        x2={crit.x}
                        y2={padTop + innerH}
                        stroke="#94A3B8"
                        strokeDasharray="2 2"
                        strokeWidth={1}
                      />
                    ) : null}
                    <circle
                      cx={breach.x}
                      cy={breach.y}
                      r={isActive ? 4 : 2.5}
                      fill="#D97706"
                    />
                    <circle
                      cx={crit.x}
                      cy={crit.y}
                      r={isActive ? 4.5 : 3}
                      fill="#DC2626"
                    />
                    <circle
                      cx={cov.x}
                      cy={cov.y}
                      r={isActive ? 4 : 2.5}
                      fill="#0D9488"
                    />
                  </g>
                );
              })}

              {/* X-Axis Labels */}
              {points
                .filter(
                  (_, idx) =>
                    idx === 0 ||
                    idx === points.length - 1 ||
                    idx === Math.floor(points.length / 2),
                )
                .map((pt) => {
                  const idx = points.findIndex((p) => p.date === pt.date);
                  const { x } = coord(idx, 0);
                  return (
                    <text
                      key={pt.date}
                      x={x}
                      y={height - 6}
                      textAnchor={
                        idx === 0
                          ? "start"
                          : idx === points.length - 1
                            ? "end"
                            : "middle"
                      }
                      className="fill-[#64748B] text-[10px]"
                    >
                      {pt.label} ({pt.date.slice(5)})
                    </text>
                  );
                })}
            </svg>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs">
              <div className="flex flex-wrap items-center gap-3 text-[#475569]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2.5 rounded-full bg-[#DC2626]" aria-hidden="true" />
                  Critical Shortages
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2.5 rounded-full bg-[#D97706]" aria-hidden="true" />
                  Safety Breaches
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2.5 rounded-full bg-[#0D9488]" aria-hidden="true" />
                  Confirmed Arrivals
                </span>
              </div>

              {activePoint ? (
                <div className="mb-tabular text-[#0F172A]">
                  <span className="mb-mono mr-2 font-semibold text-[#475569]">
                    {activePoint.date}:
                  </span>
                  <strong className="text-[#991B1B]">
                    {activePoint.criticalShortages} crit
                  </strong>{" "}
                  ·{" "}
                  <strong className="text-[#9A3412]">
                    {activePoint.safetyBreaches} breach
                  </strong>{" "}
                  ·{" "}
                  <strong className="text-[#0F766E]">
                    {activePoint.coveredByInbound} with arrivals
                  </strong>
                </div>
              ) : null}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
