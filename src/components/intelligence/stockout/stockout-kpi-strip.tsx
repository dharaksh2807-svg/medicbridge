"use client";

import * as React from "react";
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Clock,
  HelpCircle,
  ShieldAlert,
  ShieldMinus,
  TrendingDown,
} from "lucide-react";
import { KpiStatCard } from "@/components/shared/card";
import { cn } from "@/components/shared/utils";
import type { StockoutSummaryCounts } from "./api-client";
import type { StockoutConditionStatus, StockoutRiskLevel } from "./types";

export interface StockoutKpiStripProps {
  counts: StockoutSummaryCounts;
  activePriority: StockoutRiskLevel | "ALL";
  activeCondition: StockoutConditionStatus | "ALL";
  horizonDays: number;
  onSelectPriority: (priority: StockoutRiskLevel | "ALL") => void;
  onSelectCondition: (condition: StockoutConditionStatus | "ALL") => void;
}

export function StockoutKpiStrip({
  counts,
  activePriority,
  activeCondition,
  horizonDays,
  onSelectPriority,
  onSelectCondition,
}: StockoutKpiStripProps) {
  const riskCards: Array<{
    key: StockoutRiskLevel;
    label: string;
    value: number;
    statusLabel: string;
    tone: "critical" | "warning" | "caution" | "healthy";
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      key: "CRITICAL",
      label: "Critical Risk",
      value: counts.critical,
      statusLabel: "Immediate action (0–3d)",
      tone: "critical",
      icon: ShieldAlert,
    },
    {
      key: "HIGH",
      label: "High Risk",
      value: counts.high,
      statusLabel: "Short horizon (4–7d)",
      tone: "warning",
      icon: AlertTriangle,
    },
    {
      key: "MODERATE",
      label: "Moderate Risk",
      value: counts.moderate,
      statusLabel: "Safety-floor watch",
      tone: "caution",
      icon: Clock,
    },
    {
      key: "LOW",
      label: "Low Risk",
      value: counts.low,
      statusLabel: `Healthy / review (${horizonDays}d)`,
      tone: "healthy",
      icon: CheckCircle2,
    },
  ];

  const conditionPills: Array<{
    key: StockoutConditionStatus;
    label: string;
    count: number;
    description: string;
    icon: React.ComponentType<{ className?: string }>;
    activeStyle: string;
    idleStyle: string;
  }> = [
    {
      key: "ACTUAL_STOCKOUT",
      label: "Actual Stockout",
      count: counts.actualStockout,
      description: "0 usable units on hand now",
      icon: AlertOctagon,
      activeStyle: "border-[#991B1B] bg-[#FEF2F2] text-[#991B1B] ring-2 ring-[#991B1B]/20",
      idleStyle: "border-[#FECACA] bg-white text-[#991B1B] hover:bg-[#FEF2F2]/60",
    },
    {
      key: "PREDICTED_STOCKOUT",
      label: "Predicted Stockout",
      count: counts.predictedStockout,
      description: "Projected to deplete to 0",
      icon: TrendingDown,
      activeStyle: "border-[#9A3412] bg-[#FFF7ED] text-[#9A3412] ring-2 ring-[#9A3412]/20",
      idleStyle: "border-[#FED7AA] bg-white text-[#9A3412] hover:bg-[#FFF7ED]/60",
    },
    {
      key: "SAFETY_STOCK_BREACH",
      label: "Safety-Stock Breach",
      count: counts.safetyStockBreach,
      description: "Below safety threshold without 0-stockout",
      icon: ShieldMinus,
      activeStyle: "border-[#854D0E] bg-[#FEFCE8] text-[#854D0E] ring-2 ring-[#854D0E]/20",
      idleStyle: "border-[#FEF08A] bg-white text-[#854D0E] hover:bg-[#FEFCE8]/60",
    },
    {
      key: "INSUFFICIENT_DATA",
      label: "Insufficient Forecasting Data",
      count: counts.insufficientData,
      description: "Forecast suppressed — sparse history",
      icon: HelpCircle,
      activeStyle: "border-[#334155] bg-[#F1F5F9] text-[#0F172A] ring-2 ring-[#475569]/20",
      idleStyle: "border-dashed border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#F8FAFC]",
    },
  ];

  return (
    <section aria-label="Stockout risk summary" className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {riskCards.map((card) => {
          const isSelected = activePriority === card.key;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() =>
                onSelectPriority(isSelected ? "ALL" : card.key)
              }
              aria-pressed={isSelected}
              className="text-left rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2"
            >
              <KpiStatCard
                label={card.label}
                value={card.value}
                unit={card.value === 1 ? "item" : "items"}
                tone={card.tone}
                statusLabel={card.statusLabel}
                provenance="ESTIMATED"
                icon={card.icon}
                className={cn(
                  "cursor-pointer transition-shadow",
                  isSelected && "ring-2 ring-[#0F766E] border-[#0F766E]",
                )}
              />
            </button>
          );
        })}
      </div>

      {/* Distinct operational classification bar */}
      <div className="rounded-lg border border-[#E2E8F0] bg-white p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]">
            Prediction State Distinction (Click to Filter)
          </p>
          {activeCondition !== "ALL" ? (
            <button
              type="button"
              onClick={() => onSelectCondition("ALL")}
              className="text-xs font-medium text-[#0F766E] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] rounded px-1"
            >
              Show all states
            </button>
          ) : (
            <span className="text-xs text-[#64748B]">
              Safety-stock breach and actual stockout are tracked independently from predicted stockouts
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
          {conditionPills.map((item) => {
            const Icon = item.icon;
            const isActive = activeCondition === item.key;
            return (
              <button
                key={item.key}
                type="button"
                aria-pressed={isActive}
                onClick={() =>
                  onSelectCondition(isActive ? "ALL" : item.key)
                }
                className={cn(
                  "flex items-start gap-2.5 rounded-md border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]",
                  isActive ? item.activeStyle : item.idleStyle,
                )}
              >
                <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-semibold">
                      {item.label}
                    </span>
                    <span className="mb-tabular rounded-[5px] bg-white/90 px-1.5 py-0.5 text-[11px] font-bold border border-current/15">
                      {item.count}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] leading-4 text-[#475569]">
                    {item.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
