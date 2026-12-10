"use client";
import { isNavigationAvailable } from "./nav-config";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Boxes,
  Building2,
  ClipboardCheck,
  Compass,
  Pill,
  Search,
  X,
} from "lucide-react";
import { cn } from "../shared/utils";
import { ProvenanceBadge } from "../shared/status-badge";
import type { GlobalSearchItem } from "../shared/types";
import { fetchMedicines } from "../inventory/api-client";
import { fetchTransfers } from "../transfers/api-client";
import { useShell } from "./shell-context";

const GROUP_ORDER: GlobalSearchItem["group"][] = [
  "Facility",
  "Medicine",
  "Batch",
  "Transfer",
  "Screen",
];

const GROUP_ICONS: Record<
  GlobalSearchItem["group"],
  React.ComponentType<{ className?: string }>
> = {
  Facility: Building2,
  Medicine: Pill,
  Batch: Boxes,
  Transfer: ClipboardCheck,
  Screen: Compass,
};

export function GlobalSearchTrigger({ className }: { className?: string }) {
  const { setSearchOpen } = useShell();

  return (
    <button
      type="button"
      onClick={() => setSearchOpen(true)}
      className={cn(
        "flex h-9 items-center justify-between gap-2 rounded-md border border-[#CBD5E1] bg-[#F8FAFC] px-2.5 text-xs text-[#64748B] transition-colors hover:border-[#94A3B8] hover:bg-white hover:text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]",
        className,
      )}
    >
      <span className="flex min-w-0 items-center gap-2">
        <Search
          className="size-3.5 shrink-0 text-[#64748B]"
          aria-hidden="true"
        />
        <span className="hidden truncate md:inline">
          Search records, facilities...
        </span>
        <span className="truncate md:hidden">Search...</span>
      </span>
      <kbd aria-hidden="true" className="hidden rounded border border-[#CBD5E1] bg-white px-1.5 py-0.5 font-sans text-[10px] font-semibold text-[#475569] sm:inline-block">
        ⌘K
      </kbd>
    </button>
  );
}

export function GlobalSearchDialog() {
  const { searchOpen } = useShell();
  if (!searchOpen) return null;
  return <GlobalSearchDialogContent />;
}

