"use client";

import * as React from "react";
import Link from "next/link";
import {
  Activity,
  ArrowLeft,
  ArrowLeftRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  Lock,
  MapPin,
  Package,
  Route,
  Search,
  ShieldAlert,
  TrendingDown,
} from "lucide-react";
import { Button } from "@/components/shared/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  KpiStatCard,
} from "@/components/shared/card";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { ErrorBanner, ErrorState } from "@/components/shared/error-state";
import { PageContainer } from "@/components/shared/page-container";
import {
  ColdChainBadge,
  CriticalityBadge,
  DataQualityBadge,
  ProvenanceBadge,
  RouteSourceBadge,
  StatusBadge,
  TransferStatusBadge,
  UrgencyTierBadge,
} from "@/components/shared/status-badge";
import { cn, formatMinorCurrency } from "@/components/shared/utils";
import { ConsumptionHistoryChart } from "./consumption-history-chart";
import { FacilityHealthBadge, FacilityTypeBadge } from "./facility-badges";
import {
  buildDirectoryRecordFromMetadata,
  fetchFacilityLedgerFromApi,
  fetchLiveFacilitiesDirectoryFromApi,
  fetchLiveFacilityDetailPatch,
} from "./live-hydration";
import { ShellSyncBridge, type ShellBridgeState } from "./shell-sync-bridge";
import type {
  FacilityDTO,
  FacilityExpiryAlert,
  FacilityMedicineStockRow,
  FacilityOperationalDetail,
  FacilityShortageAlert,
  FacilityTransferRow,
  LedgerEntryDTO,
  PrincipalViewScope,
} from "./types";

export type FacilityDetailTab =
  | "overview"
  | "stock"
  | "shortages"
  | "expiry"
  | "consumption"
  | "transfers";

function parseTab(raw?: string): FacilityDetailTab {
  if (
    raw === "stock" ||
    raw === "shortages" ||
    raw === "expiry" ||
    raw === "consumption" ||
    raw === "transfers"
  ) {
    return raw;
  }
  return "overview";
}

interface FacilityDetailViewProps {
  facilityIdOrCode: string;
  initialFacilities?: FacilityDTO[];
  initialDetail?: FacilityOperationalDetail | null;
  principalScope: PrincipalViewScope;
  initialTab?: string;
}

