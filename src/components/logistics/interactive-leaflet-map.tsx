"use client";

import * as React from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/shared/button";
import { MapSkeleton } from "@/components/shared/skeletons";
import { cn } from "@/components/shared/utils";
import {
  BASEMAP_TILE_PROVIDERS,
  loadLeafletRuntime,
} from "./leaflet-loader";
import type {
  LeafletGlobal,
  LeafletLatLngTuple,
  LeafletLayerGroup,
  LeafletMap,
  LeafletTileLayer,
} from "./leaflet-types";
import {
  resolveFacilityRoleForMap,
  SchematicNetworkFallback,
} from "./schematic-network-fallback";
import type {
  ActiveTransferCorridor,
  EnrichedDonorCandidate,
  FacilityMarkerShape,
  FacilityNetworkRole,
  MapFacilityNode,
  MapLayerVisibility,
  NetworkViewportScope,
  RouteGeometryCorridor,
  ShortageRecommendationCase,
} from "./types";

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function getFacilityMarkerPalette(
  node: MapFacilityNode,
  role: FacilityNetworkRole,
): { bg: string; border: string; text: string; badgeText: string | null } {
  switch (role) {
    case "RECIPIENT_SELECTED":
      return {
        bg: "#FEF2F2",
        border: "#DC2626",
        text: "#991B1B",
        badgeText: "RECIPIENT",
      };
    case "DONOR_SELECTED":
      return {
        bg: "#EFF6FF",
        border: "#2563EB",
        text: "#1E40AF",
        badgeText: "SELECTED DONOR",
      };
    case "DONOR_ELIGIBLE":
      return {
        bg: "#F0F9FF",
        border: "#0284C7",
        text: "#075985",
        badgeText: "ELIGIBLE DONOR",
      };
    case "DONOR_CONSTRAINED":
      return {
        bg: "#F1F5F9",
        border: "#64748B",
        text: "#334155",
        badgeText: "INELIGIBLE",
      };
    case "SHORTAGE_RECIPIENT":
      if (node.worstSeverity === "CRITICAL_IMMINENT") {
        return {
          bg: "#FEF2F2",
          border: "#DC2626",
          text: "#991B1B",
          badgeText: "CRITICAL",
        };
      }
      return {
        bg: "#FFF7ED",
        border: "#D97706",
        text: "#9A3412",
        badgeText: "SHORTAGE",
      };
    case "SURPLUS_NODE":
      return {
        bg: "#F0F9FF",
        border: "#0284C7",
        text: "#075985",
        badgeText: "SURPLUS",
      };
    default:
      return {
        bg: "#F0FDF4",
        border: "#16A34A",
        text: "#166534",
        badgeText: null,
      };
  }
}

function shapeSvgMarkup(shape: FacilityMarkerShape, stroke: string): string {
  if (shape === "depot") {
    return `<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><polygon points="8,1 15,8 8,15 1,8" fill="none" stroke="${stroke}" stroke-width="1.8"/><circle cx="8" cy="8" r="2.2" fill="${stroke}"/></svg>`;
  }
  if (shape === "clinic") {
    return `<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="2" width="12" height="12" rx="3" fill="none" stroke="${stroke}" stroke-width="1.8"/><path d="M8 5v6M5 8h6" stroke="${stroke}" stroke-width="1.8" stroke-linecap="round"/></svg>`;
  }
  if (shape === "care_centre") {
    return `<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><polygon points="8,1.5 14,5 14,11 8,14.5 2,11 2,5" fill="none" stroke="${stroke}" stroke-width="1.8"/><circle cx="8" cy="8" r="2" fill="${stroke}"/></svg>`;
  }
  return `<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6" fill="none" stroke="${stroke}" stroke-width="1.8"/><path d="M8 5v6M5 8h6" stroke="${stroke}" stroke-width="1.8" stroke-linecap="round"/></svg>`;
}

