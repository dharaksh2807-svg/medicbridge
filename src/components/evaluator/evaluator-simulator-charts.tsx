"use client";

import * as React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ChartViewToggle } from "@/components/shared/chart-view-toggle";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/shared/card";
import { ChartSkeleton } from "@/components/shared/skeletons";
import { ProvenanceBadge } from "@/components/shared/status-badge";
import { useHasMounted } from "@/components/shared/use-has-mounted";

export interface TrajectoryComparisonPoint {
  dayLabel: string;
  date: string;
  baselineStock: number;
  simulatedStock: number;
  safetyFloor: number;
}

export interface MetricBarPoint {
  metric: string;
  baseline: number;
  simulated: number;
  unit: string;
}

export interface EvaluatorSimulatorChartsProps {
  trajectory: TrajectoryComparisonPoint[];
  comparisonBars: MetricBarPoint[];
  safetyStockQuantity: number;
  baselineDemand: number;
  simulatedDemand: number;
  unitLabel: string;
}

export function EvaluatorSimulatorCharts({
  trajectory,
  comparisonBars,
  safetyStockQuantity,
  baselineDemand,
  simulatedDemand,
  unitLabel,
}: EvaluatorSimulatorChartsProps) {
  const mounted = useHasMounted();
  const [trajectoryAsTable, setTrajectoryAsTable] = React.useState(false);
  const [barsAsTable, setBarsAsTable] = React.useState(false);

  return (
    <div className="grid gap-5 lg:grid-cols-12">
      {/* Trajectory Chart */}
      <Card className="lg:col-span-7">
        <CardHeader className="flex-wrap gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle>
                14-Day Projected Inventory Trajectory ({unitLabel})
              </CardTitle>
              <ProvenanceBadge provenance="SIMULATED" compact />
            </div>
            <CardDescription>
              Daily closing stock from authoritative simulation engine: baseline
              ({baselineDemand}/day) vs. demand surge ({simulatedDemand}/day).
              Negative values represent cumulative shortfall below zero.
            </CardDescription>
          </div>
          <CardAction>
            <ChartViewToggle
              viewAsTable={trajectoryAsTable}
              onToggle={() => setTrajectoryAsTable((prev) => !prev)}
              title="14-Day Projected Inventory Trajectory"
            />
          </CardAction>
        </CardHeader>
        <CardContent>
          {trajectoryAsTable ? (
            <div
              className="overflow-x-auto rounded-md border border-[#E2E8F0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E40AF]"
              tabIndex={0}
              role="region"
              aria-label="14-day projected inventory trajectory table"
            >
              <table className="w-full border-collapse text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]">
                  <tr className="border-b border-[#E2E8F0]">
                    <th className="px-3 py-2">Day</th>
                    <th className="px-3 py-2">Date</th>
                    <th className="px-3 py-2 text-right">
                      Baseline ({baselineDemand}/d)
                    </th>
                    <th className="px-3 py-2 text-right">
                      Surge ({simulatedDemand}/d)
                    </th>
                    <th className="px-3 py-2 text-right">Safety Floor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {trajectory.map((pt) => (
                    <tr key={pt.date} className="hover:bg-[#F8FAFC]">
                      <td className="mb-mono px-3 py-1.5 font-medium text-[#0F172A]">
                        {pt.dayLabel}
                      </td>
                      <td className="mb-tabular px-3 py-1.5 text-[#475569]">
                        {pt.date}
                      </td>
                      <td className="mb-tabular px-3 py-1.5 text-right font-semibold text-[#1E40AF]">
                        {pt.baselineStock}
                      </td>
                      <td
                        className={
                          pt.simulatedStock <= 0
                            ? "mb-tabular px-3 py-1.5 text-right font-semibold text-[#991B1B]"
                            : pt.simulatedStock < pt.safetyFloor
                              ? "mb-tabular px-3 py-1.5 text-right font-semibold text-[#9A3412]"
                              : "mb-tabular px-3 py-1.5 text-right font-semibold text-[#0F172A]"
                        }
                      >
                        {pt.simulatedStock}
                      </td>
                      <td className="mb-tabular px-3 py-1.5 text-right text-[#64748B]">
                        {pt.safetyFloor}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : !mounted ? (
            <ChartSkeleton heightClass="h-64" />
          ) : (
            <div
              className="h-64 w-full min-w-0"
              role="img"
              aria-label={`Line chart comparing 14-day projected closing inventory between baseline demand of ${baselineDemand} units per day and hypothetical surge of ${simulatedDemand} units per day against the ${safetyStockQuantity}-unit safety stock floor`}
            >
              <ResponsiveContainer width="100%" height={256} minWidth={0}>
                <LineChart
                  data={trajectory}
                  margin={{ top: 12, right: 16, left: 0, bottom: 4 }}
                >
                  <CartesianGrid
                    stroke="#E2E8F0"
                    strokeDasharray="3 3"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 11, fill: "#475569" }}
                    tickFormatter={(v: string) => v.slice(5)}
                  />
                  <YAxis tick={{ fontSize: 11, fill: "#475569" }} />
                  <Tooltip
                    formatter={(val, name) => [`${val} ${unitLabel}`, name]}
                    labelFormatter={(label) => `Projected Date: ${label}`}
                    contentStyle={{
                      borderRadius: "8px",
                      borderColor: "#E2E8F0",
                      fontSize: "12px",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: "12px" }} />
                  <ReferenceLine
                    y={safetyStockQuantity}
                    stroke="#D97706"
                    strokeDasharray="4 4"
                    label={{
                      value: `Safety Floor (${safetyStockQuantity})`,
                      fill: "#9A3412",
                      fontSize: 11,
                      position: "insideTopRight",
                    }}
                  />
                  <ReferenceLine
                    y={0}
                    stroke="#DC2626"
                    strokeWidth={1.25}
                    label={{
                      value: "Zero Stock",
                      fill: "#991B1B",
                      fontSize: 11,
                      position: "insideTopLeft",
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="baselineStock"
                    name={`Baseline (${baselineDemand}/day)`}
                    stroke="#1E40AF"
                    strokeWidth={2.5}
                    dot={{ r: 2.5 }}
                    activeDot={{ r: 5 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="simulatedStock"
                    name={`Demand Surge (${simulatedDemand}/day)`}
                    stroke="#DC2626"
                    strokeWidth={2.5}
                    strokeDasharray="6 3"
                    dot={{ r: 2.5 }}
                    activeDot={{ r: 5 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Before vs After Bar Comparison */}
      <Card className="lg:col-span-5">
        <CardHeader className="flex-wrap gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle>Before vs. After Metrics</CardTitle>
              <ProvenanceBadge provenance="SIMULATED" compact />
            </div>
            <CardDescription>
              Authoritative net change across supply cover, horizon balance, and
              replenishment need.
            </CardDescription>
          </div>
          <CardAction>
            <ChartViewToggle
              viewAsTable={barsAsTable}
              onToggle={() => setBarsAsTable((prev) => !prev)}
              title="Before and After Simulation Metrics"
            />
          </CardAction>
        </CardHeader>
        <CardContent>
          {barsAsTable ? (
            <div
              className="overflow-x-auto rounded-md border border-[#E2E8F0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E40AF]"
              tabIndex={0}
              role="region"
              aria-label="Before and after simulation metrics table"
            >
              <table className="w-full border-collapse text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]">
                  <tr className="border-b border-[#E2E8F0]">
                    <th className="px-3 py-2">Metric</th>
                    <th className="px-3 py-2 text-right">Baseline</th>
                    <th className="px-3 py-2 text-right">Surge</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {comparisonBars.map((row) => (
                    <tr key={row.metric} className="hover:bg-[#F8FAFC]">
                      <td className="px-3 py-2 font-medium text-[#0F172A]">
                        {row.metric}
                      </td>
                      <td className="mb-tabular px-3 py-2 text-right text-[#475569]">
                        {row.baseline} {row.unit}
                      </td>
                      <td className="mb-tabular px-3 py-2 text-right font-semibold text-[#0F172A]">
                        {row.simulated} {row.unit}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : !mounted ? (
            <ChartSkeleton heightClass="h-64" />
          ) : (
            <div
              className="h-64 w-full min-w-0"
              role="img"
              aria-label="Grouped bar chart comparing baseline vs demand-surge days of supply, minimum projected stock, and suggested procurement order units"
            >
              <ResponsiveContainer width="100%" height={256} minWidth={0}>
                <BarChart
                  data={comparisonBars}
                  margin={{ top: 12, right: 12, left: 0, bottom: 4 }}
                >
                  <CartesianGrid
                    stroke="#E2E8F0"
                    strokeDasharray="3 3"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="metric"
                    interval={0}
                    tick={{ fontSize: 10, fill: "#475569" }}
                    tickFormatter={(v: string) =>
                      v === "Min Projected Stock" ? "Min Stock" : v
                    }
                  />
                  <YAxis tick={{ fontSize: 11, fill: "#475569" }} />
                  <ReferenceLine y={0} stroke="#CBD5E1" />
                  <Tooltip
                    formatter={(val, name, item) => [
                      `${val} ${(item?.payload as MetricBarPoint | undefined)?.unit ?? ""}`,
                      name,
                    ]}
                    contentStyle={{
                      borderRadius: "8px",
                      borderColor: "#E2E8F0",
                      fontSize: "12px",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: "12px" }} />
                  <Bar
                    dataKey="baseline"
                    name="Baseline (5/day)"
                    fill="#94A3B8"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="simulated"
                    name="Demand Surge (10/day)"
                    fill="#1E40AF"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
