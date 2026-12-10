"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Boxes,
  Download,
  FilterX,
  Pill,
  Search,
  ShieldCheck,
  Snowflake,
  Truck,
} from "lucide-react";
import type { InventoryPositionDTO, MedicineDTO } from "@/contracts/dto";
import { useShell } from "@/components/navigation/shell-context";
import { Button } from "@/components/shared/button";
import { Card, CardContent } from "@/components/shared/card";
import {
  DataTable,
  type DataTableColumn,
} from "@/components/shared/data-table";
import { ErrorState, type ErrorStateProps } from "@/components/shared/error-state";
import { PageContainer } from "@/components/shared/page-container";
import {
  ColdChainBadge,
  CriticalityBadge,
  ProvenanceBadge,
  StatusBadge,
} from "@/components/shared/status-badge";
import type { MedicineCriticality } from "@/components/shared/types";
import { cn } from "@/components/shared/utils";
import {
  fetchFacilityInventory,
  fetchMedicines,
} from "@/components/inventory/api-client";
import {
  FacilityScopeSelectBar,
  formatCategoryLabel,
  PreIntegrationBanner,
} from "@/components/inventory/quantity-display";

const CRITICALITY_OPTIONS: Array<"ALL" | MedicineCriticality> = [
  "ALL",
  "CRITICAL",
  "HIGH",
  "NORMAL",
  "LOW",
];

const STORAGE_OPTIONS = ["ALL", "COLD_CHAIN", "AMBIENT", "CONTROLLED"] as const;