export function buildFacilityMarkerHtml(params: {
  node: MapFacilityNode;
  role: FacilityNetworkRole;
  isSelected: boolean;
  candidateQty?: number | null;
}): string {
  const { node, role, isSelected, candidateQty } = params;
  const palette = getFacilityMarkerPalette(node, role);
  const code = escapeHtml(node.facility.code);
  const tagText =
    role === "DONOR_ELIGIBLE" && typeof candidateQty === "number" && candidateQty > 0
      ? `+${candidateQty}`
      : palette.badgeText;

  const ringStyle = isSelected
    ? "box-shadow: 0 0 0 3px rgba(37,99,235,0.35), 0 4px 10px rgba(15,23,42,0.18);"
    : "box-shadow: 0 2px 6px rgba(15,23,42,0.12);";

  return `
    <div class="mb-leaflet-facility-pin" style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-50%);cursor:pointer;">
      ${
        tagText
          ? `<span style="margin-bottom:3px;padding:1px 6px;border-radius:9999px;background:${palette.text};color:#FFFFFF;font-size:9px;font-weight:700;letter-spacing:0.04em;white-space:nowrap;">${escapeHtml(tagText)}</span>`
          : ""
      }
      <div style="width:32px;height:32px;border-radius:${node.markerShape === "hospital" ? "9999px" : "8px"};background:${palette.bg};border:2.5px solid ${palette.border};display:flex;align-items:center;justify-content:center;${ringStyle}">
        ${shapeSvgMarkup(node.markerShape, palette.text)}
      </div>
      <span style="margin-top:3px;padding:1px 5px;border-radius:4px;background:#FFFFFF;border:1px solid #CBD5E1;color:#0F172A;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:10px;font-weight:700;white-space:nowrap;">${code}</span>
    </div>
  `;
}

export function getRoutePolylineVisualStyle(params: {
  source: RouteGeometryCorridor["source"];
  originalSource?: RouteGeometryCorridor["source"] | null;
  feasible: boolean;
  feasibility: "ON_TIME" | "LATE" | "UNKNOWN";
  isSelected: boolean;
}): {
  color: string;
  weight: number;
  opacity: number;
  dashArray?: string;
  isRenderableRoad: boolean;
} {
  const { source, originalSource, feasible, feasibility, isSelected } = params;

  if (source === "UNAVAILABLE") {
    return {
      color: "#94A3B8",
      weight: isSelected ? 2.5 : 1.5,
      opacity: isSelected ? 0.8 : 0.4,
      dashArray: "2 6",
      isRenderableRoad: false,
    };
  }

  const isLateOrBlocked = !feasible || feasibility === "LATE";
  if (isLateOrBlocked) {
    return {
      color: isSelected ? "#DC2626" : "#F87171",
      weight: isSelected ? 5 : 3,
      opacity: isSelected ? 0.94 : 0.65,
      dashArray: "6 6",
      isRenderableRoad: true,
    };
  }

  const isProvider =
    source === "OSRM" ||
    source === "OTHER_PROVIDER" ||
    (source === "CACHE" && originalSource !== "SIMULATED");

  if (isProvider) {
    return {
      color: isSelected ? "#2563EB" : "#60A5FA",
      weight: isSelected ? 5 : 3,
      opacity: isSelected ? 0.95 : 0.72,
      dashArray: undefined,
      isRenderableRoad: true,
    };
  }

  // Deterministic simulated fallback: dashed indigo line
  return {
    color: isSelected ? "#4F46E5" : "#818CF8",
    weight: isSelected ? 5 : 3,
    opacity: isSelected ? 0.92 : 0.68,
    dashArray: isSelected ? "10 8" : "6 6",
    isRenderableRoad: true,
  };
}

export function computeTargetCoordinates(params: {
  facilities: MapFacilityNode[];
  selectedShortage: ShortageRecommendationCase | null;
  selectedDonor: EnrichedDonorCandidate | null;
  viewportScope: NetworkViewportScope;
}): LeafletLatLngTuple[] {
  const { facilities, selectedShortage, selectedDonor, viewportScope } = params;

  if (selectedShortage && selectedDonor) {
    const recipientNode = facilities.find(
      (n) =>
        n.facility.id === selectedShortage.recommendation.recipientFacilityId ||
        n.facility.code === selectedShortage.recipientCode,
    );
    const donorLat = selectedDonor.candidate.donorFacility.latitude;
    const donorLng = selectedDonor.candidate.donorFacility.longitude;
    const points: LeafletLatLngTuple[] = [];
    if (
      recipientNode?.coordinatesValid &&
      recipientNode.facility.latitude !== null &&
      recipientNode.facility.longitude !== null
    ) {
      points.push([
        recipientNode.facility.latitude,
        recipientNode.facility.longitude,
      ]);
    }
    if (typeof donorLat === "number" && typeof donorLng === "number") {
      points.push([donorLat, donorLng]);
    }
    for (const wp of selectedDonor.waypoints) {
      points.push(wp);
    }
    if (points.length >= 2) return points;
  }

  const valid = facilities.filter((n) => n.coordinatesValid);
  const scoped =
    viewportScope === "full"
      ? valid
      : valid.filter((n) => n.isMetroCluster);
  const target = scoped.length > 0 ? scoped : valid;

  return target.map((n) => [
    n.facility.latitude as number,
    n.facility.longitude as number,
  ]);
}

