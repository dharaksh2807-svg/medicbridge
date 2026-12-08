"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Boxes,
  CheckCircle2,
  Clock,
  ExternalLink,
  MapPin,
  PackageCheck,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  Sparkles,
  Truck,
  X,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/shared/button";
import {
  AiAdvisoryCard,
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/shared/card";
import { ErrorBanner } from "@/components/shared/error-state";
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
import {
  canActorRejectPendingTransfer,
  canActorRejectRecommendation,
  canActorSubmitRecommendation,
  createRedistributionIdempotencyKey,
  formatDeadlineMargin,
  formatMinutesDuration,
  formatUtcTimestamp,
  getModifiableQuantityBounds,
  getRecommendedCandidate,
  RedistributionApiError,
  refreshRedistributionRecommendation,
  rejectRecommendationOrTransfer,
  requestRecommendationExplanation,
  submitRecommendationForApproval,
} from "./api-client";
import { CandidateComparisonTable } from "./candidate-comparison-table";
import {
  FeasibilityStatusBadge,
  ReasonCodeTag,
  RecommendationStatusBadge,
  ShelfLifeEligibilityBadge,
} from "./redistribution-badges";
import { RedistributionImpactCharts } from "./redistribution-charts";
import type {
  RecommendationExplanationView,
  RedistributionActorScope,
  RedistributionRecommendationRecord,
  RejectedRecommendationRecord,
  SubmittedTransferRecord,
} from "./types";

const REJECTION_CATEGORIES = [
  "External Procurement Preferred",
  "Local Demand / Clinical Plan Changed",
  "Shelf-Life Policy Review Required",
  "Donor Operational Capacity Hold",
  "Duplicate / Superseded Request",
] as const;

export interface RecommendationInspectorProps {
  record: RedistributionRecommendationRecord;
  scope: RedistributionActorScope;
  variant: "split" | "full";
  initialDonorId?: string | null;
  withShellParams: (href: string) => string;
  onRecordUpdated: (next: RedistributionRecommendationRecord) => void;
}

export function RecommendationInspector({
  record,
  scope,
  variant,
  initialDonorId,
  withShellParams,
  onRecordUpdated,
}: RecommendationInspectorProps) {
  const {
    recommendation,
    recipientFacility,
    medicine,
    recipientContext,
    candidateDetails,
  } = record;

  const recommendedCandidate = React.useMemo(
    () => getRecommendedCandidate(recommendation),
    [recommendation],
  );

  const [selectedDonorId, setSelectedDonorId] = React.useState<string | null>(
    () => {
      if (initialDonorId) {
        const match = recommendation.candidates.find(
          (c) => c.donorFacility.id === initialDonorId && c.feasible,
        );
        if (match) return match.donorFacility.id;
      }
      return recommendedCandidate?.donorFacility.id ?? null;
    },
  );

  const selectedCandidate = React.useMemo(
    () =>
      recommendation.candidates.find(
        (c) => c.donorFacility.id === selectedDonorId,
      ) ?? recommendedCandidate,
    [recommendation.candidates, selectedDonorId, recommendedCandidate],
  );

  const selectedDetails = selectedCandidate
    ? candidateDetails[selectedCandidate.donorFacility.id] ?? null
    : null;

  const bounds = React.useMemo(
    () => getModifiableQuantityBounds(selectedCandidate, selectedDetails),
    [selectedCandidate, selectedDetails],
  );

  const [proposedQuantity, setProposedQuantity] = React.useState<number>(() =>
    bounds.max > 0
      ? Math.min(recommendation.requiredQuantity, bounds.max)
      : 0,
  );
  const [reason, setReason] = React.useState<string>(() => {
    const donorCode = selectedCandidate?.donorFacility.code ?? "DONOR";
    return `Redistribution ${record.code}: transfer ${medicine.canonicalCode} from ${donorCode} to ${recipientFacility.code} to prevent projected stockout.`;
  });

  const [refreshing, setRefreshing] = React.useState(false);
  const [refreshNotice, setRefreshNotice] = React.useState<string | null>(null);
  const [explanationLoading, setExplanationLoading] = React.useState(false);
  const [explanationOverride, setExplanationOverride] = React.useState<{
    base: RecommendationExplanationView;
    value: RecommendationExplanationView;
  } | null>(null);
  const explanation =
    explanationOverride && explanationOverride.base === record.explanation
      ? explanationOverride.value
      : record.explanation;

  const [submitting, setSubmitting] = React.useState(false);
  const [actionError, setActionError] = React.useState<{
    code: string;
    message: string;
    requestId?: string;
  } | null>(null);
  const [submitMessage, setSubmitMessage] = React.useState<string | null>(null);

  const [rejectModalOpen, setRejectModalOpen] = React.useState(false);
  const [rejectCategory, setRejectCategory] = React.useState<string>(
    REJECTION_CATEGORIES[0],
  );
  const [rejectReason, setRejectReason] = React.useState<string>("");
  const [rejecting, setRejecting] = React.useState(false);

  // Sync donor selection bounds cleanly when user switches between feasible donors
  function handleSelectDonor(nextDonorId: string) {
    setSelectedDonorId(nextDonorId);
    const nextCandidate =
      recommendation.candidates.find((c) => c.donorFacility.id === nextDonorId) ??
      null;
    const nextDetails = nextCandidate
      ? candidateDetails[nextCandidate.donorFacility.id] ?? null
      : null;
    const nextBounds = getModifiableQuantityBounds(nextCandidate, nextDetails);
    const defaultQty =
      nextBounds.max > 0
        ? Math.min(recommendation.requiredQuantity, nextBounds.max)
        : 0;
    setProposedQuantity(defaultQty);
    setReason(
      `Redistribution ${record.code}: transfer ${medicine.canonicalCode} from ${nextCandidate?.donorFacility.code ?? "DONOR"} to ${recipientFacility.code} (${defaultQty} ${medicine.unitOfMeasure.toLowerCase()}).`,
    );
    setActionError(null);
  }

  const hasActorScopeAuthority = canActorSubmitRecommendation(
    scope,
    recommendation.recipientFacilityId,
    selectedCandidate?.donorFacility.id,
  );

  const canSubmit = record.operationsAvailable !== false && hasActorScopeAuthority;

  const canReject = record.operationsAvailable !== false && canActorRejectRecommendation(
    scope,
    recommendation.recipientFacilityId,
    selectedCandidate?.donorFacility.id,
  );

  const canRejectPendingTransfer = Boolean(
    record.submittedTransfer &&
      canActorRejectPendingTransfer(
        scope,
        record.submittedTransfer.transfer.donorFacilityId,
        record.submittedTransfer.requestedById,
      ),
  );

  const qtyInvalid =
    bounds.max <= 0 ||
    !Number.isInteger(proposedQuantity) ||
    proposedQuantity < bounds.min ||
    proposedQuantity > bounds.max;
  const reasonInvalid = reason.trim().length === 0;

  const isLocked =
    record.status === "SUBMITTED_FOR_APPROVAL" ||
    record.status === "REJECTED" ||
    record.status === "EXPIRED";

  const safeProposedQuantity = qtyInvalid
    ? bounds.max > 0
      ? Math.min(recommendation.requiredQuantity, bounds.max)
      : 0
    : proposedQuantity;

  const uncoveredRemainder = Math.max(
    0,
    recommendation.requiredQuantity - safeProposedQuantity,
  );

  const previewCostPerUnitMinor =
    selectedCandidate &&
    selectedCandidate.cost.totalCostMinor !== null &&
    safeProposedQuantity > 0
      ? Math.round(selectedCandidate.cost.totalCostMinor / safeProposedQuantity)
      : null;

  async function handleRefreshRecommendation() {
    setRefreshing(true);
    setRefreshNotice(null);
    setActionError(null);
    try {
      const res = await refreshRedistributionRecommendation({
        id: recommendation.id,
        scope,
        previewFixtures: record.dataSource === "mock_preview",
      });
      if (res.status === "refreshed" && res.record) {
        onRecordUpdated({
          ...res.record,
          status: record.status,
          submittedTransfer: record.submittedTransfer,
          rejectionRecord: record.rejectionRecord,
        });
      }
      setRefreshNotice(res.message);
    } catch (error) {
      if (error instanceof RedistributionApiError) {
        setActionError({
          code: error.code,
          message: error.message,
          requestId: error.requestId,
        });
      } else {
        setActionError({
          code: "INTERNAL_ERROR",
          message: "Unable to refresh recommendation.",
        });
      }
    } finally {
      setRefreshing(false);
    }
  }

  async function handleRefreshExplanation() {
    setExplanationLoading(true);
    try {
      const next = await requestRecommendationExplanation({
        previewFixtures: record.dataSource === "mock_preview",
        recommendationId: recommendation.id,
        currentRecord: record,
      });
      setExplanationOverride({ base: record.explanation, value: next });
      onRecordUpdated({ ...record, explanation: next });
    } catch (error) {
      if (error instanceof RedistributionApiError) {
        setActionError({
          code: error.code,
          message: error.message,
          requestId: error.requestId,
        });
      }
    } finally {
      setExplanationLoading(false);
    }
  }

  async function handleSubmitForApproval(event: React.FormEvent) {
    event.preventDefault();
    if (!selectedCandidate || !canSubmit || qtyInvalid || reasonInvalid || isLocked) {
      return;
    }

    setSubmitting(true);
    setActionError(null);
    setSubmitMessage(null);

    try {
      const idempotencyKey = createRedistributionIdempotencyKey("redist-submit");
      const result = await submitRecommendationForApproval({
        previewFixtures: record.dataSource === "mock_preview",
        recommendationId: recommendation.id,
        donorFacilityId: selectedCandidate.donorFacility.id,
        recipientFacilityId: recommendation.recipientFacilityId,
        medicineId: recommendation.medicineId,
        proposedQuantity,
        requiredBy: recipientContext.deliveryDeadlineAt,
        reason: reason.trim(),
        idempotencyKey,
        estimatedArrivalAt: selectedCandidate.transport.expectedArrivalAt,
      });

      const submittedRecord: SubmittedTransferRecord = {
        transfer: result.transfer,
        submittedAt: scope.scenarioAsOf,
        requestedById: scope.userId,
        idempotencyKey: result.idempotencyKey,
        reason: result.reason,
        isMockPreview: result.status === "endpoint_unavailable",
      };

      setSubmitMessage(result.message);
      onRecordUpdated({
        ...record,
        status: "SUBMITTED_FOR_APPROVAL",
        submittedTransfer: submittedRecord,
      });
    } catch (error) {
      if (error instanceof RedistributionApiError) {
        setActionError({
          code: error.code,
          message: error.message,
          requestId: error.requestId,
        });
      } else {
        setActionError({
          code: "INTERNAL_ERROR",
          message:
            error instanceof Error
              ? error.message
              : "Failed to submit transfer for approval.",
        });
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmReject(event: React.FormEvent) {
    event.preventDefault();
    if (!canReject || rejectReason.trim().length === 0) return;

    setRejecting(true);
    setActionError(null);

    try {
      const idempotencyKey = createRedistributionIdempotencyKey("redist-reject");
      const result = await rejectRecommendationOrTransfer({
        previewFixtures: record.dataSource === "mock_preview",
        recommendationId: recommendation.id,
        actorUserId: scope.userId,
        reason: `[${rejectCategory}] ${rejectReason.trim()}`,
        category: rejectCategory,
        idempotencyKey,
        linkedTransfer: record.submittedTransfer
          ? {
              id: record.submittedTransfer.transfer.id,
              status: record.submittedTransfer.transfer.status,
              isMockPreview: record.submittedTransfer.isMockPreview,
            }
          : null,
        canRejectPendingTransfer,
        rejectedAtIso: scope.scenarioAsOf,
      });

      const rejectionRecord: RejectedRecommendationRecord =
        result.rejectionRecord;

      setRejectModalOpen(false);
      setSubmitMessage(result.message);
      onRecordUpdated({
        ...record,
        status: "REJECTED",
        rejectionRecord,
      });
    } catch (error) {
      if (error instanceof RedistributionApiError) {
        setActionError({
          code: error.code,
          message: error.message,
          requestId: error.requestId,
        });
      } else {
        setActionError({
          code: "INTERNAL_ERROR",
          message: "Unable to reject recommendation.",
        });
      }
    } finally {
      setRejecting(false);
    }
  }

  function handleResetPreviewWorkflow() {
    setSubmitMessage(null);
    setActionError(null);
    setRejectReason("");
    onRecordUpdated({
      ...record,
      status: "OPEN",
      submittedTransfer: undefined,
      rejectionRecord: undefined,
    });
  }

  const procurementHref = withShellParams(
    `/procurement?facilityId=${encodeURIComponent(
      recommendation.recipientFacilityId,
    )}&medicineId=${encodeURIComponent(recommendation.medicineId)}`,
  );

  const transferFormHref = withShellParams(
    `/transfers/new?recommendationId=${encodeURIComponent(
      recommendation.id,
    )}&recipientFacilityId=${encodeURIComponent(
      recommendation.recipientFacilityId,
    )}${
      selectedCandidate
        ? `&donorFacilityId=${encodeURIComponent(selectedCandidate.donorFacility.id)}`
        : ""
    }&medicineId=${encodeURIComponent(
      recommendation.medicineId,
    )}&proposedQuantity=${safeProposedQuantity}`,
  );

  return (
    <div className="space-y-5" data-testid="recommendation-inspector">
      {/* Header Summary Card */}
      <Card>
        <CardHeader className="flex-wrap gap-3">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              {variant === "full" ? (
                <Button variant="outline" size="xs" asChild>
                  <Link href={withShellParams("/redistribution")}>
                    <ArrowLeft className="size-3.5" aria-hidden="true" />
                    All Recommendations
                  </Link>
                </Button>
              ) : null}
              <span className="mb-mono rounded border border-[#CBD5E1] bg-[#F8FAFC] px-2 py-0.5 text-xs font-semibold text-[#1E40AF]">
                {record.code}
              </span>
              <UrgencyTierBadge tier={recommendation.priority} compact />
              <CriticalityBadge criticality={medicine.criticality} compact />
              <RecommendationStatusBadge status={record.status} compact />
              <ProvenanceBadge
                provenance={
                  record.dataSource === "api" ? "ESTIMATED" : "SIMULATED"
                }
                compact
              />
            </div>

            <CardTitle className="text-[18px] leading-[26px]">
              {medicine.displayName} → {recipientFacility.code} ({recipientFacility.name})
            </CardTitle>
            <CardDescription>
              <span className="mb-mono">{medicine.canonicalCode}</span> ·{" "}
              {medicine.strength} {medicine.dosageForm} · Target need{" "}
              <strong className="mb-tabular text-[#0F172A]">
                {recommendation.requiredQuantity} {medicine.unitOfMeasure}
              </strong>{" "}
              · Created {formatUtcTimestamp(recommendation.createdAt)}
            </CardDescription>
          </div>

          <CardAction className="flex-wrap">
            <Button
              variant="outline"
              size="sm"
              loading={refreshing}
              loadingText="Refreshing..."
              onClick={handleRefreshRecommendation}
            >
              <RefreshCw className="size-3.5" aria-hidden="true" />
              Refresh
            </Button>

            {variant === "split" ? (
              <Button variant="navy" size="sm" asChild>
                <Link
                  href={withShellParams(`/redistribution/${recommendation.id}`)}
                  data-testid="open-full-detail-link"
                >
                  Inspect Full Detail
                  <ExternalLink className="size-3.5" aria-hidden="true" />
                </Link>
              </Button>
            ) : (
              <Button variant="outline" size="sm" asChild>
                <Link href={transferFormHref} prefetch={false}>
                  Open in Transfer Form
                </Link>
              </Button>
            )}
          </CardAction>
        </CardHeader>

        {/* Contextual Alerts & Guardrails */}
        <CardContent className="space-y-3 p-4">
          {refreshNotice ? (
            <ErrorBanner
              tone="caution"
              title="Recommendation Refresh Status"
              message={refreshNotice}
            />
          ) : null}

          {recipientContext.minRemainingShelfLifeDays === null ? (
            <ErrorBanner
              tone="warning"
              title="SHELF_LIFE_POLICY_MISSING — Human Review Required"
              message="Recipient StockPolicy.minRemainingShelfLifeDays is unset (null). MediBridge never invents a clinical minimum shelf-life default; verify batch expiry eligibility manually before approval."
            />
          ) : null}

          {recipientContext.openProposedQuantity > 0 ? (
            <ErrorBanner
              tone="caution"
              title={`Informational Open Proposal (${recipientContext.openProposedQuantity} ${medicine.unitOfMeasure})`}
              message={
                recipientContext.openProposedReference ??
                "Proposed-but-not-yet-confirmed transfer quantity is displayed for awareness only and excluded from confirmed inbound supply."
              }
            />
          ) : null}

          {recipientContext.alreadyStockedOut ? (
            <ErrorBanner
              tone="critical"
              title="ALREADY_STOCKED_OUT — Ranked by Minimum ETA"
              message="Recipient usable stock is zero. Feasible donors are ranked by fastest arrival rather than rejecting all candidates as LATE."
            />
          ) : null}

          {/* Reason Codes Strip */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
              Reason Codes:
            </span>
            {recommendation.reasonCodes.map((code) => (
              <ReasonCodeTag key={code} code={code} />
            ))}
            {medicine.storageRequirements.map((req) => (
              <ColdChainBadge key={req} requirement={req} compact />
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Recipient Requirement & Timeline Grid */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Recipient Requirement Card */}
        <Card>
          <CardHeader className="flex-wrap gap-2 py-3.5">
            <div className="flex items-center gap-2">
              <Boxes className="size-4 text-[#1E40AF]" aria-hidden="true" />
              <CardTitle>Recipient Requirement &amp; Stock Position</CardTitle>
            </div>
            <CardAction>
              <DataQualityBadge quality={recipientContext.dataQuality} compact />
            </CardAction>
          </CardHeader>
          <CardContent className="space-y-3 p-4 text-xs">
            <div className="mb-tabular grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
                <p className="text-[11px] text-[#64748B]">Required Quantity</p>
                <p className="mt-0.5 text-base font-bold text-[#0F172A]">
                  {recommendation.requiredQuantity}{" "}
                  <span className="text-[11px] font-normal text-[#475569]">
                    {medicine.unitOfMeasure}
                  </span>
                </p>
              </div>
              <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
                <p className="text-[11px] text-[#64748B]">Usable / Safety Floor</p>
                <p className="mt-0.5 text-base font-bold text-[#991B1B]">
                  {recipientContext.usableAvailableQuantity}{" "}
                  <span className="text-[11px] font-normal text-[#475569]">
                    / {recipientContext.safetyStockQuantity} min
                  </span>
                </p>
              </div>
              <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
                <p className="text-[11px] text-[#64748B]">Days of Supply / ADU</p>
                <p className="mt-0.5 text-base font-bold text-[#0F172A]">
                  {recipientContext.daysOfSupply !== null
                    ? `${recipientContext.daysOfSupply.toFixed(1)}d`
                    : "Unknown"}
                  <span className="ml-1 text-[11px] font-normal text-[#475569]">
                    ({recipientContext.averageDailyUsage ?? "?"}/d)
                  </span>
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 rounded-md border border-[#E2E8F0] bg-white p-3">
              <div>
                <p className="text-[11px] text-[#64748B]">Predicted Stockout</p>
                <p className="mb-tabular mt-0.5 font-semibold text-[#991B1B]">
                  {formatUtcTimestamp(recommendation.predictedStockoutAt)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#64748B]">
                  Delivery Deadline (Buffer{" "}
                  {recipientContext.deliverySafetyBufferMinutes}m)
                </p>
                <p className="mb-tabular mt-0.5 font-semibold text-[#0F172A]">
                  {formatUtcTimestamp(recipientContext.deliveryDeadlineAt)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#64748B]">Confirmed Inbound</p>
                <p className="mb-tabular mt-0.5 font-semibold text-[#0F172A]">
                  {recipientContext.confirmedInboundQuantity} {medicine.unitOfMeasure}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#64748B]">Min Shelf Life Policy</p>
                <p className="mb-tabular mt-0.5 font-semibold text-[#0F172A]">
                  {recipientContext.minRemainingShelfLifeDays !== null
                    ? `${recipientContext.minRemainingShelfLifeDays} days at arrival`
                    : "Unset (Human review)"}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Recommended / Selected Donor Summary Card */}
        <Card className="border-[#BAE6FD]">
          <CardHeader className="flex-wrap gap-2 py-3.5">
            <div className="flex items-center gap-2">
              <Truck className="size-4 text-[#075985]" aria-hidden="true" />
              <div>
                <CardTitle>
                  {selectedCandidate
                    ? selectedCandidate.donorFacility.id ===
                      recommendedCandidate?.donorFacility.id
                      ? `Recommended Donor: ${selectedCandidate.donorFacility.code}`
                      : `Inspected Alternative: ${selectedCandidate.donorFacility.code}`
                    : "No Feasible Network Donor"}
                </CardTitle>
                <CardDescription className="text-xs">
                  {selectedCandidate
                    ? `${selectedCandidate.donorFacility.name} · ${
                        selectedDetails?.transportProfileName ??
                        "Configured profile"
                      }`
                    : "All evaluated donor candidates violated hard constraints."}
                </CardDescription>
              </div>
            </div>
            <CardAction>
              {selectedCandidate &&
              recommendedCandidate &&
              selectedCandidate.donorFacility.id !==
                recommendedCandidate.donorFacility.id ? (
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() =>
                    handleSelectDonor(recommendedCandidate.donorFacility.id)
                  }
                >
                  Switch to #1 Recommended ({recommendedCandidate.donorFacility.code})
                </Button>
              ) : selectedCandidate ? (
                <StatusBadge
                  tone="healthy"
                  label={
                    selectedCandidate.rankScore !== null
                      ? `Rank #1 · ${selectedCandidate.rankScore.toFixed(2)}`
                      : "Rank #1"
                  }
                  icon={Sparkles}
                  compact
                />
              ) : (
                <StatusBadge tone="critical" label="0 Feasible" compact />
              )}
            </CardAction>
          </CardHeader>

          <CardContent className="space-y-3 p-4 text-xs">
            {!selectedCandidate ? (
              <div className="space-y-3">
                <ErrorBanner
                  tone="critical"
                  title="No eligible donor satisfies safety stock, shelf-life, cold-chain, and deadline constraints"
                  message="Escalate this requirement to external Procurement or review rejected donor constraints below."
                />
                <Button variant="default" size="sm" asChild>
                  <Link href={procurementHref} prefetch={false}>
                    Escalate to Procurement Centre
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </Link>
                </Button>
              </div>
            ) : (
              <>
                {/* Four-Dimension Quick Summary */}
                <div className="mb-tabular grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
                    <p className="text-[11px] text-[#64748B]">Transferable Qty</p>
                    <p className="mt-0.5 font-bold text-[#0F172A]">
                      {selectedCandidate.transferableQuantity}{" "}
                      {medicine.unitOfMeasure}
                    </p>
                    <p className="text-[10px] text-[#475569]">
                      Post-transfer: {selectedDetails?.donorPostTransferUsable ?? "—"}
                    </p>
                  </div>

                  <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
                    <p className="text-[11px] text-[#64748B]">Road vs. Straight</p>
                    <p className="mt-0.5 font-bold text-[#0F172A]">
                      {selectedCandidate.route.roadDistanceKm ?? "—"} km road
                    </p>
                    <p className="text-[10px] text-[#475569]">
                      {selectedCandidate.route.straightLineDistanceKm ?? "—"} km straight
                    </p>
                  </div>

                  <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
                    <p className="text-[11px] text-[#64748B]">ETA / Margin</p>
                    <p className="mt-0.5 font-bold text-[#0F172A]">
                      {formatMinutesDuration(
                        selectedCandidate.transport.totalEtaMinutes,
                      )}
                    </p>
                    <p
                      className={cn(
                        "text-[10px] font-semibold",
                        selectedCandidate.transport.feasibility === "LATE"
                          ? "text-[#991B1B]"
                          : "text-[#166534]",
                      )}
                    >
                      {formatDeadlineMargin(
                        selectedCandidate.transport.deadlineMarginMinutes,
                      )}
                    </p>
                  </div>

                  <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
                    <p className="text-[11px] text-[#64748B]">Simulated Cost</p>
                    <p className="mt-0.5 font-bold text-[#0F172A]">
                      {formatMinorCurrency(
                        selectedCandidate.cost.totalCostMinor,
                        selectedCandidate.cost.currency,
                      )}
                    </p>
                    <p className="text-[10px] text-[#475569]">
                      {selectedCandidate.cost.costPerUnitMinor !== null
                        ? `${formatMinorCurrency(selectedCandidate.cost.costPerUnitMinor, selectedCandidate.cost.currency)}/unit`
                        : "Per-unit N/A"}
                    </p>
                  </div>
                </div>

                {/* Detailed Breakdowns: Batch / Distance + ETA / Cost */}
                <div className="space-y-3">
                  {/* FEFO Batch & Expiry */}
                  <div className="min-w-0 rounded-md border border-[#E2E8F0] bg-white p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-[#0F172A]">
                        <PackageCheck
                          className="size-3.5 text-[#1E40AF]"
                          aria-hidden="true"
                        />
                        FEFO Batch Allocation
                      </span>
                      <ShelfLifeEligibilityBadge
                        eligible={selectedDetails?.shelfLifeEligible ?? null}
                        remainingDays={
                          selectedDetails?.remainingShelfLifeDaysAtArrival ?? null
                        }
                        minDays={recipientContext.minRemainingShelfLifeDays}
                        evaluated={
                          selectedCandidate.batchAllocations.length > 0 ||
                          selectedCandidate.rejectionCodes.some((c) =>
                            c.includes("SHELF_LIFE"),
                          )
                        }
                        compact
                      />
                    </div>
                    <div className="mt-2 space-y-1.5">
                      {(selectedDetails?.batchDetails ?? []).map((b) => (
                        <div
                          key={b.batchId}
                          className="flex flex-wrap items-center justify-between gap-2 rounded bg-[#F8FAFC] px-2 py-1.5 text-[11px]"
                        >
                          <div>
                            <span className="mb-mono font-semibold text-[#1E40AF]">
                              {b.batchNumber}
                            </span>
                            <span className="ml-2 text-[#475569]">
                              Exp {b.expiryDate} ({b.remainingShelfLifeDaysAtArrival ?? "?"}d)
                            </span>
                          </div>
                          <span className="mb-tabular font-semibold text-[#0F172A]">
                            {b.quantity} {medicine.unitOfMeasure}
                          </span>
                        </div>
                      ))}
                      {selectedDetails?.donorPostTransferUsable !== undefined ? (
                        <p className="text-[11px] text-[#64748B]">
                          Donor usable {selectedDetails.donorUsableQuantity} → post-transfer{" "}
                          {selectedDetails.donorPostTransferUsable} (safety floor{" "}
                          {selectedDetails.donorSafetyStockQuantity} + 7d demand{" "}
                          {selectedDetails.donorSevenDayDemand ?? "?"})
                        </p>
                      ) : null}
                    </div>
                  </div>

                  {/* Route, ETA & Cost Itemization */}
                  <div className="min-w-0 rounded-md border border-[#E2E8F0] bg-white p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-[#0F172A]">
                        <Clock className="size-3.5 text-[#075985]" aria-hidden="true" />
                        Arrival &amp; Cost Breakdown
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <FeasibilityStatusBadge
                          feasibility={selectedCandidate.transport.feasibility}
                          compact
                        />
                        <RouteSourceBadge
                          source={selectedCandidate.route.source}
                          compact
                        />
                      </div>
                    </div>
                    <div className="mb-tabular mt-2 space-y-1 text-[11px] text-[#334155]">
                      <div className="flex justify-between">
                        <span>Expected Arrival</span>
                        <span className="font-semibold text-[#0F172A]">
                          {formatUtcTimestamp(
                            selectedCandidate.transport.expectedArrivalAt,
                          )}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>Prep + Handle + Travel + Recv</span>
                        <span>
                          {selectedCandidate.transport.preparationMinutes}m +{" "}
                          {selectedCandidate.transport.handlingMinutes}m +{" "}
                          {selectedCandidate.transport.travelMinutes}m +{" "}
                          {selectedCandidate.transport.receivingMinutes}m
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>Fixed + Distance + Handling</span>
                        <span>
                          {formatMinorCurrency(
                            selectedCandidate.cost.fixedVehicleMinor,
                            selectedCandidate.cost.currency,
                          )}{" "}
                          +{" "}
                          {formatMinorCurrency(
                            selectedCandidate.cost.distanceCostMinor,
                            selectedCandidate.cost.currency,
                          )}{" "}
                          +{" "}
                          {formatMinorCurrency(
                            selectedCandidate.cost.handlingCostMinor,
                            selectedCandidate.cost.currency,
                          )}
                        </span>
                      </div>
                      {selectedCandidate.cost.coldChainCostMinor > 0 ||
                      selectedCandidate.cost.specialHandlingMinor > 0 ? (
                        <div className="flex justify-between text-[#075985]">
                          <span>Cold-Chain &amp; Special Handling</span>
                          <span>
                            {formatMinorCurrency(
                              selectedCandidate.cost.coldChainCostMinor +
                                selectedCandidate.cost.specialHandlingMinor,
                              selectedCandidate.cost.currency,
                            )}
                          </span>
                        </div>
                      ) : null}
                      {selectedDetails?.routeNotes ? (
                        <p className="pt-1 text-[10px] text-[#64748B]">
                          <MapPin className="mr-1 inline size-3" aria-hidden="true" />
                          {selectedDetails.routeNotes}
                        </p>
                      ) : null}
                    </div>
                  </div>
                </div>

                {/* Backend Rank Factors */}
                {selectedDetails?.rankFactorLabels.length ? (
                  <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2">
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="font-semibold uppercase tracking-[0.04em] text-[#475569]">
                        Backend Ranking Factors:
                      </span>
                      {selectedDetails.rankFactorLabels.map((factor) => (
                        <span
                          key={factor.key}
                          className="mb-tabular rounded border border-[#CBD5E1] bg-white px-2 py-0.5 text-[#0F172A]"
                        >
                          {factor.label}: <strong>{factor.valueDisplay}</strong>
                          {factor.weightDisplay ? ` (${factor.weightDisplay})` : ""}
                        </span>
                      ))}
                    </div>
                  </div>
                ) : null}
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Candidate Comparison Table + Rejected Donors Analysis */}
      <CandidateComparisonTable
        candidates={recommendation.candidates}
        candidateDetails={candidateDetails}
        recommendedDonorId={recommendedCandidate?.donorFacility.id ?? null}
        selectedDonorId={selectedCandidate?.donorFacility.id ?? null}
        requiredQuantity={recommendation.requiredQuantity}
        unitOfMeasure={medicine.unitOfMeasure}
        recipientContext={recipientContext}
        onSelectDonor={handleSelectDonor}
      />

      {/* Charts: Before/After Cover & ETA vs Deadline */}
      <RedistributionImpactCharts
        recipientCode={recipientFacility.code}
        recipientContext={recipientContext}
        selectedCandidate={selectedCandidate}
        selectedCandidateDetails={selectedDetails}
        allCandidates={recommendation.candidates}
        proposedQuantity={safeProposedQuantity}
        unitOfMeasure={medicine.unitOfMeasure}
      />

      {/* Recommendation Explanation (AI / Template Advisory Boundary) */}
      <AiAdvisoryCard
        title="Recommendation Explanation & Evidence Summary"
        subtitle={
          explanation.provider === "AI_GROUNDED"
            ? "Grounded AI explanation backed by deterministic logistics outputs"
            : "Deterministic template explanation grounded in backend metrics"
        }
      >
        <div className="space-y-3" data-testid="recommendation-explanation-card">
          {explanation.errorMessage ? (
            <ErrorBanner
              tone="ai"
              title="AI Explanation Provider Fallback"
              message={explanation.errorMessage}
            />
          ) : null}

          <p className="text-sm leading-6 text-[#0F172A]">{explanation.text}</p>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap gap-1.5">
              {Object.entries(explanation.facts).map(([k, v]) => {
                const rawVal: unknown = v;
                const formatted =
                  rawVal === null || rawVal === undefined
                    ? "none"
                    : typeof rawVal === "object"
                      ? Array.isArray(rawVal)
                        ? rawVal.length === 0
                          ? "none"
                          : rawVal
                              .map((entry) =>
                                entry && typeof entry === "object"
                                  ? JSON.stringify(entry)
                                  : String(entry),
                              )
                              .join(", ")
                        : Object.entries(rawVal as Record<string, unknown>)
                            .map(([sk, sv]) =>
                              `${sk}=${sv === null ? "none" : typeof sv === "object" ? JSON.stringify(sv) : String(sv)}`,
                            )
                            .join(", ")
                      : String(rawVal);
                return (
                  <span
                    key={k}
                    className="mb-mono max-w-full break-all rounded border border-[#C7D2FE] bg-white/80 px-2 py-0.5 text-[11px] text-[#3730A3]"
                  >
                    {k}: {formatted}
                  </span>
                );
              })}
            </div>
            <Button
              variant="outline"
              size="xs"
              loading={explanationLoading}
              loadingText="Refreshing..."
              onClick={handleRefreshExplanation}
            >
              <Sparkles className="size-3" aria-hidden="true" />
              Refresh Explanation
            </Button>
          </div>
        </div>
      </AiAdvisoryCard>

      {/* Authorised Operator Decision Panel */}
      <Card data-testid="operator-decision-panel">
        <CardHeader className="flex-wrap gap-3">
          <div className="flex min-w-0 items-start gap-2">
            <Send className="mt-0.5 size-4 shrink-0 text-[#2563EB]" aria-hidden="true" />
            <div className="min-w-0">
              <CardTitle>Operator Review &amp; Transfer Submission</CardTitle>
              <CardDescription>
                Modify proposed quantity within backend safe limits, submit for human approval
                (creates transfer in PENDING_APPROVAL), or reject this recommendation.
              </CardDescription>
            </div>
          </div>
          <CardAction>
            <RecommendationStatusBadge status={record.status} />
          </CardAction>
        </CardHeader>

        <CardContent className="space-y-4 p-5">
          {!hasActorScopeAuthority ? (
            <ErrorBanner
              tone="caution"
              title="Read-only scope for transfer submission or rejection"
              message="Submitting or rejecting a recommendation requires PLATFORM_ADMIN, or FACILITY_MANAGER / INVENTORY_OFFICER scoped to the recipient or selected donor facility. Server APIs enforce authorization."
            />
          ) : null}

          {actionError ? (
            <ErrorBanner
              tone="critical"
              title={`Action Failed (${actionError.code})`}
              message={actionError.message}
              requestId={actionError.requestId}
            />
          ) : null}

          {/* Post-Submission State */}
          {record.operationsAvailable === false && hasActorScopeAuthority ? (
            <p role="status" className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">
              {record.safety?.requiresHumanReview
                ? "Human review is required for missing safety, shelf-life, or transport evidence before transfer submission. Recommendations remain advisory."
                : "No eligible donor stock currently satisfies safety stock, shelf-life, and delivery feasibility constraints for transfer submission."}
            </p>
          ) : null}
          {record.status === "SUBMITTED_FOR_APPROVAL" && record.submittedTransfer ? (
            <div
              className="space-y-3 rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] p-4 text-xs text-[#166534]"
              data-testid="submitted-transfer-confirmation"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
                  <span className="text-sm font-semibold">
                    Submitted for Approval — {record.submittedTransfer.transfer.code}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <TransferStatusBadge
                    status={record.submittedTransfer.transfer.status}
                    compact
                  />
                  {record.submittedTransfer.isMockPreview ? (
                    <ProvenanceBadge provenance="SIMULATED" compact />
                  ) : (
                    <ProvenanceBadge provenance="VERIFIED" compact />
                  )}
                </div>
              </div>

              <p>{submitMessage ?? "Transfer submitted to approval queue."}</p>

              <div className="mb-tabular grid grid-cols-2 gap-3 rounded border border-[#BBF7D0] bg-white p-3 text-[#0F172A] sm:grid-cols-4">
                <div>
                  <span className="text-[#64748B]">Proposed Quantity</span>
                  <p className="font-semibold">
                    {record.submittedTransfer.transfer.proposedQuantity}{" "}
                    {medicine.unitOfMeasure}
                  </p>
                </div>
                <div>
                  <span className="text-[#64748B]">Idempotency Key</span>
                  <p className="mb-mono truncate text-[11px] font-medium">
                    {record.submittedTransfer.idempotencyKey}
                  </p>
                </div>
                <div>
                  <span className="text-[#64748B]">Operational Reason</span>
                  <p className="truncate font-medium">
                    {record.submittedTransfer.reason}
                  </p>
                </div>
                <div>
                  <span className="text-[#64748B]">Next Gate</span>
                  <p className="font-semibold">Donor Facility Manager Approval</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {!record.submittedTransfer.isMockPreview ? (
                  <Button variant="default" size="sm" asChild>
                    <Link
                      href={withShellParams(
                        `/transfers/${record.submittedTransfer.transfer.id}`,
                      )}
                      prefetch={false}
                    >
                      Inspect Transfer
                      <ArrowRight className="size-3.5" aria-hidden="true" />
                    </Link>
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleResetPreviewWorkflow}
                  >
                    <RotateCcw className="size-3.5" aria-hidden="true" />
                    Reset Preview State
                  </Button>
                )}

                {canRejectPendingTransfer ? (
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={() => setRejectModalOpen(true)}
                  >
                    <XCircle className="size-3.5" aria-hidden="true" />
                    Reject Pending Transfer
                  </Button>
                ) : null}
              </div>
            </div>
          ) : null}

          {/* Post-Rejection State */}
          {record.status === "REJECTED" && record.rejectionRecord ? (
            <div
              className="space-y-3 rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-4 text-xs text-[#991B1B]"
              data-testid="rejected-recommendation-confirmation"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <XCircle className="size-4 shrink-0" aria-hidden="true" />
                  <span className="text-sm font-semibold">
                    Recommendation Rejected
                  </span>
                </div>
                {record.rejectionRecord.isMockPreview ? (
                  <ProvenanceBadge provenance="SIMULATED" compact />
                ) : null}
              </div>
              <p>
                <strong>Category:</strong> {record.rejectionRecord.category}
              </p>
              <p>
                <strong>Reason:</strong> {record.rejectionRecord.reason}
              </p>
              <p className="text-[11px] text-[#7F1D1D]">
                {submitMessage ??
                  "Recommendation marked rejected in operator review workflow."}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="outline" size="sm" asChild>
                  <Link href={procurementHref} prefetch={false}>
                    Review Procurement Alternatives
                  </Link>
                </Button>
                {record.rejectionRecord.isMockPreview ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleResetPreviewWorkflow}
                  >
                    Restore Open State (Demo)
                  </Button>
                ) : null}
              </div>
            </div>
          ) : null}

          {/* Active Quantity Adjustment & Submit Form */}
          {!isLocked ? (
            <form onSubmit={handleSubmitForApproval} className="space-y-4">
              {selectedCandidate && bounds.max > 0 ? (
                <div className="grid gap-4 sm:grid-cols-12">
                  <div className="space-y-2 sm:col-span-5">
                    <label
                      htmlFor="redistribution-proposed-qty"
                      className="block text-xs font-semibold text-[#0F172A]"
                    >
                      Proposed Transfer Quantity ({medicine.unitOfMeasure})
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        id="redistribution-proposed-qty"
                        data-testid="proposed-quantity-input"
                        type="number"
                        min={bounds.min}
                        max={bounds.max}
                        step={1}
                        disabled={!canSubmit}
                        value={proposedQuantity}
                        onChange={(e) =>
                          setProposedQuantity(Number(e.target.value))
                        }
                        className="mb-tabular h-9 w-full rounded-md border border-[#CBD5E1] bg-white px-3 text-sm font-semibold text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] disabled:bg-[#F1F5F9]"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        disabled={!canSubmit}
                        onClick={() =>
                          setProposedQuantity(
                            Math.min(recommendation.requiredQuantity, bounds.max),
                          )
                        }
                      >
                        Recommended (
                        {Math.min(recommendation.requiredQuantity, bounds.max)})
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        disabled={!canSubmit}
                        onClick={() => setProposedQuantity(bounds.max)}
                      >
                        Max Safe ({bounds.max})
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        disabled={!canSubmit}
                        onClick={() => setProposedQuantity(bounds.min)}
                      >
                        Min ({bounds.min})
                      </Button>
                    </div>

                    <p className="mb-tabular text-[11px] text-[#475569]">
                      Allowed bounds:{" "}
                      <strong>
                        {bounds.min}–{bounds.max} {medicine.unitOfMeasure}
                      </strong>{" "}
                      (capped by donor safety floor &amp; vehicle capacity{" "}
                      {selectedDetails?.maxUnitsPerTrip ?? bounds.max}).
                    </p>

                    {qtyInvalid ? (
                      <p
                        role="alert"
                        className="text-xs font-medium text-[#991B1B]"
                        data-testid="quantity-validation-error"
                      >
                        Enter a whole quantity between {bounds.min} and {bounds.max}.
                      </p>
                    ) : (
                      <div className="mb-tabular rounded border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 text-[11px] text-[#334155]">
                        <p>
                          Preview unit cost:{" "}
                          <strong>
                            {formatMinorCurrency(
                              previewCostPerUnitMinor,
                              selectedCandidate.cost.currency,
                            )}
                            /unit
                          </strong>{" "}
                          <span className="text-[#64748B]">(recalculated server-side)</span>
                        </p>
                        {uncoveredRemainder > 0 ? (
                          <p className="mt-1 font-medium text-[#9A3412]">
                            Remaining uncovered gap: {uncoveredRemainder}{" "}
                            {medicine.unitOfMeasure} →{" "}
                            <Link href={procurementHref} prefetch={false} className="underline">
                              Review Procurement
                            </Link>
                          </p>
                        ) : (
                          <p className="mt-1 font-medium text-[#166534]">
                            Covers 100% of recipient projected requirement.
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2 sm:col-span-7">
                    <label
                      htmlFor="redistribution-submit-reason"
                      className="block text-xs font-semibold text-[#0F172A]"
                    >
                      Operational Reason (Mandatory for Audit Ledger)
                    </label>
                    <textarea
                      id="redistribution-submit-reason"
                      rows={4}
                      disabled={!canSubmit}
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      className="w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] disabled:bg-[#F1F5F9]"
                    />
                    {reasonInvalid ? (
                      <p className="text-xs font-medium text-[#991B1B]">
                        Operational reason is required before submitting.
                      </p>
                    ) : null}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={!canReject}
                        onClick={() => setRejectModalOpen(true)}
                        data-testid="reject-recommendation-btn"
                      >
                        <XCircle className="size-3.5 text-[#991B1B]" aria-hidden="true" />
                        Reject Recommendation
                      </Button>

                      <Button
                        type="submit"
                        variant="default"
                        size="sm"
                        loading={submitting}
                        loadingText="Submitting for Approval..."
                        disabled={!canSubmit || qtyInvalid || reasonInvalid}
                        data-testid="submit-for-approval-btn"
                      >
                        <Send className="size-3.5" aria-hidden="true" />
                        Submit for Approval ({proposedQuantity} {medicine.unitOfMeasure})
                      </Button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                  <p className="text-xs text-[#475569]">
                    No feasible donor candidate is available to submit a transfer. You may
                    reject this recommendation or escalate directly to Procurement.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={!canReject}
                      onClick={() => setRejectModalOpen(true)}
                      data-testid="reject-recommendation-btn"
                    >
                      <XCircle className="size-3.5 text-[#991B1B]" aria-hidden="true" />
                      Reject Recommendation
                    </Button>
                    <Button variant="default" size="sm" asChild>
                      <Link href={procurementHref} prefetch={false}>
                        Open Procurement
                      </Link>
                    </Button>
                  </div>
                </div>
              )}
            </form>
          ) : null}
        </CardContent>
      </Card>

      {/* Reject Confirmation Modal */}
      {rejectModalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            aria-hidden="true"
            onClick={() => setRejectModalOpen(false)}
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-[1px]"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="reject-recommendation-modal-title"
            className="relative z-10 w-full max-w-lg rounded-lg border border-[#E2E8F0] bg-white shadow-lg"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#E2E8F0] px-5 py-4">
              <div>
                <h2
                  id="reject-recommendation-modal-title"
                  className="text-base font-semibold text-[#0F172A]"
                >
                  Reject Redistribution Recommendation ({record.code})
                </h2>
                <p className="mt-0.5 text-xs text-[#475569]">
                  Mandatory operational reason is recorded for audit traceability.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close rejection dialog"
                onClick={() => setRejectModalOpen(false)}
                className="rounded p-1 text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A]"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleConfirmReject} className="space-y-4 p-5">
              <div>
                <label
                  htmlFor="reject-category-select"
                  className="block text-xs font-semibold text-[#0F172A]"
                >
                  Rejection Category
                </label>
                <select
                  id="reject-category-select"
                  value={rejectCategory}
                  onChange={(e) => setRejectCategory(e.target.value)}
                  className="mt-1 h-9 w-full rounded-md border border-[#CBD5E1] bg-white px-3 text-xs text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
                >
                  {REJECTION_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="reject-reason-textarea"
                  className="block text-xs font-semibold text-[#0F172A]"
                >
                  Rejection Reason (Mandatory)
                </label>
                <textarea
                  id="reject-reason-textarea"
                  data-testid="reject-reason-input"
                  rows={3}
                  required
                  placeholder="Explain why this recommendation is rejected (e.g., escalating to direct supplier order or clinical demand update)..."
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-[#E2E8F0] pt-4">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setRejectModalOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="destructive"
                  size="sm"
                  loading={rejecting}
                  loadingText="Rejecting..."
                  disabled={rejectReason.trim().length === 0}
                  data-testid="confirm-reject-btn"
                >
                  <ShieldAlert className="size-3.5" aria-hidden="true" />
                  Confirm Rejection
                </Button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
