"use client";

import * as React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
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
import { ChartSkeleton } from "@/components/shared/skeletons";
import { ProvenanceBadge } from "@/components/shared/status-badge";
import { formatMinorCurrency } from "@/components/shared/utils";
import type { ProcurementRecommendationRecord, SupplierOfferOption } from "./types";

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

export function ProcurementSupplyChart({
  record,
  selectedQuantity,
}: {
  record: ProcurementRecommendationRecord;
  selectedQuantity: number;
}) {
  const mounted = useHasMounted();
  const [asTable, setAsTable] = React.useState(false);

  const rec = record.recommendation;
  const rows = React.useMemo(
    () => [
      {
        metric: "Usable Stock",
        units: rec.usableAvailableQuantity,
        classification: "Counted Supply",
        color: "#1E40AF",
      },
      {
        metric: "Confirmed Orders",
        units: record.confirmedIncomingOrdersQuantity,
        classification: "Counted Supply",
        color: "#0D9488",
      },
      {
        metric: "Approved Transfers",
        units: record.approvedIncomingTransfersQuantity,
        classification: "Counted Supply",
        color: "#0284C7",
      },
      {
        metric: "Unapproved Transfers (Excluded)",
        units: record.unapprovedTransfersQuantity,
        classification: "Excluded (0 counted)",
        color: "#94A3B8",
      },
      {
        metric: "Lead-Time Demand",
        units: rec.projectedDemandDuringLeadTime,
        classification: "Demand Requirement",
        color: "#D97706",
      },
      {
        metric: "Safety Stock Floor",
        units: rec.safetyStockQuantity,
        classification: "Policy Buffer",
        color: "#DC2626",
      },
      {
        metric: "Proposed Order",
        units: selectedQuantity,
        classification: "Replenishment Order",
        color: "#2563EB",
      },
    ],
    [
      rec.usableAvailableQuantity,
      rec.projectedDemandDuringLeadTime,
      rec.safetyStockQuantity,
      record.confirmedIncomingOrdersQuantity,
      record.approvedIncomingTransfersQuantity,
      record.unapprovedTransfersQuantity,
      selectedQuantity,
    ],
  );

  return (
    <Card>
      <CardHeader className="flex-wrap gap-2 py-3.5">
        <div>
          <CardTitle className="text-sm">
            Supply Position & Replenishment Sizing
          </CardTitle>
          <CardDescription className="text-xs">
            Counted supply vs. demand & safety stock ({record.medicine.unitOfMeasure}s). Unapproved transfers are excluded.
          </CardDescription>
        </div>
        <CardAction>
          <ProvenanceBadge provenance="ESTIMATED" compact />
          <ChartViewToggle
            viewAsTable={asTable}
            onToggle={() => setAsTable((v) => !v)}
            title="Supply Position & Replenishment Sizing"
          />
        </CardAction>
      </CardHeader>
      <CardContent className="p-4">
        {asTable ? (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F1F5F9] text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]">
                  <th className="px-3 py-2">Component</th>
                  <th className="px-3 py-2">Classification</th>
                  <th className="px-3 py-2 text-right">
                    Quantity ({record.medicine.unitOfMeasure})
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {rows.map((row) => (
                  <tr key={row.metric}>
                    <td className="px-3 py-2 font-medium text-[#0F172A]">
                      {row.metric}
                    </td>
                    <td className="px-3 py-2 text-[#475569]">{row.classification}</td>
                    <td className="mb-tabular px-3 py-2 text-right font-semibold text-[#0F172A]">
                      {row.units.toLocaleString("en-US")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : !mounted ? (
          <ChartSkeleton heightClass="h-56" />
        ) : (
          <div
            className="h-56 w-full min-w-0"
            role="img"
            aria-label={`Supply position bar chart for ${record.medicine.displayName} at ${record.facility.code}`}
          >
            <ResponsiveContainer width="100%" height={224} minWidth={0}>
              <BarChart
                data={rows}
                margin={{ top: 8, right: 12, left: 0, bottom: 24 }}
              >
                <CartesianGrid
                  stroke="#E2E8F0"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="metric"
                  tick={{ fontSize: 11, fill: "#475569" }}
                  interval={0}
                  angle={-15}
                  textAnchor="end"
                  height={48}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: "#475569" }}
                  allowDecimals={false}
                />
                <Tooltip
                  formatter={(value: unknown, _name, item) => [
                    `${Number(value).toLocaleString("en-US")} ${record.medicine.unitOfMeasure} (${(item?.payload as { classification?: string } | undefined)?.classification ?? ""})`,
                    "Quantity",
                  ]}
                  contentStyle={{
                    borderRadius: "8px",
                    borderColor: "#E2E8F0",
                    fontSize: "12px",
                  }}
                />
                <Bar dataKey="units" radius={[4, 4, 0, 0]} maxBarSize={42}>
                  {rows.map((entry) => (
                    <Cell key={entry.metric} fill={entry.color} />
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

export function SupplierComparisonChart({
  offers,
  selectedSupplierId,
  quantity,
}: {
  offers: SupplierOfferOption[];
  selectedSupplierId: string | null;
  quantity: number;
}) {
  const mounted = useHasMounted();
  const [asTable, setAsTable] = React.useState(false);

  const rows = React.useMemo(
    () =>
      offers.map((offer) => ({
        supplier: offer.supplierCode,
        supplierName: offer.supplierName,
        leadTimeDays: offer.leadTimeDays,
        unitCostMinor: offer.unitCostMinor,
        previewTotalMajor: Number(
          ((offer.unitCostMinor * Math.max(0, quantity)) / 100).toFixed(2),
        ),
        previewTotalMinor: offer.unitCostMinor * Math.max(0, quantity),
        selected: offer.supplierId === selectedSupplierId,
      })),
    [offers, selectedSupplierId, quantity],
  );

  if (offers.length === 0) return null;

  return (
    <Card>
      <CardHeader className="flex-wrap gap-2 py-3.5">
        <div>
          <CardTitle className="text-sm">
            Supplier Lead Time & Cost Comparison
          </CardTitle>
          <CardDescription className="text-xs">
            Synthetic supplier catalog pricing (INR) & configured lead times.
          </CardDescription>
        </div>
        <CardAction>
          <ProvenanceBadge provenance="SIMULATED" compact />
          <ChartViewToggle
            viewAsTable={asTable}
            onToggle={() => setAsTable((v) => !v)}
            title="Supplier Lead Time & Cost Comparison"
          />
        </CardAction>
      </CardHeader>
      <CardContent className="p-4">
        {asTable ? (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F1F5F9] text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]">
                  <th className="px-3 py-2">Supplier</th>
                  <th className="px-3 py-2 text-right">Lead Time</th>
                  <th className="px-3 py-2 text-right">Unit Cost</th>
                  <th className="px-3 py-2 text-right">Preview Subtotal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {rows.map((row) => (
                  <tr
                    key={row.supplier}
                    className={row.selected ? "bg-[#EFF6FF]" : undefined}
                  >
                    <td className="px-3 py-2 font-medium text-[#0F172A]">
                      {row.supplier} · {row.supplierName}
                    </td>
                    <td className="mb-tabular px-3 py-2 text-right">
                      {row.leadTimeDays}d
                    </td>
                    <td className="mb-tabular px-3 py-2 text-right">
                      {formatMinorCurrency(row.unitCostMinor, "INR")}
                    </td>
                    <td className="mb-tabular px-3 py-2 text-right font-semibold">
                      {formatMinorCurrency(row.previewTotalMinor, "INR")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : !mounted ? (
          <ChartSkeleton heightClass="h-44" />
        ) : (
          <div
            className="h-44 w-full min-w-0"
            role="img"
            aria-label="Supplier lead time comparison chart"
          >
            <ResponsiveContainer width="100%" height={176} minWidth={0}>
              <BarChart
                data={rows}
                margin={{ top: 8, right: 12, left: 0, bottom: 8 }}
              >
                <CartesianGrid
                  stroke="#E2E8F0"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="supplier"
                  tick={{ fontSize: 11, fill: "#475569" }}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: "#475569" }}
                  allowDecimals={false}
                />
                <Tooltip
                  formatter={(value: unknown) => [`${value} days`, "Lead Time"]}
                  contentStyle={{
                    borderRadius: "8px",
                    borderColor: "#E2E8F0",
                    fontSize: "12px",
                  }}
                />
                <Bar dataKey="leadTimeDays" radius={[4, 4, 0, 0]} maxBarSize={44}>
                  {rows.map((entry) => (
                    <Cell
                      key={entry.supplier}
                      fill={entry.selected ? "#1E40AF" : "#0D9488"}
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
