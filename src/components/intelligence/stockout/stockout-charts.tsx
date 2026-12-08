"use client";

import * as React from "react";
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AlertTriangle, BarChart3, Table2 } from "lucide-react";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/shared/card";
import { Button } from "@/components/shared/button";
import { ProvenanceBadge } from "@/components/shared/status-badge";
import { ChartSkeleton } from "@/components/shared/skeletons";
import { formatShortUtcDate } from "./api-client";
import type {
  ForecastMethod,
  HistoricalConsumptionPoint,
  ProjectedInventoryPoint,
  StockoutDetailPayload,
} from "./types";

const emptySubscribe = () => () => {};

function useHasMounted(): boolean {
  return React.useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
}

function ChartViewToggle({
  viewAsTable,
  onToggle,
  chartTitle,
}: {
  viewAsTable: boolean;
  onToggle: () => void;
  chartTitle: string;
}) {
  return (
    <Button
      variant="outline"
      size="xs"
      onClick={onToggle}
      aria-pressed={viewAsTable}
      aria-label={
        viewAsTable
          ? `View ${chartTitle} as chart`
          : `View ${chartTitle} as data table`
      }
    >
      {viewAsTable ? (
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
    </Button>
  );
}

/* -------------------------------------------------------------------------- */
/* 1. Historical Consumption Chart (VERIFIED)                                 */
/* -------------------------------------------------------------------------- */

export interface HistoricalConsumptionChartProps {
  points: HistoricalConsumptionPoint[];
  unitOfMeasure: string;
  observedDays: number;
  totalWindowDays: number;
}

export function HistoricalConsumptionChart({
  points,
  unitOfMeasure,
  observedDays,
  totalWindowDays,
}: HistoricalConsumptionChartProps) {
  const mounted = useHasMounted();
  const [viewAsTable, setViewAsTable] = React.useState(false);

  const chartData = React.useMemo(
    () =>
      points.map((pt) => ({
        date: pt.date,
        label: formatShortUtcDate(pt.date),
        quantity: pt.observed ? pt.quantity : null,
        observed: pt.observed,
        source: pt.source,
      })),
    [points],
  );

  const missingInSlice = points.filter((p) => !p.observed).length;

  return (
    <Card>
      <CardHeader>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle>Historical Consumption (Trailing 30 Days)</CardTitle>
            <ProvenanceBadge provenance="VERIFIED" compact />
          </div>
          <CardDescription>
            Recorded daily units ({observedDays}/{totalWindowDays} days in 90d window) ·{" "}
            {missingInSlice > 0
              ? `${missingInSlice} missing observation(s) shown as gaps, never zero-filled`
              : "Complete daily observations"}
          </CardDescription>
        </div>
        <CardAction>
          <ChartViewToggle
            viewAsTable={viewAsTable}
            onToggle={() => setViewAsTable((prev) => !prev)}
            chartTitle="Historical consumption"
          />
        </CardAction>
      </CardHeader>

      <CardContent>
        {viewAsTable ? (
          <div className="max-h-64 overflow-y-auto rounded-md border border-[#E2E8F0]">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 bg-[#F1F5F9]">
                <tr className="h-8 border-b border-[#E2E8F0]">
                  <th className="px-3 font-semibold text-[#475569]">Date (UTC)</th>
                  <th className="px-3 text-right font-semibold text-[#475569]">
                    Consumed ({unitOfMeasure})
                  </th>
                  <th className="px-3 font-semibold text-[#475569]">Observation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {chartData.map((row) => (
                  <tr key={row.date} className="h-8">
                    <td className="mb-mono px-3 text-[#0F172A]">{row.date}</td>
                    <td className="mb-tabular px-3 text-right font-medium text-[#0F172A]">
                      {row.observed && row.quantity !== null ? row.quantity : "Missing"}
                    </td>
                    <td className="px-3 text-[#64748B]">
                      {row.observed ? "Recorded" : "Missing observation"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : !mounted ? (
          <ChartSkeleton heightClass="h-[230px]" />
        ) : (
          <div
            role="img"
            aria-label={`Historical consumption bar chart in ${unitOfMeasure} over 30 days`}
            className="h-[230px] w-full"
          >
            <ResponsiveContainer width="100%" height={230} minWidth={0}>
              <BarChart
                data={chartData}
                margin={{ top: 10, right: 12, left: -10, bottom: 0 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="#E2E8F0"
                />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: "#64748B" }}
                  tickLine={false}
                  axisLine={{ stroke: "#E2E8F0" }}
                  minTickGap={18}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: "#64748B" }}
                  tickLine={false}
                  axisLine={false}
                  allowDecimals={false}
                />
                <Tooltip
                  cursor={{ fill: "#F1F5F9" }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const item = payload[0]?.payload as (typeof chartData)[number];
                    return (
                      <div className="rounded-md border border-[#E2E8F0] bg-white px-3 py-2 text-xs shadow-md">
                        <p className="font-semibold text-[#0F172A]">
                          {item.date} (UTC)
                        </p>
                        <p className="mt-1 mb-tabular text-[#1E40AF]">
                          {item.observed && item.quantity !== null
                            ? `${item.quantity} ${unitOfMeasure}`
                            : "Missing observation (not zero)"}
                        </p>
                        <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.04em] text-[#166534]">
                          VERIFIED · {item.source}
                        </p>
                      </div>
                    );
                  }}
                />
                <Bar dataKey="quantity" name="Daily Consumption" radius={[3, 3, 0, 0]}>
                  {chartData.map((entry) => (
                    <Cell
                      key={entry.date}
                      fill={entry.observed ? "#1E40AF" : "transparent"}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. Demand Forecast Chart (ESTIMATED)                                       */
/* -------------------------------------------------------------------------- */

export interface ForecastDemandChartProps {
  detail: StockoutDetailPayload;
  activeMethod: ForecastMethod;
  horizonDays: number;
  compareMethods: boolean;
  onToggleCompare: () => void;
}

export function ForecastDemandChart({
  detail,
  activeMethod,
  horizonDays,
  compareMethods,
  onToggleCompare,
}: ForecastDemandChartProps) {
  const mounted = useHasMounted();
  const [viewAsTable, setViewAsTable] = React.useState(false);

  const slicedSeries = React.useMemo(
    () =>
      detail.forecastSeries.slice(0, horizonDays).map((pt) => ({
        date: pt.date,
        label: formatShortUtcDate(pt.date),
        rolling: pt.rollingAverageDemand,
        exponential: pt.exponentialSmoothingDemand,
        active:
          activeMethod === "ROLLING_AVERAGE"
            ? pt.rollingAverageDemand
            : pt.exponentialSmoothingDemand,
      })),
    [detail.forecastSeries, horizonDays, activeMethod],
  );

  const isInsufficient = detail.conditionStatus === "INSUFFICIENT_DATA";
  const unit = detail.medicine.unitOfMeasure;

  return (
    <Card>
      <CardHeader>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle>Demand Forecast ({horizonDays}-Day Horizon)</CardTitle>
            <ProvenanceBadge provenance="ESTIMATED" compact />
          </div>
          <CardDescription>
            {isInsufficient
              ? "Forecast curve suppressed because historical coverage is insufficient"
              : `${detail.methodVariants[activeMethod].label} projected daily demand`}
          </CardDescription>
        </div>
        <CardAction>
          {!isInsufficient ? (
            <Button
              variant={compareMethods ? "secondary" : "outline"}
              size="xs"
              onClick={onToggleCompare}
              aria-pressed={compareMethods}
            >
              {compareMethods ? "Comparing Methods" : "Compare Methods"}
            </Button>
          ) : null}
          <ChartViewToggle
            viewAsTable={viewAsTable}
            onToggle={() => setViewAsTable((prev) => !prev)}
            chartTitle="Demand forecast"
          />
        </CardAction>
      </CardHeader>

      <CardContent>
        {isInsufficient ? (
          <div className="flex h-[230px] flex-col items-center justify-center rounded-md border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-6 text-center">
            <AlertTriangle className="size-6 text-[#9A3412]" aria-hidden="true" />
            <p className="mt-2 text-sm font-semibold text-[#0F172A]">
              Insufficient Forecasting Data
            </p>
            <p className="mt-1 max-w-md text-xs text-[#475569]">
              Only {detail.dataCoverage.observedDays} of{" "}
              {detail.dataCoverage.totalWindowDays} days recorded. Demand forecast is
              disabled rather than inventing a synthetic daily burn rate.
            </p>
          </div>
        ) : viewAsTable ? (
          <div className="max-h-64 overflow-y-auto rounded-md border border-[#E2E8F0]">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 bg-[#F1F5F9]">
                <tr className="h-8 border-b border-[#E2E8F0]">
                  <th className="px-3 font-semibold text-[#475569]">Date (UTC)</th>
                  <th className="px-3 text-right font-semibold text-[#475569]">
                    Rolling Avg ({unit}/d)
                  </th>
                  <th className="px-3 text-right font-semibold text-[#475569]">
                    Exp. Smoothing ({unit}/d)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {slicedSeries.map((row) => (
                  <tr key={row.date} className="h-8">
                    <td className="mb-mono px-3 text-[#0F172A]">{row.date}</td>
                    <td className="mb-tabular px-3 text-right font-medium text-[#0F172A]">
                      {row.rolling !== null ? row.rolling.toFixed(1) : "—"}
                    </td>
                    <td className="mb-tabular px-3 text-right text-[#475569]">
                      {row.exponential !== null ? row.exponential.toFixed(1) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : !mounted ? (
          <ChartSkeleton heightClass="h-[230px]" />
        ) : (
          <div
            role="img"
            aria-label={`Forecasted daily demand chart in ${unit} over ${horizonDays} days`}
            className="h-[230px] w-full"
          >
            <ResponsiveContainer width="100%" height={230} minWidth={0}>
              <LineChart
                data={slicedSeries}
                margin={{ top: 10, right: 12, left: -10, bottom: 0 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="#E2E8F0"
                />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: "#64748B" }}
                  tickLine={false}
                  axisLine={{ stroke: "#E2E8F0" }}
                  minTickGap={18}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: "#64748B" }}
                  tickLine={false}
                  axisLine={false}
                  domain={[0, "auto"]}
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const item = payload[0]?.payload as (typeof slicedSeries)[number];
                    return (
                      <div className="rounded-md border border-[#E2E8F0] bg-white px-3 py-2 text-xs shadow-md">
                        <p className="font-semibold text-[#0F172A]">
                          {item.date} (UTC)
                        </p>
                        <p className="mt-1 mb-tabular text-[#0D9488]">
                          Rolling Average:{" "}
                          {item.rolling !== null
                            ? `${item.rolling.toFixed(1)} ${unit}/day`
                            : "—"}
                        </p>
                        {compareMethods || activeMethod === "EXPONENTIAL_SMOOTHING" ? (
                          <p className="mb-tabular text-[#D97706]">
                            Exp. Smoothing:{" "}
                            {item.exponential !== null
                              ? `${item.exponential.toFixed(1)} ${unit}/day`
                              : "—"}
                          </p>
                        ) : null}
                        <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.04em] text-[#9A3412]">
                          ESTIMATED · DETERMINISTIC BASELINE
                        </p>
                      </div>
                    );
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="active"
                  name={detail.methodVariants[activeMethod].label}
                  stroke="#0D9488"
                  strokeWidth={2.5}
                  dot={false}
                />
                {compareMethods ? (
                  <Line
                    type="monotone"
                    dataKey={
                      activeMethod === "ROLLING_AVERAGE"
                        ? "exponential"
                        : "rolling"
                    }
                    name={
                      activeMethod === "ROLLING_AVERAGE"
                        ? "Exponential Smoothing"
                        : "Rolling Average"
                    }
                    stroke="#D97706"
                    strokeWidth={2}
                    strokeDasharray="5 4"
                    dot={false}
                  />
                ) : null}
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. Projected Inventory & Safety-Stock Burn-Down Chart (ESTIMATED)          */
/* -------------------------------------------------------------------------- */

export interface ProjectedInventoryChartProps {
  detail: StockoutDetailPayload;
  horizonDays: number;
  idPrefix?: string;
}

export function ProjectedInventoryChart({
  detail,
  horizonDays,
  idPrefix = "stockout",
}: ProjectedInventoryChartProps) {
  const mounted = useHasMounted();
  const [viewAsTable, setViewAsTable] = React.useState(false);

  const chartData = React.useMemo(() => {
    const slice = detail.projectedInventorySeries.slice(0, horizonDays);
    return slice.map((pt: ProjectedInventoryPoint) => ({
      date: pt.date,
      label: formatShortUtcDate(pt.date),
      projectedStock: pt.projectedUsableStock,
      confirmedInbound: pt.confirmedIncomingUnits > 0 ? pt.confirmedIncomingUnits : null,
      incomingReferences: pt.incomingReferences,
      safetyStock: pt.safetyStockThreshold,
      isSafetyBreach: pt.isSafetyBreach,
      isStockoutDay: pt.isStockoutDay,
    }));
  }, [detail.projectedInventorySeries, horizonDays]);

  const maxStock = React.useMemo(() => {
    const values = chartData
      .map((d) => d.projectedStock ?? 0)
      .concat([detail.safetyStockQuantity, detail.inventory.usableAvailableQuantity]);
    return Math.max(10, ...values);
  }, [chartData, detail.safetyStockQuantity, detail.inventory.usableAvailableQuantity]);

  const gradientId = `${idPrefix}-projected-fill`;
  const isInsufficient = detail.conditionStatus === "INSUFFICIENT_DATA";
  const unit = detail.medicine.unitOfMeasure;

  return (
    <Card>
      <CardHeader>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle>
              Projected Inventory Burn-Down &amp; Safety-Stock Threshold ({horizonDays}d)
            </CardTitle>
            <ProvenanceBadge provenance="ESTIMATED" compact />
          </div>
          <CardDescription>
            Daily projected usable {unit.toLowerCase()}s vs safety-stock floor (
            {detail.safetyStockQuantity}) and confirmed incoming supply arrivals
          </CardDescription>
        </div>
        <CardAction>
          <ChartViewToggle
            viewAsTable={viewAsTable}
            onToggle={() => setViewAsTable((prev) => !prev)}
            chartTitle="Projected inventory"
          />
        </CardAction>
      </CardHeader>

      <CardContent className="space-y-3">
        {/* Explicit legend */}
        <div className="flex flex-wrap items-center gap-4 text-xs text-[#475569]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#1E40AF]" aria-hidden="true" />
            Projected Usable Stock
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4 border-t-2 border-dashed border-[#D97706]" aria-hidden="true" />
            Safety-Stock Threshold ({detail.safetyStockQuantity})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#16A34A]" aria-hidden="true" />
            Confirmed Incoming Supply Arrival
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4 border-t-2 border-dotted border-[#DC2626]" aria-hidden="true" />
            Zero Stockout Boundary
          </span>
        </div>

        {isInsufficient ? (
          <div className="flex h-[250px] flex-col items-center justify-center rounded-md border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-6 text-center">
            <AlertTriangle className="size-6 text-[#9A3412]" aria-hidden="true" />
            <p className="mt-2 text-sm font-semibold text-[#0F172A]">
              Inventory Trajectory Unprojected — Insufficient Forecasting Data
            </p>
            <p className="mt-1 max-w-lg text-xs text-[#475569]">
              Current verified usable stock is{" "}
              <strong className="mb-tabular text-[#0F172A]">
                {detail.inventory.usableAvailableQuantity} {unit}
              </strong>{" "}
              against a safety-stock threshold of{" "}
              <strong className="mb-tabular text-[#0F172A]">
                {detail.safetyStockQuantity} {unit}
              </strong>
              . Projection curve is withheld until sufficient daily consumption history exists.
            </p>
          </div>
        ) : viewAsTable ? (
          <div className="max-h-64 overflow-y-auto rounded-md border border-[#E2E8F0]">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 bg-[#F1F5F9]">
                <tr className="h-8 border-b border-[#E2E8F0]">
                  <th className="px-3 font-semibold text-[#475569]">Date (UTC)</th>
                  <th className="px-3 text-right font-semibold text-[#475569]">
                    Projected Stock
                  </th>
                  <th className="px-3 text-right font-semibold text-[#475569]">
                    Safety Threshold
                  </th>
                  <th className="px-3 text-right font-semibold text-[#475569]">
                    Confirmed Inbound
                  </th>
                  <th className="px-3 font-semibold text-[#475569]">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {chartData.map((row) => (
                  <tr key={row.date} className="h-8">
                    <td className="mb-mono px-3 text-[#0F172A]">{row.date}</td>
                    <td className="mb-tabular px-3 text-right font-semibold text-[#0F172A]">
                      {row.projectedStock !== null ? row.projectedStock : "—"}
                    </td>
                    <td className="mb-tabular px-3 text-right text-[#854D0E]">
                      {row.safetyStock}
                    </td>
                    <td className="mb-tabular px-3 text-right text-[#166534]">
                      {row.confirmedInbound
                        ? `+${row.confirmedInbound} (${row.incomingReferences.join(", ")})`
                        : "0"}
                    </td>
                    <td className="px-3">
                      {row.isStockoutDay ? (
                        <span className="font-semibold text-[#991B1B]">Stockout</span>
                      ) : row.isSafetyBreach ? (
                        <span className="font-semibold text-[#854D0E]">
                          Below Safety
                        </span>
                      ) : (
                        <span className="text-[#166534]">Covered</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : !mounted ? (
          <ChartSkeleton heightClass="h-[250px]" />
        ) : (
          <div
            role="img"
            aria-label={`Projected inventory burn-down chart in ${unit} with safety-stock line at ${detail.safetyStockQuantity}`}
            className="h-[250px] w-full"
          >
            <ResponsiveContainer width="100%" height={250} minWidth={0}>
              <ComposedChart
                data={chartData}
                margin={{ top: 14, right: 16, left: -6, bottom: 0 }}
              >
                <defs>
                  <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#1E40AF" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="#1E40AF" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="#E2E8F0"
                />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: "#64748B" }}
                  tickLine={false}
                  axisLine={{ stroke: "#E2E8F0" }}
                  minTickGap={16}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: "#64748B" }}
                  tickLine={false}
                  axisLine={false}
                  domain={[0, Math.ceil(maxStock * 1.1)]}
                  allowDecimals={false}
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const item = payload[0]?.payload as (typeof chartData)[number];
                    return (
                      <div className="rounded-md border border-[#E2E8F0] bg-white px-3 py-2 text-xs shadow-md">
                        <p className="font-semibold text-[#0F172A]">
                          {item.date} (UTC)
                        </p>
                        <p className="mt-1 mb-tabular font-semibold text-[#1E40AF]">
                          Projected Usable:{" "}
                          {item.projectedStock !== null
                            ? `${item.projectedStock} ${unit}`
                            : "Unavailable"}
                        </p>
                        <p className="mb-tabular text-[#854D0E]">
                          Safety Threshold: {item.safetyStock} {unit}
                        </p>
                        {item.confirmedInbound ? (
                          <p className="mb-tabular font-semibold text-[#166534]">
                            Confirmed Arrival: +{item.confirmedInbound} (
                            {item.incomingReferences.join(", ")})
                          </p>
                        ) : null}
                        <p className="mt-1 text-[11px] font-semibold">
                          {item.isStockoutDay ? (
                            <span className="text-[#991B1B]">
                              Status: Stockout (≤ 0 usable)
                            </span>
                          ) : item.isSafetyBreach ? (
                            <span className="text-[#854D0E]">
                              Status: Safety-Stock Breach
                            </span>
                          ) : (
                            <span className="text-[#166534]">
                              Status: Above Safety Threshold
                            </span>
                          )}
                        </p>
                      </div>
                    );
                  }}
                />
                <ReferenceLine
                  y={detail.safetyStockQuantity}
                  stroke="#D97706"
                  strokeDasharray="6 4"
                  strokeWidth={2}
                  label={{
                    value: `Safety Stock (${detail.safetyStockQuantity})`,
                    position: "insideTopRight",
                    fill: "#9A3412",
                    fontSize: 11,
                    fontWeight: 600,
                  }}
                />
                <ReferenceLine
                  y={0}
                  stroke="#DC2626"
                  strokeDasharray="2 2"
                  strokeWidth={1.5}
                />
                <Bar
                  dataKey="confirmedInbound"
                  name="Confirmed Incoming Supply"
                  fill="#16A34A"
                  barSize={14}
                  radius={[3, 3, 0, 0]}
                />
                <Area
                  type="monotone"
                  dataKey="projectedStock"
                  name="Projected Usable Stock"
                  stroke="#1E40AF"
                  strokeWidth={2.5}
                  fill={`url(#${gradientId})`}
                  dot={{ r: 2.5, fill: "#1E40AF", strokeWidth: 0 }}
                  activeDot={{ r: 5, fill: "#2563EB" }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
