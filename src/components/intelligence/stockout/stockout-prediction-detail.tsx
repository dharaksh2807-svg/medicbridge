"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertOctagon,
  ArrowRight,
  Ban,
  Building2,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  HelpCircle,
  Package,
  ShieldMinus,
  ShoppingCart,
  TrendingDown,
  Truck,
} from "lucide-react";
import {
  AiAdvisoryCard,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/shared/card";
import { Button } from "@/components/shared/button";
import { ErrorBanner } from "@/components/shared/error-state";
import {
  ColdChainBadge,
  CriticalityBadge,
  DataQualityBadge,
  ProvenanceBadge,
  StatusBadge,
} from "@/components/shared/status-badge";
import { DetailDrawerSkeleton } from "@/components/shared/skeletons";
import { cn } from "@/components/shared/utils";
import {
  formatRelativeDaysFromAsOf,
  formatUtcDate,
  formatUtcDateTime,
} from "./api-client";
import { ConditionStatusBadge, RiskLevelBadge } from "./stockout-badges";
import {
  ForecastDemandChart,
  HistoricalConsumptionChart,
  ProjectedInventoryChart,
} from "./stockout-charts";
import type { ForecastMethod, StockoutDetailPayload } from "./types";

export interface StockoutPredictionDetailProps {
  detail: StockoutDetailPayload | null;
  isLoading?: boolean;
  horizonDays: number;
  idPrefix?: string;
}

function getConditionCallout(
  detail: StockoutDetailPayload,
  horizonDays: number,
): {
  tone: "critical" | "warning" | "caution" | "ai";
  title: string;
  message: string;
} {
  const unit = detail.medicine.unitOfMeasure.toLowerCase();
  switch (detail.conditionStatus) {
    case "ACTUAL_STOCKOUT":
      return {
        tone: "critical",
        title: "Actual Stockout — Zero Usable Inventory Available Now",
        message: `${detail.facility.code} currently holds 0 usable ${unit}s of ${detail.medicine.displayName}${
          detail.inventory.quarantinedQuantity > 0 || detail.inventory.expiredQuantity > 0
            ? ` (${detail.inventory.quarantinedQuantity} quarantined, ${detail.inventory.expiredQuantity} expired units are excluded from usable stock)`
            : ""
        }. This is a recorded stockout at the calculation's as-of time.`,
      };
    case "PREDICTED_STOCKOUT":
      return {
        tone: "warning",
        title: `Predicted Stockout on ${formatUtcDate(detail.forecast.projectedStockoutAt)}`,
        message: `The batch-aware projection reaches stockout in ${(detail.projectedDaysUntilStockout ?? detail.forecast.daysOfSupply)?.toFixed(1) ?? "—"} days at estimated demand ${detail.averageDailyUsageDisplay?.toFixed(1) ?? "—"} ${unit}s/day. Current usable stock is ${detail.inventory.usableAvailableQuantity}. Safety-stock floor (${detail.safetyStockQuantity}) ${
          detail.forecast.safetyStockBreachAt === detail.asOf
            ? "is already breached"
            : `breaches on ${formatUtcDate(detail.forecast.safetyStockBreachAt)}`
        }.`,
      };
    case "SAFETY_STOCK_BREACH":
      return {
        tone: "caution",
        title: `Safety-Stock Breach (${formatUtcDate(detail.forecast.safetyStockBreachAt)}) Without Horizon Stockout`,
        message: `Projected stock dips below the ${detail.safetyStockQuantity}-${unit} safety threshold, ${
          detail.confirmedInboundTotal > 0
            ? `but confirmed incoming supply (+${detail.confirmedInboundTotal} ${unit}s arriving ${formatUtcDate(detail.nextConfirmedArrivalAt)}) prevents zero stockout inside the ${horizonDays}-day horizon.`
            : `without reaching zero stockout inside the active ${horizonDays}-day horizon.`
        }`,
      };
    case "INSUFFICIENT_DATA":
      return {
        tone: "ai",
        title: "Insufficient Forecasting Data — Stockout Date Suppressed",
        message: `Only ${detail.dataCoverage.observedDays} of ${detail.dataCoverage.totalWindowDays} historical days have recorded consumption. MediBridge refuses to fill missing days with zero or fabricate a predicted stockout date.`,
      };
    case "HEALTHY":
      return {
        tone: "caution",
        title: `Within Policy Coverage (${detail.forecast.daysOfSupply?.toFixed(1) ?? "—"} Days Remaining)`,
        message: `Usable stock (${detail.inventory.usableAvailableQuantity} ${unit}s) stays above the ${detail.safetyStockQuantity}-${unit} safety-stock threshold across the active ${horizonDays}-day horizon.`,
      };
  }
}

export function StockoutPredictionDetail({
  detail,
  isLoading = false,
  horizonDays,
  idPrefix = "inline",
}: StockoutPredictionDetailProps) {
  const [methodSelection, setMethodSelection] = React.useState<{
    detailId: string;
    method: ForecastMethod;
  } | null>(null);
  const [compareMethods, setCompareMethods] = React.useState(false);

  const selectedMethod: ForecastMethod =
    detail && methodSelection?.detailId === detail.id
      ? methodSelection.method
      : (detail?.forecast.method ?? "ROLLING_AVERAGE");

  if (isLoading) {
    return (
      <Card>
        <DetailDrawerSkeleton />
      </Card>
    );
  }

  if (!detail) {
    return (
      <Card>
        <CardContent className="py-12 text-center">
          <Package className="mx-auto size-8 text-[#64748B]" aria-hidden="true" />
          <p className="mt-3 text-sm font-semibold text-[#0F172A]">
            Select a row from the stockout-risk table
          </p>
          <p className="mt-1 text-xs text-[#475569]">
            Click any medicine-facility entry above to inspect historical consumption,
            deterministic forecast curves, safety-stock thresholds, confirmed incoming
            supply, and data-quality assumptions.
          </p>
        </CardContent>
      </Card>
    );
  }

  const activeVariant = detail.methodVariants[selectedMethod];
  const isColdChain = detail.medicine.storageRequirements.some((r) =>
    r.toUpperCase().includes("COLD"),
  );
  const callout = getConditionCallout(detail, horizonDays);
  const unit = detail.medicine.unitOfMeasure;
  const safetyDelta =
    detail.inventory.usableAvailableQuantity - detail.safetyStockQuantity;

  const displayedAdu =
    detail.conditionStatus === "INSUFFICIENT_DATA"
      ? null
      : activeVariant.averageDailyUsage;
  const displayedDays =
    detail.conditionStatus === "INSUFFICIENT_DATA"
      ? null
      : activeVariant.daysOfSupply;
  const displayedStockoutAt =
    detail.conditionStatus === "INSUFFICIENT_DATA"
      ? null
      : activeVariant.projectedStockoutAt;
  const displayedBreachAt =
    detail.conditionStatus === "INSUFFICIENT_DATA"
      ? null
      : activeVariant.safetyStockBreachAt;

  return (
    <div className="space-y-5" data-testid={`${idPrefix}-prediction-detail`}>
      {/* Header Summary Card */}
      <Card>
        <CardHeader className="flex-col gap-4 sm:flex-row sm:items-start">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="mb-mono rounded bg-[#F1F5F9] px-2 py-0.5 text-xs font-semibold text-[#1E40AF]">
                {detail.facility.code}
              </span>
              <span className="mb-mono text-xs font-medium text-[#475569]">
                {detail.medicine.canonicalCode}
              </span>
              <RiskLevelBadge level={detail.riskLevel} />
              <ConditionStatusBadge status={detail.conditionStatus} />
              <DataQualityBadge quality={detail.forecast.dataQuality} />
              <ProvenanceBadge provenance={detail.provenance} />
            </div>

            <div>
              <h2 className="text-[18px] leading-[26px] font-semibold text-[#0F172A]">
                {detail.medicine.displayName}
              </h2>
              <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#475569]">
                <span className="inline-flex items-center gap-1 font-medium text-[#0F172A]">
                  <Building2 className="size-3.5 text-[#1E40AF]" aria-hidden="true" />
                  {detail.facility.name}
                </span>
                <span>·</span>
                <span>
                  {detail.medicine.strength} {detail.medicine.dosageForm}
                </span>
                <span>·</span>
                <span>{detail.medicine.category}</span>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <CriticalityBadge criticality={detail.effectiveCriticality ?? detail.medicine.criticality} compact />
              {isColdChain ? (
                <ColdChainBadge requirement="COLD_CHAIN" compact />
              ) : null}
              <span className="mb-mono text-[11px] text-[#64748B]">
                As of: {formatUtcDateTime(detail.asOf)}
              </span>
            </div>
          </div>

          {/* Method switcher + Cross-module links */}
          <div className="flex shrink-0 flex-col items-start gap-2 sm:items-end">
            <div
              role="group"
              aria-label="Forecast method view"
              className="inline-flex rounded-md border border-[#CBD5E1] bg-[#F8FAFC] p-0.5"
            >
              {(["ROLLING_AVERAGE", "EXPONENTIAL_SMOOTHING"] as const).map(
                (methodKey) => {
                  const active = selectedMethod === methodKey;
                  return (
                    <button
                      key={methodKey}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        setMethodSelection({
                          detailId: detail.id,
                          method: methodKey,
                        })
                      }
                      className={cn(
                        "rounded px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]",
                        active
                          ? "bg-[#1E40AF] text-white"
                          : "text-[#475569] hover:text-[#0F172A]",
                      )}
                    >
                      {methodKey === "ROLLING_AVERAGE"
                        ? "Rolling Avg"
                        : "Exp. Smoothing"}
                    </button>
                  );
                },
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button variant="default" size="xs" asChild>
                <Link
                  href={`/redistribution?recipientFacilityId=${detail.facility.id}&medicineId=${detail.medicine.id}`}
                >
                  <span>Find Donors</span>
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
              </Button>
              <Button variant="outline" size="xs" asChild>
                <Link
                  href={`/procurement?facilityId=${detail.facility.id}&medicineId=${detail.medicine.id}`}
                >
                  <ShoppingCart className="size-3.5" aria-hidden="true" />
                  <span>Procurement</span>
                </Link>
              </Button>
              <Button variant="outline" size="xs" asChild>
                <Link href={`/facilities/${detail.facility.id}`}>
                  <span>Facility</span>
                </Link>
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-5">
          {/* Explicit Condition Distinction Callout */}
          {detail.conditionStatus === "HEALTHY" ? (
            <div className="flex items-start gap-3 rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-3">
              <CheckCircle2
                className="mt-0.5 size-5 shrink-0 text-[#166534]"
                aria-hidden="true"
              />
              <div>
                <p className="text-sm font-semibold text-[#166534]">
                  {callout.title}
                </p>
                <p className="mt-0.5 text-[13px] text-[#334155]">
                  {callout.message}
                </p>
              </div>
            </div>
          ) : (
            <ErrorBanner
              tone={callout.tone}
              title={callout.title}
              message={callout.message}
            />
          )}

          {/* 6 Core Metric Tiles */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {/* 1. Usable On-Hand + Bucket Disaggregation */}
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]">
                  Usable Available Stock
                </span>
                <StatusBadge
                  tone={
                    detail.inventory.usableAvailableQuantity === 0
                      ? "critical"
                      : "healthy"
                  }
                  label={
                    detail.inventory.usableAvailableQuantity === 0
                      ? "0 Usable"
                      : "VERIFIED"
                  }
                  compact
                />
              </div>
              <p className="mt-2 mb-tabular text-2xl font-bold text-[#0F172A]">
                {detail.inventory.usableAvailableQuantity}{" "}
                <span className="text-xs font-medium text-[#64748B]">{unit}</span>
              </p>
              <p className="mt-1.5 mb-tabular text-[11px] text-[#475569]">
                Physical: <strong>{detail.inventory.physicalQuantity}</strong> ·
                Reserved: <strong>{detail.inventory.reservedQuantity}</strong> ·
                Quarantined: <strong>{detail.inventory.quarantinedQuantity}</strong> ·
                Expired: <strong>{detail.inventory.expiredQuantity}</strong>
              </p>
            </div>

            {/* 2. Safety-Stock Threshold & Breach */}
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]">
                  Safety-Stock Threshold
                </span>
                <ShieldMinus className="size-4 text-[#854D0E]" aria-hidden="true" />
              </div>
              <p className="mt-2 mb-tabular text-2xl font-bold text-[#0F172A]">
                {detail.safetyStockQuantity}{" "}
                <span className="text-xs font-medium text-[#64748B]">{unit}</span>
              </p>
              <p
                className={cn(
                  "mt-1.5 mb-tabular text-[11px] font-medium",
                  safetyDelta < 0 ? "text-[#991B1B]" : "text-[#475569]",
                )}
              >
                {safetyDelta < 0
                  ? `${Math.abs(safetyDelta)} below threshold`
                  : `+${safetyDelta} above threshold`}{" "}
                · Breach:{" "}
                {displayedBreachAt
                  ? formatUtcDate(displayedBreachAt)
                  : detail.conditionStatus === "INSUFFICIENT_DATA"
                    ? "Unknown"
                    : "None in window"}
              </p>
            </div>

            {/* 3. Confirmed Incoming Supply */}
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]">
                  Confirmed Incoming Supply
                </span>
                <Truck className="size-4 text-[#075985]" aria-hidden="true" />
              </div>
              <p className="mt-2 mb-tabular text-2xl font-bold text-[#075985]">
                +{detail.confirmedInboundTotal}{" "}
                <span className="text-xs font-medium text-[#64748B]">{unit}</span>
              </p>
              <p className="mt-1.5 text-[11px] text-[#475569]">
                {detail.confirmedInboundSupply.length > 0
                  ? `${detail.confirmedInboundSupply.length} confirmed · Next arrival ${formatUtcDate(detail.nextConfirmedArrivalAt)}`
                  : detail.unconfirmedSupply.length > 0
                    ? `${detail.unconfirmedSupply.length} unconfirmed draft/proposed excluded`
                    : "No confirmed inbound POs or transfers"}
              </p>
            </div>

            {/* 4. Average Daily Consumption */}
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]">
                  Avg Daily Consumption
                </span>
                <TrendingDown className="size-4 text-[#0D9488]" aria-hidden="true" />
              </div>
              <p className="mt-2 mb-tabular text-2xl font-bold text-[#0F172A]">
                {displayedAdu !== null ? displayedAdu.toFixed(1) : "Unavailable"}{" "}
                {displayedAdu !== null ? (
                  <span className="text-xs font-medium text-[#64748B]">
                    {unit}/day
                  </span>
                ) : null}
              </p>
              <p className="mt-1.5 text-[11px] text-[#475569]">
                {activeVariant.label}
              </p>
            </div>

            {/* 5. Days of Stock Remaining */}
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]">
                  Days of Stock Remaining
                </span>
                <CalendarClock className="size-4 text-[#1E40AF]" aria-hidden="true" />
              </div>
              <p
                className={cn(
                  "mt-2 mb-tabular text-2xl font-bold",
                  detail.conditionStatus === "ACTUAL_STOCKOUT" ||
                    (displayedDays !== null && displayedDays <= 3)
                    ? "text-[#991B1B]"
                    : displayedDays !== null && displayedDays <= 7
                      ? "text-[#9A3412]"
                      : "text-[#0F172A]",
                )}
              >
                {detail.conditionStatus === "ACTUAL_STOCKOUT"
                  ? "0.0 days"
                  : displayedDays !== null
                    ? `${displayedDays.toFixed(1)} days`
                    : "Unknown"}
              </p>
              <p className="mt-1.5 text-[11px] text-[#475569]">
                {detail.conditionStatus === "ACTUAL_STOCKOUT"
                  ? "Depleted prior to as-of snapshot"
                  : detail.conditionStatus === "INSUFFICIENT_DATA"
                    ? "Cannot compute without valid ADU"
                    : detail.confirmedInboundTotal > 0
                      ? "On-hand cover prior to confirmed arrival"
                      : "Projected on-hand runway"}
              </p>
            </div>

            {/* 6. Predicted Stockout Date & Deadline */}
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]">
                  Predicted Stockout Date
                </span>
                {detail.conditionStatus === "ACTUAL_STOCKOUT" ? (
                  <AlertOctagon className="size-4 text-[#991B1B]" aria-hidden="true" />
                ) : (
                  <HelpCircle className="size-4 text-[#475569]" aria-hidden="true" />
                )}
              </div>
              <p
                className={cn(
                  "mt-2 mb-tabular text-xl font-bold",
                  detail.conditionStatus === "ACTUAL_STOCKOUT"
                    ? "text-[#991B1B]"
                    : "text-[#0F172A]",
                )}
              >
                {detail.conditionStatus === "ACTUAL_STOCKOUT"
                  ? "Already Stocked Out"
                  : displayedStockoutAt
                    ? formatUtcDate(displayedStockoutAt)
                    : "Not Predicted"}
              </p>
              <p className="mt-1.5 text-[11px] text-[#475569]">
                {detail.deliveryDeadlineAt
                  ? `Hard deadline: ${formatUtcDateTime(detail.deliveryDeadlineAt)}`
                  : displayedStockoutAt
                    ? formatRelativeDaysFromAsOf(displayedStockoutAt, detail.asOf) ??
                      "UTC date"
                    : detail.conditionStatus === "INSUFFICIENT_DATA"
                      ? "Suppressed due to sparse history"
                      : "No zero depletion in horizon"}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Primary Chart: Projected Inventory + Safety-Stock Threshold + Confirmed Supply */}
      <ProjectedInventoryChart
        detail={detail}
        horizonDays={horizonDays}
        idPrefix={idPrefix}
      />

      {/* Secondary Charts: Historical Consumption & Demand Forecast */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <HistoricalConsumptionChart
          points={detail.historicalConsumption}
          unitOfMeasure={unit}
          observedDays={detail.dataCoverage.observedDays}
          totalWindowDays={detail.dataCoverage.totalWindowDays}
        />

        <ForecastDemandChart
          detail={detail}
          activeMethod={selectedMethod}
          horizonDays={horizonDays}
          compareMethods={compareMethods}
          onToggleCompare={() => setCompareMethods((prev) => !prev)}
        />
      </div>

      {/* Confirmed Incoming Supply + Forecast Assumptions & Data Quality */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        {/* Confirmed Incoming Supply Panel */}
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Confirmed Incoming Supply Schedule</CardTitle>
              <CardDescription>
                Only APPROVED/ORDERED purchase orders and RESERVED/IN_TRANSIT transfers
                enter projections (never added to physical on-hand)
              </CardDescription>
            </div>
            <ProvenanceBadge provenance={detail.provenance} compact />
          </CardHeader>
          <CardContent className="space-y-4">
            {detail.confirmedInboundSupply.length === 0 ? (
              <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-4 text-xs text-[#475569]">
                No confirmed incoming transfers or purchase orders scheduled for{" "}
                <strong>{detail.facility.code}</strong> /{" "}
                <strong>{detail.medicine.canonicalCode}</strong>.
              </div>
            ) : (
              <ul className="space-y-2.5">
                {detail.confirmedInboundSupply.map((inbound) => (
                  <li
                    key={inbound.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#BBF7D0] bg-[#F0FDF4]/60 px-3.5 py-2.5 text-xs"
                  >
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="mb-mono font-semibold text-[#0F172A]">
                          {inbound.referenceCode}
                        </span>
                        <StatusBadge
                          tone="healthy"
                          label={inbound.status}
                          compact
                        />
                      </div>
                      <p className="text-[#475569]">{inbound.originLabel}</p>
                    </div>
                    <div className="text-right">
                      <p className="mb-tabular text-sm font-bold text-[#166534]">
                        +{inbound.quantityRemaining} {unit}
                      </p>
                      <p className="text-[11px] text-[#475569]">
                        ETA: {formatUtcDate(inbound.expectedArrivalAt)}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {detail.unconfirmedSupply.length > 0 ? (
              <div className="space-y-2 border-t border-[#E2E8F0] pt-3">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-[#9A3412]">
                  <Ban className="size-3.5" aria-hidden="true" />
                  Excluded Unconfirmed Supply (Not Counted in Projection)
                </p>
                <ul className="space-y-2">
                  {detail.unconfirmedSupply.map((excluded) => (
                    <li
                      key={excluded.id}
                      className="rounded-md border border-dashed border-[#FED7AA] bg-[#FFF7ED]/70 px-3 py-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="mb-mono font-semibold text-[#9A3412]">
                          {excluded.referenceCode} ({excluded.status})
                        </span>
                        <span className="mb-tabular font-semibold text-[#9A3412]">
                          {excluded.quantity} {unit} (excluded)
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#475569]">
                        {excluded.note}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </CardContent>
        </Card>

        {/* Forecast Assumptions & Data-Quality Indicator Panel */}
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Forecast Assumptions &amp; Data Quality</CardTitle>
              <CardDescription>
                Deterministic inputs, coverage quality, and structured reason codes
              </CardDescription>
            </div>
            <DataQualityBadge quality={detail.forecast.dataQuality} />
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs">
              <div>
                <p className="text-[11px] text-[#64748B]">Method &amp; Window</p>
                <p className="mt-0.5 font-semibold text-[#0F172A]">
                  {activeVariant.label}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#64748B]">Observation Coverage</p>
                <p className="mt-0.5 mb-tabular font-semibold text-[#0F172A]">
                  {detail.dataCoverage.observedDays} /{" "}
                  {detail.dataCoverage.totalWindowDays} days (
                  {detail.dataCoverage.missingDays} gaps)
                </p>
              </div>
              <div className="col-span-2">
                <p className="text-[11px] text-[#64748B]">Coverage Policy</p>
                <p className="mt-0.5 text-[#334155]">{detail.dataCoverage.summary}</p>
              </div>
            </div>

            <div>
              <h4 className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]">
                <ClipboardList className="size-3.5" aria-hidden="true" />
                Forecast Assumptions
              </h4>
              <ul className="space-y-1.5 text-xs text-[#334155]">
                {[
                  ...detail.forecast.assumptions,
                  ...activeVariant.assumptions.filter(
                    (a) => !detail.forecast.assumptions.includes(a),
                  ),
                ].map((assumption, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-[#2563EB]" />
                    <span>{assumption}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]">
                Structured Reason Codes
              </p>
              <div className="flex flex-wrap gap-1.5">
                {detail.forecast.reasonCodes.map((code) => (
                  <span
                    key={code}
                    className="mb-mono rounded border border-[#CBD5E1] bg-[#F1F5F9] px-2 py-0.5 text-[11px] font-medium text-[#334155]"
                  >
                    {code}
                  </span>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Advisory Read-Only AI Explanation Card */}
      <AiAdvisoryCard
        title="Grounded Operational Summary"
        subtitle="Deterministic template narrative referencing backend/fixture metrics"
      >
        <p>{detail.aiAdvisoryNarrative}</p>
      </AiAdvisoryCard>
    </div>
  );
}
