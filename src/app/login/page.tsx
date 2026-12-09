"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { ArrowLeft, FlaskConical, ShieldPlus } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function Login() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  return (
    <div className="flex min-h-screen flex-col justify-center bg-[#F8FAFC] px-4 py-10 text-[#0F172A]">
      <main id="main" className="mx-auto w-full max-w-md space-y-5">
        <div className="flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold text-[#475569] transition-colors hover:bg-[#E2E8F0]/60 hover:text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            Back to MediBridge overview
          </Link>
          <span className="inline-flex items-center gap-1 rounded-full border border-[#BAE6FD] bg-[#F0F9FF] px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-[#075985]">
            <FlaskConical className="size-3" aria-hidden="true" />
            Synthetic Demonstration
          </span>
        </div>

        <div className="rounded-lg border border-[#E2E8F0] bg-white p-6 shadow-sm sm:p-8">
          <div className="mb-6 flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-[#1E40AF] text-white">
              <ShieldPlus className="size-5" aria-hidden="true" />
            </span>
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-[#0F172A]">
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
            <label className="block text-sm font-medium text-[#0F172A]">
              Email
              <input
                className="mt-1.5 block w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] placeholder:text-[#64748B] focus-visible:border-[#2563EB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
                name="email"
                type="email"
                autoComplete="username"
                placeholder="operator@demo.medibridge.invalid"
                aria-invalid={Boolean(error) || undefined}
                required
              />
            </label>
            <label className="block text-sm font-medium text-[#0F172A]">
              Password
              <input
                className="mt-1.5 block w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] focus-visible:border-[#2563EB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
                name="password"
                type="password"
                autoComplete="current-password"
                maxLength={128}
                aria-invalid={Boolean(error) || undefined}
                required
              />
            </label>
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
              className="min-h-[42px] w-full bg-[#1E40AF] text-white hover:bg-[#1D4ED8]"
            >
              {busy ? "Signing in…" : "Sign in"}
            </Button>
          </form>

          <p className="mt-5 border-t border-[#E2E8F0] pt-4 text-xs leading-5 text-[#475569]">
            Inspecting as a hackathon judge? Return to the{" "}
            <Link
              href="/"
              className="font-semibold text-[#1E40AF] underline hover:text-[#1D4ED8]"
            >
              MediBridge homepage
            </Link>{" "}
            for one-click read-only evaluator entry.
          </p>
        </div>
      </main>
    </div>
  );
}
