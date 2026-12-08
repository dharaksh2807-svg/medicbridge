"use client";

import * as React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { BarChart3, Table2 } from "lucide-react";
import { Button } from "@/components/shared/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/shared/card";
import { ProvenanceBadge } from "@/components/shared/status-badge";
import { ChartSkeleton } from "@/components/shared/skeletons";
import type {
  CandidateDisplayDetails,
  DonorCandidateDTO,
  RecipientOperationalContext,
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
  title,
}: {
  viewAsTable: boolean;
  onToggle: () => void;
  title: string;
}) {
  return (
    <Button
      variant="outline"
      size="xs"
      onClick={onToggle}
      aria-pressed={viewAsTable}
      aria-label={
        viewAsTable ? `Show ${title} chart` : `View ${title} as data table`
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

export interface RedistributionImpactChartsProps {
  recipientCode: string;
  recipientContext: RecipientOperationalContext;
  selectedCandidate: DonorCandidateDTO | null;
  selectedCandidateDetails: CandidateDisplayDetails | null;
  allCandidates: DonorCandidateDTO[];
  proposedQuantity: number;
  unitOfMeasure: string;
}

export function RedistributionImpactCharts({
  recipientCode,
  recipientContext,
  selectedCandidate,
  selectedCandidateDetails,
  allCandidates,
  proposedQuantity,
  unitOfMeasure,
}: RedistributionImpactChartsProps) {
  const mounted = useHasMounted();
  const [coverAsTable, setCoverAsTable] = React.useState(false);
  const [etaAsTable, setEtaAsTable] = React.useState(false);

  const coverData = React.useMemo(() => {
    const adu = recipientContext.averageDailyUsage;
    const recipientBeforeDays = recipientContext.daysOfSupply ?? 0;
    const recipientAfterDays =
      adu && adu > 0
        ? Number(
            (
              (recipientContext.usableAvailableQuantity + proposedQuantity) /
              adu
            ).toFixed(1),
          )
        : selectedCandidateDetails?.recipientDaysOfSupplyAfter ?? recipientBeforeDays;

    const donorBeforeDays = selectedCandidateDetails?.donorDaysOfSupplyBefore ?? 0;
    const donorAfterDays = (() => {
      if (!selectedCandidateDetails) return 0;
      const beforeQty = selectedCandidateDetails.donorUsableQuantity;
      const donorAdu =
        selectedCandidateDetails.donorSevenDayDemand &&
        selectedCandidateDetails.donorSevenDayDemand > 0
          ? selectedCandidateDetails.donorSevenDayDemand / 7
          : null;
      if (donorAdu && donorAdu > 0) {
        return Number(
          (Math.max(0, beforeQty - proposedQuantity) / donorAdu).toFixed(1),
        );
      }
      return selectedCandidateDetails.donorDaysOfSupplyAfter ?? donorBeforeDays;
    })();

    return [
      {
        facility: `${recipientCode} (Recipient)`,
        beforeDays: Number(recipientBeforeDays.toFixed(1)),
        afterDays: recipientAfterDays,
      },
      ...(selectedCandidate
        ? [
            {
              facility: `${selectedCandidate.donorFacility.code} (Donor)`,
              beforeDays: Number(donorBeforeDays.toFixed(1)),
              afterDays: donorAfterDays,
            },
          ]
        : []),
    ];
  }, [
    recipientCode,
    recipientContext,
    selectedCandidate,
    selectedCandidateDetails,
    proposedQuantity,
  ]);

  const etaData = React.useMemo(
    () =>
      allCandidates.map((c) => ({
        donor: c.donorFacility.code,
        prepHandling:
          c.transport.preparationMinutes +
          c.transport.handlingMinutes +
          c.transport.receivingMinutes,
        travel: c.transport.travelMinutes,
        totalEta: c.transport.totalEtaMinutes ?? 0,
        feasible: c.feasible,
        feasibility: c.transport.feasibility,
        margin: c.transport.deadlineMarginMinutes,
      })),
    [allCandidates],
  );

  const deadlineMinutesFromAsOf = React.useMemo(() => {
    const first = allCandidates[0];
    if (!first || first.transport.totalEtaMinutes === null) return null;
    if (first.transport.deadlineMarginMinutes === null) return null;
    return first.transport.totalEtaMinutes + first.transport.deadlineMarginMinutes;
  }, [allCandidates]);

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {/* 1. Before / After Days of Cover */}
      <Card>
        <CardHeader className="flex-wrap gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle>Days of Cover: Before vs. After ({proposedQuantity} {unitOfMeasure})</CardTitle>
              <ProvenanceBadge provenance="ESTIMATED" compact />
            </div>
            <CardDescription>
              Projected days of supply impact for recipient and selected donor.
            </CardDescription>
          </div>
          <CardAction>
            <ChartViewToggle
              viewAsTable={coverAsTable}
              onToggle={() => setCoverAsTable((prev) => !prev)}
              title="Before and After Days of Cover"
            />
          </CardAction>
        </CardHeader>
        <CardContent className="p-4">
          {coverAsTable ? (
            <div className="overflow-x-auto rounded border border-[#E2E8F0]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F1F5F9] text-[11px] uppercase tracking-[0.04em] text-[#475569]">
                  <tr>
                    <th className="px-3 py-2">Facility</th>
                    <th className="px-3 py-2 text-right">Before (days)</th>
                    <th className="px-3 py-2 text-right">After (days)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {coverData.map((row) => (
                    <tr key={row.facility}>
                      <td className="px-3 py-2 font-medium text-[#0F172A]">
                        {row.facility}
                      </td>
                      <td className="mb-tabular px-3 py-2 text-right">
                        {row.beforeDays}d
                      </td>
                      <td className="mb-tabular px-3 py-2 text-right font-semibold">
                        {row.afterDays}d
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : !mounted ? (
            <ChartSkeleton heightClass="h-52" />
          ) : (
            <div
              className="h-52 w-full min-w-0"
              role="img"
              aria-label="Grouped bar chart comparing before and after days of supply for recipient and donor"
            >
              <ResponsiveContainer width="100%" height={208} minWidth={0}>
                <BarChart data={coverData} margin={{ top: 10, right: 16, left: 0, bottom: 4 }}>
                  <CartesianGrid stroke="#E2E8F0" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="facility" tick={{ fontSize: 11, fill: "#475569" }} />
                  <YAxis tick={{ fontSize: 11, fill: "#475569" }} unit="d" />
                  <Tooltip
                    formatter={(val) => [`${val} days`, undefined]}
                    contentStyle={{
                      borderRadius: "8px",
                      borderColor: "#E2E8F0",
                      fontSize: "12px",
                    }}
                  />
                  <Bar
                    dataKey="beforeDays"
                    name="Before Transfer"
                    fill="#94A3B8"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="afterDays"
                    name="After Transfer (Est.)"
                    fill="#1E40AF"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 2. Candidate ETA vs. Deadline */}
      <Card>
        <CardHeader className="flex-wrap gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle>ETA vs. Delivery Deadline Comparison</CardTitle>
              <ProvenanceBadge provenance="SIMULATED" compact />
            </div>
            <CardDescription>
              Prep + handling + road transit minutes compared against hard delivery deadline.
            </CardDescription>
          </div>
          <CardAction>
            <ChartViewToggle
              viewAsTable={etaAsTable}
              onToggle={() => setEtaAsTable((prev) => !prev)}
              title="ETA vs Deadline"
            />
          </CardAction>
        </CardHeader>
        <CardContent className="p-4">
          {etaAsTable ? (
            <div className="overflow-x-auto rounded border border-[#E2E8F0]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F1F5F9] text-[11px] uppercase tracking-[0.04em] text-[#475569]">
                  <tr>
                    <th className="px-3 py-2">Donor</th>
                    <th className="px-3 py-2 text-right">Ops Buffer</th>
                    <th className="px-3 py-2 text-right">Road Travel</th>
                    <th className="px-3 py-2 text-right">Total ETA</th>
                    <th className="px-3 py-2 text-right">Margin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {etaData.map((row) => (
                    <tr key={row.donor}>
                      <td className="mb-mono px-3 py-2 font-semibold text-[#0F172A]">
                        {row.donor}
                      </td>
                      <td className="mb-tabular px-3 py-2 text-right">
                        {row.prepHandling}m
                      </td>
                      <td className="mb-tabular px-3 py-2 text-right">
                        {row.travel}m
                      </td>
                      <td className="mb-tabular px-3 py-2 text-right font-semibold">
                        {row.totalEta}m
                      </td>
                      <td className="mb-tabular px-3 py-2 text-right">
                        {row.margin !== null
                          ? `${row.margin >= 0 ? "+" : ""}${row.margin}m`
                          : "Unknown"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : !mounted ? (
            <ChartSkeleton heightClass="h-52" />
          ) : (
            <div
              className="h-52 w-full min-w-0"
              role="img"
              aria-label="Bar chart comparing candidate donor ETAs against the delivery deadline"
            >
              <ResponsiveContainer width="100%" height={208} minWidth={0}>
                <BarChart data={etaData} margin={{ top: 10, right: 16, left: 0, bottom: 4 }}>
                  <CartesianGrid stroke="#E2E8F0" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="donor" tick={{ fontSize: 11, fill: "#475569" }} />
                  <YAxis tick={{ fontSize: 11, fill: "#475569" }} unit="m" />
                  <Tooltip
                    formatter={(val) => [`${val} min`, undefined]}
                    contentStyle={{
                      borderRadius: "8px",
                      borderColor: "#E2E8F0",
                      fontSize: "12px",
                    }}
                  />
                  {deadlineMinutesFromAsOf !== null &&
                  deadlineMinutesFromAsOf <= Math.max(...etaData.map((d) => d.totalEta)) * 1.4 ? (
                    <ReferenceLine
                      y={deadlineMinutesFromAsOf}
                      stroke="#DC2626"
                      strokeDasharray="4 4"
                      label={{
                        value: "Deadline",
                        fill: "#991B1B",
                        fontSize: 11,
                        position: "insideTopLeft",
                      }}
                    />
                  ) : null}
                  <Bar
                    dataKey="prepHandling"
                    stackId="eta"
                    name="Prep / Handling / Recv"
                    fill="#64748B"
                  />
                  <Bar
                    dataKey="travel"
                    stackId="eta"
                    name="Road Transit"
                    radius={[4, 4, 0, 0]}
                  >
                    {etaData.map((entry) => (
                      <Cell
                        key={entry.donor}
                        fill={
                          entry.feasibility === "LATE"
                            ? "#DC2626"
                            : entry.feasible
                              ? "#0D9488"
                              : "#D97706"
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
