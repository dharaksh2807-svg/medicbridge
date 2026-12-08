"use client";

import * as React from "react";
import {
  Building2,
  Check,
  ChevronsUpDown,
  Search,
  Snowflake,
} from "lucide-react";
import { cn } from "../shared/utils";
import { StatusBadge } from "../shared/status-badge";
import { useShell } from "./shell-context";

export function FacilitySelector({ className }: { className?: string }) {
  const {
    user,
    accessibleFacilities,
    activeFacilityId,
    selectedFacility,
    setActiveFacilityId,
  } = useShell();

  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const containerRef = React.useRef<HTMLDivElement>(null);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const searchInputRef = React.useRef<HTMLInputElement>(null);

  const canSelectAll =
    user.roles.includes("PLATFORM_ADMIN") || accessibleFacilities.length > 1;

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return accessibleFacilities;
    return accessibleFacilities.filter(
      (f) =>
        f.code.toLowerCase().includes(q) ||
        f.name.toLowerCase().includes(q) ||
        (f.region ?? "").toLowerCase().includes(q) ||
        f.type.toLowerCase().includes(q),
    );
  }, [accessibleFacilities, query]);

  React.useEffect(() => {
    if (!open) return;
    searchInputRef.current?.focus();

    function handleOutsideClick(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  function handleSelect(id: string | null) {
    setActiveFacilityId(id);
    setOpen(false);
    setQuery("");
    triggerRef.current?.focus();
  }

  return (
    <div ref={containerRef} className={cn("relative", className)}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="listbox"
        title="Facility scope selector"
        className="flex h-9 max-w-[230px] items-center gap-2 rounded-md border border-[#CBD5E1] bg-white px-2.5 text-xs font-medium text-[#0F172A] transition-colors hover:border-[#94A3B8] hover:bg-[#F8FAFC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
      >
        <Building2
          className="size-3.5 shrink-0 text-[#1E40AF]"
          aria-hidden="true"
        />
        <span className="truncate">
          {selectedFacility ? (
            <>
              <span className="mb-mono mr-1.5 font-semibold text-[#1E40AF]">
                {selectedFacility.code}
              </span>
              <span className="hidden sm:inline text-[#334155]">
                {selectedFacility.name}
              </span>
            </>
          ) : !user.roles.includes("PLATFORM_ADMIN") &&
            accessibleFacilities.length === 0 ? (
            "No Assigned Facilities"
          ) : (
            "All Facilities"
          )}
        </span>
        <ChevronsUpDown
          className="ml-auto size-3.5 shrink-0 text-[#64748B]"
          aria-hidden="true"
        />
      </button>

      {open ? (
        <div
          role="listbox"
          aria-label="Accessible facilities"
          className="absolute right-0 z-40 mt-1.5 w-[310px] max-w-[calc(100vw-2rem)] rounded-lg border border-[#E2E8F0] bg-white p-2 shadow-lg"
        >
          <div className="flex items-center justify-between px-2 py-1">
            <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
              Facility Scope
            </span>
            <span className="text-[10px] font-medium text-[#64748B]">
              Synthetic directory
            </span>
          </div>

          <div className="relative mt-1">
            <Search
              className="pointer-events-none absolute top-2.5 left-2.5 size-3.5 text-[#64748B]"
              aria-hidden="true"
            />
            <input
              ref={searchInputRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter by code, name, or region..."
              aria-label="Filter facilities"
              className="h-8 w-full rounded-md border border-[#CBD5E1] bg-[#F8FAFC] pr-2.5 pl-8 text-xs text-[#0F172A] placeholder:text-[#64748B] focus-visible:border-[#2563EB] focus-visible:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
            />
          </div>

          <div className="mt-2 max-h-64 space-y-1 overflow-y-auto">
            {canSelectAll && !query.trim() ? (
              <button
                type="button"
                role="option"
                aria-selected={activeFacilityId === null}
                onClick={() => handleSelect(null)}
                className={cn(
                  "flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]",
                  activeFacilityId === null
                    ? "bg-[#EFF6FF] font-semibold text-[#1E40AF]"
                    : "text-[#0F172A] hover:bg-[#F1F5F9]",
                )}
              >
                <div>
                  <p>All Accessible Facilities</p>
                  <p className="text-[11px] font-normal text-[#64748B]">
                    Network-wide summary ({accessibleFacilities.length} facilities)
                  </p>
                </div>
                {activeFacilityId === null ? (
                  <Check className="size-4 shrink-0 text-[#2563EB]" aria-hidden="true" />
                ) : null}
              </button>
            ) : null}

            {filtered.length === 0 ? (
              <p className="px-2.5 py-4 text-center text-xs text-[#64748B]">
                No facilities match &ldquo;{query}&rdquo;.
              </p>
            ) : (
              filtered.map((facility) => {
                const isSelected = activeFacilityId === facility.id;
                const hasColdChain = facility.storageCapabilities.some((cap) =>
                  cap.toUpperCase().includes("COLD"),
                );

                return (
                  <button
                    key={facility.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => handleSelect(facility.id)}
                    className={cn(
                      "flex w-full items-start justify-between gap-2 rounded-md px-2.5 py-2 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]",
                      isSelected
                        ? "bg-[#EFF6FF] text-[#1E40AF]"
                        : "text-[#0F172A] hover:bg-[#F1F5F9]",
                    )}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="mb-mono font-semibold text-[#1E40AF]">
                          {facility.code}
                        </span>
                        <span className="truncate font-medium">
                          {facility.name}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#64748B]">
                        <span>{facility.type}</span>
                        {facility.region ? <span>· {facility.region}</span> : null}
                        {hasColdChain ? (
                          <span className="inline-flex items-center gap-0.5 text-[#075985]">
                            <Snowflake className="size-3" aria-hidden="true" />
                            Cold-Chain
                          </span>
                        ) : null}
                      </div>
                      {facility.riskTone ? (
                        <div className="pt-0.5">
                          <StatusBadge
                            tone={facility.riskTone}
                            label={
                              facility.riskTone === "critical"
                                ? "Shortage Watch"
                                : facility.riskTone === "surplus"
                                  ? "Donor Capacity"
                                  : "Healthy"
                            }
                            compact
                          />
                        </div>
                      ) : null}
                    </div>
                    {isSelected ? (
                      <Check
                        className="mt-0.5 size-4 shrink-0 text-[#2563EB]"
                        aria-hidden="true"
                      />
                    ) : null}
                  </button>
                );
              })
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
