"use client";

import * as React from "react";
import { z } from "zod";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  PackagePlus,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from "lucide-react";
import {
  idempotencyKeySchema,
  positiveQuantitySchema,
  reasonSchema,
  uuidSchema,
} from "@/contracts/common";
import { receiptSchema } from "@/contracts/inventory";
import type { BatchDTO, MedicineDTO } from "@/contracts/dto";
import { Button } from "@/components/shared/button";
import { StatusBadge } from "@/components/shared/status-badge";
import { useDialogFocus } from "@/components/shared/use-dialog-focus";
import { cn } from "@/components/shared/utils";
import {
  postBatchQuarantine,
  postBatchReleaseQuarantine,
  postInventoryAdjustment,
  postInventoryConsumption,
  postInventoryReceipt,
  type ApiCallResult,
} from "./api-client";

export type InventoryEventKind =
  | "RECEIPT"
  | "CONSUMPTION"
  | "ADJUSTMENT"
  | "QUARANTINE"
  | "RELEASE_QUARANTINE";

const consumptionFormSchema = z
  .object({
    facilityId: uuidSchema,
    medicineId: uuidSchema,
    batchAllocations: z
      .array(
        z.object({
          batchId: uuidSchema,
          quantity: positiveQuantitySchema,
        }),
      )
      .min(1, "Allocate at least 1 unit from an eligible batch."),
    consumedAt: z.iso.datetime(),
    reason: reasonSchema,
    idempotencyKey: idempotencyKeySchema,
  })
  .strict();

const adjustmentFormSchema = z
  .object({
    facilityId: uuidSchema,
    batchId: uuidSchema,
    quantityDelta: z
      .number()
      .int("Quantity delta must be a whole integer.")
      .refine((v) => v !== 0, "Adjustment delta cannot be zero."),
    reason: reasonSchema,
    idempotencyKey: idempotencyKeySchema,
  })
  .strict();

const quarantineFormSchema = z
  .object({
    quantity: positiveQuantitySchema,
    reason: reasonSchema,
    idempotencyKey: idempotencyKeySchema,
  })
  .strict();

function createIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `mb-${Date.now()}-${Math.random().toString(16).slice(2, 14)}`;
}

const EVENT_LABELS: Record<
  InventoryEventKind,
  {
    title: string;
    subtitle: string;
    endpoint: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  RECEIPT: {
    title: "Record Stock Receipt",
    subtitle: "Receive a new or existing batch into facility physical stock.",
    endpoint: "POST /api/v1/inventory/receipts",
    icon: PackagePlus,
  },
  CONSUMPTION: {
    title: "Record Consumption / Issue",
    subtitle: "Issue usable FEFO batch units and record consumption atomically.",
    endpoint: "POST /api/v1/inventory/consumption",
    icon: ArrowUpRight,
  },
  ADJUSTMENT: {
    title: "Record Inventory Adjustment",
    subtitle: "Post a positive or negative physical ledger adjustment with mandatory reason.",
    endpoint: "POST /api/v1/inventory/adjustments",
    icon: SlidersHorizontal,
  },
  QUARANTINE: {
    title: "Quarantine Batch Units",
    subtitle: "Block unreserved usable units from availability pending quality review.",
    endpoint: "POST /api/v1/batches/:batchId/quarantine",
    icon: AlertTriangle,
  },
  RELEASE_QUARANTINE: {
    title: "Release from Quarantine",
    subtitle: "Return inspected quarantined units back to eligible batch availability.",
    endpoint: "POST /api/v1/batches/:batchId/release-quarantine",
    icon: ShieldCheck,
  },
};

export interface InventoryEventModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
  facilityId: string;
  facilityLabel: string;
  initialEventKind?: InventoryEventKind;
  allowedEventKinds?: InventoryEventKind[];
  medicines: MedicineDTO[];
  batches: BatchDTO[];
  defaultMedicineId?: string;
  defaultBatchId?: string;
  defaultConsumedAt?: string;
}

