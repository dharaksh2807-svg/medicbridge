"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Boxes,
  History,
  Layers,
  PackagePlus,
  Pill,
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
import { EmptyState } from "@/components/shared/empty-state";
import { ErrorBanner, ErrorState, type ErrorStateProps } from "@/components/shared/error-state";
import { PageContainer } from "@/components/shared/page-container";
import {
  KpiRowSkeleton,
  TableSkeleton,
} from "@/components/shared/skeletons";
import {
  ColdChainBadge,
  CriticalityBadge,
  ProvenanceBadge,
  StatusBadge,
} from "@/components/shared/status-badge";
import type { CanonicalRoleCode, ShellFacilitySummary } from "@/components/shared/types";
import {
  fetchFacilityInventory,
  fetchFacilityLedger,
  fetchFacilityMedicineBatches,
  fetchMedicineById,
  unwrapBatchListResponse,
} from "@/components/inventory/api-client";
import {
  InventoryEventModal,
  type InventoryEventKind,
} from "@/components/inventory/inventory-event-modal";
import { buildBatchNumberColumn } from "@/components/inventory/shared-columns";
import {
  BatchQualityBadge,
  canRecordInventoryEvents,
  ExpiryStatusPill,
  FacilityScopeSelectBar,
  formatCategoryLabel,
  InventoryPositionSummaryCards,
  LedgerEventBadge,
  PreIntegrationBanner,
  SignedDeltaCell,
} from "@/components/inventory/quantity-display";

type FacilityPositionRow = {
  facility: ShellFacilitySummary;
  position: InventoryPositionDTO;
};

