"use client";

import * as React from "react";
import { FilterX, Search, X } from "lucide-react";
import type { FacilityDTO, MedicineDTO } from "@/contracts/dto";
import { Button } from "@/components/shared/button";
import type { ForecastHorizonDays } from "@/components/shared/types";
import { cn } from "@/components/shared/utils";
import type {
  StockoutConditionStatus,
  StockoutFiltersState,
  StockoutRiskLevel,
} from "./types";

export interface StockoutFilterBarProps {
  filters: StockoutFiltersState;
  facilities: FacilityDTO[];
  medicines: MedicineDTO[];
  totalMatched: number;
  totalAvailable: number;
  lockSingleFacility?: boolean;
  onChangeFilters: (next: Partial<StockoutFiltersState>) => void;
  onResetFilters: () => void;
}

const HORIZON_OPTIONS: ForecastHorizonDays[] = [7, 14, 30];

export function StockoutFilterBar({
  filters,
  facilities,
  medicines,
  totalMatched,
  totalAvailable,
  lockSingleFacility = false,
  onChangeFilters,
  onResetFilters,
}: StockoutFilterBarProps) {
  const hasLocalOrGlobalFilters =
    Boolean(filters.facilityId) ||
    Boolean(filters.medicineId) ||
    filters.priority !== "ALL" ||
    filters.conditionStatus !== "ALL" ||
    filters.horizon !== 14 ||
    filters.query.trim().length > 0;

  const selectedFacilityObj = filters.facilityId
    ? facilities.find((f) => f.id === filters.facilityId)
    : null;
  const selectedMedicineObj = filters.medicineId
    ? medicines.find((m) => m.id === filters.medicineId)
    : null;

  return (
    <section
      aria-label="Stockout intelligence filters"
      className="rounded-lg border border-[#E2E8F0] bg-white p-4 space-y-3"
    >
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-12">
        {/* Search query */}
        <div className="lg:col-span-3">
          <label
            htmlFor="stockout-search-input"
            className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]"
          >
            Search Medicine / Facility
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-[#64748B]"
              aria-hidden="true"
            />
            <input
              id="stockout-search-input"
              name="q"
              type="search"
              value={filters.query}
              onChange={(e) => onChangeFilters({ query: e.target.value })}
              placeholder="e.g. Ceftriaxone, DEMO-A..."
              className="h-9 w-full rounded-md border border-[#CBD5E1] bg-white pr-3 pl-8 text-sm text-[#0F172A] placeholder:text-[#64748B] focus-visible:border-[#2563EB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
            />
          </div>
        </div>

        {/* Facility filter */}
        <div className="lg:col-span-3">
          <label
            htmlFor="stockout-facility-filter"
            className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]"
          >
            Facility
          </label>
          <select
            id="stockout-facility-filter"
            name="facilityId"
            value={filters.facilityId ?? ""}
            disabled={lockSingleFacility}
            onChange={(e) =>
              onChangeFilters({
                facilityId: e.target.value ? e.target.value : null,
              })
            }
            className="h-9 w-full rounded-md border border-[#CBD5E1] bg-white px-2.5 text-sm text-[#0F172A] disabled:bg-[#F8FAFC] disabled:text-[#64748B] focus-visible:border-[#2563EB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
          >
            {!lockSingleFacility ? (
              <option value="">All Accessible Facilities ({facilities.length})</option>
            ) : null}
            {facilities.map((facility) => (
              <option key={facility.id} value={facility.id}>
                {facility.code} — {facility.name}
              </option>
            ))}
          </select>
        </div>

        {/* Medicine filter */}
        <div className="lg:col-span-3">
          <label
            htmlFor="stockout-medicine-filter"
            className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]"
          >
            Medicine
          </label>
          <select
            id="stockout-medicine-filter"
            name="medicineId"
            value={filters.medicineId ?? ""}
            onChange={(e) =>
              onChangeFilters({
                medicineId: e.target.value ? e.target.value : null,
              })
            }
            className="h-9 w-full rounded-md border border-[#CBD5E1] bg-white px-2.5 text-sm text-[#0F172A] focus-visible:border-[#2563EB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
          >
            <option value="">All Monitored Medicines ({medicines.length})</option>
            {medicines.map((medicine) => (
              <option key={medicine.id} value={medicine.id}>
                {medicine.canonicalCode} — {medicine.displayName}
              </option>
            ))}
          </select>
        </div>

        {/* Risk level & Horizon */}
        <div className="grid grid-cols-2 gap-2.5 lg:col-span-3">
          <div>
            <label
              htmlFor="stockout-priority-filter"
              className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]"
            >
              Risk Level
            </label>
            <select
              id="stockout-priority-filter"
              name="priority"
              value={filters.priority}
              onChange={(e) =>
                onChangeFilters({
                  priority: e.target.value as StockoutRiskLevel | "ALL",
                })
              }
              className="h-9 w-full rounded-md border border-[#CBD5E1] bg-white px-2.5 text-sm text-[#0F172A] focus-visible:border-[#2563EB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
            >
              <option value="ALL">All Risks</option>
              <option value="CRITICAL">Critical</option>
              <option value="HIGH">High</option>
              <option value="MODERATE">Moderate</option>
              <option value="LOW">Low</option>
            </select>
          </div>

          <div>
            <span className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]">
              Horizon
            </span>
            <div
              role="group"
              aria-label="Forecast horizon"
              className="grid h-9 grid-cols-3 rounded-md border border-[#CBD5E1] bg-[#F8FAFC] p-0.5"
            >
              {HORIZON_OPTIONS.map((days) => {
                const active = filters.horizon === days;
                return (
                  <button
                    key={days}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onChangeFilters({ horizon: days })}
                    className={cn(
                      "rounded text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]",
                      active
                        ? "bg-[#2563EB] text-white"
                        : "text-[#475569] hover:text-[#0F172A]",
                    )}
                  >
                    {days}d
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Second row: Condition status + Active chips + Matched count */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#F1F5F9] pt-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <label
            htmlFor="stockout-condition-filter"
            className="text-xs font-medium text-[#475569]"
          >
            Status:
          </label>
          <select
            id="stockout-condition-filter"
            name="conditionStatus"
            value={filters.conditionStatus}
            onChange={(e) =>
              onChangeFilters({
                conditionStatus: e.target.value as StockoutConditionStatus | "ALL",
              })
            }
            className="h-8 rounded-md border border-[#CBD5E1] bg-white px-2.5 text-xs font-medium text-[#0F172A] focus-visible:border-[#2563EB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
          >
            <option value="ALL">All Prediction States</option>
            <option value="ACTUAL_STOCKOUT">Actual Stockout</option>
            <option value="PREDICTED_STOCKOUT">Predicted Stockout</option>
            <option value="SAFETY_STOCK_BREACH">Safety-Stock Breach</option>
            <option value="INSUFFICIENT_DATA">Insufficient Forecasting Data</option>
            <option value="HEALTHY">Within Policy</option>
          </select>

          {selectedFacilityObj && !lockSingleFacility ? (
            <button
              type="button"
              onClick={() => onChangeFilters({ facilityId: null })}
              className="inline-flex items-center gap-1 rounded-full border border-[#BAE6FD] bg-[#F0F9FF] px-2.5 py-1 text-xs font-medium text-[#075985] hover:bg-[#E0F2FE] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
            >
              <span>Facility: {selectedFacilityObj.code}</span>
              <X className="size-3" aria-hidden="true" />
            </button>
          ) : null}

          {selectedMedicineObj ? (
            <button
              type="button"
              onClick={() => onChangeFilters({ medicineId: null })}
              className="inline-flex items-center gap-1 rounded-full border border-[#BAE6FD] bg-[#F0F9FF] px-2.5 py-1 text-xs font-medium text-[#075985] hover:bg-[#E0F2FE] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
            >
              <span>Medicine: {selectedMedicineObj.canonicalCode}</span>
              <X className="size-3" aria-hidden="true" />
            </button>
          ) : null}

          {hasLocalOrGlobalFilters ? (
            <Button
              variant="ghost"
              size="xs"
              onClick={onResetFilters}
              className="text-[#475569]"
            >
              <FilterX className="size-3.5" aria-hidden="true" />
              Reset Filters
            </Button>
          ) : null}
        </div>

        <p
          aria-live="polite"
          className="mb-tabular text-xs font-medium text-[#475569]"
        >
          Showing <strong className="text-[#0F172A]">{totalMatched}</strong> of{" "}
          <strong className="text-[#0F172A]">{totalAvailable}</strong> monitored pairs
        </p>
      </div>
    </section>
  );
}
