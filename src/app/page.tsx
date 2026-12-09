import Link from "next/link";
import {
  ArrowLeftRight,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  FlaskConical,
  Lock,
  ShieldCheck,
  ShieldPlus,
  ShoppingCart,
  Sparkles,
  TrendingDown,
} from "lucide-react";
import { getEvaluatorConfig } from "@/server/auth/evaluator-config";
import { EvaluatorEntry } from "./evaluator-entry";

export const dynamic = "force-dynamic";

const CAPABILITIES = [
  {
    step: "01",
    title: "Predictive stockout intelligence",
    provenance: "ESTIMATED",
    icon: TrendingDown,
    summary:
      "Inspect consumption history, Rolling Average and Exponential Smoothing baselines, projected shortage dates, and explicit insufficient-data suppression.",
  },
  {
    step: "02",
    title: "Medicine expiry intelligence",
    provenance: "ESTIMATED",
    icon: CalendarClock,
    summary:
      "Review batch eligibility, strict FEFO sequencing, excluded quarantined or expired lots, and estimated units at risk of unused expiry.",
  },
  {
    step: "03",
    title: "Smart redistribution",
    provenance: "SIMULATED",
    icon: ArrowLeftRight,
    summary:
      "Compare donor eligibility, protected safety stock, shelf life at arrival, road versus straight-line route provenance, estimated ETA, and simulated INR costs.",
  },
  {
    step: "04",
    title: "Procurement planning",
    provenance: "ESTIMATED",
    icon: ShoppingCart,
    summary:
      "Inspect net replenishment needs excluding unconfirmed draft POs and proposed transfers, alongside supplier lead times, pack sizes, and minimum-order rules.",
  },
  {
    step: "05",
    title: "AI decision intelligence",
    provenance: "AI ADVISORY",
    icon: Sparkles,
    summary:
      "Review structured factual bundles alongside strictly verified cached Gemini explanations when available and explicitly labelled deterministic previews.",
  },
] as const;

const PIPELINE_STAGES = [
  {
    stage: "1. Forecast shortage risk",
    detail:
      "Separate imminent stockout dates from safety-stock breaches without inventing demand where history is sparse.",
  },
  {
    stage: "2. Audit batch shelf life",
    detail:
      "Order eligible stock by FEFO and detect batches likely to expire unused before local consumption.",
  },
  {
    stage: "3. Compare safe options",
    detail:
      "Check donor surplus protection, arrival shelf-life rules, and delivery deadlines before falling back to supplier procurement.",
  },
  {
    stage: "4. Explain & require approval",
    detail:
      "Surface deterministic metrics and advisory narratives while reserving every operational mutation for authorized human sign-off.",
  },
] as const;