export function FacilityDetailView({
  facilityIdOrCode,
  initialFacilities,
  initialDetail = null,
  principalScope,
  initialTab,
}: FacilityDetailViewProps) {
  const [facilities, setFacilities] = React.useState<FacilityDTO[]>(
    () => initialFacilities ?? [],
  );
  const [facilitiesLoaded, setFacilitiesLoaded] = React.useState(
    initialFacilities !== undefined,
  );
  const [activeTab, setActiveTab] = React.useState<FacilityDetailTab>(() =>
    parseTab(initialTab),
  );
  const [stockSearch, setStockSearch] = React.useState("");
  const [stockStatusFilter, setStockStatusFilter] = React.useState<
    "ALL" | "SHORTAGE" | "EXPIRY_RISK" | "SURPLUS" | "HEALTHY"
  >("ALL");
  const [transferDirectionFilter, setTransferDirectionFilter] = React.useState<
    "ALL" | "INCOMING" | "OUTGOING"
  >("ALL");
  const [transferStatusFilter, setTransferStatusFilter] = React.useState<
    "ALL" | "ACTIVE" | "TERMINAL"
  >("ALL");

  const [liveLedger, setLiveLedger] = React.useState<LedgerEntryDTO[] | null>(
    () => initialDetail?.recentLedger ?? null,
  );
  const [ledgerLiveSource, setLedgerLiveSource] = React.useState(
    Boolean(initialDetail),
  );
  const [livePatch, setLivePatch] = React.useState<Partial<
    Pick<
      FacilityOperationalDetail,
      "summary" | "stockSummary" | "activeShortages" | "expiryAlerts" | "transfers"
    >
  > | null>(null);
  const [detailLoadState, setDetailLoadState] = React.useState<
    "loading" | "loaded" | "error"
  >(() => (initialDetail ? "loaded" : "loading"));

  const handleShellSync = React.useCallback((_state: ShellBridgeState) => {
    void _state;
  }, []);

  React.useEffect(() => {
    if (initialFacilities !== undefined) return;
    let active = true;
    async function syncFromApi() {
      const result = await fetchLiveFacilitiesDirectoryFromApi();
      if (!active) return;
      if (result.live) {
        setFacilities(result.facilities);
      }
      setFacilitiesLoaded(true);
    }
    void syncFromApi();
    return () => {
      active = false;
    };
  }, [initialFacilities]);

  const matchedFacility = React.useMemo(() => {
    const normalized = facilityIdOrCode.trim();
    return (
      facilities.find(
        (f) =>
          f.id === normalized ||
          f.code.toUpperCase() === normalized.toUpperCase(),
      ) ?? null
    );
  }, [facilityIdOrCode, facilities]);

  const isInUserScope = React.useMemo(() => {
    if (!matchedFacility) return false;
    return (
      principalScope.globalScope ||
      principalScope.facilityIds.includes(matchedFacility.id)
    );
  }, [matchedFacility, principalScope]);

  // Sync tab selection to URL query string
  const selectTab = React.useCallback((tab: FacilityDetailTab) => {
    setActiveTab(tab);
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (tab === "overview") params.delete("tab");
      else params.set("tab", tab);
      const qs = params.toString();
      window.history.replaceState(
        null,
        "",
        qs ? `${window.location.pathname}?${qs}` : window.location.pathname,
      );
    }
  }, []);

  // Fetch real ledger rows and live operational intelligence when facility is in user scope
  React.useEffect(() => {
    if (!matchedFacility || !isInUserScope || initialDetail) return;
    let active = true;
    const facId = matchedFacility.id;
    const facCode = matchedFacility.code;
    const baseSummary = buildDirectoryRecordFromMetadata(
      matchedFacility,
      principalScope,
      "loading",
    );
    async function loadLiveOperationalData() {
      setDetailLoadState("loading");
      const [ledgerRes, patch] = await Promise.all([
        fetchFacilityLedgerFromApi(facId),
        fetchLiveFacilityDetailPatch({
          facilityId: facId,
          facilityCode: facCode,
          baseSummary,
          principalScope,
        }),
      ]);
      if (!active) return;
      if (ledgerRes.live && !ledgerRes.forbidden && ledgerRes.entries) {
        setLiveLedger(ledgerRes.entries);
        setLedgerLiveSource(true);
      }
      if (patch) {
        setLivePatch(patch);
        setDetailLoadState("loaded");
      } else {
        setDetailLoadState("error");
      }
    }
    void loadLiveOperationalData();
    return () => {
      active = false;
    };
  }, [matchedFacility, isInUserScope, initialDetail, principalScope]);

  if (!matchedFacility && !facilitiesLoaded) {
    return (
      <PageContainer
        title="Loading Facility..."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/facilities">
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              Back to Directory
            </Link>
          </Button>
        }
      >
        <Card>
          <CardContent className="py-10 text-center text-sm text-[#475569]">
            Loading authoritative facility metadata...
          </CardContent>
        </Card>
      </PageContainer>
    );
  }

  if (!matchedFacility) {
    return (
      <PageContainer
        title="Facility Not Found"
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/facilities">
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              Back to Directory
            </Link>
          </Button>
        }
      >
        <ErrorState
          kind="not_found"
          title="Facility record not found (404)"
          message={`No active facility matching "${facilityIdOrCode}" was found in the MediBridge directory.`}
          backHref="/facilities"
          backLabel="Return to Facility Directory"
        />
      </PageContainer>
    );
  }

  const fallbackSummary = buildDirectoryRecordFromMetadata(
    matchedFacility,
    principalScope,
    !isInUserScope
      ? "restricted"
      : detailLoadState === "error"
        ? "unavailable"
        : "loading",
  );
  const summary =
    livePatch?.summary ?? initialDetail?.summary ?? fallbackSummary;
  const hasOperationalData =
    isInUserScope && (initialDetail !== null || livePatch !== null);
  const stockSummary =
    livePatch?.stockSummary ?? initialDetail?.stockSummary ?? [];
  const activeShortages =
    livePatch?.activeShortages ?? initialDetail?.activeShortages ?? [];
  const expiryAlerts =
    livePatch?.expiryAlerts ?? initialDetail?.expiryAlerts ?? [];
  const consumptionSeries = initialDetail?.consumptionSeries ?? [];
  const transfers = livePatch?.transfers ?? initialDetail?.transfers ?? [];
  const { facility } = summary;
  const displayLedger = liveLedger ?? initialDetail?.recentLedger ?? [];

  const filteredStockRows = stockSummary.filter((row) => {
    if (
      stockStatusFilter !== "ALL" &&
      row.stockStatus !== stockStatusFilter
    ) {
      return false;
    }
    const q = stockSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      row.medicine.canonicalCode.toLowerCase().includes(q) ||
      row.medicine.genericName.toLowerCase().includes(q) ||
      row.medicine.displayName.toLowerCase().includes(q) ||
      row.medicine.category.toLowerCase().includes(q)
    );
  });

  const filteredTransfers = transfers.filter((item) => {
    if (
      transferDirectionFilter !== "ALL" &&
      item.direction !== transferDirectionFilter
    ) {
      return false;
    }
    const isTerminal = ["COMPLETED", "REJECTED", "CANCELLED"].includes(
      item.transfer.status,
    );
    if (transferStatusFilter === "ACTIVE" && isTerminal) return false;
    if (transferStatusFilter === "TERMINAL" && !isTerminal) return false;
    return true;
  });

  const stockColumns: DataTableColumn<FacilityMedicineStockRow>[] = [
    {
      id: "medicine",
      header: "Medicine",
      sortable: true,
      hideable: false,
      minWidthClass: "min-w-[220px]",
      sortValue: (r) => r.medicine.displayName,
      renderCell: (r) => (
        <div className="space-y-0.5 py-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mb-mono text-xs font-semibold text-[#1E40AF]">
              {r.medicine.canonicalCode}
            </span>
            <CriticalityBadge criticality={r.medicine.criticality} compact />
            {r.medicine.storageRequirements.some((s) =>
              s.toUpperCase().includes("COLD"),
            ) ? (
              <ColdChainBadge requirement="COLD_CHAIN" compact />
            ) : null}
          </div>
          <p className="font-medium text-[#0F172A]">{r.medicine.displayName}</p>
          <p className="text-[11px] text-[#64748B]">
            {r.medicine.strength} · {r.medicine.dosageForm}
          </p>
        </div>
      ),
    },
    {
      id: "usable",
      header: "Usable",
      align: "right",
      numeric: true,
      sortable: true,
      sortValue: (r) => r.position.usableAvailableQuantity,
      renderCell: (r) => (
        <span className="font-bold text-[#0F172A]">
          {r.position.usableAvailableQuantity}
        </span>
      ),
    },
    {
      id: "physical",
      header: "Physical",
      align: "right",
      numeric: true,
      sortable: true,
      sortValue: (r) => r.position.physicalQuantity,
      renderCell: (r) => <span>{r.position.physicalQuantity}</span>,
    },
    {
      id: "buckets",
      header: "Res / Quar / Exp",
      align: "right",
      numeric: true,
      renderCell: (r) => (
        <span className="text-xs text-[#475569]">
          {r.position.reservedQuantity} / {r.position.quarantinedQuantity} /{" "}
          {r.position.expiredQuantity}
        </span>
      ),
    },
    {
      id: "inbound",
      header: "Confirmed Inbound",
      align: "right",
      numeric: true,
      sortable: true,
      sortValue: (r) => r.position.inTransitInboundQuantity,
      renderCell: (r) => (
        <div className="text-right">
          <span className="font-semibold text-[#0F172A]">
            {r.position.inTransitInboundQuantity}
          </span>
          {r.openProposedQuantity > 0 ? (
            <p className="text-[10px] text-[#64748B]">
              +{r.openProposedQuantity} proposed
            </p>
          ) : null}
        </div>
      ),
    },
    {
      id: "cover",
      header: "ADU / Cover",
      align: "right",
      numeric: true,
      sortable: true,
      sortValue: (r) => r.daysOfSupply ?? 9999,
      renderCell: (r) => (
        <div className="text-right">
          <p className="font-semibold text-[#0F172A]">
            {r.daysOfSupply !== null ? `${r.daysOfSupply.toFixed(1)}d` : "Unknown"}
          </p>
          <p className="text-[11px] text-[#64748B]">
            {r.averageDailyUsage.toFixed(1)}/d · SS {r.safetyStockQuantity}
          </p>
        </div>
      ),
    },
    {
      id: "status",
      header: "Status",
      renderCell: (r) =>
        r.stockStatus === "SHORTAGE" ? (
          <UrgencyTierBadge tier={r.urgencyTier} compact />
        ) : r.stockStatus === "EXPIRY_RISK" ? (
          <StatusBadge
            tone="warning"
            label={`Expiring (${r.expiringSoonQuantity})`}
            icon={CalendarClock}
            compact
          />
        ) : r.stockStatus === "SURPLUS" ? (
          <StatusBadge
            tone="surplus"
            label={`Surplus (${r.surplusAvailableQuantity})`}
            compact
          />
        ) : (
          <StatusBadge
            tone="healthy"
            label="Healthy"
            icon={CheckCircle2}
            compact
          />
        ),
    },
  ];

  const expiryColumns: DataTableColumn<FacilityExpiryAlert>[] = [
    {
      id: "batch",
      header: "Batch & FEFO",
      sortable: true,
      hideable: false,
      sortValue: (r) => r.daysToExpiry,
      renderCell: (r) => (
        <div>
          <div className="flex items-center gap-1.5">
            <span className="mb-mono font-semibold text-[#1E40AF]">
              {r.batch.batchNumber}
            </span>
            <StatusBadge
              tone="neutral"
              label={`FEFO #${r.fefoRank}`}
              compact
            />
          </div>
          <p className="mt-0.5 font-medium text-[#0F172A]">
            {r.medicine.displayName}
          </p>
        </div>
      ),
    },
    {
      id: "expiry",
      header: "Expiry Date",
      sortable: true,
      sortValue: (r) => r.daysToExpiry,
      renderCell: (r) => (
        <div>
          <p className="mb-mono text-xs font-semibold text-[#0F172A]">
            {r.batch.expiryDate}
          </p>
          <p
            className={cn(
              "mb-tabular text-[11px] font-medium",
              r.daysToExpiry < 0
                ? "text-[#991B1B]"
                : r.daysToExpiry <= 15
                  ? "text-[#9A3412]"
                  : "text-[#854D0E]",
            )}
          >
            {r.daysToExpiry < 0
              ? `Expired ${Math.abs(r.daysToExpiry)}d ago`
              : `${r.daysToExpiry}d remaining`}
          </p>
        </div>
      ),
    },
    {
      id: "quality",
      header: "Quality",
      renderCell: (r) => (
        <StatusBadge
          tone={
            r.batch.qualityStatus === "EXPIRED"
              ? "critical"
              : r.batch.qualityStatus === "QUARANTINED"
                ? "warning"
                : "healthy"
          }
          label={r.batch.qualityStatus}
          compact
        />
      ),
    },
    {
      id: "usable",
      header: "Usable Qty",
      align: "right",
      numeric: true,
      renderCell: (r) => (
        <span className="font-semibold text-[#0F172A]">
          {r.batch.usableAvailableQuantity}
        </span>
      ),
    },
    {
      id: "unused",
      header: "Est. Unused",
      align: "right",
      numeric: true,
      sortable: true,
      sortValue: (r) => r.potentiallyUnusedQuantity,
      renderCell: (r) => (
        <div className="text-right">
          <span className="font-bold text-[#9A3412]">
            {r.potentiallyUnusedQuantity}
          </span>
          <p className="text-[10px] text-[#64748B]">
            Est. local use: {r.projectedLocalConsumption}
          </p>
        </div>
      ),
    },
    {
      id: "action",
      header: "Recommended Action",
      renderCell: (r) => (
        <div className="flex items-center gap-1.5">
          <StatusBadge
            tone={
              r.recommendedAction === "QUARANTINE_OR_WRITEOFF"
                ? "critical"
                : r.recommendedAction === "REDISTRIBUTE_SURPLUS"
                  ? "surplus"
                  : "warning"
            }
            label={r.recommendedAction.replaceAll("_", " ")}
            compact
          />
          <ProvenanceBadge provenance={r.provenance} compact />
        </div>
      ),
    },
  ];

  const transferColumns: DataTableColumn<FacilityTransferRow>[] = [
    {
      id: "code",
      header: "Transfer",
      sortable: true,
      hideable: false,
      sortValue: (r) => r.transfer.code,
      renderCell: (r) => (
        <div>
          <span className="mb-mono text-xs font-bold text-[#1E40AF]">
            {r.transfer.code}
          </span>
          <p className="mt-0.5 font-medium text-[#0F172A]">{r.medicineName}</p>
        </div>
      ),
    },
    {
      id: "direction",
      header: "Direction & Route",
      renderCell: (r) => {
        const counterpartyId =
          r.direction === "INCOMING"
            ? r.transfer.donorFacilityId
            : r.transfer.recipientFacilityId;
        const counterpartyCode =
          r.direction === "INCOMING"
            ? r.donorFacilityCode
            : r.recipientFacilityCode;
        const counterpartyName =
          r.direction === "INCOMING"
            ? r.donorFacilityName
            : r.recipientFacilityName;

        return (
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <StatusBadge
                tone={r.direction === "INCOMING" ? "surplus" : "neutral"}
                label={r.direction === "INCOMING" ? "Incoming" : "Outgoing"}
                icon={ArrowLeftRight}
                compact
              />
              <Link
                href={`/facilities/${counterpartyId}`}
                className="mb-mono text-xs font-semibold text-[#1E40AF] hover:underline"
              >
                {r.direction === "INCOMING" ? "From" : "To"} {counterpartyCode}
              </Link>
            </div>
            <p className="text-xs text-[#64748B]">{counterpartyName}</p>
          </div>
        );
      },
    },
    {
      id: "qty",
      header: "Quantities",
      align: "right",
      numeric: true,
      renderCell: (r) => (
        <div className="text-right">
          <p className="font-semibold text-[#0F172A]">
            {r.transfer.approvedQuantity ?? r.transfer.proposedQuantity}{" "}
            <span className="text-xs font-normal text-[#64748B]">
              {r.unitOfMeasure.toLowerCase()}
            </span>
          </p>
          <p className="text-[11px] text-[#64748B]">
            Disp: {r.transfer.dispatchedQuantity ?? 0} · Rec:{" "}
            {r.transfer.receivedQuantity}
          </p>
        </div>
      ),
    },
    {
      id: "status",
      header: "Lifecycle Status",
      renderCell: (r) => (
        <div className="space-y-1">
          <TransferStatusBadge status={r.transfer.status} compact />
          {r.reservationExpiresAt ? (
            <p className="mb-mono text-[10px] text-[#075985]">
              Res. exp: {r.reservationExpiresAt.slice(0, 10)}
            </p>
          ) : null}
        </div>
      ),
    },
    {
      id: "logistics",
      header: "Logistics & Est. Cost",
      renderCell: (r) => (
        <div className="space-y-0.5 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <RouteSourceBadge source={r.routeSource} compact />
            {r.roadDistanceKm !== null ? (
              <span className="mb-tabular font-medium text-[#0F172A]">
                {r.roadDistanceKm.toFixed(1)} km
              </span>
            ) : null}
          </div>
          <p className="mb-tabular text-[#475569]">
            {formatMinorCurrency(r.estimatedCostMinor, r.currency)} (Simulated)
          </p>
        </div>
      ),
    },
  ];

  const tabs: Array<{
    id: FacilityDetailTab;
    label: string;
    count?: number;
  }> = [
    { id: "overview", label: "Facility Overview" },
    {
      id: "stock",
      label: "Medicine Stock Summary",
      count: hasOperationalData ? stockSummary.length : undefined,
    },
    {
      id: "shortages",
      label: "Active Shortages",
      count: hasOperationalData ? activeShortages.length : undefined,
    },
    {
      id: "expiry",
      label: "Expiry Alerts",
      count: hasOperationalData ? expiryAlerts.length : undefined,
    },
    {
      id: "consumption",
      label: "Consumption History",
      count: hasOperationalData ? consumptionSeries.length : undefined,
    },
    {
      id: "transfers",
      label: "Transfers",
      count: hasOperationalData ? transfers.length : undefined,
    },
  ];

  return (
    <PageContainer
      title={`${facility.code} — ${facility.name}`}
      description={`${summary.region} · ${facility.address ?? "Simulated regional address"}`}
      provenance="VERIFIED"
      badge={
        <div className="flex flex-wrap items-center gap-1.5">
          <FacilityTypeBadge type={facility.type} />
          {!summary.isInUserScope ? (
            <StatusBadge tone="caution" label="Scope Restricted" compact />
          ) : summary.metricsState === "loading" ? (
            <StatusBadge tone="neutral" label="Loading Metrics..." compact />
          ) : summary.metricsState === "unavailable" ? (
            <StatusBadge tone="neutral" label="Metrics Unavailable" compact />
          ) : (
            <FacilityHealthBadge status={summary.healthStatus} />
          )}
          {summary.isInUserScope ? (
            <StatusBadge tone="ai" label="Assigned Scope" />
          ) : (
            <StatusBadge
              tone="neutral"
              label="Directory View"
              icon={Lock}
            />
          )}
        </div>
      }
      actions={
        <>
          <Button variant="outline" size="sm" asChild>
            <Link href="/facilities">
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              Directory
            </Link>
          </Button>
          {summary.isInUserScope ? (
            <Button variant="default" size="sm" asChild>
              <Link href={`/dashboard?facilityId=${facility.id}`}>
                Focus on Dashboard
              </Link>
            </Button>
          ) : null}
        </>
      }
      banner={
        !summary.isInUserScope ? (
          <ErrorBanner
            tone="warning"
            title="Facility Operational Scope Restricted (Directory View)"
            message={`Your current memberships do not include ${facility.code}. Network directory profile and simulated donor corridor metadata are displayed; raw batch quantities, consumption history, and internal ledger records require active membership in ${facility.code} or PLATFORM_ADMIN.`}
          />
        ) : undefined
      }
    >
      <ShellSyncBridge
        breadcrumbKey={facilityIdOrCode}
        breadcrumbLabel={`${facility.code} — ${facility.name}`}
        onSync={handleShellSync}
      />

      {/* 4 Facility Health KPIs */}
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <KpiStatCard
          label="Stocked Medicines"
          value={
            !summary.isInUserScope
              ? "Restricted"
              : !hasOperationalData
                ? detailLoadState === "error"
                  ? "Unavailable"
                  : "Loading..."
                : summary.stockedMedicineCount
          }
          sublabel={
            !summary.isInUserScope
              ? "Authorised facility scope required"
              : !hasOperationalData
                ? detailLoadState === "error"
                  ? "Operational metrics unavailable"
                  : "Syncing live inventory..."
                : `${summary.totalUsableUnits.toLocaleString()} usable units`
          }
          tone="neutral"
          provenance="VERIFIED"
          icon={Package}
        />
        <KpiStatCard
          label="Active Shortages"
          value={
            !summary.isInUserScope
              ? "Restricted"
              : !hasOperationalData
                ? detailLoadState === "error"
                  ? "Unavailable"
                  : "Loading..."
                : summary.criticalShortageCount + summary.highShortageCount
          }
          statusLabel={
            !summary.isInUserScope
              ? "Scope Restricted"
              : !hasOperationalData
                ? detailLoadState === "error"
                  ? "Metrics Unavailable"
                  : "Loading..."
                : summary.criticalShortageCount > 0
                  ? `${summary.criticalShortageCount} Critical Imminent`
                  : summary.highShortageCount > 0
                    ? `${summary.highShortageCount} High Risk`
                    : "Thresholds Met"
          }
          tone={
            !summary.isInUserScope || !hasOperationalData
              ? "neutral"
              : summary.criticalShortageCount > 0
                ? "critical"
                : summary.highShortageCount > 0
                  ? "warning"
                  : "healthy"
          }
          provenance="ESTIMATED"
          icon={ShieldAlert}
        />
        <KpiStatCard
          label="Expiry Alerts (≤30d)"
          value={
            !summary.isInUserScope
              ? "Restricted"
              : !hasOperationalData
                ? detailLoadState === "error"
                  ? "Unavailable"
                  : "Loading..."
                : summary.expiringBatchCount + summary.expiredBatchCount
          }
          statusLabel={
            !summary.isInUserScope
              ? "Scope Restricted"
              : !hasOperationalData
                ? detailLoadState === "error"
                  ? "Metrics Unavailable"
                  : "Loading..."
                : summary.expiredBatchCount > 0
                  ? `${summary.expiredBatchCount} Expired · ${summary.expiringBatchCount} Near`
                  : summary.expiringBatchCount > 0
                    ? `${summary.expiringBatchCount} Batches Expiring`
                    : "No Near-Term Expiry"
          }
          tone={
            !summary.isInUserScope || !hasOperationalData
              ? "neutral"
              : summary.expiredBatchCount > 0
                ? "critical"
                : summary.expiringBatchCount > 0
                  ? "warning"
                  : "healthy"
          }
          provenance="ESTIMATED"
          icon={CalendarClock}
        />
        <KpiStatCard
          label="Donor Surplus & Transfers"
          value={
            !summary.isInUserScope
              ? "Restricted"
              : !hasOperationalData
                ? detailLoadState === "error"
                  ? "Unavailable"
                  : "Loading..."
                : summary.surplusMetricsAvailable === false
                  ? "Unavailable"
                  : summary.surplusTotalUnits
          }
          unit={
            summary.isInUserScope &&
            hasOperationalData &&
            summary.surplusMetricsAvailable !== false
              ? "units"
              : undefined
          }
          statusLabel={
            !summary.isInUserScope
              ? "Scope Restricted"
              : !hasOperationalData
                ? detailLoadState === "error"
                  ? "Metrics Unavailable"
                  : "Loading..."
                : `${summary.pendingIncomingCount} in · ${summary.pendingOutgoingCount} out`
          }
          tone={
            summary.isInUserScope &&
            hasOperationalData &&
            summary.surplusMetricsAvailable !== false &&
            summary.surplusTotalUnits > 0
              ? "surplus"
              : "neutral"
          }
          provenance="ESTIMATED"
          icon={ArrowLeftRight}
        />
      </div>

      {/* Workspace Tabs */}
      <div
        role="tablist"
        aria-label="Facility operational sections"
        className="flex gap-1 overflow-x-auto border-b border-[#E2E8F0]"
      >
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => selectTab(tab.id)}
              className={cn(
                "inline-flex shrink-0 items-center gap-2 border-b-2 px-3.5 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]",
                active
                  ? "border-[#2563EB] font-semibold text-[#1E40AF]"
                  : "border-transparent text-[#475569] hover:border-[#CBD5E1] hover:text-[#0F172A]",
              )}
            >
              <span>{tab.label}</span>
              {typeof tab.count === "number" ? (
                <span
                  className={cn(
                    "mb-tabular rounded-full px-2 py-0.5 text-[11px] font-semibold",
                    active
                      ? "bg-[#EFF6FF] text-[#1E40AF]"
                      : "bg-[#F1F5F9] text-[#475569]",
                  )}
                >
                  {tab.count}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* Tab Panel: Overview */}
      {activeTab === "overview" ? (
        <div className="space-y-5">
          <div className="grid gap-5 lg:grid-cols-12">
            {/* Profile & Storage Overview */}
            <Card className="lg:col-span-5">
              <CardHeader>
                <div>
                  <CardTitle>Facility Profile & Capabilities</CardTitle>
                  <CardDescription>
                    Verified master directory record and storage compliance
                  </CardDescription>
                </div>
                <ProvenanceBadge provenance="VERIFIED" compact />
              </CardHeader>
              <CardContent className="space-y-4 text-sm">
                <dl className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <dt className="font-semibold uppercase tracking-[0.04em] text-[#64748B]">
                      Facility Code
                    </dt>
                    <dd className="mb-mono mt-0.5 font-bold text-[#0F172A]">
                      {facility.code}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-semibold uppercase tracking-[0.04em] text-[#64748B]">
                      Status & Timezone
                    </dt>
                    <dd className="mt-0.5 font-medium text-[#0F172A]">
                      {facility.status} · {summary.timezone}
                    </dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="font-semibold uppercase tracking-[0.04em] text-[#64748B]">
                      Simulated Coordinates & Address
                    </dt>
                    <dd className="mt-0.5 flex flex-wrap items-center gap-2 text-[#0F172A]">
                      <MapPin className="size-3.5 text-[#1E40AF]" aria-hidden="true" />
                      <span className="mb-mono font-medium">
                        {facility.latitude !== null && facility.longitude !== null
                          ? `${facility.latitude.toFixed(4)}° N, ${facility.longitude.toFixed(4)}° E`
                          : "Unset"}
                      </span>
                      <ProvenanceBadge provenance="SIMULATED" compact />
                    </dd>
                    <p className="mt-0.5 text-xs text-[#64748B]">
                      {facility.address ?? summary.region}
                    </p>
                  </div>
                </dl>

                <div className="space-y-1.5 border-t border-[#E2E8F0] pt-3">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
                    Storage Capabilities
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {facility.storageCapabilities.map((cap) => (
                      <ColdChainBadge key={cap} requirement={cap} compact />
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5 border-t border-[#E2E8F0] pt-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#475569]">
                      Storage Utilization
                    </span>
                    <span className="mb-tabular font-bold text-[#0F172A]">
                      {!summary.isInUserScope
                        ? "Restricted"
                        : summary.metricsState === "loading"
                          ? "Loading..."
                          : summary.storageUtilizationPct < 0
                            ? "Unavailable"
                            : `${summary.storageUtilizationPct}%`}
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-[#E2E8F0]">
                    <div
                      className="h-full rounded-full bg-[#1E40AF]"
                      style={{
                        width:
                          !summary.isInUserScope ||
                          summary.storageUtilizationPct < 0
                            ? "0%"
                            : `${summary.storageUtilizationPct}%`,
                      }}
                    />
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Persisted Supply Corridors */}
            <Card className="lg:col-span-7">
              <CardHeader>
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Route className="size-4 text-[#1E40AF]" aria-hidden="true" />
                    <span>Primary Supply Corridors</span>
                  </CardTitle>
                  <CardDescription>
                    Haversine straight-line vs. cached road distance & ETA
                  </CardDescription>
                </div>
                <ProvenanceBadge provenance="SIMULATED" compact />
              </CardHeader>
              <CardContent className="space-y-3">
                {!summary.isInUserScope ? (
                  <p className="text-xs text-[#64748B]">
                    Operational corridor records for {facility.code} require active facility membership or PLATFORM_ADMIN.
                  </p>
                ) : !hasOperationalData && detailLoadState === "loading" ? (
                  <p className="text-xs text-[#64748B]">
                    Loading persisted supply corridors...
                  </p>
                ) : summary.corridors.length === 0 ? (
                  <p className="text-xs text-[#64748B]">
                    No persisted supply corridors recorded for this facility.
                  </p>
                ) : (
                  summary.corridors.map((corridor) => (
                  <div
                    key={`${corridor.partnerCode}-${corridor.direction}`}
                    className="flex flex-col gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusBadge
                          tone={
                            corridor.direction === "INBOUND_DONOR"
                              ? "surplus"
                              : "neutral"
                          }
                          label={
                            corridor.direction === "INBOUND_DONOR"
                              ? "Donor Corridor"
                              : "Recipient Corridor"
                          }
                          compact
                        />
                        <Link
                          href={`/facilities/${corridor.partnerCode}`}
                          className="mb-mono text-xs font-bold text-[#1E40AF] hover:underline"
                        >
                          {corridor.partnerCode}
                        </Link>
                        <RouteSourceBadge source={corridor.source} compact />
                      </div>
                      <p className="text-xs font-medium text-[#0F172A]">
                        {corridor.partnerName}
                      </p>
                    </div>
                    <div className="mb-tabular flex flex-wrap items-center gap-3 text-xs text-[#475569]">
                      <span>
                        Straight: <strong>{corridor.straightLineDistanceKm} km</strong>
                      </span>
                      <span>
                        Road: <strong>{corridor.roadDistanceKm} km</strong>
                      </span>
                      <span className="inline-flex items-center gap-1 font-semibold text-[#0F172A]">
                        <Clock className="size-3.5 text-[#1E40AF]" aria-hidden="true" />
                        {corridor.etaMinutes} min ETA
                      </span>
                    </div>
                  </div>
                ))
                )}
              </CardContent>
            </Card>
          </div>

          {/* Operational Snapshots on Overview when In Scope */}
          {summary.isInUserScope ? (
            !hasOperationalData ? (
              <OperationalPendingCard
                facilityCode={facility.code}
                state={detailLoadState === "error" ? "unavailable" : "loading"}
              />
            ) : (
            <>
              <div className="grid gap-5 lg:grid-cols-2">
                {/* Active Shortages Quick Card */}
                <Card>
                  <CardHeader>
                    <div>
                      <CardTitle className="flex items-center gap-2">
                        <TrendingDown className="size-4 text-[#DC2626]" aria-hidden="true" />
                        <span>Active Shortages</span>
                      </CardTitle>
                      <CardDescription>
                        Forecasted stockouts and safety-stock breaches
                      </CardDescription>
                    </div>
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={() => selectTab("shortages")}
                    >
                      View All ({activeShortages.length})
                    </Button>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {activeShortages.length === 0 ? (
                      <EmptyState
                        variant="healthy"
                        title="No active shortages at this facility"
                        description="All monitored medicines meet or exceed safety stock levels for the active horizon."
                      />
                    ) : (
                      activeShortages.slice(0, 3).map((item) => (
                        <ShortageRowCard key={item.id} item={item} />
                      ))
                    )}
                  </CardContent>
                </Card>

                {/* Expiry Alerts Quick Card */}
                <Card>
                  <CardHeader>
                    <div>
                      <CardTitle className="flex items-center gap-2">
                        <CalendarClock className="size-4 text-[#D97706]" aria-hidden="true" />
                        <span>Expiry Alerts</span>
                      </CardTitle>
                      <CardDescription>
                        Near-expiry and expired FEFO batches
                      </CardDescription>
                    </div>
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={() => selectTab("expiry")}
                    >
                      View All ({expiryAlerts.length})
                    </Button>
                  </CardHeader>
                  <CardContent className="space-y-2.5">
                    {expiryAlerts.length === 0 ? (
                      <EmptyState
                        variant="healthy"
                        title="No near-expiry batches flagged"
                        description="All released batches at this facility have >60 days remaining shelf life."
                      />
                    ) : (
                      expiryAlerts.slice(0, 3).map((alert) => (
                        <div
                          key={alert.id}
                          className="flex items-center justify-between gap-3 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="mb-mono font-bold text-[#1E40AF]">
                                {alert.batch.batchNumber}
                              </span>
                              <StatusBadge
                                tone={
                                  alert.exposureStatus === "EXPIRED"
                                    ? "critical"
                                    : "warning"
                                }
                                label={
                                  alert.daysToExpiry < 0
                                    ? "Expired"
                                    : `${alert.daysToExpiry}d left`
                                }
                                compact
                              />
                            </div>
                            <p className="mt-0.5 truncate font-medium text-[#0F172A]">
                              {alert.medicine.displayName}
                            </p>
                          </div>
                          <div className="mb-tabular shrink-0 text-right">
                            <p className="font-bold text-[#9A3412]">
                              {alert.potentiallyUnusedQuantity} est. unused
                            </p>
                            <p className="text-[11px] text-[#64748B]">
                              {alert.batch.usableAvailableQuantity} usable
                            </p>
                          </div>
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>
              </div>

              {/* Recent Facility Ledger Preview */}
              <Card>
                <CardHeader>
                  <div>
                    <CardTitle className="flex items-center gap-2">
                      <Activity className="size-4 text-[#1E40AF]" aria-hidden="true" />
                      <span>Recent Facility Ledger Movements</span>
                    </CardTitle>
                    <CardDescription>
                      Append-only batch deltas via{" "}
                      <code className="mb-mono text-xs">
                        GET /api/v1/facilities/{facility.code}/ledger
                      </code>
                    </CardDescription>
                  </div>
                  <ProvenanceBadge
                    provenance={ledgerLiveSource ? "VERIFIED" : "ESTIMATED"}
                    compact
                  />
                </CardHeader>
                <CardContent>
                  {liveLedger === null && detailLoadState === "loading" ? (
                    <p className="py-4 text-xs text-[#64748B]">
                      Loading facility ledger movements...
                    </p>
                  ) : displayLedger.length === 0 ? (
                    <EmptyState
                      title="No recent ledger events"
                      description="Ledger mutations will appear here once stock receipts or consumption occur."
                    />
                  ) : (
                    <div className="divide-y divide-[#E2E8F0] text-xs">
                      {displayLedger.slice(0, 5).map((entry) => (
                        <div
                          key={entry.id}
                          className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <StatusBadge
                                tone={
                                  entry.physicalDelta < 0
                                    ? "warning"
                                    : entry.physicalDelta > 0
                                      ? "healthy"
                                      : "neutral"
                                }
                                label={entry.eventType}
                                compact
                              />
                              <span className="mb-mono text-[11px] text-[#64748B]">
                                {entry.referenceId}
                              </span>
                            </div>
                            <p className="text-[#0F172A]">{entry.reason}</p>
                          </div>
                          <div className="mb-tabular shrink-0 text-right">
                            <p className="font-semibold text-[#0F172A]">
                              Physical:{" "}
                              {entry.physicalDelta >= 0
                                ? `+${entry.physicalDelta}`
                                : entry.physicalDelta}
                            </p>
                            <p className="mb-mono text-[11px] text-[#64748B]">
                              {entry.createdAt.slice(0, 16).replace("T", " ")} UTC
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </>
            )
          ) : (
            <ScopeRestrictedOperationalCard facilityCode={facility.code} />
          )}
        </div>
      ) : null}

      {/* Tab Panel: Medicine Stock Summary */}
      {activeTab === "stock" ? (
        !summary.isInUserScope ? (
          <ScopeRestrictedOperationalCard facilityCode={facility.code} />
        ) : !hasOperationalData ? (
          <OperationalPendingCard
            facilityCode={facility.code}
            state={detailLoadState === "error" ? "unavailable" : "loading"}
          />
        ) : (
          <DataTable
            data={filteredStockRows}
            columns={stockColumns}
            getRowId={(r) => r.medicine.id}
            caption={`Medicine stock summary for ${facility.code}`}
            toolbar={
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute top-2 left-2.5 size-3.5 text-[#64748B]"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    aria-label="Filter facility medicines"
                    value={stockSearch}
                    onChange={(e) => setStockSearch(e.target.value)}
                    placeholder="Filter medicine code or name..."
                    className="h-8 w-56 rounded-md border border-[#CBD5E1] bg-white pr-2.5 pl-8 text-xs text-[#0F172A] placeholder:text-[#64748B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
                  />
                </div>
                <select
                  aria-label="Filter stock status"
                  value={stockStatusFilter}
                  onChange={(e) =>
                    setStockStatusFilter(
                      e.target.value as typeof stockStatusFilter,
                    )
                  }
                  className="h-8 rounded-md border border-[#CBD5E1] bg-white px-2.5 text-xs text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="SHORTAGE">Shortage</option>
                  <option value="EXPIRY_RISK">Expiry Risk</option>
                  <option value="SURPLUS">Donor Surplus</option>
                  <option value="HEALTHY">Healthy</option>
                </select>
              </div>
            }
            emptyState={{
              variant: "filtered",
              title: "No medicines match active filters",
              actionLabel: "Reset Filters",
              onAction: () => {
                setStockSearch("");
                setStockStatusFilter("ALL");
              },
            }}
          />
        )
      ) : null}

      {/* Tab Panel: Active Shortages */}
      {activeTab === "shortages" ? (
        !summary.isInUserScope ? (
          <ScopeRestrictedOperationalCard facilityCode={facility.code} />
        ) : !hasOperationalData ? (
          <OperationalPendingCard
            facilityCode={facility.code}
            state={detailLoadState === "error" ? "unavailable" : "loading"}
          />
        ) : activeShortages.length === 0 ? (
            <EmptyState
              variant="healthy"
              title="No active shortages at this facility"
              description="All stocked medicines at this facility meet safety-stock thresholds."
            />
          ) : (
            <div className="space-y-4">
              {activeShortages.map((item) => (
                <ShortageRowCard key={item.id} item={item} expanded />
              ))}
            </div>
          )
      ) : null}

      {/* Tab Panel: Expiry Alerts */}
      {activeTab === "expiry" ? (
        !summary.isInUserScope ? (
          <ScopeRestrictedOperationalCard facilityCode={facility.code} />
        ) : !hasOperationalData ? (
          <OperationalPendingCard
            facilityCode={facility.code}
            state={detailLoadState === "error" ? "unavailable" : "loading"}
          />
        ) : (
          <DataTable
            data={expiryAlerts}
            columns={expiryColumns}
            getRowId={(r) => r.id}
            caption={`Expiry alerts for ${facility.code}`}
            emptyState={{
              variant: "healthy",
              title: "No expired or near-expiry batches",
              description: "No batches at this facility expire within the 60-day monitoring window.",
            }}
          />
        )
      ) : null}

      {/* Tab Panel: Consumption History */}
      {activeTab === "consumption" ? (
        !summary.isInUserScope ? (
          <ScopeRestrictedOperationalCard facilityCode={facility.code} />
        ) : !hasOperationalData ? (
          <OperationalPendingCard
            facilityCode={facility.code}
            state={detailLoadState === "error" ? "unavailable" : "loading"}
          />
        ) : (
          <ConsumptionHistoryChart seriesList={consumptionSeries} />
        )
      ) : null}

      {/* Tab Panel: Incoming & Outgoing Transfers */}
      {activeTab === "transfers" ? (
        !summary.isInUserScope ? (
          <ScopeRestrictedOperationalCard facilityCode={facility.code} />
        ) : !hasOperationalData ? (
          <OperationalPendingCard
            facilityCode={facility.code}
            state={detailLoadState === "error" ? "unavailable" : "loading"}
          />
        ) : (
          <DataTable
            data={filteredTransfers}
            columns={transferColumns}
            getRowId={(r) => r.transfer.id}
            caption={`Incoming and outgoing transfers for ${facility.code}`}
            toolbar={
              <div className="flex flex-wrap items-center gap-2">
                <div
                  role="group"
                  aria-label="Transfer direction filter"
                  className="inline-flex rounded-md border border-[#CBD5E1] bg-white p-0.5"
                >
                  {(["ALL", "INCOMING", "OUTGOING"] as const).map((dir) => (
                    <button
                      key={dir}
                      type="button"
                      aria-pressed={transferDirectionFilter === dir}
                      onClick={() => setTransferDirectionFilter(dir)}
                      className={cn(
                        "rounded px-2.5 py-1 text-xs font-semibold transition-colors",
                        transferDirectionFilter === dir
                          ? "bg-[#0F172A] text-white"
                          : "text-[#475569] hover:text-[#0F172A]",
                      )}
                    >
                      {dir === "ALL"
                        ? "All"
                        : dir === "INCOMING"
                          ? "Incoming"
                          : "Outgoing"}
                    </button>
                  ))}
                </div>
                <select
                  aria-label="Transfer lifecycle filter"
                  value={transferStatusFilter}
                  onChange={(e) =>
                    setTransferStatusFilter(
                      e.target.value as typeof transferStatusFilter,
                    )
                  }
                  className="h-8 rounded-md border border-[#CBD5E1] bg-white px-2.5 text-xs text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="ACTIVE">Active Pipeline</option>
                  <option value="TERMINAL">Completed / Closed</option>
                </select>
              </div>
            }
            emptyState={{
              variant: "default",
              title: "No transfers match selected filters",
              description: "No incoming or outgoing transfers recorded for the chosen filter.",
            }}
          />
        )
      ) : null}
    </PageContainer>
  );
}

function ShortageRowCard({
  item,
  expanded = false,
}: {
  item: FacilityShortageAlert;
  expanded?: boolean;
}) {
  return (
    <div className="rounded-lg border border-[#E2E8F0] bg-white p-4 space-y-2.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mb-mono text-xs font-bold text-[#1E40AF]">
              {item.medicine.canonicalCode}
            </span>
            <UrgencyTierBadge tier={item.urgencyTier} compact />
            <CriticalityBadge criticality={item.medicine.criticality} compact />
            <DataQualityBadge quality={item.dataQuality} compact />
          </div>
          <p className="text-sm font-semibold text-[#0F172A]">
            {item.medicine.displayName}
          </p>
        </div>

        <div className="mb-tabular text-right text-xs">
          <p className="font-bold text-[#991B1B]">
            {item.daysOfSupply !== null
              ? `${item.daysOfSupply.toFixed(1)} days supply`
              : "Supply unknown"}
          </p>
          <p className="text-[#64748B]">
            Need: {item.recipientNeedQuantity}{" "}
            {item.medicine.unitOfMeasure.toLowerCase()}
          </p>
        </div>
      </div>

      <div className="mb-tabular grid grid-cols-2 gap-2 rounded-md border border-[#F1F5F9] bg-[#F8FAFC] px-3 py-2 text-xs sm:grid-cols-4">
        <div>
          <span className="text-[#64748B]">Usable: </span>
          <strong className="text-[#0F172A]">
            {item.usableAvailableQuantity}
          </strong>
        </div>
        <div>
          <span className="text-[#64748B]">Safety Stock: </span>
          <strong className="text-[#0F172A]">{item.safetyStockQuantity}</strong>
        </div>
        <div>
          <span className="text-[#64748B]">Confirmed In: </span>
          <strong className="text-[#0F172A]">
            {item.confirmedInboundQuantity}
          </strong>
        </div>
        <div>
          <span className="text-[#64748B]">ADU: </span>
          <strong className="text-[#0F172A]">
            {item.averageDailyUsage.toFixed(1)}/d
          </strong>
        </div>
      </div>

      <p className="text-xs text-[#334155]">{item.recommendedSummary}</p>

      {expanded ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#F1F5F9] pt-2 text-[11px] text-[#64748B]">
          <div className="flex flex-wrap items-center gap-1.5">
            {item.reasonCodes.map((code) => (
              <span
                key={code}
                className="mb-mono rounded border border-[#CBD5E1] bg-[#F8FAFC] px-1.5 py-0.5 text-[10px] font-semibold text-[#334155]"
              >
                {code}
              </span>
            ))}
          </div>
          {item.donorCandidateCode ? (
            <Link
              href={`/facilities/${item.donorCandidateCode}`}
              className="font-semibold text-[#1E40AF] hover:underline"
            >
              Inspect Donor {item.donorCandidateCode}
            </Link>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function OperationalPendingCard({
  facilityCode,
  state,
}: {
  facilityCode: string;
  state: "loading" | "unavailable";
}) {
  return (
    <Card>
      <CardContent className="py-10 text-center text-sm text-[#475569]">
        {state === "loading"
          ? `Loading authoritative operational metrics for ${facilityCode}...`
          : `Operational snapshot for ${facilityCode} is currently unavailable.`}
      </CardContent>
    </Card>
  );
}

function ScopeRestrictedOperationalCard({
  facilityCode,
}: {
  facilityCode: string;
}) {
  return (
    <ErrorState
      kind="forbidden"
      title={`Operational records for ${facilityCode} are scope-restricted`}
      message={`Active facility membership in ${facilityCode} or PLATFORM_ADMIN is required to inspect raw batch inventory, consumption history, internal transfers, and append-only ledger records.`}
      backHref="/facilities"
      backLabel="Return to Facility Directory"
    />
  );
}