export interface LeafletSceneSyncParams {
  L: LeafletGlobal;
  map: LeafletMap;
  routesLayer: LeafletLayerGroup;
  markersLayer: LeafletLayerGroup;
  facilities: MapFacilityNode[];
  selectedFacilityId: string | null;
  selectedShortage: ShortageRecommendationCase | null;
  selectedDonor: EnrichedDonorCandidate | null;
  activeTransfers: ActiveTransferCorridor[];
  layers: MapLayerVisibility;
  onSelectFacility: (facilityId: string) => void;
  onSelectDonor: (donorFacilityId: string) => void;
}

/**
 * Pure imperative synchronization between React map props and Leaflet layers.
 * Extracted for deterministic unit verification of markers, polylines, and click handlers.
 */
export function syncLeafletMapLayers(params: LeafletSceneSyncParams): void {
  const {
    L,
    routesLayer,
    markersLayer,
    facilities,
    selectedFacilityId,
    selectedShortage,
    selectedDonor,
    activeTransfers,
    layers,
    onSelectFacility,
    onSelectDonor,
  } = params;

  routesLayer.clearLayers();
  markersLayer.clearLayers();

  // 1. Active transfers layer
  if (layers.activeTransfers) {
    for (const trf of activeTransfers) {
      if (trf.waypoints.length < 2) continue;
      const line = L.polyline(trf.waypoints, {
        color: "#0D9488",
        weight: 2.5,
        opacity: 0.78,
        dashArray: "4 6",
      });
      line.bindTooltip(
        `${escapeHtml(trf.transfer.code)} (${escapeHtml(trf.transfer.status)}): ${escapeHtml(trf.donorCode)} → ${escapeHtml(trf.recipientCode)} · ${trf.transfer.proposedQuantity} ${escapeHtml(trf.unitOfMeasure)}`,
        { sticky: true },
      );
      line.on("click", () => {
        onSelectFacility(trf.transfer.recipientFacilityId);
      });
      line.addTo(routesLayer);
    }
  }

  // 2. Selected & alternative candidate routes for active shortage
  if (layers.selectedAndAlternativeRoutes && selectedShortage) {
    const recipientNode = facilities.find(
      (n) =>
        n.facility.id === selectedShortage.recommendation.recipientFacilityId ||
        n.facility.code === selectedShortage.recipientCode,
    );

    const orderedCandidates = [...selectedShortage.candidates].sort((a, b) => {
      const aSel =
        selectedDonor?.candidate.donorFacility.id ===
        a.candidate.donorFacility.id;
      const bSel =
        selectedDonor?.candidate.donorFacility.id ===
        b.candidate.donorFacility.id;
      return Number(aSel) - Number(bSel);
    });

    for (const cand of orderedCandidates) {
      const donorFac = cand.candidate.donorFacility;
      const isSelected =
        selectedDonor?.candidate.donorFacility.id === donorFac.id;

      const style = getRoutePolylineVisualStyle({
        source: cand.candidate.route.source,
        originalSource: cand.candidate.route.originalSource ?? null,
        feasible: cand.candidate.feasible,
        feasibility: cand.candidate.transport.feasibility,
        isSelected,
      });

      const recipLat = recipientNode?.facility.latitude;
      const recipLng = recipientNode?.facility.longitude;
      const donorLat = donorFac.latitude;
      const donorLng = donorFac.longitude;

      // Straight-line Haversine reference chord (strictly labelled geometric reference)
      if (
        isSelected &&
        (layers.straightLineReference ||
          !style.isRenderableRoad ||
          cand.waypoints.length < 2) &&
        typeof donorLat === "number" &&
        typeof donorLng === "number" &&
        typeof recipLat === "number" &&
        typeof recipLng === "number"
      ) {
        const refChord = L.polyline(
          [
            [donorLat, donorLng],
            [recipLat, recipLng],
          ],
          {
            color: "#64748B",
            weight: 2,
            opacity: 0.82,
            dashArray: "2 6",
          },
        );
        refChord.bindTooltip(
          `Haversine Straight-Line Reference: ${cand.candidate.route.straightLineDistanceKm ?? "--"} km (not road distance)`,
          { sticky: true },
        );
        refChord.addTo(routesLayer);
      }

      if (!style.isRenderableRoad || cand.waypoints.length < 2) {
        continue;
      }

      const polyline = L.polyline(cand.waypoints, {
        color: style.color,
        weight: style.weight,
        opacity: style.opacity,
        dashArray: style.dashArray,
        lineCap: "round",
        lineJoin: "round",
      });

      const roadLabel =
        cand.candidate.route.roadDistanceKm !== null
          ? `${cand.candidate.route.roadDistanceKm.toFixed(1)} km road`
          : "Road unavailable";
      const etaLabel =
        cand.candidate.transport.totalEtaMinutes !== null
          ? `${cand.candidate.transport.totalEtaMinutes} min ETA`
          : "ETA unknown";

      polyline.bindTooltip(
        `${escapeHtml(cand.donorCode)} → ${escapeHtml(selectedShortage.recipientCode)} (${escapeHtml(cand.candidate.route.source)}): ${roadLabel} · ${etaLabel}`,
        { sticky: true },
      );
      polyline.on("click", () => {
        onSelectDonor(donorFac.id);
      });
      polyline.addTo(routesLayer);
      if (isSelected) {
        polyline.bringToFront();
      }
    }
  }

  // 3. Facility markers
  if (layers.facilities) {
    for (const node of facilities) {
      if (
        !node.coordinatesValid ||
        node.facility.latitude === null ||
        node.facility.longitude === null
      ) {
        continue;
      }

      const role = resolveFacilityRoleForMap(
        node,
        selectedShortage,
        selectedDonor,
      );

      const isRecipient =
        role === "RECIPIENT_SELECTED" || role === "SHORTAGE_RECIPIENT";
      const isDonor =
        role === "DONOR_SELECTED" ||
        role === "DONOR_ELIGIBLE" ||
        role === "DONOR_CONSTRAINED" ||
        role === "SURPLUS_NODE";

      if (!layers.shortageRecipients && isRecipient && !isDonor) continue;
      if (
        !layers.donorFacilities &&
        isDonor &&
        !isRecipient &&
        node.facility.id !== selectedFacilityId
      ) {
        continue;
      }

      const candMatch = selectedShortage?.candidates.find(
        (c) => c.candidate.donorFacility.id === node.facility.id,
      );

      const icon = L.divIcon({
        html: buildFacilityMarkerHtml({
          node,
          role,
          isSelected: node.facility.id === selectedFacilityId,
          candidateQty: candMatch?.candidate.transferableQuantity ?? null,
        }),
        className: "medibridge-facility-divicon",
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });

      const marker = L.marker([node.facility.latitude, node.facility.longitude], {
        icon,
        title: `${node.facility.code} — ${node.facility.name}`,
        alt: `${node.facility.code} ${node.facility.name}`,
        zIndexOffset:
          node.facility.id === selectedFacilityId
            ? 1000
            : role === "RECIPIENT_SELECTED" || role === "DONOR_SELECTED"
              ? 700
              : 100,
      });

      marker.bindTooltip(
        `${escapeHtml(node.facility.code)} · ${escapeHtml(node.facility.name)} (${escapeHtml(node.region)})`,
        { direction: "top", offset: [0, -18] },
      );

      marker.on("click", () => {
        onSelectFacility(node.facility.id);
      });

      marker.addTo(markersLayer);
    }
  }
}

