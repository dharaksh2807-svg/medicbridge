"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  Download,
  Package,
  Plus,
  RefreshCw,
  Search,
  ShoppingCart,
  Sparkles,
  Truck,
  X,
} from "lucide-react";
import {
  ShellSyncBridge,
  type ShellBridgeState,
} from "@/components/facilities/shell-sync-bridge";
import { Button } from "@/components/shared/button";
import { KpiStatCard } from "@/components/shared/card";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { ErrorBanner, ErrorState } from "@/components/shared/error-state";
import { PageContainer } from "@/components/shared/page-container";
import { KpiRowSkeleton, TableSkeleton } from "@/components/shared/skeletons";
import {
  ColdChainBadge,
  CriticalityBadge,
  DataQualityBadge,
  ProvenanceBadge,
  StatusBadge,
} from "@/components/shared/status-badge";
import type {
  MedicineCriticality,
  ShellFacilitySummary,
} from "@/components/shared/types";
import { cn, formatMinorCurrency } from "@/components/shared/utils";
import {
  canActorCreateOrSubmitPO,
  canActorGenerateRecommendations,
  fetchProcurementCatalogue,
  fetchProcurementRecommendations,
  fetchPurchaseOrders,
  filterProcurementRecommendations,
  filterPurchaseOrders,
  formatUtcDateOnly,
  generateProcurementRecommendations,
  buildProcurementCsv,
  ProcurementApiError,
} from "./api-client";
import { ManualRequisitionModal } from "./manual-requisition-modal";
import {
  InboundConfirmationBadge,
  PurchaseOrderStatusBadge,
  RecommendationReviewBadge,
  TriggerReasonBadge,
} from "./procurement-badges";
import { ProcurementCalculationInspector } from "./procurement-calculation-inspector";
import type {
  FacilityDTO,
  MedicineDTO,
  ProcurementActorScope,
  ProcurementFilterState,
  ProcurementOrderStage,
  ProcurementRecommendationRecord,
  ProcurementRecommendationReviewStatus,
  ProcurementRecommendationsPayload,
  PurchaseOrderDTO,
  PurchaseOrderFilterState,
  PurchaseOrderViewRecord,
  SupplierDTO,
} from "./types";

export interface ProcurementCentreClientProps {
  actorScope: ProcurementActorScope;
  facilities: ShellFacilitySummary[];
  initialRecommendationsPayload?: ProcurementRecommendationsPayload;
  initialPurchaseOrders?: PurchaseOrderViewRecord[];
  initialFilters?: {
    facilityId?: string | null;
    medicineId?: string | null;
    status?: string | null;
    tab?: "recommendations" | "orders";
    q?: string;
    selected?: string | null;
  };
  allowPreviewFallback?: boolean;
}

