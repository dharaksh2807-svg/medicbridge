import Link from "next/link";
import { ArrowLeft, Compass, LayoutDashboard } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function NotFoundPage() {
  return (
    <main
      id="main"
      className="flex min-h-screen flex-col items-center justify-center bg-[#F8FAFC] px-4 py-12"
    >
      <div className="w-full max-w-md rounded-lg border border-[#E2E8F0] bg-white p-6 shadow-[0_1px_3px_rgba(15,23,42,0.05)] sm:p-8">
        <div className="flex items-center justify-between gap-2">
          <span className="flex size-10 items-center justify-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-[#334155]">
            <Compass className="size-5" aria-hidden="true" />
          </span>
          <span className="mb-mono rounded border border-[#CBD5E1] bg-[#F8FAFC] px-2 py-0.5 text-xs font-semibold text-[#475569]">
            HTTP 404
          </span>
        </div>
        <h1 className="mt-4 text-xl font-semibold tracking-[-0.02em] text-[#0F172A]">
          Page not found
        </h1>
        <p className="mt-2 text-sm leading-5 text-[#475569]">
          The requested MediBridge route does not exist or has been relocated within the workspace navigation.
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-2.5">
          <Button asChild>
            <Link href="/dashboard">
              <LayoutDashboard className="size-4" aria-hidden="true" />
              <span>Open Dashboard</span>
            </Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href="/">
              <ArrowLeft className="size-4" aria-hidden="true" />
              <span>Overview</span>
            </Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
