import Link from "next/link";
import {
  Activity,
  ArrowLeftRight,
  ArrowRight,
  Building2,
  CalendarClock,
  CheckCircle2,
  FlaskConical,
  Lock,
  Route,
  ShieldCheck,
  ShieldPlus,
  ShoppingCart,
  Sparkles,
  TrendingDown,
} from "lucide-react";
import { getEvaluatorConfig } from "@/server/auth/evaluator-config";
import { EvaluatorEntry } from "./evaluator-entry";

export const dynamic = "force-dynamic";

const FEATURED_CAPABILITIES = [
  {
    step: "01",
    title: "Predictive stockout intelligence",
    provenance: "ESTIMATED",
    provenanceClass: "border-[#FED7AA] bg-[#FFF7ED] text-[#9A3412]",
    icon: TrendingDown,
    scopeTag: "Rolling & Exponential Baselines",
    summary:
      "Inspect consumption history, Rolling Average and Exponential Smoothing baselines, projected shortage dates, and explicit insufficient-data suppression without fabricated demand.",
    bullets: [
      "Distinguishes zero-stockout depletion from safety-stock breaches",
      "Accounts for reserved, quarantined, expired, and confirmed inbound units",
    ],
  },
  {
    step: "02",
    title: "Medicine expiry intelligence",
    provenance: "ESTIMATED",
    provenanceClass: "border-[#FED7AA] bg-[#FFF7ED] text-[#9A3412]",
    icon: CalendarClock,
    scopeTag: "Strict FEFO Validation",
    summary:
      "Review batch eligibility, strict First-Expired First-Out sequencing, excluded quarantined or expired lots, and estimated units at risk of unused expiry across 7–60 day windows.",
    bullets: [
      "Flags potentially unused stock against local rolling consumption",
      "Surfaces eligible recipient facilities prior to write-off",
    ],
  },
] as const;

const CORE_CAPABILITIES = [
  {
    step: "03",
    title: "Smart redistribution",
    provenance: "SIMULATED",
    provenanceClass: "border-[#99F6E4] border-dashed bg-[#F0FDFA] text-[#0F766E]",
    icon: ArrowLeftRight,
    summary:
      "Compare donor eligibility, protected donor safety floors, shelf life at arrival, road versus straight-line route provenance, estimated ETA, and simulated INR costs.",
  },
  {
    step: "04",
    title: "Procurement planning",
    provenance: "ESTIMATED",
    provenanceClass: "border-[#FED7AA] bg-[#FFF7ED] text-[#9A3412]",
    icon: ShoppingCart,
    summary:
      "Inspect net replenishment needs excluding unconfirmed draft POs and proposed transfers, alongside supplier lead times, pack sizes, and minimum-order rules.",
  },
  {
    step: "05",
    title: "AI decision intelligence",
    provenance: "AI ADVISORY",
    provenanceClass: "border-[#C7D2FE] bg-[#EEF2FF] text-[#3730A3]",
    icon: Sparkles,
    summary:
      "Review structured factual bundles alongside strictly verified cached Gemini explanations when available and explicitly labelled deterministic previews.",
  },
] as const;

const PIPELINE_STAGES = [
  {
    number: "01",
    stage: "1. Forecast shortage risk",
    detail:
      "Separate imminent stockout dates from safety-stock breaches without inventing demand where history is sparse.",
  },
  {
    number: "02",
    stage: "2. Audit batch shelf life",
    detail:
      "Order eligible stock by FEFO and detect batches likely to expire unused before local consumption.",
  },
  {
    number: "03",
    stage: "3. Compare safe options",
    detail:
      "Check donor surplus protection, arrival shelf-life rules, and delivery deadlines before falling back to supplier procurement.",
  },
  {
    number: "04",
    stage: "4. Explain & require approval",
    detail:
      "Surface deterministic metrics and advisory narratives while reserving every operational mutation for authorized human sign-off.",
  },
] as const;

const OPERATIONAL_ROLES = [
  {
    role: "Facility & Inventory Operations",
    detail:
      "Monitor ward/depot stock positions, record immutable batch receipts and quarantine holds, and review local consumption gaps.",
  },
  {
    role: "Logistics & Redistribution Coordinators",
    detail:
      "Compare metro and regional road corridors, verify cold-chain capability and ETA deadlines, and reconcile partial deliveries.",
  },
  {
    role: "Procurement & Audit Oversight",
    detail:
      "Enforce separation-of-duties approval across transfers and purchase orders while inspecting full transaction and provenance ledgers.",
  },
] as const;

