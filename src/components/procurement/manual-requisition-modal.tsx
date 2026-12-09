"use client";

import * as React from "react";
import Link from "next/link";
import { Package, Send, ShieldAlert, X } from "lucide-react";
import { Button } from "@/components/shared/button";
import { ErrorBanner } from "@/components/shared/error-state";
import { ProvenanceBadge } from "@/components/shared/status-badge";
import { useDialogFocus } from "@/components/shared/use-dialog-focus";
import { useRetainedIdempotencyKey } from "@/components/shared/use-retained-idempotency-key";
import { formatMinorCurrency } from "@/components/shared/utils";
import {
  buildSupplierOptionsForMedicine,
  createPurchaseOrderRequest,
  ProcurementApiError,
  validateOrderQuantityAgainstOffer,
} from "./api-client";
import type {
  FacilityDTO,
  MedicineDTO,
  ProcurementActorScope,
  PurchaseOrderDTO,
  SupplierDTO,
} from "./types";

export interface ManualRequisitionModalProps {
  open: boolean;
  onClose: () => void;
  scope: ProcurementActorScope;
  facilities: FacilityDTO[];
  medicines: MedicineDTO[];
  suppliers: SupplierDTO[];
  defaultFacilityId?: string | null;
  defaultMedicineId?: string | null;
  withShellParams?: (href: string) => string;
  onCreated: (po: PurchaseOrderDTO, submitted: boolean) => void;
}

export function ManualRequisitionModal(props: ManualRequisitionModalProps) {
  if (!props.open) return null;
  const key = `${props.defaultFacilityId ?? "any"}:${props.defaultMedicineId ?? "any"}`;
  return <ManualRequisitionForm key={key} {...props} />;
}

