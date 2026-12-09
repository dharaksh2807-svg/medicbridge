"use client";

import * as React from "react";
import { FlaskConical, Play, RefreshCw, ShieldCheck } from "lucide-react";
import type {
  AppliedScenarioMutation,
  FacilityMedicineDelta,
  NetworkEvaluationSummary,
  NetworkSimulationSummaryDelta,
  SimulationComparison,
} from "@/domain/simulation/types";
import { Button } from "@/components/shared/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/shared/card";
import { ErrorBanner } from "@/components/shared/error-state";
import { PageContainer } from "@/components/shared/page-container";
import { ProvenanceBadge, StatusBadge } from "@/components/shared/status-badge";
import { cn, formatMinorCurrency } from "@/components/shared/utils";

interface FacilityOption {
  id: string;
  code: string;
  name: string;
}

interface SimulationOutputSnapshotShape {
  comparison?: Partial<SimulationComparison> & {
    summary?: Record<string, number | undefined>;
  };
  baseline?: { summary?: NetworkEvaluationSummary };
  simulated?: { summary?: NetworkEvaluationSummary };
  appliedMutations?: AppliedScenarioMutation[];
  assumptions?: string[];
  metadata?: {
    label?: string;
    mutatesProductionInventory?: boolean;
    scenarioTypes?: string[];
  };
  [key: string]: unknown;
}

interface SimulationRunSummary {
  id: string;
  runId?: string;
  name: string;
  scenarioType?: string;
  status?: string;
  createdAt: string;
  metadata?: {
    label?: string;
    mutatesProductionInventory?: boolean;
    scenarioTypes?: string[];
  };
  comparison?: Partial<SimulationComparison> & {
    summary?: Record<string, number | undefined>;
  };
  appliedMutations?: AppliedScenarioMutation[];
  assumptions?: string[];
  outputSnapshot?: SimulationOutputSnapshotShape | null;
  results?: {
    comparison?: Partial<SimulationComparison>;
  };
}

export interface SimulatorClientProps {
  facilities: FacilityOption[];
  isAdmin: boolean;
  canRunSimulation?: boolean;
}

function formatSignedDelta(value: number | null | undefined, suffix = ""): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const rounded = Number.isInteger(value) ? String(value) : value.toFixed(2);
  if (value > 0) return `+${rounded}${suffix}`;
  return `${rounded}${suffix}`;
}

function formatNumberOrDash(value: number | null | undefined, decimals = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return Number.isInteger(value) ? String(value) : value.toFixed(decimals);
}

const LEGACY_METRIC_LABELS: Record<string, string> = {
  urgencyTier: "Urgency Tier",
  simulatedOnly: "Simulated Only",
  syntheticLabel: "Dataset Provenance",
  surgeDaysOfSupply: "Surge Days of Supply",
  whatIfDaysOfSupply: "What-If Days of Supply",
  baselineDaysOfSupply: "Baseline Days of Supply",
  operationalInventoryMutated: "Operational Inventory Mutated",
};

