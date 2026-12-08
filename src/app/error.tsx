"use client";
import { Button } from "@/components/ui/button";
export default function ErrorBoundary({ reset }: { reset: () => void }) {
  return (
    <main id="main" className="mx-auto max-w-xl space-y-4 p-8">
      <h1 className="text-2xl font-semibold">This page is unavailable</h1>
      <p>Please try again.</p>
      <Button onClick={reset}>Retry</Button>
    </main>
  );
}
