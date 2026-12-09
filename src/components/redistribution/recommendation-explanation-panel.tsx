"use client";
import * as React from "react";
import { CheckCircle2, FlaskConical, ShieldCheck, Sparkles } from "lucide-react";
import { AiAdvisoryCard } from "@/components/shared/card";
import { Button } from "@/components/shared/button";
import { ErrorBanner } from "@/components/shared/error-state";
import { StatusBadge } from "@/components/shared/status-badge";
import {
  RedistributionApiError,
  requestRecommendationExplanation,
} from "./api-client";
import type {
  RecommendationExplanationView,
  RedistributionRecommendationRecord,
} from "./types";

export function formatExplanationFact(value: unknown): string {
  if (value === null || value === undefined) return "none";
  if (Array.isArray(value))
    return value.length === 0
      ? "none"
      : value
          .map((entry) =>
            entry && typeof entry === "object"
              ? JSON.stringify(entry)
              : String(entry),
          )
          .join(", ");
  if (typeof value === "object")
    return Object.entries(value)
      .map(
        ([key, child]) =>
          `${key}=${child === null ? "none" : typeof child === "object" ? JSON.stringify(child) : String(child)}`,
      )
      .join(", ");
  return String(value);
}

function getExplanationMeta(explanation: RecommendationExplanationView) {
  const facts = explanation.facts ?? {};
  const isEphemeralPreview = facts.ephemeralPreview === true;
  const outputObj =
    facts.output && typeof facts.output === "object"
      ? (facts.output as Record<string, unknown>)
      : null;
  const citedFactKeys = Array.isArray(outputObj?.citedFactKeys)
    ? outputObj.citedFactKeys
    : null;
  const safetyViolations = Array.isArray(facts.safetyViolations)
    ? facts.safetyViolations
    : null;
  const modelLabel =
    typeof facts.modelId === "string" && facts.modelId !== "none"
      ? facts.modelId
      : null;
  const asOf =
    typeof facts.asOf === "string"
      ? facts.asOf
      : explanation.generatedAt ?? null;
  const isVerifiedGemini =
    explanation.provider === "AI_GROUNDED" && !isEphemeralPreview;

  return {
    isEphemeralPreview,
    isVerifiedGemini,
    citedCount: citedFactKeys?.length ?? null,
    violationCount: safetyViolations?.length ?? null,
    modelLabel,
    asOf,
  };
}

export function RecommendationExplanationPanel({
  record,
  onRecordUpdated,
  onError,
}: {
  record: RedistributionRecommendationRecord;
  onRecordUpdated: (record: RedistributionRecommendationRecord) => void;
  onError: (error: {
    code: string;
    message: string;
    requestId?: string;
  }) => void;
}) {
  const [explanationLoading, setExplanationLoading] = React.useState(false);
  const [explanationOverride, setExplanationOverride] = React.useState<{
    base: RecommendationExplanationView;
    value: RecommendationExplanationView;
  } | null>(null);
  const explanation =
    explanationOverride && explanationOverride.base === record.explanation
      ? explanationOverride.value
      : record.explanation;
  const meta = getExplanationMeta(explanation);
  const factEntries = Object.entries(explanation.facts ?? {});

  async function handleRefreshExplanation() {
    setExplanationLoading(true);
    try {
      const next = await requestRecommendationExplanation({
        previewFixtures: record.dataSource === "mock_preview",
        recommendationId: record.recommendation.id,
        currentRecord: record,
      });
      setExplanationOverride({ base: record.explanation, value: next });
      onRecordUpdated({ ...record, explanation: next });
    } catch (error) {
      if (error instanceof RedistributionApiError) {
        onError({
          code: error.code,
          message: error.message,
          requestId: error.requestId,
        });
      }
    } finally {
      setExplanationLoading(false);
    }
  }

  return (
    <AiAdvisoryCard
      title="Recommendation Explanation & Evidence Summary"
      subtitle={
        meta.isVerifiedGemini
          ? "Verified cached Gemini explanation grounded in deterministic outputs"
          : meta.isEphemeralPreview
            ? "Deterministic evaluator preview (non-persistent, no live Gemini call)"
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

        {/* Provenance & Verification Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#C7D2FE] bg-white/85 px-3 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            {meta.isVerifiedGemini ? (
              <StatusBadge
                tone="ai"
                label="Verified Gemini Explanation"
                icon={Sparkles}
                compact
              />
            ) : meta.isEphemeralPreview ? (
              <StatusBadge
                tone="surplus"
                label="Deterministic Evaluator Preview"
                icon={FlaskConical}
                dashed
                compact
              />
            ) : (
              <StatusBadge
                tone="neutral"
                label={
                  explanation.provider === "UNAVAILABLE"
                    ? "Provider Fallback Template"
                    : "Deterministic Template"
                }
                icon={ShieldCheck}
                compact
              />
            )}

            {meta.modelLabel ? (
              <span className="mb-mono rounded border border-[#CBD5E1] bg-[#F8FAFC] px-2 py-0.5 text-[11px] text-[#334155]">
                Model: {meta.modelLabel}
              </span>
            ) : null}

            {meta.citedCount !== null ? (
              <span className="mb-tabular rounded border border-[#BBF7D0] bg-[#F0FDF4] px-2 py-0.5 text-[11px] font-medium text-[#166534]">
                {meta.citedCount} cited fact keys
              </span>
            ) : null}

            {meta.violationCount !== null ? (
              <span className="inline-flex items-center gap-1 rounded border border-[#BBF7D0] bg-[#F0FDF4] px-2 py-0.5 text-[11px] font-medium text-[#166534]">
                <CheckCircle2 className="size-3" aria-hidden="true" />
                {meta.violationCount} safety violations
              </span>
            ) : null}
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

        {/* Readable Narrative */}
        <p className="rounded-md border border-[#C7D2FE]/60 bg-white/90 px-3.5 py-3 text-sm leading-6 text-[#0F172A]">
          {explanation.text}
        </p>

        {/* Optional Technical Evidence Disclosure */}
        {factEntries.length > 0 ? (
          <details className="rounded-md border border-[#C7D2FE]/70 bg-white/75 px-3 py-2 text-xs">
            <summary className="cursor-pointer font-medium text-[#3730A3] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]">
              Inspect verified fact bundle &amp; provider metadata (
              {factEntries.length} fields)
            </summary>
            <dl className="mt-2.5 grid gap-2 sm:grid-cols-2">
              {factEntries.map(([k, v]) => {
                const formatted = formatExplanationFact(v);
                return (
                  <div
                    key={k}
                    className="rounded border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5"
                  >
                    <dt className="mb-mono text-[10px] font-semibold uppercase tracking-[0.04em] text-[#475569]">
                      {k}
                    </dt>
                    <dd className="mb-mono mt-0.5 max-h-28 overflow-auto break-words text-[11px] text-[#0F172A]">
                      {formatted}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </details>
        ) : null}
      </div>
    </AiAdvisoryCard>
  );
}
