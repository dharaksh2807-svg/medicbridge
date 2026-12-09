"use client";

import * as React from "react";
import { AlertTriangle, Compass, Snowflake } from "lucide-react";
import { ProvenanceBadge } from "@/components/shared/status-badge";
import { cn } from "@/components/shared/utils";
import type {
  ActiveTransferCorridor,
  EnrichedDonorCandidate,
  FacilityNetworkRole,
  MapFacilityNode,
  MapLayerVisibility,
  NetworkViewportScope,
  ShortageRecommendationCase,
} from "./types";

export interface SchematicNetworkFallbackProps {
  facilities: MapFacilityNode[];
  selectedFacilityId: string | null;
  selectedShortage: ShortageRecommendationCase | null;
  selectedDonor: EnrichedDonorCandidate | null;
  activeTransfers: ActiveTransferCorridor[];
  layers: MapLayerVisibility;
  viewportScope: NetworkViewportScope;
  fallbackReason?: string;
  onSelectFacility: (facilityId: string) => void;
  onSelectDonor: (donorFacilityId: string) => void;
  onSwitchToFullNetwork?: () => void;
  className?: string;
}

const ROLE_COLORS: Record<
  FacilityNetworkRole,
  { fill: string; stroke: string; text: string; tag?: string }
> = {
  RECIPIENT_SELECTED: {
    fill: "#FEF2F2",
    stroke: "#DC2626",
    text: "#991B1B",
    tag: "RECIP",
  },
  DONOR_SELECTED: {
    fill: "#EFF6FF",
    stroke: "#2563EB",
    text: "#1E40AF",
    tag: "DONOR",
  },
  DONOR_ELIGIBLE: {
    fill: "#F0F9FF",
    stroke: "#0284C7",
    text: "#075985",
    tag: "ELIG",
  },
  DONOR_CONSTRAINED: {
    fill: "#F1F5F9",
    stroke: "#64748B",
    text: "#334155",
    tag: "BLOCKED",
  },
  SHORTAGE_RECIPIENT: {
    fill: "#FFF7ED",
    stroke: "#D97706",
    text: "#9A3412",
  },
  SURPLUS_NODE: {
    fill: "#F0F9FF",
    stroke: "#0284C7",
    text: "#075985",
  },
  HEALTHY_NODE: {
    fill: "#F0FDF4",
    stroke: "#16A34A",
    text: "#166534",
  },
};

export function resolveFacilityRoleForMap(
  node: MapFacilityNode,
  selectedShortage: ShortageRecommendationCase | null,
  selectedDonor: EnrichedDonorCandidate | null,
): FacilityNetworkRole {
  if (
    selectedShortage &&
    (selectedShortage.recommendation.recipientFacilityId === node.facility.id ||
      selectedShortage.recipientCode === node.facility.code)
  ) {
    return "RECIPIENT_SELECTED";
  }

  if (
    selectedDonor &&
    (selectedDonor.candidate.donorFacility.id === node.facility.id ||
      selectedDonor.donorCode === node.facility.code)
  ) {
    return "DONOR_SELECTED";
  }

  if (selectedShortage) {
    const cand = selectedShortage.candidates.find(
      (c) =>
        c.candidate.donorFacility.id === node.facility.id ||
        c.donorCode === node.facility.code,
    );
    if (cand) {
      return cand.candidate.feasible ? "DONOR_ELIGIBLE" : "DONOR_CONSTRAINED";
    }
  }

  if (node.shortageCount > 0) return "SHORTAGE_RECIPIENT";
  if (node.surplusMedicineCount > 0) return "SURPLUS_NODE";
  return "HEALTHY_NODE";
}

/**
 * Interactive schematic coordinate-grid fallback used automatically when the
 * Leaflet CDN script or browser DOM canvas cannot initialize (e.g. offline mode).
 * Supports every marker, donor, recipient, and route interaction without blocking work.
 */
