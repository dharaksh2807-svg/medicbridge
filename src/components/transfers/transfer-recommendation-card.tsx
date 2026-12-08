"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowUpRight, ClipboardList, Sparkles } from "lucide-react";
import {
  AiAdvisoryCard,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/shared/card";
import { Button } from "@/components/shared/button";
import { ProvenanceBadge, UrgencyTierBadge } from "@/components/shared/status-badge";
import { formatUtcTimestamp } from "./api-client";
import type { TransferRecordView } from "./types";
import type { RedistributionRecommendationRecord } from "@/components/redistribution/types";

export function TransferRecommendationCard({
  record,
  recommendationDetail,
  withShellParams,
}: {
  record: TransferRecordView;
  recommendationDetail?: RedistributionRecommendationRecord | null;
  withShellParams: (href: string) => string;
}) {
  const summary = record.recommendationSummary;
  const recId = record.recommendationId ?? summary?.id ?? null;

  if (!recId) {
    return (
      <Card>
        <CardHeader className="py-3.5">
          <div>
            <CardTitle className="flex items-center gap-2">
              <ClipboardList className="size-4 text-[#475569]" aria-hidden="true" />
              <span>Recommendation Context</span>
            </CardTitle>
            <CardDescription>
              Direct transfer proposal created outside an automated match run
            </CardDescription>
          </div>
          <ProvenanceBadge provenance="VERIFIED" compact />
        </CardHeader>
        <CardContent className="text-xs leading-5 text-[#475569]">
          This transfer has no linked redistribution recommendation ID (direct operational
          proposal). Quantities, donor safety stock, and FEFO allocations remain
          strictly verified on the server upon approval.
        </CardContent>
      </Card>
    );
  }

  const matchedCandidate = recommendationDetail?.recommendation.candidates.find(
    (c) => c.donorFacility.id === record.transfer.donorFacilityId,
  );
  const matchedDetails = matchedCandidate
    ? recommendationDetail?.candidateDetails[matchedCandidate.donorFacility.id]
    : undefined;
  const reasonCodes =
    summary?.reasonCodes && summary.reasonCodes.length > 0
      ? summary.reasonCodes
      : recommendationDetail?.recommendation.reasonCodes ?? [];

  const explanationText =
    recommendationDetail?.explanation.text ?? summary?.explanationText ?? null;

  return (
    <Card>
      <CardHeader className="py-3.5">
        <div>
          <CardTitle className="flex items-center gap-2">
            <ClipboardList className="size-4 text-[#1E40AF]" aria-hidden="true" />
            <span>Linked Recommendation Details</span>
          </CardTitle>
          <CardDescription>
            Deterministic shortage &amp; donor matching rationale behind this proposal
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {summary?.priority ? <UrgencyTierBadge tier={summary.priority} compact /> : null}
          <ProvenanceBadge provenance="ESTIMATED" compact />
          <Button variant="outline" size="xs" asChild>
            <Link href={withShellParams(`/redistribution/${recId}`)}>
              <span>Inspect Match</span>
              <ArrowUpRight className="size-3" aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-3.5">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
            <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
              Recommendation
            </span>
            <p className="mb-mono mt-1 text-xs font-semibold text-[#0F172A]">
              {summary?.code ?? recId.slice(0, 8).toUpperCase()}
            </p>
          </div>

          <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
            <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
              Required Need
            </span>
            <p className="mb-tabular mt-1 text-xs font-semibold text-[#0F172A]">
              {summary?.requiredQuantity ??
                recommendationDetail?.recommendation.requiredQuantity ??
                record.transfer.proposedQuantity}{" "}
              {record.medicine.unitOfMeasure}
            </p>
          </div>

          <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
            <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
              Predicted Stockout
            </span>
            <p className="mb-tabular mt-1 text-xs font-semibold text-[#0F172A]">
              {formatUtcTimestamp(
                summary?.predictedStockoutAt ??
                  recommendationDetail?.recommendation.predictedStockoutAt,
              )}
            </p>
          </div>

          <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
            <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
              Donor Surplus Cap
            </span>
            <p className="mb-tabular mt-1 text-xs font-semibold text-[#0F172A]">
              {matchedCandidate?.transferableQuantity ??
                summary?.donorTransferableQuantity ??
                "—"}{" "}
              {record.medicine.unitOfMeasure}
            </p>
          </div>
        </div>

        {recommendationDetail ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
            <div className="rounded border border-[#E2E8F0] px-2.5 py-2">
              <span className="text-[11px] text-[#64748B]">Recipient Cover</span>
              <p className="mb-tabular font-semibold text-[#0F172A]">
                {matchedDetails?.recipientDaysOfSupplyBefore != null
                  ? `${matchedDetails.recipientDaysOfSupplyBefore.toFixed(1)}d → ${matchedDetails.recipientDaysOfSupplyAfter?.toFixed(1) ?? "—"}d`
                  : `${recommendationDetail.recipientContext.daysOfSupply?.toFixed(1) ?? "—"}d`}
              </p>
            </div>
            <div className="rounded border border-[#E2E8F0] px-2.5 py-2">
              <span className="text-[11px] text-[#64748B]">Donor Post-Transfer</span>
              <p className="mb-tabular font-semibold text-[#0F172A]">
                {matchedDetails
                  ? `${matchedDetails.donorPostTransferUsable} usable`
                  : "Safety-floor checked"}
              </p>
            </div>
            <div className="rounded border border-[#E2E8F0] px-2.5 py-2">
              <span className="text-[11px] text-[#64748B]">Candidates Evaluated</span>
              <p className="mb-tabular font-semibold text-[#0F172A]">
                {recommendationDetail.recommendation.candidates.length} donor(s)
              </p>
            </div>
            <div className="rounded border border-[#E2E8F0] px-2.5 py-2">
              <span className="text-[11px] text-[#64748B]">Candidate Rank Score</span>
              <p className="mb-tabular font-semibold text-[#0F172A]">
                {matchedCandidate?.rankScore != null
                  ? matchedCandidate.rankScore.toFixed(3)
                  : "—"}
              </p>
            </div>
          </div>
        ) : null}

        {reasonCodes.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
              Reason Codes:
            </span>
            {reasonCodes.map((code) => (
              <span
                key={code}
                className="mb-mono rounded-full border border-[#CBD5E1] bg-[#F1F5F9] px-2 py-0.5 text-[10px] font-medium text-[#334155]"
              >
                {code}
              </span>
            ))}
          </div>
        ) : null}

        {explanationText ? (
          <AiAdvisoryCard
            title="Grounded Recommendation Rationale"
            subtitle="Read-only narrative from structured recommendation facts"
          >
            <p className="flex items-start gap-2 text-xs leading-5 text-[#1E293B]">
              <Sparkles
                className="mt-0.5 size-3.5 shrink-0 text-[#3730A3]"
                aria-hidden="true"
              />
              <span>{explanationText}</span>
            </p>
          </AiAdvisoryCard>
        ) : null}
      </CardContent>
    </Card>
  );
}
