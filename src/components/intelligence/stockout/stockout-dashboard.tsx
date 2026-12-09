"use client";

import * as React from "react";
import { RefreshCw, X } from "lucide-react";
import type { FacilityDTO, MedicineDTO } from "@/contracts/dto";
import { useShell } from "@/components/navigation/shell-context";
import { Button } from "@/components/shared/button";
import { ErrorBanner } from "@/components/shared/error-state";
import { PageContainer } from "@/components/shared/page-container";
import { ProvenanceBadge } from "@/components/shared/status-badge";
import { useDialogFocus } from "@/components/shared/use-dialog-focus";
import type { ForecastHorizonDays } from "@/components/shared/types";
import {
  StockoutApiError,
  extractDistinctFacilities,
  extractDistinctMedicines,
  fetchStockoutDetail,
  fetchStockoutRisks,
  filterStockoutRisks,
  formatUtcDateTime,
  recalculateStockoutForecasts,
  summarizeStockoutCounts,
} from "./api-client";
import { StockoutFilterBar } from "./stockout-filter-bar";
import { StockoutKpiStrip } from "./stockout-kpi-strip";
import { StockoutPredictionDetail } from "./stockout-prediction-detail";
import { StockoutRiskTable } from "./stockout-risk-table";
import type {
  StockoutConditionStatus,
  StockoutDetailPayload,
  StockoutFiltersState,
  StockoutQueryMetadata,
  StockoutRiskItem,
  StockoutRiskLevel,
} from "./types";

export interface StockoutDashboardProps {
  initialDetails: StockoutDetailPayload[];
  accessibleFacilities: FacilityDTO[];
  medicinesCatalog: MedicineDTO[];
  isPlatformAdmin: boolean;
  canRecalculate: boolean;
  initialFacilityId?: string | null;
  initialMedicineId?: string | null;
  initialPriority?: StockoutRiskLevel | "ALL";
  initialHorizon?: ForecastHorizonDays;
  allowMockPreview?: boolean;
  initialAsOf?: string;
}

