"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import {
  AlertTriangle,
  Compass,
  Filter,
  FlaskConical,
  Layers,
  List,
  Map as MapIcon,
  Radio,
  RotateCcw,
  Search,
  Snowflake,
  X,
} from "lucide-react";
import { useShell } from "@/components/navigation/shell-context";
import { Button } from "@/components/shared/button";
import { ErrorBanner, ErrorState } from "@/components/shared/error-state";
import { MapSkeleton } from "@/components/shared/skeletons";
import {
  ProvenanceBadge,
  StatusBadge,
} from "@/components/shared/status-badge";
import type { UrgencyTier } from "@/components/shared/types";
import { cn } from "@/components/shared/utils";
import type { FacilityDTO } from "@/contracts/dto";
import {
  applyAdapterPreviewMode,
  evaluateCorridorRoute,
  fetchLogisticsNetworkSnapshot,
  LogisticsApiError,
} from "./api-client";
import type { LeafletGlobal } from "./leaflet-types";
import {
  MapEntityInspectorDrawer,
  TransferRecommendationDialog,
} from "./map-inspector-drawer";
import { buildProfileVariantForCandidate } from "./helpers";
import {
  buildScopedLogisticsNetworkFallback,
} from "./mock-logistics-data";
import { NetworkListView } from "./network-list-view";
import type {
  AdapterPreviewMode,
  InspectorTab,
  LogisticsMapActorScope,
  LogisticsMapFilters,
  LogisticsNetworkPayload,
  LogisticsViewMode,
  MapFacilityNode,
  MapLayerVisibility,
  NetworkViewportScope,
  RouteGeometryCorridor,
} from "./types";

const DynamicInteractiveLeafletMap = dynamic(
  () =>
    import("./interactive-leaflet-map").then((mod) => mod.InteractiveLeafletMap),
  {
    ssr: false,
    loading: () => (
      <MapSkeleton className="h-full min-h-[540px] w-full rounded-lg" />
    ),
  },
);

const subscribeViewportResize = (onStoreChange: () => void) => {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("resize", onStoreChange);
  return () => window.removeEventListener("resize", onStoreChange);
};
const getIsNarrowViewportSnapshot = () =>
  typeof window !== "undefined" && window.innerWidth < 768;
const getIsNarrowViewportServerSnapshot = () => false;

export function filterMapFacilities(
  facilities: MapFacilityNode[],
  filters: LogisticsMapFilters,
  globalFacilityId: string | null,
): MapFacilityNode[] {
  const query = filters.searchQuery.trim().toLowerCase();

  return facilities.filter((node) => {
    if (globalFacilityId && node.facility.id !== globalFacilityId) {
      return false;
    }

    if (filters.coldChainOnly && !node.hasColdChain) {
      return false;
    }

    if (filters.severity !== "ALL") {
      if (node.worstSeverity !== filters.severity) {
        return false;
      }
    }

    if (query) {
      const matches =
        node.facility.code.toLowerCase().includes(query) ||
        node.facility.name.toLowerCase().includes(query) ||
        node.region.toLowerCase().includes(query) ||
        node.facility.type.toLowerCase().includes(query);
      if (!matches) return false;
    }

    return true;
  });
}

export interface LogisticsMapWorkspaceProps {
  initialFacilities?: FacilityDTO[];
  previewFixtures?: boolean;
  actorScope: LogisticsMapActorScope;
  initialQueryFacilityId?: string | null;
  initialRecipientFacilityId?: string | null;
  initialMedicineId?: string | null;
  initialDonorFacilityId?: string | null;
  initialViewMode?: LogisticsViewMode;
  /** Optional runtime/loader overrides for unit testing Leaflet canvas directly. */
  testLeafletRuntime?: LeafletGlobal;
  customLeafletLoader?: () => Promise<LeafletGlobal>;
}

