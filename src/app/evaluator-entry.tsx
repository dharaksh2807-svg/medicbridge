"use client";
import { useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
export function EvaluatorEntry() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <div>
      <button
        type="button"
        className="rounded bg-blue-800 px-5 py-3 font-semibold text-white disabled:opacity-60"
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
        {busy ? "Opening demonstration…" : "Enter read-only synthetic demo"}
      </button>
      {error && (
        <p role="alert" className="mt-3 text-red-800">
          {error}
        </p>
      )}
    </div>
  );
}
