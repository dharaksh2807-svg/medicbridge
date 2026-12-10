import Link from "next/link";
import { redirect } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  FlaskConical,
  ShieldCheck,
  ShoppingCart,
  TrendingDown,
} from "lucide-react";
import "@/styles/tokens.css";
import {
  EvaluatorSimulatorCharts,
  type MetricBarPoint,
  type TrajectoryComparisonPoint,
} from "@/components/evaluator/evaluator-simulator-charts";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/shared/card";
import { ProvenanceBadge, StatusBadge } from "@/components/shared/status-badge";
import { ApiFailure } from "@/server/api/errors";
import { requirePrincipal } from "@/server/auth/session";
import { getClock } from "@/server/clock";
import { evaluatorSimulationExample } from "@/server/services/evaluator-simulation";

export const dynamic = "force-dynamic";

function formatRiskTier(tier: string): string {
  switch (tier) {
    case "NONE":
      return "Healthy (None)";
    case "LOW":
      return "Low Risk";
    case "MODERATE":
      return "Moderate Risk";
    case "HIGH":
      return "High Risk";
    case "CRITICAL_IMMINENT":
      return "Critical Imminent";
    case "ALREADY_STOCKED_OUT":
      return "Already Stocked Out";
    default:
      return tier.replaceAll("_", " ");
  }
}