export function initializeLeafletMapController(params: {
  L: LeafletGlobal;
  container: HTMLElement;
  onTileFallback: (active: boolean) => void;
}): {
  map: LeafletMap;
  tileLayer: LeafletTileLayer;
  routesLayer: LeafletLayerGroup;
  markersLayer: LeafletLayerGroup;
} {
  const { L, container, onTileFallback } = params;
  const map = L.map(container, {
    center: [23.2599, 77.4126],
    zoom: 12,
    minZoom: 4,
    maxZoom: 18,
    zoomControl: false,
    attributionControl: true,
  });

  L.control.zoom({ position: "bottomright" }).addTo(map);
  if (typeof L.control.scale === "function") {
    L.control
      .scale({ position: "bottomright", imperial: false, metric: true })
      .addTo(map);
  }

  const provider = BASEMAP_TILE_PROVIDERS[0];
  let tileErrors = 0;
  let tileLoaded = 0;

  const tileLayer = L.tileLayer(provider.url, {
    attribution: provider.attribution,
    subdomains: provider.subdomains,
    maxZoom: 18,
  });

  tileLayer.on("tileload", () => {
    tileLoaded += 1;
    if (tileLoaded > 0) {
      onTileFallback(false);
    }
  });

  tileLayer.on("tileerror", () => {
    tileErrors += 1;
    if (tileErrors >= 3 && tileLoaded === 0) {
      onTileFallback(true);
    }
  });

  tileLayer.addTo(map);
  const routesLayer = L.layerGroup().addTo(map);
  const markersLayer = L.layerGroup().addTo(map);

  return { map, tileLayer, routesLayer, markersLayer };
}

