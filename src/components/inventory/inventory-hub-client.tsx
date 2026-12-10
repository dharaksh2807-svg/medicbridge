"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Boxes,
  FilterX,
  History,
  Layers,
  Lock,
  PackagePlus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Truck,
} from "lucide-react";
import type {
  BatchDTO,
  InventoryPositionDTO,
  LedgerEntryDTO,
  MedicineDTO,
} from "@/contracts/dto";
import { useShell } from "@/components/navigation/shell-context";
import { Button } from "@/components/shared/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/shared/card";
import {
  DataTable,
  type DataTableColumn,
} from "@/components/shared/data-table";
import { ErrorBanner, ErrorState, type ErrorStateProps } from "@/components/shared/error-state";
import { PageContainer } from "@/components/shared/page-container";
import {
  CriticalityBadge,
  ProvenanceBadge,
  StatusBadge,
} from "@/components/shared/status-badge";
import type { CanonicalRoleCode } from "@/components/shared/types";
import { cn } from "@/components/shared/utils";
import {
  fetchFacilityInventory,
  fetchFacilityLedger,
  fetchFacilityMedicineBatches,
  fetchMedicines,
  unwrapBatchListResponse,
} from "./api-client";
import {
  InventoryEventModal,
  type InventoryEventKind,
} from "./inventory-event-modal";
import {
  buildBatchNumberColumn,
  buildLedgerReferenceColumn,
} from "./shared-columns";
import {
  BatchQualityBadge,
  canRecordInventoryEvents,
  diffCalendarDays,
  ExpiryStatusPill,
  FacilityScopeSelectBar,
  formatCategoryLabel,
  LedgerEventBadge,
  PreIntegrationBanner,
  SignedDeltaCell,
} from "./quantity-display";

type HubTab = "positions" | "batches" | "ledger";

type EnrichedPosition = InventoryPositionDTO & {
  medicine?: MedicineDTO;
};

type EnrichedBatch = BatchDTO & {
  medicine?: MedicineDTO;
};

type EnrichedLedgerEntry = LedgerEntryDTO & {
  medicine?: MedicineDTO;
  batchNumber?: string;
};

const INITIAL_BATCH_MEDICINE_LIMIT = 20;
const BATCH_CHUNK_SIZE = 5;

interface BatchGroupFetchResult {
  batches: BatchDTO[];
  unmounted: boolean;
  unauthorized: boolean;
  forbiddenError: ErrorStateProps | null;
  failures: string[];
  failedMedicineIds: string[];
}

async function fetchBatchGroup(
  facilityId: string,
  facilityCode: string,
  medicineIds: string[],
): Promise<BatchGroupFetchResult> {
  if (medicineIds.length === 0) {
    return {
      batches: [],
      unmounted: false,
      unauthorized: false,
      forbiddenError: null,
      failures: [],
      failedMedicineIds: [],
    };
  }

  const batchResults = await Promise.all(
    medicineIds.map(async (mId) => ({
      medicineId: mId,
      res: await fetchFacilityMedicineBatches(facilityId, mId),
    })),
  );

  const batches: BatchDTO[] = [];
  let unmounted = false;
  const failures: string[] = [];
  const failedMedicineIds: string[] = [];

  for (const { medicineId, res } of batchResults) {
    if (res.ok) {
      batches.push(...unwrapBatchListResponse(res.data));
    } else if (res.unmountedRoute) {
      unmounted = true;
    } else if (res.status === 401) {
      return {
        batches: [],
        unmounted: false,
        unauthorized: true,
        forbiddenError: null,
        failures: [],
        failedMedicineIds: [],
      };
    } else if (res.status === 403) {
      return {
        batches: [],
        unmounted: false,
        unauthorized: false,
        forbiddenError: {
          kind: "forbidden",
          code: res.error.code,
          message: res.error.message,
          requestId: res.error.requestId,
        },
        failures: [],
        failedMedicineIds: [],
      };
    } else {
      failedMedicineIds.push(medicineId);
      failures.push(
        `${res.error.code}: ${res.error.message} (Ref: ${res.error.requestId})`,
      );
    }
  }

  if (unmounted) {
    failures.push(
      `ROUTE_NOT_MOUNTED: Batch endpoint unavailable for ${facilityCode}.`,
    );
  }

  return {
    batches,
    unmounted,
    unauthorized: false,
    forbiddenError: null,
    failures,
    failedMedicineIds,
  };
}

const BATCH_STATUS_FILTERS = [
  "ALL",
  "ELIGIBLE",
  "EXPIRING_30D",
  "EXPIRED",
  "QUARANTINED",
  "RESERVED",
] as const;

const LEDGER_EVENT_FILTERS = [
  "ALL",
  "RECEIPT",
  "CONSUMPTION",
  "ADJUSTMENT_IN",
  "ADJUSTMENT_OUT",
  "RESERVE",
  "RELEASE_RESERVATION",
  "QUARANTINE",
  "RELEASE_QUARANTINE",
  "EXPIRE",
  "DISPATCH",
  "TRANSFER_RECEIPT",
  "WRITE_OFF",
] as const;

