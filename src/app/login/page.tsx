"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { Button } from "@/components/ui/button";
export default function Login() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <main id="main" className="mx-auto max-w-md p-8">
      <p className="mb-3 text-sm text-blue-800">SYNTHETIC DEMONSTRATION</p>
      <h1 className="mb-6 text-2xl font-semibold">Sign in to MediBridge</h1>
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
              setError("Sign-in failed. Check your credentials and try again.");
          } catch {
            setError("Sign-in is unavailable. Please try again.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="block">
          Email
          <input
            className="mt-1 block w-full rounded border p-2"
            name="email"
            type="email"
            autoComplete="username"
            aria-invalid={Boolean(error) || undefined}
            required
          />
        </label>
        <label className="block">
          Password
          <input
            className="mt-1 block w-full rounded border p-2"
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
        <Button disabled={busy} type="submit">
          {busy ? "Signing in…" : "Sign in"}
        </Button>
      </form>
    </main>
  );
}