function GlobalSearchDialogContent() {
  const router = useRouter();
  const { setSearchOpen, searchItems, withShellParams, user } = useShell();
  const [query, setQuery] = React.useState("");
  const [activeIndex, setActiveIndex] = React.useState(0);
  const [liveItems, setLiveItems] = React.useState<GlobalSearchItem[]>([]);
  const [liveLoaded, setLiveLoaded] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);

  const loadingLive = !user.isMockPreview && !liveLoaded;

  React.useEffect(() => {
    if (user.isMockPreview) return;
    let cancelled = false;

    Promise.allSettled([
      fetchMedicines({ page: 1, pageSize: 100 }),
      fetchTransfers({ pageSize: 30 }),
    ])
      .then(([medRes, trfRes]) => {
        if (cancelled) return;
        const dynamicItems: GlobalSearchItem[] = [];
        if (medRes.status === "fulfilled" && medRes.value.ok) {
          for (const med of medRes.value.data.data) {
            dynamicItems.push({
              id: `med-${med.id}`,
              group: "Medicine",
              title: med.displayName,
              subtitle: `${med.genericName} · ${med.strength} · ${med.dosageForm}`,
              code: med.canonicalCode,
              href: `/medicines/${med.id}`,
              provenance: "VERIFIED",
            });
          }
        }
        if (trfRes.status === "fulfilled") {
          for (const row of trfRes.value.transfers) {
            dynamicItems.push({
              id: `trf-${row.transfer.id}`,
              group: "Transfer",
              title: `${row.donorFacility.code} → ${row.recipientFacility.code} · ${row.medicine.displayName}`,
              subtitle: `${row.transfer.status.replace(/_/g, " ")} · ${row.transfer.proposedQuantity} units`,
              code: row.transfer.code,
              href: `/transfers/${row.transfer.id}`,
              provenance: "VERIFIED",
            });
          }
        }
        setLiveItems(dynamicItems);
      })
      .finally(() => {
        if (!cancelled) setLiveLoaded(true);
      });

    return () => {
      cancelled = true;
    };
  }, [user.isMockPreview]);

  const combinedItems = React.useMemo(() => {
    const seen = new Set<string>();
    const merged: GlobalSearchItem[] = [];
    for (const item of [...searchItems, ...liveItems]) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      merged.push(item);
    }
    return merged;
  }, [searchItems, liveItems]);

  const filteredItems = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q)
      return combinedItems.filter((item) => isNavigationAvailable(item.href));
    return combinedItems.filter(
      (item) =>
        isNavigationAvailable(item.href) &&
        (item.title.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q) ||
          (item.code ?? "").toLowerCase().includes(q) ||
          item.group.toLowerCase().includes(q)),
    );
  }, [query, combinedItems]);

  const groupedSections = React.useMemo(() => {
    return GROUP_ORDER.map((group) => ({
      group,
      items: filteredItems.filter((item) => item.group === group),
    })).filter((section) => section.items.length > 0);
  }, [filteredItems]);

  const flatOrderedItems = React.useMemo(
    () => groupedSections.flatMap((section) => section.items),
    [groupedSections],
  );

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 10);
    return () => window.clearTimeout(timer);
  }, []);

  function navigateTo(item: GlobalSearchItem) {
    setSearchOpen(false);
    router.push(withShellParams(item.href));
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      setSearchOpen(false);
      return;
    }
    if (flatOrderedItems.length === 0) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % flatOrderedItems.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex(
        (prev) =>
          (prev - 1 + flatOrderedItems.length) % flatOrderedItems.length,
      );
    } else if (event.key === "Enter") {
      event.preventDefault();
      const target = flatOrderedItems[activeIndex];
      if (target) navigateTo(target);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-14 sm:pt-20"
      onKeyDown={handleKeyDown}
    >
      <div
        aria-hidden="true"
        onClick={() => setSearchOpen(false)}
        className="fixed inset-0 bg-slate-950/50 backdrop-blur-[1px]"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label="Global operational search"
        className="relative z-10 w-full max-w-2xl overflow-hidden rounded-[10px] border border-[#E2E8F0] bg-white shadow-[0_16px_40px_-10px_rgba(15,23,42,0.16)]"
      >
        {/* Search Input Header */}
        <div className="flex items-center gap-2 border-b border-[#E2E8F0] px-4 py-3">
          <Search
            className="size-4 shrink-0 text-[#64748B]"
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            id="global-search-input"
            name="globalSearch"
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            placeholder="Search facilities, medicines, batches, transfers, or screens..."
            aria-label="Global search query"
            className="w-full bg-transparent text-sm text-[#0F172A] placeholder:text-[#64748B] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setSearchOpen(false)}
            aria-label="Close global search"
            className="rounded-md p-1 text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        {/* Live Count Announcement */}
        <div
          aria-live="polite"
          className="flex items-center justify-between border-b border-[#F1F5F9] bg-[#F8FAFC] px-4 py-1.5 text-[11px] text-[#64748B]"
        >
          <span>
            {flatOrderedItems.length}{" "}
            {flatOrderedItems.length === 1 ? "result" : "results"}
            {loadingLive ? " · Syncing catalogue..." : ""}
          </span>
          <span>Use ↑ ↓ to navigate · Enter to open · Esc to close</span>
        </div>

        {/* Results */}
        <div className="max-h-[60vh] overflow-y-auto p-2">
          {flatOrderedItems.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <p className="text-sm font-semibold text-[#0F172A]">
                No matching records or screens
              </p>
              <p className="mt-1 text-xs text-[#64748B]">
                Try searching for facility codes like DEMO-A, Medicine X, or a
                screen name.
              </p>
            </div>
          ) : (
            groupedSections.map((section) => {
              const Icon = GROUP_ICONS[section.group];
              return (
                <div key={section.group} className="mb-3 last:mb-0">
                  <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.06em] text-[#64748B]">
                    {section.group}
                  </p>
                  <ul className="space-y-0.5">
                    {section.items.map((item) => {
                      const flatIdx = flatOrderedItems.findIndex(
                        (candidate) => candidate.id === item.id,
                      );
                      const isActive = flatIdx === activeIndex;

                      return (
                        <li key={item.id}>
                          <button
                            type="button"
                            onMouseEnter={() => setActiveIndex(flatIdx)}
                            onClick={() => navigateTo(item)}
                            className={cn(
                              "flex w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]",
                              isActive
                                ? "bg-[#F0FDFA] text-[#0F172A]"
                                : "hover:bg-[#F8FAFC]",
                            )}
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <span className="flex size-7 shrink-0 items-center justify-center rounded-md border border-[#E2E8F0] bg-white text-[#0F766E]">
                                <Icon className="size-3.5" aria-hidden="true" />
                              </span>
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {item.code ? (
                                    <span className="mb-mono text-xs font-semibold text-[#0F766E]">
                                      {item.code}
                                    </span>
                                  ) : null}
                                  <span className="truncate text-sm font-medium text-[#0F172A]">
                                    {item.title}
                                  </span>
                                </div>
                                <p className="truncate text-xs text-[#475569]">
                                  {item.subtitle}
                                </p>
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-2">
                              {item.provenance ? (
                                <ProvenanceBadge
                                  provenance={item.provenance}
                                  compact
                                />
                              ) : null}
                              <ArrowRight
                                className={cn(
                                  "size-3.5",
                                  isActive
                                    ? "text-[#0F766E]"
                                    : "text-[#94A3B8]",
                                )}
                                aria-hidden="true"
                              />
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
