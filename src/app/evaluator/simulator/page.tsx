import Link from "next/link";
import { redirect } from "next/navigation";
import { requirePrincipal } from "@/server/auth/session";
import { getClock } from "@/server/clock";
import { ApiFailure } from "@/server/api/errors";
import { evaluatorSimulationExample } from "@/server/services/evaluator-simulation";
export const dynamic = "force-dynamic";
export default async function EvaluatorSimulator() {
  await requirePrincipal().catch((error) => {
    if (error instanceof ApiFailure && error.status === 401) redirect("/login");
    throw error;
  });
  const result = evaluatorSimulationExample(getClock());
  return (
    <main id="main" className="mx-auto max-w-4xl space-y-5 p-8">
      <p className="font-semibold text-blue-800">
        STATELESS SYNTHETIC SIMULATION
      </p>
      <h1 className="text-3xl font-semibold">Demand-surge example</h1>
      <p>
        This illustrative fixture has 100 usable units, 5 units of daily demand,
        10 units of safety stock and no inbound supply. The scenario doubles
        daily demand to 10 units. The existing deterministic simulation engine
        compares the baseline with the hypothetical result at the fixed scenario
        clock.
      </p>
      <p>
        All quantities below are simulated. The example uses an isolated
        in-memory fixture and saves no run, inventory, ledger or operational
        change.
      </p>
      <h2 className="text-xl font-semibold">Before and after</h2>
      <pre
        tabIndex={0}
        aria-label="Before and after simulation comparison JSON"
        className="overflow-auto rounded border bg-slate-50 p-4 text-sm"
      >
        {JSON.stringify(result.comparison, null, 2)}
      </pre>
      <details>
        <summary className="cursor-pointer underline">
          Inspect result metadata and assumptions
        </summary>
        <pre
          tabIndex={0}
          aria-label="Simulation metadata, assumptions, and applied mutations JSON"
          className="overflow-auto p-4 text-sm"
        >
          {JSON.stringify(
            {
              metadata: result.metadata,
              assumptions: result.assumptions,
              appliedMutations: result.appliedMutations,
            },
            null,
            2,
          )}
        </pre>
      </details>
      <Link className="underline" href="/evaluator">
        Return to evaluator walkthrough
      </Link>
    </main>
  );
}
