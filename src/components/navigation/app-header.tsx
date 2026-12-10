"use client";

import * as React from "react";
import {
  CalendarRange,
  Menu,
  RotateCcw,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import { cn } from "../shared/utils";
import type { ForecastHorizonDays } from "../shared/types";
import { Breadcrumbs } from "./breadcrumbs";
import { FacilitySelector } from "./facility-selector";
import { GlobalSearchTrigger } from "./global-search";
import { NotificationIndicator } from "./notification-indicator";
import { useShell } from "./shell-context";
import { UserProfileMenu } from "./user-profile-menu";

const HORIZON_OPTIONS: ForecastHorizonDays[] = [7, 14, 30];

export function AppHeader({ onSignOut }: { onSignOut?: () => void }) {
  const {
    setMobileNavOpen,
    setSearchOpen,
    forecastHorizon,
    setForecastHorizon,
    hasActiveFilters,
    resetGlobalFilters,
  } = useShell();

  const [mobileFiltersOpen, setMobileFiltersOpen] = React.useState(false);
  const filterPopoverRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!mobileFiltersOpen) return;
    function handleOutsideClick(event: MouseEvent) {
      if (
        filterPopoverRef.current &&
        !filterPopoverRef.current.contains(event.target as Node)
      ) {
        setMobileFiltersOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMobileFiltersOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [mobileFiltersOpen]);

  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[#E2E8F0] bg-white/95 px-3 backdrop-blur-sm sm:gap-3 sm:px-5">
      {/* Left: Mobile Sidebar Trigger + Breadcrumbs */}
      <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
        <button
          type="button"
          onClick={() => setMobileNavOpen(true)}
          aria-label="Open navigation menu"
          className="inline-flex size-9 shrink-0 items-center justify-center rounded-md border border-[#CBD5E1] bg-white text-[#0F172A] hover:bg-[#F8FAFC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] lg:hidden"
        >
          <Menu className="size-4.5" aria-hidden="true" />
        </button>

        <Breadcrumbs className="min-w-0 flex-1" />
      </div>

      {/* Right Utility Cluster: Search + Global Filters + Notifications + Profile */}
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        {/* Global Search Trigger (>= sm) */}
        <div className="hidden sm:block sm:w-44 md:w-48 lg:w-48 xl:w-[196px]">
          <GlobalSearchTrigger className="w-full" />
        </div>

        {/* Compact search icon button on < sm */}
        <button
          type="button"
          onClick={() => setSearchOpen(true)}
          aria-label="Search facilities, medicines, batches"
          className="inline-flex size-9 items-center justify-center rounded-md border border-[#CBD5E1] bg-white text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] sm:hidden"
        >
          <Search className="size-4" aria-hidden="true" />
        </button>

        {/* Desktop Facility Scope (>= xl prevents tablet overflow & breadcrumb truncation) */}
        <FacilitySelector className="hidden xl:block" />

        {/* Desktop Forecast Horizon Selector */}
        <div
          role="group"
          aria-label="Forecast horizon"
          className="hidden h-9 items-center rounded-md border border-[#CBD5E1] bg-[#F8FAFC] p-0.5 xl:inline-flex"
        >
          <CalendarRange
            className="mr-1 ml-1.5 size-3.5 text-[#64748B]"
            aria-hidden="true"
          />
          {HORIZON_OPTIONS.map((days) => {
            const active = forecastHorizon === days;
            return (
              <button
                key={days}
                type="button"
                aria-pressed={active}
                onClick={() => setForecastHorizon(days)}
                className={cn(
                  "mb-tabular rounded px-2 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]",
                  active
                    ? "bg-[#0F172A] text-white"
                    : "text-[#475569] hover:text-[#0F172A]",
                )}
              >
                {days}d
              </button>
            );
          })}
        </div>

        {/* Reset Global Filters Button (Desktop) */}
        {hasActiveFilters ? (
          <button
            type="button"
            onClick={resetGlobalFilters}
            title="Reset global facility and horizon filters"
            className="hidden h-9 items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2.5 text-xs font-medium text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] xl:inline-flex"
          >
            <RotateCcw className="size-3.5" aria-hidden="true" />
            <span>Reset</span>
          </button>
        ) : null}

        {/* Responsive Global Filters Popover (< xl) */}
        <div ref={filterPopoverRef} className="relative xl:hidden">
          <button
            type="button"
            onClick={() => setMobileFiltersOpen((prev) => !prev)}
            aria-expanded={mobileFiltersOpen}
            aria-haspopup="dialog"
            aria-label="Global scope and horizon filters"
            className={cn(
              "inline-flex h-9 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]",
              hasActiveFilters
                ? "border-[#0F766E] bg-[#F0FDFA] text-[#0F766E]"
                : "border-[#CBD5E1] bg-white text-[#475569] hover:bg-[#F8FAFC]",
            )}
          >
            <SlidersHorizontal className="size-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Filters</span>
            {hasActiveFilters ? (
              <span className="size-1.5 rounded-full bg-[#0F766E]" aria-hidden="true" />
            ) : null}
          </button>

          {mobileFiltersOpen ? (
            <div
              role="dialog"
              aria-label="Global facility and forecast filters"
              className="fixed inset-x-3 top-16 z-40 space-y-4 rounded-lg border border-[#E2E8F0] bg-white p-4 shadow-[0_10px_25px_-5px_rgba(15,23,42,0.12)] sm:absolute sm:inset-x-auto sm:top-auto sm:right-0 sm:mt-1.5 sm:w-80"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-[0.04em] text-[#475569]">
                  Global Scope Filters
                </h2>
                {hasActiveFilters ? (
                  <button
                    type="button"
                    onClick={resetGlobalFilters}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F766E] hover:underline"
                  >
                    <RotateCcw className="size-3" aria-hidden="true" />
                    Reset
                  </button>
                ) : null}
              </div>

              <div className="space-y-1.5 xl:hidden">
                <p className="text-xs font-medium text-[#0F172A]">
                  Facility Scope
                </p>
                <FacilitySelector className="w-full" />
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-medium text-[#0F172A]">
                  Forecast Horizon
                </p>
                <div className="grid grid-cols-3 gap-1.5">
                  {HORIZON_OPTIONS.map((days) => {
                    const active = forecastHorizon === days;
                    return (
                      <button
                        key={days}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setForecastHorizon(days)}
                        className={cn(
                          "mb-tabular rounded-md border py-1.5 text-xs font-semibold transition-colors",
                          active
                            ? "border-[#0F172A] bg-[#0F172A] text-white"
                            : "border-[#CBD5E1] bg-white text-[#475569] hover:bg-[#F1F5F9]",
                        )}
                      >
                        {days} days
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : null}
        </div>

        <NotificationIndicator />
        <UserProfileMenu onSignOut={onSignOut} />
      </div>
    </header>
  );
}