export default function Home() {
  const evaluatorConfigured = Boolean(getEvaluatorConfig());

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A]">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-[#0F172A] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:ring-2 focus:ring-[#3B82F6]"
      >
        Skip to main content
      </a>

      {/* Top Navigation */}
      <header className="border-b border-[#E2E8F0] bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-[#1E40AF] text-white">
              <ShieldPlus className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <span className="block truncate text-base font-semibold tracking-tight text-[#0F172A]">
                MediBridge
              </span>
              <span className="block truncate text-[11px] font-medium uppercase tracking-[0.05em] text-[#475569]">
                Synthetic Data Prototype
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            <span className="hidden items-center gap-1.5 rounded-full border border-[#BAE6FD] bg-[#F0F9FF] px-3 py-1 text-xs font-semibold text-[#075985] sm:inline-flex">
              <FlaskConical className="size-3.5" aria-hidden="true" />
              Fixed Clock · 2026-12-06
            </span>
            <Link
              href="/login"
              className="inline-flex min-h-[40px] items-center justify-center rounded-md border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-semibold text-[#0F172A] transition-colors hover:bg-[#F1F5F9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] sm:text-sm"
            >
              Ordinary account sign-in
            </Link>
          </div>
        </div>
      </header>

      <main id="main" tabIndex={-1} className="focus:outline-none">
        {/* Hero Section */}
        <section className="border-b border-[#E2E8F0] bg-white">
          <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:px-6 sm:py-14 lg:grid-cols-12 lg:items-center lg:gap-10 lg:px-8">
            <div className="space-y-5 lg:col-span-7">
              <div className="inline-flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-[#BAE6FD] bg-[#F0F9FF] px-3 py-1 text-xs font-semibold uppercase tracking-[0.04em] text-[#075985]">
                  <FlaskConical className="size-3.5" aria-hidden="true" />
                  Synthetic Data Prototype
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#CBD5E1] bg-[#F1F5F9] px-3 py-1 text-xs font-medium text-[#334155]">
                  <Lock className="size-3.5" aria-hidden="true" />
                  Human-Approved Operations
                </span>
              </div>

              <div className="space-y-3">
                <h1 className="text-3xl font-bold tracking-tight text-[#0F172A] sm:text-4xl">
                  MediBridge
                </h1>
                <p className="text-lg leading-7 font-medium text-[#1E293B] sm:text-xl">
                  Medicine supply intelligence that connects shortage warnings
                  with safe replenishment decisions across synthetic healthcare
                  facilities.
                </p>
                <p className="max-w-2xl text-sm leading-6 text-[#475569] sm:text-[15px]">
                  Essential-medicine stockouts rarely happen in isolation: one
                  facility faces imminent depletion while nearby sites hold
                  excess inventory nearing expiry. MediBridge replaces blind
                  transfers with deterministic demand forecasts, FEFO batch
                  validation, donor safety-floor checks, and transparent route
                  costing.
                </p>
              </div>

              {/* Primary Entry Controls */}
              <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4 sm:p-5">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-[#0F172A]">
                      One-click read-only evaluation
                    </p>
                    <p className="text-xs leading-5 text-[#475569]">
                      Inspect all five capabilities across authorized{" "}
                      <span className="font-semibold text-[#0F172A]">DEMO-*</span>{" "}
                      synthetic facilities without credentials or database
                      mutations.
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
                  {evaluatorConfigured ? (
                    <EvaluatorEntry />
                  ) : (
                    <p className="rounded-md border border-[#FED7AA] bg-[#FFF7ED] px-3 py-2 text-xs font-medium text-[#9A3412]">
                      Public evaluator entry is currently disabled.
                    </p>
                  )}
                  <Link
                    href="/login"
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-4 py-2.5 text-sm font-semibold text-[#0F172A] transition-colors hover:bg-[#F1F5F9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2"
                  >
                    <span>Ordinary account sign-in</span>
                    <ArrowRight className="size-4 text-[#475569]" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </div>

            {/* Right Column: Decision Pipeline */}
            <div className="lg:col-span-5">
              <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-5">
                <div className="flex items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3">
                  <div>
                    <h2 className="text-sm font-semibold text-[#0F172A]">
                      From shortage prediction to safe action
                    </h2>
                    <p className="text-xs text-[#475569]">
                      Deterministic workflow with explicit safety gates
                    </p>
                  </div>
                  <span className="rounded-full border border-[#BBF7D0] bg-[#F0FDF4] px-2.5 py-0.5 text-[11px] font-semibold text-[#166534]">
                    Ledger-Backed
                  </span>
                </div>

                <ol className="mt-4 space-y-3">
                  {PIPELINE_STAGES.map((item) => (
                    <li
                      key={item.stage}
                      className="rounded-md border border-[#E2E8F0] bg-white p-3"
                    >
                      <p className="text-xs font-semibold text-[#1E40AF]">
                        {item.stage}
                      </p>
                      <p className="mt-1 text-xs leading-5 text-[#475569]">
                        {item.detail}
                      </p>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </div>
        </section>

        {/* Five Core Capabilities */}
        <section
          aria-labelledby="capabilities"
          className="mx-auto max-w-6xl space-y-5 px-4 py-10 sm:px-6 lg:px-8"
        >
          <div className="space-y-1.5">
            <h2
              id="capabilities"
              className="text-xl font-semibold tracking-tight text-[#0F172A] sm:text-2xl"
            >
              Five capabilities to inspect
            </h2>
            <p className="max-w-3xl text-sm text-[#475569]">
              Every module computes deterministic metrics from the synthetic
              operational dataset and labels estimated, simulated, and advisory
              outputs separately.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {CAPABILITIES.map((cap) => {
              const Icon = cap.icon;
              return (
                <article
                  key={cap.title}
                  className="flex flex-col justify-between rounded-lg border border-[#E2E8F0] bg-white p-5"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex size-9 items-center justify-center rounded-md border border-[#E2E8F0] bg-[#F8FAFC] text-[#1E40AF]">
                        <Icon className="size-4" aria-hidden="true" />
                      </span>
                      <span className="rounded-full border border-[#CBD5E1] bg-[#F1F5F9] px-2.5 py-0.5 text-[11px] font-semibold tracking-[0.03em] text-[#334155]">
                        {cap.provenance}
                      </span>
                    </div>
                    <h3 className="mt-3.5 text-base font-semibold text-[#0F172A]">
                      {cap.title}
                    </h3>
                    <p className="mt-1.5 text-sm leading-6 text-[#475569]">
                      {cap.summary}
                    </p>
                  </div>
                  <p className="mt-4 border-t border-[#E2E8F0] pt-3 text-[11px] font-medium uppercase tracking-[0.05em] text-[#64748B]">
                    Capability {cap.step}
                  </p>
                </article>
              );
            })}
          </div>
        </section>

        {/* Provenance & Advisory Boundaries */}
        <section
          aria-labelledby="provenance"
          className="mx-auto max-w-6xl px-4 pb-12 sm:px-6 lg:px-8"
        >
          <div className="rounded-lg border border-[#E2E8F0] bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] pb-4">
              <div>
                <h2
                  id="provenance"
                  className="text-lg font-semibold text-[#0F172A] sm:text-xl"
                >
                  Demonstration provenance
                </h2>
                <p className="mt-0.5 text-xs text-[#475569]">
                  Explicit boundaries for synthetic data, deterministic models,
                  and advisory AI
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#C7D2FE] bg-[#EEF2FF] px-3 py-1 text-xs font-semibold text-[#3730A3]">
                <Sparkles className="size-3.5" aria-hidden="true" />
                Advisory AI Only
              </span>
            </div>

            <div className="mt-5 grid gap-4 md:grid-cols-3">
              <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#0F172A]">
                  <FlaskConical
                    className="size-4 text-[#075985]"
                    aria-hidden="true"
                  />
                  <span>Synthetic dataset only</span>
                </div>
                <p className="mt-2 text-xs leading-5 text-[#475569]">
                  All facilities, medicines and operations shown are synthetic.
                  No patient data, clinical prescribing, or real hospital
                  inventory is connected.
                </p>
              </div>

              <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#0F172A]">
                  <CheckCircle2
                    className="size-4 text-[#166534]"
                    aria-hidden="true"
                  />
                  <span>Labelled estimates &amp; simulations</span>
                </div>
                <p className="mt-2 text-xs leading-5 text-[#475569]">
                  Forecasts and expiry exposure are deterministic estimates.
                  Route sources are labelled, ETAs are estimates and INR rate
                  cards are simulated.
                </p>
              </div>

              <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#0F172A]">
                  <ShieldCheck
                    className="size-4 text-[#3730A3]"
                    aria-hidden="true"
                  />
                  <span>Read-only evaluator &amp; human control</span>
                </div>
                <p className="mt-2 text-xs leading-5 text-[#475569]">
                  AI explanations are advisory and human approval controls
                  operational actions. Evaluator access is read-only across
                  explicitly authorized synthetic facilities, with a stateless
                  demand-surge simulator and verified cached or deterministic
                  explanation previews.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
