"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowLeftRight,
  CheckCircle2,
  ClipboardCheck,
  Send,
  ShieldAlert,
} from "lucide-react";
import { uuidSchema } from "@/contracts/common";
import type { FacilityDTO, MedicineDTO } from "@/contracts/dto";
import { useShell } from "@/components/navigation/shell-context";
import { Button } from "@/components/shared/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/shared/card";
import { ErrorBanner } from "@/components/shared/error-state";
import { PageContainer } from "@/components/shared/page-container";
import { StatusBadge, UrgencyTierBadge } from "@/components/shared/status-badge";
import type { UrgencyTier } from "@/components/shared/types";
import { useRetainedIdempotencyKey } from "@/components/shared/use-retained-idempotency-key";
import {
  createTransfer,
  submitTransfer,
  TransferApiError,
} from "./api-client";
import type { TransferActorScope } from "./types";

export interface NewTransferPrefill {
  recommendationId?: string | null;
  donorFacilityId?: string | null;
  recipientFacilityId?: string | null;
  medicineId?: string | null;
  proposedQuantity?: number | null;
  priority?: UrgencyTier | null;
  donorBatchId?: string | null;
  reason?: string | null;
}

export interface NewTransferClientProps {
  actorScope: TransferActorScope;
  facilities: FacilityDTO[];
  medicines: MedicineDTO[];
  initialPrefill: NewTransferPrefill;
}

