"use client";
import { buildScopedRedistributionDetailFallback } from "./mock-redistribution-fixtures";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { ShellSyncBridge, type ShellBridgeState } from "@/components/facilities/shell-sync-bridge";
import { Button } from "@/components/shared/button";
import { ErrorBanner, ErrorState } from "@/components/shared/error-state";
import { PageContainer } from "@/components/shared/page-container";
import { KpiRowSkeleton, TableSkeleton } from "@/components/shared/skeletons";
import type { ShellFacilitySummary } from "@/components/shared/types";
import {
  fetchRedistributionRecommendationDetail,
  RedistributionApiError,
} from "./api-client";
import { RecommendationInspector } from "./recommendation-inspector";
import type {
  RedistributionActorScope,
  RedistributionDetailPayload,
  RedistributionRecommendationRecord,
} from "./types";

export interface RedistributionDetailClientProps {
  previewFixtures?: boolean;
  recommendationId: string;
  actorScope: RedistributionActorScope;
  facilities: ShellFacilitySummary[];
  initialDonorId?: string | null;
  initialPayload?: RedistributionDetailPayload;
}

export function RedistributionDetailClient({
  recommendationId,
  previewFixtures = false,
  actorScope,
  initialDonorId = null,
  initialPayload,
}: RedistributionDetailClientProps) {
  const [shellFacilityId, setShellFacilityId] = React.useState<string | null>(
    null,
  );

  const [refreshTick, setRefreshTick] = React.useState(0);
  const requestKey = `${recommendationId}:${refreshTick}`;

  const [detailState, setDetailState] = React.useState<{
    key: string;
    payload: RedistributionDetailPayload | null;
    error: {
      kind: "error" | "forbidden" | "not_found";
      code: string;
      message: string;
      requestId?: string;
    } | null;
  }>(() => ({
    key: initialPayload ? requestKey : "__initial__",
    payload: initialPayload ?? null,
    error: previewFixtures && buildScopedRedistributionDetailFallback(recommendationId, actorScope).outcome === "forbidden" ? { kind: "forbidden", code: "FORBIDDEN", message: "Facility access denied." } : null,
  }));

  const payload = detailState.payload;
  const loading = !initialPayload && detailState.key !== requestKey;
  const errorState = detailState.error;

  const handleShellSync = React.useCallback((shell: ShellBridgeState) => {
    setShellFacilityId(shell.activeFacilityId);
  }, []);

  const withShellParams = React.useCallback(
    (href: string) => {
      if (!shellFacilityId) return href;
      const [path, query] = href.split("?");
      const qs = new URLSearchParams(query ?? "");
      if (!qs.has("facilityId")) qs.set("facilityId", shellFacilityId);
      return `${path}?${qs.toString()}`;
    },
    [shellFacilityId],
  );

  React.useEffect(() => {
    if (initialPayload) return;
    let cancelled = false;

    fetchRedistributionRecommendationDetail({
      previewFixtures,
      id: recommendationId,
      scope: actorScope,
    })
      .then((res) => {
        if (cancelled) return;
        setDetailState((prev) => {
          const preserved =
            prev.payload &&
            prev.payload.record.recommendation.id ===
              res.record.recommendation.id &&
            prev.payload.record.status !== "OPEN" &&
            res.dataSource === "mock_preview"
              ? { ...res, record: prev.payload.record }
              : res;
          return { key: requestKey, payload: preserved, error: null };
        });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (error instanceof RedistributionApiError) {
          setDetailState((prev) => ({
            ...prev,
            key: requestKey,
            error: {
              kind:
                error.status === 403
                  ? "forbidden"
                  : error.status === 404
                    ? "not_found"
                    : "error",
              code: error.code,
              message: error.message,
              requestId: error.requestId,
            },
          }));
        } else {
          setDetailState((prev) => ({
            ...prev,
            key: requestKey,
            error: {
              kind: "error",
              code: "INTERNAL_ERROR",
              message: "Unable to load recommendation detail.",
            },
          }));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [actorScope, initialPayload, previewFixtures, recommendationId, requestKey]);

  const reloadDetail = React.useCallback(() => {
    setDetailState((prev) => ({ ...prev, error: null }));
    setRefreshTick((t) => t + 1);
  }, []);

  function handleRecordUpdated(nextRecord: RedistributionRecommendationRecord) {
    setDetailState((prev) =>
      prev.payload
        ? { ...prev, payload: { ...prev.payload, record: nextRecord } }
        : prev,
    );
  }

  return (
    <PageContainer
      title={
        payload
          ? `Recommendation ${payload.record.code}`
          : "Recommendation Inspection"
      }
      description="Detailed candidate donor comparison, batch expiry eligibility, logistics margins, explanation narrative, and approval submission."
      provenance={
        payload?.dataSource === "api" ? "ESTIMATED" : "SIMULATED"
      }
      banner={
        payload?.dataSource === "mock_preview" ? (
          <ErrorBanner
            tone="caution"
            title="Mock Recommendation Preview Active (Tasks 3A–3D Parallel Integration)"
            message={
              payload.endpointStatusNote ??
              "Displaying typed synthetic RecommendationDTO fixture while backend recommendation detail APIs are developed."
            }
          />
        ) : undefined
      }
    >
      <ShellSyncBridge
        breadcrumbKey={`/redistribution/${recommendationId}`}
        breadcrumbLabel={payload?.record.code ?? recommendationId.slice(0, 8)}
        onSync={handleShellSync}
      />

      {loading && !payload && !errorState ? (
        <div className="space-y-4">
          <KpiRowSkeleton count={4} />
          <TableSkeleton rows={4} columns={6} />
        </div>
      ) : errorState ? (
        <ErrorState
          kind={errorState.kind}
          code={errorState.code}
          message={errorState.message}
          requestId={errorState.requestId}
          onRetry={errorState.kind === "error" ? reloadDetail : undefined}
          backHref={withShellParams("/redistribution")}
          backLabel="Return to Redistribution Centre"
        />
      ) : payload ? (
        <RecommendationInspector
          key={payload.record.recommendation.id}
          record={payload.record}
          scope={actorScope}
          variant="full"
          initialDonorId={initialDonorId}
          withShellParams={withShellParams}
          onRecordUpdated={handleRecordUpdated}
        />
      ) : (
        <div className="p-6">
          <Button variant="outline" size="sm" asChild>
            <Link href="/redistribution">
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              Back to Redistribution Centre
            </Link>
          </Button>
        </div>
      )}
    </PageContainer>
  );
}