export function InventoryHubClient({
  actorRoles,
  allowPreviewFallback = false,
}: {
  actorRoles: CanonicalRoleCode[];
  allowPreviewFallback?: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    user,
    accessibleFacilities,
    activeFacilityId,
    setActiveFacilityId,
    withShellParams,
  } = useShell();

  const pathname = "/inventory";

  const activeTab = React.useMemo<HubTab>(() => {
    const raw = searchParams.get("tab");
    if (raw === "batches" || raw === "ledger") return raw;
    if (raw === "positions") return "positions";
    if (searchParams.get("medicineId")) return "batches";
    return "positions";
  }, [searchParams]);

  const selectedMedicineId = searchParams.get("medicineId") ?? "";

  const updateHubParams = React.useCallback(
    (updates: { tab?: HubTab | null; medicineId?: string | null }) => {
      const next = new URLSearchParams(searchParams.toString());
      if (updates.tab !== undefined) {
        if (!updates.tab) next.delete("tab");
        else next.set("tab", updates.tab);
      }
      if (updates.medicineId !== undefined) {
        if (!updates.medicineId) next.delete("medicineId");
        else next.set("medicineId", updates.medicineId);
      }
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [router, searchParams],
  );

  const setActiveTab = React.useCallback(
    (nextTab: HubTab) => {
      updateHubParams({ tab: nextTab });
    },
    [updateHubParams],
  );

  const setSelectedMedicineId = React.useCallback(
    (nextMedId: string) => {
      updateHubParams({ medicineId: nextMedId || null });
    },
    [updateHubParams],
  );

  const [searchQuery, setSearchQuery] = React.useState("");
  const [categoryFilter, setCategoryFilter] = React.useState("ALL");
  const [batchStatusFilter, setBatchStatusFilter] =
    React.useState<(typeof BATCH_STATUS_FILTERS)[number]>("ALL");
  const [ledgerEventFilter, setLedgerEventFilter] =
    React.useState<(typeof LEDGER_EVENT_FILTERS)[number]>("ALL");

  const [ledgerPage, setLedgerPage] = React.useState(1);
  const [ledgerPageSize, setLedgerPageSize] = React.useState(25);

  const [medicines, setMedicines] = React.useState<MedicineDTO[]>([]);
  const [positions, setPositions] = React.useState<InventoryPositionDTO[]>([]);
  const [batches, setBatches] = React.useState<BatchDTO[]>([]);
  const [ledgerEntries, setLedgerEntries] = React.useState<LedgerEntryDTO[]>([]);
  const [ledgerTotal, setLedgerTotal] = React.useState(0);
  const [ledgerError, setLedgerError] = React.useState<string | null>(null);
  const [batchError, setBatchError] = React.useState<string | null>(null);
  const [remainingBatchMedicineIds, setRemainingBatchMedicineIds] =
    React.useState<string[]>([]);
  const [totalBatchMedicineCount, setTotalBatchMedicineCount] =
    React.useState(0);
  const [loadingMoreBatches, setLoadingMoreBatches] = React.useState(false);

  const [loading, setLoading] = React.useState(true);
  const [errorState, setErrorState] = React.useState<ErrorStateProps | null>(null);
  const [unmountedEndpoints, setUnmountedEndpoints] = React.useState<string[]>([]);
  const [reloadNonce, setReloadNonce] = React.useState(0);
  const latestScopeRef = React.useRef("");

  const [modalOpen, setModalOpen] = React.useState(false);
  const [modalEventKind, setModalEventKind] =
    React.useState<InventoryEventKind>("ADJUSTMENT");
  const [modalDefaultMedicineId, setModalDefaultMedicineId] = React.useState<
    string | undefined
  >(undefined);
  const [modalDefaultBatchId, setModalDefaultBatchId] = React.useState<
    string | undefined
  >(undefined);

  const effectiveFacility = React.useMemo(() => {
    if (activeFacilityId) {
      return (
        accessibleFacilities.find((f) => f.id === activeFacilityId) ?? null
      );
    }
    return accessibleFacilities[0] ?? null;
  }, [activeFacilityId, accessibleFacilities]);

  React.useEffect(() => {
    latestScopeRef.current = `${effectiveFacility?.id ?? ""}:${selectedMedicineId}:${reloadNonce}`;
  }, [effectiveFacility?.id, selectedMedicineId, reloadNonce]);

  React.useEffect(() => {
    let cancelled = false;

    async function load() {
      if (!effectiveFacility) {
        setLoading(false);
        return;
      }

      setLoading(true);
      setErrorState(null);
      setLedgerError(null);
      setBatchError(null);
      setRemainingBatchMedicineIds([]);
      setTotalBatchMedicineCount(0);
      setLoadingMoreBatches(false);
      const pendingRoutes: string[] = [];
      const previewMod = allowPreviewFallback
        ? await import("./contract-preview-data")
        : null;

      const [medRes, invRes, ledgerRes] = await Promise.all([
        fetchMedicines({ page: 1, pageSize: 100 }),
        fetchFacilityInventory(effectiveFacility.id, { page: 1, pageSize: 100 }),
        fetchFacilityLedger(effectiveFacility.id, {
          page: ledgerPage,
          pageSize: ledgerPageSize,
          medicineId: selectedMedicineId || undefined,
          eventType:
            ledgerEventFilter !== "ALL" ? ledgerEventFilter : undefined,
        }),
      ]);

      if (cancelled) return;

      let medList: MedicineDTO[] = [];
      if (medRes.ok) {
        medList = medRes.data.data;
      } else if (medRes.unmountedRoute && previewMod) {
        pendingRoutes.push("GET /api/v1/medicines");
        medList = previewMod.PREVIEW_MEDICINES;
      } else if (medRes.status === 401) {
        router.replace("/login");
        return;
      } else {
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

      let posList: InventoryPositionDTO[] = [];
      if (invRes.ok) {
        posList = invRes.data.data;
      } else if (invRes.unmountedRoute && previewMod) {
        pendingRoutes.push(
          `GET /api/v1/facilities/${effectiveFacility.code}/inventory`,
        );
        posList = previewMod.getPreviewInventoryPositionsForFacility(
          effectiveFacility,
        );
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

      // Fetch batches per medicine from approved endpoint in a bounded initial window
      const allTargetMedicineIds = selectedMedicineId
        ? [selectedMedicineId]
        : Array.from(new Set(posList.map((p) => p.medicineId)));
      const targetMedicineIds = allTargetMedicineIds.slice(
        0,
        INITIAL_BATCH_MEDICINE_LIMIT,
      );
      let deferredMedicineIds = allTargetMedicineIds.slice(
        INITIAL_BATCH_MEDICINE_LIMIT,
      );

      let batchList: BatchDTO[] = [];
      if (targetMedicineIds.length > 0) {
        const outcome = await fetchBatchGroup(
          effectiveFacility.id,
          effectiveFacility.code,
          targetMedicineIds,
        );
        if (cancelled) return;
        if (outcome.unauthorized) {
          router.replace("/login");
          return;
        }
        if (outcome.forbiddenError) {
          setErrorState(outcome.forbiddenError);
          setLoading(false);
          return;
        }
        if (outcome.unmounted && previewMod) {
          pendingRoutes.push(
            `GET /api/v1/facilities/${effectiveFacility.code}/medicines/:medicineId/batches`,
          );
          batchList = previewMod.getPreviewBatchesForFacility(
            effectiveFacility,
            selectedMedicineId || undefined,
          );
          deferredMedicineIds = [];
        } else {
          batchList = outcome.batches;
          if (outcome.failures.length > 0) {
            setBatchError(outcome.failures[0]);
          }
        }
      }

      if (ledgerRes.ok) {
        setLedgerEntries(ledgerRes.data.data);
        setLedgerTotal(ledgerRes.data.pagination.total);
      } else if (ledgerRes.status === 401) {
        router.replace("/login");
        return;
      } else if (ledgerRes.status === 403) {
        setErrorState({
          kind: "forbidden",
          code: ledgerRes.error.code,
          message: ledgerRes.error.message,
          requestId: ledgerRes.error.requestId,
        });
        setLoading(false);
        return;
      } else {
        setLedgerEntries([]);
        setLedgerTotal(0);
        setLedgerError(
          `${ledgerRes.error.code}: ${ledgerRes.error.message} (Ref: ${ledgerRes.error.requestId})`,
        );
      }

      setMedicines(medList);
      setPositions(posList);
      setBatches(
        [...batchList].sort((a, b) => a.expiryDate.localeCompare(b.expiryDate)),
      );
      setRemainingBatchMedicineIds(deferredMedicineIds);
      setTotalBatchMedicineCount(
        deferredMedicineIds.length > 0 ? allTargetMedicineIds.length : 0,
      );
      setUnmountedEndpoints(Array.from(new Set(pendingRoutes)));
      setLoading(false);
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [
    effectiveFacility,
    selectedMedicineId,
    ledgerPage,
    ledgerPageSize,
    ledgerEventFilter,
    reloadNonce,
    allowPreviewFallback,
    router,
  ]);

  const handleLoadRemainingBatches = React.useCallback(async () => {
    if (
      !effectiveFacility ||
      loadingMoreBatches ||
      remainingBatchMedicineIds.length === 0
    ) {
      return;
    }

    const expectedScope = `${effectiveFacility.id}:${selectedMedicineId}:${reloadNonce}`;
    const queue = [...remainingBatchMedicineIds];
    const unprocessedIds: string[] = [];
    const loadedBatches: BatchDTO[] = [];
    const failures: string[] = [];

    setLoadingMoreBatches(true);
    setBatchError(null);

    try {
      for (let i = 0; i < queue.length; i += BATCH_CHUNK_SIZE) {
        if (latestScopeRef.current !== expectedScope) {
          return;
        }
        const chunkIds = queue.slice(i, i + BATCH_CHUNK_SIZE);
        const outcome = await fetchBatchGroup(
          effectiveFacility.id,
          effectiveFacility.code,
          chunkIds,
        );
        if (latestScopeRef.current !== expectedScope) {
          return;
        }
        if (outcome.unauthorized) {
          router.replace("/login");
          return;
        }
        if (outcome.forbiddenError) {
          setErrorState(outcome.forbiddenError);
          return;
        }
        if (outcome.unmounted) {
          failures.push(...outcome.failures);
          unprocessedIds.push(...queue.slice(i));
          break;
        }
        loadedBatches.push(...outcome.batches);
        if (outcome.failedMedicineIds.length > 0) {
          unprocessedIds.push(...outcome.failedMedicineIds);
        }
        if (outcome.failures.length > 0) {
          failures.push(...outcome.failures);
        }
      }

      if (latestScopeRef.current !== expectedScope) {
        return;
      }

      if (loadedBatches.length > 0) {
        setBatches((prev) => {
          const byId = new Map<string, BatchDTO>();
          for (const b of prev) byId.set(b.id, b);
          for (const b of loadedBatches) byId.set(b.id, b);
          return Array.from(byId.values()).sort((a, b) =>
            a.expiryDate.localeCompare(b.expiryDate),
          );
        });
      }
      setRemainingBatchMedicineIds(unprocessedIds);
      if (failures.length > 0) {
        setBatchError(failures[0]);
      }
    } finally {
      if (latestScopeRef.current === expectedScope) {
        setLoadingMoreBatches(false);
      }
    }
  }, [
    effectiveFacility,
    loadingMoreBatches,
    reloadNonce,
    remainingBatchMedicineIds,
    router,
    selectedMedicineId,
  ]);

  const medicineById = React.useMemo(
    () => new Map(medicines.map((m) => [m.id, m])),
    [medicines],
  );
  const batchById = React.useMemo(
    () => new Map(batches.map((b) => [b.id, b])),
    [batches],
  );

  const categories = React.useMemo(() => {
    const set = new Set<string>();
    for (const m of medicines) set.add(m.category);
    return ["ALL", ...Array.from(set).sort()];
  }, [medicines]);

  const asOfRefDate = positions[0]?.asOf ?? null;

  const filteredPositions = React.useMemo<EnrichedPosition[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    return positions
      .map((p) => ({ ...p, medicine: medicineById.get(p.medicineId) }))
      .filter((row) => {
        if (selectedMedicineId && row.medicineId !== selectedMedicineId) {
          return false;
        }
        if (
          categoryFilter !== "ALL" &&
          row.medicine?.category !== categoryFilter
        ) {
          return false;
        }
        if (q) {
          const hay = `${row.medicine?.canonicalCode ?? ""} ${row.medicine?.genericName ?? ""} ${row.medicine?.displayName ?? ""} ${row.medicine?.strength ?? ""} ${row.medicine?.category ?? ""} ${row.medicineId}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
  }, [positions, medicineById, selectedMedicineId, categoryFilter, searchQuery]);

  const filteredBatches = React.useMemo<EnrichedBatch[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    const refDay = asOfRefDate ? asOfRefDate.slice(0, 10) : null;

    return batches
      .map((b) => ({ ...b, medicine: medicineById.get(b.medicineId) }))
      .filter((b) => {
        if (selectedMedicineId && b.medicineId !== selectedMedicineId) {
          return false;
        }
        if (
          categoryFilter !== "ALL" &&
          b.medicine?.category !== categoryFilter
        ) {
          return false;
        }
        if (q) {
          const hay = `${b.batchNumber} ${b.medicine?.canonicalCode ?? ""} ${b.medicine?.genericName ?? ""} ${b.medicine?.category ?? ""}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        const days = refDay ? diffCalendarDays(b.expiryDate, refDay) : null;
        const isExpired =
          b.expiredQuantity > 0 ||
          b.qualityStatus === "EXPIRED" ||
          (days !== null && days < 0);

        if (batchStatusFilter === "ELIGIBLE") {
          return !isExpired && b.usableAvailableQuantity > 0;
        }
        if (batchStatusFilter === "EXPIRING_30D") {
          return !isExpired && days !== null && days <= 30;
        }
        if (batchStatusFilter === "EXPIRED") {
          return isExpired;
        }
        if (batchStatusFilter === "QUARANTINED") {
          return b.quarantinedQuantity > 0;
        }
        if (batchStatusFilter === "RESERVED") {
          return b.reservedQuantity > 0;
        }
        return true;
      });
  }, [
    batches,
    medicineById,
    selectedMedicineId,
    categoryFilter,
    searchQuery,
    batchStatusFilter,
    asOfRefDate,
  ]);

  const filteredLedger = React.useMemo<EnrichedLedgerEntry[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    return ledgerEntries
      .map((entry) => ({
        ...entry,
        medicine: medicineById.get(entry.medicineId),
        batchNumber: batchById.get(entry.batchId)?.batchNumber,
      }))
      .filter((entry) => {
        if (selectedMedicineId && entry.medicineId !== selectedMedicineId) {
          return false;
        }
        if (
          categoryFilter !== "ALL" &&
          entry.medicine?.category !== categoryFilter
        ) {
          return false;
        }
        if (
          ledgerEventFilter !== "ALL" &&
          entry.eventType !== ledgerEventFilter
        ) {
          return false;
        }
        if (q) {
          const hay = `${entry.eventType} ${entry.reason} ${entry.referenceId} ${entry.batchId} ${entry.batchNumber ?? ""} ${entry.medicine?.genericName ?? ""} ${entry.medicine?.canonicalCode ?? ""}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
  }, [
    ledgerEntries,
    medicineById,
    batchById,
    selectedMedicineId,
    categoryFilter,
    ledgerEventFilter,
    searchQuery,
  ]);

  const permission = canRecordInventoryEvents(
    actorRoles,
    effectiveFacility?.id ?? null,
    user.facilityIds,
  );

  const openEventModal = React.useCallback(
    (
      kind: InventoryEventKind,
      opts?: { medicineId?: string; batchId?: string },
    ) => {
      setModalEventKind(kind);
      setModalDefaultMedicineId(
        opts?.medicineId ?? (selectedMedicineId || medicines[0]?.id),
      );
      setModalDefaultBatchId(opts?.batchId ?? batches[0]?.id);
      setModalOpen(true);
    },
    [selectedMedicineId, medicines, batches],
  );

  const hasFilters =
    Boolean(searchQuery.trim()) ||
    Boolean(selectedMedicineId) ||
    categoryFilter !== "ALL" ||
    batchStatusFilter !== "ALL" ||
    ledgerEventFilter !== "ALL";

  const clearFilters = React.useCallback(() => {
    setSearchQuery("");
    updateHubParams({ medicineId: null });
    setCategoryFilter("ALL");
    setBatchStatusFilter("ALL");
    setLedgerEventFilter("ALL");
  }, [updateHubParams]);

  const positionColumns = React.useMemo<DataTableColumn<EnrichedPosition>[]>(
    () => [
      {
        id: "medicine",
        header: "Medicine",
        minWidthClass: "min-w-[220px]",
        sortable: true,
        sortValue: (r) => r.medicine?.genericName ?? r.medicineId,
        renderCell: (r) => (
          <div>
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              {r.medicine ? (
                <span className="mb-mono shrink-0 whitespace-nowrap text-xs font-semibold text-[#0F766E]">
                  {r.medicine.canonicalCode}
                </span>
              ) : null}
              <Link
                href={withShellParams(`/medicines/${r.medicineId}`)}
                onClick={(e) => e.stopPropagation()}
                className="font-semibold text-[#0F172A] hover:text-[#0F766E] hover:underline"
              >
                {r.medicine?.genericName ?? r.medicineId}
              </Link>
            </div>
            {r.medicine ? (
              <p className="text-[11px] text-[#475569]">
                {r.medicine.strength} · {r.medicine.dosageForm}
                {r.medicine.dosageForm.trim().toLowerCase() !==
                r.medicine.unitOfMeasure.trim().toLowerCase()
                  ? ` (${r.medicine.unitOfMeasure})`
                  : ""}
              </p>
            ) : null}
          </div>
        ),
      },
      {
        id: "category",
        header: "Category & Tier",
        renderCell: (r) =>
          r.medicine ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 text-[11px] font-medium text-[#334155]">
                {formatCategoryLabel(r.medicine.category)}
              </span>
              <CriticalityBadge criticality={r.medicine.criticality} compact />
            </div>
          ) : (
            "—"
          ),
      },
      {
        id: "physical",
        header: "On-Hand (Physical)",
        align: "right",
        numeric: true,
        sortable: true,
        sortValue: (r) => r.physicalQuantity,
        renderCell: (r) => (
          <span className="font-semibold text-[#0F172A]">
            {r.physicalQuantity}
          </span>
        ),
      },
      {
        id: "available",
        header: "Available (Usable)",
        align: "right",
        numeric: true,
        sortable: true,
        sortValue: (r) => r.usableAvailableQuantity,
        renderCell: (r) => (
          <span className="font-semibold text-[#166534]">
            {r.usableAvailableQuantity}
          </span>
        ),
      },
      {
        id: "reserved",
        header: "Reserved",
        align: "right",
        numeric: true,
        sortable: true,
        sortValue: (r) => r.reservedQuantity,
        renderCell: (r) => (
          <span className="text-[#075985]">{r.reservedQuantity}</span>
        ),
      },
      {
        id: "quarantined",
        header: "Quarantined",
        align: "right",
        numeric: true,
        renderCell: (r) => (
          <span className="text-[#9A3412]">{r.quarantinedQuantity}</span>
        ),
      },
      {
        id: "expired",
        header: "Expired",
        align: "right",
        numeric: true,
        renderCell: (r) => (
          <span className="text-[#991B1B]">{r.expiredQuantity}</span>
        ),
      },
      {
        id: "incoming",
        header: "Incoming / In-Transit",
        align: "right",
        numeric: true,
        sortable: true,
        sortValue: (r) => r.inTransitInboundQuantity,
        renderCell: (r) => (
          <div className="inline-flex flex-col items-end">
            <span className="inline-flex items-center gap-1 rounded bg-[#F0F9FF] px-2 py-0.5 text-xs font-semibold text-[#075985]">
              <Truck className="size-3" aria-hidden="true" />
              {r.inTransitInboundQuantity}
            </span>
            <span className="text-[10px] text-[#475569]">Projected inbound</span>
          </div>
        ),
      },
      {
        id: "actions",
        header: "Actions",
        align: "right",
        hideable: false,
        renderCell: (r) => (
          <div
            className="flex items-center justify-end gap-1.5"
            onClick={(e) => e.stopPropagation()}
          >
            <Button
              variant="outline"
              size="xs"
              onClick={() => {
                updateHubParams({ medicineId: r.medicineId, tab: "batches" });
              }}
            >
              Batches
            </Button>
            {permission.allowed ? (
              <Button
                variant="ghost"
                size="xs"
                onClick={() =>
                  openEventModal("CONSUMPTION", { medicineId: r.medicineId })
                }
                title="Record stock movement for this medicine"
              >
                <SlidersHorizontal className="size-3.5" aria-hidden="true" />
              </Button>
            ) : null}
          </div>
        ),
      },
    ],
    [withShellParams, permission.allowed, openEventModal, updateHubParams],
  );

  const batchColumns = React.useMemo<DataTableColumn<EnrichedBatch>[]>(
    () => [
      buildBatchNumberColumn<EnrichedBatch>(withShellParams),
      {
        id: "medicine",
        header: "Medicine",
        minWidthClass: "min-w-[200px]",
        sortable: true,
        sortValue: (b) => b.medicine?.genericName ?? b.medicineId,
        renderCell: (b) => (
          <div>
            <Link
              href={withShellParams(`/medicines/${b.medicineId}`)}
              onClick={(e) => e.stopPropagation()}
              className="font-medium text-[#0F172A] hover:text-[#0F766E] hover:underline"
            >
              {b.medicine?.genericName ?? b.medicineId}
            </Link>
            {b.medicine ? (
              <p className="text-[11px] text-[#475569]">
                {b.medicine.canonicalCode} · {b.medicine.strength}{" "}
                {b.medicine.dosageForm}
              </p>
            ) : null}
          </div>
        ),
      },
      {
        id: "expiry",
        header: "Expiry Date",
        sortable: true,
        sortValue: (b) => b.expiryDate,
        renderCell: (b) => (
          <ExpiryStatusPill
            expiryDate={b.expiryDate}
            expiredQuantity={b.expiredQuantity}
            referenceDate={asOfRefDate}
            compact
          />
        ),
      },
      {
        id: "status",
        header: "Status",
        renderCell: (b) => (
          <BatchQualityBadge batch={b} referenceDate={asOfRefDate} compact />
        ),
      },
      {
        id: "physical",
        header: "On-Hand",
        align: "right",
        numeric: true,
        sortable: true,
        sortValue: (b) => b.physicalQuantity,
        renderCell: (b) => (
          <span className="font-semibold text-[#0F172A]">
            {b.physicalQuantity}
          </span>
        ),
      },
      {
        id: "available",
        header: "Available",
        align: "right",
        numeric: true,
        sortable: true,
        sortValue: (b) => b.usableAvailableQuantity,
        renderCell: (b) => (
          <span className="font-semibold text-[#166534]">
            {b.usableAvailableQuantity}
          </span>
        ),
      },
      {
        id: "reserved",
        header: "Reserved",
        align: "right",
        numeric: true,
        renderCell: (b) => (
          <span className="text-[#075985]">{b.reservedQuantity}</span>
        ),
      },
      {
        id: "quarantined",
        header: "Quarantined",
        align: "right",
        numeric: true,
        renderCell: (b) => (
          <span className="text-[#9A3412]">{b.quarantinedQuantity}</span>
        ),
      },
      {
        id: "expired",
        header: "Expired",
        align: "right",
        numeric: true,
        renderCell: (b) => (
          <span className="text-[#991B1B]">{b.expiredQuantity}</span>
        ),
      },
      {
        id: "actions",
        header: "Actions",
        align: "right",
        hideable: false,
        renderCell: (b) => (
          <div
            className="flex items-center justify-end gap-1.5"
            onClick={(e) => e.stopPropagation()}
          >
            <Button variant="outline" size="xs" asChild>
              <Link href={withShellParams(`/inventory/batches/${b.id}`)}>
                Inspect
              </Link>
            </Button>
            {permission.allowed ? (
              <Button
                variant="ghost"
                size="xs"
                onClick={() =>
                  openEventModal("ADJUSTMENT", {
                    medicineId: b.medicineId,
                    batchId: b.id,
                  })
                }
                title="Adjust or quarantine this batch"
              >
                <SlidersHorizontal className="size-3.5" aria-hidden="true" />
              </Button>
            ) : null}
          </div>
        ),
      },
    ],
    [withShellParams, asOfRefDate, permission.allowed, openEventModal],
  );

  const ledgerColumns = React.useMemo<DataTableColumn<EnrichedLedgerEntry>[]>(
    () => [
      {
        id: "createdAt",
        header: "Timestamp (UTC)",
        mono: true,
        renderCell: (e) => e.createdAt.replace("T", " ").slice(0, 19),
      },
      {
        id: "eventType",
        header: "Event Type",
        renderCell: (e) => <LedgerEventBadge eventType={e.eventType} compact />,
      },
      {
        id: "medicine",
        header: "Medicine & Batch",
        minWidthClass: "min-w-[200px]",
        renderCell: (e) => (
          <div className="space-y-0.5">
            <Link
              href={withShellParams(`/medicines/${e.medicineId}`)}
              className="block text-xs font-semibold text-[#0F172A] hover:text-[#0F766E] hover:underline"
            >
              {e.medicine?.genericName ?? `Med ${e.medicineId.slice(0, 8)}…`}
            </Link>
            <Link
              href={withShellParams(`/inventory/batches/${e.batchId}`)}
              className="mb-mono inline-block text-[11px] font-medium text-[#0F766E] hover:underline"
            >
              {e.batchNumber ?? `Batch ${e.batchId.slice(0, 8)}…`}
            </Link>
          </div>
        ),
      },
      {
        id: "physicalDelta",
        header: "Physical Δ",
        align: "right",
        numeric: true,
        renderCell: (e) => <SignedDeltaCell delta={e.physicalDelta} />,
      },
      {
        id: "reservedDelta",
        header: "Reserved Δ",
        align: "right",
        numeric: true,
        renderCell: (e) => <SignedDeltaCell delta={e.reservedDelta} />,
      },
      {
        id: "quarantinedDelta",
        header: "Quarantined Δ",
        align: "right",
        numeric: true,
        renderCell: (e) => <SignedDeltaCell delta={e.quarantinedDelta} />,
      },
      {
        id: "expiredDelta",
        header: "Expired Δ",
        align: "right",
        numeric: true,
        renderCell: (e) => <SignedDeltaCell delta={e.expiredDelta} />,
      },
      {
        id: "reason",
        header: "Reason",
        minWidthClass: "min-w-[210px]",
        renderCell: (e) => (
          <span className="text-xs text-[#334155]">{e.reason}</span>
        ),
      },
      buildLedgerReferenceColumn<EnrichedLedgerEntry>(withShellParams),
    ],
    [withShellParams],
  );

  // Fail closed if non-admin user has 0 facility memberships
  if (!user.roles.includes("PLATFORM_ADMIN") && accessibleFacilities.length === 0) {
    return (
      <PageContainer title="Inventory & Transaction Ledger Hub">
        <ErrorState
          kind="forbidden"
          title="No active facility memberships"
          message="Your account has no active facility memberships. Facility inventory, batch details, and ledgers require active facility scope."
          backHref="/dashboard"
        />
      </PageContainer>
    );
  }

  const reservedSkuCount = positions.filter((p) => p.reservedQuantity > 0).length;
  const blockedSkuCount = positions.filter(
    (p) => p.quarantinedQuantity > 0 || p.expiredQuantity > 0,
  ).length;
  const incomingSkuCount = positions.filter(
    (p) => p.inTransitInboundQuantity > 0,
  ).length;

  return (
    <PageContainer
      title="Inventory & Transaction Ledger Hub"
      description="Inspect facility-scoped stock positions, FEFO batch inventory, incoming in-transit supply, immutable ledger movements, and record permitted inventory events."
      provenance={
        activeTab === "ledger" && !ledgerError
          ? "VERIFIED"
          : unmountedEndpoints.length > 0
            ? "SIMULATED"
            : "VERIFIED"
      }
      badge={
        effectiveFacility ? (
          <StatusBadge
            tone="surplus"
            icon={Boxes}
            label={`${effectiveFacility.code} · ${effectiveFacility.name}`}
            compact
          />
        ) : undefined
      }
      actions={
        effectiveFacility ? (
          permission.allowed ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => openEventModal("RECEIPT")}
              >
                <PackagePlus className="size-3.5" aria-hidden="true" />
                <span>Record Receipt</span>
              </Button>
              <Button
                variant="default"
                size="sm"
                onClick={() => openEventModal("ADJUSTMENT")}
              >
                <SlidersHorizontal className="size-3.5" aria-hidden="true" />
                <span>Record Inventory Event</span>
              </Button>
            </div>
          ) : (
            <StatusBadge
              tone="neutral"
              icon={Lock}
              label="Read-Only Inventory Scope"
              compact
            />
          )
        ) : undefined
      }
      banner={
        unmountedEndpoints.length > 0 ||
        batchError ||
        remainingBatchMedicineIds.length > 0 ? (
          <div className="space-y-2">
            {unmountedEndpoints.length > 0 ? (
              <PreIntegrationBanner endpoints={unmountedEndpoints} />
            ) : null}
            {remainingBatchMedicineIds.length > 0 ? (
              <ErrorBanner
                tone="caution"
                title={`Showing batches for ${Math.max(0, totalBatchMedicineCount - remainingBatchMedicineIds.length)} of ${totalBatchMedicineCount} stocked medicines`}
                message={`Initial FEFO hydration covers ${Math.max(0, totalBatchMedicineCount - remainingBatchMedicineIds.length)} of ${totalBatchMedicineCount} stocked medicines (${remainingBatchMedicineIds.length} remaining) to keep facility load bounded.`}
                action={
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={loadingMoreBatches}
                    onClick={() => {
                      void handleLoadRemainingBatches();
                    }}
                  >
                    {loadingMoreBatches
                      ? "Loading Remaining Batches..."
                      : `Load Remaining Batches (${remainingBatchMedicineIds.length})`}
                  </Button>
                }
              />
            ) : null}
            {batchError ? (
              <ErrorBanner
                tone="critical"
                title="Unable to load complete batch inventory"
                message={batchError}
                onRetry={() => setReloadNonce((n) => n + 1)}
              />
            ) : null}
          </div>
        ) : undefined
      }
    >
      {/* Facility Selector & Filter Bar */}
      <Card>
        <CardContent className="space-y-4 p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <FacilityScopeSelectBar
              id="inventory-hub-facility"
              label="Active Facility"
              facilities={accessibleFacilities}
              selectedFacilityId={effectiveFacility?.id ?? null}
              onSelectFacility={(nextId) => {
                setActiveFacilityId(nextId);
                setLedgerPage(1);
              }}
              allowAll={false}
            />

            <div className="flex flex-wrap items-center gap-2 text-xs text-[#475569]">
              <ShieldCheck className="size-4 text-[#166534]" aria-hidden="true" />
              <span>{permission.reason}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 border-t border-[#F1F5F9] pt-3">
            <div className="relative w-full min-w-0 flex-1 sm:min-w-[220px] sm:max-w-sm">
              <Search
                className="pointer-events-none absolute top-2.5 left-3 size-4 text-[#64748B]"
                aria-hidden="true"
              />
              <input
                id="inventory-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search medicine, batch number, reason..."
                aria-label="Search inventory and batches"
                className="h-9 w-full rounded-md border border-[#CBD5E1] bg-white pr-3 pl-9 text-sm text-[#0F172A] placeholder:text-[#64748B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
              />
            </div>

            <div className="flex w-full min-w-0 items-center gap-1.5 sm:w-auto">
              <label
                htmlFor="inventory-category-filter"
                className="shrink-0 text-xs font-semibold uppercase tracking-[0.04em] text-[#475569]"
              >
                Category
              </label>
              <select
                id="inventory-category-filter"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="h-9 w-full min-w-0 rounded-md border border-[#CBD5E1] bg-white px-2.5 text-xs font-medium text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] sm:w-auto"
              >
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat === "ALL" ? "All Categories" : formatCategoryLabel(cat)}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex w-full min-w-0 items-center gap-1.5 sm:w-auto">
              <label
                htmlFor="inventory-medicine-filter"
                className="shrink-0 text-xs font-semibold uppercase tracking-[0.04em] text-[#475569]"
              >
                Medicine
              </label>
              <select
                id="inventory-medicine-filter"
                value={selectedMedicineId}
                onChange={(e) => {
                  setSelectedMedicineId(e.target.value);
                  setLedgerPage(1);
                }}
                className="h-9 w-full min-w-0 max-w-full rounded-md border border-[#CBD5E1] bg-white px-2.5 text-xs font-medium text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] sm:w-auto sm:max-w-[240px]"
              >
                <option value="">All Medicines</option>
                {medicines.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.canonicalCode} — {m.genericName}
                  </option>
                ))}
              </select>
            </div>

            {hasFilters ? (
              <Button variant="ghost" size="xs" onClick={clearFilters}>
                <FilterX className="size-3.5" aria-hidden="true" />
                <span>Clear Filters</span>
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {/* Non-Aggregated Scope Overview Strip (counts records, never sums heterogeneous units) */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]">
            Stocked SKUs ({effectiveFacility?.code ?? "—"})
          </p>
          <p className="mb-tabular mt-1 text-2xl font-semibold tracking-[-0.02em] text-[#0F172A]">
            {positions.length}
          </p>
          <p className="text-xs text-[#64748B]">
            Positions from facility inventory API
          </p>
        </Card>

        <Card className="p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]">
            SKUs with Reservations
          </p>
          <p className="mb-tabular mt-1 text-2xl font-semibold tracking-[-0.02em] text-[#0F766E]">
            {reservedSkuCount}
          </p>
          <p className="text-xs text-[#64748B]">
            Subset committed to approved transfers
          </p>
        </Card>

        <Card className="p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]">
            SKUs with Blocked / Expired Stock
          </p>
          <p className="mb-tabular mt-1 text-2xl font-semibold tracking-[-0.02em] text-[#9A3412]">
            {blockedSkuCount}
          </p>
          <p className="text-xs text-[#64748B]">
            Excluded from usable available pool
          </p>
        </Card>

        <Card className="p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]">
            SKUs with Incoming / In-Transit
          </p>
          <p className="mb-tabular mt-1 text-2xl font-semibold tracking-[-0.02em] text-[#0F766E]">
            {incomingSkuCount}
          </p>
          <p className="text-xs text-[#64748B]">
            Projected inbound only · Not on-hand
          </p>
        </Card>
      </div>

      {/* Hub Navigation Tabs */}
      <div
        role="tablist"
        aria-label="Inventory management views"
        className="flex flex-wrap items-center gap-2 border-b border-[#E2E8F0] pb-3"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "positions"}
          onClick={() => setActiveTab("positions")}
          className={cn(
            "inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]",
            activeTab === "positions"
              ? "bg-[#0F172A] text-white"
              : "border border-[#CBD5E1] bg-white text-[#475569] hover:bg-[#F1F5F9]",
          )}
        >
          <Layers className="size-3.5" aria-hidden="true" />
          <span>Stock Positions ({filteredPositions.length})</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "batches"}
          onClick={() => setActiveTab("batches")}
          className={cn(
            "inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]",
            activeTab === "batches"
              ? "bg-[#0F172A] text-white"
              : "border border-[#CBD5E1] bg-white text-[#475569] hover:bg-[#F1F5F9]",
          )}
        >
          <Boxes className="size-3.5" aria-hidden="true" />
          <span>Batch Inventory — FEFO ({filteredBatches.length})</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "ledger"}
          onClick={() => setActiveTab("ledger")}
          className={cn(
            "inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]",
            activeTab === "ledger"
              ? "bg-[#0F172A] text-white"
              : "border border-[#CBD5E1] bg-white text-[#475569] hover:bg-[#F1F5F9]",
          )}
        >
          <History className="size-3.5" aria-hidden="true" />
          <span>Transaction History ({ledgerTotal})</span>
          <ProvenanceBadge provenance="VERIFIED" compact />
        </button>
      </div>

      {errorState ? (
        <ErrorState {...errorState} />
      ) : activeTab === "positions" ? (
        <DataTable
          data={filteredPositions}
          columns={positionColumns}
          getRowId={(r) => `${r.facilityId}:${r.medicineId}`}
          caption={`Inventory positions for ${effectiveFacility?.code ?? ""}`}
          isLoading={loading}
          onRowClick={(r) => {
            updateHubParams({ medicineId: r.medicineId, tab: "batches" });
          }}
          toolbar={
            <p className="text-xs text-[#475569]">
              Balances distinguish physical on-hand, usable available, reserved,
              quarantined, expired, and separate incoming in-transit supply.
            </p>
          }
          emptyState={{
            variant: hasFilters ? "filtered" : "default",
            title: "No stock positions match current filters",
            actionLabel: hasFilters ? "Clear Filters" : undefined,
            onAction: hasFilters ? clearFilters : undefined,
          }}
          renderMobileCard={(r) => (
            <div className="space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="mb-mono text-xs font-semibold text-[#0F766E]">
                    {r.medicine?.canonicalCode}
                  </span>
                  <p className="text-sm font-semibold text-[#0F172A]">
                    {r.medicine?.genericName ?? r.medicineId}
                  </p>
                  {r.medicine ? (
                    <p className="text-xs text-[#64748B]">
                      {r.medicine.strength} · {r.medicine.dosageForm}
                    </p>
                  ) : null}
                </div>
                {r.medicine ? (
                  <CriticalityBadge criticality={r.medicine.criticality} compact />
                ) : null}
              </div>

              <div className="grid grid-cols-3 gap-2 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-2 text-xs">
                <div>
                  <p className="text-[10px] text-[#64748B]">On-Hand</p>
                  <p className="mb-tabular font-semibold">{r.physicalQuantity}</p>
                </div>
                <div>
                  <p className="text-[10px] text-[#64748B]">Available</p>
                  <p className="mb-tabular font-semibold text-[#166534]">
                    {r.usableAvailableQuantity}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] text-[#64748B]">Incoming</p>
                  <p className="mb-tabular font-semibold text-[#075985]">
                    {r.inTransitInboundQuantity}
                  </p>
                </div>
              </div>
            </div>
          )}
        />
      ) : activeTab === "batches" ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {BATCH_STATUS_FILTERS.map((st) => {
              const active = batchStatusFilter === st;
              return (
                <button
                  key={st}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setBatchStatusFilter(st)}
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]",
                    active
                      ? "border-[#0F172A] bg-[#0F172A] text-white"
                      : "border-[#CBD5E1] bg-white text-[#475569] hover:bg-[#F1F5F9]",
                  )}
                >
                  {st === "ALL"
                    ? "All Batches"
                    : st === "EXPIRING_30D"
                      ? "Expiring ≤ 30d"
                      : formatCategoryLabel(st)}
                </button>
              );
            })}
          </div>

          <DataTable
            data={filteredBatches}
            columns={batchColumns}
            getRowId={(b) => b.id}
            caption={`Batch inventory for ${effectiveFacility?.code ?? ""}`}
            isLoading={loading}
            onRowClick={(b) =>
              router.push(withShellParams(`/inventory/batches/${b.id}`))
            }
            emptyState={{
              variant: hasFilters ? "filtered" : "default",
              title: "No batches match the selected filters",
              actionLabel: hasFilters ? "Clear Filters" : undefined,
              onAction: hasFilters ? clearFilters : undefined,
            }}
          />
        </div>
      ) : (
        <div className="space-y-3">
          <Card className="border-[#E2E8F0] bg-[#F8FAFC]">
            <CardHeader className="border-b-0 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <ShieldCheck className="size-4 text-[#166534]" aria-hidden="true" />
                <div>
                  <CardTitle className="text-sm">
                    Immutable Inventory Transaction Ledger ({effectiveFacility?.code})
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Live append-only events from{" "}
                    <code className="mb-mono">
                      GET /api/v1/facilities/{effectiveFacility?.code}/ledger
                    </code>
                    . Corrections use compensating adjustment entries.
                  </CardDescription>
                </div>
              </div>
              <ProvenanceBadge provenance="VERIFIED" compact />
            </CardHeader>
          </Card>

          {ledgerError ? (
            <ErrorBanner
              tone="critical"
              title="Unable to load facility ledger"
              message={ledgerError}
              onRetry={() => setReloadNonce((n) => n + 1)}
            />
          ) : (
            <DataTable
              data={filteredLedger}
              columns={ledgerColumns}
              getRowId={(e) => e.id}
              caption={`Transaction ledger for ${effectiveFacility?.code ?? ""}`}
              isLoading={loading}
              toolbar={
                <div className="flex items-center gap-2">
                  <label
                    htmlFor="ledger-event-filter"
                    className="text-xs font-semibold uppercase tracking-[0.04em] text-[#475569]"
                  >
                    Event Type
                  </label>
                  <select
                    id="ledger-event-filter"
                    value={ledgerEventFilter}
                    onChange={(e) => {
                      setLedgerEventFilter(
                        e.target.value as (typeof LEDGER_EVENT_FILTERS)[number],
                      );
                      setLedgerPage(1);
                    }}
                    className="h-8 rounded-md border border-[#CBD5E1] bg-white px-2 text-xs font-medium text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                  >
                    {LEDGER_EVENT_FILTERS.map((evt) => (
                      <option key={evt} value={evt}>
                        {evt === "ALL" ? "All Event Types" : evt}
                      </option>
                    ))}
                  </select>
                </div>
              }
              pagination={{
                page: ledgerPage,
                pageSize: ledgerPageSize,
                total: ledgerTotal,
                pageSizeOptions: [25, 50, 100],
                onPageChange: setLedgerPage,
                onPageSizeChange: (next) => {
                  setLedgerPageSize(next);
                  setLedgerPage(1);
                },
              }}
              emptyState={{
                variant: hasFilters ? "filtered" : "default",
                title: "No ledger entries match active filters",
                actionLabel: hasFilters ? "Clear Filters" : undefined,
                onAction: hasFilters ? clearFilters : undefined,
              }}
            />
          )}
        </div>
      )}

      {effectiveFacility ? (
        <InventoryEventModal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          onSuccess={() => setReloadNonce((n) => n + 1)}
          facilityId={effectiveFacility.id}
          facilityLabel={`${effectiveFacility.code} — ${effectiveFacility.name}`}
          initialEventKind={modalEventKind}
          medicines={medicines}
          batches={batches}
          defaultMedicineId={modalDefaultMedicineId}
          defaultBatchId={modalDefaultBatchId}
          defaultConsumedAt={asOfRefDate ?? undefined}
        />
      ) : null}
    </PageContainer>
  );
}
