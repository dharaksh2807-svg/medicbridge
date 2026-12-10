"use client";

import Link from "next/link";
import { AlertTriangle, ArrowLeft, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function ErrorBoundary({ reset }: { reset: () => void }) {
  return (
    <main
      id="main"
      className="flex min-h-screen flex-col items-center justify-center bg-[#F8FAFC] px-4 py-12"
    >
      <div className="w-full max-w-md rounded-lg border border-[#E2E8F0] bg-white p-6 shadow-[0_1px_3px_rgba(15,23,42,0.05)] sm:p-8">
        <div className="flex size-10 items-center justify-center rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]">
          <AlertTriangle className="size-5" aria-hidden="true" />
        </div>
        <h1 className="mt-4 text-xl font-semibold tracking-[-0.02em] text-[#0F172A]">
          This page is unavailable
        </h1>
        <p className="mt-2 text-sm leading-5 text-[#475569]">
          An unexpected rendering or data loading interruption occurred. Authoritative inventory records remain unchanged.
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-2.5">
          <Button onClick={reset}>
            <RefreshCw className="size-4" aria-hidden="true" />
            <span>Retry</span>
          </Button>
          <Button variant="outline" asChild>
            <Link href="/">
              <ArrowLeft className="size-4" aria-hidden="true" />
              <span>Return to MediBridge</span>
            </Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
