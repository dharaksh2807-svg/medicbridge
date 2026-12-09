"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  Ban,
  Calculator,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Lock,
  Package,
  Send,
  ShieldAlert,
} from "lucide-react";
import { Button } from "@/components/shared/button";
import {
  AiAdvisoryCard,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/shared/card";
import { ErrorBanner } from "@/components/shared/error-state";
import { useDialogFocus } from "@/components/shared/use-dialog-focus";
import { useRetainedIdempotencyKey } from "@/components/shared/use-retained-idempotency-key";
import {
  ColdChainBadge,
  CriticalityBadge,
  DataQualityBadge,
  ProvenanceBadge,
  StatusBadge,
} from "@/components/shared/status-badge";
import { cn, formatMinorCurrency } from "@/components/shared/utils";
import {
  canActorCreateOrSubmitPO,
  canActorModifyProposedQuantity,
  createPurchaseOrderRequest,
  explainProcurementReasonCode,
  formatUtcDateOnly,
  formatUtcDateTime,
  ProcurementApiError,
  validateOrderQuantityAgainstOffer,
} from "./api-client";
import {
  InboundConfirmationBadge,
  RecommendationReviewBadge,
  TriggerReasonBadge,
} from "./procurement-badges";
import {
  ProcurementSupplyChart,
  SupplierComparisonChart,
} from "./procurement-charts";
import type {
  ProcurementActorScope,
  ProcurementRecommendationRecord,
  PurchaseOrderDTO,
  SupplierOfferOption,
} from "./types";

export interface ProcurementCalculationInspectorProps {
  record: ProcurementRecommendationRecord;
  scope: ProcurementActorScope;
  variant?: "split" | "full";
  withShellParams?: (href: string) => string;
  onOrderCreated?: (po: PurchaseOrderDTO, submitted: boolean) => void;
  onRecommendationDismissed?: (
    recId: string,
    reason: string,
    category: string,
  ) => void;
}

export function ProcurementCalculationInspector({
  record,
  scope,
  variant = "split",
  withShellParams = (href) => href,
  onOrderCreated,
  onRecommendationDismissed,
}: ProcurementCalculationInspectorProps) {
  const rec = record.recommendation;
  const [selectedSupplierId, setSelectedSupplierId] = React.useState<string | null>(
    rec.supplierId ?? record.supplierOptions[0]?.supplierId ?? null,
  );
  const [proposedQty, setProposedQty] = React.useState<number>(
    rec.suggestedOrderQuantity > 0
      ? rec.suggestedOrderQuantity
      : (record.supplierOptions[0]?.minimumOrderQuantity ?? 10),
  );
  const [reasonInput, setReasonInput] = React.useState<string>(
    `Replenishment request for ${record.facility.code} ${record.medicine.canonicalCode} based on backend recommendation ${record.code}.`,
  );
  const [showCalculationFormula, setShowCalculationFormula] =
    React.useState<boolean>(variant === "full");
  const [showDismissModal, setShowDismissModal] = React.useState(false);
  const dismissModalRef = React.useRef<HTMLDivElement>(null);
  useDialogFocus({
    open: showDismissModal,
    containerRef: dismissModalRef,
    onClose: () => setShowDismissModal(false),
  });
  const [dismissCategory, setDismissCategory] = React.useState(
    "COVERED_BY_LOCAL_ACTION",
  );
  const [dismissReason, setDismissReason] = React.useState("");

  const [submittingAction, setSubmittingAction] = React.useState<
    "draft" | "submit" | null
  >(null);
  const { getKey, clearKey } = useRetainedIdempotencyKey("po-rec");
  const [actionResult, setActionResult] = React.useState<{
    kind: "success" | "error";
    message: string;
    createdPoId?: string;
    code?: string;
    requestId?: string;
  } | null>(null);

  const activeSupplier: SupplierOfferOption | null =
    record.supplierOptions.find((s) => s.supplierId === selectedSupplierId) ??
    record.supplierOptions[0] ??
    null;

  const canModifyQuantity = canActorModifyProposedQuantity(
    scope,
    record.facility.id,
  );
  const canCreateOrSubmit = canActorCreateOrSubmitPO(scope, record.facility.id);

  const qtyValidation = validateOrderQuantityAgainstOffer(
    proposedQty,
    activeSupplier,
  );

  // Display-only line preview when quantity/supplier differs from backend recommendation;
  // authoritative subtotal is always computed server-side by POST /api/v1/purchase-orders.
  const isModifiedFromRecommendation =
    proposedQty !== rec.suggestedOrderQuantity ||
    (activeSupplier?.supplierId ?? null) !== rec.supplierId;

  const expectedDeliveryIso = React.useMemo(() => {
    if (!activeSupplier) return null;
    const baseMs = Date.parse(record.asOf);
    if (Number.isNaN(baseMs)) return null;
    return new Date(
      baseMs + activeSupplier.leadTimeDays * 86_400_000,
    ).toISOString();
  }, [activeSupplier, record.asOf]);

  async function handleCreatePurchaseOrder(submitImmediately: boolean) {
    if (!canCreateOrSubmit || !activeSupplier) return;
    if (!qtyValidation.valid) {
      setActionResult({
        kind: "error",
        code: "INVALID_ORDER_QUANTITY",
        message: qtyValidation.error ?? "Invalid order quantity.",
      });
      return;
    }
    if (!reasonInput.trim()) {
      setActionResult({
        kind: "error",
        code: "VALIDATION_ERROR",
        message: "An operational reason is required for purchase order creation.",
      });
      return;
    }

    setSubmittingAction(submitImmediately ? "submit" : "draft");
    setActionResult(null);
    const trimmedReason = reasonInput.trim();
    const idempotencyKey = getKey(
      JSON.stringify({
        recommendationId: record.id,
        facilityId: record.facility.id,
        supplierId: activeSupplier.supplierId,
        medicineId: record.medicine.id,
        quantity: proposedQty,
        unitCostMinor: activeSupplier.unitCostMinor,
        expectedDeliveryAt: expectedDeliveryIso,
        reason: trimmedReason,
        submitImmediately,
      }),
    );

    try {
      const result = await createPurchaseOrderRequest({
        facilityId: record.facility.id,
        supplierId: activeSupplier.supplierId,
        medicineId: record.medicine.id,
        quantity: proposedQty,
        unitCostMinor: activeSupplier.unitCostMinor,
        expectedDeliveryAt: expectedDeliveryIso,
        reason: trimmedReason,
        idempotencyKey,
        submitImmediately,
      });
      clearKey();
      setActionResult({
        kind: "success",
        message: result.message,
        createdPoId: result.purchaseOrder.id,
      });
      onOrderCreated?.(result.purchaseOrder, result.submitted);
    } catch (error) {
      if (error instanceof ProcurementApiError) {
        setActionResult({
          kind: "error",
          code: error.code,
          message: error.message,
          requestId: error.requestId,
          createdPoId: error.savedPurchaseOrder?.id,
        });
      } else {
        setActionResult({
          kind: "error",
          code: "INTERNAL_ERROR",
          message: "Failed to create purchase order request.",
        });
      }
    } finally {
      setSubmittingAction(null);
    }
  }

  function handleDismissSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!dismissReason.trim()) return;
    onRecommendationDismissed?.(
      record.id,
      dismissReason.trim(),
      dismissCategory,
    );
    setShowDismissModal(false);
    setDismissReason("");
  }

  const packStep = activeSupplier?.packSize ?? 1;

  return (
    <div className="min-w-0 space-y-4" data-testid="procurement-calculation-inspector">
      {/* Header Summary */}
      <Card>
        <CardHeader className="flex-wrap gap-3">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="mb-mono rounded bg-[#F1F5F9] px-2 py-0.5 text-xs font-semibold text-[#0F172A]">
                {record.code}
              </span>
              <RecommendationReviewBadge status={record.reviewStatus} />
              <CriticalityBadge criticality={record.medicine.criticality} />
              {record.medicine.storageRequirements.map((req) => (
                <ColdChainBadge key={req} requirement={req} compact />
              ))}
              <ProvenanceBadge provenance={record.provenance} compact />
            </div>
            <CardTitle className="text-base">
              {record.medicine.displayName}
            </CardTitle>
            <CardDescription className="text-xs">
              Target Facility:{" "}
              <strong className="text-[#0F172A]">
                {record.facility.code} — {record.facility.name}
              </strong>{" "}
              · Code{" "}
              <span className="mb-mono">{record.medicine.canonicalCode}</span> ·{" "}
              {record.medicine.strength} {record.medicine.dosageForm}
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {variant === "split" ? (
              <Button variant="outline" size="xs" asChild>
                <Link
                  href={withShellParams(
                    `/procurement/${record.id}?kind=recommendation`,
                  )}
                >
                  <span>Full Inspection</span>
                  <ArrowUpRight className="size-3.5" aria-hidden="true" />
                </Link>
              </Button>
            ) : null}
            <Button variant="outline" size="xs" asChild>
              <Link
                href={withShellParams(
                  `/redistribution?recipientFacilityId=${encodeURIComponent(record.facility.id)}&medicineId=${encodeURIComponent(record.medicine.id)}`,
                )}
              >
                Check Donors
              </Link>
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {/* Reason Codes */}
          <div className="flex flex-wrap items-center gap-1.5">
            {rec.reasonCodes.map((code) => (
              <TriggerReasonBadge key={code} code={code} />
            ))}
          </div>

          {/* Core Replenishment Metrics Grid */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
                Current Usable Stock
              </p>
              <p className="mb-tabular mt-1 text-lg font-bold text-[#0F172A]">
                {rec.usableAvailableQuantity.toLocaleString("en-US")}{" "}
                <span className="text-xs font-medium text-[#64748B]">
                  {record.medicine.unitOfMeasure}
                </span>
              </p>
              <p className="mt-0.5 text-[11px] text-[#166534]">VERIFIED on-hand</p>
            </div>

            <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
                Projected Stock
              </p>
              <p className="mb-tabular mt-1 text-lg font-bold text-[#0F172A]">
                {record.projectedStockAtLeadTime !== null
                  ? record.projectedStockAtLeadTime.toLocaleString("en-US")
                  : "Pending"}
              </p>
              <p className="mt-0.5 text-[11px] text-[#475569]">
                {record.projectedStockAtLeadTime !== null
                  ? "At supplier receipt"
                  : "Awaiting backend projection"}
              </p>
            </div>

            <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
                Average Daily Usage
              </p>
              <p className="mb-tabular mt-1 text-lg font-bold text-[#0F172A]">
                {record.averageDailyUsage !== null
                  ? `${Number(record.averageDailyUsage.toFixed(2))}/day`
                  : "Unknown"}
              </p>
              <div className="mt-1">
                <DataQualityBadge quality={record.dataQuality} compact />
              </div>
            </div>

            <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
                Safety Stock Floor
              </p>
              <p className="mb-tabular mt-1 text-lg font-bold text-[#0F172A]">
                {rec.safetyStockQuantity.toLocaleString("en-US")}{" "}
                <span className="text-xs font-medium text-[#64748B]">
                  {record.medicine.unitOfMeasure}
                </span>
              </p>
              <p className="mt-0.5 text-[11px] text-[#475569]">
                Policy minimum
              </p>
            </div>

            <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]">
                Confirmed Incoming Orders
              </p>
              <p className="mb-tabular mt-1 text-lg font-bold text-[#0F766E]">
                +{record.confirmedIncomingOrdersQuantity.toLocaleString("en-US")}
              </p>
              <p className="mt-0.5 text-[11px] text-[#475569]">
                Approved / Ordered POs
              </p>
            </div>

            <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]">
                Approved Incoming Transfers
              </p>
              <p className="mb-tabular mt-1 text-lg font-bold text-[#0369A1]">
                +{record.approvedIncomingTransfersQuantity.toLocaleString("en-US")}
              </p>
              <p className="mt-0.5 text-[11px] text-[#475569]">
                Reserved / In-Transit
              </p>
            </div>

            <div className="rounded-md border border-[#BFDBFE] bg-[#EFF6FF] p-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#1E40AF]">
                Suggested Order Qty
              </p>
              <p className="mb-tabular mt-1 text-lg font-bold text-[#1E40AF]">
                {rec.suggestedOrderQuantity.toLocaleString("en-US")}{" "}
                <span className="text-xs font-medium">
                  {record.medicine.unitOfMeasure}
                </span>
              </p>
              <p className="mt-0.5 text-[11px] text-[#1E40AF]">
                {formatMinorCurrency(
                  rec.estimatedCostMinor,
                  rec.currency ?? "INR",
                )}{" "}
                (Est.)
              </p>
            </div>

            <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
                Suggested Procurement Date
              </p>
              <p className="mb-tabular mt-1 flex items-center gap-1.5 text-base font-bold text-[#0F172A]">
                <Calendar className="size-4 text-[#2563EB]" aria-hidden="true" />
                <span>
                  {record.suggestedProcurementDate
                    ? formatUtcDateOnly(record.suggestedProcurementDate)
                    : rec.suggestedOrderQuantity === 0
                      ? "Not Required"
                      : "Schedule Pending"}
                </span>
              </p>
              <p className="mt-0.5 text-[11px] text-[#475569]">
                Lead time:{" "}
                {activeSupplier
                  ? `${activeSupplier.leadTimeDays} days`
                  : record.supplierLeadTimeDays !== null
                    ? `${record.supplierLeadTimeDays} days`
                    : "Awaiting supplier"}
              </p>
            </div>
          </div>

          {/* Explicit Confirmed vs Excluded Unapproved Inbound Segregation */}
          <div className="grid gap-3 md:grid-cols-2">
            <div className="min-w-0 rounded-md border border-[#BBF7D0] bg-[#F0FDF4]/60 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-[0.04em] text-[#166534]">
                  Confirmed Guaranteed Inbound Supply
                </h3>
                <InboundConfirmationBadge confirmed compact />
              </div>
              {record.confirmedIncomingOrders.length === 0 &&
              record.approvedIncomingTransfers.length === 0 ? (
                <p className="mt-2 text-xs text-[#475569]">
                  0 confirmed units from approved/ordered POs or reserved/dispatched transfers.
                </p>
              ) : (
                <ul className="mt-2 space-y-1.5 text-xs text-[#0F172A]">
                  {record.confirmedIncomingOrders.map((po) => (
                    <li
                      key={po.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#BBF7D0] bg-white px-2.5 py-1.5"
                    >
                      <span className="min-w-0 truncate">
                        <span className="mb-mono font-semibold">
                          {po.referenceCode}
                        </span>{" "}
                        · Order ({po.status})
                      </span>
                      <span className="mb-tabular shrink-0 font-semibold text-[#166534]">
                        +{po.quantityRemaining} ·{" "}
                        {formatUtcDateOnly(po.expectedArrivalAt)}
                      </span>
                    </li>
                  ))}
                  {record.approvedIncomingTransfers.map((trf) => (
                    <li
                      key={trf.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#BAE6FD] bg-white px-2.5 py-1.5"
                    >
                      <span className="min-w-0 truncate">
                        <span className="mb-mono font-semibold">
                          {trf.referenceCode}
                        </span>{" "}
                        · Transfer ({trf.status})
                      </span>
                      <span className="mb-tabular shrink-0 font-semibold text-[#075985]">
                        +{trf.quantityRemaining} ·{" "}
                        {formatUtcDateOnly(trf.expectedArrivalAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div
              className="min-w-0 rounded-md border border-dashed border-[#FED7AA] bg-[#FFF7ED]/70 p-3.5"
              data-testid="excluded-unapproved-supply-panel"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-[0.04em] text-[#9A3412]">
                  Unapproved Pipeline (Excluded)
                </h3>
                <InboundConfirmationBadge confirmed={false} compact />
              </div>
              <p className="mt-1 text-[11px] leading-4 text-[#9A3412]">
                Unapproved transfers (PROPOSED / PENDING_APPROVAL) and unapproved purchase requests (DRAFT / SUBMITTED) are never counted as guaranteed incoming supply.
              </p>
              {record.unapprovedTransfers.length === 0 &&
              record.unapprovedOrders.length === 0 ? (
                <p className="mt-2 text-xs text-[#475569]">
                  No unapproved transfers or draft/submitted POs pending for this pair.
                </p>
              ) : (
                <ul className="mt-2 space-y-1.5 text-xs text-[#0F172A]">
                  {record.unapprovedTransfers.map((trf) => (
                    <li
                      key={trf.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#FED7AA] bg-white px-2.5 py-1.5"
                    >
                      <span className="min-w-0 truncate">
                        <span className="mb-mono font-semibold">
                          {trf.referenceCode}
                        </span>{" "}
                        · Transfer ({trf.status})
                      </span>
                      <span className="mb-tabular shrink-0 font-semibold text-[#9A3412]">
                        {trf.quantity} units (0 counted)
                      </span>
                    </li>
                  ))}
                  {record.unapprovedOrders.map((po) => (
                    <li
                      key={po.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#FED7AA] bg-white px-2.5 py-1.5"
                    >
                      <span className="min-w-0 truncate">
                        <span className="mb-mono font-semibold">
                          {po.referenceCode}
                        </span>{" "}
                        · PO ({po.status})
                      </span>
                      <span className="mb-tabular shrink-0 font-semibold text-[#9A3412]">
                        {po.quantity} units (0 counted)
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Inspect Calculation Breakdown Toggle */}
          <div className="rounded-md border border-[#E2E8F0] bg-white">
            <button
              type="button"
              onClick={() => setShowCalculationFormula((v) => !v)}
              aria-expanded={showCalculationFormula}
              className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-xs font-semibold text-[#0F172A] hover:bg-[#F8FAFC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
            >
              <span className="flex items-center gap-2">
                <Calculator className="size-4 text-[#1E40AF]" aria-hidden="true" />
                <span>Inspect Deterministic Calculation Breakdown</span>
              </span>
              {showCalculationFormula ? (
                <ChevronUp className="size-4 text-[#64748B]" aria-hidden="true" />
              ) : (
                <ChevronDown className="size-4 text-[#64748B]" aria-hidden="true" />
              )}
            </button>

            {showCalculationFormula ? (
              <div className="space-y-3 border-t border-[#E2E8F0] bg-[#F8FAFC] p-4 text-xs">
                <div className="grid gap-2 sm:grid-cols-2">
                  <div className="flex items-center justify-between rounded border border-[#E2E8F0] bg-white px-3 py-2">
                    <span className="text-[#475569]">Lead-Time Demand</span>
                    <span className="mb-tabular font-semibold text-[#0F172A]">
                      {rec.projectedDemandDuringLeadTime}{" "}
                      {record.medicine.unitOfMeasure}
                    </span>
                  </div>
                  <div className="flex items-center justify-between rounded border border-[#E2E8F0] bg-white px-3 py-2">
                    <span className="text-[#475569]">
                      Total Confirmed Inbound
                    </span>
                    <span className="mb-tabular font-semibold text-[#166534]">
                      +{rec.confirmedInboundQuantity}{" "}
                      {record.medicine.unitOfMeasure}
                    </span>
                  </div>
                  <div className="flex items-center justify-between rounded border border-[#E2E8F0] bg-white px-3 py-2">
                    <span className="text-[#475569]">Target Stock Policy</span>
                    <span className="mb-tabular font-semibold text-[#0F172A]">
                      {record.targetStockQuantity !== null
                        ? `${record.targetStockQuantity} ${record.medicine.unitOfMeasure}`
                        : "Backend policy"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between rounded border border-[#E2E8F0] bg-white px-3 py-2">
                    <span className="text-[#475569]">Net Replenishment Need</span>
                    <span className="mb-tabular font-semibold text-[#0F172A]">
                      {record.netNeedQuantity !== null
                        ? `${record.netNeedQuantity} ${record.medicine.unitOfMeasure}`
                        : `${rec.suggestedOrderQuantity} ${record.medicine.unitOfMeasure}`}
                    </span>
                  </div>
                </div>
                <div className="rounded border border-[#E2E8F0] bg-white p-3 text-[11px] leading-5 text-[#334155]">
                  <p className="font-semibold text-[#0F172A]">
                    Authoritative Server Formula Trace:
                  </p>
                  <p className="mb-mono mt-1 break-words">
                    confirmedInbound = confirmedIncomingOrders (
                    {record.confirmedIncomingOrdersQuantity}) +
                    approvedIncomingTransfers (
                    {record.approvedIncomingTransfersQuantity}) |
                    unapprovedExcluded = {record.unapprovedTransfersQuantity} transfers +{" "}
                    {record.unapprovedOrdersQuantity} draft/submitted POs (0 counted)
                  </p>
                  <p className="mt-1">
                    {rec.reasonCodes
                      .map((c) => explainProcurementReasonCode(c))
                      .join(" · ")}
                  </p>
                  <p className="mt-1 text-[#64748B]">
                    Snapshot as of {formatUtcDateTime(record.asOf)} · Projected Stockout:{" "}
                    {formatUtcDateTime(record.projectedStockoutAt)}
                  </p>
                </div>
              </div>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {/* Recharts Visualizations */}
      <div className={cn("grid gap-4", variant === "full" ? "lg:grid-cols-2" : "grid-cols-1")}>
        <ProcurementSupplyChart
          record={record}
          selectedQuantity={proposedQty}
        />
        <SupplierComparisonChart
          offers={record.supplierOptions}
          selectedSupplierId={activeSupplier?.supplierId ?? null}
          quantity={proposedQty}
        />
      </div>

      {/* Supplier Selection & Purchase Request Form */}
      <Card>
        <CardHeader className="py-3.5">
          <div>
            <CardTitle className="text-sm">
              Supplier Selection & Purchase Request Submission
            </CardTitle>
            <CardDescription className="text-xs">
              Select an active supplier, adjust quantity within MOQ/pack rules and role permissions, and submit a purchase request.
            </CardDescription>
          </div>
          <ProvenanceBadge provenance="SIMULATED" compact />
        </CardHeader>

        <CardContent className="space-y-4">
          {/* Supplier Table */}
          {record.supplierOptions.length === 0 ? (
            <ErrorBanner
              tone="warning"
              title="No active supplier offers found"
              message="No active SupplierMedicine contract matches this medicine. Ask a Platform Admin to configure supplier offers."
            />
          ) : (
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-[0.04em] text-[#475569]">
                1. Select Supplier ({record.supplierOptions.length} active offers)
              </p>
              <div className="grid gap-2">
                {record.supplierOptions.map((offer) => {
                  const selected =
                    activeSupplier?.supplierId === offer.supplierId;
                  return (
                    <label
                      key={offer.supplierId}
                      className={cn(
                        "flex cursor-pointer flex-col gap-2 rounded-lg border p-3 transition-colors sm:flex-row sm:items-center sm:justify-between",
                        selected
                          ? "border-[#2563EB] bg-[#EFF6FF]/60"
                          : "border-[#E2E8F0] bg-white hover:bg-[#F8FAFC]",
                      )}
                    >
                      <div className="flex items-start gap-2.5">
                        <input
                          type="radio"
                          name={`supplier-${record.id}`}
                          value={offer.supplierId}
                          checked={selected}
                          onChange={() => setSelectedSupplierId(offer.supplierId)}
                          className="mt-1 size-4 accent-[#2563EB]"
                        />
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-[#0F172A]">
                              {offer.supplierName}
                            </span>
                            <span className="mb-mono text-xs text-[#64748B]">
                              {offer.supplierCode}
                            </span>
                            {offer.isRecommendedDefault ? (
                              <StatusBadge
                                tone="healthy"
                                label="Backend Recommended"
                                icon={CheckCircle2}
                                compact
                              />
                            ) : null}
                          </div>
                          <p className="mt-0.5 text-xs text-[#475569]">
                            Lead Time:{" "}
                            <strong className="text-[#0F172A]">
                              {offer.leadTimeDays} days
                            </strong>{" "}
                            · MOQ:{" "}
                            <strong className="mb-tabular text-[#0F172A]">
                              {offer.minimumOrderQuantity}
                            </strong>{" "}
                            · Pack Size:{" "}
                            <strong className="mb-tabular text-[#0F172A]">
                              {offer.packSize}
                            </strong>
                          </p>
                        </div>
                      </div>
                      <div className="pl-6 text-left sm:pl-0 sm:text-right">
                        <p className="mb-tabular text-sm font-bold text-[#0F172A]">
                          {formatMinorCurrency(offer.unitCostMinor, offer.currency)}
                          <span className="text-xs font-normal text-[#64748B]">
                            {" "}
                            / {record.medicine.unitOfMeasure}
                          </span>
                        </p>
                        <p className="text-[11px] text-[#64748B]">
                          SYNTHETIC catalog unit rate
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {/* Quantity Modification & Reason */}
          <div className="grid gap-4 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4 sm:grid-cols-2">
            <div>
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor={`qty-${record.id}`}
                  className="text-xs font-semibold uppercase tracking-[0.04em] text-[#475569]"
                >
                  2. Proposed Order Quantity
                </label>
                {!canModifyQuantity ? (
                  <StatusBadge
                    tone="neutral"
                    label="Read-Only Role"
                    icon={Lock}
                    compact
                  />
                ) : null}
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!canModifyQuantity || proposedQty <= packStep}
                  onClick={() =>
                    setProposedQty((q) =>
                      Math.max(
                        activeSupplier?.minimumOrderQuantity ?? 1,
                        q - packStep,
                      ),
                    )
                  }
                >
                  -{packStep}
                  <span className="sr-only"> decrease by one pack</span>
                </Button>
                <input
                  id={`qty-${record.id}`}
                  type="number"
                  min={activeSupplier?.minimumOrderQuantity ?? 1}
                  step={packStep}
                  disabled={!canModifyQuantity}
                  value={proposedQty}
                  onChange={(e) => {
                    const parsed = Number.parseInt(e.target.value, 10);
                    setProposedQty(Number.isNaN(parsed) ? 0 : parsed);
                  }}
                  className="mb-tabular h-9 w-28 rounded-md border border-[#CBD5E1] bg-white px-3 text-right text-sm font-semibold text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] disabled:bg-[#F1F5F9] disabled:text-[#475569]"
                />
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!canModifyQuantity}
                  onClick={() => setProposedQty((q) => q + packStep)}
                >
                  +{packStep}
                  <span className="sr-only"> increase by one pack</span>
                </Button>
                {canModifyQuantity && rec.suggestedOrderQuantity > 0 ? (
                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={() => setProposedQty(rec.suggestedOrderQuantity)}
                  >
                    Reset ({rec.suggestedOrderQuantity})
                  </Button>
                ) : null}
              </div>

              {!qtyValidation.valid ? (
                <p className="mt-1.5 flex items-center gap-1 text-xs font-medium text-[#991B1B]">
                  <ShieldAlert className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>{qtyValidation.error}</span>
                </p>
              ) : !canModifyQuantity ? (
                <p className="mt-1.5 text-[11px] text-[#64748B]">
                  Modifying quantities and creating POs requires a scoped Procurement Officer or Platform Admin role.
                </p>
              ) : (
                <p className="mt-1.5 text-[11px] text-[#475569]">
                  Pack-validated against {activeSupplier?.supplierCode ?? "supplier"} (MOQ {activeSupplier?.minimumOrderQuantity ?? 1}, pack {packStep}).
                </p>
              )}
            </div>

            <div className="flex flex-col justify-between rounded-md border border-[#E2E8F0] bg-white p-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
                  {isModifiedFromRecommendation
                    ? "Draft Line Cost Preview"
                    : "Backend Estimated Purchase Cost"}
                </p>
                <p className="mb-tabular mt-1 text-xl font-bold text-[#0F172A]">
                  {activeSupplier
                    ? formatMinorCurrency(
                        proposedQty * activeSupplier.unitCostMinor,
                        activeSupplier.currency,
                      )
                    : formatMinorCurrency(
                        rec.estimatedCostMinor,
                        rec.currency ?? "INR",
                      )}
                </p>
              </div>
              <p className="mt-1 text-[11px] text-[#64748B]">
                {isModifiedFromRecommendation
                  ? "Display preview only (qty × catalog unit rate). Server computes authoritative subtotal on submit."
                  : "Authoritative backend recommendation estimate (SYNTHETIC INR)."}
              </p>
            </div>
          </div>

          {/* Operational Reason & Action Buttons */}
          <div className="space-y-3">
            <div>
              <label
                htmlFor={`reason-${record.id}`}
                className="text-xs font-semibold uppercase tracking-[0.04em] text-[#475569]"
              >
                3. Operational Justification Reason (Audited)
              </label>
              <textarea
                id={`reason-${record.id}`}
                rows={2}
                disabled={!canCreateOrSubmit}
                value={reasonInput}
                onChange={(e) => setReasonInput(e.target.value)}
                className="mt-1.5 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] disabled:bg-[#F1F5F9] disabled:text-[#64748B]"
                placeholder="Document replenishment rationale for PO audit trail..."
              />
            </div>

            {actionResult ? (
              <ErrorBanner
                tone={actionResult.kind === "success" ? "caution" : "critical"}
                title={
                  actionResult.kind === "success"
                    ? "Purchase Request Recorded"
                    : `Action Blocked (${actionResult.code ?? "ERROR"})`
                }
                message={actionResult.message}
                requestId={actionResult.requestId}
                action={
                  actionResult.createdPoId ? (
                    <Button variant="outline" size="xs" asChild>
                      <Link
                        href={withShellParams(
                          `/procurement/${actionResult.createdPoId}?kind=po`,
                        )}
                      >
                        {actionResult.kind === "success"
                          ? "Track Purchase Order"
                          : "Review Saved Purchase Order"}
                      </Link>
                    </Button>
                  ) : undefined
                }
              />
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] pt-3">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="default"
                  size="sm"
                  disabled={
                    !canCreateOrSubmit ||
                    !activeSupplier ||
                    !qtyValidation.valid ||
                    !reasonInput.trim() ||
                    submittingAction !== null
                  }
                  loading={submittingAction === "submit"}
                  loadingText="Submitting..."
                  onClick={() => handleCreatePurchaseOrder(true)}
                >
                  <Send className="size-3.5" aria-hidden="true" />
                  <span>Submit Purchase Request</span>
                </Button>

                <Button
                  variant="outline"
                  size="sm"
                  disabled={
                    !canCreateOrSubmit ||
                    !activeSupplier ||
                    !qtyValidation.valid ||
                    !reasonInput.trim() ||
                    submittingAction !== null
                  }
                  loading={submittingAction === "draft"}
                  loadingText="Saving Draft..."
                  onClick={() => handleCreatePurchaseOrder(false)}
                >
                  <Package className="size-3.5" aria-hidden="true" />
                  <span>Save Draft PO</span>
                </Button>
              </div>

              {onRecommendationDismissed &&
              record.reviewStatus !== "DISMISSED" ? (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={!canCreateOrSubmit || submittingAction !== null}
                  onClick={() => setShowDismissModal(true)}
                >
                  <Ban className="size-3.5" aria-hidden="true" />
                  <span>Dismiss Recommendation</span>
                </Button>
              ) : null}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* AI Advisory Rationale */}
      <AiAdvisoryCard title="Procurement Decision Rationale">
        <p>{record.explanation.text}</p>
      </AiAdvisoryCard>

      {/* Dismiss Modal */}
      {showDismissModal ? (
        <div
          ref={dismissModalRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-labelledby="dismiss-rec-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/50 p-4"
        >
          <form
            onSubmit={handleDismissSubmit}
            className="w-full max-w-md space-y-4 rounded-lg border border-[#E2E8F0] bg-white p-5 shadow-lg"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle
                className="mt-0.5 size-5 shrink-0 text-[#9A3412]"
                aria-hidden="true"
              />
              <div>
                <h2
                  id="dismiss-rec-title"
                  className="text-base font-semibold text-[#0F172A]"
                >
                  Dismiss Procurement Recommendation
                </h2>
                <p className="mt-1 text-xs text-[#475569]">
                  Mandatory operational reason required. Dismissing updates review state locally without altering stock or POs.
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label
                  htmlFor="dismiss-cat"
                  className="text-xs font-semibold text-[#334155]"
                >
                  Category
                </label>
                <select
                  id="dismiss-cat"
                  value={dismissCategory}
                  onChange={(e) => setDismissCategory(e.target.value)}
                  className="mt-1 h-9 w-full rounded-md border border-[#CBD5E1] bg-white px-2.5 text-xs text-[#0F172A]"
                >
                  <option value="COVERED_BY_LOCAL_ACTION">
                    Covered by existing transfer or local contract
                  </option>
                  <option value="DEMAND_SPIKE_TRANSIENT">
                    Temporary demand spike / manual clinical override
                  </option>
                  <option value="AWAITING_SUPPLIER_QUOTE">
                    Awaiting external supplier quote / policy update
                  </option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="dismiss-reason"
                  className="text-xs font-semibold text-[#334155]"
                >
                  Rejection / Dismissal Reason
                </label>
                <textarea
                  id="dismiss-reason"
                  required
                  rows={3}
                  value={dismissReason}
                  onChange={(e) => setDismissReason(e.target.value)}
                  placeholder="Enter specific reason for rejecting or deferring this procurement recommendation..."
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0F172A]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowDismissModal(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="destructive"
                size="sm"
                disabled={!dismissReason.trim()}
              >
                Confirm Dismissal
              </Button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
