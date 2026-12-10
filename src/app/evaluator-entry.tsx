"use client";
import { useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2, ShieldCheck } from "lucide-react";

export function EvaluatorEntry() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <div className="space-y-2.5">
      <button
        type="button"
        className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md bg-[#0F766E] px-5 py-2.5 text-sm font-semibold text-white shadow-[0_1px_2px_rgba(15,23,42,0.12)] transition-colors hover:bg-[#115E59] active:bg-[#134E4A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-60 sm:w-auto"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError("");
          try {
            const result = await signIn("evaluator", {
              redirect: false,
              callbackUrl: "/evaluator",
            });
            if (result?.ok) router.push("/evaluator");
            else
              setError(
                "Evaluator entry is unavailable. Please try again shortly.",
              );
          } catch {
            setError(
              "Evaluator entry is unavailable. Please try again shortly.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? (
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        ) : (
          <ShieldCheck className="size-4" aria-hidden="true" />
        )}
        <span>{busy ? "Opening demonstration…" : "Enter read-only synthetic demo"}</span>
        {!busy ? <ArrowRight className="size-4" aria-hidden="true" /> : null}
      </button>
      {error && (
        <p
          role="alert"
          className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs font-medium text-[#991B1B]"
        >
          {error}
        </p>
      )}
    </div>
  );
}