export interface InteractiveLeafletMapProps {
  facilities: MapFacilityNode[];
  selectedFacilityId: string | null;
  selectedShortage: ShortageRecommendationCase | null;
  selectedDonor: EnrichedDonorCandidate | null;
  activeTransfers: ActiveTransferCorridor[];
  layers: MapLayerVisibility;
  viewportScope: NetworkViewportScope;
  onSelectFacility: (facilityId: string) => void;
  onSelectDonor: (donorFacilityId: string) => void;
  onSwitchToFullNetwork?: () => void;
  onTileFallbackChange?: (active: boolean) => void;
  /** Optional runtime/loader overrides used by unit tests */
  testRuntime?: LeafletGlobal;
  customLoader?: () => Promise<LeafletGlobal>;
  className?: string;
}

export function InteractiveLeafletMap({
  facilities,
  selectedFacilityId,
  selectedShortage,
  selectedDonor,
  activeTransfers,
  layers,
  viewportScope,
  onSelectFacility,
  onSelectDonor,
  onSwitchToFullNetwork,
  onTileFallbackChange,
  testRuntime,
  customLoader,
  className,
}: InteractiveLeafletMapProps) {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const mapRef = React.useRef<LeafletMap | null>(null);
  const tileLayerRef = React.useRef<LeafletTileLayer | null>(null);
  const routesLayerRef = React.useRef<LeafletLayerGroup | null>(null);
  const markersLayerRef = React.useRef<LeafletLayerGroup | null>(null);

  const onSelectFacilityRef = React.useRef(onSelectFacility);
  const onSelectDonorRef = React.useRef(onSelectDonor);
  const onTileFallbackRef = React.useRef(onTileFallbackChange);

  React.useEffect(() => {
    onSelectFacilityRef.current = onSelectFacility;
  }, [onSelectFacility]);

  React.useEffect(() => {
    onSelectDonorRef.current = onSelectDonor;
  }, [onSelectDonor]);

  React.useEffect(() => {
    onTileFallbackRef.current = onTileFallbackChange;
  }, [onTileFallbackChange]);

  const [leafletLib, setLeafletLib] = React.useState<LeafletGlobal | null>(
    () => testRuntime ?? null,
  );
  const [loadStatus, setLoadStatus] = React.useState<"loading" | "ready" | "fallback">(
    () => (testRuntime ? "ready" : "loading"),
  );
  const [loadErrorMsg, setLoadErrorMsg] = React.useState<string | null>(null);
  const [tileFallbackActive, setTileFallbackActive] = React.useState(false);

  React.useEffect(() => {
    let cancelled = false;
    if (testRuntime) return;

    const loader = customLoader ?? (() => loadLeafletRuntime({ timeoutMs: 4500 }));
    loader()
      .then((lib) => {
        if (cancelled) return;
        setLeafletLib(lib);
        setLoadStatus("ready");
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadStatus("fallback");
        onTileFallbackRef.current?.(true);
        setLoadErrorMsg(
          err instanceof Error
            ? err.message
            : "Leaflet runtime unavailable; displaying schematic coordinate fallback.",
        );
      });

    return () => {
      cancelled = true;
    };
  }, [testRuntime, customLoader]);

  // Mount and tear down Leaflet map instance
  React.useEffect(() => {
    if (loadStatus !== "ready" || !leafletLib || !containerRef.current) {
      return;
    }

    const { map, tileLayer, routesLayer, markersLayer } =
      initializeLeafletMapController({
        L: leafletLib,
        container: containerRef.current,
        onTileFallback: (active) => {
          setTileFallbackActive(active);
          onTileFallbackRef.current?.(active);
        },
      });

    mapRef.current = map;
    tileLayerRef.current = tileLayer;
    routesLayerRef.current = routesLayer;
    markersLayerRef.current = markersLayer;

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined" && containerRef.current) {
      resizeObserver = new ResizeObserver(() => {
        map.invalidateSize(false);
      });
      resizeObserver.observe(containerRef.current);
    }

    return () => {
      resizeObserver?.disconnect();
      routesLayer.clearLayers();
      markersLayer.clearLayers();
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      routesLayerRef.current = null;
      markersLayerRef.current = null;
    };
  }, [loadStatus, leafletLib]);

  // Render markers and route polylines whenever selection, layers, or data change
  React.useEffect(() => {
    const L = leafletLib;
    const map = mapRef.current;
    const routesLayer = routesLayerRef.current;
    const markersLayer = markersLayerRef.current;

    if (!L || !map || !routesLayer || !markersLayer) {
      return;
    }

    syncLeafletMapLayers({
      L,
      map,
      routesLayer,
      markersLayer,
      facilities,
      selectedFacilityId,
      selectedShortage,
      selectedDonor,
      activeTransfers,
      layers,
      onSelectFacility: (id) => onSelectFacilityRef.current(id),
      onSelectDonor: (id) => onSelectDonorRef.current(id),
    });
  }, [
    leafletLib,
    facilities,
    selectedFacilityId,
    selectedShortage,
    selectedDonor,
    activeTransfers,
    layers,
  ]);

  // Fit bounds when selection or viewport scope changes
  React.useEffect(() => {
    const L = leafletLib;
    const map = mapRef.current;
    if (!L || !map) return;

    const coords = computeTargetCoordinates({
      facilities,
      selectedShortage,
      selectedDonor,
      viewportScope,
    });
    if (coords.length === 0) return;

    const bounds = L.latLngBounds(coords);
    if (bounds.isValid()) {
      map.fitBounds(bounds, {
        padding: [48, 48],
        maxZoom: selectedDonor ? 13 : 12,
        animate: true,
      });
    }
  }, [leafletLib, facilities, selectedShortage, selectedDonor, viewportScope]);

  if (loadStatus === "loading") {
    return (
      <div
        data-testid="leaflet-loading-state"
        className={cn(
          "relative flex h-full min-h-[540px] w-full flex-col items-center justify-center rounded-lg border border-[#E2E8F0] bg-[#F1F5F9]",
          className,
        )}
      >
        <MapSkeleton className="h-full min-h-[540px] w-full border-none" />
        <span className="sr-only">Loading interactive Leaflet network map</span>
      </div>
    );
  }

  if (loadStatus === "fallback") {
    return (
      <SchematicNetworkFallback
        facilities={facilities}
        selectedFacilityId={selectedFacilityId}
        selectedShortage={selectedShortage}
        selectedDonor={selectedDonor}
        activeTransfers={activeTransfers}
        layers={layers}
        viewportScope={viewportScope}
        fallbackReason={
          loadErrorMsg ??
          "Leaflet library could not load offline — interactive schematic coordinate grid active."
        }
        onSelectFacility={onSelectFacility}
        onSelectDonor={onSelectDonor}
        onSwitchToFullNetwork={onSwitchToFullNetwork}
        className={className}
      />
    );
  }

  return (
    <div
      data-testid="interactive-leaflet-map"
      className={cn(
        "relative h-full min-h-[540px] w-full overflow-hidden rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]",
        className,
      )}
    >
      {tileFallbackActive ? (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-auto absolute top-3 left-1/2 z-[500] flex -translate-x-1/2 items-center gap-2 rounded-md border border-[#FED7AA] bg-[#FFF7ED]/95 px-3 py-1.5 text-xs font-medium text-[#9A3412] shadow-sm"
        >
          <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
          <span>Basemap tiles unavailable — displaying schematic coordinate grid overlay.</span>
          <Button
            variant="ghost"
            size="xs"
            onClick={() => {
              setTileFallbackActive(false);
              onTileFallbackRef.current?.(false);
              tileLayerRef.current?.setUrl?.(BASEMAP_TILE_PROVIDERS[1].url);
            }}
          >
            <RefreshCw className="size-3" aria-hidden="true" />
            Try OSM Tiles
          </Button>
        </div>
      ) : null}

      {/* Schematic fallback background grid visible automatically if tiles fail */}
      {tileFallbackActive ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-60"
          style={{
            backgroundImage:
              "linear-gradient(to right, #CBD5E1 1px, transparent 1px), linear-gradient(to bottom, #CBD5E1 1px, transparent 1px)",
            backgroundSize: "48px 48px",
          }}
        />
      ) : null}

      <div
        ref={containerRef}
        aria-label="Interactive MediBridge logistics network map"
        className="h-full min-h-[540px] w-full z-0"
      />
    </div>
  );
}