function ManualRequisitionForm({
  onClose,
  scope,
  facilities,
  medicines,
  suppliers,
  defaultFacilityId = null,
  defaultMedicineId = null,
  withShellParams = (href) => href,
  onCreated,
}: ManualRequisitionModalProps) {
  const authorizedFacilities = React.useMemo(
    () =>
      facilities.filter(
        (f) => scope.isAdmin || scope.facilityIds.includes(f.id),
      ),
    [facilities, scope.isAdmin, scope.facilityIds],
  );

  const initialFacilityId =
    defaultFacilityId &&
    authorizedFacilities.some((f) => f.id === defaultFacilityId)
      ? defaultFacilityId
      : (authorizedFacilities[0]?.id ?? "");
  const initialMedicineId = defaultMedicineId ?? medicines[0]?.id ?? "";
  const initialOffers = buildSupplierOptionsForMedicine(
    initialMedicineId,
    suppliers,
    null,
  );

  const [facilityId, setFacilityId] = React.useState<string>(initialFacilityId);
  const [medicineId, setMedicineId] = React.useState<string>(initialMedicineId);

  const supplierOptions = React.useMemo(
    () => buildSupplierOptionsForMedicine(medicineId, suppliers, null),
    [medicineId, suppliers],
  );

  const [supplierId, setSupplierId] = React.useState<string>(
    initialOffers[0]?.supplierId ?? "",
  );
  const [quantity, setQuantity] = React.useState<number>(
    initialOffers[0]?.minimumOrderQuantity ?? 20,
  );
  const [reason, setReason] = React.useState(
    "Manual replenishment requisition created in Procurement Intelligence Centre.",
  );
  const [busyMode, setBusyMode] = React.useState<"draft" | "submit" | null>(
    null,
  );
  const dialogRef = React.useRef<HTMLDivElement>(null);
  useDialogFocus({
    containerRef: dialogRef,
    onClose,
    disabled: busyMode !== null,
  });
  const [errorState, setErrorState] = React.useState<{
    code: string;
    message: string;
    requestId?: string;
    savedPurchaseOrderId?: string;
  } | null>(null);
  const { getKey, clearKey } = useRetainedIdempotencyKey("po-manual");

  const activeOffer =
    supplierOptions.find((s) => s.supplierId === supplierId) ??
    supplierOptions[0] ??
    null;
  const qtyCheck = validateOrderQuantityAgainstOffer(quantity, activeOffer);

  function handleMedicineChange(nextMedicineId: string) {
    setMedicineId(nextMedicineId);
    const nextOffers = buildSupplierOptionsForMedicine(
      nextMedicineId,
      suppliers,
      null,
    );
    const first = nextOffers[0];
    if (first) {
      setSupplierId(first.supplierId);
      setQuantity(first.minimumOrderQuantity);
    } else {
      setSupplierId("");
    }
  }

  async function handleSubmit(submitImmediately: boolean) {
    if (!facilityId || !medicineId || !activeOffer) return;
    if (!qtyCheck.valid || !reason.trim()) return;

    setBusyMode(submitImmediately ? "submit" : "draft");
    setErrorState(null);
    const baseMs = Date.parse(scope.scenarioAsOf);
    const expectedDeliveryAt = Number.isNaN(baseMs)
      ? null
      : new Date(
          baseMs + activeOffer.leadTimeDays * 86_400_000,
        ).toISOString();
    const trimmedReason = reason.trim();
    const idempotencyKey = getKey(
      JSON.stringify({
        facilityId,
        supplierId: activeOffer.supplierId,
        medicineId,
        quantity,
        unitCostMinor: activeOffer.unitCostMinor,
        expectedDeliveryAt,
        reason: trimmedReason,
        submitImmediately,
      }),
    );

    try {
      const res = await createPurchaseOrderRequest({
        facilityId,
        supplierId: activeOffer.supplierId,
        medicineId,
        quantity,
        unitCostMinor: activeOffer.unitCostMinor,
        expectedDeliveryAt,
        reason: trimmedReason,
        idempotencyKey,
        submitImmediately,
      });
      clearKey();
      onCreated(res.purchaseOrder, res.submitted);
      onClose();
    } catch (error) {
      if (error instanceof ProcurementApiError) {
        setErrorState({
          code: error.code,
          message: error.message,
          requestId: error.requestId,
          savedPurchaseOrderId: error.savedPurchaseOrder?.id,
        });
      } else {
        setErrorState({
          code: "INTERNAL_ERROR",
          message: "Failed to create purchase order.",
        });
      }
    } finally {
      setBusyMode(null);
    }
  }

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-labelledby="manual-po-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/50 p-4"
    >
      <div className="max-h-[92vh] w-full max-w-xl space-y-4 overflow-y-auto rounded-lg border border-[#E2E8F0] bg-white p-5 shadow-lg">
        <div className="flex items-start justify-between gap-3 border-b border-[#E2E8F0] pb-3">
          <div>
            <div className="flex items-center gap-2">
              <h2
                id="manual-po-title"
                className="text-base font-semibold text-[#0F172A]"
              >
                Create Purchase Order Request
              </h2>
              <ProvenanceBadge provenance="SIMULATED" compact />
            </div>
            <p className="mt-0.5 text-xs text-[#475569]">
              Creates a real PostgreSQL Purchase Order validated against supplier MOQ, pack size, and unit pricing.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded p-1 text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A]"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        {errorState ? (
          <ErrorBanner
            tone="critical"
            title={`Request Failed (${errorState.code})`}
            message={errorState.message}
            requestId={errorState.requestId}
            action={
              errorState.savedPurchaseOrderId ? (
                <Button variant="outline" size="xs" asChild>
                  <Link
                    href={withShellParams(
                      `/procurement/${errorState.savedPurchaseOrderId}?kind=po`,
                    )}
                  >
                    Review Saved Purchase Order
                  </Link>
                </Button>
              ) : undefined
            }
          />
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="manual-po-facility"
              className="text-xs font-semibold text-[#334155]"
            >
              Target Facility
            </label>
            <select
              id="manual-po-facility"
              value={facilityId}
              onChange={(e) => setFacilityId(e.target.value)}
              className="mt-1 h-9 w-full rounded-md border border-[#CBD5E1] bg-white px-2.5 text-xs text-[#0F172A]"
            >
              {authorizedFacilities.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.code} — {f.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="manual-po-medicine"
              className="text-xs font-semibold text-[#334155]"
            >
              Medicine
            </label>
            <select
              id="manual-po-medicine"
              value={medicineId}
              onChange={(e) => handleMedicineChange(e.target.value)}
              className="mt-1 h-9 w-full rounded-md border border-[#CBD5E1] bg-white px-2.5 text-xs text-[#0F172A]"
            >
              {medicines.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.canonicalCode} — {m.displayName}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label
            htmlFor="manual-po-supplier"
            className="text-xs font-semibold text-[#334155]"
          >
            Supplier Offer
          </label>
          <select
            id="manual-po-supplier"
            value={supplierId}
            onChange={(e) => {
              const nextId = e.target.value;
              setSupplierId(nextId);
              const found = supplierOptions.find((s) => s.supplierId === nextId);
              if (found) setQuantity(found.minimumOrderQuantity);
            }}
            className="mt-1 h-9 w-full rounded-md border border-[#CBD5E1] bg-white px-2.5 text-xs text-[#0F172A]"
          >
            {supplierOptions.length === 0 ? (
              <option value="">No active supplier offer for this medicine</option>
            ) : (
              supplierOptions.map((s) => (
                <option key={s.supplierId} value={s.supplierId}>
                  {s.supplierCode} — {s.supplierName} ({s.leadTimeDays}d lead · MOQ{" "}
                  {s.minimumOrderQuantity} · Pack {s.packSize} ·{" "}
                  {formatMinorCurrency(s.unitCostMinor, s.currency)}/unit)
                </option>
              ))
            )}
          </select>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="manual-po-qty"
              className="text-xs font-semibold text-[#334155]"
            >
              Order Quantity
            </label>
            <input
              id="manual-po-qty"
              type="number"
              min={activeOffer?.minimumOrderQuantity ?? 1}
              step={activeOffer?.packSize ?? 1}
              value={quantity}
              onChange={(e) =>
                setQuantity(Number.parseInt(e.target.value || "0", 10))
              }
              className="mb-tabular mt-1 h-9 w-full rounded-md border border-[#CBD5E1] bg-white px-3 text-right text-sm font-semibold text-[#0F172A]"
            />
            {!qtyCheck.valid ? (
              <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-[#991B1B]">
                <ShieldAlert className="size-3.5 shrink-0" aria-hidden="true" />
                <span>{qtyCheck.error}</span>
              </p>
            ) : activeOffer ? (
              <p className="mt-1 text-[11px] text-[#64748B]">
                MOQ {activeOffer.minimumOrderQuantity} · Pack size{" "}
                {activeOffer.packSize} · Lead time {activeOffer.leadTimeDays}d
              </p>
            ) : null}
          </div>

          <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3">
            <p className="text-[11px] font-semibold uppercase text-[#64748B]">
              Line Preview Subtotal
            </p>
            <p className="mb-tabular mt-1 text-lg font-bold text-[#0F172A]">
              {activeOffer
                ? formatMinorCurrency(
                    quantity * activeOffer.unitCostMinor,
                    activeOffer.currency,
                  )
                : "Unavailable"}
            </p>
            <p className="text-[11px] text-[#64748B]">
              Authoritative subtotal computed server-side
            </p>
          </div>
        </div>

        <div>
          <label
            htmlFor="manual-po-reason"
            className="text-xs font-semibold text-[#334155]"
          >
            Audited Justification Reason
          </label>
          <textarea
            id="manual-po-reason"
            rows={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0F172A]"
          />
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#E2E8F0] pt-3">
          <Button
            variant="outline"
            size="sm"
            disabled={busyMode !== null}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={
              !activeOffer ||
              !qtyCheck.valid ||
              !reason.trim() ||
              busyMode !== null
            }
            loading={busyMode === "draft"}
            onClick={() => handleSubmit(false)}
          >
            <Package className="size-3.5" aria-hidden="true" />
            <span>Save Draft PO</span>
          </Button>
          <Button
            variant="default"
            size="sm"
            disabled={
              !activeOffer ||
              !qtyCheck.valid ||
              !reason.trim() ||
              busyMode !== null
            }
            loading={busyMode === "submit"}
            onClick={() => handleSubmit(true)}
          >
            <Send className="size-3.5" aria-hidden="true" />
            <span>Create & Submit Request</span>
          </Button>
        </div>
      </div>
    </div>
  );
}
