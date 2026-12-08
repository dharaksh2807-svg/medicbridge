"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import {
  ShellSyncBridge,
  type ShellBridgeState,
} from "@/components/facilities/shell-sync-bridge";
import { Button } from "@/components/shared/button";
import { ErrorBanner, ErrorState } from "@/components/shared/error-state";
import { PageContainer } from "@/components/shared/page-container";
import { KpiRowSkeleton, TableSkeleton } from "@/components/shared/skeletons";
import type { ShellFacilitySummary } from "@/components/shared/types";
import {
  fetchProcurementDetail,
  ProcurementApiError,
} from "./api-client";
import { ProcurementCalculationInspector } from "./procurement-calculation-inspector";
import { PurchaseOrderDetailPanel } from "./purchase-order-detail-panel";
import type {
  ProcurementActorScope,
  ProcurementDetailResolution,
} from "./types";

export interface ProcurementDetailClientProps {
  id: string;
  actorScope: ProcurementActorScope;
  facilities: ShellFacilitySummary[];
  initialDetail?: ProcurementDetailResolution;
  preferredKind?: "recommendation" | "po";
  allowPreviewFallback?: boolean;
}

export function ProcurementDetailClient({
  id,
  actorScope,
  initialDetail,
  preferredKind,
  allowPreviewFallback = false,
}: ProcurementDetailClientProps) {
  const [shellFacilityId, setShellFacilityId] = React.useState<string | null>(
    null,
  );
  const [refreshTick, setRefreshTick] = React.useState(0);
  const requestKey = `${id}:${refreshTick}`;

  const [detailState, setDetailState] = React.useState<{
    key: string;
    detail: ProcurementDetailResolution | null;
    error: {
      kind: "error" | "forbidden" | "not_found";
      code: string;
      message: string;
      requestId?: string;
    } | null;
  }>(() => ({
    key: initialDetail ? requestKey : "__initial__",
    detail: initialDetail ?? null,
    error: null,
  }));

  const loading = !initialDetail && detailState.key !== requestKey;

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
    if (initialDetail) return;
    let cancelled = false;

    fetchProcurementDetail({
      id,
      scope: actorScope,
      preferredKind,
      allowPreviewFallback,
    })
      .then((res) => {
        if (cancelled) return;
        setDetailState({ key: requestKey, detail: res, error: null });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (error instanceof ProcurementApiError) {
          setDetailState({
            key: requestKey,
            detail: null,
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
          });
        } else {
          setDetailState({
            key: requestKey,
            detail: null,
            error: {
              kind: "error",
              code: "INTERNAL_ERROR",
              message: "Unable to load procurement detail.",
            },
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [actorScope, allowPreviewFallback, id, initialDetail, preferredKind, requestKey]);

  const reloadDetail = React.useCallback(() => {
    setRefreshTick((t) => t + 1);
  }, []);

  const breadcrumbLabel =
    detailState.detail?.purchaseOrder?.code ??
    detailState.detail?.recommendation?.code ??
    id.slice(0, 8);

  return (
    <PageContainer
      title={
        detailState.detail?.kind === "purchase_order" &&
        detailState.detail.purchaseOrder
          ? `Purchase Order ${detailState.detail.purchaseOrder.code}`
          : detailState.detail?.kind === "recommendation" &&
              detailState.detail.recommendation
            ? `Replenishment ${detailState.detail.recommendation.code}`
            : "Procurement Detail"
      }
      description={
        detailState.detail?.kind === "purchase_order"
          ? "Live purchase order tracking, separation-of-duties approval, receipt commitment, and inbound supply status."
          : "Full deterministic replenishment calculation inspection, supplier selection, and purchase request submission."
      }
      provenance={
        detailState.detail?.dataSource === "mock_preview"
          ? "SIMULATED"
          : detailState.detail?.kind === "purchase_order"
            ? "VERIFIED"
            : "ESTIMATED"
      }
      banner={
        detailState.detail?.dataSource === "mock_preview" ? (
          <ErrorBanner
            tone="caution"
            title="Procurement Recommendation Preview Active"
            message={
              detailState.detail.endpointStatusNote ??
              "Displaying static ProcurementRecommendationDTO preview while backend recommendation APIs await Phase 4 integration."
            }
          />
        ) : undefined
      }
    >
      <ShellSyncBridge
        breadcrumbKey={`/procurement/${id}`}
        breadcrumbLabel={breadcrumbLabel}
        onSync={handleShellSync}
      />

      {loading && !detailState.detail && !detailState.error ? (
        <div className="space-y-4">
          <KpiRowSkeleton count={4} />
          <TableSkeleton rows={4} columns={6} />
        </div>
      ) : detailState.error ? (
        <ErrorState
          kind={detailState.error.kind}
          code={detailState.error.code}
          message={detailState.error.message}
          requestId={detailState.error.requestId}
          onRetry={detailState.error.kind === "error" ? reloadDetail : undefined}
          backHref={withShellParams("/procurement")}
          backLabel="Return to Procurement Centre"
        />
      ) : detailState.detail?.kind === "purchase_order" &&
        detailState.detail.purchaseOrder ? (
        <PurchaseOrderDetailPanel
          view={detailState.detail.purchaseOrder}
          relatedStockContext={detailState.detail.relatedStockContext}
          scope={actorScope}
          withShellParams={withShellParams}
          onUpdated={() => reloadDetail()}
        />
      ) : detailState.detail?.kind === "recommendation" &&
        detailState.detail.recommendation ? (
        <div className="space-y-4">
          <div>
            <Button variant="outline" size="sm" asChild>
              <Link href={withShellParams("/procurement")}>
                <ArrowLeft className="size-3.5" aria-hidden="true" />
                <span>Back to Procurement Centre</span>
              </Link>
            </Button>
          </div>
          <ProcurementCalculationInspector
            key={detailState.detail.recommendation.id}
            record={detailState.detail.recommendation}
            scope={actorScope}
            variant="full"
            withShellParams={withShellParams}
          />
        </div>
      ) : null}
    </PageContainer>
  );
}
