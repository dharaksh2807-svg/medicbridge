"use client";
import * as React from "react";
import { Sparkles } from "lucide-react";
import { AiAdvisoryCard } from "@/components/shared/card";
import { Button } from "@/components/shared/button";
import { ErrorBanner } from "@/components/shared/error-state";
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
              const formatted = formatExplanationFact(v);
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
  );
}