export function NewTransferClient({
  actorScope,
  facilities,
  medicines,
  initialPrefill,
}: NewTransferClientProps) {
  const router = useRouter();
  const { withShellParams } = useShell();

  const canProposeRole =
    actorScope.isAdmin ||
    actorScope.roles.includes("FACILITY_MANAGER") ||
    actorScope.roles.includes("INVENTORY_OFFICER");

  const [donorFacilityId, setDonorFacilityId] = React.useState(
    initialPrefill.donorFacilityId ?? "",
  );
  const [recipientFacilityId, setRecipientFacilityId] = React.useState(
    initialPrefill.recipientFacilityId ??
      (!actorScope.isAdmin && actorScope.facilityIds.length === 1
        ? actorScope.facilityIds[0]
        : ""),
  );
  const [medicineId, setMedicineId] = React.useState(
    initialPrefill.medicineId ?? "",
  );
  const [proposedQuantityInput, setProposedQuantityInput] = React.useState(
    initialPrefill.proposedQuantity && initialPrefill.proposedQuantity > 0
      ? String(initialPrefill.proposedQuantity)
      : "",
  );
  const [requiredByDate, setRequiredByDate] = React.useState("");
  const [reason, setReason] = React.useState(
    initialPrefill.reason?.trim() ||
      (initialPrefill.recommendationId
        ? "Redistribution recommendation transfer request"
        : ""),
  );

  const [submittingMode, setSubmittingMode] = React.useState<
    "draft" | "submit" | null
  >(null);
  const { getKey: getCreateKey, clearKey: clearCreateKey } =
    useRetainedIdempotencyKey("trf-create");
  const { getKey: getSubmitKey, clearKey: clearSubmitKey } =
    useRetainedIdempotencyKey("trf-submit");
  const [formError, setFormError] = React.useState<string | null>(null);
  const [createdTransferId, setCreatedTransferId] = React.useState<string | null>(
    null,
  );
  const [createdTransferCode, setCreatedTransferCode] = React.useState<
    string | null
  >(null);

  const selectedMedicine = React.useMemo(
    () => medicines.find((m) => m.id === medicineId) ?? null,
    [medicines, medicineId],
  );
  const selectedDonor = React.useMemo(
    () => facilities.find((f) => f.id === donorFacilityId) ?? null,
    [facilities, donorFacilityId],
  );
  const selectedRecipient = React.useMemo(
    () => facilities.find((f) => f.id === recipientFacilityId) ?? null,
    [facilities, recipientFacilityId],
  );

  async function handleSubmit(mode: "draft" | "submit") {
    setFormError(null);

    if (!uuidSchema.safeParse(donorFacilityId).success) {
      setFormError("Select a valid donor facility.");
      return;
    }
    if (!uuidSchema.safeParse(recipientFacilityId).success) {
      setFormError("Select a valid recipient facility.");
      return;
    }
    if (donorFacilityId === recipientFacilityId) {
      setFormError("Donor and recipient facilities must be different.");
      return;
    }
    if (!uuidSchema.safeParse(medicineId).success) {
      setFormError("Select a valid medicine SKU.");
      return;
    }

    const qty = Number(proposedQuantityInput);
    if (!Number.isInteger(qty) || qty <= 0) {
      setFormError("Proposed quantity must be a positive whole number.");
      return;
    }

    const trimmedReason = reason.trim();
    if (!trimmedReason) {
      setFormError("Provide an operational justification reason.");
      return;
    }

    const validRecId =
      initialPrefill.recommendationId &&
      uuidSchema.safeParse(initialPrefill.recommendationId).success
        ? initialPrefill.recommendationId
        : undefined;

    const requiredByIso = requiredByDate
      ? `${requiredByDate}T23:59:59.000Z`
      : undefined;

    setSubmittingMode(mode);
    const requestSignature = JSON.stringify({
      recommendationId: validRecId ?? null,
      donorFacilityId,
      recipientFacilityId,
      medicineId,
      proposedQuantity: qty,
      requiredBy: requiredByIso ?? null,
      reason: trimmedReason,
      mode,
    });
    const createKey = getCreateKey(requestSignature);
    const submitKey =
      mode === "submit" ? getSubmitKey(requestSignature) : undefined;
    try {
      const created = await createTransfer({
        recommendationId: validRecId,
        donorFacilityId,
        recipientFacilityId,
        medicineId,
        proposedQuantity: qty,
        requiredBy: requiredByIso,
        reason: trimmedReason,
        idempotencyKey: createKey,
      });

      setCreatedTransferId(created.transfer.id);
      setCreatedTransferCode(created.transfer.code);

      if (mode === "submit" && created.transfer.status === "PROPOSED") {
        try {
          await submitTransfer({
            id: created.transfer.id,
            idempotencyKey: submitKey!,
          });
        } catch (submitErr) {
          const message =
            submitErr instanceof TransferApiError
              ? `${submitErr.code}: ${submitErr.message}`
              : submitErr instanceof Error
                ? submitErr.message
                : "Created draft transfer, but failed to submit for approval.";
          setFormError(
            `Draft transfer ${created.transfer.code} was created, but submission failed: ${message}`,
          );
          setSubmittingMode(null);
          return;
        }
      }

      clearCreateKey();
      clearSubmitKey();
      router.push(withShellParams(`/transfers/${created.transfer.id}`));
    } catch (err) {
      if (err instanceof TransferApiError) {
        setFormError(`${err.code}: ${err.message}`);
      } else if (err instanceof Error) {
        setFormError(err.message);
      } else {
        setFormError("Unable to create transfer proposal.");
      }
      setSubmittingMode(null);
    }
  }

  return (
    <PageContainer
      title="Create Inter-Facility Transfer Proposal"
      description="Propose a stock redistribution transfer between active network facilities. FEFO batch reservation occurs server-side upon donor facility approval."
      provenance="VERIFIED"
      badge={
        initialPrefill.priority ? (
          <UrgencyTierBadge tier={initialPrefill.priority} compact />
        ) : (
          <StatusBadge tone="neutral" label="PROPOSED DRAFT" compact />
        )
      }
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link href={withShellParams("/transfers")}>
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              <span>Transfers Pipeline</span>
            </Link>
          </Button>
          {initialPrefill.recommendationId ? (
            <Button variant="outline" size="sm" asChild>
              <Link
                href={withShellParams(
                  `/redistribution/${initialPrefill.recommendationId}`,
                )}
              >
                <ArrowLeftRight className="size-3.5" aria-hidden="true" />
                <span>Back to Recommendation</span>
              </Link>
            </Button>
          ) : null}
        </div>
      }
      banner={
        !canProposeRole ? (
          <ErrorBanner
            tone="warning"
            title="Read-only role for transfer creation"
            message="Creating transfer proposals requires Platform Admin, Facility Manager, or Inventory Officer scope at the donor or recipient facility. Server-side RBAC will reject unauthorized submissions."
          />
        ) : undefined
      }
    >
      <div className="grid gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-8">
          <CardHeader>
            <CardTitle>Transfer Corridor &amp; Quantity</CardTitle>
            <CardDescription>
              Select donor source, recipient destination, medicine SKU, and requested units.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {formError ? (
              <div
                role="alert"
                className="rounded-md border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[#991B1B]"
              >
                <p className="font-semibold">{formError}</p>
                {createdTransferId ? (
                  <p className="mt-1.5">
                    <Link
                      href={withShellParams(`/transfers/${createdTransferId}`)}
                      className="font-semibold text-[#1E40AF] underline"
                    >
                      Open created transfer {createdTransferCode ?? createdTransferId} →
                    </Link>
                  </p>
                ) : null}
              </div>
            ) : null}

            {initialPrefill.recommendationId ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#BFDBFE] bg-[#EFF6FF] px-3 py-2 text-xs text-[#1E3A8A]">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
                  <span>
                    Prefilled from redistribution recommendation{" "}
                    <span className="mb-mono font-semibold">
                      REC-{initialPrefill.recommendationId.slice(0, 8).toUpperCase()}
                    </span>
                  </span>
                </div>
                {initialPrefill.donorBatchId ? (
                  <span className="mb-mono text-[11px] text-[#3B82F6]">
                    Suggested batch ref: {initialPrefill.donorBatchId.slice(0, 8)}
                  </span>
                ) : null}
              </div>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="transfer-donor-facility"
                  className="text-xs font-semibold text-[#334155]"
                >
                  Donor Facility
                </label>
                <select
                  id="transfer-donor-facility"
                  name="donorFacilityId"
                  value={donorFacilityId}
                  onChange={(e) => setDonorFacilityId(e.target.value)}
                  className="h-9 w-full rounded-md border border-[#CBD5E1] bg-white px-2.5 text-sm text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
                >
                  <option value="">Select donor facility...</option>
                  {facilities.map((facility) => (
                    <option key={facility.id} value={facility.id}>
                      {facility.code} · {facility.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="transfer-recipient-facility"
                  className="text-xs font-semibold text-[#334155]"
                >
                  Recipient Facility
                </label>
                <select
                  id="transfer-recipient-facility"
                  name="recipientFacilityId"
                  value={recipientFacilityId}
                  onChange={(e) => setRecipientFacilityId(e.target.value)}
                  className="h-9 w-full rounded-md border border-[#CBD5E1] bg-white px-2.5 text-sm text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
                >
                  <option value="">Select recipient facility...</option>
                  {facilities.map((facility) => (
                    <option key={facility.id} value={facility.id}>
                      {facility.code} · {facility.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5 sm:col-span-2">
                <label
                  htmlFor="transfer-medicine"
                  className="text-xs font-semibold text-[#334155]"
                >
                  Medicine SKU
                </label>
                <select
                  id="transfer-medicine"
                  name="medicineId"
                  value={medicineId}
                  onChange={(e) => setMedicineId(e.target.value)}
                  className="h-9 w-full rounded-md border border-[#CBD5E1] bg-white px-2.5 text-sm text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
                >
                  <option value="">Select medicine...</option>
                  {medicines.map((med) => (
                    <option key={med.id} value={med.id}>
                      {med.canonicalCode} · {med.displayName} ({med.criticality})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="transfer-proposed-qty"
                  className="text-xs font-semibold text-[#334155]"
                >
                  Proposed Quantity{" "}
                  {selectedMedicine ? `(${selectedMedicine.unitOfMeasure})` : "(Units)"}
                </label>
                <input
                  id="transfer-proposed-qty"
                  name="proposedQuantity"
                  type="number"
                  min={1}
                  step={1}
                  value={proposedQuantityInput}
                  onChange={(e) => setProposedQuantityInput(e.target.value)}
                  placeholder="e.g. 50"
                  className="mb-tabular h-9 w-full rounded-md border border-[#CBD5E1] bg-white px-3 text-sm text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="transfer-required-by"
                  className="text-xs font-semibold text-[#334155]"
                >
                  Required By (Optional UTC Date)
                </label>
                <input
                  id="transfer-required-by"
                  name="requiredBy"
                  type="date"
                  value={requiredByDate}
                  onChange={(e) => setRequiredByDate(e.target.value)}
                  className="h-9 w-full rounded-md border border-[#CBD5E1] bg-white px-2.5 text-sm text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <label
                  htmlFor="transfer-reason"
                  className="text-xs font-semibold text-[#334155]"
                >
                  Operational Justification
                </label>
                <textarea
                  id="transfer-reason"
                  name="reason"
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Explain shortage coverage, expiry rescue, or clinical replenishment reason..."
                  className="w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#E2E8F0] pt-4">
              <Button
                type="button"
                variant="outline"
                disabled={submittingMode !== null || !canProposeRole}
                onClick={() => void handleSubmit("draft")}
              >
                <ClipboardCheck className="size-3.5" aria-hidden="true" />
                <span>
                  {submittingMode === "draft"
                    ? "Creating Draft..."
                    : "Save Draft (PROPOSED)"}
                </span>
              </Button>
              <Button
                type="button"
                disabled={submittingMode !== null || !canProposeRole}
                onClick={() => void handleSubmit("submit")}
              >
                <Send className="size-3.5" aria-hidden="true" />
                <span>
                  {submittingMode === "submit"
                    ? "Submitting..."
                    : "Create & Submit for Approval"}
                </span>
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-4">
          <CardHeader>
            <CardTitle>Governance &amp; Validation Rules</CardTitle>
            <CardDescription>
              Authoritative checks enforced by PostgreSQL transfer service.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs text-[#475569]">
            <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3 space-y-1.5">
              <p className="font-semibold text-[#0F172A]">Selected Corridor</p>
              <p>
                Donor:{" "}
                <span className="font-medium text-[#0F172A]">
                  {selectedDonor ? `${selectedDonor.code} · ${selectedDonor.name}` : "Unselected"}
                </span>
              </p>
              <p>
                Recipient:{" "}
                <span className="font-medium text-[#0F172A]">
                  {selectedRecipient
                    ? `${selectedRecipient.code} · ${selectedRecipient.name}`
                    : "Unselected"}
                </span>
              </p>
              <p>
                SKU:{" "}
                <span className="font-medium text-[#0F172A]">
                  {selectedMedicine
                    ? `${selectedMedicine.canonicalCode} · ${selectedMedicine.displayName}`
                    : "Unselected"}
                </span>
              </p>
              {selectedMedicine ? (
                <p>
                  Storage:{" "}
                  <span className="mb-mono text-[#1E40AF]">
                    {selectedMedicine.storageRequirements.join(", ")}
                  </span>
                </p>
              ) : null}
            </div>

            <div className="flex items-start gap-2 rounded-md border border-[#E2E8F0] p-3">
              <ShieldAlert className="mt-0.5 size-4 shrink-0 text-[#B45309]" aria-hidden="true" />
              <div className="space-y-1">
                <p className="font-semibold text-[#0F172A]">
                  Separation of Duties (SoD)
                </p>
                <p>
                  The requester who creates or submits a transfer cannot approve
                  or reject it. Donor Facility Manager or Platform Admin approval
                  reserves FEFO batches transactionally.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </PageContainer>
  );
}
