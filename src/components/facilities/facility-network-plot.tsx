"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowUpRight, Compass, MapPin, Snowflake } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/shared/card";
import { StatusBadge } from "@/components/shared/status-badge";
import { ProvenanceBadge } from "@/components/shared/status-badge";
import { cn } from "@/components/shared/utils";
import {
  FacilityHealthBadge,
  FacilityTypeBadge,
  ShortageIndicatorBadge,
  SurplusIndicatorBadge,
} from "./facility-badges";
import type { FacilityDirectoryRecord, FacilityHealthStatus } from "./types";

const HEALTH_FILL: Record<FacilityHealthStatus, string> = {
  CRITICAL: "#DC2626",
  AT_RISK: "#D97706",
  SURPLUS: "#0284C7",
  HEALTHY: "#16A34A",
};

interface FacilityNetworkPlotProps {
  records: FacilityDirectoryRecord[];
  selectedFacilityId?: string | null;
  onSelectFacility?: (facilityId: string) => void;
  className?: string;
}

/**
 * Accessible simulated-coordinate network plot.
 * Focuses on the metro cluster (23.18–23.38°N, 77.29–77.55°E) while surfacing
 * long-haul inter-district facilities (e.g. DEMO-I) in an explicit corridor inset
 * so regional nodes remain cleanly clickable without squashing metro markers.
 */
