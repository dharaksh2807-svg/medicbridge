"use client";

import * as React from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CheckCircle2,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/shared/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/shared/card";
import {
  ColdChainBadge,
  ProvenanceBadge,
  RouteSourceBadge,
  StatusBadge,
} from "@/components/shared/status-badge";
import { cn, formatMinorCurrency } from "@/components/shared/utils";
import {
  explainRejectionCode,
  formatDeadlineMargin,
  formatMinutesDuration,
} from "./api-client";
import {
  FeasibilityStatusBadge,
  ReasonCodeTag,
  ShelfLifeEligibilityBadge,
} from "./redistribution-badges";
import type {
  CandidateDisplayDetails,
  DonorCandidateDTO,
  RecipientOperationalContext,
} from "./types";

type VisualSortKey = "backend_rank" | "road_distance" | "eta" | "total_cost";
type VisualSortDirection = "asc" | "desc";

export interface CandidateComparisonTableProps {
  candidates: DonorCandidateDTO[];
  candidateDetails: Record<string, CandidateDisplayDetails>;
  recommendedDonorId: string | null;
  selectedDonorId: string | null;
  requiredQuantity: number;
  unitOfMeasure: string;
  recipientContext: RecipientOperationalContext;
  onSelectDonor: (donorFacilityId: string) => void;
}