function formatLegacyMetricKey(key: string): string {
  if (LEGACY_METRIC_LABELS[key]) return LEGACY_METRIC_LABELS[key];
  return key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function riskTone(tier: string): "critical" | "warning" | "caution" | "healthy" | "neutral" {
  switch (tier) {
    case "CRITICAL":
    case "OUT_OF_STOCK":
    case "IMMINENT_STOCKOUT":
      return "critical";
    case "HIGH":
    case "SAFETY_BREACH":
      return "warning";
    case "MODERATE":
      return "caution";
    case "LOW":
    case "ADEQUATE":
      return "healthy";
    default:
      return "neutral";
  }
}

interface ResolvedSimulationDetails {
  comparison: SimulationOutputSnapshotShape["comparison"] | null;
  networkDelta: NetworkSimulationSummaryDelta | null;
  itemDeltas: FacilityMedicineDelta[];
  impactedKeys: Set<string>;
  baselineSummary: NetworkEvaluationSummary | null;
  simulatedSummary: NetworkEvaluationSummary | null;
  appliedMutations: AppliedScenarioMutation[];
  assumptions: string[];
  mutatesProductionInventory: boolean;
  legacySnapshotEntries: Array<[string, string]>;
}

function resolveSimulationDetails(run: SimulationRunSummary | null): ResolvedSimulationDetails | null {
  if (!run) return null;
  const outputSnap = run.outputSnapshot ?? null;
  const comparison =
    run.comparison ?? outputSnap?.comparison ?? run.results?.comparison ?? null;
  const networkDelta = (comparison?.networkDelta as NetworkSimulationSummaryDelta | undefined) ?? null;
  const itemDeltas = Array.isArray(comparison?.itemDeltas)
    ? (comparison.itemDeltas as FacilityMedicineDelta[])
    : [];
  const impactedKeys = new Set<string>(
    Array.isArray(comparison?.impactedItemKeys) ? comparison.impactedItemKeys : [],
  );
  const appliedMutations =
    run.appliedMutations ??
    (Array.isArray(outputSnap?.appliedMutations) ? outputSnap.appliedMutations : []);
  const assumptions =
    run.assumptions ??
    (Array.isArray(outputSnap?.assumptions) ? outputSnap.assumptions : []);

  const legacySnapshotEntries: Array<[string, string]> = [];
  if (!networkDelta && outputSnap && typeof outputSnap === "object") {
    for (const [k, v] of Object.entries(outputSnap)) {
      if (v === null || v === undefined) continue;
      if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
        legacySnapshotEntries.push([k, String(v)]);
      } else if (k === "summary" && typeof v === "object") {
        for (const [sk, sv] of Object.entries(v as Record<string, unknown>)) {
          if (typeof sv === "string" || typeof sv === "number" || typeof sv === "boolean") {
            legacySnapshotEntries.push([sk, String(sv)]);
          }
        }
      }
    }
  }

  return {
    comparison,
    networkDelta,
    itemDeltas,
    impactedKeys,
    baselineSummary: outputSnap?.baseline?.summary ?? null,
    simulatedSummary: outputSnap?.simulated?.summary ?? null,
    appliedMutations,
    assumptions,
    mutatesProductionInventory:
      run.metadata?.mutatesProductionInventory ??
      outputSnap?.metadata?.mutatesProductionInventory ??
      false,
    legacySnapshotEntries,
  };
}