export default async function EvaluatorSimulator() {
  await requirePrincipal().catch((error) => {
    if (error instanceof ApiFailure && error.status === 401) redirect("/login");
    throw error;
  });

  const result = evaluatorSimulationExample(getClock());
  const baselineItem = result.baseline.items[0];
  const simulatedItem = result.simulated.items[0];
  const itemDelta = result.comparison.itemDeltas[0];
  const networkDelta = result.comparison.networkDelta;

  const baselineSeries =
    baselineItem?.forecast.dailyProjection.dailyProjections ?? [];
  const simulatedSeries =
    simulatedItem?.forecast.dailyProjection.dailyProjections ?? [];

  const trajectory: TrajectoryComparisonPoint[] = baselineSeries.map(
    (point, idx) => ({
      dayLabel: `D+${point.dayOffset}`,
      date: point.date,
      baselineStock: point.closingStock,
      simulatedStock: simulatedSeries[idx]?.closingStock ?? point.closingStock,
      safetyFloor: baselineItem?.stockoutRisk.safetyStockQuantity ?? 10,
    }),
  );

  const comparisonBars: MetricBarPoint[] = itemDelta
    ? [
        {
          metric: "Days of Supply",
          baseline: itemDelta.daysOfSupplyBefore ?? 0,
          simulated: itemDelta.daysOfSupplyAfter ?? 0,
          unit: "days",
        },
        {
          metric: "Min Projected Stock",
          baseline: itemDelta.minimumProjectedStockBefore,
          simulated: itemDelta.minimumProjectedStockAfter,
          unit: "units",
        },
        {
          metric: "Suggested Order",
          baseline: itemDelta.suggestedProcurementQtyBefore,
          simulated: itemDelta.suggestedProcurementQtyAfter,
          unit: "units",
        },
      ]
    : [];

  const safetyFloor = baselineItem?.stockoutRisk.safetyStockQuantity ?? 10;
  const usableStock = baselineItem?.usableAvailableQuantity ?? 100;
  const baselineDemand = itemDelta?.forecastDailyDemandBefore ?? 5;
  const simulatedDemand = itemDelta?.forecastDailyDemandAfter ?? 10;
  const baselineDays = itemDelta?.daysOfSupplyBefore ?? 20;
  const simulatedDays = itemDelta?.daysOfSupplyAfter ?? 10;
  const simulatedStockoutDate = itemDelta?.projectedStockoutAtAfter
    ? itemDelta.projectedStockoutAtAfter.slice(0, 10)
    : "Not predicted";
  const simulatedBreachDate = simulatedItem?.stockoutRisk.safetyStockBreachAt
    ? simulatedItem.stockoutRisk.safetyStockBreachAt.slice(0, 10)
    : "Not predicted";
  const simulatedMinStock = itemDelta?.minimumProjectedStockAfter ?? -40;
  const baselineMinStock = itemDelta?.minimumProjectedStockBefore ?? 30;
  const suggestedOrder = itemDelta?.suggestedProcurementQtyAfter ?? 80;
  const simulatedReorderPoint =
    simulatedItem?.procurement.reorderPointQuantity ?? 60;
  const simulatedTargetStock =
    simulatedItem?.procurement.targetStockQuantity ?? 130;

  return (
    <div className="mb-shell-root min-h-screen bg-[#F8FAFC] text-[#0F172A]">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-[#0B1220] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:ring-2 focus:ring-[#14B8A6]"
      >
        Skip to main content
      </a>

      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-20 border-b border-[#E2E8F0] bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/evaluator"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-semibold text-[#0F172A] transition-colors hover:bg-[#F8FAFC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
            >
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              Return to evaluator walkthrough
            </Link>
            <span className="inline-flex items-center gap-1.5 rounded-[5px] border border-dashed border-[#99F6E4] bg-[#F0FDFA] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.04em] text-[#0F766E]">
              <FlaskConical className="size-3.5" aria-hidden="true" />
              STATELESS SYNTHETIC SIMULATION
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/simulator"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-semibold text-[#0F172A] transition-colors hover:bg-[#F8FAFC]"
            >
              Operational Simulator
              <ArrowRight className="size-3.5 text-[#475569]" aria-hidden="true" />
            </Link>
            <Link
              href="/dashboard"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md bg-[#0F766E] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#115E59] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
            >
              Open Dashboard
            </Link>
          </div>
        </div>
      </header>

      <main
        id="main"
        tabIndex={-1}
        className="mx-auto max-w-6xl space-y-6 px-4 py-7 focus:outline-none sm:px-6 lg:px-8"
      >
        {/* Header & Isolation Notice */}
        <section className="space-y-4 border-b border-[#E2E8F0] pb-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl">
                  Demand-surge example
                </h1>
                <ProvenanceBadge provenance="SIMULATED" />
                <StatusBadge
                  tone="healthy"
                  label="Production Inventory Untouched"
                  icon={ShieldCheck}
                />
              </div>
              <p className="max-w-3xl text-sm leading-6 text-[#475569]">
                Deterministic before-and-after stress test executed on an
                isolated in-memory fixture ({usableStock} usable units of{" "}
                {baselineItem?.medicineName ?? "Synthetic Medicine X"} at{" "}
                {baselineItem?.facilityName ?? "Illustrative synthetic facility"}
                , safety stock {safetyFloor} units, zero confirmed inbound
                supply) under fixed scenario clock{" "}
                <span className="mb-mono font-medium text-[#0F172A]">
                  {result.metadata.simulatedAt.slice(0, 10)} UTC
                </span>
                .
              </p>
            </div>
          </div>

          <div className="flex items-start gap-2.5 rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-4 py-3 text-xs leading-5 text-[#115E59]">
            <ShieldCheck
              className="mt-0.5 size-4 shrink-0 text-[#0F766E]"
              aria-hidden="true"
            />
            <p>
              <strong>{result.metadata.label}:</strong> Doubling daily demand
              from {baselineDemand} to {simulatedDemand} units/day executes over
              an isolated clone without database writes, ledger mutations, or
              persisted simulation runs.
            </p>
          </div>
        </section>

        {/* Before vs. After KPI Strip */}
        <section aria-label="Before and after impact metrics" className="space-y-3">
          <h2 className="text-lg font-semibold text-[#0F172A]">
            Before and after summary
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]">
                  <span className="size-1.5 rounded-full bg-[#0F766E]" aria-hidden="true" />
                  Daily Demand Rate
                </span>
                <TrendingDown className="size-4 text-[#0F766E]" aria-hidden="true" />
              </div>
              <p className="mb-tabular mt-2 text-2xl font-semibold tracking-[-0.02em] text-[#0F172A]">
                {baselineDemand} → {simulatedDemand}{" "}
                <span className="text-xs font-medium text-[#64748B]">
                  units/day
                </span>
              </p>
              <p className="mt-2 text-xs text-[#475569]">
                +{itemDelta?.forecastDailyDemandDelta ?? 5}/day (+100% surge)
              </p>
            </Card>

            <Card className="p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]">
                  <span className="size-1.5 rounded-full bg-[#D97706]" aria-hidden="true" />
                  Days of Supply
                </span>
                <CalendarClock className="size-4 text-[#D97706]" aria-hidden="true" />
              </div>
              <p className="mb-tabular mt-2 text-2xl font-semibold tracking-[-0.02em] text-[#0F172A]">
                {baselineDays}d → {simulatedDays}d
              </p>
              <p className="mt-2 text-xs font-medium text-[#9A3412]">
                {itemDelta?.daysOfSupplyDelta ?? -10} days of runway lost
              </p>
            </Card>

            <Card className="p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]">
                  <span className="size-1.5 rounded-full bg-[#DC2626]" aria-hidden="true" />
                  Stockout &amp; Safety Floor
                </span>
                <AlertTriangle className="size-4 text-[#DC2626]" aria-hidden="true" />
              </div>
              <p className="mb-tabular mt-2 text-2xl font-semibold tracking-[-0.02em] text-[#991B1B]">
                {simulatedStockoutDate}
              </p>
              <p className="mt-2 text-xs text-[#475569]">
                Safety breach {simulatedBreachDate} · Risk:{" "}
                {formatRiskTier(itemDelta?.stockoutRiskBefore ?? "NONE")} →{" "}
                <strong className="text-[#9A3412]">
                  {formatRiskTier(itemDelta?.stockoutRiskAfter ?? "MODERATE")}
                </strong>
              </p>
            </Card>

            <Card className="p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]">
                  <span className="size-1.5 rounded-full bg-[#0F766E]" aria-hidden="true" />
                  Replenishment Need
                </span>
                <ShoppingCart className="size-4 text-[#0F766E]" aria-hidden="true" />
              </div>
              <p className="mb-tabular mt-2 text-2xl font-semibold tracking-[-0.02em] text-[#0F766E]">
                0 → {suggestedOrder}{" "}
                <span className="text-xs font-medium text-[#64748B]">units</span>
              </p>
              <p className="mt-2 text-xs text-[#475569]">
                Orders required:{" "}
                {result.baseline.summary.procurementOrdersRequiredCount} →{" "}
                {result.simulated.summary.procurementOrdersRequiredCount} (Min
                stock {baselineMinStock} → {simulatedMinStock})
              </p>
            </Card>
          </div>
        </section>

        {/* Accessible Charts & Data Table Toggles */}
        <section aria-label="Simulation visualizations">
          <EvaluatorSimulatorCharts
            trajectory={trajectory}
            comparisonBars={comparisonBars}
            safetyStockQuantity={safetyFloor}
            baselineDemand={baselineDemand}
            simulatedDemand={simulatedDemand}
            unitLabel="units"
          />
        </section>

        {/* Structured Before vs After Side-by-Side Table */}
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Detailed Before vs. After Comparison</CardTitle>
              <CardDescription>
                Side-by-side comparison of authoritative simulation state at{" "}
                {result.baseline.asOfFacilityDate}
              </CardDescription>
            </div>
            <ProvenanceBadge provenance="SIMULATED" compact />
          </CardHeader>
          <CardContent className="p-0">
            <div
              className="overflow-x-auto rounded-b-lg focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#1E40AF]"
              tabIndex={0}
              role="region"
              aria-label="Detailed before and after simulation comparison table"
            >
              <table className="w-full border-collapse text-left text-xs sm:text-sm">
                <thead className="bg-[#F8FAFC] text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]">
                  <tr className="border-b border-[#E2E8F0]">
                    <th className="px-5 py-3">Operational Indicator</th>
                    <th className="px-5 py-3 text-right">
                      Baseline ({baselineDemand}/day)
                    </th>
                    <th className="px-5 py-3 text-right">
                      Hypothetical Surge ({simulatedDemand}/day)
                    </th>
                    <th className="px-5 py-3 text-right">Delta</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  <tr>
                    <td className="px-5 py-3 font-medium text-[#0F172A]">
                      Opening Usable Stock
                    </td>
                    <td className="mb-tabular px-5 py-3 text-right">
                      {itemDelta?.usableStockBefore ?? usableStock} units
                    </td>
                    <td className="mb-tabular px-5 py-3 text-right">
                      {itemDelta?.usableStockAfter ?? usableStock} units
                    </td>
                    <td className="mb-tabular px-5 py-3 text-right text-[#475569]">
                      {itemDelta?.usableStockDelta ?? 0} (inventory unmutated)
                    </td>
                  </tr>
                  <tr>
                    <td className="px-5 py-3 font-medium text-[#0F172A]">
                      Forecast Daily Demand
                    </td>
                    <td className="mb-tabular px-5 py-3 text-right">
                      {baselineDemand} / day
                    </td>
                    <td className="mb-tabular px-5 py-3 text-right font-semibold text-[#9A3412]">
                      {simulatedDemand} / day
                    </td>
                    <td className="mb-tabular px-5 py-3 text-right font-semibold text-[#9A3412]">
                      +{itemDelta?.forecastDailyDemandDelta ?? 5} / day
                    </td>
                  </tr>
                  <tr>
                    <td className="px-5 py-3 font-medium text-[#0F172A]">
                      Days of Supply Remaining
                    </td>
                    <td className="mb-tabular px-5 py-3 text-right text-[#166534]">
                      {baselineDays} days
                    </td>
                    <td className="mb-tabular px-5 py-3 text-right font-semibold text-[#9A3412]">
                      {simulatedDays} days
                    </td>
                    <td className="mb-tabular px-5 py-3 text-right font-semibold text-[#991B1B]">
                      {itemDelta?.daysOfSupplyDelta ?? -10} days
                    </td>
                  </tr>
                  <tr>
                    <td className="px-5 py-3 font-medium text-[#0F172A]">
                      Safety-Stock Breach ({safetyFloor}-unit floor)
                    </td>
                    <td className="px-5 py-3 text-right text-[#166534]">
                      No breach in 14d
                    </td>
                    <td className="mb-tabular px-5 py-3 text-right font-semibold text-[#9A3412]">
                      Breach on {simulatedBreachDate}
                    </td>
                    <td className="px-5 py-3 text-right text-[#9A3412]">
                      +{networkDelta.safetyStockBreachPairCountDelta} pair
                    </td>
                  </tr>
                  <tr>
                    <td className="px-5 py-3 font-medium text-[#0F172A]">
                      Projected Stockout Date
                    </td>
                    <td className="px-5 py-3 text-right text-[#166534]">
                      None in 14d horizon
                    </td>
                    <td className="mb-tabular px-5 py-3 text-right font-semibold text-[#991B1B]">
                      {simulatedStockoutDate} (Day{" "}
                      {itemDelta?.daysUntilStockoutAfter ?? 10})
                    </td>
                    <td className="px-5 py-3 text-right font-semibold text-[#991B1B]">
                      +{networkDelta.projectedStockoutPairCountDelta} pair
                    </td>
                  </tr>
                  <tr>
                    <td className="px-5 py-3 font-medium text-[#0F172A]">
                      Minimum Projected Balance (14d Horizon)
                    </td>
                    <td className="mb-tabular px-5 py-3 text-right text-[#166534]">
                      +{baselineMinStock} units
                    </td>
                    <td className="mb-tabular px-5 py-3 text-right font-semibold text-[#991B1B]">
                      {simulatedMinStock} units (deficit)
                    </td>
                    <td className="mb-tabular px-5 py-3 text-right font-semibold text-[#991B1B]">
                      {itemDelta?.minimumProjectedStockDelta ?? -70} units
                    </td>
                  </tr>
                  <tr>
                    <td className="px-5 py-3 font-medium text-[#0F172A]">
                      Suggested Procurement Quantity
                    </td>
                    <td className="mb-tabular px-5 py-3 text-right">
                      {itemDelta?.suggestedProcurementQtyBefore ?? 0} units
                    </td>
                    <td className="mb-tabular px-5 py-3 text-right font-semibold text-[#1E40AF]">
                      {suggestedOrder} units (ROP {simulatedReorderPoint} ·
                      Target {simulatedTargetStock})
                    </td>
                    <td className="mb-tabular px-5 py-3 text-right font-semibold text-[#1E40AF]">
                      +{itemDelta?.suggestedProcurementQtyDelta ?? 80} units
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        {/* Operational Implications & Assumptions */}
        <div className="grid gap-5 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Operational Implications</CardTitle>
                <CardDescription>
                  How this demand surge translates into concrete replenishment
                  actions
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-3 text-xs leading-5 text-[#334155] sm:text-sm sm:leading-6">
              <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
                <p className="font-semibold text-[#0F172A]">
                  1. Lead-time window shrinks below safety margin
                </p>
                <p className="mt-1 text-[#475569]">
                  With {usableStock} usable units and no confirmed inbound
                  supply, doubling consumption cuts supply cover from{" "}
                  {baselineDays} days to {simulatedDays} days. Stock falls below
                  the {safetyFloor}-unit safety threshold on{" "}
                  {simulatedBreachDate} and depletes completely on{" "}
                  {simulatedStockoutDate}.
                </p>
              </div>

              <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
                <p className="font-semibold text-[#0F172A]">
                  2. Cumulative horizon deficit requires early intervention
                </p>
                <p className="mt-1 text-[#475569]">
                  Without replenishment, the 14-day projection finishes at{" "}
                  {simulatedMinStock} units compared to +{baselineMinStock}{" "}
                  units under baseline demand—a{" "}
                  {Math.abs(itemDelta?.minimumProjectedStockDelta ?? 70)}-unit
                  swing in projected ending coverage.
                </p>
              </div>

              <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
                <p className="font-semibold text-[#0F172A]">
                  3. Procurement escalation triggered without donor network
                </p>
                <p className="mt-1 text-[#475569]">
                  Because this illustrative single-facility fixture has{" "}
                  {itemDelta?.eligibleDonorCountAfter ?? 0} eligible donors and
                  0 inbound supply, the deterministic procurement calculator shifts
                  from 0 units to recommending an order of {suggestedOrder}{" "}
                  units against a {simulatedTargetStock}-unit target stock.
                </p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Assumptions, Provenance &amp; Limitations</CardTitle>
                <CardDescription>
                  Applied mutations and guardrails recorded by the simulation
                  engine
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-4 text-xs leading-5 text-[#334155]">
              {result.appliedMutations.length > 0 ? (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]">
                    Applied Hypothetical Mutation
                  </p>
                  {result.appliedMutations.map((mutation, idx) => (
                    <div
                      key={`${mutation.scenarioType}-${idx}`}
                      className="rounded-md border border-[#99F6E4] bg-[#F0FDFA] p-3 text-[#0F766E]"
                    >
                      <p className="mb-mono font-semibold">
                        {mutation.scenarioType}
                      </p>
                      <p className="mt-0.5 text-[#0F172A]">
                        {mutation.summary}
                      </p>
                    </div>
                  ))}
                </div>
              ) : null}

              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]">
                  Deterministic Assumptions &amp; Limitations
                </p>
                <ul className="space-y-2">
                  {result.assumptions.map((assumption, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 text-[#334155]"
                    >
                      <CheckCircle2
                        className="mt-0.5 size-3.5 shrink-0 text-[#0F766E]"
                        aria-hidden="true"
                      />
                      <span>{assumption}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Optional Advanced Raw JSON Disclosure */}
        <Card>
          <CardContent className="p-5">
            <details className="group">
              <summary className="cursor-pointer text-sm font-semibold text-[#0F766E] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]">
                Advanced: Inspect raw structured comparison, metadata &amp;
                assumptions (JSON)
              </summary>
              <div className="mt-4 space-y-4">
                <div>
                  <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-[0.04em] text-[#475569]">
                    Comparison Payload
                  </h3>
                  <pre
                    tabIndex={0}
                    aria-label="Before and after simulation comparison JSON"
                    className="max-h-96 overflow-auto rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-4 text-xs text-[#0F172A]"
                  >
                    {JSON.stringify(result.comparison, null, 2)}
                  </pre>
                </div>
                <div>
                  <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-[0.04em] text-[#475569]">
                    Metadata, Assumptions &amp; Applied Mutations
                  </h3>
                  <pre
                    tabIndex={0}
                    aria-label="Simulation metadata, assumptions, and applied mutations JSON"
                    className="max-h-80 overflow-auto rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-4 text-xs text-[#0F172A]"
                  >
                    {JSON.stringify(
                      {
                        metadata: result.metadata,
                        assumptions: result.assumptions,
                        appliedMutations: result.appliedMutations,
                      },
                      null,
                      2,
                    )}
                  </pre>
                </div>
              </div>
            </details>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