export default function Home() {
  const evaluatorConfigured = Boolean(getEvaluatorConfig());

  return (
    <div className="mb-shell-root min-h-screen bg-[#F8FAFC] text-[#0F172A]">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-[#0B1220] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:ring-2 focus:ring-[#14B8A6]"
      >
        Skip to main content
      </a>

      {/* Sticky Product Navigation */}
      <header className="sticky top-0 z-30 border-b border-[#E2E8F0] bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[#0B1220] text-[#14B8A6] ring-1 ring-[#1E293B]">
              <ShieldPlus className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="truncate text-[15px] font-semibold tracking-tight text-[#0F172A]">
                  MediBridge
                </span>
                <span className="hidden rounded border border-[#99F6E4] bg-[#F0FDFA] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.05em] text-[#0F766E] sm:inline-block">
                  Synthetic Prototype
                </span>
              </div>
              <p className="hidden truncate text-[11px] text-[#475569] sm:block">
                Healthcare Supply-Chain Intelligence
              </p>
            </div>
          </div>

          <nav
            aria-label="Primary site navigation"
            className="hidden items-center gap-6 text-xs font-medium text-[#475569] md:flex"
          >
            <a href="#workflow" className="transition-colors hover:text-[#0F172A]">
              How it works
            </a>
            <a href="#capabilities" className="transition-colors hover:text-[#0F172A]">
              Capabilities
            </a>
            <a href="#provenance" className="transition-colors hover:text-[#0F172A]">
              Governance &amp; AI
            </a>
          </nav>

          <div className="flex shrink-0 items-center gap-2.5">
            <span className="mb-mono hidden items-center gap-1.5 rounded border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-[11px] font-medium text-[#475569] lg:inline-flex">
              <FlaskConical className="size-3 text-[#0F766E]" aria-hidden="true" />
              Clock · 2026-12-06
            </span>
            <Link
              href="/login"
              className="inline-flex min-h-[36px] items-center justify-center rounded-md border border-[#CBD5E1] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#0F172A] shadow-[0_1px_1px_rgba(15,23,42,0.03)] transition-colors hover:border-[#94A3B8] hover:bg-[#F8FAFC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
            >
              Sign in
            </Link>
          </div>
        </div>
      </header>

      <main id="main" tabIndex={-1} className="focus:outline-none">
        {/* Hero Section */}
        <section className="border-b border-[#E2E8F0] bg-white">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-12 lg:items-center lg:gap-12 lg:px-8">
            <div className="min-w-0 space-y-6 lg:col-span-6">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-[5px] border border-dashed border-[#99F6E4] bg-[#F0FDFA] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.05em] text-[#0F766E]">
                  <FlaskConical className="size-3.5" aria-hidden="true" />
                  Synthetic Data Prototype
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-[5px] border border-[#CBD5E1] bg-[#F8FAFC] px-2.5 py-1 text-[11px] font-medium text-[#334155]">
                  <Lock className="size-3.5 text-[#475569]" aria-hidden="true" />
                  Human-Approved Operations
                </span>
              </div>

              <div className="space-y-3.5">
                <h1 className="text-3xl font-semibold tracking-[-0.03em] text-[#0F172A] sm:text-[42px] sm:leading-[1.08]">
                  MediBridge
                </h1>
                <p className="text-lg leading-7 font-medium tracking-[-0.01em] text-[#1E293B] sm:text-xl">
                  Medicine supply intelligence that connects shortage warnings with safe replenishment decisions across synthetic healthcare facilities.
                </p>
                <p className="text-sm leading-6 text-[#475569] sm:text-[15px]">
                  Essential-medicine stockouts rarely happen in isolation: one facility faces imminent depletion while nearby sites hold excess inventory nearing expiry. MediBridge replaces blind transfers with deterministic demand forecasts, FEFO batch validation, donor safety-floor checks, and transparent route costing.
                </p>
              </div>

              {/* Primary Entry Controls */}
              <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-5">
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-[#0F172A]">
                    One-click read-only evaluation
                  </p>
                  <p className="text-xs leading-5 text-[#475569]">
                    Inspect all five capabilities across authorized{" "}
                    <span className="mb-mono font-semibold text-[#0F172A]">
                      DEMO-*
                    </span>{" "}
                    synthetic facilities without credentials or database mutations.
                  </p>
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
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-4 py-2.5 text-sm font-semibold text-[#0F172A] shadow-[0_1px_1px_rgba(15,23,42,0.03)] transition-colors hover:border-[#94A3B8] hover:bg-[#F8FAFC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2"
                  >
                    <span>Ordinary account sign-in</span>
                    <ArrowRight className="size-4 text-[#475569]" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </div>

            {/* Right Column: Authentic Synthetic Workspace Frame */}
            <div className="min-w-0 lg:col-span-6">
              <div
                aria-label="Illustrative synthetic interface preview"
                className="overflow-hidden rounded-xl border border-[#CBD5E1] bg-[#0B1220] p-1.5 shadow-[0_20px_50px_-14px_rgba(15,23,42,0.18)]"
              >
                {/* Mock Window Header Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[11px] text-slate-300">
                  <div className="flex items-center gap-2">
                    <span className="size-2 rounded-full bg-[#14B8A6]" aria-hidden="true" />
                    <span className="font-medium text-white">
                      MediBridge Command Preview
                    </span>
                  </div>
                  <span className="mb-mono rounded border border-[#1E293B] bg-[#111A2E] px-2 py-0.5 text-[10px] text-teal-300">
                    SYNTHETIC ILLUSTRATION · NON-LIVE
                  </span>
                </div>

                {/* Inner Application Surface Preview */}
                <div className="overflow-hidden rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A]">
                  <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-white px-4 py-2.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#0F172A]">
                      <Activity className="size-3.5 text-[#0F766E]" aria-hidden="true" />
                      <span>Decision Pipeline Architecture</span>
                    </div>
                    <span className="rounded border border-[#BBF7D0] bg-[#F0FDF4] px-2 py-0.5 text-[10px] font-semibold text-[#166534]">
                      Ledger-Backed Guardrails
                    </span>
                  </div>

                  <div className="space-y-3 p-4">
                    {/* Sample Deterministic Alert Snapshot */}
                    <div className="rounded-lg border border-[#E2E8F0] bg-white p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="mb-mono rounded bg-[#F1F5F9] px-1.5 py-0.5 text-[11px] font-semibold text-[#0F766E]">
                            SYN-MED-07
                          </span>
                          <span className="text-xs font-semibold text-[#0F172A]">
                            Shortage &rarr; FEFO Donor Match
                          </span>
                        </div>
                        <span className="rounded border border-[#FECACA] bg-[#FEF2F2] px-1.5 py-0.5 text-[10px] font-semibold text-[#991B1B]">
                          Tier 1 · Stockout Watch
                        </span>
                      </div>

                      <div className="mt-3 grid grid-cols-3 gap-2 text-[11px]">
                        <div className="rounded border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-2">
                          <p className="text-[10px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
                            Usable Pool
                          </p>
                          <p className="mt-0.5 font-semibold text-[#0F172A]">
                            FEFO Filtered
                          </p>
                        </div>
                        <div className="rounded border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-2">
                          <p className="text-[10px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
                            Donor Guard
                          </p>
                          <p className="mt-0.5 font-semibold text-[#166534]">
                            Safety Floor Preserved
                          </p>
                        </div>
                        <div className="rounded border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-2">
                          <p className="text-[10px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
                            Route Cost
                          </p>
                          <p className="mt-0.5 font-semibold text-[#0F766E]">
                            Simulated INR Card
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Sample Advisory & Separation-of-Duties Gate */}
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      <div className="rounded-lg border border-[#C7D2FE] bg-white p-3">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#3730A3]">
                          <Sparkles className="size-3.5" aria-hidden="true" />
                          <span>Advisory AI Boundary</span>
                        </div>
                        <p className="mt-1 text-[11px] leading-4 text-[#475569]">
                          Explains server-verified facts only; falls back cleanly to deterministic summaries.
                        </p>
                      </div>

                      <div className="rounded-lg border border-[#E2E8F0] bg-white p-3">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#0F172A]">
                          <ShieldCheck className="size-3.5 text-[#0F766E]" aria-hidden="true" />
                          <span>Human Approval Gate</span>
                        </div>
                        <p className="mt-1 text-[11px] leading-4 text-[#475569]">
                          Atomic stock reservation and dispatch require role-scoped human authorization.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between border-t border-[#E2E8F0] pt-2.5 text-[11px] text-[#475569]">
                      <span className="inline-flex items-center gap-1.5">
                        <Route className="size-3.5 text-[#0F766E]" aria-hidden="true" />
                        Road &amp; straight-line distances disclosed separately
                      </span>
                      <span className="mb-mono text-[10px] text-[#64748B]">
                        IST / UTC
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* How MediBridge Works — Connected Sequence */}
        <section id="workflow" className="border-b border-[#E2E8F0] bg-[#F8FAFC] py-12 sm:py-14">
          <div className="mx-auto max-w-6xl space-y-6 px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div className="space-y-1">
                <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#0F766E]">
                  Operational Workflow
                </p>
                <h2 className="text-xl font-semibold tracking-[-0.02em] text-[#0F172A] sm:text-2xl">
                  From shortage prediction to safe action
                </h2>
              </div>
              <p className="text-xs text-[#475569]">
                Deterministic workflow with explicit safety gates before ledger mutation
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {PIPELINE_STAGES.map((item) => (
                <div
                  key={item.stage}
                  className="flex flex-col justify-between rounded-lg border border-[#E2E8F0] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="mb-mono text-xs font-semibold text-[#0F766E]">
                        STAGE {item.number}
                      </span>
                      <span className="size-1.5 rounded-full bg-[#0F766E]/40" aria-hidden="true" />
                    </div>
                    <h3 className="mt-3 text-sm font-semibold text-[#0F172A]">
                      {item.stage}
                    </h3>
                    <p className="mt-1.5 text-xs leading-5 text-[#475569]">
                      {item.detail}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Five Core Intelligence Capabilities */}
        <section id="capabilities" className="mx-auto max-w-6xl space-y-6 px-4 py-12 sm:px-6 sm:py-14 lg:px-8">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div className="space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#0F766E]">
                Platform Architecture
              </p>
              <h2 className="text-xl font-semibold tracking-[-0.02em] text-[#0F172A] sm:text-2xl">
                Five capabilities to inspect
              </h2>
            </div>
            <p className="max-w-xl text-xs leading-5 text-[#475569]">
              Every module computes deterministic metrics from the synthetic operational dataset and labels estimated, simulated, and advisory outputs separately.
            </p>
          </div>

          {/* Primary Featured Pair */}
          <div className="grid gap-5 lg:grid-cols-2">
            {FEATURED_CAPABILITIES.map((cap) => {
              const Icon = cap.icon;
              return (
                <div
                  key={cap.step}
                  className="flex flex-col justify-between rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span className="flex size-9 items-center justify-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-[#0F766E]">
                          <Icon className="size-4.5" aria-hidden="true" />
                        </span>
                        <span className="text-xs font-medium text-[#475569]">
                          {cap.scopeTag}
                        </span>
                      </div>
                      <span
                        className={`rounded-[5px] border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.04em] ${cap.provenanceClass}`}
                      >
                        {cap.provenance}
                      </span>
                    </div>
                    <h3 className="mt-4 text-base font-semibold tracking-[-0.015em] text-[#0F172A]">
                      {cap.title}
                    </h3>
                    <p className="mt-1.5 text-sm leading-6 text-[#475569]">
                      {cap.summary}
                    </p>
                    <ul className="mt-4 space-y-1.5 text-xs text-[#334155]">
                      {cap.bullets.map((bullet) => (
                        <li key={bullet} className="flex items-start gap-2">
                          <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-[#0F766E]" aria-hidden="true" />
                          <span>{bullet}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="mt-5 flex items-center justify-between border-t border-[#F1F5F9] pt-3 text-[11px] font-medium text-[#64748B]">
                    <span>CAPABILITY {cap.step}</span>
                    <span className="mb-mono">Deterministic Core</span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Balanced 3-Column Execution & Advisory Modules */}
          <div className="grid gap-5 md:grid-cols-3">
            {CORE_CAPABILITIES.map((cap) => {
              const Icon = cap.icon;
              return (
                <div
                  key={cap.step}
                  className="flex flex-col justify-between rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex size-9 items-center justify-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-[#0F766E]">
                        <Icon className="size-4.5" aria-hidden="true" />
                      </span>
                      <span
                        className={`rounded-[5px] border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.04em] ${cap.provenanceClass}`}
                      >
                        {cap.provenance}
                      </span>
                    </div>
                    <h3 className="mt-4 text-[15px] font-semibold text-[#0F172A]">
                      {cap.title}
                    </h3>
                    <p className="mt-1.5 text-xs leading-5 text-[#475569]">
                      {cap.summary}
                    </p>
                  </div>
                  <div className="mt-4 border-t border-[#F1F5F9] pt-3 text-[11px] font-medium text-[#64748B]">
                    CAPABILITY {cap.step}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Operational Roles & Use Cases */}
          <div className="rounded-xl border border-[#E2E8F0] bg-white p-6">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.05em] text-[#0F766E]">
              <Building2 className="size-3.5" aria-hidden="true" />
              <span>Operational Use Cases</span>
            </div>
            <div className="mt-4 grid gap-5 md:grid-cols-3">
              {OPERATIONAL_ROLES.map((item) => (
                <div key={item.role} className="space-y-1.5">
                  <h3 className="text-sm font-semibold text-[#0F172A]">
                    {item.role}
                  </h3>
                  <p className="text-xs leading-5 text-[#475569]">
                    {item.detail}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Trust & Provenance Architecture */}
          <section
            id="provenance"
            aria-label="Demonstration provenance and AI guardrails"
            className="rounded-xl border border-[#1E293B] bg-[#0B1220] p-6 text-slate-100 sm:p-8"
          >
            <div className="flex flex-col gap-3 border-b border-[#1E293B] pb-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-lg font-semibold text-white">
                  Demonstration provenance
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  Explicit boundaries for synthetic data, deterministic models, and advisory AI
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 self-start rounded-[5px] border border-indigo-400/30 bg-indigo-950/60 px-2.5 py-1 text-[11px] font-semibold text-indigo-200">
                <Sparkles className="size-3.5" aria-hidden="true" />
                Advisory AI Only
              </span>
            </div>

            <div className="mt-5 grid gap-4 md:grid-cols-3">
              <div className="rounded-lg border border-[#1E293B] bg-[#111A2E] p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-white">
                  <FlaskConical className="size-4 text-[#2DD4BF]" aria-hidden="true" />
                  Synthetic dataset only
                </div>
                <p className="mt-2 text-xs leading-5 text-slate-300">
                  All facilities, medicines and operations shown are synthetic. No patient data, clinical prescribing, or real hospital inventory is connected.
                </p>
              </div>

              <div className="rounded-lg border border-[#1E293B] bg-[#111A2E] p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-white">
                  <CheckCircle2 className="size-4 text-emerald-400" aria-hidden="true" />
                  Labelled estimates &amp; simulations
                </div>
                <p className="mt-2 text-xs leading-5 text-slate-300">
                  Forecasts and expiry exposure are deterministic estimates. Route sources are labelled, ETAs are estimates and INR rate cards are simulated.
                </p>
              </div>

              <div className="rounded-lg border border-[#1E293B] bg-[#111A2E] p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-white">
                  <ShieldCheck className="size-4 text-[#2DD4BF]" aria-hidden="true" />
                  Read-only evaluator &amp; human control
                </div>
                <p className="mt-2 text-xs leading-5 text-slate-300">
                  AI explanations are advisory and human approval controls operational actions. Evaluator access is read-only across explicitly authorized synthetic facilities, with a stateless demand-surge simulator and verified cached or deterministic explanation previews.
                </p>
              </div>
            </div>
          </section>
        </section>
      </main>

      {/* Enterprise Footer */}
      <footer className="border-t border-[#E2E8F0] bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-6 text-xs text-[#475569] sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5">
            <span className="flex size-6 items-center justify-center rounded bg-[#0B1220] text-[#14B8A6]">
              <ShieldPlus className="size-3.5" aria-hidden="true" />
            </span>
            <span className="font-semibold text-[#0F172A]">MediBridge</span>
            <span aria-hidden="true" className="text-[#CBD5E1]">
              ·
            </span>
            <span>Synthetic Healthcare Supply-Chain Intelligence Prototype</span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <span className="mb-mono text-[11px] text-[#64748B]">
              No patient or clinical PII
            </span>
            <Link href="/login" className="font-medium text-[#0F766E] hover:underline">
              Operator sign-in
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