export function FacilityNetworkPlot({
  records,
  selectedFacilityId,
  onSelectFacility,
  className,
}: FacilityNetworkPlotProps) {
  const [hoveredId, setHoveredId] = React.useState<string | null>(null);

  const metroNodes = React.useMemo(
    () =>
      records.filter((r) => {
        const lat = r.facility.latitude;
        const lng = r.facility.longitude;
        return (
          lat !== null &&
          lng !== null &&
          lat >= 23.0 &&
          lat <= 23.6 &&
          lng >= 77.0 &&
          lng <= 78.0
        );
      }),
    [records],
  );

  const remoteNodes = React.useMemo(
    () =>
      records.filter((r) => {
        const lat = r.facility.latitude;
        const lng = r.facility.longitude;
        return (
          lat !== null &&
          lng !== null &&
          !(lat >= 23.0 && lat <= 23.6 && lng >= 77.0 && lng <= 78.0)
        );
      }),
    [records],
  );

  const activeId = hoveredId ?? selectedFacilityId ?? metroNodes[0]?.facility.id ?? records[0]?.facility.id ?? null;
  const activeRecord =
    records.find((r) => r.facility.id === activeId) ?? records[0] ?? null;

  const minLat = 23.18;
  const maxLat = 23.37;
  const minLng = 77.29;
  const maxLng = 77.55;

  function projectPoint(lat: number, lng: number): { x: number; y: number } {
    const xRatio = (lng - minLng) / (maxLng - minLng);
    const yRatio = (maxLat - lat) / (maxLat - minLat);
    return {
      x: Math.max(36, Math.min(484, 36 + xRatio * 448)),
      y: Math.max(32, Math.min(268, 32 + yRatio * 236)),
    };
  }

  return (
    <Card className={cn("flex flex-col", className)}>
      <CardHeader className="pb-3">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Compass className="size-4 text-[#1E40AF]" aria-hidden="true" />
            <span>Facility Coordinate Plot</span>
          </CardTitle>
          <CardDescription>
            Simulated metro cluster geometry & inter-district corridor nodes
          </CardDescription>
        </div>
        <ProvenanceBadge provenance="SIMULATED" compact />
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="relative overflow-hidden rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]">
          <svg
            viewBox="0 0 520 300"
            role="img"
            aria-label="Simulated facility geographic plot showing hospitals, clinics, and regional depot"
            className="h-[260px] w-full select-none"
          >
            {/* Subtle Coordinate Grid */}
            {[60, 120, 180, 240].map((y) => (
              <line
                key={`h-${y}`}
                x1={20}
                y1={y}
                x2={500}
                y2={y}
                stroke="#E2E8F0"
                strokeDasharray="4 4"
                strokeWidth={1}
              />
            ))}
            {[100, 200, 300, 400].map((x) => (
              <line
                key={`v-${x}`}
                x1={x}
                y1={16}
                x2={x}
                y2={284}
                stroke="#E2E8F0"
                strokeDasharray="4 4"
                strokeWidth={1}
              />
            ))}

            {/* Key Simulated Supply Corridors */}
            {(() => {
              const findPt = (code: string) => {
                const match = metroNodes.find((n) => n.facility.code === code);
                if (
                  !match ||
                  match.facility.latitude === null ||
                  match.facility.longitude === null
                )
                  return null;
                return projectPoint(
                  match.facility.latitude,
                  match.facility.longitude,
                );
              };
              const a = findPt("DEMO-A");
              const b = findPt("DEMO-B");
              const c = findPt("DEMO-C");
              const d = findPt("DEMO-D");
              const f = findPt("DEMO-F");
              const corridors = [
                a && b ? { id: "b-a", from: b, to: a } : null,
                a && c ? { id: "c-a", from: c, to: a } : null,
                a && d ? { id: "d-a", from: d, to: a } : null,
                f && d ? { id: "d-f", from: d, to: f } : null,
              ].filter((item): item is { id: string; from: { x: number; y: number }; to: { x: number; y: number } } => Boolean(item));

              return corridors.map((corridor) => (
                <line
                  key={corridor.id}
                  x1={corridor.from.x}
                  y1={corridor.from.y}
                  x2={corridor.to.x}
                  y2={corridor.to.y}
                  stroke="#94A3B8"
                  strokeDasharray="5 4"
                  strokeWidth={1.5}
                />
              ));
            })()}

            {/* Metro Cluster Markers */}
            {metroNodes.map((record) => {
              const lat = record.facility.latitude;
              const lng = record.facility.longitude;
              if (typeof lat !== "number" || typeof lng !== "number") return null;
              const { x, y } = projectPoint(lat, lng);
              const hasAuthoritativeHealth =
                record.isInUserScope &&
                (record.metricsState === undefined ||
                  record.metricsState === "authoritative");
              const fill = hasAuthoritativeHealth
                ? HEALTH_FILL[record.healthStatus]
                : "#64748B";
              const isSelected = activeRecord?.facility.id === record.facility.id;
              const isDepot = record.facility.type.includes("DEPOT");
              const isClinic =
                record.facility.type.includes("CLINIC") ||
                record.facility.type.includes("CENTRE");

              return (
                <g
                  key={record.facility.id}
                  transform={`translate(${x}, ${y})`}
                  role="button"
                  tabIndex={0}
                  aria-label={
                    hasAuthoritativeHealth
                      ? `${record.facility.code} ${record.facility.name}, ${record.healthStatus}`
                      : `${record.facility.code} ${record.facility.name}, ${record.isInUserScope ? "Pending metrics" : "Scope Restricted"}`
                  }
                  onClick={() => {
                    setHoveredId(record.facility.id);
                    onSelectFacility?.(record.facility.id);
                  }}
                  onMouseEnter={() => setHoveredId(record.facility.id)}
                  onFocus={() => setHoveredId(record.facility.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setHoveredId(record.facility.id);
                      onSelectFacility?.(record.facility.id);
                    }
                  }}
                  className="cursor-pointer outline-none"
                >
                  {isSelected ? (
                    <circle
                      r={14}
                      fill="none"
                      stroke="#2563EB"
                      strokeWidth={2}
                      strokeDasharray="3 2"
                    />
                  ) : null}

                  {isDepot ? (
                    <polygon
                      points="0,-9 9,0 0,9 -9,0"
                      fill={fill}
                      stroke="#FFFFFF"
                      strokeWidth={2}
                    />
                  ) : isClinic ? (
                    <rect
                      x={-7}
                      y={-7}
                      width={14}
                      height={14}
                      rx={2}
                      fill={fill}
                      stroke="#FFFFFF"
                      strokeWidth={2}
                    />
                  ) : (
                    <circle
                      r={8}
                      fill={fill}
                      stroke="#FFFFFF"
                      strokeWidth={2}
                    />
                  )}

                  <text
                    x={0}
                    y={
                      record.facility.code === "DEMO-F" ||
                      record.facility.code === "DEMO-C"
                        ? 19
                        : -12
                    }
                    textAnchor="middle"
                    className="fill-[#0F172A] text-[10px] font-bold"
                  >
                    {record.facility.code}
                  </text>
                </g>
              );
            })}
          </svg>

          {/* Remote Inter-District Callout */}
          {remoteNodes.length > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] bg-white px-3 py-2 text-xs">
              <span className="font-medium text-[#475569]">
                Inter-District Corridor:
              </span>
              <div className="flex flex-wrap gap-1.5">
                {remoteNodes.map((node) => (
                  <button
                    key={node.facility.id}
                    type="button"
                    onClick={() => {
                      setHoveredId(node.facility.id);
                      onSelectFacility?.(node.facility.id);
                    }}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium transition-colors",
                      activeRecord?.facility.id === node.facility.id
                        ? "border-[#2563EB] bg-[#EFF6FF] text-[#1E40AF]"
                        : "border-[#CBD5E1] bg-[#F8FAFC] text-[#0F172A] hover:bg-[#F1F5F9]",
                    )}
                  >
                    <MapPin className="size-3 text-[#0284C7]" aria-hidden="true" />
                    <span className="mb-mono font-semibold">{node.facility.code}</span>
                    <span className="text-[#64748B]">
                      ({node.facility.latitude?.toFixed(2)}°, {node.facility.longitude?.toFixed(2)}°)
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>

        {/* Shape + Status Legend */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-[#475569]">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-[#475569]" aria-hidden="true" />
            Hospital
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-[2px] bg-[#475569]" aria-hidden="true" />
            Clinic / PHC
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rotate-45 bg-[#475569]" aria-hidden="true" />
            Regional Depot
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-[#DC2626]" aria-hidden="true" />
            Critical
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-[#D97706]" aria-hidden="true" />
            At Risk
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-[#0284C7]" aria-hidden="true" />
            Surplus
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-[#16A34A]" aria-hidden="true" />
            Healthy
          </span>
        </div>

        {/* Selected Node Inspector */}
        {activeRecord ? (
          <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mb-mono text-xs font-bold text-[#1E40AF]">
                    {activeRecord.facility.code}
                  </span>
                  <FacilityTypeBadge type={activeRecord.facility.type} compact />
                  {!activeRecord.isInUserScope ? (
                    <StatusBadge tone="neutral" label="Scope Restricted" compact />
                  ) : activeRecord.metricsState === "loading" ? (
                    <StatusBadge tone="neutral" label="Loading..." compact />
                  ) : activeRecord.metricsState === "unavailable" ? (
                    <StatusBadge tone="neutral" label="Unavailable" compact />
                  ) : (
                    <FacilityHealthBadge status={activeRecord.healthStatus} compact />
                  )}
                </div>
                <p className="mt-1 text-sm font-semibold text-[#0F172A]">
                  {activeRecord.facility.name}
                </p>
                <p className="text-xs text-[#64748B]">
                  {activeRecord.region} ·{" "}
                  {activeRecord.facility.latitude?.toFixed(4)}° N,{" "}
                  {activeRecord.facility.longitude?.toFixed(4)}° E
                </p>
              </div>
              <Link
                href={`/facilities/${activeRecord.facility.id}`}
                className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1E40AF] hover:bg-[#EFF6FF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
              >
                <span>Open Facility</span>
                <ArrowUpRight className="size-3.5" aria-hidden="true" />
              </Link>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              {!activeRecord.isInUserScope ? (
                <span className="text-xs text-[#64748B]">
                  Authorised facility scope required for operational indicators
                </span>
              ) : activeRecord.metricsState === "loading" ? (
                <span className="text-xs text-[#64748B]">
                  Loading operational metrics...
                </span>
              ) : activeRecord.metricsState === "unavailable" ? (
                <span className="text-xs text-[#64748B]">
                  Operational metrics unavailable
                </span>
              ) : (
                <>
                  <ShortageIndicatorBadge
                    criticalCount={activeRecord.criticalShortageCount}
                    highCount={activeRecord.highShortageCount}
                    compact
                  />
                  {activeRecord.surplusMetricsAvailable !== false ? (
                    <SurplusIndicatorBadge
                      surplusUnits={activeRecord.surplusTotalUnits}
                      surplusSkuCount={activeRecord.surplusSkuCount}
                      compact
                    />
                  ) : null}
                </>
              )}
              {activeRecord.hasColdChain ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#075985]">
                  <Snowflake className="size-3" aria-hidden="true" />
                  2–8°C Cold Chain
                </span>
              ) : null}
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