export function MedicineDetailClient({
  medicineId,
  actorRoles,
  allowPreviewFallback = false,
}: {
  medicineId: string;
  actorRoles: CanonicalRoleCode[];
  allowPreviewFallback?: boolean;
}) {
  const router = useRouter();
  const {
    user,
    accessibleFacilities,
    activeFacilityId,
    selectedFacility,
    setActiveFacilityId,
    setCustomBreadcrumbLabel,
    withShellParams,
  } = useShell();

  const [medicine, setMedicine] = React.useState<MedicineDTO | null>(null);
  const [selectedPosition, setSelectedPosition] =
    React.useState<InventoryPositionDTO | null>(null);
  const [batches, setBatches] = React.useState<BatchDTO[]>([]);
  const [ledger, setLedger] = React.useState<LedgerEntryDTO[]>([]);
  const [networkPositions, setNetworkPositions] = React.useState<
    FacilityPositionRow[]
  >([]);

  const [loading, setLoading] = React.useState(true);
  const [errorState, setErrorState] = React.useState<ErrorStateProps | null>(
    null,
  );
  const [unmountedEndpoints, setUnmountedEndpoints] = React.useState<string[]>(
    [],
  );
  const [partialError, setPartialError] = React.useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = React.useState(0);
  const [eventModalKind, setEventModalKind] =
    React.useState<InventoryEventKind | null>(null);

  React.useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setErrorState(null);
      setPartialError(null);
      const pendingRoutes: string[] = [];
      const partialFailures: string[] = [];
      const previewMod = allowPreviewFallback
        ? await import("@/components/inventory/contract-preview-data")
        : null;

      const medRes = await fetchMedicineById(medicineId);
      if (cancelled) return;

      let loadedMed: MedicineDTO | null = null;
      if (medRes.ok) {
        loadedMed = medRes.data.data;
      } else if (medRes.unmountedRoute && previewMod) {
        pendingRoutes.push(`GET /api/v1/medicines/${medicineId}`);
        loadedMed =
          previewMod.PREVIEW_MEDICINES.find((m) => m.id === medicineId) ?? null;
        if (!loadedMed) {
          setErrorState({
            kind: "not_found",
            title: "Medicine not found (404)",
            message:
              "No medicine record matches this identifier in the approved catalogue or preview fixtures.",
            backHref: withShellParams("/medicines"),
            backLabel: "Back to Medicine Catalogue",
          });
          setLoading(false);
          return;
        }
      } else {
        if (medRes.status === 401) {
          router.replace("/login");
          return;
        }
        setErrorState({
          kind:
            medRes.status === 403
              ? "forbidden"
              : medRes.status === 404
                ? "not_found"
                : "error",
          code: medRes.error.code,
          message: medRes.error.message,
          requestId: medRes.error.requestId,
          backHref: withShellParams("/medicines"),
          backLabel: "Back to Medicine Catalogue",
          onRetry: () => setReloadNonce((n) => n + 1),
        });
        setLoading(false);
        return;
      }

      setMedicine(loadedMed);
      setCustomBreadcrumbLabel(
        `/medicines/${medicineId}`,
        `${loadedMed.canonicalCode} · ${loadedMed.genericName}`,
      );

      if (selectedFacility) {
        const [invRes, batchRes, ledgerRes] = await Promise.all([
          fetchFacilityInventory(selectedFacility.id, {
            medicineId,
            page: 1,
            pageSize: 25,
          }),
          fetchFacilityMedicineBatches(selectedFacility.id, medicineId),
          fetchFacilityLedger(selectedFacility.id, {
            medicineId,
            page: 1,
            pageSize: 50,
          }),
        ]);
        if (cancelled) return;

        let pos: InventoryPositionDTO | null = null;
        if (invRes.ok) {
          pos =
            invRes.data.data.find((p) => p.medicineId === medicineId) ?? {
              facilityId: selectedFacility.id,
              medicineId,
              physicalQuantity: 0,
              reservedQuantity: 0,
              quarantinedQuantity: 0,
              expiredQuantity: 0,
              usableAvailableQuantity: 0,
              inTransitInboundQuantity: 0,
              asOf: "",
            };
        } else if (invRes.unmountedRoute && previewMod) {
          pendingRoutes.push(
            `GET /api/v1/facilities/${selectedFacility.code}/inventory`,
          );
          pos =
            previewMod.getPreviewInventoryPositionsForFacility(selectedFacility, {
              medicineId,
            })[0] ?? {
              facilityId: selectedFacility.id,
              medicineId,
              physicalQuantity: 0,
              reservedQuantity: 0,
              quarantinedQuantity: 0,
              expiredQuantity: 0,
              usableAvailableQuantity: 0,
              inTransitInboundQuantity: 0,
              asOf: previewMod.PREVIEW_AS_OF,
            };
        } else if (invRes.status === 401) {
          router.replace("/login");
          return;
        } else if (invRes.status === 403) {
          setErrorState({
            kind: "forbidden",
            code: invRes.error.code,
            message: invRes.error.message,
            requestId: invRes.error.requestId,
          });
          setLoading(false);
          return;
        } else {
          partialFailures.push(
            `Inventory (${invRes.error.code}): ${invRes.error.message}`,
          );
        }

        let batchList: BatchDTO[] = [];
        if (batchRes.ok) {
          batchList = unwrapBatchListResponse(batchRes.data);
        } else if (batchRes.unmountedRoute && previewMod) {
          pendingRoutes.push(
            `GET /api/v1/facilities/${selectedFacility.code}/medicines/${loadedMed.canonicalCode}/batches`,
          );
          batchList = previewMod.getPreviewBatchesForFacility(
            selectedFacility,
            medicineId,
          );
        } else if (batchRes.status === 401) {
          router.replace("/login");
          return;
        } else if (batchRes.status === 403) {
          setErrorState({
            kind: "forbidden",
            code: batchRes.error.code,
            message: batchRes.error.message,
            requestId: batchRes.error.requestId,
          });
          setLoading(false);
          return;
        } else {
          partialFailures.push(
            `Batches (${batchRes.error.code}): ${batchRes.error.message}`,
          );
        }

        let ledgerList: LedgerEntryDTO[] = [];
        if (ledgerRes.ok) {
          ledgerList = ledgerRes.data.data.filter(
            (e) => e.medicineId === medicineId,
          );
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
          partialFailures.push(
            `Ledger (${ledgerRes.error.code}): ${ledgerRes.error.message}`,
          );
        }

        setSelectedPosition(pos);
        setBatches(
          [...batchList].sort((a, b) =>
            a.expiryDate.localeCompare(b.expiryDate),
          ),
        );
        setLedger(ledgerList);
        setNetworkPositions([]);
      } else {
        const positionResults = await Promise.all(
          accessibleFacilities.map(async (facility) => {
            const res = await fetchFacilityInventory(facility.id, {
              medicineId,
              page: 1,
              pageSize: 10,
            });
            return { facility, res };
          }),
        );
        if (cancelled) return;

        const rows: FacilityPositionRow[] = [];
        let previewUsed = false;

        for (const { facility, res } of positionResults) {
          if (res.ok) {
            const match = res.data.data.find(
              (p) => p.medicineId === medicineId,
            );
            if (match) rows.push({ facility, position: match });
          } else if (res.unmountedRoute && previewMod) {
            previewUsed = true;
            const match = previewMod.getPreviewInventoryPositionsForFacility(
              facility,
              {
                medicineId,
              },
            )[0];
            if (match) rows.push({ facility, position: match });
          } else if (res.status !== 403 && res.status !== 404) {
            partialFailures.push(
              `${facility.code} inventory (${res.error.code}): ${res.error.message}`,
            );
          }
        }

        if (previewUsed) {
          pendingRoutes.push(
            "GET /api/v1/facilities/:facilityId/inventory",
          );
        }

        setSelectedPosition(null);
        setBatches([]);
        setLedger([]);
        setNetworkPositions(rows);
      }

      setUnmountedEndpoints(Array.from(new Set(pendingRoutes)));
      setPartialError(
        partialFailures.length > 0 ? partialFailures.join(" · ") : null,
      );
      setLoading(false);
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [
    medicineId,
    selectedFacility,
    accessibleFacilities,
    reloadNonce,
    allowPreviewFallback,
    router,
    setCustomBreadcrumbLabel,
    withShellParams,
  ]);

  const permission = canRecordInventoryEvents(
    actorRoles,
    selectedFacility?.id ?? null,
    user.facilityIds,
  );

  const canSelectAll =
    user.roles.includes("PLATFORM_ADMIN") || accessibleFacilities.length > 1;

  const batchColumns = React.useMemo<DataTableColumn<BatchDTO>[]>(
    () => [
      buildBatchNumberColumn<BatchDTO>(withShellParams),
      {
        id: "expiryDate",
        header: "Expiry Date",
        sortable: true,
        sortValue: (b) => b.expiryDate,
        renderCell: (b) => (
          <ExpiryStatusPill
            expiryDate={b.expiryDate}
            expiredQuantity={b.expiredQuantity}
            referenceDate={selectedPosition?.asOf}
            compact
          />
        ),
      },
      {
        id: "qualityStatus",
        header: "Status",
        renderCell: (b) => (
          <BatchQualityBadge
            batch={b}
            referenceDate={selectedPosition?.asOf}
            compact
          />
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
          <Button variant="outline" size="xs" asChild>
            <Link
              href={withShellParams(`/inventory/batches/${b.id}`)}
              onClick={(e) => e.stopPropagation()}
            >
              Inspect Batch
            </Link>
          </Button>
        ),
      },
    ],
    [selectedPosition?.asOf, withShellParams],
  );

  const facilityPositionColumns = React.useMemo<
    DataTableColumn<FacilityPositionRow>[]
  >(
    () => [
      {
        id: "facility",
        header: "Facility",
        sortable: true,
        sortValue: (r) => r.facility.code,
        renderCell: (r) => (
          <div>
            <span className="mb-mono mr-1.5 font-semibold text-[#1E40AF]">
              {r.facility.code}
            </span>
            <span className="font-medium text-[#0F172A]">
              {r.facility.name}
            </span>
          </div>
        ),
      },
      {
        id: "physical",
        header: "On-Hand (Physical)",
        align: "right",
        numeric: true,
        sortable: true,
        sortValue: (r) => r.position.physicalQuantity,
        renderCell: (r) => (
          <span className="font-semibold text-[#0F172A]">
            {r.position.physicalQuantity}
          </span>
        ),
      },
      {
        id: "available",
        header: "Available (Usable)",
        align: "right",
        numeric: true,
        sortable: true,
        sortValue: (r) => r.position.usableAvailableQuantity,
        renderCell: (r) => (
          <span className="font-semibold text-[#166534]">
            {r.position.usableAvailableQuantity}
          </span>
        ),
      },
      {
        id: "reserved",
        header: "Reserved",
        align: "right",
        numeric: true,
        renderCell: (r) => (
          <span className="text-[#075985]">{r.position.reservedQuantity}</span>
        ),
      },
      {
        id: "quarantined",
        header: "Quarantined",
        align: "right",
        numeric: true,
        renderCell: (r) => (
          <span className="text-[#9A3412]">
            {r.position.quarantinedQuantity}
          </span>
        ),
      },
      {
        id: "expired",
        header: "Expired",
        align: "right",
        numeric: true,
        renderCell: (r) => (
          <span className="text-[#991B1B]">{r.position.expiredQuantity}</span>
        ),
      },
      {
        id: "incoming",
        header: "Incoming / In-Transit",
        align: "right",
        numeric: true,
        renderCell: (r) => (
          <span className="inline-flex items-center gap-1 rounded bg-[#F0F9FF] px-2 py-0.5 text-xs font-semibold text-[#075985]">
            <Truck className="size-3" aria-hidden="true" />
            {r.position.inTransitInboundQuantity}
          </span>
        ),
      },
      {
        id: "actions",
        header: "Actions",
        align: "right",
        hideable: false,
        renderCell: (r) => (
          <Button
            variant="outline"
            size="xs"
            onClick={(e) => {
              e.stopPropagation();
              setActiveFacilityId(r.facility.id);
            }}
          >
            View Batches
          </Button>
        ),
      },
    ],
    [setActiveFacilityId],
  );

  const ledgerColumns = React.useMemo<DataTableColumn<LedgerEntryDTO>[]>(
    () => [
      {
        id: "createdAt",
        header: "Timestamp (UTC)",
        mono: true,
        renderCell: (e) => e.createdAt.replace("T", " ").slice(0, 19),
      },
      {
        id: "eventType",
        header: "Event",
        renderCell: (e) => <LedgerEventBadge eventType={e.eventType} compact />,
      },
      {
        id: "batchId",
        header: "Batch",
        mono: true,
        renderCell: (e) => (
          <Link
            href={withShellParams(`/inventory/batches/${e.batchId}`)}
            className="text-[#1E40AF] hover:underline"
          >
            {e.batchId.slice(0, 8)}…
          </Link>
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
        minWidthClass: "min-w-[200px]",
        renderCell: (e) => (
          <span className="text-xs text-[#334155]">{e.reason}</span>
        ),
      },
    ],
    [withShellParams],
  );

  if (errorState) {
    return (
      <PageContainer
        title="Medicine Detail"
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href={withShellParams("/medicines")}>
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              <span>Back to Catalogue</span>
            </Link>
          </Button>
        }
      >
        <ErrorState {...errorState} />
      </PageContainer>
    );
  }

  return (
    <PageContainer
      title={medicine ? medicine.genericName : "Loading medicine..."}
      description={
        medicine
          ? `${medicine.displayName} · ${medicine.strength} ${medicine.dosageForm}${
              medicine.dosageForm.trim().toLowerCase() !==
              medicine.unitOfMeasure.trim().toLowerCase()
                ? ` (${medicine.unitOfMeasure})`
                : ""
            }`
          : "Loading formulation specification and facility inventory positions..."
      }
      provenance={unmountedEndpoints.length > 0 ? "SIMULATED" : "VERIFIED"}
      badge={
        medicine ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusBadge
              tone="neutral"
              icon={Pill}
              label={medicine.canonicalCode}
              compact
            />
            <CriticalityBadge criticality={medicine.criticality} compact />
          </div>
        ) : undefined
      }
      actions={
        <>
          <Button variant="outline" size="sm" asChild>
            <Link href={withShellParams("/medicines")}>
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              <span>Catalogue</span>
            </Link>
          </Button>
          <Button variant="default" size="sm" asChild>
            <Link href={withShellParams(`/inventory?medicineId=${medicineId}`)}>
              <Boxes className="size-3.5" aria-hidden="true" />
              <span>Open in Inventory Hub</span>
            </Link>
          </Button>
        </>
      }
      banner={
        unmountedEndpoints.length > 0 || partialError ? (
          <div className="space-y-2">
            {unmountedEndpoints.length > 0 ? (
              <PreIntegrationBanner endpoints={unmountedEndpoints} />
            ) : null}
            {partialError ? (
              <ErrorBanner
                tone="critical"
                title="Live medicine telemetry partially unavailable"
                message={partialError}
                onRetry={() => setReloadNonce((n) => n + 1)}
              />
            ) : null}
          </div>
        ) : undefined
      }
    >
      {/* Medicine Metadata & Facility Scope Selector */}
      <Card>
        <CardContent className="flex flex-col gap-4 p-4 lg:flex-row lg:items-center lg:justify-between">
          {medicine ? (
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <div>
                <span className="text-[#64748B]">Generic Name: </span>
                <strong className="text-[#0F172A]">{medicine.genericName}</strong>
              </div>
              <span className="text-[#CBD5E1]">|</span>
              <div>
                <span className="text-[#64748B]">Strength &amp; Form: </span>
                <strong className="text-[#0F172A]">
                  {medicine.strength} {medicine.dosageForm}
                </strong>
              </div>
              <span className="text-[#CBD5E1]">|</span>
              <div>
                <span className="text-[#64748B]">Category: </span>
                <strong className="text-[#0F172A]">
                  {formatCategoryLabel(medicine.category)}
                </strong>
              </div>
              <span className="text-[#CBD5E1]">|</span>
              <div className="flex flex-wrap items-center gap-1">
                {medicine.storageRequirements.map((req) => (
                  <ColdChainBadge key={req} requirement={req} compact />
                ))}
              </div>
            </div>
          ) : (
            <div className="h-5 w-64 animate-pulse rounded bg-[#E2E8F0]" />
          )}

          <FacilityScopeSelectBar
            id="medicine-detail-facility"
            label="Facility Scope"
            facilities={accessibleFacilities}
            selectedFacilityId={activeFacilityId}
            onSelectFacility={setActiveFacilityId}
            allowAll={canSelectAll}
            allLabel="All Accessible Facilities"
          />
        </CardContent>
      </Card>

      {loading ? (
        <div className="space-y-4">
          <KpiRowSkeleton count={4} />
          <TableSkeleton rows={5} columns={6} />
        </div>
      ) : selectedFacility && selectedPosition && medicine ? (
        <div className="space-y-5">
          {/* Authoritative Facility Stock Position */}
          <InventoryPositionSummaryCards
            position={selectedPosition}
            unitOfMeasure={medicine.unitOfMeasure}
            provenance={unmountedEndpoints.length > 0 ? "SIMULATED" : "VERIFIED"}
          />

          {/* Batch-Level Inventory for This Facility + Medicine */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle>
                  Batch-Level Inventory at {selectedFacility.code} —{" "}
                  {selectedFacility.name}
                </CardTitle>
                <CardDescription>
                  Batches ordered by expiry date ascending (FEFO guidance). Click any
                  batch to view bucket breakdown and audit ledger.
                </CardDescription>
              </div>
              {permission.allowed ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setEventModalKind("RECEIPT")}
                  >
                    <PackagePlus className="size-3.5" aria-hidden="true" />
                    <span>Record Receipt</span>
                  </Button>
                  <Button
                    variant="default"
                    size="sm"
                    onClick={() => setEventModalKind("ADJUSTMENT")}
                  >
                    <span>Record Stock Event</span>
                  </Button>
                </div>
              ) : (
                <StatusBadge
                  tone="neutral"
                  label="Read-Only Scope"
                  compact
                />
              )}
            </CardHeader>
            <CardContent>
              <DataTable
                data={batches}
                columns={batchColumns}
                getRowId={(b) => b.id}
                caption={`Batches for ${medicine.genericName} at ${selectedFacility.code}`}
                onRowClick={(b) =>
                  router.push(withShellParams(`/inventory/batches/${b.id}`))
                }
                emptyState={{
                  title: `No batches recorded at ${selectedFacility.code}`,
                  description:
                    "No batches exist for this medicine at the selected facility.",
                }}
              />
            </CardContent>
          </Card>

          {/* Recent Medicine Stock Movements at Facility */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <History className="size-4 text-[#1E40AF]" aria-hidden="true" />
                <div>
                  <CardTitle>
                    Recent Stock Movements at {selectedFacility.code}
                  </CardTitle>
                  <CardDescription>
                    Live entries from GET /api/v1/facilities/{selectedFacility.code}/ledger
                    filtered to {medicine.canonicalCode}.
                  </CardDescription>
                </div>
              </div>
              <ProvenanceBadge provenance="VERIFIED" compact />
            </CardHeader>
            <CardContent>
              <DataTable
                data={ledger}
                columns={ledgerColumns}
                getRowId={(e) => e.id}
                caption="Medicine ledger entries"
                clientPagination
                defaultPageSize={10}
                emptyState={{
                  title: "No recent ledger entries in page window",
                  description:
                    "Open the full Inventory Transaction History tab to browse older movements across the facility ledger.",
                }}
              />
            </CardContent>
          </Card>

          <InventoryEventModal
            open={eventModalKind !== null}
            onClose={() => setEventModalKind(null)}
            onSuccess={() => setReloadNonce((n) => n + 1)}
            facilityId={selectedFacility.id}
            facilityLabel={`${selectedFacility.code} — ${selectedFacility.name}`}
            initialEventKind={eventModalKind ?? "ADJUSTMENT"}
            medicines={[medicine]}
            batches={batches}
            defaultMedicineId={medicine.id}
            defaultBatchId={batches[0]?.id}
            defaultConsumedAt={selectedPosition.asOf || undefined}
          />
        </div>
      ) : (
        /* All Accessible Facilities Comparison Table (no client cross-facility summation) */
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Layers className="size-4 text-[#1E40AF]" aria-hidden="true" />
              <div>
                <CardTitle>
                  Facility-by-Facility Stock Positions (Accessible Scope)
                </CardTitle>
                <CardDescription>
                  Each row reflects authoritative facility-level API balances. Select
                  a facility to inspect its individual batches and ledger movements.
                </CardDescription>
              </div>
            </div>
            <ProvenanceBadge
              provenance={unmountedEndpoints.length > 0 ? "SIMULATED" : "VERIFIED"}
              compact
            />
          </CardHeader>
          <CardContent>
            {networkPositions.length === 0 ? (
              <EmptyState
                title="No inventory positions reported in accessible facilities"
                description="Select a specific facility or check the Inventory Hub to record an initial receipt."
              />
            ) : (
              <DataTable
                data={networkPositions}
                columns={facilityPositionColumns}
                getRowId={(r) => r.facility.id}
                caption="Accessible facility stock positions"
                onRowClick={(r) => setActiveFacilityId(r.facility.id)}
              />
            )}
          </CardContent>
        </Card>
      )}
    </PageContainer>
  );
}