export function LogisticsMapWorkspace({
  initialFacilities,
  previewFixtures = false,
  actorScope,
  initialQueryFacilityId = null,
  initialRecipientFacilityId = null,
  initialMedicineId = null,
  initialDonorFacilityId = null,
  initialViewMode = "map",
  testLeafletRuntime,
  customLeafletLoader,
}: LogisticsMapWorkspaceProps) {
  const { activeFacilityId, withShellParams } = useShell();

  const [payload, setPayload] = React.useState<LogisticsNetworkPayload>(() =>
    previewFixtures ? buildScopedLogisticsNetworkFallback({ scope: actorScope, liveFacilities: initialFacilities }) : {
      asOf: actorScope.scenarioAsOf, currency: "INR", facilities: [], shortages: [], corridors: [], activeTransfers: [], transportProfiles: [], routingHealth: "UNAVAILABLE", dataSource: "api", endpointStatusNote: "Loading database-backed logistics.",
    },
  );
  const [loading, setLoading] = React.useState<boolean>(() => !previewFixtures);
  const [apiError, setApiError] = React.useState<LogisticsApiError | null>(null);
  const [probeError, setProbeError] = React.useState<string | null>(null);
  const [tileFallbackActive, setTileFallbackActive] = React.useState(false);

  const [viewMode, setViewMode] = React.useState<LogisticsViewMode>(initialViewMode);
  const [viewportScope, setViewportScope] = React.useState<NetworkViewportScope>("metro");
  const [adapterPreview, setAdapterPreview] =
    React.useState<AdapterPreviewMode>("SIMULATED_FALLBACK");

  const [layerPanelOverride, setLayerPanelOverride] = React.useState<
    boolean | null
  >(null);
  const [legendOpen, setLegendOpen] = React.useState(false);

  const isNarrowViewport = React.useSyncExternalStore(
    subscribeViewportResize,
    getIsNarrowViewportSnapshot,
    getIsNarrowViewportServerSnapshot,
  );
  const effectiveLayerPanelOpen = layerPanelOverride ?? !isNarrowViewport;

  const [layers, setLayers] = React.useState<MapLayerVisibility>({
    facilities: true,
    shortageRecipients: true,
    donorFacilities: true,
    selectedAndAlternativeRoutes: true,
    activeTransfers: true,
    straightLineReference: false,
  });

  const [filters, setFilters] = React.useState<LogisticsMapFilters>({
    severity: "ALL",
    coldChainOnly: false,
    feasibleDonorsOnly: false,
    searchQuery: "",
  });

  const initialShortage = React.useMemo(() => {
    if (initialRecipientFacilityId && initialMedicineId) {
      const exact = payload.shortages.find(
        (s) =>
          s.recommendation.recipientFacilityId === initialRecipientFacilityId &&
          s.medicine.id === initialMedicineId,
      );
      if (exact) return exact;
    }
    if (initialRecipientFacilityId) {
      const byRecipient = payload.shortages.find(
        (s) => s.recommendation.recipientFacilityId === initialRecipientFacilityId,
      );
      if (byRecipient) return byRecipient;
    }
    if (initialQueryFacilityId) {
      const byQuery = payload.shortages.find(
        (s) => s.recommendation.recipientFacilityId === initialQueryFacilityId,
      );
      if (byQuery) return byQuery;
    }
    return payload.shortages[0] ?? null;
  }, [
    initialMedicineId,
    initialQueryFacilityId,
    initialRecipientFacilityId,
    payload.shortages,
  ]);

  const [selectedShortageId, setSelectedShortageId] = React.useState<string | null>(
    () => initialShortage?.recommendation.id ?? null,
  );

  const [selectedDonorFacilityId, setSelectedDonorFacilityId] = React.useState<
    string | null
  >(() => {
    if (initialDonorFacilityId && initialShortage) {
      const match = initialShortage.candidates.find(
        (c) => c.candidate.donorFacility.id === initialDonorFacilityId,
      );
      if (match) return match.candidate.donorFacility.id;
    }
    return (
      initialShortage?.candidates.find((c) => c.candidate.feasible)?.candidate
        .donorFacility.id ??
      initialShortage?.candidates[0]?.candidate.donorFacility.id ??
      null
    );
  });

  const [selectedFacilityId, setSelectedFacilityId] = React.useState<string | null>(
    () =>
      initialQueryFacilityId ??
      initialRecipientFacilityId ??
      initialShortage?.recommendation.recipientFacilityId ??
      payload.facilities[0]?.facility.id ??
      null,
  );

  const [inspectorTab, setInspectorTab] = React.useState<InspectorTab>(() =>
    initialQueryFacilityId ? "facility" : "donors",
  );

  const [selectedTransportProfileKey, setSelectedTransportProfileKey] =
    React.useState<string>(
      () =>
        initialShortage?.candidates.find((c) => c.candidate.feasible)
          ?.transportProfileKey ?? "ambient-van",
    );

  const [recommendationDialogOpen, setRecommendationDialogOpen] =
    React.useState(false);

  const [adHocOriginId, setAdHocOriginId] = React.useState<string>("");
  const [adHocDestId, setAdHocDestId] = React.useState<string>("");
  const [adHocCorridor, setAdHocCorridor] =
    React.useState<RouteGeometryCorridor | null>(null);

  const pickInitialShortage = React.useCallback(
    (source: LogisticsNetworkPayload) => {
      if (initialRecipientFacilityId && initialMedicineId) {
        const exact = source.shortages.find(
          (s) =>
            s.recommendation.recipientFacilityId === initialRecipientFacilityId &&
            s.medicine.id === initialMedicineId,
        );
        if (exact) return exact;
      }
      if (initialRecipientFacilityId) {
        const byRecipient = source.shortages.find(
          (s) => s.recommendation.recipientFacilityId === initialRecipientFacilityId,
        );
        if (byRecipient) return byRecipient;
      }
      if (initialQueryFacilityId) {
        const byQuery = source.shortages.find(
          (s) => s.recommendation.recipientFacilityId === initialQueryFacilityId,
        );
        if (byQuery) return byQuery;
      }
      return source.shortages[0] ?? null;
    },
    [initialRecipientFacilityId, initialMedicineId, initialQueryFacilityId],
  );

  const syncSelectionForPayload = React.useCallback(
    (next: LogisticsNetworkPayload) => {
      const targetShortage = pickInitialShortage(next);
      setSelectedShortageId((prev) =>
        prev && next.shortages.some((s) => s.recommendation.id === prev)
          ? prev
          : (targetShortage?.recommendation.id ?? null),
      );
      const targetDonor =
        (initialDonorFacilityId &&
          targetShortage?.candidates.find(
            (c) => c.candidate.donorFacility.id === initialDonorFacilityId,
          )) ||
        targetShortage?.candidates.find((c) => c.candidate.feasible) ||
        targetShortage?.candidates[0] ||
        null;
      setSelectedDonorFacilityId((prev) =>
        prev &&
        targetShortage?.candidates.some(
          (c) => c.candidate.donorFacility.id === prev,
        )
          ? prev
          : (targetDonor?.candidate.donorFacility.id ?? null),
      );
      if (targetDonor?.transportProfileKey) {
        setSelectedTransportProfileKey(targetDonor.transportProfileKey);
      }
      setSelectedFacilityId((prev) =>
        prev && next.facilities.some((f) => f.facility.id === prev)
          ? prev
          : (initialQueryFacilityId ??
              initialRecipientFacilityId ??
              targetShortage?.recommendation.recipientFacilityId ??
              next.facilities[0]?.facility.id ??
              null),
      );
    },
    [
      initialDonorFacilityId,
      initialQueryFacilityId,
      initialRecipientFacilityId,
      pickInitialShortage,
    ],
  );

  // Sync live DB-backed snapshot on mount and refresh without dropping URL deep-link targets.
  const refreshNetwork = React.useCallback(async () => {
    try {
      setLoading(true);
      setApiError(null);
      setProbeError(null);
      const next = await fetchLogisticsNetworkSnapshot({
        previewFixtures,
        scope: actorScope,
        liveFacilities: initialFacilities,
      });
      setPayload(next);
      syncSelectionForPayload(next);
    } catch (err) {
      setApiError(err instanceof LogisticsApiError ? err : new LogisticsApiError(503, "NETWORK_UNAVAILABLE", "Logistics service is unavailable."));
    } finally {
      setLoading(false);
    }
  }, [actorScope, initialFacilities, previewFixtures, syncSelectionForPayload]);

  React.useEffect(() => {
    let active = true;
    fetchLogisticsNetworkSnapshot({
      previewFixtures,
      scope: actorScope,
      liveFacilities: initialFacilities,
    })
      .then((next) => {
        if (!active) return;
        setApiError(null);
        setProbeError(null);
        setPayload(next);
        syncSelectionForPayload(next);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setApiError(err instanceof LogisticsApiError ? err : new LogisticsApiError(503, "NETWORK_UNAVAILABLE", "Logistics service is unavailable."));
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [actorScope, initialFacilities, previewFixtures, syncSelectionForPayload]);

  // Apply optional adapter-preview transform for provider/simulated/unavailable QA inspection
  const shortagesWithPreview = React.useMemo(
    () =>
      payload.shortages.map((item) => {
        const previewed = payload.dataSource === "api" ? item : applyAdapterPreviewMode(item, adapterPreview);
        if (!filters.feasibleDonorsOnly) return previewed;
        return {
          ...previewed,
          candidates: previewed.candidates.filter((c) => c.candidate.feasible),
        };
      }),
    [payload.shortages, payload.dataSource, adapterPreview, filters.feasibleDonorsOnly],
  );

  const selectedShortage = React.useMemo(
    () =>
      shortagesWithPreview.find(
        (s) => s.recommendation.id === selectedShortageId,
      ) ??
      shortagesWithPreview[0] ??
      null,
    [shortagesWithPreview, selectedShortageId],
  );

  const selectedDonorBase = React.useMemo(() => {
    if (!selectedShortage) return null;
    return (
      selectedShortage.candidates.find(
        (c) => c.candidate.donorFacility.id === selectedDonorFacilityId,
      ) ??
      selectedShortage.candidates.find((c) => c.candidate.feasible) ??
      selectedShortage.candidates[0] ??
      null
    );
  }, [selectedShortage, selectedDonorFacilityId]);

  const effectiveSelectedDonor = React.useMemo(() => {
    if (!selectedShortage || !selectedDonorBase) return null;
    if (
      selectedTransportProfileKey === selectedDonorBase.transportProfileKey
    ) {
      return selectedDonorBase;
    }
    const profile = payload.transportProfiles.find(
      (p) => p.key === selectedTransportProfileKey,
    );
    if (!profile || payload.dataSource === "api") return selectedDonorBase;
    return buildProfileVariantForCandidate({
      shortage: selectedShortage,
      donorCandidate: selectedDonorBase,
      profile,
    });
  }, [
    selectedShortage,
    selectedDonorBase,
    selectedTransportProfileKey,
    payload.transportProfiles,
    payload.dataSource,
  ]);

  // Note: when global facility filter is active in header, keep donor/recipient pair visible if active
  const filteredFacilities = React.useMemo(
    () =>
      filterMapFacilities(
        payload.facilities,
        filters,
        activeFacilityId,
      ),
    [payload.facilities, filters, activeFacilityId],
  );

  const invalidCoordinateCount = React.useMemo(
    () => payload.facilities.filter((f) => !f.coordinatesValid).length,
    [payload.facilities],
  );

  const selectedFacility = React.useMemo(
    () =>
      payload.facilities.find((f) => f.facility.id === selectedFacilityId) ??
      filteredFacilities[0] ??
      null,
    [payload.facilities, filteredFacilities, selectedFacilityId],
  );

  const shortagesForSelectedFacility = React.useMemo(() => {
    if (!selectedFacility) return [];
    return shortagesWithPreview.filter(
      (s) =>
        s.recommendation.recipientFacilityId === selectedFacility.facility.id ||
        s.recipientCode === selectedFacility.facility.code,
    );
  }, [selectedFacility, shortagesWithPreview]);

  const activeTransfersForSelectedFacility = React.useMemo(() => {
    if (!selectedFacility) return [];
    return payload.activeTransfers.filter(
      (t) =>
        t.transfer.donorFacilityId === selectedFacility.facility.id ||
        t.transfer.recipientFacilityId === selectedFacility.facility.id,
    );
  }, [selectedFacility, payload.activeTransfers]);

  // Handlers
  const handleSelectFacility = React.useCallback((facilityId: string) => {
    setSelectedFacilityId(facilityId);
    setInspectorTab("facility");
  }, []);

  const handleSelectShortage = React.useCallback(
    (recommendationId: string) => {
      setSelectedShortageId(recommendationId);
      const match = shortagesWithPreview.find(
        (s) => s.recommendation.id === recommendationId,
      );
      if (match) {
        setSelectedFacilityId(match.recommendation.recipientFacilityId);
        const defaultDonor =
          match.candidates.find((c) => c.candidate.feasible) ??
          match.candidates[0] ??
          null;
        setSelectedDonorFacilityId(
          defaultDonor?.candidate.donorFacility.id ?? null,
        );
        if (defaultDonor) {
          setSelectedTransportProfileKey(defaultDonor.transportProfileKey);
        }
      }
      setInspectorTab("donors");
    },
    [shortagesWithPreview],
  );

  const handleSelectDonor = React.useCallback(
    (donorFacilityId: string) => {
      setSelectedDonorFacilityId(donorFacilityId);
      const match = selectedShortage?.candidates.find(
        (c) => c.candidate.donorFacility.id === donorFacilityId,
      );
      if (match) {
        setSelectedTransportProfileKey(match.transportProfileKey);
      }
      setInspectorTab("donors");
    },
    [selectedShortage],
  );

  const handleResetFilters = React.useCallback(() => {
    setFilters({
      severity: "ALL",
      coldChainOnly: false,
      feasibleDonorsOnly: false,
      searchQuery: "",
    });
    setLayers({
      facilities: true,
      shortageRecipients: true,
      donorFacilities: true,
      selectedAndAlternativeRoutes: true,
      activeTransfers: true,
      straightLineReference: false,
    });
  }, []);

  const handleProbeCorridor = React.useCallback(async () => {
    const origin = payload.facilities.find(
      (f) => f.facility.id === adHocOriginId,
    )?.facility;
    const dest = payload.facilities.find(
      (f) => f.facility.id === adHocDestId,
    )?.facility;
    if (!origin || !dest || origin.id === dest.id) return;

    try {
      setProbeError(null);
      const result = await evaluateCorridorRoute({ origin, destination: dest, previewFixtures });
      setAdHocCorridor(result);
    } catch (error) {
      if (error instanceof LogisticsApiError && (error.status === 401 || error.status === 403)) {
        setProbeError(error.message);
      } else {
        setProbeError(error instanceof Error ? error.message : "Route service is unavailable.");
      }
      return;
    }
    setSelectedFacilityId(origin.id);
    setInspectorTab("facility");
  }, [payload.facilities, adHocOriginId, adHocDestId, previewFixtures]);

  if (apiError) {
    return (
      <div className="mx-auto max-w-4xl p-6">
        <ErrorState
          kind={apiError.status === 403 ? "forbidden" : "error"}
          code={apiError.code}
          message={apiError.message}
          requestId={apiError.requestId}
          onRetry={() => void refreshNetwork()}
          backHref="/dashboard"
        />
      </div>
    );
  }

  const effectiveRoutingBadge =
    loading
      ? {
          tone: "neutral" as const,
          label: "Loading Network...",
        }
      : adapterPreview === "PROVIDER_UNAVAILABLE" ||
          payload.routingHealth === "UNAVAILABLE"
        ? {
            tone: "critical" as const,
            label: "Routing Provider Unavailable",
          }
        : adapterPreview === "MOCK_PROVIDER_COMPARISON" ||
            payload.routingHealth === "OSRM_LIVE"
          ? {
              tone: "healthy" as const,
              label:
                adapterPreview === "MOCK_PROVIDER_COMPARISON"
                  ? "Mock OSRM Contract Preview"
                  : "OSRM Provider Active",
            }
          : {
              tone: "surplus" as const,
              label: "Simulated Routing Fallback",
            };

  const metroFacilityCount = payload.facilities.filter((f) => f.isMetroCluster).length;
  const totalFacilityCount = payload.facilities.length;

  const hasFiltersActive =
    filters.severity !== "ALL" ||
    filters.coldChainOnly ||
    filters.feasibleDonorsOnly ||
    filters.searchQuery.trim().length > 0;

  return (
    <div
      data-testid="logistics-map-workspace"
      className="flex min-h-[calc(100vh-56px)] flex-col bg-[#F8FAFC]"
    >
      {/* Top Command Control Strip */}
      <div className="border-b border-[#E2E8F0] bg-white px-4 py-3 sm:px-6">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-semibold tracking-tight text-[#0F172A]">
                Logistics Network Map
              </h1>
              <ProvenanceBadge
                provenance={
                  payload.dataSource === "api" &&
                  (adapterPreview === "MOCK_PROVIDER_COMPARISON" ||
                    payload.routingHealth === "OSRM_LIVE")
                    ? "ESTIMATED"
                    : "SIMULATED"
                }
                compact
              />
              <StatusBadge
                tone={effectiveRoutingBadge.tone}
                label={effectiveRoutingBadge.label}
                icon={
                  effectiveRoutingBadge.tone === "healthy"
                    ? Radio
                    : effectiveRoutingBadge.tone === "critical"
                      ? AlertTriangle
                      : FlaskConical
                }
                dashed={effectiveRoutingBadge.tone === "surplus"}
                compact
              />
              <span className="mb-mono rounded bg-[#F1F5F9] px-2 py-0.5 text-[11px] text-[#475569]">
                As of {payload.asOf.slice(0, 10)} (IST)
              </span>
            </div>
            <p className="text-xs text-[#475569]">
              Interactive facility locations, shortage severity, donor corridors, and deterministic route/ETA/cost inspection.
            </p>
          </div>

          <div className="flex w-full min-w-0 flex-wrap items-center gap-2 lg:w-auto">
            {/* Shortage Recipient Selector */}
            <div className="flex w-full min-w-0 flex-wrap items-center gap-1.5 sm:w-auto">
              <label
                htmlFor="shortage-recipient-select"
                className="shrink-0 text-[11px] font-semibold text-[#475569]"
              >
                Shortage Need:
              </label>
              <select
                id="shortage-recipient-select"
                value={selectedShortage?.recommendation.id ?? ""}
                onChange={(e) => handleSelectShortage(e.target.value)}
                className="w-full min-w-0 max-w-full rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-medium text-[#0F172A] focus:border-[#0F766E] focus:outline-none sm:w-auto sm:max-w-[260px]"
              >
                {shortagesWithPreview.map((item) => (
                  <option
                    key={item.recommendation.id}
                    value={item.recommendation.id}
                  >
                    {item.recipientCode} · {item.medicine.canonicalCode} (
                    {item.recommendation.requiredQuantity} ·{" "}
                    {item.recommendation.priority})
                  </option>
                ))}
              </select>
            </div>

            {/* Route Provenance / Adapter Mode Preview */}
            <div className="flex w-full min-w-0 flex-wrap items-center gap-1.5 sm:w-auto">
              <label
                htmlFor="adapter-preview-select"
                className="shrink-0 text-[11px] font-semibold text-[#475569]"
              >
                Routing Source:
              </label>
              <select
                disabled={!previewFixtures}
                id="adapter-preview-select"
                value={adapterPreview}
                onChange={(e) =>
                  setAdapterPreview(e.target.value as AdapterPreviewMode)
                }
                className="w-full min-w-0 max-w-full rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] focus:border-[#0F766E] focus:outline-none sm:w-auto"
              >
                <option value="SIMULATED_FALLBACK">
                  {previewFixtures ? "Simulated Fixtures (Default)" : "Server routing provenance"}
                </option>
                <option value="MOCK_PROVIDER_COMPARISON">
                  Mock OSRM Contract Preview
                </option>
                <option value="PROVIDER_UNAVAILABLE">
                  Provider Unavailable Fallback
                </option>
              </select>
            </div>

            {/* Metro vs Full Network Bounds */}
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                setViewportScope((prev) =>
                  prev === "metro" ? "full" : "metro",
                )
              }
              title="Toggle between Metro cluster zoom and full network scope"
            >
              <Compass className="size-3.5" aria-hidden="true" />
              {viewportScope === "metro"
                ? `Metro Cluster (${metroFacilityCount})`
                : `Full Network (${totalFacilityCount})`}
            </Button>

            {/* Map / Accessible List View Toggle */}
            <div
              role="group"
              aria-label="Workspace view mode"
              className="inline-flex rounded-md border border-[#CBD5E1] bg-[#F8FAFC] p-0.5"
            >
              <button
                type="button"
                onClick={() => setViewMode("map")}
                aria-pressed={viewMode === "map"}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors",
                  viewMode === "map"
                    ? "bg-white text-[#0F766E] shadow-sm font-semibold"
                    : "text-[#475569] hover:text-[#0F172A]",
                )}
              >
                <MapIcon className="size-3.5" aria-hidden="true" />
                Map
              </button>
              <button
                type="button"
                onClick={() => setViewMode("list")}
                aria-pressed={viewMode === "list"}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors",
                  viewMode === "list"
                    ? "bg-white text-[#0F766E] shadow-sm font-semibold"
                    : "text-[#475569] hover:text-[#0F172A]",
                )}
              >
                <List className="size-3.5" aria-hidden="true" />
                List View
              </button>
            </div>
          </div>
        </div>

        {/* Status / Provenance / Degraded Fallback Banners */}
        <div className="mt-2.5 space-y-2">
          {loading ? (
            <ErrorBanner
              tone="caution"
              title="Synchronizing Logistics Snapshot"
              message={payload.endpointStatusNote ?? "Loading database-backed logistics."}
            />
          ) : null}

          {probeError ? (
            <ErrorBanner
              tone="warning"
              title="Corridor Route Probe Unavailable"
              message={probeError}
            />
          ) : null}

          {payload.dataSource === "simulated_fallback" ? (
            <ErrorBanner
              tone="caution"
              title="Parallel Backend Integration Pending (Tasks 3A–3D)"
              message={
                payload.endpointStatusNote ??
                "Displaying deterministic synthetic corridor fixtures. Road distances, ETAs, and costs are simulated until routing/redistribution APIs mount."
              }
            />
          ) : null}

          {adapterPreview === "PROVIDER_UNAVAILABLE" ? (
            <ErrorBanner
              tone="warning"
              title="Routing Provider Unavailable State"
              message="Road distance and travel ETA are marked UNAVAILABLE/UNKNOWN. Straight-line Haversine reference is shown strictly as geometric distance, never substituted as road distance."
            />
          ) : null}

          {invalidCoordinateCount > 0 ? (
            <ErrorBanner
              tone="warning"
              title="Incomplete Facility Coordinates"
              message={`${invalidCoordinateCount} facility record(s) lack valid latitude/longitude coordinates and are excluded from map pins (accessible in List View).`}
            />
          ) : null}
        </div>
      </div>

      {/* Main Split Map + Inspector Workspace */}
      {viewMode === "list" ? (
        <div className="flex-1 overflow-y-auto">
          <NetworkListView
            facilities={filteredFacilities}
            shortages={shortagesWithPreview}
            activeTransfers={payload.activeTransfers}
            selectedFacilityId={selectedFacility?.facility.id ?? null}
            selectedShortage={selectedShortage}
            selectedDonor={effectiveSelectedDonor}
            isLoading={loading}
            onSelectFacility={(id) => {
              handleSelectFacility(id);
              setViewMode("map");
            }}
            onSelectShortage={(id) => {
              handleSelectShortage(id);
            }}
            onSelectDonor={(id) => {
              handleSelectDonor(id);
            }}
            onSwitchToMapView={() => setViewMode("map")}
            onOpenRecommendation={() => setRecommendationDialogOpen(true)}
          />
        </div>
      ) : (
        <div className="flex flex-1 flex-col lg:flex-row">
          {/* Map Canvas Column */}
          <div className="relative flex-1 p-3 sm:p-4">
            {/* Top-Left Collapsible Layer & Filter Panel */}
            <div
              className={cn(
                "pointer-events-auto absolute left-4 z-[450] flex max-h-[54%] w-[216px] max-w-[calc(100%-2rem)] flex-col overflow-y-auto rounded-lg border border-[#E2E8F0] bg-white/95 shadow-[0_6px_20px_-4px_rgba(15,23,42,0.12)] backdrop-blur-sm sm:left-6 sm:w-[232px]",
                tileFallbackActive ? "top-14 sm:top-16" : "top-4 sm:top-6",
              )}
            >
              <div className="flex items-center justify-between border-b border-[#E2E8F0] px-3 py-2">
                <button
                  type="button"
                  onClick={() => setLayerPanelOverride(!effectiveLayerPanelOpen)}
                  className="flex items-center gap-1.5 text-xs font-semibold text-[#0F172A]"
                  aria-expanded={effectiveLayerPanelOpen}
                >
                  <Layers className="size-3.5 text-[#0F766E]" aria-hidden="true" />
                  <span>Layers & Filters</span>
                </button>
                <div className="flex items-center gap-1">
                  {hasFiltersActive ? (
                    <button
                      type="button"
                      onClick={handleResetFilters}
                      className="rounded px-1.5 py-0.5 text-[10px] font-semibold text-[#0F766E] hover:bg-[#F0FDFA]"
                    >
                      Reset
                    </button>
                  ) : null}
                  <button
                    type="button"
                    aria-label={
                      effectiveLayerPanelOpen
                        ? "Collapse layers panel"
                        : "Expand layers panel"
                    }
                    onClick={() => setLayerPanelOverride(!effectiveLayerPanelOpen)}
                    className="rounded p-0.5 text-[#64748B] hover:bg-[#F1F5F9]"
                  >
                    {effectiveLayerPanelOpen ? (
                      <X className="size-3.5" aria-hidden="true" />
                    ) : (
                      <Filter className="size-3.5" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {effectiveLayerPanelOpen ? (
                <div className="max-h-[420px] space-y-3 overflow-y-auto p-3 text-xs">
                  {/* Search facility */}
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute top-2 left-2.5 size-3.5 text-[#64748B]"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      aria-label="Filter facilities by code or name"
                      placeholder="Filter facility code/name..."
                      value={filters.searchQuery}
                      onChange={(e) =>
                        setFilters((prev) => ({
                          ...prev,
                          searchQuery: e.target.value,
                        }))
                      }
                      className="w-full rounded-md border border-[#CBD5E1] bg-white py-1.5 pr-2.5 pl-8 text-xs text-[#0F172A] placeholder:text-[#64748B] focus:border-[#0F766E] focus:outline-none"
                    />
                  </div>

                  {/* Layer checkboxes */}
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                      Map Overlays
                    </div>
                    {(
                      [
                        { key: "facilities", label: "All Healthcare Facilities" },
                        { key: "shortageRecipients", label: "Shortage Recipients" },
                        { key: "donorFacilities", label: "Donor Facilities" },
                        {
                          key: "selectedAndAlternativeRoutes",
                          label: "Selected & Alternative Routes",
                        },
                        { key: "activeTransfers", label: "Active Transfers" },
                        {
                          key: "straightLineReference",
                          label: "Haversine Straight-Line Ref",
                        },
                      ] as const
                    ).map((item) => (
                      <label
                        key={item.key}
                        className="flex cursor-pointer items-center justify-between gap-2 text-[#334155]"
                      >
                        <span>{item.label}</span>
                        <input
                          type="checkbox"
                          checked={layers[item.key]}
                          onChange={(e) =>
                            setLayers((prev) => ({
                              ...prev,
                              [item.key]: e.target.checked,
                            }))
                          }
                          className="size-3.5 rounded border-[#CBD5E1] accent-[#0F766E]"
                        />
                      </label>
                    ))}
                  </div>

                  {/* Severity & Cold-Chain filters */}
                  <div className="space-y-2 border-t border-[#E2E8F0] pt-2.5">
                    <div>
                      <label
                        htmlFor="map-severity-filter"
                        className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[#64748B]"
                      >
                        Shortage Severity
                      </label>
                      <select
                        id="map-severity-filter"
                        value={filters.severity}
                        onChange={(e) =>
                          setFilters((prev) => ({
                            ...prev,
                            severity: e.target.value as UrgencyTier | "ALL",
                          }))
                        }
                        className="w-full rounded-md border border-[#CBD5E1] bg-white px-2 py-1 text-xs text-[#0F172A]"
                      >
                        <option value="ALL">All Facilities & Severities</option>
                        <option value="CRITICAL_IMMINENT">
                          Critical / Imminent Only
                        </option>
                        <option value="HIGH">High Urgency Only</option>
                        <option value="MODERATE">Moderate Only</option>
                      </select>
                    </div>

                    <label className="flex cursor-pointer items-center justify-between gap-2 text-[#334155]">
                      <span className="inline-flex items-center gap-1">
                        <Snowflake
                          className="size-3.5 text-[#0284C7]"
                          aria-hidden="true"
                        />
                        Cold-Chain Capable Only
                      </span>
                      <input
                        type="checkbox"
                        checked={filters.coldChainOnly}
                        onChange={(e) =>
                          setFilters((prev) => ({
                            ...prev,
                            coldChainOnly: e.target.checked,
                          }))
                        }
                        className="size-3.5 rounded border-[#CBD5E1] accent-[#0F766E]"
                      />
                    </label>

                    <label className="flex cursor-pointer items-center justify-between gap-2 text-[#334155]">
                      <span>Eligible Donors Only</span>
                      <input
                        type="checkbox"
                        checked={filters.feasibleDonorsOnly}
                        onChange={(e) =>
                          setFilters((prev) => ({
                            ...prev,
                            feasibleDonorsOnly: e.target.checked,
                          }))
                        }
                        className="size-3.5 rounded border-[#CBD5E1] accent-[#0F766E]"
                      />
                    </label>
                  </div>

                  {/* Quick Point-to-Point Corridor Probe */}
                  <div className="space-y-1.5 border-t border-[#E2E8F0] pt-2.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                      Point-to-Point Route Probe
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <select
                        aria-label="Corridor origin facility"
                        value={adHocOriginId}
                        onChange={(e) => setAdHocOriginId(e.target.value)}
                        className="rounded border border-[#CBD5E1] bg-white px-1.5 py-1 text-[11px]"
                      >
                        <option value="">Origin...</option>
                        {payload.facilities.map((f) => (
                          <option key={f.facility.id} value={f.facility.id}>
                            {f.facility.code}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label="Corridor destination facility"
                        value={adHocDestId}
                        onChange={(e) => setAdHocDestId(e.target.value)}
                        className="rounded border border-[#CBD5E1] bg-white px-1.5 py-1 text-[11px]"
                      >
                        <option value="">Dest...</option>
                        {payload.facilities.map((f) => (
                          <option key={f.facility.id} value={f.facility.id}>
                            {f.facility.code}
                          </option>
                        ))}
                      </select>
                    </div>
                    <Button
                      variant="outline"
                      size="xs"
                      className="w-full"
                      disabled={
                        !adHocOriginId ||
                        !adHocDestId ||
                        adHocOriginId === adHocDestId
                      }
                      onClick={() => void handleProbeCorridor()}
                    >
                      Check Corridor Distance
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>

            {/* Bottom-Left Floating Map Legend */}
            <div
              className={cn(
                "pointer-events-auto absolute left-4 z-[450] max-w-[calc(100%-2rem)] rounded-lg border border-[#E2E8F0] bg-white/95 shadow-sm backdrop-blur-sm sm:left-6 sm:max-w-[320px]",
                tileFallbackActive ? "bottom-16 sm:bottom-16" : "bottom-4 sm:bottom-6",
              )}
            >
              <button
                type="button"
                onClick={() => setLegendOpen((o) => !o)}
                className="flex w-full items-center justify-between gap-3 px-3 py-1.5 text-[11px] font-semibold text-[#0F172A]"
                aria-expanded={legendOpen}
              >
                <span>Map Legend & Provenance</span>
                <span className="text-[#64748B]">
                  {legendOpen ? "Hide" : "Show"}
                </span>
              </button>
              {legendOpen ? (
                <div className="space-y-2 border-t border-[#E2E8F0] px-3 py-2 text-[11px] text-[#334155]">
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                    <span className="flex items-center gap-1.5">
                      <span className="size-2.5 rounded-full border-2 border-[#DC2626] bg-[#FEF2F2]" />
                      Critical / Recipient
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="size-2.5 rounded-full border-2 border-[#2563EB] bg-[#EFF6FF]" />
                      Selected Donor
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="size-2.5 rounded-full border-2 border-[#0284C7] bg-[#F0F9FF]" />
                      Eligible Donor / Surplus
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="size-2.5 rounded-sm border-2 border-[#64748B] bg-[#F1F5F9]" />
                      Ineligible / Clinic
                    </span>
                  </div>
                  <div className="space-y-1 border-t border-[#E2E8F0] pt-1.5">
                    <div className="flex items-center gap-2">
                      <span className="inline-block h-0.5 w-6 bg-[#2563EB]" />
                      <span>Routing Provider (OSRM / Cache)</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="inline-block h-0.5 w-6 border-t-2 border-dashed border-[#4F46E5]" />
                      <span>Simulated Route Fallback</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="inline-block h-0.5 w-6 border-t-2 border-dashed border-[#DC2626]" />
                      <span>Deadline Breach / Infeasible</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="inline-block h-0.5 w-6 border-t-2 border-dotted border-[#0D9488]" />
                      <span>Active Pipeline Transfer</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="inline-block h-0.5 w-6 border-t-2 border-dotted border-[#64748B]" />
                      <span>Haversine Ref (not road)</span>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>

            {/* Empty Filter Notice */}
            {!loading && filteredFacilities.length === 0 ? (
              <div
                role="status"
                aria-live="polite"
                className="pointer-events-auto absolute top-6 right-6 z-[450] flex items-center gap-2 rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#334155] shadow-sm"
              >
                <span>No facilities match active filters.</span>
                <Button variant="outline" size="xs" onClick={handleResetFilters}>
                  <RotateCcw className="size-3" aria-hidden="true" />
                  Reset
                </Button>
              </div>
            ) : null}

            {/* Interactive Map (Leaflet with automatic schematic fallback) */}
            <div className="h-full min-h-[560px]">
              {testLeafletRuntime || customLeafletLoader ? (
                <div className="h-full min-h-[560px]">
                  {/* Direct synchronous render hook when test runtime/loader is injected */}
                  <DynamicInteractiveLeafletMap
                    facilities={filteredFacilities}
                    selectedFacilityId={selectedFacility?.facility.id ?? null}
                    selectedShortage={selectedShortage}
                    selectedDonor={effectiveSelectedDonor}
                    activeTransfers={payload.activeTransfers}
                    layers={layers}
                    viewportScope={viewportScope}
                    onSelectFacility={handleSelectFacility}
                    onSelectDonor={handleSelectDonor}
                    onSwitchToFullNetwork={() => setViewportScope("full")}
                    onTileFallbackChange={setTileFallbackActive}
                    testRuntime={testLeafletRuntime}
                    customLoader={customLeafletLoader}
                  />
                </div>
              ) : (
                <DynamicInteractiveLeafletMap
                  facilities={filteredFacilities}
                  selectedFacilityId={selectedFacility?.facility.id ?? null}
                  selectedShortage={selectedShortage}
                  selectedDonor={effectiveSelectedDonor}
                  activeTransfers={payload.activeTransfers}
                  layers={layers}
                  viewportScope={viewportScope}
                  onSelectFacility={handleSelectFacility}
                  onSelectDonor={handleSelectDonor}
                  onSwitchToFullNetwork={() => setViewportScope("full")}
                  onTileFallbackChange={setTileFallbackActive}
                />
              )}
            </div>

            {tileFallbackActive ? (
              <p className="mt-1.5 text-[11px] text-[#9A3412]">
                Map tiles could not be retrieved from tile servers; schematic grid overlay remains active.
              </p>
            ) : null}
          </div>

          {/* Right Docked Inspector Drawer */}
          <MapEntityInspectorDrawer
            activeTab={inspectorTab}
            onTabChange={setInspectorTab}
            selectedFacility={selectedFacility}
            shortagesForFacility={shortagesForSelectedFacility}
            allShortages={shortagesWithPreview}
            selectedShortage={selectedShortage}
            selectedDonor={effectiveSelectedDonor}
            selectedTransportProfileKey={selectedTransportProfileKey}
            transportProfiles={payload.transportProfiles}
            activeTransfersForFacility={activeTransfersForSelectedFacility}
            adHocCorridor={adHocCorridor}
            scope={actorScope}
            withShellParams={withShellParams}
            onSelectShortage={handleSelectShortage}
            onSelectDonor={handleSelectDonor}
            onChangeTransportProfile={setSelectedTransportProfileKey}
            onOpenRecommendation={() => setRecommendationDialogOpen(true)}
          />
        </div>
      )}

      {/* Transfer Recommendation Summary Modal */}
      {recommendationDialogOpen && selectedShortage && effectiveSelectedDonor ? (
        <TransferRecommendationDialog
          shortage={selectedShortage}
          donorCandidate={effectiveSelectedDonor}
          scope={actorScope}
          withShellParams={withShellParams}
          onClose={() => setRecommendationDialogOpen(false)}
        />
      ) : null}
    </div>
  );
}
