import Link from "next/link";
import { redirect } from "next/navigation";
import { requirePrincipal } from "@/server/auth/session";
import { ApiFailure } from "@/server/api/errors";
export const dynamic = "force-dynamic";
const capabilities = [
  [
    "Predictive stockout intelligence",
    "/intelligence/stockouts",
    "Inspect usable stock, consumption, forecast method, projected stockout and data quality.",
  ],
  [
    "Medicine expiry intelligence",
    "/intelligence/expiry",
    "Inspect eligible batches, FEFO order and estimated unused stock before expiry.",
  ],
  [
    "Smart redistribution",
    "/redistribution",
    "Open a recommendation and compare donor eligibility, ETA, route provenance and simulated INR costs.",
  ],
  [
    "Procurement planning",
    "/procurement",
    "Inspect calculated need, confirmed inbound supply, lead time, pack sizes and minimum orders.",
  ],
  [
    "AI decision intelligence",
    "/redistribution",
    "Open a recommendation explanation. Evaluator requests return verified cached Gemini content or an explicitly labelled deterministic preview.",
  ],
];
export default async function EvaluatorGuide() {
  const actor = await requirePrincipal().catch((error) => {
    if (error instanceof ApiFailure && error.status === 401) redirect("/login");
    throw error;
  });
  return (
    <main id="main" className="mx-auto max-w-3xl space-y-6 p-8">
      <p className="font-semibold text-blue-800">
        READ-ONLY SYNTHETIC DEMONSTRATION
      </p>
      <h1 className="text-3xl font-semibold">Evaluator walkthrough</h1>
      <p>
        The dedicated evaluator can inspect authorized synthetic facilities.
        Inventory, transfers, procurement, administration, recalculation and
        saved simulation writes are blocked by the server.
      </p>
      <p>
        {actor.isEvaluator
          ? `Evaluator scope covers ${actor.facilityIds.length} authorized synthetic facilities.`
          : "You are viewing this guide with your ordinary account permissions."}
      </p>
      <ol className="list-decimal space-y-5 pl-6">
        {capabilities.map(([title, href, detail]) => (
          <li key={title}>
            <h2 className="font-semibold">
              <Link className="underline" href={href}>
                {title}
              </Link>
            </h2>
            <p>{detail}</p>
          </li>
        ))}
      </ol>
      <p>
        Forecasts and expiry exposure are estimated. Transport rate cards are
        simulated INR amounts. Routing provenance is shown separately from
        straight-line distance. Gemini narration is optional and strictly
        verified.
      </p>
      <nav
        aria-label="Additional evaluator demonstrations"
        className="flex flex-wrap gap-5"
      >
        <Link className="underline" href="/evaluator/simulator">
          Inspect stateless demand-surge simulation
        </Link>
        <Link className="underline" href="/logistics/map">
          Inspect logistics map
        </Link>
        <Link className="underline" href="/dashboard">
          Open dashboard
        </Link>
        <Link className="underline" href="/login">
          Ordinary account sign-in
        </Link>
      </nav>
    </main>
  );
}
