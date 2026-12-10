"use client";

import Link from "next/link";
import {
  ArrowRight,
  Clock,
  MapPin,
  PackageCheck,
  Sparkles,
  Truck,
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
import { ErrorBanner } from "@/components/shared/error-state";
import {
  RouteSourceBadge,
  StatusBadge,
} from "@/components/shared/status-badge";
import { cn, formatMinorCurrency } from "@/components/shared/utils";
import {
  formatDeadlineMargin,
  formatMinutesDuration,
  formatUtcTimestamp,
} from "./api-client";

import {
  FeasibilityStatusBadge,
  ShelfLifeEligibilityBadge,
} from "./redistribution-badges";

import type { DonorCandidateDTO, MedicineDTO } from "@/contracts/dto";
import type {
  CandidateDisplayDetails,
  RecipientOperationalContext,
} from "./types";

export function SelectedDonorCard({
  onSelectDonor,
  selectedCandidate,
  recommendedCandidate,
  selectedDetails,
  procurementHref,
  medicine,
  recipientContext,
  compactGrid = false,
}: {
  onSelectDonor: (id: string) => void;
  selectedCandidate: DonorCandidateDTO | null;
  recommendedCandidate: DonorCandidateDTO | null;
  selectedDetails: CandidateDisplayDetails | null;
  procurementHref: string;
  medicine: MedicineDTO;
  recipientContext: RecipientOperationalContext;
  compactGrid?: boolean;
}) {
  return (
    <Card className="border-[#BAE6FD]">
      <CardHeader className="flex-wrap gap-2 py-3.5">
        <div className="flex items-center gap-2">
          <Truck className="size-4 text-[#075985]" aria-hidden="true" />
          <div>
            <CardTitle>
              {selectedCandidate
                ? selectedCandidate.donorFacility.id ===
                  recommendedCandidate?.donorFacility.id
                  ? `Recommended Donor: ${selectedCandidate.donorFacility.code}`
                  : `Inspected Alternative: ${selectedCandidate.donorFacility.code}`
                : "No Feasible Network Donor"}
            </CardTitle>
            <CardDescription className="text-xs">
              {selectedCandidate
                ? `${selectedCandidate.donorFacility.name} · ${
                    selectedDetails?.transportProfileName ??
                    "Configured profile"
                  }`
                : "All evaluated donor candidates violated hard constraints."}
            </CardDescription>
          </div>
        </div>
        <CardAction>
          {selectedCandidate &&
          recommendedCandidate &&
          selectedCandidate.donorFacility.id !==
            recommendedCandidate.donorFacility.id ? (
            <Button
              variant="outline"
              size="xs"
              onClick={() =>
                onSelectDonor(recommendedCandidate.donorFacility.id)
              }
            >
              Switch to #1 Recommended (
              {recommendedCandidate.donorFacility.code})
            </Button>
          ) : selectedCandidate ? (
            <StatusBadge
              tone="healthy"
              label={
                selectedCandidate.rankScore !== null
                  ? `Rank #1 · ${selectedCandidate.rankScore.toFixed(2)}`
                  : "Rank #1"
              }
              icon={Sparkles}
              compact
            />
          ) : (
            <StatusBadge tone="critical" label="0 Feasible" compact />
          )}
        </CardAction>
      </CardHeader>

      <CardContent className="space-y-3 p-4 text-xs">
        {!selectedCandidate ? (
          <div className="space-y-3">
            <ErrorBanner
              tone="critical"
              title="No eligible donor satisfies safety stock, shelf-life, cold-chain, and deadline constraints"
              message="Escalate this requirement to external Procurement or review rejected donor constraints below."
            />
            <Button variant="default" size="sm" asChild>
              <Link href={procurementHref} prefetch={false}>
                Escalate to Procurement Centre
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </Link>
            </Button>
          </div>
        ) : (
          <>
            {/* Four-Dimension Quick Summary */}
            <div
              className={cn(
                "mb-tabular grid grid-cols-2 gap-2.5",
                !compactGrid && "sm:grid-cols-4",
              )}
            >
              <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
                <p className="text-[11px] text-[#64748B]">Transferable Qty</p>
                <p className="mt-0.5 font-bold text-[#0F172A]">
                  {selectedCandidate.transferableQuantity}{" "}
                  {medicine.unitOfMeasure}
                </p>
                <p className="text-[10px] text-[#475569]">
                  Post-transfer:{" "}
                  {selectedDetails?.donorPostTransferUsable ?? "—"}
                </p>
              </div>

              <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
                <p className="text-[11px] text-[#64748B]">Road vs. Straight</p>
                <p className="mt-0.5 font-bold text-[#0F172A]">
                  {selectedCandidate.route.roadDistanceKm ?? "—"} km road
                </p>
                <p className="text-[10px] text-[#475569]">
                  {selectedCandidate.route.straightLineDistanceKm ?? "—"} km
                  straight
                </p>
              </div>

              <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
                <p className="text-[11px] text-[#64748B]">ETA / Margin</p>
                <p className="mt-0.5 font-bold text-[#0F172A]">
                  {formatMinutesDuration(
                    selectedCandidate.transport.totalEtaMinutes,
                  )}
                </p>
                <p
                  className={cn(
                    "text-[10px] font-semibold",
                    selectedCandidate.transport.feasibility === "LATE"
                      ? "text-[#991B1B]"
                      : "text-[#166534]",
                  )}
                >
                  {formatDeadlineMargin(
                    selectedCandidate.transport.deadlineMarginMinutes,
                  )}
                </p>
              </div>

              <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
                <p className="text-[11px] text-[#64748B]">Simulated Cost</p>
                <p className="mt-0.5 font-bold text-[#0F172A]">
                  {formatMinorCurrency(
                    selectedCandidate.cost.totalCostMinor,
                    selectedCandidate.cost.currency,
                  )}
                </p>
                <p className="text-[10px] text-[#475569]">
                  {selectedCandidate.cost.costPerUnitMinor !== null
                    ? `${formatMinorCurrency(selectedCandidate.cost.costPerUnitMinor, selectedCandidate.cost.currency)}/unit`
                    : "Per-unit N/A"}
                </p>
              </div>
            </div>

            {/* Detailed Breakdowns: Batch / Distance + ETA / Cost */}
            <div className="space-y-3">
              {/* FEFO Batch & Expiry */}
              <div className="min-w-0 rounded-md border border-[#E2E8F0] bg-white p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#0F172A]">
                    <PackageCheck
                      className="size-3.5 text-[#0F766E]"
                      aria-hidden="true"
                    />
                    FEFO Batch Allocation
                  </span>
                  <ShelfLifeEligibilityBadge
                    eligible={selectedDetails?.shelfLifeEligible ?? null}
                    remainingDays={
                      selectedDetails?.remainingShelfLifeDaysAtArrival ?? null
                    }
                    minDays={recipientContext.minRemainingShelfLifeDays}
                    evaluated={
                      selectedCandidate.batchAllocations.length > 0 ||
                      selectedCandidate.rejectionCodes.some((c) =>
                        c.includes("SHELF_LIFE"),
                      )
                    }
                    compact
                  />
                </div>
                <div className="mt-2 space-y-1.5">
                  {(selectedDetails?.batchDetails ?? []).length > 0 ? (
                    (selectedDetails?.batchDetails ?? []).map((b) => (
                      <div
                        key={b.batchId}
                        className="flex flex-wrap items-center justify-between gap-2 rounded bg-[#F8FAFC] px-2 py-1.5 text-[11px]"
                      >
                        <div>
                          <span className="mb-mono font-semibold text-[#0F766E]">
                            {b.batchNumber}
                          </span>
                          <span className="ml-2 text-[#475569]">
                            Exp {b.expiryDate} (
                            {b.remainingShelfLifeDaysAtArrival ?? "?"}d)
                          </span>
                        </div>
                        <span className="mb-tabular font-semibold text-[#0F172A]">
                          {b.quantity} {medicine.unitOfMeasure}
                        </span>
                      </div>
                    ))
                  ) : selectedCandidate.feasible &&
                    selectedCandidate.transferableQuantity > 0 ? (
                    <p className="text-[11px] text-[#475569]">
                      Cross-facility batch IDs redacted
                    </p>
                  ) : null}
                  {selectedDetails?.donorPostTransferUsable !== undefined ? (
                    <p className="text-[11px] text-[#64748B]">
                      Donor usable {selectedDetails.donorUsableQuantity} →
                      post-transfer {selectedDetails.donorPostTransferUsable}{" "}
                      (safety floor {selectedDetails.donorSafetyStockQuantity} +
                      7d demand {selectedDetails.donorSevenDayDemand ?? "?"})
                    </p>
                  ) : null}
                </div>
              </div>

              {/* Route, ETA & Cost Itemization */}
              <div className="min-w-0 rounded-md border border-[#E2E8F0] bg-white p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#0F172A]">
                    <Clock
                      className="size-3.5 text-[#075985]"
                      aria-hidden="true"
                    />
                    Arrival &amp; Cost Breakdown
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <FeasibilityStatusBadge
                      feasibility={selectedCandidate.transport.feasibility}
                      compact
                    />
                    <RouteSourceBadge
                      source={selectedCandidate.route.source}
                      compact
                    />
                  </div>
                </div>
                <div className="mb-tabular mt-2 space-y-1 text-[11px] text-[#334155]">
                  <div className="flex justify-between">
                    <span>Expected Arrival</span>
                    <span className="font-semibold text-[#0F172A]">
                      {formatUtcTimestamp(
                        selectedCandidate.transport.expectedArrivalAt,
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Prep + Handle + Travel + Recv</span>
                    <span>
                      {selectedCandidate.transport.preparationMinutes}m +{" "}
                      {selectedCandidate.transport.handlingMinutes}m +{" "}
                      {selectedCandidate.transport.travelMinutes}m +{" "}
                      {selectedCandidate.transport.receivingMinutes}m
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Fixed + Distance + Handling</span>
                    <span>
                      {formatMinorCurrency(
                        selectedCandidate.cost.fixedVehicleMinor,
                        selectedCandidate.cost.currency,
                      )}{" "}
                      +{" "}
                      {formatMinorCurrency(
                        selectedCandidate.cost.distanceCostMinor,
                        selectedCandidate.cost.currency,
                      )}{" "}
                      +{" "}
                      {formatMinorCurrency(
                        selectedCandidate.cost.handlingCostMinor,
                        selectedCandidate.cost.currency,
                      )}
                    </span>
                  </div>
                  {selectedCandidate.cost.coldChainCostMinor > 0 ||
                  selectedCandidate.cost.specialHandlingMinor > 0 ? (
                    <div className="flex justify-between text-[#075985]">
                      <span>Cold-Chain &amp; Special Handling</span>
                      <span>
                        {formatMinorCurrency(
                          selectedCandidate.cost.coldChainCostMinor +
                            selectedCandidate.cost.specialHandlingMinor,
                          selectedCandidate.cost.currency,
                        )}
                      </span>
                    </div>
                  ) : null}
                  {selectedDetails?.routeNotes ? (
                    <p className="pt-1 text-[10px] text-[#64748B]">
                      <MapPin
                        className="mr-1 inline size-3"
                        aria-hidden="true"
                      />
                      {selectedDetails.routeNotes}
                    </p>
                  ) : null}
                </div>
              </div>
            </div>

            {/* Backend Rank Factors */}
            {selectedDetails?.rankFactorLabels.length ? (
              <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2">
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="font-semibold uppercase tracking-[0.04em] text-[#475569]">
                    Backend Ranking Factors:
                  </span>
                  {selectedDetails.rankFactorLabels.map((factor) => (
                    <span
                      key={factor.key}
                      className="mb-tabular rounded border border-[#CBD5E1] bg-white px-2 py-0.5 text-[#0F172A]"
                    >
                      {factor.label}: <strong>{factor.valueDisplay}</strong>
                      {factor.weightDisplay ? ` (${factor.weightDisplay})` : ""}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}
          </>
        )}
      </CardContent>
    </Card>
  );
}