export function ProcurementCentreClient({
  actorScope,
  facilities,
  initialRecommendationsPayload,
  initialPurchaseOrders,
  initialFilters,
  allowPreviewFallback = false,
}: ProcurementCentreClientProps) {
  const [shellFacilityId, setShellFacilityId] = React.useState<string | null>(
    initialFilters?.facilityId ?? null,
  );
  const [activeTab, setActiveTab] = React.useState<"recommendations" | "orders">(
    initialFilters?.tab ?? "recommendations",
  );

  // Recommendation filters
  const [medicineFilter, setMedicineFilter] = React.useState<string | null>(
    initialFilters?.medicineId ?? null,
  );
  const [reasonCodeFilter, setReasonCodeFilter] = React.useState<string | "ALL">(
    "ALL",
  );
  const [reviewStatusFilter, setReviewStatusFilter] = React.useState<
    ProcurementRecommendationReviewStatus | "ALL"
  >("ALL");
  const [criticalityFilter, setCriticalityFilter] = React.useState<
    MedicineCriticality | "ALL"
  >("ALL");
  const [recSearchQuery, setRecSearchQuery] = React.useState<string>(
    initialFilters?.q ?? "",
  );

  // Purchase Order filters
  const initialPoStatus =
    initialFilters?.status === "DRAFT" ||
    initialFilters?.status === "SUBMITTED" ||
    initialFilters?.status === "APPROVED" ||
    initialFilters?.status === "ORDERED" ||
    initialFilters?.status === "RECEIVED"
      ? initialFilters.status
      : "ALL";

  const [poStageFilter, setPoStageFilter] = React.useState<
    ProcurementOrderStage | "ALL"
  >("ALL");
  const [poRawStatusFilter, setPoRawStatusFilter] = React.useState<
    PurchaseOrderDTO["status"] | "ALL"
  >(initialPoStatus);
  const [poSearchQuery, setPoSearchQuery] = React.useState<string>(
    initialFilters?.q ?? "",
  );

  const [refreshTick, setRefreshTick] = React.useState(0);
  const requestKey = `${shellFacilityId ?? "all"}:${refreshTick}`;

  const [state, setState] = React.useState<{
    key: string;
    recPayload: ProcurementRecommendationsPayload;
    orders: PurchaseOrderViewRecord[];
    catalogue: {
      facilities: FacilityDTO[];
      medicines: MedicineDTO[];
      suppliers: SupplierDTO[];
    };
    error: {
      kind: "error" | "forbidden";
      code: string;
      message: string;
      requestId?: string;
    } | null;
  }>(() => ({
    key:
      initialRecommendationsPayload && initialPurchaseOrders
        ? requestKey
        : "__initial__",
    recPayload: initialRecommendationsPayload ?? {
      asOf: actorScope.scenarioAsOf,
      currency: "INR",
      recommendations: [],
      dataSource: "api",
    },
    orders: initialPurchaseOrders ?? [],
    catalogue: {
      facilities: facilities.map((f) => ({
        id: f.id,
        code: f.code,
        name: f.name,
        type: f.type,
        status: f.status,
        latitude: null,
        longitude: null,
        address: null,
        storageCapabilities: f.storageCapabilities,
      })),
      medicines: [],
      suppliers: [],
    },
    error: null,
  }));

  const [selectedRecId, setSelectedRecId] = React.useState<string | null>(
    initialFilters?.selected ?? null,
  );
  const [generating, setGenerating] = React.useState(false);
  const [generateBanner, setGenerateBanner] = React.useState<{
    tone: "caution" | "warning" | "critical";
    title: string;
    message: string;
  } | null>(null);
  const [manualModalOpen, setManualModalOpen] = React.useState(false);

  const loading =
    !(initialRecommendationsPayload && initialPurchaseOrders) &&
    state.key !== requestKey;

  const handleShellSync = React.useCallback(
    (shell: ShellBridgeState) => {
      if (shell.activeFacilityId !== shellFacilityId) {
        setShellFacilityId(shell.activeFacilityId);
      }
    },
    [shellFacilityId],
  );

  const withShellParams = React.useCallback(
    (href: string) => {
      if (!shellFacilityId) return href;
      const [path, query] = href.split("?");
      const qs = new URLSearchParams(query ?? "");
      if (!qs.has("facilityId")) qs.set("facilityId", shellFacilityId);
      return `${path}?${qs.toString()}`;
    },
    [shellFacilityId],
  );

  React.useEffect(() => {
    if (initialRecommendationsPayload && initialPurchaseOrders) return;
    let cancelled = false;

    Promise.all([
      fetchProcurementRecommendations({
        scope: actorScope,
        facilityId: shellFacilityId,
        allowPreviewFallback,
      }),
      fetchProcurementCatalogue(),
    ])
      .then(async ([recPayload, catalogue]) => {
        const poResult = await fetchPurchaseOrders({
          facilityId: shellFacilityId,
          catalogue,
          pageSize: 100,
        });
        if (cancelled) return;
        setState({
          key: requestKey,
          recPayload,
          orders: poResult.orders,
          catalogue,
          error: null,
        });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (error instanceof ProcurementApiError) {
          setState((prev) => ({
            ...prev,
            key: requestKey,
            error: {
              kind: error.status === 403 ? "forbidden" : "error",
              code: error.code,
              message: error.message,
              requestId: error.requestId,
            },
          }));
        } else {
          setState((prev) => ({
            ...prev,
            key: requestKey,
            error: {
              kind: "error",
              code: "INTERNAL_ERROR",
              message: "Unable to load Procurement Intelligence Centre.",
            },
          }));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    actorScope,
    allowPreviewFallback,
    initialPurchaseOrders,
    initialRecommendationsPayload,
    requestKey,
    shellFacilityId,
  ]);

  const reloadData = React.useCallback(() => {
    setRefreshTick((t) => t + 1);
  }, []);

  const recFilters: ProcurementFilterState = React.useMemo(
    () => ({
      facilityId: shellFacilityId,
      medicineId: medicineFilter,
      reasonCode: reasonCodeFilter,
      reviewStatus: reviewStatusFilter,
      criticality: criticalityFilter,
      searchQuery: recSearchQuery,
    }),
    [
      shellFacilityId,
      medicineFilter,
      reasonCodeFilter,
      reviewStatusFilter,
      criticalityFilter,
      recSearchQuery,
    ],
  );

  const filteredRecommendations = React.useMemo(
    () =>
      filterProcurementRecommendations(
        state.recPayload.recommendations,
        recFilters,
      ),
    [state.recPayload.recommendations, recFilters],
  );

  const poFilters: PurchaseOrderFilterState = React.useMemo(
    () => ({
      facilityId: shellFacilityId,
      stage: poStageFilter,
      rawStatus: poRawStatusFilter,
      supplierId: null,
      searchQuery: poSearchQuery,
    }),
    [shellFacilityId, poStageFilter, poRawStatusFilter, poSearchQuery],
  );

  const filteredOrders = React.useMemo(
    () => filterPurchaseOrders(state.orders, poFilters),
    [state.orders, poFilters],
  );

  const activeRecommendation = React.useMemo(() => {
    if (filteredRecommendations.length === 0) return null;
    if (selectedRecId) {
      const exact = filteredRecommendations.find((r) => r.id === selectedRecId);
      if (exact) return exact;
    }
    return filteredRecommendations[0];
  }, [filteredRecommendations, selectedRecId]);

  const kpis = React.useMemo(() => {
    const recs = filteredRecommendations;
    const needingOrder = recs.filter(
      (r) =>
        r.recommendation.suggestedOrderQuantity > 0 &&
        r.reviewStatus !== "DISMISSED",
    );
    const totalUnits = needingOrder.reduce(
      (sum, r) => sum + r.recommendation.suggestedOrderQuantity,
      0,
    );
    const totalSpendMinor = needingOrder.reduce(
      (sum, r) => sum + (r.recommendation.estimatedCostMinor ?? 0),
      0,
    );
    const excludedUnapprovedUnits = recs.reduce(
      (sum, r) =>
        sum + r.unapprovedTransfersQuantity + r.unapprovedOrdersQuantity,
      0,
    );

    const proposedCount = state.orders.filter(
      (o) => o.stage === "PROPOSED",
    ).length;
    const approvedCount = state.orders.filter(
      (o) => o.stage === "APPROVED",
    ).length;
    const dispatchedCount = state.orders.filter(
      (o) => o.stage === "DISPATCHED",
    ).length;
    const receivedCount = state.orders.filter(
      (o) => o.stage === "RECEIVED",
    ).length;

    return {
      needingOrderCount: needingOrder.length,
      totalUnits,
      totalSpendMinor,
      excludedUnapprovedUnits,
      proposedCount,
      approvedCount,
      dispatchedCount,
      receivedCount,
    };
  }, [filteredRecommendations, state.orders]);

  const canGenerate = canActorGenerateRecommendations(
    actorScope,
    shellFacilityId,
  );
  const canCreateAnyPO = React.useMemo(
    () =>
      actorScope.isAdmin ||
      facilities.some((f) => canActorCreateOrSubmitPO(actorScope, f.id)),
    [actorScope, facilities],
  );

  async function handleGenerateRecommendations() {
    const targetFacilityIds = shellFacilityId
      ? [shellFacilityId]
      : facilities
          .filter((f) => canActorGenerateRecommendations(actorScope, f.id))
          .map((f) => f.id);
    if (targetFacilityIds.length === 0 || !canGenerate) return;
    setGenerating(true);
    setGenerateBanner(null);

    try {
      const results = await Promise.all(
        targetFacilityIds.map((fid) =>
          generateProcurementRecommendations({
            scope: actorScope,
            facilityId: fid,
            medicineIds: medicineFilter ? [medicineFilter] : undefined,
            allowPreviewFallback,
          }),
        ),
      );

      if (shellFacilityId && results[0]) {
        const generated = results[0];
        setState((prev) => ({
          ...prev,
          recPayload: generated,
        }));
        setGenerateBanner({
          tone: generated.dataSource === "api" ? "caution" : "warning",
          title:
            generated.dataSource === "api"
              ? "Procurement Recommendations Generated"
              : "Recommendation Generation Preview",
          message:
            generated.dataSource === "api"
              ? `Refreshed ${generated.recommendations.length} deterministic replenishment recommendations.`
              : generated.endpointStatusNote ??
                "POST /api/v1/procurement/recommendations/generate is awaiting backend mount.",
        });
      } else {
        const refreshed = await fetchProcurementRecommendations({
          scope: actorScope,
          facilityId: shellFacilityId,
          allowPreviewFallback,
        });
        setState((prev) => ({
          ...prev,
          recPayload: refreshed,
        }));
        const totalGenerated = results.reduce(
          (sum, r) => sum + r.recommendations.length,
          0,
        );
        setGenerateBanner({
          tone: refreshed.dataSource === "api" ? "caution" : "warning",
          title:
            refreshed.dataSource === "api"
              ? "Procurement Recommendations Generated"
              : "Recommendation Generation Preview",
          message:
            refreshed.dataSource === "api"
              ? `Refreshed ${refreshed.recommendations.length} network replenishment recommendations across ${targetFacilitiesCount(targetFacilityIds)} authorised facilities (${totalGenerated} recalculated).`
              : refreshed.endpointStatusNote ??
                "POST /api/v1/procurement/recommendations/generate is awaiting backend mount.",
        });
      }
    } catch (error) {
      if (error instanceof ProcurementApiError) {
        setGenerateBanner({
          tone: "critical",
          title: `Generation Failed (${error.code})`,
          message: error.message,
        });
      }
    } finally {
      setGenerating(false);
    }
  }

  function targetFacilitiesCount(ids: string[]) {
    return ids.length;
  }

  function handleExportCsv() {
    const csv = buildProcurementCsv(filteredRecommendations);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `medibridge-procurement-plan-${state.recPayload.asOf.slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  function handleOrderCreatedFromInspector(
    po: PurchaseOrderDTO,
    submitted: boolean,
  ) {
    setState((prev) => ({
      ...prev,
      recPayload: {
        ...prev.recPayload,
        recommendations: prev.recPayload.recommendations.map((r) =>
          r.facility.id === po.facilityId &&
          po.lines.some((l) => l.medicineId === r.medicine.id)
            ? {
                ...r,
                reviewStatus: submitted ? "SUBMITTED" : "DRAFTED",
                linkedPurchaseOrderId: po.id,
              }
            : r,
        ),
      },
    }));
    reloadData();
  }

  function handleRecommendationDismissed(
    recId: string,
    reason: string,
    category: string,
  ) {
    setState((prev) => ({
      ...prev,
      recPayload: {
        ...prev.recPayload,
        recommendations: prev.recPayload.recommendations.map((r) =>
          r.id === recId
            ? {
                ...r,
                reviewStatus: "DISMISSED",
                rejectionNote: {
                  category,
                  reason,
                  rejectedAt: actorScope.scenarioAsOf,
                  rejectedByUserId: actorScope.userId,
                },
              }
            : r,
        ),
      },
    }));
  }

  const allReasonCodes = React.useMemo(() => {
    const set = new Set<string>();
    for (const r of state.recPayload.recommendations) {
      for (const code of r.recommendation.reasonCodes) {
        set.add(code);
      }
    }
    return Array.from(set).sort();
  }, [state.recPayload.recommendations]);

  const recommendationColumns: DataTableColumn<ProcurementRecommendationRecord>[] =
    React.useMemo(
      () => [
        {
          id: "medicine",
          header: "Medicine & Facility",
          sortable: true,
          sortValue: (r) => `${r.facility.code}-${r.medicine.displayName}`,
          renderCell: (r) => (
            <div className="min-w-0 space-y-1 sm:min-w-[200px]">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-[#0F172A]">
                  {r.medicine.displayName}
                </span>
                <CriticalityBadge
                  criticality={r.medicine.criticality}
                  compact
                />
                {r.medicine.storageRequirements.some((s) =>
                  s.toUpperCase().includes("COLD"),
                ) ? (
                  <ColdChainBadge requirement="COLD_CHAIN" compact />
                ) : null}
              </div>
              <p className="text-xs text-[#475569]">
                <strong className="text-[#0F172A]">{r.facility.code}</strong> ·{" "}
                {r.facility.name}
              </p>
              <div className="flex flex-wrap gap-1">
                {r.recommendation.reasonCodes.slice(0, 2).map((code) => (
                  <TriggerReasonBadge key={code} code={code} />
                ))}
              </div>
            </div>
          ),
        },
        {
          id: "usable",
          header: "Usable",
          align: "right",
          numeric: true,
          sortable: true,
          sortValue: (r) => r.recommendation.usableAvailableQuantity,
          renderCell: (r) => (
            <div>
              <span className="font-semibold text-[#0F172A]">
                {r.recommendation.usableAvailableQuantity.toLocaleString("en-US")}
              </span>
              <p className="text-[11px] text-[#475569]">
                Safety {r.recommendation.safetyStockQuantity}
              </p>
            </div>
          ),
        },
        {
          id: "projected",
          header: "Projected / ADU",
          align: "right",
          numeric: true,
          sortable: true,
          sortValue: (r) => r.projectedStockAtLeadTime ?? -1,
          renderCell: (r) => (
            <div className="flex flex-col items-end gap-1">
              <span className="font-semibold text-[#0F172A]">
                {r.projectedStockAtLeadTime !== null
                  ? r.projectedStockAtLeadTime.toLocaleString("en-US")
                  : "Pending"}
              </span>
              <span className="text-[11px] text-[#475569]">
                {r.averageDailyUsage !== null
                  ? `ADU ${r.averageDailyUsage}/d`
                  : "ADU unknown"}
              </span>
              <DataQualityBadge quality={r.dataQuality} compact />
            </div>
          ),
        },
        {
          id: "inbound",
          header: "Inbound Supply",
          renderCell: (r) => (
            <div className="space-y-1 text-xs">
              <div className="mb-tabular flex items-center gap-2 text-[#166534]">
                <span>Orders: +{r.confirmedIncomingOrdersQuantity}</span>
                <span>Transfers: +{r.approvedIncomingTransfersQuantity}</span>
              </div>
              {r.unapprovedTransfersQuantity > 0 ||
              r.unapprovedOrdersQuantity > 0 ? (
                <StatusBadge
                  tone="warning"
                  label={`Excluded: ${r.unapprovedTransfersQuantity + r.unapprovedOrdersQuantity} unapproved`}
                  icon={AlertTriangle}
                  dashed
                  compact
                />
              ) : (
                <span className="text-[11px] text-[#64748B]">
                  No unapproved inbound
                </span>
              )}
            </div>
          ),
        },
        {
          id: "suggested",
          header: "Suggested Order",
          align: "right",
          numeric: true,
          sortable: true,
          sortValue: (r) => r.recommendation.suggestedOrderQuantity,
          renderCell: (r) => (
            <div>
              <span className="font-bold text-[#1E40AF]">
                {r.recommendation.suggestedOrderQuantity.toLocaleString("en-US")}{" "}
                {r.medicine.unitOfMeasure}
              </span>
              <p className="text-[11px] text-[#475569]">
                {r.suggestedProcurementDate
                  ? `Order by ${formatUtcDateOnly(r.suggestedProcurementDate)}`
                  : r.recommendation.suggestedOrderQuantity === 0
                    ? "No order needed"
                    : "Schedule pending"}
              </p>
            </div>
          ),
        },
        {
          id: "supplier",
          header: "Supplier & Cost",
          renderCell: (r) => {
            const sup =
              r.supplierOptions.find(
                (s) => s.supplierId === r.recommendation.supplierId,
              ) ?? r.supplierOptions[0];
            return (
              <div className="space-y-0.5 text-xs">
                <p className="font-medium text-[#0F172A]">
                  {sup ? `${sup.supplierCode} (${sup.leadTimeDays}d)` : "Unassigned"}
                </p>
                <p className="mb-tabular font-semibold text-[#0F172A]">
                  {formatMinorCurrency(
                    r.recommendation.estimatedCostMinor,
                    r.recommendation.currency ?? "INR",
                  )}
                </p>
              </div>
            );
          },
        },
        {
          id: "status",
          header: "Status",
          renderCell: (r) => (
            <div className="flex flex-col items-start gap-1.5">
              <RecommendationReviewBadge status={r.reviewStatus} compact />
              <Link
                href={withShellParams(`/procurement/${r.id}?kind=recommendation`)}
                onClick={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#2563EB] hover:underline"
              >
                <span>Detail</span>
                <ArrowUpRight className="size-3" aria-hidden="true" />
              </Link>
            </div>
          ),
        },
      ],
      [withShellParams],
    );

  const poColumns: DataTableColumn<PurchaseOrderViewRecord>[] = React.useMemo(
    () => [
      {
        id: "code",
        header: "Order Ref",
        mono: true,
        sortable: true,
        sortValue: (o) => o.code,
        renderCell: (o) => (
          <Link
            href={withShellParams(`/procurement/${o.order.id}?kind=po`)}
            className="font-semibold text-[#2563EB] hover:underline"
          >
            {o.code}
          </Link>
        ),
      },
      {
        id: "facility",
        header: "Facility & Medicine",
        renderCell: (o) => (
          <div className="min-w-0 sm:min-w-[190px]">
            <p className="font-semibold text-[#0F172A]">
              {o.facility?.code ?? o.order.facilityId.slice(0, 8)} ·{" "}
              {o.lines[0]?.medicine?.displayName ??
                `${o.lines.length} medicine line(s)`}
            </p>
            <p className="text-[11px] text-[#475569]">
              {o.facility?.name ?? "Authorized facility"}
            </p>
          </div>
        ),
      },
      {
        id: "supplier",
        header: "Supplier & Lead Time",
        renderCell: (o) => (
          <div>
            <p className="font-medium text-[#0F172A]">
              {o.supplier?.name ?? o.order.supplierId.slice(0, 8)}
            </p>
            <p className="text-[11px] text-[#475569]">
              {o.supplier
                ? `${o.supplier.code} · ${o.supplier.leadTimeDays}d lead`
                : "Supplier"}
            </p>
          </div>
        ),
      },
      {
        id: "stage",
        header: "Order Lifecycle",
        sortable: true,
        sortValue: (o) => o.order.status,
        renderCell: (o) => (
          <div className="space-y-1">
            <PurchaseOrderStatusBadge
              status={o.order.status}
              partiallyReceived={o.totalReceived > 0 && o.totalRemaining > 0}
              compact
            />
            <div>
              <InboundConfirmationBadge
                confirmed={o.isConfirmedInbound}
                statusLabel={
                  o.order.status === "RECEIVED"
                    ? "Completed"
                    : o.isConfirmedInbound
                      ? "Confirmed Inbound"
                      : "Unconfirmed · Excluded"
                }
                compact
              />
            </div>
          </div>
        ),
      },
      {
        id: "progress",
        header: "Received / Ordered",
        align: "right",
        numeric: true,
        renderCell: (o) => (
          <div>
            <span className="font-semibold text-[#0F172A]">
              {o.totalReceived} / {o.totalOrdered}
            </span>
            <p className="text-[11px] text-[#475569]">
              {o.totalRemaining} remaining
            </p>
          </div>
        ),
      },
      {
        id: "eta",
        header: "Expected Delivery",
        renderCell: (o) => (
          <span className="mb-tabular text-xs text-[#334155]">
            {formatUtcDateOnly(o.order.expectedDeliveryAt)}
          </span>
        ),
      },
      {
        id: "cost",
        header: "Subtotal",
        align: "right",
        numeric: true,
        sortable: true,
        sortValue: (o) => o.order.subtotalMinor,
        renderCell: (o) => (
          <div>
            <span className="font-semibold text-[#0F172A]">
              {formatMinorCurrency(o.order.subtotalMinor, o.order.currency)}
            </span>
            <p className="text-[11px] text-[#475569]">SYNTHETIC</p>
          </div>
        ),
      },
      {
        id: "action",
        header: "Action",
        align: "right",
        renderCell: (o) => (
          <Button variant="outline" size="xs" asChild>
            <Link href={withShellParams(`/procurement/${o.order.id}?kind=po`)}>
              <span>Track / Manage</span>
              <ArrowUpRight className="size-3" aria-hidden="true" />
            </Link>
          </Button>
        ),
      },
    ],
    [withShellParams],
  );

  return (
    <PageContainer
      title="Procurement Intelligence Centre"
      description="Replenishment recommendations, supplier lead-time & cost comparison, inbound supply segregation, and live purchase order lifecycle tracking."
      provenance={state.recPayload.dataSource === "api" ? "ESTIMATED" : "SIMULATED"}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportCsv}
            disabled={filteredRecommendations.length === 0}
          >
            <Download className="size-3.5" aria-hidden="true" />
            <span>Export Plan CSV</span>
          </Button>
          {canCreateAnyPO ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setManualModalOpen(true)}
            >
              <Plus className="size-3.5" aria-hidden="true" />
              <span>New Purchase Request</span>
            </Button>
          ) : null}
          <Button
            variant="default"
            size="sm"
            disabled={!canGenerate || generating}
            loading={generating}
            loadingText="Generating..."
            onClick={handleGenerateRecommendations}
          >
            <Sparkles className="size-3.5" aria-hidden="true" />
            <span>Generate Recommendations</span>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={reloadData}
            disabled={loading}
            aria-label="Refresh procurement data"
          >
            <RefreshCw
              className={cn("size-3.5", loading && "animate-spin")}
              aria-hidden="true"
            />
          </Button>
        </div>
      }
      banner={
        state.recPayload.dataSource === "mock_preview" ? (
          <ErrorBanner
            tone="caution"
            title="Recommendations Preview Active · Purchase Orders & Suppliers Live"
            message={
              state.recPayload.endpointStatusNote ??
              "Displaying typed static ProcurementRecommendationDTO previews while recommendation endpoints await Phase 4 integration. Purchase orders and supplier catalogs operate live against PostgreSQL."
            }
          />
        ) : undefined
      }
    >
      <ShellSyncBridge
        breadcrumbKey="/procurement"
        breadcrumbLabel="Procurement Centre"
        onSync={handleShellSync}
      />

      {generateBanner ? (
        <ErrorBanner
          tone={generateBanner.tone}
          title={generateBanner.title}
          message={generateBanner.message}
        />
      ) : null}

      {state.error ? (
        <ErrorState
          kind={state.error.kind}
          code={state.error.code}
          message={state.error.message}
          requestId={state.error.requestId}
          onRetry={reloadData}
        />
      ) : loading ? (
        <div className="space-y-4">
          <KpiRowSkeleton count={4} />
          <TableSkeleton rows={6} columns={7} />
        </div>
      ) : (
        <>
          {/* 4 Procurement KPI Cards */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiStatCard
              label="Medicines Needing Replenishment"
              value={kpis.needingOrderCount}
              sublabel={`${kpis.totalUnits.toLocaleString("en-US")} total suggested units`}
              tone={kpis.needingOrderCount > 0 ? "warning" : "healthy"}
              provenance={
                state.recPayload.dataSource === "api" ? "ESTIMATED" : "SIMULATED"
              }
              icon={ShoppingCart}
            />
            <KpiStatCard
              label="Estimated Replenishment Spend"
              value={formatMinorCurrency(kpis.totalSpendMinor, "INR")}
              sublabel="Synthetic supplier catalog rates"
              tone="neutral"
              provenance="SIMULATED"
              icon={Package}
            />
            <KpiStatCard
              label="Purchase Order Pipeline (Live)"
              value={state.orders.length}
              sublabel={`${kpis.proposedCount} Proposed · ${kpis.approvedCount} Approved · ${kpis.dispatchedCount} Dispatched · ${kpis.receivedCount} Received`}
              tone="surplus"
              provenance="VERIFIED"
              icon={Truck}
            />
            <KpiStatCard
              label="Excluded Unconfirmed Supply"
              value={kpis.excludedUnapprovedUnits}
              unit="units"
              sublabel="Unapproved transfers & draft/submitted POs (0 counted)"
              tone={kpis.excludedUnapprovedUnits > 0 ? "caution" : "healthy"}
              provenance="VERIFIED"
              icon={AlertTriangle}
            />
          </div>

          {/* Primary Mode Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] pb-2">
            <div role="tablist" aria-label="Procurement views" className="flex flex-wrap gap-2">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "recommendations"}
                onClick={() => setActiveTab("recommendations")}
                className={cn(
                  "inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-sm font-medium transition-colors",
                  activeTab === "recommendations"
                    ? "bg-[#1E40AF] text-white"
                    : "bg-white text-[#475569] border border-[#E2E8F0] hover:bg-[#F8FAFC]",
                )}
              >
                <Sparkles className="size-4" aria-hidden="true" />
                <span>
                  Replenishment Recommendations ({filteredRecommendations.length})
                </span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "orders"}
                onClick={() => setActiveTab("orders")}
                className={cn(
                  "inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-sm font-medium transition-colors",
                  activeTab === "orders"
                    ? "bg-[#1E40AF] text-white"
                    : "bg-white text-[#475569] border border-[#E2E8F0] hover:bg-[#F8FAFC]",
                )}
              >
                <Truck className="size-4" aria-hidden="true" />
                <span>
                  Purchase Orders & Tracking ({state.orders.length})
                </span>
                <ProvenanceBadge provenance="VERIFIED" compact />
              </button>
            </div>
          </div>

          {activeTab === "recommendations" ? (
            <div className="space-y-5">
              {/* Filter Bar */}
              <div className="flex flex-wrap items-center gap-2.5 rounded-lg border border-[#E2E8F0] bg-white p-3.5">
                <div className="relative w-full min-w-0 sm:min-w-[220px] sm:flex-1">
                  <Search
                    className="pointer-events-none absolute top-2.5 left-3 size-4 text-[#475569]"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    aria-label="Search replenishment recommendations"
                    value={recSearchQuery}
                    onChange={(e) => setRecSearchQuery(e.target.value)}
                    placeholder="Search medicine, facility, supplier, or reason..."
                    className="h-9 w-full rounded-md border border-[#CBD5E1] bg-white pr-3 pl-9 text-xs text-[#0F172A] placeholder:text-[#475569] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
                  />
                </div>

                <select
                  aria-label="Filter by trigger reason"
                  value={reasonCodeFilter}
                  onChange={(e) => setReasonCodeFilter(e.target.value)}
                  className="h-9 w-full max-w-full rounded-md border border-[#CBD5E1] bg-white px-2.5 text-xs text-[#0F172A] sm:w-auto"
                >
                  <option value="ALL">All Trigger Reasons</option>
                  {allReasonCodes.map((code) => (
                    <option key={code} value={code}>
                      {code.replaceAll("_", " ")}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter by review status"
                  value={reviewStatusFilter}
                  onChange={(e) =>
                    setReviewStatusFilter(
                      e.target.value as
                        | ProcurementRecommendationReviewStatus
                        | "ALL",
                    )
                  }
                  className="h-9 w-full max-w-full rounded-md border border-[#CBD5E1] bg-white px-2.5 text-xs text-[#0F172A] sm:w-auto"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="RECOMMENDED">Recommended</option>
                  <option value="DRAFTED">Proposed · Drafted</option>
                  <option value="SUBMITTED">Proposed · Submitted</option>
                  <option value="ORDERED">Confirmed Order</option>
                  <option value="DISMISSED">Dismissed</option>
                </select>

                <select
                  aria-label="Filter by medicine criticality"
                  value={criticalityFilter}
                  onChange={(e) =>
                    setCriticalityFilter(
                      e.target.value as MedicineCriticality | "ALL",
                    )
                  }
                  className="h-9 w-full max-w-full rounded-md border border-[#CBD5E1] bg-white px-2.5 text-xs text-[#0F172A] sm:w-auto"
                >
                  <option value="ALL">All Criticalities</option>
                  <option value="CRITICAL">Critical</option>
                  <option value="HIGH">High</option>
                  <option value="NORMAL">Normal</option>
                  <option value="LOW">Low</option>
                </select>

                {medicineFilter ||
                reasonCodeFilter !== "ALL" ||
                reviewStatusFilter !== "ALL" ||
                criticalityFilter !== "ALL" ||
                recSearchQuery ? (
                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={() => {
                      setMedicineFilter(null);
                      setReasonCodeFilter("ALL");
                      setReviewStatusFilter("ALL");
                      setCriticalityFilter("ALL");
                      setRecSearchQuery("");
                    }}
                  >
                    <X className="size-3.5" aria-hidden="true" />
                    <span>Reset</span>
                  </Button>
                ) : null}
              </div>

              {/* Recommendations Table */}
              <DataTable
                data={filteredRecommendations}
                columns={recommendationColumns}
                getRowId={(r) => r.id}
                selectedRowId={activeRecommendation?.id ?? null}
                onRowClick={(r) => setSelectedRecId(r.id)}
                clientPagination
                defaultPageSize={10}
                caption="Procurement replenishment recommendations"
                emptyState={
                  state.recPayload.recommendations.length === 0
                    ? {
                        variant: "healthy",
                        title: "No external procurement needed",
                        description:
                          "Network inventory, confirmed orders, and approved transfers cover projected demand for the selected facility scope.",
                      }
                    : {
                        variant: "filtered",
                        title: "No procurement recommendations match filters",
                        description:
                          "Clear or adjust active filters to inspect other replenishment candidates.",
                      }
                }
              />

              {/* Calculation & Action Inspector */}
              {activeRecommendation ? (
                <div className="space-y-2 pt-2">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold uppercase tracking-[0.04em] text-[#475569]">
                      Selected Replenishment Calculation & Order Builder
                    </h2>
                    <span className="text-xs text-[#64748B]">
                      Click any row above to inspect calculation or open{" "}
                      <Link
                        href={withShellParams(
                          `/procurement/${activeRecommendation.id}?kind=recommendation`,
                        )}
                        className="font-medium text-[#2563EB] hover:underline"
                      >
                        full detail page
                      </Link>
                    </span>
                  </div>
                  <ProcurementCalculationInspector
                    key={activeRecommendation.id}
                    record={activeRecommendation}
                    scope={actorScope}
                    variant="split"
                    withShellParams={withShellParams}
                    onOrderCreated={handleOrderCreatedFromInspector}
                    onRecommendationDismissed={handleRecommendationDismissed}
                  />
                </div>
              ) : null}
            </div>
          ) : (
            <div className="space-y-4">
              {/* 4-Stage Pipeline Filter Pills explicitly distinguishing Proposed / Approved / Dispatched / Received */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E2E8F0] bg-white p-3.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      {
                        key: "ALL",
                        label: `All (${state.orders.length})`,
                      },
                      {
                        key: "PROPOSED",
                        label: `Proposed · Draft/Submitted (${kpis.proposedCount})`,
                      },
                      {
                        key: "APPROVED",
                        label: `Approved (${kpis.approvedCount})`,
                      },
                      {
                        key: "DISPATCHED",
                        label: `Dispatched / Ordered (${kpis.dispatchedCount})`,
                      },
                      {
                        key: "RECEIVED",
                        label: `Received (${kpis.receivedCount})`,
                      },
                    ] as const
                  ).map((stage) => {
                    const active = poStageFilter === stage.key;
                    return (
                      <button
                        key={stage.key}
                        type="button"
                        onClick={() => setPoStageFilter(stage.key)}
                        className={cn(
                          "rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors",
                          active
                            ? "border-[#2563EB] bg-[#EFF6FF] text-[#1E40AF]"
                            : "border-[#E2E8F0] bg-white text-[#475569] hover:bg-[#F8FAFC]",
                        )}
                      >
                        {stage.label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative w-full min-w-0 sm:w-auto sm:min-w-[200px]">
                    <Search
                      className="pointer-events-none absolute top-2.5 left-3 size-3.5 text-[#475569]"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      aria-label="Search purchase orders"
                      value={poSearchQuery}
                      onChange={(e) => setPoSearchQuery(e.target.value)}
                      placeholder="Search PO, supplier, medicine..."
                      className="h-8 w-full rounded-md border border-[#CBD5E1] bg-white pr-3 pl-8 text-xs text-[#0F172A] placeholder:text-[#475569]"
                    />
                  </div>
                  <select
                    aria-label="Filter by raw PO status"
                    value={poRawStatusFilter}
                    onChange={(e) =>
                      setPoRawStatusFilter(
                        e.target.value as PurchaseOrderDTO["status"] | "ALL",
                      )
                    }
                    className="h-8 rounded-md border border-[#CBD5E1] bg-white px-2 text-xs text-[#0F172A]"
                  >
                    <option value="ALL">All DB Statuses</option>
                    <option value="DRAFT">DRAFT (Proposed)</option>
                    <option value="SUBMITTED">SUBMITTED (Proposed)</option>
                    <option value="APPROVED">APPROVED (Confirmed)</option>
                    <option value="ORDERED">ORDERED (Dispatched)</option>
                    <option value="RECEIVED">RECEIVED</option>
                  </select>
                </div>
              </div>

              <DataTable
                data={filteredOrders}
                columns={poColumns}
                getRowId={(o) => o.order.id}
                clientPagination
                defaultPageSize={25}
                caption="Purchase orders and lifecycle tracking"
                emptyState={{
                  variant: state.orders.length === 0 ? "default" : "filtered",
                  title:
                    state.orders.length === 0
                      ? "No purchase orders in facility scope"
                      : "No purchase orders match active stage filters",
                  description:
                    state.orders.length === 0
                      ? "Create a new purchase request from Replenishment Recommendations or the New Purchase Request button."
                      : "Reset stage or status filters to view all purchase orders.",
                }}
              />
            </div>
          )}
        </>
      )}

      <ManualRequisitionModal
        open={manualModalOpen}
        onClose={() => setManualModalOpen(false)}
        scope={actorScope}
        facilities={state.catalogue.facilities}
        medicines={state.catalogue.medicines}
        suppliers={state.catalogue.suppliers}
        defaultFacilityId={shellFacilityId}
        defaultMedicineId={medicineFilter}
        onCreated={() => {
          setActiveTab("orders");
          reloadData();
        }}
      />
    </PageContainer>
  );
}