export function CandidateComparisonTable({
  candidates,
  candidateDetails,
  recommendedDonorId,
  selectedDonorId,
  requiredQuantity,
  unitOfMeasure,
  recipientContext,
  onSelectDonor,
}: CandidateComparisonTableProps) {
  const [sortKey, setSortKey] = React.useState<VisualSortKey>("backend_rank");
  const [sortDir, setSortDir] = React.useState<VisualSortDirection>("asc");

  // Default order strictly preserves backend candidate array order.
  // Visual column sorting is clearly labelled and never alters backend ranking.
  const displayedCandidates = React.useMemo(() => {
    if (sortKey === "backend_rank") return candidates;
    const copy = [...candidates];
    copy.sort((a, b) => {
      const av =
        sortKey === "road_distance"
          ? a.route.roadDistanceKm
          : sortKey === "eta"
            ? a.transport.totalEtaMinutes
            : a.cost.totalCostMinor;
      const bv =
        sortKey === "road_distance"
          ? b.route.roadDistanceKm
          : sortKey === "eta"
            ? b.transport.totalEtaMinutes
            : b.cost.totalCostMinor;
      if (av === null && bv === null) return 0;
      if (av === null) return 1;
      if (bv === null) return -1;
      const cmp = av - bv;
      return sortDir === "asc" ? cmp : -cmp;
    });
    return copy;
  }, [candidates, sortKey, sortDir]);

  const rejectedCandidates = React.useMemo(
    () => candidates.filter((c) => !c.feasible),
    [candidates],
  );

  function toggleVisualSort(nextKey: Exclude<VisualSortKey, "backend_rank">) {
    if (sortKey !== nextKey) {
      setSortKey(nextKey);
      setSortDir("asc");
    } else if (sortDir === "asc") {
      setSortDir("desc");
    } else {
      setSortKey("backend_rank");
      setSortDir("asc");
    }
  }

  function renderSortIcon(key: Exclude<VisualSortKey, "backend_rank">) {
    if (sortKey !== key) {
      return <ArrowUpDown className="size-3.5 text-[#94A3B8]" aria-hidden="true" />;
    }
    return sortDir === "asc" ? (
      <ArrowUp className="size-3.5 text-[#0F766E]" aria-hidden="true" />
    ) : (
      <ArrowDown className="size-3.5 text-[#0F766E]" aria-hidden="true" />
    );
  }

  return (
    <div className="min-w-0 space-y-4">
      <Card>
        <CardHeader className="flex-wrap">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle>Candidate Donor Comparison ({candidates.length})</CardTitle>
              <ProvenanceBadge provenance="SIMULATED" compact />
            </div>
            <CardDescription>
              Side-by-side comparison across transferable surplus, FEFO batches, expiry
              eligibility, Haversine vs. road distance, ETA vs. deadline margin, and simulated INR
              transport costs.
            </CardDescription>
          </div>
          <CardAction>
            {sortKey !== "backend_rank" ? (
              <Button
                variant="outline"
                size="xs"
                onClick={() => {
                  setSortKey("backend_rank");
                  setSortDir("asc");
                }}
              >
                <RotateCcw className="size-3" aria-hidden="true" />
                Restore Backend Rank
              </Button>
            ) : null}
          </CardAction>
        </CardHeader>

        <CardContent className="space-y-3 p-4">
          {sortKey !== "backend_rank" ? (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#BAE6FD] bg-[#F0F9FF] px-3 py-2 text-xs text-[#075985]"
            >
              <span>
                Visual column sort active ({sortKey.replace("_", " ")} {sortDir}). Backend
                recommendation ranking is computed server-side and remains unchanged.
              </span>
            </div>
          ) : null}

          {candidates.length === 0 ? (
            <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-4 text-xs text-[#991B1B]">
              No candidate donors returned by the backend recommendation service for this item.
            </div>
          ) : (
            <>
              {/* Desktop / Tablet Comparison Table */}
              <div className="hidden overflow-x-auto rounded-lg border border-[#E2E8F0] md:block">
                <table
                  className="w-full border-collapse text-left text-xs"
                  data-testid="candidate-comparison-table"
                >
                  <thead className="bg-[#F1F5F9] text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]">
                    <tr className="border-b border-[#E2E8F0]">
                      <th scope="col" className="px-3 py-2.5">
                        Donor &amp; Rank
                      </th>
                      <th scope="col" className="px-3 py-2.5 text-right">
                        Transferable
                      </th>
                      <th scope="col" className="px-3 py-2.5">
                        FEFO Batch &amp; Shelf Life
                      </th>
                      <th scope="col" className="px-3 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => toggleVisualSort("road_distance")}
                          className="inline-flex items-center gap-1 font-semibold uppercase tracking-[0.04em] hover:text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                        >
                          <span>Distance</span>
                          {renderSortIcon("road_distance")}
                        </button>
                      </th>
                      <th scope="col" className="px-3 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => toggleVisualSort("eta")}
                          className="inline-flex items-center gap-1 font-semibold uppercase tracking-[0.04em] hover:text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                        >
                          <span>ETA &amp; Margin</span>
                          {renderSortIcon("eta")}
                        </button>
                      </th>
                      <th scope="col" className="px-3 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => toggleVisualSort("total_cost")}
                          className="inline-flex items-center gap-1 font-semibold uppercase tracking-[0.04em] hover:text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                        >
                          <span>Cost (INR)</span>
                          {renderSortIcon("total_cost")}
                        </button>
                      </th>
                      <th scope="col" className="px-3 py-2.5">
                        Status / Rejection Reason
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] bg-white">
                    {displayedCandidates.map((candidate) => {
                      const donorId = candidate.donorFacility.id;
                      const details = candidateDetails[donorId];
                      const isRecommended = recommendedDonorId === donorId;
                      const isSelected = selectedDonorId === donorId;
                      const feasibleIndex = candidates
                        .filter((c) => c.feasible)
                        .findIndex((c) => c.donorFacility.id === donorId);

                      return (
                        <tr
                          key={donorId}
                          data-testid={`candidate-row-${candidate.donorFacility.code}`}
                          className={cn(
                            "align-top transition-colors",
                            isSelected
                              ? "bg-[#F0FDFA]"
                              : candidate.feasible
                                ? "hover:bg-[#F8FAFC]"
                                : "bg-[#FEF2F2]/35",
                          )}
                        >
                          {/* Donor & Rank */}
                          <td className="px-3 py-3">
                            <div className="space-y-1.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                {isRecommended ? (
                                  <StatusBadge
                                    tone="healthy"
                                    label="#1 Recommended"
                                    icon={Sparkles}
                                    compact
                                  />
                                ) : candidate.feasible ? (
                                  <StatusBadge
                                    tone="surplus"
                                    label={`Alt #${feasibleIndex + 1}`}
                                    compact
                                  />
                                ) : (
                                  <StatusBadge
                                    tone="critical"
                                    label="Rejected"
                                    icon={XCircle}
                                    compact
                                  />
                                )}
                                {candidate.rankScore !== null ? (
                                  <span className="mb-tabular rounded bg-[#F1F5F9] px-1.5 py-0.5 text-[11px] font-semibold text-[#334155]">
                                    Score {candidate.rankScore.toFixed(2)}
                                  </span>
                                ) : null}
                              </div>

                              <div>
                                <p className="font-semibold text-[#0F172A]">
                                  <span className="mb-mono">
                                    {candidate.donorFacility.code}
                                  </span>{" "}
                                  · {candidate.donorFacility.name}
                                </p>
                                <div className="mt-1 flex flex-wrap items-center gap-1">
                                  {candidate.donorFacility.storageCapabilities.includes(
                                    "COLD_CHAIN",
                                  ) ? (
                                    <ColdChainBadge requirement="COLD_CHAIN" compact />
                                  ) : null}
                                  {details ? (
                                    <span className="text-[11px] text-[#475569]">
                                      Post-transfer: {details.donorPostTransferUsable} vs{" "}
                                      {details.donorSafetyStockQuantity} floor
                                    </span>
                                  ) : null}
                                </div>
                              </div>

                              {candidate.feasible ? (
                                <Button
                                  variant={isSelected ? "default" : "outline"}
                                  size="xs"
                                  onClick={() => onSelectDonor(donorId)}
                                >
                                  {isSelected ? "Selected Donor" : "Select Donor"}
                                </Button>
                              ) : null}
                            </div>
                          </td>

                          {/* Transferable Qty */}
                          <td className="mb-tabular px-3 py-3 text-right">
                            {candidate.feasible ? (
                              <div className="space-y-0.5">
                                <p className="text-sm font-bold text-[#0F172A]">
                                  {candidate.transferableQuantity}
                                </p>
                                <p className="text-[11px] text-[#475569]">
                                  of {requiredQuantity} {unitOfMeasure}
                                </p>
                                {candidate.transferableQuantity < requiredQuantity ? (
                                  <p className="text-[11px] font-medium text-[#9A3412]">
                                    Partial ({requiredQuantity - candidate.transferableQuantity}{" "}
                                    short)
                                  </p>
                                ) : (
                                  <p className="text-[11px] font-medium text-[#166534]">
                                    Full need covered
                                  </p>
                                )}
                              </div>
                            ) : (
                              <div className="space-y-0.5">
                                <p className="text-sm font-bold text-[#991B1B]">0</p>
                                <p className="text-[11px] text-[#475569]">
                                  Ineligible
                                </p>
                              </div>
                            )}
                          </td>

                          {/* FEFO Batch & Expiry Eligibility */}
                          <td className="px-3 py-3">
                            <div className="space-y-1.5">
                              {details?.batchDetails.length ? (
                                details.batchDetails.map((b) => (
                                  <div
                                    key={b.batchId}
                                    className="rounded border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1"
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="mb-mono font-semibold text-[#0F766E]">
                                        {b.batchNumber}
                                      </span>
                                      <span className="mb-tabular font-semibold text-[#0F172A]">
                                        {b.quantity > 0 ? `${b.quantity} u` : "Excluded"}
                                      </span>
                                    </div>
                                    <p className="mb-tabular text-[11px] text-[#475569]">
                                      Exp {b.expiryDate} (
                                      {b.remainingShelfLifeDaysAtArrival ?? "?"}d left)
                                    </p>
                                  </div>
                                ))
                              ) : candidate.batchAllocations.length ? (
                                candidate.batchAllocations.map((alloc) => (
                                  <p
                                    key={alloc.batchId}
                                    className="mb-mono text-[11px] text-[#0F172A]"
                                  >
                                    {alloc.batchId.slice(0, 8)} · {alloc.quantity} u · exp{" "}
                                    {alloc.expiryDate}
                                  </p>
                                ))
                              ) : (
                                <span className="text-[11px] text-[#475569]">
                                  {candidate.feasible && candidate.transferableQuantity > 0
                                    ? "Cross-facility batch IDs redacted"
                                    : "No eligible FEFO allocation"}
                                </span>
                              )}

                              <ShelfLifeEligibilityBadge
                                eligible={details?.shelfLifeEligible ?? null}
                                remainingDays={
                                  details?.remainingShelfLifeDaysAtArrival ?? null
                                }
                                minDays={recipientContext.minRemainingShelfLifeDays}
                                evaluated={
                                  candidate.batchAllocations.length > 0 ||
                                  candidate.rejectionCodes.some((c) =>
                                    c.includes("SHELF_LIFE"),
                                  )
                                }
                                compact
                              />
                            </div>
                          </td>

                          {/* Distance Comparison */}
                          <td className="mb-tabular px-3 py-3 text-right">
                            <div className="space-y-1">
                              <p className="font-semibold text-[#0F172A]">
                                {candidate.route.roadDistanceKm !== null
                                  ? `${candidate.route.roadDistanceKm.toFixed(1)} km road`
                                  : "Road Unknown"}
                              </p>
                              <p className="text-[11px] text-[#475569]">
                                {candidate.route.straightLineDistanceKm !== null
                                  ? `${candidate.route.straightLineDistanceKm.toFixed(2)} km straight`
                                  : "Straight-line N/A"}
                              </p>
                              {details?.detourRatio ? (
                                <p className="text-[11px] text-[#475569]">
                                  Detour {details.detourRatio.toFixed(2)}x
                                </p>
                              ) : null}
                              <div className="flex justify-end">
                                <RouteSourceBadge source={candidate.route.source} compact />
                              </div>
                            </div>
                          </td>

                          {/* ETA & Deadline Margin */}
                          <td className="mb-tabular px-3 py-3 text-right">
                            <div className="space-y-1">
                              <p className="font-semibold text-[#0F172A]">
                                {formatMinutesDuration(candidate.transport.totalEtaMinutes)}
                              </p>
                              <p
                                className={cn(
                                  "text-[11px] font-semibold",
                                  candidate.transport.feasibility === "LATE"
                                    ? "text-[#991B1B]"
                                    : candidate.transport.feasibility === "ON_TIME"
                                      ? "text-[#166534]"
                                      : "text-[#854D0E]",
                                )}
                              >
                                {formatDeadlineMargin(
                                  candidate.transport.deadlineMarginMinutes,
                                )}
                              </p>
                              <div className="flex justify-end">
                                <FeasibilityStatusBadge
                                  feasibility={candidate.transport.feasibility}
                                  compact
                                />
                              </div>
                            </div>
                          </td>

                          {/* Transport Cost */}
                          <td className="mb-tabular px-3 py-3 text-right">
                            <div className="space-y-0.5">
                              <p className="font-semibold text-[#0F172A]">
                                {formatMinorCurrency(
                                  candidate.cost.totalCostMinor,
                                  candidate.cost.currency,
                                )}
                              </p>
                              <p className="text-[11px] text-[#475569]">
                                {candidate.cost.costPerUnitMinor !== null
                                  ? `${formatMinorCurrency(candidate.cost.costPerUnitMinor, candidate.cost.currency)}/unit`
                                  : "Per-unit N/A"}
                              </p>
                              {candidate.cost.coldChainCostMinor > 0 ? (
                                <p className="text-[10px] font-medium text-[#075985]">
                                  Incl.{" "}
                                  {formatMinorCurrency(
                                    candidate.cost.coldChainCostMinor,
                                    candidate.cost.currency,
                                  )}{" "}
                                  cold chain
                                </p>
                              ) : null}
                            </div>
                          </td>

                          {/* Status / Rejection Reason */}
                          <td className="px-3 py-3">
                            {candidate.feasible ? (
                              <div className="space-y-1">
                                <div className="inline-flex items-center gap-1 font-semibold text-[#166534]">
                                  <CheckCircle2 className="size-3.5" aria-hidden="true" />
                                  <span>Eligible</span>
                                </div>
                                {details?.expiryRescueUnits ? (
                                  <p className="text-[11px] text-[#075985]">
                                    Rescues {details.expiryRescueUnits} expiring units
                                  </p>
                                ) : null}
                                {details?.rankFactorLabels.slice(0, 2).map((factor) => (
                                  <p key={factor.key} className="text-[11px] text-[#475569]">
                                    {factor.label}
                                  </p>
                                ))}
                              </div>
                            ) : (
                              <div className="space-y-1.5">
                                <div className="flex flex-wrap gap-1">
                                  {candidate.rejectionCodes.map((code) => (
                                    <ReasonCodeTag key={code} code={code} tone="critical" />
                                  ))}
                                </div>
                                <p className="text-[11px] leading-4 text-[#991B1B]">
                                  {details?.rejectionExplanations[0] ??
                                    candidate.rejectionCodes
                                      .map((c) => explainRejectionCode(c))
                                      .join(" ")}
                                </p>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Card Comparison List */}
              <div className="space-y-3 md:hidden">
                {displayedCandidates.map((candidate) => {
                  const donorId = candidate.donorFacility.id;
                  const details = candidateDetails[donorId];
                  const isRecommended = recommendedDonorId === donorId;
                  const isSelected = selectedDonorId === donorId;
                  return (
                    <div
                      key={donorId}
                      className={cn(
                        "space-y-2.5 rounded-lg border p-3.5 text-xs",
                        isSelected
                          ? "border-[#0F766E] bg-[#F0FDFA]/60"
                          : candidate.feasible
                            ? "border-[#E2E8F0] bg-white"
                            : "border-[#FECACA] bg-[#FEF2F2]/40",
                      )}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="font-semibold text-[#0F172A]">
                            <span className="mb-mono">{candidate.donorFacility.code}</span> ·{" "}
                            {candidate.donorFacility.name}
                          </p>
                        </div>
                        {isRecommended ? (
                          <StatusBadge tone="healthy" label="#1 Recommended" compact />
                        ) : candidate.feasible ? (
                          <StatusBadge tone="surplus" label="Feasible Alt" compact />
                        ) : (
                          <StatusBadge tone="critical" label="Rejected" compact />
                        )}
                      </div>

                      <div className="mb-tabular grid grid-cols-2 gap-2 text-[11px]">
                        <div>
                          <span className="text-[#64748B]">Transferable</span>
                          <p className="font-semibold text-[#0F172A]">
                            {candidate.transferableQuantity} / {requiredQuantity} {unitOfMeasure}
                          </p>
                        </div>
                        <div>
                          <span className="text-[#64748B]">Distance</span>
                          <p className="font-semibold text-[#0F172A]">
                            {candidate.route.roadDistanceKm ?? "—"} km road (
                            {candidate.route.straightLineDistanceKm ?? "—"} km straight)
                          </p>
                        </div>
                        <div>
                          <span className="text-[#64748B]">ETA / Margin</span>
                          <p className="font-semibold text-[#0F172A]">
                            {formatMinutesDuration(candidate.transport.totalEtaMinutes)} ·{" "}
                            {formatDeadlineMargin(candidate.transport.deadlineMarginMinutes)}
                          </p>
                        </div>
                        <div>
                          <span className="text-[#64748B]">Simulated Cost</span>
                          <p className="font-semibold text-[#0F172A]">
                            {formatMinorCurrency(
                              candidate.cost.totalCostMinor,
                              candidate.cost.currency,
                            )}
                          </p>
                        </div>
                      </div>

                      {!candidate.feasible ? (
                        <div className="rounded border border-[#FECACA] bg-white p-2 text-[11px] text-[#991B1B]">
                          {details?.rejectionExplanations.join(" ") ||
                            candidate.rejectionCodes
                              .map((c) => explainRejectionCode(c))
                              .join(" ")}
                        </div>
                      ) : (
                        <Button
                          variant={isSelected ? "default" : "outline"}
                          size="xs"
                          className="w-full"
                          onClick={() => onSelectDonor(donorId)}
                        >
                          {isSelected ? "Selected Donor" : "Select This Donor"}
                        </Button>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Dedicated Rejection Diagnostics Card */}
      {rejectedCandidates.length > 0 ? (
        <Card
          className="border-[#FECACA] bg-[#FEF2F2]/40"
          data-testid="rejected-donors-panel"
        >
          <CardHeader className="border-[#FECACA] py-3">
            <div className="flex items-center gap-2">
              <ShieldAlert className="size-4 text-[#991B1B]" aria-hidden="true" />
              <div>
                <CardTitle className="text-sm text-[#991B1B]">
                  Why Alternative Donors Were Rejected ({rejectedCandidates.length})
                </CardTitle>
                <CardDescription className="text-xs text-[#7F1D1D]">
                  Hard eligibility constraints enforced deterministically by backend logistics rules
                  before ranking.
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-2.5 p-4">
            {rejectedCandidates.map((rejected) => {
              const details = candidateDetails[rejected.donorFacility.id];
              return (
                <div
                  key={rejected.donorFacility.id}
                  className="rounded-md border border-[#FECACA] bg-white p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold text-[#0F172A]">
                      <span className="mb-mono">{rejected.donorFacility.code}</span> —{" "}
                      {rejected.donorFacility.name}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {rejected.rejectionCodes.map((code) => (
                        <ReasonCodeTag key={code} code={code} tone="critical" />
                      ))}
                    </div>
                  </div>
                  <ul className="mt-2 space-y-1 text-[#334155]">
                    {(details?.rejectionExplanations.length
                      ? details.rejectionExplanations
                      : rejected.rejectionCodes.map((c) => explainRejectionCode(c))
                    ).map((msg, idx) => (
                      <li key={idx} className="flex items-start gap-1.5">
                        <AlertTriangle
                          className="mt-0.5 size-3.5 shrink-0 text-[#991B1B]"
                          aria-hidden="true"
                        />
                        <span>{msg}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
