import Link from "next/link";
import { getEvaluatorConfig } from "@/server/auth/evaluator-config";
import { EvaluatorEntry } from "./evaluator-entry";
export const dynamic = "force-dynamic";
export default function Home() {
  return (
    <main id="main" className="mx-auto max-w-3xl space-y-6 p-8 sm:p-12">
      <p className="text-sm font-semibold text-blue-800">
        SYNTHETIC DATA PROTOTYPE
      </p>
      <h1 className="text-4xl font-semibold">MediBridge</h1>
      <p>
        Medicine supply intelligence that connects shortage warnings with safe
        replenishment decisions across synthetic healthcare facilities.
      </p>
      <section aria-labelledby="capabilities" className="space-y-3">
        <h2 id="capabilities" className="text-2xl font-semibold">
          Five capabilities to inspect
        </h2>
        <ul className="list-disc space-y-3 pl-6">
          <li>
            <strong>Predictive stockout intelligence.</strong> Inspect
            consumption, forecast methods, projected shortage dates and data
            quality.
          </li>
          <li>
            <strong>Medicine expiry intelligence.</strong> Review batch
            eligibility, FEFO order and estimated units at risk of expiry.
          </li>
          <li>
            <strong>Smart redistribution.</strong> Compare donor eligibility,
            protected stock, route provenance, estimated ETA and simulated INR
            costs.
          </li>
          <li>
            <strong>Procurement planning.</strong> Inspect replenishment needs,
            confirmed inbound supply and supplier pack-size and minimum-order
            constraints.
          </li>
          <li>
            <strong>AI decision intelligence.</strong> Inspect structured facts,
            verified cached Gemini explanations when available and labelled
            deterministic previews.
          </li>
        </ul>
      </section>
      <section
        aria-labelledby="provenance"
        className="space-y-3 rounded border p-5"
      >
        <h2 id="provenance" className="text-xl font-semibold">
          Demonstration provenance
        </h2>
        <p>
          All facilities, medicines and operations shown are synthetic.
          Forecasts and expiry exposure are deterministic estimates. Route
          sources are labelled, ETAs are estimates and INR rate cards are
          simulated. AI explanations are advisory. Human approval controls
          operational actions.
        </p>
        <p>
          Evaluator access is read-only across explicitly authorized synthetic
          facilities. A stateless demand-surge example demonstrates the
          simulator. Explanation previews use verified cached content or
          deterministic templates.
        </p>
        {getEvaluatorConfig() ? (
          <EvaluatorEntry />
        ) : (
          <p>Public evaluator entry is currently disabled.</p>
        )}
      </section>
      <p>
        <Link className="underline" href="/login">
          Ordinary account sign-in
        </Link>
      </p>
    </main>
  );
}