export function MedicineCatalogueClient({
  allowPreviewFallback = false,
}: {
  allowPreviewFallback?: boolean;
} = {}) {
  const router = useRouter();
  const {
    user,
    accessibleFacilities,
    activeFacilityId,
    selectedFacility,
    setActiveFacilityId,
    withShellParams,
  } = useShell();

  const [searchInput, setSearchInput] = React.useState("");
  const [debouncedSearch, setDebouncedSearch] = React.useState("");
  const [categoryFilter, setCategoryFilter] = React.useState<string>("ALL");
  const [criticalityFilter, setCriticalityFilter] = React.useState<
    "ALL" | MedicineCriticality
  >("ALL");
  const [storageFilter, setStorageFilter] =
    React.useState<(typeof STORAGE_OPTIONS)[number]>("ALL");
  const [stockedOnly, setStockedOnly] = React.useState(false);

  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(25);

  const [medicines, setMedicines] = React.useState<MedicineDTO[]>([]);
  const [total, setTotal] = React.useState(0);
  const [positionsByMedicine, setPositionsByMedicine] = React.useState<
    Record<string, InventoryPositionDTO>
  >({});

  const [loading, setLoading] = React.useState(true);
  const [errorState, setErrorState] = React.useState<ErrorStateProps | null>(null);
  const [unmountedEndpoints, setUnmountedEndpoints] = React.useState<string[]>([]);
  const [reloadNonce, setReloadNonce] = React.useState(0);

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 200);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const needsClientFiltering = storageFilter !== "ALL" || stockedOnly;

  React.useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setErrorState(null);
      const pendingRoutes: string[] = [];

      const requestPage = needsClientFiltering ? 1 : page;
      const requestPageSize = needsClientFiltering ? 100 : pageSize;

      const medRes = await fetchMedicines({
        page: requestPage,
        pageSize: requestPageSize,
        q: debouncedSearch || undefined,
        category: categoryFilter !== "ALL" ? categoryFilter : undefined,
        criticality: criticalityFilter !== "ALL" ? criticalityFilter : undefined,
      });

      if (cancelled) return;

      let loadedMedicines: MedicineDTO[] = [];
      let loadedTotal = 0;

      if (medRes.ok) {
        loadedMedicines = [...medRes.data.data];
        loadedTotal = medRes.data.pagination.total;
        if (needsClientFiltering && loadedTotal > loadedMedicines.length) {
          const totalPages = Math.ceil(loadedTotal / 100);
          for (let nextPage = 2; nextPage <= totalPages; nextPage++) {
            const extraRes = await fetchMedicines({
              page: nextPage,
              pageSize: 100,
              q: debouncedSearch || undefined,
              category: categoryFilter !== "ALL" ? categoryFilter : undefined,
              criticality:
                criticalityFilter !== "ALL" ? criticalityFilter : undefined,
            });
            if (cancelled) return;
            if (!extraRes.ok) break;
            loadedMedicines.push(...extraRes.data.data);
          }
        }
      } else if (medRes.unmountedRoute && allowPreviewFallback) {
        const { PREVIEW_MEDICINES } = await import(
          "@/components/inventory/contract-preview-data"
        );
        pendingRoutes.push("GET /api/v1/medicines");
        const q = debouncedSearch.toLowerCase();
        const filtered = PREVIEW_MEDICINES.filter((m) => {
          if (categoryFilter !== "ALL" && m.category !== categoryFilter) {
            return false;
          }
          if (
            criticalityFilter !== "ALL" &&
            m.criticality !== criticalityFilter
          ) {
            return false;
          }
          if (q) {
            const hay = `${m.canonicalCode} ${m.genericName} ${m.displayName} ${m.strength} ${m.dosageForm} ${m.category}`.toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        });
        loadedTotal = filtered.length;
        if (needsClientFiltering) {
          loadedMedicines = filtered;
        } else {
          const start = (page - 1) * pageSize;
          loadedMedicines = filtered.slice(start, start + pageSize);
        }
      } else {
        if (medRes.status === 401) {
          router.replace("/login");
          return;
        }
        setErrorState({
          kind: medRes.status === 403 ? "forbidden" : "error",
          code: medRes.error.code,
          message: medRes.error.message,
          requestId: medRes.error.requestId,
          onRetry: () => setReloadNonce((n) => n + 1),
        });
        setLoading(false);
        return;
      }

      const nextPositions: Record<string, InventoryPositionDTO> = {};
      if (selectedFacility) {
        const invRes = await fetchFacilityInventory(selectedFacility.id, {
          page: 1,
          pageSize: 100,
        });
        if (cancelled) return;

        if (invRes.ok) {
          for (const pos of invRes.data.data) {
            nextPositions[pos.medicineId] = pos;
          }
        } else if (invRes.unmountedRoute && allowPreviewFallback) {
          const { getPreviewInventoryPositionsForFacility } = await import(
            "@/components/inventory/contract-preview-data"
          );
          pendingRoutes.push(
            `GET /api/v1/facilities/${selectedFacility.code}/inventory`,
          );
          for (const pos of getPreviewInventoryPositionsForFacility(
            selectedFacility,
          )) {
            nextPositions[pos.medicineId] = pos;
          }
        } else if (invRes.status === 401) {
          router.replace("/login");
          return;
        } else {
          setErrorState({
            kind: invRes.status === 403 ? "forbidden" : "error",
            code: invRes.error.code,
            message: invRes.error.message,
            requestId: invRes.error.requestId,
            onRetry: () => setReloadNonce((n) => n + 1),
          });
          setLoading(false);
          return;
        }
      }

      setMedicines(loadedMedicines);
      setTotal(loadedTotal);
      setPositionsByMedicine(nextPositions);
      setUnmountedEndpoints(pendingRoutes);
      setLoading(false);
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [
    page,
    pageSize,
    debouncedSearch,
    categoryFilter,
    criticalityFilter,
    needsClientFiltering,
    selectedFacility,
    reloadNonce,
    allowPreviewFallback,
    router,
  ]);

  const categories = React.useMemo(() => {
    const set = new Set<string>();
    for (const m of medicines) set.add(m.category);
    return ["ALL", ...Array.from(set).sort()];
  }, [medicines]);

  const filteredMedicines = React.useMemo(() => {
    return medicines.filter((m) => {
      if (storageFilter !== "ALL") {
        const reqs = m.storageRequirements.map((r) => r.toUpperCase());
        if (storageFilter === "COLD_CHAIN" && !reqs.some((r) => r.includes("COLD"))) {
          return false;
        }
        if (storageFilter === "CONTROLLED" && !reqs.some((r) => r.includes("CONTROLLED"))) {
          return false;
        }
        if (
          storageFilter === "AMBIENT" &&
          reqs.some((r) => r.includes("COLD") || r.includes("FROZEN"))
        ) {
          return false;
        }
      }
      if (stockedOnly && selectedFacility) {
        const pos = positionsByMedicine[m.id];
        if (!pos || (pos.physicalQuantity === 0 && pos.inTransitInboundQuantity === 0)) {
          return false;
        }
      }
      return true;
    });
  }, [medicines, storageFilter, stockedOnly, selectedFacility, positionsByMedicine]);

  const effectiveTotal = needsClientFiltering ? filteredMedicines.length : total;
  const displayedMedicines = React.useMemo(() => {
    if (!needsClientFiltering) return filteredMedicines;
    const start = (page - 1) * pageSize;
    return filteredMedicines.slice(start, start + pageSize);
  }, [filteredMedicines, needsClientFiltering, page, pageSize]);

  const hasFilters =
    Boolean(searchInput.trim()) ||
    categoryFilter !== "ALL" ||
    criticalityFilter !== "ALL" ||
    storageFilter !== "ALL" ||
    stockedOnly;

  function resetFilters() {
    setSearchInput("");
    setDebouncedSearch("");
    setCategoryFilter("ALL");
    setCriticalityFilter("ALL");
    setStorageFilter("ALL");
    setStockedOnly(false);
    setPage(1);
  }

  function handleExportCsv() {
    if (displayedMedicines.length === 0) return;
    const headers = [
      "canonicalCode",
      "genericName",
      "displayName",
      "strength",
      "dosageForm",
      "unitOfMeasure",
      "category",
      "criticality",
      "storageRequirements",
    ];
    const escape = (value: string) =>
      `"${value.replaceAll('"', '""')}"`;
    const rows = displayedMedicines.map((m) =>
      [
        m.canonicalCode,
        m.genericName,
        m.displayName,
        m.strength,
        m.dosageForm,
        m.unitOfMeasure,
        m.category,
        m.criticality,
        m.storageRequirements.join("; "),
      ]
        .map(escape)
        .join(","),
    );
    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "medibridge-medicine-catalogue.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  const columns = React.useMemo<DataTableColumn<MedicineDTO>[]>(() => {
    const base: DataTableColumn<MedicineDTO>[] = [
      {
        id: "canonicalCode",
        header: "Code",
        mono: true,
        sortable: true,
        sortValue: (row) => row.canonicalCode,
        renderCell: (row) => (
          <Link
            href={withShellParams(`/medicines/${row.id}`)}
            onClick={(e) => e.stopPropagation()}
            className="mb-mono font-semibold text-[#0F766E] hover:underline"
          >
            {row.canonicalCode}
          </Link>
        ),
      },
      {
        id: "genericName",
        header: "Generic & Display Name",
        sortable: true,
        minWidthClass: "min-w-[220px]",
        sortValue: (row) => row.genericName,
        renderCell: (row) => (
          <div className="min-w-0">
            <Link
              href={withShellParams(`/medicines/${row.id}`)}
              onClick={(e) => e.stopPropagation()}
              className="block font-semibold text-[#0F172A] hover:text-[#0F766E] hover:underline"
            >
              {row.genericName}
            </Link>
            <p className="truncate text-xs text-[#64748B]">{row.displayName}</p>
          </div>
        ),
      },
      {
        id: "formulation",
        header: "Strength & Dosage Form",
        sortable: true,
        sortValue: (row) => `${row.strength} ${row.dosageForm}`,
        renderCell: (row) => (
          <div>
            <p className="font-medium text-[#0F172A]">
              {row.strength} · {row.dosageForm}
            </p>
            <p className="text-[11px] text-[#64748B]">
              Unit: {row.unitOfMeasure}
            </p>
          </div>
        ),
      },
      {
        id: "category",
        header: "Category",
        sortable: true,
        sortValue: (row) => row.category,
        renderCell: (row) => (
          <span className="inline-flex items-center rounded border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 text-xs font-medium text-[#334155]">
            {formatCategoryLabel(row.category)}
          </span>
        ),
      },
      {
        id: "criticality",
        header: "Criticality",
        sortable: true,
        sortValue: (row) => row.criticality,
        renderCell: (row) => (
          <CriticalityBadge criticality={row.criticality} compact />
        ),
      },
      {
        id: "storage",
        header: "Storage",
        renderCell: (row) => (
          <div className="flex flex-wrap items-center gap-1">
            {row.storageRequirements.map((req) =>
              req.toUpperCase().includes("COLD") ||
              req.toUpperCase().includes("AMBIENT") ||
              req.toUpperCase().includes("FROZEN") ? (
                <ColdChainBadge key={req} requirement={req} compact />
              ) : (
                <StatusBadge
                  key={req}
                  tone="caution"
                  label={formatCategoryLabel(req)}
                  compact
                />
              ),
            )}
          </div>
        ),
      },
    ];

    if (selectedFacility) {
      base.push({
        id: "facilityStock",
        header: `${selectedFacility.code} Stock Position`,
        minWidthClass: "min-w-[230px]",
        renderCell: (row) => {
          const pos = positionsByMedicine[row.id];
          if (!pos) {
            return (
              <span className="text-xs text-[#64748B]">
                No position recorded
              </span>
            );
          }
          return (
            <div className="space-y-1 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="mb-tabular font-semibold text-[#166534]">
                  Avail {pos.usableAvailableQuantity}
                </span>
                <span className="text-[#CBD5E1]">|</span>
                <span className="mb-tabular text-[#0F172A]">
                  On-hand {pos.physicalQuantity}
                </span>
                <span className="text-[#CBD5E1]">|</span>
                <span className="mb-tabular text-[#075985]">
                  Res {pos.reservedQuantity}
                </span>
              </div>
              {pos.inTransitInboundQuantity > 0 ? (
                <div className="inline-flex items-center gap-1 rounded bg-[#F0F9FF] px-1.5 py-0.5 text-[11px] font-medium text-[#075985]">
                  <Truck className="size-3" aria-hidden="true" />
                  <span className="mb-tabular">
                    +{pos.inTransitInboundQuantity} incoming (not on-hand)
                  </span>
                </div>
              ) : null}
            </div>
          );
        },
      });
    }

    base.push({
      id: "actions",
      header: "Actions",
      align: "right",
      hideable: false,
      renderCell: (row) => (
        <div
          className="flex items-center justify-end gap-1.5"
          onClick={(e) => e.stopPropagation()}
        >
          <Button variant="outline" size="xs" asChild>
            <Link href={withShellParams(`/medicines/${row.id}`)}>
              <span>Detail</span>
              <ArrowRight className="size-3" aria-hidden="true" />
            </Link>
          </Button>
          <Button variant="ghost" size="xs" asChild>
            <Link
              href={withShellParams(`/inventory?medicineId=${row.id}`)}
              aria-label={`Open facility batch inventory for ${row.displayName}`}
              title="Open facility batch inventory for this medicine"
            >
              <Boxes className="size-3.5" aria-hidden="true" />
            </Link>
          </Button>
        </div>
      ),
    });

    return base;
  }, [selectedFacility, positionsByMedicine, withShellParams]);

  const canSelectAllFacilities =
    user.roles.includes("PLATFORM_ADMIN") || accessibleFacilities.length > 1;

  return (
    <PageContainer
      title="Medicine Catalogue"
      description="Authoritative catalogue of generic formulations, strengths, dosage forms, therapeutic categories, criticality tiers, and storage requirements."
      provenance={unmountedEndpoints.length > 0 ? "SIMULATED" : "VERIFIED"}
      badge={
        <StatusBadge
          tone="neutral"
          icon={Pill}
          label={`${effectiveTotal} SKU${effectiveTotal === 1 ? "" : "s"}`}
          compact
        />
      }
      actions={
        <>
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportCsv}
            disabled={loading || displayedMedicines.length === 0}
          >
            <Download className="size-3.5" aria-hidden="true" />
            <span>Export CSV</span>
          </Button>
          <Button variant="default" size="sm" asChild>
            <Link href={withShellParams("/inventory")}>
              <Boxes className="size-3.5" aria-hidden="true" />
              <span>Open Inventory Hub</span>
            </Link>
          </Button>
        </>
      }
      banner={
        unmountedEndpoints.length > 0 ? (
          <PreIntegrationBanner endpoints={unmountedEndpoints} />
        ) : undefined
      }
    >
      {/* Filter & Facility Scope Card */}
      <Card>
        <CardContent className="space-y-4 p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            {/* Search & Category */}
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
              <div className="relative w-full min-w-0 flex-1 sm:min-w-[240px] sm:max-w-md">
                <Search
                  className="pointer-events-none absolute top-2.5 left-3 size-4 text-[#64748B]"
                  aria-hidden="true"
                />
                <input
                  id="medicine-catalogue-search"
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search generic name, code, strength, category..."
                  aria-label="Search medicines"
                  className="h-9 w-full rounded-md border border-[#CBD5E1] bg-white pr-3 pl-9 text-sm text-[#0F172A] placeholder:text-[#64748B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                />
              </div>

              <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto">
                <label
                  htmlFor="medicine-category-filter"
                  className="shrink-0 text-xs font-semibold uppercase tracking-[0.04em] text-[#475569]"
                >
                  Category
                </label>
                <select
                  id="medicine-category-filter"
                  value={categoryFilter}
                  onChange={(e) => {
                    setCategoryFilter(e.target.value);
                    setPage(1);
                  }}
                  className="h-9 w-full min-w-0 rounded-md border border-[#CBD5E1] bg-white px-2.5 text-xs font-medium text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] sm:w-auto"
                >
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat === "ALL" ? "All Categories" : formatCategoryLabel(cat)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Facility Selector */}
            <FacilityScopeSelectBar
              id="medicine-catalogue-facility"
              label="Facility Scope"
              facilities={accessibleFacilities}
              selectedFacilityId={activeFacilityId}
              onSelectFacility={setActiveFacilityId}
              allowAll={canSelectAllFacilities}
              allLabel="All Accessible Facilities (Catalogue)"
            />
          </div>

          {/* Quick Criticality & Storage Filter Pills */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#F1F5F9] pt-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
                Criticality:
              </span>
              {CRITICALITY_OPTIONS.map((opt) => {
                const active = criticalityFilter === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setCriticalityFilter(opt);
                      setPage(1);
                    }}
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]",
                      active
                        ? "border-[#0F172A] bg-[#0F172A] text-white"
                        : "border-[#CBD5E1] bg-white text-[#475569] hover:bg-[#F1F5F9]",
                    )}
                  >
                    {opt === "ALL" ? "All Tiers" : opt}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
                  Storage:
                </span>
                {STORAGE_OPTIONS.map((opt) => {
                  const active = storageFilter === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setStorageFilter(opt);
                        setPage(1);
                      }}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]",
                        active
                          ? "border-[#0F766E] bg-[#F0FDFA] text-[#0F766E]"
                          : "border-[#CBD5E1] bg-white text-[#475569] hover:bg-[#F1F5F9]",
                      )}
                    >
                      {opt === "COLD_CHAIN" ? (
                        <Snowflake className="size-3" aria-hidden="true" />
                      ) : null}
                      <span>
                        {opt === "ALL" ? "All Storage" : formatCategoryLabel(opt)}
                      </span>
                    </button>
                  );
                })}
              </div>

              {selectedFacility ? (
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-[#F8FAFC] px-2.5 py-1 text-xs font-medium text-[#0F172A]">
                  <input
                    type="checkbox"
                    checked={stockedOnly}
                    onChange={(e) => {
                      setStockedOnly(e.target.checked);
                      setPage(1);
                    }}
                    className="size-3.5 rounded border-[#CBD5E1] accent-[#0F766E]"
                  />
                  <span>Stocked at {selectedFacility.code}</span>
                </label>
              ) : null}

              {hasFilters ? (
                <Button variant="ghost" size="xs" onClick={resetFilters}>
                  <FilterX className="size-3.5" aria-hidden="true" />
                  <span>Clear</span>
                </Button>
              ) : null}
            </div>
          </div>
        </CardContent>
      </Card>

      {errorState ? (
        <ErrorState {...errorState} />
      ) : (
        <DataTable
          data={displayedMedicines}
          columns={columns}
          getRowId={(row) => row.id}
          caption="MediBridge Medicine Catalogue"
          isLoading={loading}
          onRowClick={(row) => router.push(withShellParams(`/medicines/${row.id}`))}
          toolbar={
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#475569]">
              <span className="inline-flex items-center gap-1 font-medium text-[#0F172A]">
                <ShieldCheck className="size-3.5 text-[#166534]" aria-hidden="true" />
                Click any medicine to inspect multi-facility stock &amp; batch expiry
              </span>
              {selectedFacility ? (
                <ProvenanceBadge
                  provenance={unmountedEndpoints.length > 0 ? "SIMULATED" : "VERIFIED"}
                  compact
                />
              ) : null}
            </div>
          }
          emptyState={{
            variant: hasFilters ? "filtered" : "default",
            title: hasFilters
              ? "No medicines match the current search and filters"
              : "No medicines found in catalogue",
            actionLabel: hasFilters ? "Clear Filters" : undefined,
            onAction: hasFilters ? resetFilters : undefined,
          }}
          pagination={{
            page,
            pageSize,
            total: effectiveTotal,
            pageSizeOptions: [10, 25, 50],
            onPageChange: setPage,
            onPageSizeChange: (next) => {
              setPageSize(next);
              setPage(1);
            },
          }}
          renderMobileCard={(row) => {
            const pos = selectedFacility ? positionsByMedicine[row.id] : undefined;
            return (
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="mb-mono text-xs font-semibold text-[#0F766E]">
                      {row.canonicalCode}
                    </span>
                    <p className="text-sm font-semibold text-[#0F172A]">
                      {row.genericName}
                    </p>
                    <p className="text-xs text-[#64748B]">
                      {row.strength} · {row.dosageForm}
                      {row.dosageForm.trim().toLowerCase() !==
                      row.unitOfMeasure.trim().toLowerCase()
                        ? ` (${row.unitOfMeasure})`
                        : ""}
                    </p>
                  </div>
                  <CriticalityBadge criticality={row.criticality} compact />
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 text-[11px] font-medium text-[#334155]">
                    {formatCategoryLabel(row.category)}
                  </span>
                  {row.storageRequirements.map((req) => (
                    <ColdChainBadge key={req} requirement={req} compact />
                  ))}
                </div>

                {pos ? (
                  <div className="grid grid-cols-3 gap-2 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-2 text-xs">
                    <div>
                      <p className="text-[10px] text-[#64748B]">Available</p>
                      <p className="mb-tabular font-semibold text-[#166534]">
                        {pos.usableAvailableQuantity}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-[#64748B]">Reserved</p>
                      <p className="mb-tabular font-semibold text-[#075985]">
                        {pos.reservedQuantity}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-[#64748B]">Incoming</p>
                      <p className="mb-tabular font-semibold text-[#075985]">
                        {pos.inTransitInboundQuantity}
                      </p>
                    </div>
                  </div>
                ) : null}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <Button variant="outline" size="xs" asChild>
                    <Link href={withShellParams(`/medicines/${row.id}`)}>
                      Open Detail
                    </Link>
                  </Button>
                  <Button variant="default" size="xs" asChild>
                    <Link href={withShellParams(`/inventory?medicineId=${row.id}`)}>
                      Batches
                    </Link>
                  </Button>
                </div>
              </div>
            );
          }}
        />
      )}
    </PageContainer>
  );
}