export function SchematicNetworkFallback({
  facilities,
  selectedFacilityId,
  selectedShortage,
  selectedDonor,
  activeTransfers,
  layers,
  viewportScope,
  fallbackReason,
  onSelectFacility,
  onSelectDonor,
  onSwitchToFullNetwork,
  className,
}: SchematicNetworkFallbackProps) {
  const validNodes = React.useMemo(
    () => facilities.filter((n) => n.coordinatesValid),
    [facilities],
  );

  const includeRemoteInMain =
    viewportScope === "full" ||
    selectedDonor?.donorCode === "DEMO-I" ||
    validNodes.find((n) => n.facility.id === selectedFacilityId)?.facility
      .code === "DEMO-I";

  const mainNodes = React.useMemo(
    () =>
      includeRemoteInMain
        ? validNodes
        : validNodes.filter((n) => n.isMetroCluster),
    [validNodes, includeRemoteInMain],
  );

  const remoteNodes = React.useMemo(
    () => (includeRemoteInMain ? [] : validNodes.filter((n) => !n.isMetroCluster)),
    [validNodes, includeRemoteInMain],
  );

  const bounds = React.useMemo(() => {
    if (mainNodes.length === 0) {
      return { minLat: 23.18, maxLat: 23.37, minLng: 77.29, maxLng: 77.55 };
    }
    const lats = mainNodes.map((n) => n.facility.latitude as number);
    const lngs = mainNodes.map((n) => n.facility.longitude as number);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);
    const latPad = Math.max(0.02, (maxLat - minLat) * 0.18);
    const lngPad = Math.max(0.03, (maxLng - minLng) * 0.18);
    return {
      minLat: minLat - latPad,
      maxLat: maxLat + latPad,
      minLng: minLng - lngPad,
      maxLng: maxLng + lngPad,
    };
  }, [mainNodes]);

  const pointByFacilityId = React.useMemo(() => {
    const project = (lat: number, lng: number): { x: number; y: number } => {
      const xRatio =
        (lng - bounds.minLng) / Math.max(0.001, bounds.maxLng - bounds.minLng);
      const yRatio =
        (bounds.maxLat - lat) / Math.max(0.001, bounds.maxLat - bounds.minLat);
      return {
        x: Math.max(48, Math.min(752, 48 + xRatio * 704)),
        y: Math.max(44, Math.min(436, 44 + yRatio * 392)),
      };
    };

    const map = new Map<string, { x: number; y: number }>();
    for (const node of mainNodes) {
      map.set(
        node.facility.id,
        project(node.facility.latitude as number, node.facility.longitude as number),
      );
    }
    if (remoteNodes.length > 0) {
      remoteNodes.forEach((node, idx) => {
        map.set(node.facility.id, { x: 705, y: 74 + idx * 54 });
      });
    }
    return map;
  }, [mainNodes, remoteNodes, bounds]);

  return (
    <div
      data-testid="schematic-network-fallback"
      className={cn(
        "relative flex h-full min-h-[540px] w-full flex-col justify-between overflow-hidden rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]",
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] bg-[#FFFBEB] px-4 py-2 text-xs text-[#92400E]">
        <div className="flex items-center gap-2">
          <AlertTriangle className="size-4 shrink-0 text-[#D97706]" aria-hidden="true" />
          <span>
            {fallbackReason ??
              "Leaflet interactive tile runtime unavailable — displaying interactive schematic coordinate grid fallback."}
          </span>
        </div>
        <ProvenanceBadge provenance="SIMULATED" compact />
      </div>

      <div className="relative flex-1">
        <svg
          viewBox="0 0 800 480"
          role="group"
          aria-label="Schematic healthcare facility logistics network grid"
          className="h-full min-h-[460px] w-full select-none"
        >
          {/* Coordinate grid */}
          {[80, 160, 240, 320, 400].map((y) => (
            <line
              key={`grid-h-${y}`}
              x1={24}
              y1={y}
              x2={776}
              y2={y}
              stroke="#E2E8F0"
              strokeDasharray="4 4"
              strokeWidth={1}
            />
          ))}
          {[120, 240, 360, 480, 600, 720].map((x) => (
            <line
              key={`grid-v-${x}`}
              x1={x}
              y1={20}
              x2={x}
              y2={460}
              stroke="#E2E8F0"
              strokeDasharray="4 4"
              strokeWidth={1}
            />
          ))}

          {/* Active pipeline transfers */}
          {layers.activeTransfers &&
            activeTransfers.map((trf) => {
              const p1 = pointByFacilityId.get(trf.transfer.donorFacilityId);
              const p2 = pointByFacilityId.get(trf.transfer.recipientFacilityId);
              if (!p1 || !p2) return null;
              return (
                <line
                  key={`trf-${trf.transfer.id}`}
                  x1={p1.x}
                  y1={p1.y}
                  x2={p2.x}
                  y2={p2.y}
                  stroke="#0D9488"
                  strokeWidth={2.2}
                  strokeDasharray="4 6"
                  opacity={0.75}
                />
              );
            })}

          {/* Candidate & selected routes */}
          {layers.selectedAndAlternativeRoutes &&
            selectedShortage &&
            selectedShortage.candidates.map((cand) => {
              const pDonor = pointByFacilityId.get(cand.candidate.donorFacility.id);
              const pRecip = pointByFacilityId.get(
                selectedShortage.recommendation.recipientFacilityId,
              );
              if (!pDonor || !pRecip) return null;

              const isSelected =
                selectedDonor?.candidate.donorFacility.id ===
                cand.candidate.donorFacility.id;
              const isUnavailable = cand.candidate.route.source === "UNAVAILABLE";
              const isProvider =
                cand.candidate.route.source === "OSRM" ||
                cand.candidate.route.source === "OTHER_PROVIDER" ||
                (cand.candidate.route.source === "CACHE" &&
                  cand.candidate.route.originalSource !== "SIMULATED");
              const isLateOrInfeasible =
                !cand.candidate.feasible ||
                cand.candidate.transport.feasibility === "LATE";

              if (isUnavailable && !isSelected) return null;

              const strokeColor = isUnavailable
                ? "#94A3B8"
                : isLateOrInfeasible
                  ? "#DC2626"
                  : isProvider
                    ? "#2563EB"
                    : "#4F46E5";

              const midX = (pDonor.x + pRecip.x) / 2;
              const midY = (pDonor.y + pRecip.y) / 2 - (isSelected ? 18 : 10);

              return (
                <g
                  key={`route-${cand.candidate.donorFacility.id}`}
                  className="cursor-pointer"
                  onClick={() => onSelectDonor(cand.candidate.donorFacility.id)}
                >
                  {isSelected && layers.straightLineReference ? (
                    <line
                      x1={pDonor.x}
                      y1={pDonor.y}
                      x2={pRecip.x}
                      y2={pRecip.y}
                      stroke="#64748B"
                      strokeWidth={1.75}
                      strokeDasharray="2 6"
                    />
                  ) : null}
                  <path
                    d={`M ${pDonor.x} ${pDonor.y} Q ${midX} ${midY} ${pRecip.x} ${pRecip.y}`}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth={isSelected ? 4.5 : 2.5}
                    strokeDasharray={
                      isUnavailable
                        ? "2 6"
                        : isProvider && !isLateOrInfeasible
                          ? undefined
                          : "8 6"
                    }
                    opacity={isSelected ? 0.95 : 0.6}
                  />
                  {isSelected ? (
                    <g transform={`translate(${midX}, ${midY - 6})`}>
                      <rect
                        x={-54}
                        y={-12}
                        width={108}
                        height={22}
                        rx={11}
                        fill="#FFFFFF"
                        stroke={strokeColor}
                        strokeWidth={1.5}
                      />
                      <text
                        x={0}
                        y={3}
                        textAnchor="middle"
                        className="fill-[#0F172A] text-[10px] font-semibold"
                      >
                        {cand.candidate.route.roadDistanceKm !== null
                          ? `${cand.candidate.route.roadDistanceKm.toFixed(1)} km · ${cand.candidate.transport.totalEtaMinutes ?? "--"}m`
                          : "Route Unavailable"}
                      </text>
                    </g>
                  ) : null}
                </g>
              );
            })}

          {/* Remote inset box when metro viewport is focused */}
          {remoteNodes.length > 0 ? (
            <g>
              <rect
                x={624}
                y={22}
                width={158}
                height={92}
                rx={8}
                fill="#FFFFFF"
                stroke="#CBD5E1"
                strokeDasharray="4 3"
              />
              <text
                x={636}
                y={40}
                className="fill-[#475569] text-[10px] font-semibold"
              >
                Inter-District Corridor (510+ km)
              </text>
            </g>
          ) : null}

          {/* Facility nodes */}
          {layers.facilities &&
            facilities
              .filter((n) => n.coordinatesValid)
              .map((node) => {
                const pt = pointByFacilityId.get(node.facility.id);
                if (!pt) return null;
                const role = resolveFacilityRoleForMap(
                  node,
                  selectedShortage,
                  selectedDonor,
                );
                const palette = ROLE_COLORS[role];
                const isSelected = node.facility.id === selectedFacilityId;

                return (
                  <g
                    key={node.facility.id}
                    transform={`translate(${pt.x}, ${pt.y})`}
                  >
                    <g
                      className="cursor-pointer"
                      role="button"
                      tabIndex={0}
                      aria-label={`${node.facility.code} ${node.facility.name}`}
                      onClick={() => onSelectFacility(node.facility.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onSelectFacility(node.facility.id);
                        }
                      }}
                    >
                      <rect
                        x={-26}
                        y={-16}
                        width={52}
                        height={50}
                        rx={6}
                        fill="transparent"
                      />
                      {isSelected ? (
                        <circle
                          r={20}
                          fill="none"
                          stroke="#2563EB"
                          strokeWidth={2.5}
                          strokeDasharray="4 3"
                        />
                      ) : null}

                      {node.markerShape === "depot" ? (
                        <polygon
                          points="0,-13 13,0 0,13 -13,0"
                          fill={palette.fill}
                          stroke={palette.stroke}
                          strokeWidth={2.2}
                        />
                      ) : node.markerShape === "clinic" ? (
                        <rect
                          x={-11}
                          y={-11}
                          width={22}
                          height={22}
                          rx={5}
                          fill={palette.fill}
                          stroke={palette.stroke}
                          strokeWidth={2.2}
                        />
                      ) : node.markerShape === "care_centre" ? (
                        <polygon
                          points="0,-12 11,-6 11,6 0,12 -11,6 -11,-6"
                          fill={palette.fill}
                          stroke={palette.stroke}
                          strokeWidth={2.2}
                        />
                      ) : (
                        <circle
                          r={12}
                          fill={palette.fill}
                          stroke={palette.stroke}
                          strokeWidth={2.2}
                        />
                      )}
                    </g>

                    <g pointerEvents="none" aria-hidden="true">
                      <text
                        y={4}
                        textAnchor="middle"
                        fill={palette.text}
                        className="text-[9px] font-bold"
                      >
                        {node.facility.code.replace("DEMO-", "")}
                      </text>

                      <rect
                        x={-26}
                        y={16}
                        width={52}
                        height={16}
                        rx={4}
                        fill="#FFFFFF"
                        stroke="#CBD5E1"
                      />
                      <text
                        y={27}
                        textAnchor="middle"
                        className="fill-[#0F172A] text-[9px] font-semibold"
                      >
                        {node.facility.code}
                      </text>
                    </g>
                  </g>
                );
              })}
        </svg>

        {remoteNodes.length > 0 && onSwitchToFullNetwork ? (
          <button
            type="button"
            onClick={onSwitchToFullNetwork}
            className="absolute right-4 bottom-3 inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-medium text-[#1E40AF] shadow-sm hover:bg-[#F8FAFC]"
          >
            <Compass className="size-3.5" aria-hidden="true" />
            Include Inter-District Node (DEMO-I)
          </button>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] bg-white px-4 py-2 text-[11px] text-[#475569]">
        <span className="inline-flex items-center gap-1.5">
          <Snowflake className="size-3.5 text-[#0284C7]" aria-hidden="true" />
          Synthetic coordinates only (Metro cluster 23.19–23.35°N, 77.31–77.52°E)
        </span>
        <span>Click any facility node or corridor line to inspect details</span>
      </div>
    </div>
  );
}