export function StockoutDashboard({
  initialDetails,
  accessibleFacilities,
  medicinesCatalog,
  isPlatformAdmin,
  canRecalculate,
  initialFacilityId = null,
  initialMedicineId = null,
  initialPriority = "ALL",
  initialHorizon = 14,
  allowMockPreview = false,
  initialAsOf,
}: StockoutDashboardProps) {
  const {
    activeFacilityId,
    setActiveFacilityId,
    forecastHorizon,
    setForecastHorizon,
    setCustomBreadcrumbLabel,
  } = useShell();

  React.useEffect(() => {
    setCustomBreadcrumbLabel("/intelligence/stockouts", "Stockout Intelligence");
    setCustomBreadcrumbLabel("/intelligence/stockout", "Stockout Intelligence");
  }, [setCustomBreadcrumbLabel]);

  const initialRiskItems = React.useMemo<StockoutRiskItem[]>(
    () =>
      initialDetails.map((d) => {
        const {
          historicalConsumption: _hc,
          forecastSeries: _fs,
          projectedInventorySeries: _pi,
          methodVariants: _mv,
          ...risk
        } = d;
        void _hc;
        void _fs;
        void _pi;
        void _mv;
        return risk;
      }),
    [initialDetails],
  );

  const fixtureDetailMap = React.useMemo(
    () => new Map(initialDetails.map((d) => [d.id, d])),
    [initialDetails],
  );

  const lockSingleFacility =
    !isPlatformAdmin && accessibleFacilities.length === 1;

  const effectiveFacilityId = lockSingleFacility
    ? accessibleFacilities[0].id
    : activeFacilityId ?? initialFacilityId;

  const [medicineId, setMedicineId] = React.useState<string | null>(
    initialMedicineId,
  );
  const [priority, setPriority] = React.useState<StockoutRiskLevel | "ALL">(
    initialPriority,
  );
  const [conditionStatus, setConditionStatus] = React.useState<
    StockoutConditionStatus | "ALL"
  >("ALL");
  const [query, setQuery] = React.useState("");

  const filters: StockoutFiltersState = React.useMemo(
    () => ({
      facilityId: effectiveFacilityId,
      medicineId,
      priority,
      conditionStatus,
      horizon: forecastHorizon ?? initialHorizon,
      query,
    }),
    [
      effectiveFacilityId,
      medicineId,
      priority,
      conditionStatus,
      forecastHorizon,
      initialHorizon,
      query,
    ],
  );

  const [allItems, setAllItems] = React.useState<StockoutRiskItem[]>(initialRiskItems);
  const [queryMeta, setQueryMeta] = React.useState<StockoutQueryMetadata>({
    source: allowMockPreview ? "MOCK_PREVIEW" : "LIVE_API",
    asOf: initialAsOf ?? initialDetails[0]?.asOf ?? "",
    totalCount: initialRiskItems.length,
    notice: allowMockPreview ? "Isolated synthetic fixture preview." : undefined,
  });
  const [isLoadingList, setIsLoadingList] = React.useState(false);
  const [listError, setListError] = React.useState<{
    title: string;
    message: string;
    code?: string;
    requestId?: string;
  } | null>(null);

  const [selectedId, setSelectedId] = React.useState<string | null>(
    () => initialDetails[0]?.id ?? null,
  );
  const [selectedDetail, setSelectedDetail] =
    React.useState<StockoutDetailPayload | null>(() => initialDetails[0] ?? null);
  const [isLoadingDetail, setIsLoadingDetail] = React.useState(false);
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const [recalcBusy, setRecalcBusy] = React.useState(false);
  const [recalcStatus, setRecalcStatus] = React.useState<string | null>(null);
  const endpointUnavailableRef = React.useRef(false);

  const drawerRef = React.useRef<HTMLDivElement>(null);
  const closeDrawerBtnRef = React.useRef<HTMLButtonElement>(null);

  useDialogFocus({
    open: drawerOpen,
    containerRef: drawerRef,
    initialFocusRef: closeDrawerBtnRef,
    onClose: () => setDrawerOpen(false),
  });

  // Sync live endpoint check on mount or facility/medicine/priority scope changes
  React.useEffect(() => {
    let cancelled = false;
    async function syncFromApi() {
      if (!isPlatformAdmin && accessibleFacilities.length === 0) {
        setAllItems([]);
        return;
      }
      if (endpointUnavailableRef.current) {
        return;
      }
      setIsLoadingList(true);
      if (!allowMockPreview) {
        setAllItems([]);
        setSelectedDetail(null);
      }
      setListError(null);
      try {
        const result = await fetchStockoutRisks(
          {
            facilityId: effectiveFacilityId,
            medicineId,
            priority,
            conditionStatus: "ALL",
            horizon: filters.horizon,
            query: "",
          },
          initialRiskItems,
          { allowMockFallback: allowMockPreview },
        );
        if (cancelled) return;
        if (result.meta.source === "MOCK_PREVIEW") {
          endpointUnavailableRef.current = true;
          setAllItems(initialRiskItems);
        } else {
          setAllItems(result.items);
        }
        setQueryMeta(result.meta);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof StockoutApiError) {
          setListError({
            title:
              err.status === 403
                ? "Facility scope access denied (403)"
                : "Unable to load stockout intelligence",
            message: err.message,
            code: err.code,
            requestId: err.requestId,
          });
        } else {
          setListError({
            title: "Unable to load stockout intelligence",
            message: "Unexpected error while loading stockout forecasts.",
          });
        }
      } finally {
        if (!cancelled) setIsLoadingList(false);
      }
    }
    void syncFromApi();
    return () => {
      cancelled = true;
    };
  }, [
    effectiveFacilityId,
    medicineId,
    priority,
    filters.horizon,
    isPlatformAdmin,
    accessibleFacilities.length,
    initialRiskItems,
    allowMockPreview,
  ]);

  // Apply deterministic client filters for responsive interaction
  const filteredItems = React.useMemo(
    () => filterStockoutRisks(allItems, filters),
    [allItems, filters],
  );

  // KPI counts reflect active facility/medicine scope before risk/condition pill toggles
  const scopedBaselineItems = React.useMemo(
    () =>
      filterStockoutRisks(allItems, {
        ...filters,
        priority: "ALL",
        conditionStatus: "ALL",
      }),
    [allItems, filters],
  );

  const summaryCounts = React.useMemo(
    () => summarizeStockoutCounts(scopedBaselineItems),
    [scopedBaselineItems],
  );

  const facilityFilterOptions = React.useMemo(() => {
    if (accessibleFacilities.length > 0) return accessibleFacilities;
    return extractDistinctFacilities(allItems);
  }, [accessibleFacilities, allItems]);

  const medicineFilterOptions = React.useMemo(() => {
    if (queryMeta.source === "LIVE_API" && medicinesCatalog.length > 0) {
      return medicinesCatalog;
    }
    return extractDistinctMedicines(allItems);
  }, [queryMeta.source, medicinesCatalog, allItems]);

  const activeSelectedId = React.useMemo(() => {
    if (filteredItems.length === 0) return null;
    if (selectedId && filteredItems.some((item) => item.id === selectedId)) {
      return selectedId;
    }
    return filteredItems[0].id;
  }, [filteredItems, selectedId]);

  const activeSelectedDetail = React.useMemo(() => {
    if (!activeSelectedId) return null;
    if (selectedDetail && selectedDetail.id === activeSelectedId) {
      return selectedDetail;
    }
    return fixtureDetailMap.get(activeSelectedId) ?? null;
  }, [activeSelectedId, selectedDetail, fixtureDetailMap]);

  // Slide-over focus & Escape handled cleanly by useDialogFocus above.

  const handleSelectRow = React.useCallback(
    async (item: StockoutRiskItem) => {
      setSelectedId(item.id);
      setDrawerOpen(true);
      const fallbackDetail = fixtureDetailMap.get(item.id) ?? null;
      setSelectedDetail(fallbackDetail);
      if (endpointUnavailableRef.current) {
        return;
      }
      setIsLoadingDetail(true);
      try {
        const res = await fetchStockoutDetail(
          item.facility.id,
          item.medicine.id,
          fallbackDetail,
          { allowMockFallback: allowMockPreview, horizonDays: filters.horizon },
        );
        if (res.source === "MOCK_PREVIEW") {
          endpointUnavailableRef.current = true;
        }
        setSelectedDetail(res.detail ?? fallbackDetail);
      } catch (error) {
        setSelectedDetail(fallbackDetail);
        if (!allowMockPreview) {
          setListError({
            title: "Forecast detail unavailable",
            message: error instanceof Error
              ? error.message
              : "Unable to load the database-backed forecast.",
          });
        }
      } finally {
        setIsLoadingDetail(false);
      }
    },
    [fixtureDetailMap, allowMockPreview, filters.horizon],
  );

  const handleChangeFilters = React.useCallback(
    (next: Partial<StockoutFiltersState>) => {
      if ("facilityId" in next && !lockSingleFacility) {
        setActiveFacilityId(next.facilityId ?? null);
      }
      if ("medicineId" in next) {
        setMedicineId(next.medicineId ?? null);
      }
      if ("priority" in next && next.priority) {
        setPriority(next.priority);
      }
      if ("conditionStatus" in next && next.conditionStatus) {
        setConditionStatus(next.conditionStatus);
      }
      if ("horizon" in next && next.horizon) {
        setForecastHorizon(next.horizon);
      }
      if ("query" in next && next.query !== undefined) {
        setQuery(next.query);
      }
    },
    [lockSingleFacility, setActiveFacilityId, setForecastHorizon],
  );

  const handleResetFilters = React.useCallback(() => {
    if (!lockSingleFacility) setActiveFacilityId(null);
    setMedicineId(null);
    setPriority("ALL");
    setConditionStatus("ALL");
    setForecastHorizon(14);
    setQuery("");
  }, [lockSingleFacility, setActiveFacilityId, setForecastHorizon]);

  const handleRecalculate = React.useCallback(async () => {
    setRecalcBusy(true);
    setRecalcStatus(null);
    try {
      const result = await recalculateStockoutForecasts({
        facilityIds: effectiveFacilityId ? [effectiveFacilityId] : undefined,
        medicineIds: medicineId ? [medicineId] : undefined,
      });
      setRecalcStatus(result.message);
      if (result.status === "COMPLETED") {
        endpointUnavailableRef.current = false;
        const refreshed = await fetchStockoutRisks(filters, initialRiskItems, {
          allowMockFallback: allowMockPreview,
        });
        setAllItems(
          refreshed.meta.source === "MOCK_PREVIEW"
            ? initialRiskItems
            : refreshed.items,
        );
        setQueryMeta(refreshed.meta);
      }
    } catch (err) {
      if (err instanceof StockoutApiError) {
        setRecalcStatus(`${err.code}: ${err.message}`);
      } else {
        setRecalcStatus("Unable to reach recalculation service.");
      }
    } finally {
      setRecalcBusy(false);
    }
  }, [effectiveFacilityId, medicineId, filters, initialRiskItems, allowMockPreview]);

  const hasAnyFilter =
    Boolean(effectiveFacilityId && !lockSingleFacility) ||
    Boolean(medicineId) ||
    priority !== "ALL" ||
    conditionStatus !== "ALL" ||
    filters.horizon !== 14 ||
    query.trim().length > 0;

  return (
    <PageContainer
      title="Stockout Intelligence"
      description="Predictive stockout risk monitoring, safety-stock breach detection, confirmed incoming supply tracking, and historical demand diagnostics."
      provenance={queryMeta.source === "MOCK_PREVIEW" ? "SIMULATED" : "ESTIMATED"}
      badge={
        <span className="mb-mono rounded-full border border-[#E2E8F0] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#475569]">
          Clock: {formatUtcDateTime(queryMeta.asOf)}
        </span>
      }
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <ProvenanceBadge provenance="ESTIMATED" />
          <Button
            variant="outline"
            size="sm"
            loading={recalcBusy}
            loadingText="Recalculating..."
            disabled={!canRecalculate || (!isPlatformAdmin && accessibleFacilities.length === 0)}
            title={
              canRecalculate
                ? "Trigger deterministic forecast recalculation via /api/v1/intelligence/recalculate"
                : "Read-only role: recalculation requires Platform Admin or Facility Manager"
            }
            onClick={handleRecalculate}
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
            <span>Recalculate Forecast</span>
          </Button>
        </div>
      }
      banner={
        <div className="space-y-2.5">
          {!isPlatformAdmin && accessibleFacilities.length === 0 ? (
            <ErrorBanner
              tone="critical"
              title="No Active Facility Scope Assigned"
              message="Your account has zero active facility memberships. Stockout records are withheld fail-closed until an administrator grants facility access."
            />
          ) : queryMeta.source === "MOCK_PREVIEW" ? (
            <ErrorBanner
              tone="caution"
              title="Synthetic Pre-Computed Forecast Fixtures Active"
              message={
                queryMeta.notice ??
                "Displaying pre-computed deterministic synthetic fixtures aligned to Phase 1C seed scenarios."
              }
            />
          ) : queryMeta.notice ? (
            <ErrorBanner
              tone="warning"
              title="Intelligence unavailable for some records"
              message={queryMeta.notice}
            />
          ) : null}

          {recalcStatus ? (
            <ErrorBanner
              tone="ai"
              title="Forecast Recalculation Status"
              message={recalcStatus}
            />
          ) : null}
        </div>
      }
    >
      {/* 1. Risk Tier KPIs + 4-State Condition Distinction */}
      <StockoutKpiStrip
        counts={summaryCounts}
        activePriority={priority}
        activeCondition={conditionStatus}
        horizonDays={filters.horizon}
        onSelectPriority={(nextPriority) => setPriority(nextPriority)}
        onSelectCondition={(nextCondition) => setConditionStatus(nextCondition)}
      />

      {/* 2. Medicine, Facility, Risk, Status & Horizon Filters */}
      <StockoutFilterBar
        filters={filters}
        facilities={facilityFilterOptions}
        medicines={medicineFilterOptions}
        totalMatched={filteredItems.length}
        totalAvailable={allItems.length}
        lockSingleFacility={lockSingleFacility}
        onChangeFilters={handleChangeFilters}
        onResetFilters={handleResetFilters}
      />

      {/* 3. Risk-Ranked Operational Table (clicking a row opens detailed prediction) */}
      <section aria-label="Stockout risk table" className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[18px] leading-[26px] font-semibold text-[#0F172A]">
              Stockout Risk Watchlist
            </h2>
            <p className="text-xs text-[#475569]">
              Click any facility-medicine row to open its full prediction drawer,
              charts, confirmed supply timeline, and forecast assumptions.
            </p>
          </div>
          {activeSelectedDetail ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDrawerOpen(true)}
            >
              Open Active Prediction Drawer
            </Button>
          ) : null}
        </div>

        <StockoutRiskTable
          items={filteredItems}
          selectedId={activeSelectedId}
          isLoading={isLoadingList}
          error={listError}
          hasActiveFilters={hasAnyFilter}
          onSelectRow={handleSelectRow}
          onResetFilters={handleResetFilters}
        />
      </section>

      {/* 4. Inline Detailed Prediction Workspace (always visible below table for active selection) */}
      <section
        id="stockout-prediction-detail"
        aria-label="Detailed medicine and facility prediction"
        className="space-y-3 pt-2"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] pt-5">
          <div>
            <h2 className="text-[18px] leading-[26px] font-semibold text-[#0F172A]">
              Detailed Medicine &amp; Facility Prediction
            </h2>
            <p className="text-xs text-[#475569]">
              {activeSelectedDetail
                ? `Inspecting ${activeSelectedDetail.medicine.displayName} at ${activeSelectedDetail.facility.code} (${activeSelectedDetail.facility.name})`
                : "Select a row from the stockout-risk table above to view detailed projections"}
            </p>
          </div>
        </div>

        <StockoutPredictionDetail
          detail={activeSelectedDetail}
          isLoading={isLoadingDetail}
          horizonDays={filters.horizon}
          idPrefix="inline"
        />
      </section>

      {/* 5. Slide-Over Prediction Detail Drawer (opens immediately when clicking any risk row) */}
      {drawerOpen && activeSelectedDetail ? (
        <div
          ref={drawerRef}
          tabIndex={-1}
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={`Detailed prediction for ${activeSelectedDetail.medicine.displayName} at ${activeSelectedDetail.facility.code}`}
        >
          <div
            className="fixed inset-0 bg-slate-950/55 backdrop-blur-[1px]"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 flex h-full w-full max-w-[960px] flex-col border-l border-[#E2E8F0] bg-[#F8FAFC] shadow-xl">
            <div className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-[#E2E8F0] bg-white px-5">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-[#0F172A]">
                  Detailed Prediction · {activeSelectedDetail.facility.code} /{" "}
                  {activeSelectedDetail.medicine.canonicalCode}
                </p>
                <p className="truncate text-xs text-[#64748B]">
                  {activeSelectedDetail.medicine.displayName} — {activeSelectedDetail.facility.name}
                </p>
              </div>
              <button
                ref={closeDrawerBtnRef}
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close detailed prediction drawer"
                className="inline-flex size-8 shrink-0 items-center justify-center rounded-md border border-[#CBD5E1] bg-white text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5">
              <StockoutPredictionDetail
                detail={activeSelectedDetail}
                isLoading={isLoadingDetail}
                horizonDays={filters.horizon}
                idPrefix="drawer"
              />
            </div>
          </div>
        </div>
      ) : null}
    </PageContainer>
  );
}
