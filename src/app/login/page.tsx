"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import {
  ArrowLeft,
  Eye,
  EyeOff,
  FlaskConical,
  Lock,
  ShieldCheck,
  ShieldPlus,
} from "lucide-react";
import { Button } from "@/components/ui/button";

export default function Login() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  return (
    <div className="mb-shell-root flex min-h-screen bg-[#F8FAFC] text-[#0F172A]">
      {/* Left Context Column (Desktop) */}
      <aside className="hidden w-[420px] shrink-0 flex-col justify-between border-r border-[#1E293B] bg-[#0B1220] p-10 text-slate-100 lg:flex xl:w-[460px]">
        <div className="space-y-8">
          <Link
            href="/"
            className="inline-flex items-center gap-2.5 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14B8A6]"
          >
            <span className="flex size-9 items-center justify-center rounded-lg bg-[#0F766E] text-white">
              <ShieldPlus className="size-5" aria-hidden="true" />
            </span>
            <div>
              <span className="block text-sm font-semibold text-white">
                MediBridge
              </span>
              <span className="block text-[10px] font-semibold uppercase tracking-[0.06em] text-teal-300">
                Synthetic Operational Console
              </span>
            </div>
          </Link>

          <div className="space-y-3">
            <h2 className="text-2xl leading-tight font-semibold tracking-[-0.02em] text-white">
              Role-scoped facility intelligence and audit control
            </h2>
            <p className="text-sm leading-6 text-slate-300">
              Sign in with your assigned operational credentials to inspect stockout projections, FEFO batch ledgers, inter-facility transfers, and replenishment workflows.
            </p>
          </div>

          <div className="space-y-3 border-t border-[#1E293B] pt-6 text-xs text-slate-300">
            <div className="flex items-start gap-2.5">
              <Lock className="mt-0.5 size-4 shrink-0 text-[#2DD4BF]" aria-hidden="true" />
              <div>
                <p className="font-semibold text-white">Server-Enforced RBAC &amp; Scope</p>
                <p className="mt-0.5 text-slate-400">
                  Every API route verifies role authority and facility membership before reading or mutating records.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-[#2DD4BF]" aria-hidden="true" />
              <div>
                <p className="font-semibold text-white">Immutable Audit &amp; Ledger Trail</p>
                <p className="mt-0.5 text-slate-400">
                  Stock adjustments, FEFO reservations, dispatches, and receipts record append-only transactions.
                </p>
              </div>
            </div>
          </div>
        </div>

        <p className="mb-mono text-[11px] text-slate-400">
          SYNTHETIC DATA PROTOTYPE · NO PATIENT RECORDS
        </p>
      </aside>

      {/* Right Sign-In Column */}
      <div className="flex min-w-0 flex-1 flex-col justify-center px-4 py-10 sm:px-8">
        <main id="main" className="mx-auto w-full max-w-md space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link
              href="/"
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold text-[#475569] transition-colors hover:bg-[#E2E8F0]/60 hover:text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
            >
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              Back to MediBridge overview
            </Link>
            <span className="inline-flex items-center gap-1 rounded-[5px] border border-[#99F6E4] bg-[#F0FDFA] px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-[#0F766E]">
              <FlaskConical className="size-3" aria-hidden="true" />
              Synthetic Demonstration
            </span>
          </div>

          <div className="rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-[0_8px_28px_-6px_rgba(15,23,42,0.08)] sm:p-8">
            <div className="mb-6 flex items-center gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-[#0B1220] text-[#14B8A6]">
                <ShieldPlus className="size-5" aria-hidden="true" />
              </span>
              <div>
                <h1 className="text-xl font-semibold tracking-[-0.02em] text-[#0F172A]">
                  Sign in to MediBridge
                </h1>
                <p className="text-xs text-[#475569]">
                  Role-scoped access for facility operators and administrators
                </p>
              </div>
            </div>

            <form
              className="space-y-4"
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                setError("");
                const data = new FormData(e.currentTarget);
                try {
                  const r = await signIn("credentials", {
                    email: data.get("email"),
                    password: data.get("password"),
                    redirect: false,
                    callbackUrl: "/dashboard",
                  });
                  if (r?.ok) router.push("/dashboard");
                  else
                    setError(
                      "Sign-in failed. Check your credentials and try again.",
                    );
                } catch {
                  setError("Sign-in is unavailable. Please try again.");
                } finally {
                  setBusy(false);
                }
              }}
            >
              <div>
                <label
                  htmlFor="login-email"
                  className="block text-xs font-semibold uppercase tracking-[0.04em] text-[#334155]"
                >
                  Email
                </label>
                <input
                  id="login-email"
                  className="mt-1.5 block h-10 w-full rounded-md border border-[#CBD5E1] bg-white px-3 text-sm text-[#0F172A] placeholder:text-[#64748B] transition-colors hover:border-[#94A3B8] focus-visible:border-[#0F766E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                  name="email"
                  type="email"
                  autoComplete="username"
                  placeholder="operator@demo.medibridge.invalid"
                  aria-invalid={Boolean(error) || undefined}
                  required
                />
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-xs font-semibold uppercase tracking-[0.04em] text-[#334155]"
                >
                  Password
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="login-password"
                    className="block h-10 w-full rounded-md border border-[#CBD5E1] bg-white py-2 pr-10 pl-3 text-sm text-[#0F172A] transition-colors hover:border-[#94A3B8] focus-visible:border-[#0F766E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    maxLength={128}
                    aria-invalid={Boolean(error) || undefined}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={
                      showPassword
                        ? "Mask entered secret"
                        : "Reveal entered secret"
                    }
                    aria-controls="login-password"
                    aria-pressed={showPassword}
                    className="absolute inset-y-1 right-1 inline-flex w-8 items-center justify-center rounded text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                  >
                    {showPassword ? (
                      <EyeOff className="size-4" aria-hidden="true" />
                    ) : (
                      <Eye className="size-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {error ? (
                <p
                  role="alert"
                  className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs font-medium text-[#991B1B]"
                >
                  {error}
                </p>
              ) : null}

              <Button
                disabled={busy}
                type="submit"
                className="min-h-[42px] w-full font-semibold"
              >
                {busy ? "Signing in…" : "Sign in"}
              </Button>
            </form>

            <p className="mt-5 border-t border-[#E2E8F0] pt-4 text-xs leading-5 text-[#475569]">
              Evaluating in read-only synthetic mode? Return to the{" "}
              <Link
                href="/"
                className="font-semibold text-[#0F766E] underline hover:text-[#115E59]"
              >
                MediBridge homepage
              </Link>{" "}
              for one-click read-only evaluator entry.
            </p>
          </div>
        </main>
      </div>
    </div>
  );
}