export function InventoryEventModal(props: InventoryEventModalProps) {
  if (!props.open) return null;
  return <InventoryEventModalContent {...props} />;
}

function InventoryEventModalContent({
  onClose,
  onSuccess,
  facilityId,
  facilityLabel,
  initialEventKind = "ADJUSTMENT",
  allowedEventKinds = [
    "RECEIPT",
    "CONSUMPTION",
    "ADJUSTMENT",
    "QUARANTINE",
    "RELEASE_QUARANTINE",
  ],
  medicines,
  batches,
  defaultMedicineId,
  defaultBatchId,
  defaultConsumedAt,
}: InventoryEventModalProps) {
  const [eventKind, setEventKind] = React.useState<InventoryEventKind>(
    initialEventKind,
  );
  const [medicineId, setMedicineId] = React.useState<string>(
    defaultMedicineId ?? medicines[0]?.id ?? "",
  );
  const [batchId, setBatchId] = React.useState<string>(
    defaultBatchId ?? batches[0]?.id ?? "",
  );
  const [batchNumber, setBatchNumber] = React.useState("");
  const [expiryDate, setExpiryDate] = React.useState("2027-06-30");
  const [quantity, setQuantity] = React.useState("1");
  const [quantityDelta, setQuantityDelta] = React.useState("1");
  const [consumedDate, setConsumedDate] = React.useState(() =>
    (defaultConsumedAt || new Date().toISOString()).slice(0, 10),
  );
  const [allocations, setAllocations] = React.useState<Record<string, string>>(
    () => (defaultBatchId ? { [defaultBatchId]: "1" } : {}),
  );
  const [reason, setReason] = React.useState("");
  const [idempotencyKey, setIdempotencyKey] = React.useState<string>(() =>
    createIdempotencyKey(),
  );
  const [submitting, setSubmitting] = React.useState(false);
  const dialogRef = React.useRef<HTMLDivElement>(null);
  useDialogFocus({
    containerRef: dialogRef,
    onClose,
    disabled: submitting,
  });
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [errorMeta, setErrorMeta] = React.useState<{
    code?: string;
    requestId?: string;
  } | null>(null);
  const [successMsg, setSuccessMsg] = React.useState<string | null>(null);

  React.useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !submitting) {
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [submitting, onClose]);

  const batchesForMedicine = React.useMemo(() => {
    const filtered = medicineId
      ? batches.filter((b) => b.medicineId === medicineId)
      : batches;
    return [...filtered].sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
  }, [batches, medicineId]);

  const selectedBatch = React.useMemo(
    () => batches.find((b) => b.id === batchId) ?? batchesForMedicine[0] ?? null,
    [batches, batchesForMedicine, batchId],
  );

  const meta = EVENT_LABELS[eventKind];
  const Icon = meta.icon;

  function touchKey() {
    setIdempotencyKey(createIdempotencyKey());
    setErrorMsg(null);
    setErrorMeta(null);
    setSuccessMsg(null);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setErrorMsg(null);
    setErrorMeta(null);
    setSuccessMsg(null);

    let result: ApiCallResult<unknown> | null = null;

    try {
      setSubmitting(true);

      if (eventKind === "RECEIPT") {
        const parsed = receiptSchema.safeParse({
          facilityId,
          medicineId,
          batchNumber,
          expiryDate,
          quantity: Number(quantity),
          reason,
          idempotencyKey,
        });
        if (!parsed.success) {
          setErrorMsg(
            parsed.error.issues[0]?.message ?? "Check receipt inputs.",
          );
          return;
        }
        result = await postInventoryReceipt(parsed.data);
      } else if (eventKind === "CONSUMPTION") {
        const allocationList = Object.entries(allocations)
          .map(([bId, qtyStr]) => ({
            batchId: bId,
            quantity: Number(qtyStr),
          }))
          .filter((item) => Number.isFinite(item.quantity) && item.quantity > 0);

        const parsed = consumptionFormSchema.safeParse({
          facilityId,
          medicineId,
          batchAllocations: allocationList,
          consumedAt: `${consumedDate}T00:00:00.000Z`,
          reason,
          idempotencyKey,
        });
        if (!parsed.success) {
          setErrorMsg(
            parsed.error.issues[0]?.message ?? "Check consumption allocation inputs.",
          );
          return;
        }
        result = await postInventoryConsumption(parsed.data);
      } else if (eventKind === "ADJUSTMENT") {
        const targetBatchId = selectedBatch?.id ?? batchId;
        const parsed = adjustmentFormSchema.safeParse({
          facilityId,
          batchId: targetBatchId,
          quantityDelta: Number(quantityDelta),
          reason,
          idempotencyKey,
        });
        if (!parsed.success) {
          setErrorMsg(
            parsed.error.issues[0]?.message ?? "Check adjustment inputs.",
          );
          return;
        }
        result = await postInventoryAdjustment(parsed.data);
      } else if (eventKind === "QUARANTINE") {
        const targetBatchId = selectedBatch?.id ?? batchId;
        if (!uuidSchema.safeParse(targetBatchId).success) {
          setErrorMsg("Select a valid batch to quarantine.");
          return;
        }
        const parsed = quarantineFormSchema.safeParse({
          quantity: Number(quantity),
          reason,
          idempotencyKey,
        });
        if (!parsed.success) {
          setErrorMsg(
            parsed.error.issues[0]?.message ?? "Check quarantine quantity and reason.",
          );
          return;
        }
        result = await postBatchQuarantine(targetBatchId, parsed.data);
      } else {
        const targetBatchId = selectedBatch?.id ?? batchId;
        if (!uuidSchema.safeParse(targetBatchId).success) {
          setErrorMsg("Select a valid batch to release from quarantine.");
          return;
        }
        const parsed = quarantineFormSchema.safeParse({
          quantity: Number(quantity),
          reason,
          idempotencyKey,
        });
        if (!parsed.success) {
          setErrorMsg(
            parsed.error.issues[0]?.message ??
              "Check release quantity and reason.",
          );
          return;
        }
        result = await postBatchReleaseQuarantine(targetBatchId, parsed.data);
      }

      if (!result.ok) {
        setErrorMsg(result.error.message);
        setErrorMeta({
          code: result.error.code,
          requestId: result.error.requestId,
        });
        return;
      }

      setSuccessMsg(
        `${meta.title} recorded via ${meta.endpoint}. Refreshing server inventory balances.`,
      );
      onSuccess();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        aria-hidden="true"
        onClick={() => !submitting && onClose()}
        className="fixed inset-0 bg-slate-950/50 backdrop-blur-[1px]"
      />
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="inventory-event-modal-title"
        className="relative z-10 max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-[10px] border border-[#E2E8F0] bg-white shadow-[0_20px_50px_-12px_rgba(15,23,42,0.22)]"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#E2E8F0] px-5 py-4">
          <div className="flex items-start gap-2.5">
            <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-md border border-[#99F6E4] bg-[#F0FDFA] text-[#0F766E]">
              <Icon className="size-4.5" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="inventory-event-modal-title"
                className="text-base font-semibold text-[#0F172A]"
              >
                {meta.title}
              </h2>
              <p className="text-xs text-[#475569]">{meta.subtitle}</p>
              <p className="mb-mono mt-1 text-[11px] text-[#64748B]">
                {meta.endpoint} · Facility: {facilityLabel}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close inventory event modal"
            className="rounded-md p-1 text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        {allowedEventKinds.length > 1 ? (
          <div className="flex flex-wrap gap-1.5 border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-2.5">
            {allowedEventKinds.map((kind) => {
              const active = kind === eventKind;
              return (
                <button
                  key={kind}
                  type="button"
                  onClick={() => {
                    setEventKind(kind);
                    touchKey();
                  }}
                  className={cn(
                    "rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]",
                    active
                      ? "bg-[#0F172A] text-white"
                      : "border border-[#CBD5E1] bg-white text-[#475569] hover:bg-[#F1F5F9]",
                  )}
                >
                  {kind === "RECEIPT"
                    ? "Receipt"
                    : kind === "CONSUMPTION"
                      ? "Consumption"
                      : kind === "ADJUSTMENT"
                        ? "Adjustment"
                        : kind === "QUARANTINE"
                          ? "Quarantine"
                          : "Release Quarantine"}
                </button>
              );
            })}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {(eventKind === "RECEIPT" || eventKind === "CONSUMPTION") && (
            <div className="space-y-1.5">
              <label
                htmlFor="event-medicine-id"
                className="block text-xs font-semibold text-[#0F172A]"
              >
                Medicine
              </label>
              <select
                id="event-medicine-id"
                value={medicineId}
                onChange={(e) => {
                  setMedicineId(e.target.value);
                  setAllocations({});
                  touchKey();
                }}
                disabled={medicines.length <= 1}
                className="h-9 w-full rounded-md border border-[#CBD5E1] bg-white px-3 text-sm text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                required
              >
                {medicines.map((med) => (
                  <option key={med.id} value={med.id}>
                    {med.canonicalCode} — {med.genericName} ({med.strength}{" "}
                    {med.dosageForm})
                  </option>
                ))}
              </select>
            </div>
          )}

          {(eventKind === "ADJUSTMENT" ||
            eventKind === "QUARANTINE" ||
            eventKind === "RELEASE_QUARANTINE") && (
            <div className="space-y-1.5">
              <label
                htmlFor="event-batch-id"
                className="block text-xs font-semibold text-[#0F172A]"
              >
                Target Batch
              </label>
              {batches.length === 0 ? (
                <p className="rounded-md border border-[#FED7AA] bg-[#FFF7ED] px-3 py-2 text-xs text-[#9A3412]">
                  No batches loaded for this facility yet. Use Receipt to create a
                  batch or wait for backend batch loading.
                </p>
              ) : (
                <select
                  id="event-batch-id"
                  value={selectedBatch?.id ?? ""}
                  onChange={(e) => {
                    setBatchId(e.target.value);
                    touchKey();
                  }}
                  disabled={batches.length <= 1}
                  className="h-9 w-full rounded-md border border-[#CBD5E1] bg-white px-3 text-sm text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                  required
                >
                  {batches.map((b) => {
                    const med = medicines.find((m) => m.id === b.medicineId);
                    return (
                      <option key={b.id} value={b.id}>
                        {b.batchNumber} · {med?.genericName ?? b.medicineId} · Exp{" "}
                        {b.expiryDate} (Avail: {b.usableAvailableQuantity}, Quar:{" "}
                        {b.quarantinedQuantity})
                      </option>
                    );
                  })}
                </select>
              )}

              {selectedBatch ? (
                <div className="flex flex-wrap items-center gap-2 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs text-[#334155]">
                  <span>
                    Physical:{" "}
                    <strong className="mb-tabular">
                      {selectedBatch.physicalQuantity}
                    </strong>
                  </span>
                  <span>·</span>
                  <span>
                    Available:{" "}
                    <strong className="mb-tabular text-[#166534]">
                      {selectedBatch.usableAvailableQuantity}
                    </strong>
                  </span>
                  <span>·</span>
                  <span>
                    Reserved:{" "}
                    <strong className="mb-tabular text-[#075985]">
                      {selectedBatch.reservedQuantity}
                    </strong>
                  </span>
                  <span>·</span>
                  <span>
                    Quarantined:{" "}
                    <strong className="mb-tabular text-[#9A3412]">
                      {selectedBatch.quarantinedQuantity}
                    </strong>
                  </span>
                </div>
              ) : null}
            </div>
          )}

          {eventKind === "RECEIPT" ? (
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="receipt-batch-number"
                  className="block text-xs font-semibold text-[#0F172A]"
                >
                  Batch / Lot Number
                </label>
                <input
                  id="receipt-batch-number"
                  type="text"
                  value={batchNumber}
                  onChange={(e) => {
                    setBatchNumber(e.target.value);
                    touchKey();
                  }}
                  placeholder="e.g. LOT-2026-01"
                  required
                  className="mb-mono h-9 w-full rounded-md border border-[#CBD5E1] px-3 text-sm text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="receipt-expiry-date"
                  className="block text-xs font-semibold text-[#0F172A]"
                >
                  Expiry Date (YYYY-MM-DD)
                </label>
                <input
                  id="receipt-expiry-date"
                  type="date"
                  value={expiryDate}
                  onChange={(e) => {
                    setExpiryDate(e.target.value);
                    touchKey();
                  }}
                  required
                  className="mb-mono h-9 w-full rounded-md border border-[#CBD5E1] px-3 text-sm text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="receipt-quantity"
                  className="block text-xs font-semibold text-[#0F172A]"
                >
                  Quantity Received
                </label>
                <input
                  id="receipt-quantity"
                  type="number"
                  min={1}
                  step={1}
                  value={quantity}
                  onChange={(e) => {
                    setQuantity(e.target.value);
                    touchKey();
                  }}
                  required
                  className="mb-tabular h-9 w-full rounded-md border border-[#CBD5E1] px-3 text-sm text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                />
              </div>
            </div>
          ) : null}

          {eventKind === "CONSUMPTION" ? (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="consumed-date"
                  className="block text-xs font-semibold text-[#0F172A]"
                >
                  Consumption Date (UTC Calendar Day)
                </label>
                <input
                  id="consumed-date"
                  type="date"
                  value={consumedDate}
                  onChange={(e) => {
                    setConsumedDate(e.target.value);
                    touchKey();
                  }}
                  required
                  className="mb-mono h-9 w-full max-w-xs rounded-md border border-[#CBD5E1] px-3 text-sm text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                />
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-[#0F172A]">
                  Batch Allocations (Ordered by Expiry Ascending — FEFO Guidance)
                </span>
                {batchesForMedicine.length === 0 ? (
                  <p className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs text-[#475569]">
                    No batches found for this medicine at the selected facility.
                  </p>
                ) : (
                  <div className="max-h-48 space-y-2 overflow-y-auto rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
                    {batchesForMedicine.map((b, idx) => (
                      <div
                        key={b.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#E2E8F0] bg-white px-3 py-2"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="mb-mono text-xs font-semibold text-[#0F172A]">
                              {b.batchNumber}
                            </span>
                            {idx === 0 && b.usableAvailableQuantity > 0 ? (
                              <StatusBadge
                                tone="healthy"
                                label="Earliest Expiry"
                                compact
                              />
                            ) : null}
                          </div>
                          <p className="text-[11px] text-[#64748B]">
                            Exp {b.expiryDate} · Usable:{" "}
                            <strong className="mb-tabular text-[#0F172A]">
                              {b.usableAvailableQuantity}
                            </strong>{" "}
                            · Status: {b.qualityStatus}
                          </p>
                        </div>
                        <input
                          type="number"
                          min={0}
                          max={b.usableAvailableQuantity}
                          step={1}
                          aria-label={`Consume quantity from batch ${b.batchNumber}`}
                          value={allocations[b.id] ?? ""}
                          onChange={(e) => {
                            const nextVal = e.target.value;
                            setAllocations((prev) => ({
                              ...prev,
                              [b.id]: nextVal,
                            }));
                            touchKey();
                          }}
                          placeholder="0"
                          className="mb-tabular h-8 w-24 rounded border border-[#CBD5E1] px-2 text-right text-xs text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : null}

          {eventKind === "ADJUSTMENT" ? (
            <div className="space-y-1.5">
              <label
                htmlFor="adjustment-delta"
                className="block text-xs font-semibold text-[#0F172A]"
              >
                Signed Quantity Delta (positive to add, negative to deduct)
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="adjustment-delta"
                  type="number"
                  step={1}
                  value={quantityDelta}
                  onChange={(e) => {
                    setQuantityDelta(e.target.value);
                    touchKey();
                  }}
                  required
                  className="mb-tabular mb-mono h-9 w-40 rounded-md border border-[#CBD5E1] px-3 text-sm text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                />
                <span className="text-xs text-[#64748B]">
                  {Number(quantityDelta) > 0 ? (
                    <span className="inline-flex items-center gap-1 text-[#166534]">
                      <ArrowDownLeft className="size-3.5" aria-hidden="true" />
                      ADJUSTMENT_IN (+{Number(quantityDelta)})
                    </span>
                  ) : Number(quantityDelta) < 0 ? (
                    <span className="inline-flex items-center gap-1 text-[#9A3412]">
                      <ArrowUpRight className="size-3.5" aria-hidden="true" />
                      ADJUSTMENT_OUT ({Number(quantityDelta)})
                    </span>
                  ) : (
                    "Enter a non-zero integer delta"
                  )}
                </span>
              </div>
            </div>
          ) : null}

          {eventKind === "QUARANTINE" || eventKind === "RELEASE_QUARANTINE" ? (
            <div className="space-y-1.5">
              <label
                htmlFor="quarantine-quantity"
                className="block text-xs font-semibold text-[#0F172A]"
              >
                {eventKind === "QUARANTINE"
                  ? "Quantity to Quarantine"
                  : "Quantity to Release from Quarantine"}
              </label>
              <input
                id="quarantine-quantity"
                type="number"
                min={1}
                step={1}
                value={quantity}
                onChange={(e) => {
                  setQuantity(e.target.value);
                  touchKey();
                }}
                required
                className="mb-tabular h-9 w-40 rounded-md border border-[#CBD5E1] px-3 text-sm text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
              />
              {eventKind === "QUARANTINE" ? (
                <p className="text-[11px] text-[#64748B]">
                  Note: Reserved units cannot be quarantined until reservations are
                  released.
                </p>
              ) : null}
            </div>
          ) : null}

          <div className="space-y-1.5">
            <label
              htmlFor="event-reason"
              className="block text-xs font-semibold text-[#0F172A]"
            >
              Audit Reason (Mandatory)
            </label>
            <textarea
              id="event-reason"
              rows={2}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                touchKey();
              }}
              placeholder="Document operational reason for immutable inventory ledger..."
              required
              maxLength={1000}
              className="w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm text-[#0F172A] placeholder:text-[#64748B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-[11px] text-[#475569]">
            <span>
              Idempotency-Key:{" "}
              <code className="mb-mono font-semibold text-[#0F172A]">
                {idempotencyKey}
              </code>
            </span>
            <button
              type="button"
              onClick={touchKey}
              className="font-semibold text-[#0F766E] hover:underline"
            >
              Rotate key
            </button>
          </div>

          {errorMsg ? (
            <div
              role="alert"
              className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#991B1B]"
            >
              <p className="font-semibold">
                {errorMeta?.code ? `${errorMeta.code}: ` : ""}
                {errorMsg}
              </p>
              {errorMeta?.requestId ? (
                <p className="mb-mono mt-0.5 text-[11px] text-[#991B1B]/80">
                  Ref: {errorMeta.requestId}
                </p>
              ) : null}
            </div>
          ) : null}

          {successMsg ? (
            <div
              role="status"
              className="flex items-start gap-2 rounded-md border border-[#BBF7D0] bg-[#F0FDF4] px-3.5 py-2.5 text-xs text-[#166534]"
            >
              <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <p className="font-medium">{successMsg}</p>
            </div>
          ) : null}

          <div className="flex items-center justify-end gap-2.5 border-t border-[#E2E8F0] pt-4">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={submitting}
              onClick={onClose}
            >
              Close
            </Button>
            <Button
              type="submit"
              variant="default"
              size="sm"
              loading={submitting}
              loadingText="Submitting to ledger..."
            >
              Submit to Approved API
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
