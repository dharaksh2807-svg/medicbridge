import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowLeftRight,
  ArrowRight,
  CalendarClock,
  FlaskConical,
  LayoutDashboard,
  Lock,
  Map,
  ShieldCheck,
  ShieldPlus,
  ShoppingCart,
  Sparkles,
  TrendingDown,
} from "lucide-react";
import "@/styles/tokens.css";
import { ApiFailure } from "@/server/api/errors";
import { requirePrincipal } from "@/server/auth/session";
import { getDb } from "@/server/db/client";

export const dynamic = "force-dynamic";

export default async function EvaluatorGuide() {
  const actor = await requirePrincipal().catch((error) => {
    if (error instanceof ApiFailure && error.status === 401) redirect("/login");
    throw error;
  });

  let facilityCodes: string[] = [];
  let flagshipRecommendationId: string | null = null;
  try {
    const scopeIds = actor.facilityIds;
    const [facilities, recommendations] = await Promise.all([
      scopeIds.length > 0
        ? getDb().facility.findMany({
            where: { id: { in: scopeIds }, status: "ACTIVE" },
            select: { code: true },
            orderBy: { code: "asc" },
          })
        : Promise.resolve([]),
      scopeIds.length > 0
        ? getDb().recommendation.findMany({
            where: { facilityId: { in: scopeIds } },
            select: {
              id: true,
              priorityScore: true,
              facility: { select: { code: true } },
              medicine: { select: { canonicalCode: true } },
            },
            orderBy: { createdAt: "desc" },
            take: 12,
          })
        : Promise.resolve([]),
    ]);
    facilityCodes = facilities.map((f) => f.code);
    const flagship =
      recommendations.find(
        (r) =>
          r.facility.code === "DEMO-A" &&
          r.medicine.canonicalCode === "DEMO-X",
      ) ??
      recommendations[0] ??
      null;
    flagshipRecommendationId = flagship?.id ?? null;
  } catch {
    facilityCodes = [];
    flagshipRecommendationId = null;
  }

  const redistributionDetailHref = flagshipRecommendationId
    ? `/redistribution/${flagshipRecommendationId}`
    : "/redistribution";

  const capabilities = [
    {
      step: "Step 1 · Shortage Signal",
      title: "Predictive stockout intelligence",
      href: "/intelligence/stockouts",
      cta: "Open Stockout Intelligence",
      icon: TrendingDown,
      provenance: "ESTIMATED",
      detail:
        "Inspect usable stock, consumption history, forecast methods (Rolling Average & Exponential Smoothing), projected stockout dates, and explicit insufficient-data suppression.",
      verifyHint:
        "Check DEMO-A · Medicine X (20 usable units, 5/day demand → 4.0d cover, Dec 10 projected stockout) and separate Safety-Stock Breach tracking.",
    },
    {
      step: "Step 2 · Expiry & FEFO",
      title: "Medicine expiry intelligence",
      href: "/intelligence/expiry",
      cta: "Open Expiry Intelligence",
      icon: CalendarClock,
      provenance: "ESTIMATED",
      detail:
        "Inspect eligible batches, strict FEFO dispatch order, excluded quarantined or expired lots, and estimated unused stock before expiry.",
      verifyHint:
        "Verify inclusive calendar days to expiry, excluded non-released stock, and potential recipient matches for expiring batches.",
    },
    {
      step: "Step 3 · Network Donor Match",
      title: "Smart redistribution",
      href: "/redistribution",
      cta: "Open Redistribution Centre",
      icon: ArrowLeftRight,
      provenance: "SIMULATED",
      detail:
        "Open a recommendation and compare donor eligibility, protected donor safety floors, ETA deadline margins, route provenance, and simulated INR transport costs.",
      verifyHint:
        "Notice cross-facility donor raw batch IDs remain redacted and infeasible donors show explicit rejection codes.",
    },
    {
      step: "Step 4 · Supplier Escalation",
      title: "Procurement planning",
      href: "/procurement",
      cta: "Open Procurement Centre",
      icon: ShoppingCart,
      provenance: "ESTIMATED",
      detail:
        "Inspect calculated net replenishment need, exclusion of unconfirmed draft POs and proposed transfers, supplier lead times, pack sizes, and minimum orders.",
      verifyHint:
        "Confirm how unapproved pipeline supply is shown separately and excluded from confirmed inbound coverage.",
    },
    {
      step: "Step 5 · Advisory Explanation",
      title: "AI decision intelligence",
      href: redistributionDetailHref,
      cta: flagshipRecommendationId
        ? "Inspect Recommendation Explanation"
        : "Open Redistribution Explanations",
      icon: Sparkles,
      provenance: "AI ADVISORY",
      detail:
        "Open a recommendation explanation. Evaluator requests return verified cached Gemini content when a matching verified record exists, or an explicitly labelled deterministic preview.",
      verifyHint:
        "Click Refresh Explanation inside the explanation card to inspect cited fact keys, provider metadata, and zero-mutation read-only preview behavior.",
    },
  ] as const;

  return (
    <div className="mb-shell-root min-h-screen bg-[#F8FAFC] text-[#0F172A]">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-[#0B1220] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:ring-2 focus:ring-[#14B8A6]"
      >
        Skip to main content
      </a>

      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-[#E2E8F0] bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <Link
              href="/"
              className="flex items-center gap-2.5 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
            >
              <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-[#0B1220] text-[#14B8A6]">
                <ShieldPlus className="size-4.5" aria-hidden="true" />
              </span>
              <span className="text-sm font-semibold tracking-tight text-[#0F172A]">
                MediBridge
              </span>
            </Link>
            <span className="inline-flex items-center gap-1 rounded-[5px] border border-[#99F6E4] bg-[#F0FDFA] px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-[#0F766E]">
              <FlaskConical className="size-3" aria-hidden="true" />
              READ-ONLY SYNTHETIC DEMONSTRATION
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/evaluator/simulator"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-semibold text-[#0F172A] transition-colors hover:bg-[#F8FAFC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
            >
              Stateless Simulator
            </Link>
            <Link
              href="/dashboard"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md bg-[#0F766E] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#115E59] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
            >
              <LayoutDashboard className="size-3.5" aria-hidden="true" />
              Open Dashboard
            </Link>
          </div>
        </div>
      </header>

      <main
        id="main"
        tabIndex={-1}
        className="mx-auto max-w-6xl space-y-6 px-4 py-7 focus:outline-none sm:px-6 lg:px-8"
      >
        {/* Walkthrough Intro & Scope */}
        <section className="rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-[0.05em] text-[#0F766E]">
                READ-ONLY SYNTHETIC DEMONSTRATION
              </p>
              <h1 className="text-2xl font-semibold tracking-[-0.025em] text-[#0F172A] sm:text-3xl">
                Evaluator walkthrough
              </h1>
              <p className="max-w-3xl text-sm leading-6 text-[#475569]">
                Follow this connected five-step sequence to inspect how
                MediBridge links stockout forecasting, batch expiry intelligence,
                donor-protected redistribution, supplier procurement, and
                verified advisory explanations.
              </p>
            </div>

            <div className="shrink-0 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-xs lg:max-w-xs">
              <div className="flex items-center gap-1.5 font-semibold text-[#0F172A]">
                <Lock className="size-3.5 text-[#0F766E]" aria-hidden="true" />
                <span>Server-Enforced Read-Only Scope</span>
              </div>
              <p className="mt-1.5 leading-5 text-[#475569]">
                {actor.isEvaluator
                  ? `Evaluator scope covers ${actor.facilityIds.length} authorized synthetic facilities${facilityCodes.length ? ` (${facilityCodes.join(", ")})` : ""}.`
                  : "You are viewing this guide with your ordinary account permissions."}
              </p>
              <p className="mt-1 leading-5 text-[#64748B]">
                Inventory, transfers, procurement, administration,
                recalculation and saved simulation writes are blocked by the
                server (HTTP 403).
              </p>
            </div>
          </div>
        </section>

        {/* Five Connected Capabilities */}
        <section aria-label="Five-capability evaluation sequence" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-[#0F172A]">
              Complete Decision Journey
            </h2>
            <span className="mb-mono text-xs text-[#64748B]">
              Scenario Clock: 2026-12-06 UTC · Flagship Focus: DEMO-A / DEMO-X
            </span>
          </div>

          <ol className="space-y-3.5">
            {capabilities.map((cap) => {
              const Icon = cap.icon;
              return (
                <li
                  key={cap.title}
                  className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-colors hover:border-[#CBD5E1]"
                >
                  <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                    <div className="min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-[5px] border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-xs font-semibold text-[#0F766E]">
                          <Icon className="size-3.5" aria-hidden="true" />
                          {cap.step}
                        </span>
                        <span className="rounded-[5px] border border-[#CBD5E1] bg-[#F8FAFC] px-2 py-0.5 text-[10px] font-semibold tracking-[0.04em] text-[#334155]">
                          {cap.provenance}
                        </span>
                      </div>

                      <h3 className="text-base font-semibold text-[#0F172A]">
                        <Link
                          className="hover:text-[#0F766E] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                          href={cap.href}
                        >
                          {cap.title}
                        </Link>
                      </h3>

                      <p className="text-sm leading-6 text-[#475569]">
                        {cap.detail}
                      </p>
                      <p className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs text-[#334155]">
                        <strong className="text-[#0F172A]">What to check:</strong>{" "}
                        {cap.verifyHint}
                      </p>
                    </div>

                    <div className="shrink-0">
                      <Link
                        href={cap.href}
                        className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-semibold text-[#0F172A] transition-colors hover:border-[#0F766E] hover:bg-[#F0FDFA] hover:text-[#0F766E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] md:w-auto"
                      >
                        <span>{cap.cta}</span>
                        <ArrowRight className="size-3.5" aria-hidden="true" />
                      </Link>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>

        {/* AI Explanation Provenance Distinction */}
        <section
          aria-label="AI explanation provenance comparison"
          className="rounded-lg border border-[#C7D2FE] bg-[#EEF2FF]/60 p-5"
        >
          <div className="flex flex-wrap items-center gap-2">
            <Sparkles className="size-4 text-[#3730A3]" aria-hidden="true" />
            <h2 className="text-base font-semibold text-[#3730A3]">
              How to Distinguish Verified Gemini Explanations from Deterministic
              Evaluator Previews
            </h2>
          </div>

          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div className="rounded-md border border-[#C7D2FE] bg-white p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#0F172A]">
                  Verified Cached Gemini Explanation
                </p>
                <span className="rounded-full border border-[#C7D2FE] bg-[#EEF2FF] px-2 py-0.5 text-[10px] font-semibold text-[#3730A3]">
                  GEMINI_API · CACHED
                </span>
              </div>
              <p className="mt-2 text-xs leading-5 text-[#475569]">
                Displayed only when a strictly verified Gemini output already
                matches the recommendation&apos;s exact redacted fact hash and
                visibility scope. Citations, units, currency, and advisory
                boundaries are verified before caching.
              </p>
            </div>

            <div className="rounded-md border border-[#CBD5E1] bg-white p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#0F172A]">
                  Deterministic Evaluator Preview
                </p>
                <span className="rounded-full border border-[#BAE6FD] bg-[#F0F9FF] px-2 py-0.5 text-[10px] font-semibold text-[#075985]">
                  DETERMINISTIC_TEMPLATE
                </span>
              </div>
              <p className="mt-2 text-xs leading-5 text-[#475569]">
                Returned automatically on cache misses in read-only evaluator
                mode (<code>ephemeralPreview: true</code>). Generated
                deterministically from authoritative facts without invoking
                Gemini or persisting audit records.
              </p>
            </div>
          </div>

          <p className="mt-4 text-xs leading-5 text-[#334155]">
            Forecasts and expiry exposure are estimated. Transport rate cards
            are simulated INR amounts. Routing provenance is shown separately
            from straight-line distance. Gemini narration is optional and
            strictly verified.
          </p>
        </section>

        {/* Additional Demonstrations */}
        <section className="rounded-lg border border-[#E2E8F0] bg-white p-5">
          <h2 className="text-sm font-semibold text-[#0F172A]">
            Additional evaluator views &amp; tools
          </h2>
          <nav
            aria-label="Additional evaluator demonstrations"
            className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
          >
            <Link
              className="inline-flex min-h-[44px] items-center justify-between gap-2 rounded-md border border-[#99F6E4] bg-[#F0FDFA] px-4 py-2.5 text-xs font-semibold text-[#0F766E] transition-colors hover:bg-[#CCFBF1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
              href="/evaluator/simulator"
            >
              <span>Inspect stateless demand-surge simulation</span>
              <FlaskConical className="size-4 shrink-0" aria-hidden="true" />
            </Link>
            <Link
              className="inline-flex min-h-[44px] items-center justify-between gap-2 rounded-md border border-[#CBD5E1] bg-white px-4 py-2.5 text-xs font-semibold text-[#0F172A] transition-colors hover:bg-[#F8FAFC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
              href="/logistics/map"
            >
              <span>Inspect logistics map</span>
              <Map className="size-4 shrink-0 text-[#475569]" aria-hidden="true" />
            </Link>
            <Link
              className="inline-flex min-h-[44px] items-center justify-between gap-2 rounded-md border border-[#CBD5E1] bg-white px-4 py-2.5 text-xs font-semibold text-[#0F172A] transition-colors hover:bg-[#F8FAFC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
              href="/dashboard"
            >
              <span>Open dashboard</span>
              <LayoutDashboard
                className="size-4 shrink-0 text-[#475569]"
                aria-hidden="true"
              />
            </Link>
            <Link
              className="inline-flex min-h-[44px] items-center justify-between gap-2 rounded-md border border-[#CBD5E1] bg-white px-4 py-2.5 text-xs font-semibold text-[#0F172A] transition-colors hover:bg-[#F8FAFC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
              href="/login"
            >
              <span>Ordinary account sign-in</span>
              <ShieldCheck
                className="size-4 shrink-0 text-[#475569]"
                aria-hidden="true"
              />
            </Link>
          </nav>
        </section>
      </main>
    </div>
  );
}
