"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Boxes,
  History,
  Lock,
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
import { KpiRowSkeleton, TableSkeleton } from "@/components/shared/skeletons";
import {
  ColdChainBadge,
  CriticalityBadge,
  ProvenanceBadge,
  StatusBadge,
} from "@/components/shared/status-badge";
import type { CanonicalRoleCode } from "@/components/shared/types";
import {
  fetchBatchById,
  fetchFacilityInventory,
  fetchFacilityLedger,
  fetchFacilityMedicineBatches,
  fetchMedicineById,
  unwrapBatchListResponse,
} from "./api-client";
import {
  InventoryEventModal,
  type InventoryEventKind,
} from "./inventory-event-modal";
import { buildLedgerReferenceColumn } from "./shared-columns";
import {
  BatchQualityBadge,
  canRecordInventoryEvents,
  ExpiryStatusPill,
  formatCategoryLabel,
  LedgerEventBadge,
  PreIntegrationBanner,
  QuantityBreakdownBar,
  SignedDeltaCell,
} from "./quantity-display";

export function BatchDetailClient({
  batchId,
  actorRoles,
  allowPreviewFallback = false,
}: {
  batchId: string;
  actorRoles: CanonicalRoleCode[];
  allowPreviewFallback?: boolean;
}) {
  const router = useRouter();
  const {
    user,
    accessibleFacilities,
    setCustomBreadcrumbLabel,
    withShellParams,
  } = useShell();

  const [batch, setBatch] = React.useState<BatchDTO | null>(null);
  const [medicine, setMedicine] = React.useState<MedicineDTO | null>(null);
  const [position, setPosition] = React.useState<InventoryPositionDTO | null>(
    null,
  );
  const [siblingBatches, setSiblingBatches] = React.useState<BatchDTO[]>([]);
  const [batchLedger, setBatchLedger] = React.useState<LedgerEntryDTO[]>([]);
  const [facilityLedgerTotal, setFacilityLedgerTotal] = React.useState(0);
  const [ledgerError, setLedgerError] = React.useState<string | null>(null);

  const [loading, setLoading] = React.useState(true);
  const [errorState, setErrorState] = React.useState<ErrorStateProps | null>(
    null,
  );
  const [unmountedEndpoints, setUnmountedEndpoints] = React.useState<string[]>(
    [],
  );
  const [partialError, setPartialError] = React.useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = React.useState(0);
  const [modalKind, setModalKind] = React.useState<InventoryEventKind | null>(
    null,
  );

  React.useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setErrorState(null);
      setLedgerError(null);
      setPartialError(null);
      const pendingRoutes: string[] = [];
      const partialFailures: string[] = [];
      const previewMod = allowPreviewFallback
        ? await import("./contract-preview-data")
        : null;

      const batchRes = await fetchBatchById(batchId);
      if (cancelled) return;

      let loadedBatch: BatchDTO | null = null;
      if (batchRes.ok) {
        loadedBatch = batchRes.data.data;
      } else if (batchRes.unmountedRoute && previewMod) {
        pendingRoutes.push(`GET /api/v1/batches/${batchId}`);
        const preview = previewMod.getPreviewBatchById(
          batchId,
          accessibleFacilities,
        );
        if (!preview) {
          setErrorState({
            kind: "not_found",
            title: "Batch not found or outside accessible facility scope",
            message:
              "This batch ID was not found in your authorised facility preview scope.",
            backHref: withShellParams("/inventory"),
            backLabel: "Back to Inventory Hub",
          });
          setLoading(false);
          return;
        }
        loadedBatch = preview.batch;
      } else {
        if (batchRes.status === 401) {
          router.replace("/login");
          return;
        }
        setErrorState({
          kind:
            batchRes.status === 403
              ? "forbidden"
              : batchRes.status === 404
                ? "not_found"
                : "error",
          code: batchRes.error.code,
          message: batchRes.error.message,
          requestId: batchRes.error.requestId,
          backHref: withShellParams("/inventory"),
          backLabel: "Back to Inventory Hub",
          onRetry: () => setReloadNonce((n) => n + 1),
        });
        setLoading(false);
        return;
      }

      setBatch(loadedBatch);
      setCustomBreadcrumbLabel(
        `/inventory/batches/${batchId}`,
        loadedBatch.batchNumber,
      );

      const facility = accessibleFacilities.find(
        (f) => f.id === loadedBatch.facilityId,
      );

      const [medRes, invRes, siblingsRes, ledgerRes] = await Promise.all([
        fetchMedicineById(loadedBatch.medicineId),
        fetchFacilityInventory(loadedBatch.facilityId, {
          medicineId: loadedBatch.medicineId,
          page: 1,
          pageSize: 10,
        }),
        fetchFacilityMedicineBatches(
          loadedBatch.facilityId,
          loadedBatch.medicineId,
        ),
        fetchFacilityLedger(loadedBatch.facilityId, {
          batchId,
          page: 1,
          pageSize: 100,
        }),
      ]);
      if (cancelled) return;

      if (medRes.ok) {
        setMedicine(medRes.data.data);
      } else if (medRes.unmountedRoute && previewMod) {
        pendingRoutes.push(`GET /api/v1/medicines/${loadedBatch.medicineId}`);
        setMedicine(
          previewMod.PREVIEW_MEDICINES.find(
            (m) => m.id === loadedBatch.medicineId,
          ) ?? null,
        );
      } else if (medRes.status === 401) {
        router.replace("/login");
        return;
      } else {
        partialFailures.push(
          `Medicine (${medRes.error.code}): ${medRes.error.message}`,
        );
      }

      if (invRes.ok) {
        setPosition(
          invRes.data.data.find(
            (p) => p.medicineId === loadedBatch.medicineId,
          ) ?? null,
        );
      } else if (invRes.unmountedRoute && facility && previewMod) {
        pendingRoutes.push(
          `GET /api/v1/facilities/${facility.code}/inventory`,
        );
        setPosition(
          previewMod.getPreviewInventoryPositionsForFacility(facility, {
            medicineId: loadedBatch.medicineId,
          })[0] ?? null,
        );
      } else if (invRes.status === 401) {
        router.replace("/login");
        return;
      } else if (!invRes.unmountedRoute || !previewMod) {
        partialFailures.push(
          `Inventory (${invRes.error.code}): ${invRes.error.message}`,
        );
      }

      if (siblingsRes.ok) {
        setSiblingBatches(unwrapBatchListResponse(siblingsRes.data));
      } else if (siblingsRes.unmountedRoute && facility && previewMod) {
        setSiblingBatches(
          previewMod.getPreviewBatchesForFacility(
            facility,
            loadedBatch.medicineId,
          ),
        );
      } else if (siblingsRes.status === 401) {
        router.replace("/login");
        return;
      } else {
        partialFailures.push(
          `Sibling batches (${siblingsRes.error.code}): ${siblingsRes.error.message}`,
        );
      }

      if (ledgerRes.ok) {
        setFacilityLedgerTotal(ledgerRes.data.pagination.total);
        setBatchLedger(
          ledgerRes.data.data.filter((e) => e.batchId === loadedBatch.id),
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
          backHref: withShellParams("/inventory"),
          backLabel: "Back to Inventory Hub",
        });
        setLoading(false);
        return;
      } else {
        setLedgerError(
          `${ledgerRes.error.code}: ${ledgerRes.error.message} (Ref: ${ledgerRes.error.requestId})`,
        );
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
    batchId,
    accessibleFacilities,
    reloadNonce,
    allowPreviewFallback,
    router,
    setCustomBreadcrumbLabel,
    withShellParams,
  ]);

  const facility = React.useMemo(
    () =>
      batch
        ? accessibleFacilities.find((f) => f.id === batch.facilityId) ?? null
        : null,
    [batch, accessibleFacilities],
  );

  const permission = canRecordInventoryEvents(
    actorRoles,
    batch?.facilityId ?? null,
    user.facilityIds,
  );

  const asOfRef = position?.asOf ?? null;

  const fefoInfo = React.useMemo(() => {
    if (!batch) return null;
    const eligible = siblingBatches
      .filter(
        (b) =>
          b.qualityStatus === "RELEASED" &&
          b.expiredQuantity === 0 &&
          (asOfRef ? b.expiryDate >= asOfRef.slice(0, 10) : true) &&
          b.usableAvailableQuantity > 0,
      )
      .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
    const idx = eligible.findIndex((b) => b.id === batch.id);
    return {
      eligibleCount: eligible.length,
      rank: idx >= 0 ? idx + 1 : null,
    };
  }, [batch, siblingBatches, asOfRef]);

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
        header: "Event Type",
        renderCell: (e) => <LedgerEventBadge eventType={e.eventType} compact />,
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
      buildLedgerReferenceColumn<LedgerEntryDTO>(withShellParams),
    ],
    [withShellParams],
  );

  if (errorState) {
    return (
      <PageContainer
        title="Batch Detail & Genealogy"
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href={withShellParams("/inventory")}>
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              <span>Inventory Hub</span>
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
      title={batch ? `Batch ${batch.batchNumber}` : "Loading batch..."}
      description={
        medicine && facility
          ? `${medicine.genericName} (${medicine.strength} ${medicine.dosageForm}) at ${facility.code} — ${facility.name}`
          : "Inspecting batch buckets, expiry status, and immutable ledger history."
      }
      provenance={unmountedEndpoints.length > 0 ? "SIMULATED" : "VERIFIED"}
      badge={
        batch ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <BatchQualityBadge
              batch={batch}
              referenceDate={asOfRef}
              compact
            />
            {medicine ? (
              <CriticalityBadge criticality={medicine.criticality} compact />
            ) : null}
          </div>
        ) : undefined
      }
      actions={
        <>
          <Button variant="outline" size="sm" asChild>
            <Link href={withShellParams("/inventory?tab=batches")}>
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              <span>All Batches</span>
            </Link>
          </Button>
          {batch ? (
            <Button variant="outline" size="sm" asChild>
              <Link href={withShellParams(`/medicines/${batch.medicineId}`)}>
                <span>Medicine Detail</span>
              </Link>
            </Button>
          ) : null}
          {permission.allowed && batch ? (
            <Button
              variant="default"
              size="sm"
              onClick={() => setModalKind("ADJUSTMENT")}
            >
              <SlidersHorizontal className="size-3.5" aria-hidden="true" />
              <span>Record Batch Event</span>
            </Button>
          ) : null}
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
                title="Related batch context partially unavailable"
                message={partialError}
                onRetry={() => setReloadNonce((n) => n + 1)}
              />
            ) : null}
          </div>
        ) : undefined
      }
    >
      {loading || !batch ? (
        <div className="space-y-4">
          <KpiRowSkeleton count={4} />
          <TableSkeleton rows={5} columns={6} />
        </div>
      ) : (
        <div className="space-y-5">
          {/* Batch Metadata & FEFO Banner */}
          <Card>
            <CardContent className="flex flex-col gap-4 p-4 md:flex-row md:items-center md:justify-between">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <div>
                  <span className="text-[#64748B]">Expiry Date: </span>
                  <ExpiryStatusPill
                    expiryDate={batch.expiryDate}
                    expiredQuantity={batch.expiredQuantity}
                    referenceDate={asOfRef}
                    compact
                  />
                </div>
                <span className="text-[#CBD5E1]">|</span>
                <div>
                  <span className="text-[#64748B]">Quality Status: </span>
                  <strong className="mb-mono text-[#0F172A]">
                    {batch.qualityStatus}
                  </strong>
                </div>
                {medicine ? (
                  <>
                    <span className="text-[#CBD5E1]">|</span>
                    <div>
                      <span className="text-[#64748B]">Category: </span>
                      <strong className="text-[#0F172A]">
                        {formatCategoryLabel(medicine.category)}
                      </strong>
                    </div>
                    <span className="text-[#CBD5E1]">|</span>
                    <div className="flex items-center gap-1">
                      {medicine.storageRequirements.map((req) => (
                        <ColdChainBadge key={req} requirement={req} compact />
                      ))}
                    </div>
                  </>
                ) : null}
              </div>

              {fefoInfo ? (
                <div className="flex items-center gap-2">
                  {fefoInfo.rank !== null ? (
                    <StatusBadge
                      tone={fefoInfo.rank === 1 ? "healthy" : "surplus"}
                      icon={Boxes}
                      label={`FEFO Rank #${fefoInfo.rank} of ${fefoInfo.eligibleCount} eligible`}
                      compact
                    />
                  ) : (
                    <StatusBadge
                      tone="neutral"
                      icon={AlertTriangle}
                      label="Not FEFO Eligible"
                      compact
                    />
                  )}
                </div>
              ) : null}
            </CardContent>
          </Card>

          {/* Quantity Buckets + Distinct Facility Incoming Supply */}
          <div className="grid gap-4 lg:grid-cols-12">
            <Card className="lg:col-span-9">
              <CardHeader className="py-3.5">
                <div>
                  <CardTitle>
                    Batch Quantity Breakdown (On-Hand vs Reserved vs Blocked)
                  </CardTitle>
                  <CardDescription>
                    Disjoint batch subset invariant: Reserved + Quarantined +
                    Expired ≤ Physical On-Hand.
                  </CardDescription>
                </div>
                <ProvenanceBadge
                  provenance={
                    unmountedEndpoints.length > 0 ? "SIMULATED" : "VERIFIED"
                  }
                  compact
                />
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                  <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]">
                      On-Hand (Physical)
                    </p>
                    <p className="mb-tabular mt-1 text-2xl font-bold text-[#0F172A]">
                      {batch.physicalQuantity}
                    </p>
                  </div>
                  <div className="rounded-md border border-[#BBF7D0] bg-[#F0FDF4] p-3">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#166534]">
                      Available (Usable)
                    </p>
                    <p className="mb-tabular mt-1 text-2xl font-bold text-[#166534]">
                      {batch.usableAvailableQuantity}
                    </p>
                  </div>
                  <div className="rounded-md border border-[#BAE6FD] bg-[#F0F9FF] p-3">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#075985]">
                      Reserved
                    </p>
                    <p className="mb-tabular mt-1 text-2xl font-bold text-[#075985]">
                      {batch.reservedQuantity}
                    </p>
                  </div>
                  <div className="rounded-md border border-[#FED7AA] bg-[#FFF7ED] p-3">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#9A3412]">
                      Quarantined
                    </p>
                    <p className="mb-tabular mt-1 text-2xl font-bold text-[#9A3412]">
                      {batch.quarantinedQuantity}
                    </p>
                  </div>
                  <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] p-3">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#991B1B]">
                      Expired
                    </p>
                    <p className="mb-tabular mt-1 text-2xl font-bold text-[#991B1B]">
                      {batch.expiredQuantity}
                    </p>
                  </div>
                </div>

                <QuantityBreakdownBar
                  physicalQuantity={batch.physicalQuantity}
                  usableAvailableQuantity={batch.usableAvailableQuantity}
                  reservedQuantity={batch.reservedQuantity}
                  quarantinedQuantity={batch.quarantinedQuantity}
                  expiredQuantity={batch.expiredQuantity}
                />

                {/* Permitted Batch Event Buttons */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] pt-3">
                  <div className="flex items-center gap-1.5 text-xs text-[#475569]">
                    {permission.allowed ? (
                      <ShieldCheck
                        className="size-4 text-[#166534]"
                        aria-hidden="true"
                      />
                    ) : (
                      <Lock className="size-4 text-[#64748B]" aria-hidden="true" />
                    )}
                    <span>{permission.reason}</span>
                  </div>

                  {permission.allowed ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        variant="outline"
                        size="xs"
                        disabled={batch.usableAvailableQuantity <= 0}
                        onClick={() => setModalKind("CONSUMPTION")}
                      >
                        Record Consumption
                      </Button>
                      <Button
                        variant="outline"
                        size="xs"
                        onClick={() => setModalKind("ADJUSTMENT")}
                      >
                        Adjust Stock
                      </Button>
                      <Button
                        variant="outline"
                        size="xs"
                        disabled={batch.usableAvailableQuantity <= 0}
                        onClick={() => setModalKind("QUARANTINE")}
                      >
                        Quarantine
                      </Button>
                      <Button
                        variant="outline"
                        size="xs"
                        disabled={batch.quarantinedQuantity <= 0}
                        onClick={() => setModalKind("RELEASE_QUARANTINE")}
                      >
                        Release Quarantine
                      </Button>
                    </div>
                  ) : null}
                </div>
              </CardContent>
            </Card>

            {/* Facility Incoming / In-Transit Card (Distinct from Batch Physical Stock) */}
            <Card className="border-[#99F6E4] bg-[#F0FDFA]/50 lg:col-span-3">
              <CardHeader className="border-[#99F6E4]/60 py-3.5">
                <div>
                  <CardTitle className="text-[#0F766E]">
                    Facility Incoming Stock
                  </CardTitle>
                  <CardDescription className="text-[#115E59]/80">
                    Medicine-level inbound at {facility?.code ?? "facility"}
                  </CardDescription>
                </div>
                <Truck className="size-4 text-[#0F766E]" aria-hidden="true" />
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="mb-tabular text-3xl font-semibold tracking-[-0.02em] text-[#0F766E]">
                  {position ? position.inTransitInboundQuantity : "—"}
                </p>
                <p className="text-xs text-[#334155]">
                  Confirmed in-transit &amp; approved PO inbound for this medicine
                  at this facility.{" "}
                  <strong>Not part of this batch&apos;s physical on-hand.</strong>
                </p>
                {position ? (
                  <p className="mb-mono text-[11px] text-[#64748B]">
                    asOf {position.asOf}
                  </p>
                ) : null}
              </CardContent>
            </Card>
          </div>

          {/* Batch Transaction Ledger */}
          <Card>
            <CardHeader>
              <div className="flex min-w-0 items-center gap-2">
                <History className="size-4 shrink-0 text-[#0F766E]" aria-hidden="true" />
                <div className="min-w-0">
                  <CardTitle>Batch Transaction History (Ledger)</CardTitle>
                  <CardDescription className="break-words">
                    Chronological immutable ledger entries for batch{" "}
                    <span className="mb-mono">{batch.batchNumber}</span> from{" "}
                    <code className="mb-mono break-all">
                      GET /api/v1/facilities/{facility?.code ?? "..."}/ledger
                    </code>
                  </CardDescription>
                </div>
              </div>
              <ProvenanceBadge provenance="VERIFIED" compact />
            </CardHeader>
            <CardContent className="space-y-3">
              {ledgerError ? (
                <ErrorBanner
                  tone="critical"
                  title="Unable to load batch ledger"
                  message={ledgerError}
                  onRetry={() => setReloadNonce((n) => n + 1)}
                />
              ) : (
                <>
                  {batchLedger.length === 0 && facilityLedgerTotal > 100 ? (
                    <ErrorBanner
                      tone="caution"
                      title="No entries for this batch in latest 100 facility ledger records"
                      message="The facility ledger has more than 100 historical entries and server-side batchId filtering may not be active yet. Inspect the full facility ledger in the Inventory Hub."
                    />
                  ) : null}

                  <DataTable
                    data={batchLedger}
                    columns={ledgerColumns}
                    getRowId={(e) => e.id}
                    caption={`Ledger entries for batch ${batch.batchNumber}`}
                    clientPagination
                    defaultPageSize={15}
                    emptyState={{
                      title: "No ledger entries matched for this batch",
                      description:
                        "Recorded receipts, consumption, adjustments, reservations, and quarantine movements will appear here.",
                    }}
                  />
                </>
              )}
            </CardContent>
          </Card>

          {facility ? (
            <InventoryEventModal
              open={modalKind !== null}
              onClose={() => setModalKind(null)}
              onSuccess={() => setReloadNonce((n) => n + 1)}
              facilityId={batch.facilityId}
              facilityLabel={`${facility.code} — ${facility.name}`}
              initialEventKind={modalKind ?? "ADJUSTMENT"}
              allowedEventKinds={[
                "CONSUMPTION",
                "ADJUSTMENT",
                "QUARANTINE",
                "RELEASE_QUARANTINE",
              ]}
              medicines={medicine ? [medicine] : []}
              batches={[batch]}
              defaultMedicineId={batch.medicineId}
              defaultBatchId={batch.id}
              defaultConsumedAt={asOfRef ?? undefined}
            />
          ) : null}
        </div>
      )}
    </PageContainer>
  );
}