export function SimulatorClient({
  facilities,
  canRunSimulation = true,
}: SimulatorClientProps) {
  const [runs, setRuns] = React.useState<SimulationRunSummary[]>([]);
  const [runDetailsById, setRunDetailsById] = React.useState<
    Record<string, SimulationRunSummary>
  >({});
  const [selectedRunId, setSelectedRunId] = React.useState<string | null>(null);
  const [showAllItems, setShowAllItems] = React.useState(false);

  const [loading, setLoading] = React.useState(true);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [name, setName] = React.useState("Demand Surge +50% Stress Test");
  const [facilityId, setFacilityId] = React.useState<string>("");
  const [scenarioType, setScenarioType] = React.useState<
    "DEMAND_INCREASE" | "EMERGENCY_CONSUMPTION_INCREASE" | "SUPPLIER_DELIVERY_DELAY"
  >("DEMAND_INCREASE");
  const [multiplier, setMultiplier] = React.useState("1.5");
  const [delayDays, setDelayDays] = React.useState("5");

  const loadRuns = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/simulations", { cache: "no-store" });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        throw new Error(
          body?.error?.message ?? `Failed to load simulations (${res.status}).`,
        );
      }
      const json = (await res.json()) as { data?: unknown };
      if (!Array.isArray(json.data)) {
        throw new Error("Invalid simulation runs payload received from API.");
      }
      const list = json.data as SimulationRunSummary[];
      setRuns(list);
      setSelectedRunId((prev) => prev ?? list[0]?.id ?? null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load simulation runs.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    fetch("/api/v1/simulations", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) {
          const body = (await res.json().catch(() => null)) as {
            error?: { message?: string };
          } | null;
          throw new Error(
            body?.error?.message ?? `Failed to load simulations (${res.status}).`,
          );
        }
        return (await res.json()) as { data?: SimulationRunSummary[] };
      })
      .then((json: { data?: unknown }) => {
        if (cancelled) return;
        if (!Array.isArray(json.data)) {
          throw new Error("Invalid simulation runs payload received from API.");
        }
        const list = json.data as SimulationRunSummary[];
        setRuns(list);
        setSelectedRunId((prev) => prev ?? list[0]?.id ?? null);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(
          err instanceof Error ? err.message : "Failed to load simulation runs.",
        );
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleRunSimulation(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!canRunSimulation) {
      setError("Read-only AUDITOR role cannot create or persist simulation runs.");
      return;
    }

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError("Run Name is required before starting a scenario simulation.");
      return;
    }

    if (scenarioType === "SUPPLIER_DELIVERY_DELAY") {
      const parsedDelay = Number(delayDays);
      if (!Number.isInteger(parsedDelay) || parsedDelay < 1 || parsedDelay > 180) {
        setError("Delay Days must be a whole number between 1 and 180.");
        return;
      }
    } else {
      const parsedMultiplier = Number(multiplier);
      if (
        !Number.isFinite(parsedMultiplier) ||
        parsedMultiplier < 1.01 ||
        parsedMultiplier > 20
      ) {
        setError("Demand Multiplier must be between 1.01 and 20.");
        return;
      }
    }

    setSubmitting(true);
    try {
      const scenario =
        scenarioType === "SUPPLIER_DELIVERY_DELAY"
          ? {
              type: "SUPPLIER_DELIVERY_DELAY" as const,
              delayDays: Number.parseInt(delayDays, 10),
              ...(facilityId ? { facilityIds: [facilityId] } : {}),
            }
          : scenarioType === "EMERGENCY_CONSUMPTION_INCREASE"
            ? {
                type: "EMERGENCY_CONSUMPTION_INCREASE" as const,
                multiplier: Number.parseFloat(multiplier),
                ...(facilityId ? { facilityIds: [facilityId] } : {}),
              }
            : {
                type: "DEMAND_INCREASE" as const,
                multiplier: Number.parseFloat(multiplier),
                ...(facilityId ? { facilityIds: [facilityId] } : {}),
              };

      const res = await fetch("/api/v1/simulations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmedName,
          ...(facilityId ? { facilityId } : {}),
          scenarios: [scenario],
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        throw new Error(
          body?.error?.message ?? `Simulation failed (${res.status}).`,
        );
      }
      const json = (await res.json()) as { data?: SimulationRunSummary };
      if (json.data) {
        const created = json.data;
        setRunDetailsById((prev) => ({ ...prev, [created.id]: created }));
        setSelectedRunId(created.id);
      }
      await loadRuns();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to execute simulation.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  const activeRun = React.useMemo(() => {
    if (!selectedRunId) return null;
    const cached = runDetailsById[selectedRunId];
    const fromList = runs.find((r) => r.id === selectedRunId);
    if (cached && fromList) {
      return {
        ...fromList,
        ...cached,
        outputSnapshot: cached.outputSnapshot ?? fromList.outputSnapshot,
      };
    }
    return cached ?? fromList ?? null;
  }, [runDetailsById, runs, selectedRunId]);

  const resolved = React.useMemo(() => resolveSimulationDetails(activeRun), [activeRun]);

  const visibleDeltas = React.useMemo(() => {
    if (!resolved) return [];
    const base = showAllItems
      ? resolved.itemDeltas
      : resolved.itemDeltas.filter(
          (row) =>
            resolved.impactedKeys.size === 0 ||
            resolved.impactedKeys.has(row.key) ||
            row.stockoutRiskChanged ||
            row.forecastDailyDemandDelta !== 0 ||
            row.suggestedProcurementQtyDelta !== 0,
        );
    return base.slice(0, 50);
  }, [resolved, showAllItems]);

  return (
    <PageContainer
      title="Scenario Simulator"
      description="Run isolated hypothetical what-if stress tests against your authorized inventory snapshot. Operational stock, ledgers, transfers, and purchase orders are never mutated."
      provenance="SIMULATED"
      actions={
        <div className="flex items-center gap-2">
          <ProvenanceBadge provenance="SIMULATED" />
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void loadRuns()}
            disabled={loading}
          >
            <RefreshCw className="mr-1.5 size-4" aria-hidden="true" />
            Refresh
          </Button>
        </div>
      }
    >
      <div className="mb-4 flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs text-blue-900">
        <ShieldCheck className="size-4 shrink-0 text-blue-700" aria-hidden="true" />
        <span>
          <strong>SIMULATED — HYPOTHETICAL WHAT-IF RESULT (NON-OPERATIONAL):</strong>{" "}
          All runs execute on an isolated deep-cloned snapshot of PostgreSQL state and never modify operational inventory.
        </span>
      </div>

      {!canRunSimulation ? (
        <div className="mb-4">
          <ErrorBanner
            tone="caution"
            title="Read-only scope for simulation execution"
            message="AUDITOR principals can inspect permitted simulation runs, but cannot create or persist new SimulationRun records. Server APIs enforce authorization."
          />
        </div>
      ) : null}

      {error ? (
        <div className="mb-4">
          <ErrorBanner title="Simulation Error" message={error} />
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="min-w-0">
          <CardHeader className="flex-col">
            <CardTitle className="flex items-center gap-2 text-base whitespace-normal">
              <FlaskConical className="size-4 shrink-0 text-blue-700" aria-hidden="true" />
              <span>Configure What-If Scenario</span>
            </CardTitle>
            <CardDescription>
              Select a scenario and authorized facility scope to compare baseline vs. simulated outcomes.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleRunSimulation} noValidate className="space-y-4">
              <div>
                <label
                  htmlFor="sim-run-name"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Run Name
                </label>
                <input
                  id="sim-run-name"
                  name="runName"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  disabled={!canRunSimulation || submitting}
                  className="min-w-0 max-w-full w-full rounded-md border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100 disabled:text-slate-600"
                  required
                />
              </div>

              <div>
                <label
                  htmlFor="sim-facility-id"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Facility Scope
                </label>
                <select
                  id="sim-facility-id"
                  name="facilityId"
                  value={facilityId}
                  onChange={(e) => setFacilityId(e.target.value)}
                  disabled={!canRunSimulation || submitting}
                  className="min-w-0 max-w-full w-full rounded-md border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100 disabled:text-slate-600"
                >
                  <option value="">All Authorized Facilities</option>
                  {facilities.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.code} — {f.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="sim-scenario-type"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Scenario Type
                </label>
                <select
                  id="sim-scenario-type"
                  name="scenarioType"
                  value={scenarioType}
                  onChange={(e) =>
                    setScenarioType(
                      e.target.value as
                        | "DEMAND_INCREASE"
                        | "EMERGENCY_CONSUMPTION_INCREASE"
                        | "SUPPLIER_DELIVERY_DELAY",
                    )
                  }
                  disabled={!canRunSimulation || submitting}
                  className="min-w-0 max-w-full w-full rounded-md border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100 disabled:text-slate-600"
                >
                  <option value="DEMAND_INCREASE">Demand Increase (Surge)</option>
                  <option value="EMERGENCY_CONSUMPTION_INCREASE">
                    Emergency Medicine Consumption Surge
                  </option>
                  <option value="SUPPLIER_DELIVERY_DELAY">
                    Supplier Delivery Delay
                  </option>
                </select>
              </div>

              {scenarioType === "SUPPLIER_DELIVERY_DELAY" ? (
                <div>
                  <label
                    htmlFor="sim-delay-days"
                    className="mb-1 block text-xs font-medium text-slate-700"
                  >
                    Delay Days
                  </label>
                  <input
                    id="sim-delay-days"
                    name="delayDays"
                    type="number"
                    min={1}
                    max={180}
                    step={1}
                    value={delayDays}
                    onChange={(e) => setDelayDays(e.target.value)}
                    disabled={!canRunSimulation || submitting}
                    className="min-w-0 max-w-full w-full rounded-md border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100 disabled:text-slate-600"
                    required
                  />
                </div>
              ) : (
                <div>
                  <label
                    htmlFor="sim-multiplier"
                    className="mb-1 block text-xs font-medium text-slate-700"
                  >
                    Demand Multiplier (e.g. 1.5 = +50%)
                  </label>
                  <input
                    id="sim-multiplier"
                    name="multiplier"
                    type="number"
                    step="0.01"
                    min={1.01}
                    max={20}
                    value={multiplier}
                    onChange={(e) => setMultiplier(e.target.value)}
                    disabled={!canRunSimulation || submitting}
                    className="min-w-0 max-w-full w-full rounded-md border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100 disabled:text-slate-600"
                    required
                  />
                </div>
              )}

              <Button type="submit" disabled={!canRunSimulation || submitting}>
                <Play className="mr-1.5 size-4" aria-hidden="true" />
                {!canRunSimulation
                  ? "Read-Only Access"
                  : submitting
                    ? "Running Isolated Simulation..."
                    : "Run Simulation"}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader className="flex-col">
            <CardTitle className="text-base">Persisted Simulation Runs</CardTitle>
            <CardDescription>
              Click any run to inspect its isolated before-vs-after impact snapshot.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {loading ? (
              <p className="text-sm text-slate-600">Loading simulation runs...</p>
            ) : runs.length === 0 ? (
              <p className="text-sm text-slate-600">
                No simulation runs recorded yet. Configure and run a scenario to inspect hypothetical impact.
              </p>
            ) : (
              <ul className="divide-y divide-slate-200 rounded-md border border-slate-200">
                {runs.slice(0, 12).map((run) => {
                  const isSelected = run.id === selectedRunId;
                  return (
                    <li key={run.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedRunId(run.id)}
                        className={cn(
                          "flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-sm transition-colors",
                          isSelected
                            ? "bg-blue-50 text-blue-950"
                            : "hover:bg-slate-50 text-slate-900",
                        )}
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium">{run.name}</p>
                          <p className="mt-0.5 text-[11px] text-slate-600">
                            {run.scenarioType ??
                              run.metadata?.scenarioTypes?.join(", ") ??
                              "SCENARIO"}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <StatusBadge
                            tone="ai"
                            label={isSelected ? "Inspecting" : "View"}
                            compact
                          />
                          <span className="text-xs text-slate-600">
                            {new Date(run.createdAt).toLocaleDateString()}
                          </span>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {activeRun && resolved ? (
        <Card className="mt-6">
          <CardHeader className="flex-wrap gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="text-base">{activeRun.name}</CardTitle>
                <ProvenanceBadge provenance="SIMULATED" compact />
                <StatusBadge
                  tone="healthy"
                  label={
                    resolved.mutatesProductionInventory
                      ? "Check Mutation Policy"
                      : "Production Inventory Untouched"
                  }
                  compact
                />
              </div>
              <CardDescription>
                Before vs. after impact comparison generated at{" "}
                {new Date(activeRun.createdAt).toISOString().slice(0, 19).replace("T", " ")} UTC.
              </CardDescription>
            </div>
          </CardHeader>

          <CardContent className="space-y-5">
            {resolved.networkDelta ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                  <p className="text-[11px] font-medium text-[#64748B]">
                    Projected Stockouts Delta
                  </p>
                  <p className="mb-tabular mt-1 text-lg font-bold text-[#0F172A]">
                    {formatSignedDelta(
                      resolved.networkDelta.projectedStockoutPairCountDelta,
                    )}{" "}
                    SKUs
                  </p>
                  {resolved.baselineSummary && resolved.simulatedSummary ? (
                    <p className="text-[11px] text-[#475569]">
                      {resolved.baselineSummary.projectedStockoutPairCount} →{" "}
                      {resolved.simulatedSummary.projectedStockoutPairCount} pairs
                    </p>
                  ) : null}
                </div>

                <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                  <p className="text-[11px] font-medium text-[#64748B]">
                    Safety Breaches Delta
                  </p>
                  <p className="mb-tabular mt-1 text-lg font-bold text-[#0F172A]">
                    {formatSignedDelta(
                      resolved.networkDelta.safetyStockBreachPairCountDelta,
                    )}{" "}
                    SKUs
                  </p>
                  {resolved.baselineSummary && resolved.simulatedSummary ? (
                    <p className="text-[11px] text-[#475569]">
                      {resolved.baselineSummary.safetyStockBreachPairCount} →{" "}
                      {resolved.simulatedSummary.safetyStockBreachPairCount} pairs
                    </p>
                  ) : null}
                </div>

                <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                  <p className="text-[11px] font-medium text-[#64748B]">
                    Donor Transferable Units Delta
                  </p>
                  <p className="mb-tabular mt-1 text-lg font-bold text-[#0F172A]">
                    {formatSignedDelta(
                      resolved.networkDelta.totalTransferableDonorUnitsDelta,
                    )}
                  </p>
                  {resolved.baselineSummary && resolved.simulatedSummary ? (
                    <p className="text-[11px] text-[#475569]">
                      {resolved.baselineSummary.totalTransferableDonorUnits} →{" "}
                      {resolved.simulatedSummary.totalTransferableDonorUnits} units
                    </p>
                  ) : null}
                </div>

                <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                  <p className="text-[11px] font-medium text-[#64748B]">
                    Suggested Procurement Delta
                  </p>
                  <p className="mb-tabular mt-1 text-lg font-bold text-[#0F172A]">
                    {formatSignedDelta(
                      resolved.networkDelta.totalSuggestedProcurementUnitsDelta,
                      " units",
                    )}
                  </p>
                  <p className="text-[11px] text-[#475569]">
                    Orders delta:{" "}
                    {formatSignedDelta(
                      resolved.networkDelta.procurementOrdersRequiredCountDelta,
                    )}
                    {resolved.networkDelta.totalEstimatedProcurementCostMinorDelta !== null
                      ? ` · Est. ${formatMinorCurrency(
                          resolved.networkDelta.totalEstimatedProcurementCostMinorDelta,
                          "INR",
                        )}`
                      : ""}
                  </p>
                </div>
              </div>
            ) : resolved.legacySnapshotEntries.length > 0 ? (
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {resolved.legacySnapshotEntries.map(([k, v]) => (
                  <div
                    key={k}
                    className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 text-xs"
                  >
                    <p className="text-[11px] font-medium text-[#475569]">
                      {formatLegacyMetricKey(k)}
                    </p>
                    <p className="mb-tabular mt-0.5 font-semibold text-[#0F172A]">
                      {v}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#64748B]">
                This saved simulation summary contains metadata only without item-level deltas.
              </p>
            )}

            {resolved.appliedMutations.length > 0 ? (
              <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs">
                <p className="font-semibold text-[#0F172A]">Applied Hypothetical Mutations</p>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[#334155]">
                  {resolved.appliedMutations.map((mut, idx) => (
                    <li key={`${mut.scenarioType}-${idx}`}>
                      <span className="mb-mono font-semibold text-[#1E40AF]">
                        {mut.scenarioType}
                      </span>
                      : {mut.summary}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {resolved.itemDeltas.length > 0 ? (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[#0F172A]">
                    Facility-Medicine Impact Breakdown ({visibleDeltas.length} shown of{" "}
                    {resolved.itemDeltas.length})
                  </p>
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() => setShowAllItems((prev) => !prev)}
                  >
                    {showAllItems ? "Show Impacted Only" : "Show All Pairs"}
                  </Button>
                </div>

                <div className="overflow-x-auto rounded-md border border-[#E2E8F0]">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="bg-[#F8FAFC] text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]">
                      <tr className="border-b border-[#E2E8F0]">
                        <th className="px-3 py-2">Facility &amp; Medicine</th>
                        <th className="px-3 py-2 text-right">ADU (Before → After)</th>
                        <th className="px-3 py-2 text-right">DoS (Before → After)</th>
                        <th className="px-3 py-2">Risk Shift</th>
                        <th className="px-3 py-2 text-right">Procure Qty Δ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {visibleDeltas.map((row) => (
                        <tr key={row.key} className="hover:bg-[#F8FAFC]">
                          <td className="px-3 py-2">
                            <p className="font-semibold text-[#0F172A]">
                              {row.medicineName}
                            </p>
                            <p className="text-[11px] text-[#64748B]">
                              {row.facilityName} · Usable {row.usableStockBefore} →{" "}
                              {row.usableStockAfter}
                            </p>
                          </td>
                          <td className="mb-tabular px-3 py-2 text-right">
                            {formatNumberOrDash(row.forecastDailyDemandBefore)} →{" "}
                            <span className="font-semibold text-[#0F172A]">
                              {formatNumberOrDash(row.forecastDailyDemandAfter)}
                            </span>
                          </td>
                          <td className="mb-tabular px-3 py-2 text-right">
                            {formatNumberOrDash(row.daysOfSupplyBefore)}d →{" "}
                            <span className="font-semibold text-[#0F172A]">
                              {formatNumberOrDash(row.daysOfSupplyAfter)}d
                            </span>
                          </td>
                          <td className="px-3 py-2">
                            <div className="flex flex-wrap items-center gap-1">
                              <StatusBadge
                                tone={riskTone(row.stockoutRiskBefore)}
                                label={row.stockoutRiskBefore.replace(/_/g, " ")}
                                compact
                              />
                              <span className="text-[#64748B]">→</span>
                              <StatusBadge
                                tone={riskTone(row.stockoutRiskAfter)}
                                label={row.stockoutRiskAfter.replace(/_/g, " ")}
                                compact
                              />
                            </div>
                          </td>
                          <td className="mb-tabular px-3 py-2 text-right font-semibold text-[#0F172A]">
                            {formatSignedDelta(row.suggestedProcurementQtyDelta)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}

            {resolved.assumptions.length > 0 ? (
              <div className="border-t border-[#E2E8F0] pt-3 text-[11px] text-[#64748B]">
                <span className="font-semibold text-[#475569]">Assumptions: </span>
                {resolved.assumptions.join(" · ")}
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}
    </PageContainer>
  );
}
