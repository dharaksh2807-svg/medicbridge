# Final security contract decision

Codex lead decision for task FINAL-EVALUATOR-SECURITY on the owner's security-hardening request, based on binding IMPLEMENTATION_CONTRACT.md sections 1.1 and 1.2.

## Donor visibility

Keep permitted aggregated donor-candidate comparisons, including eligibility, eligible transfer quantity, safety stock comparisons, projected donor residual and days of cover, route provenance, ETA and simulated cost. These support the contract's network candidate summary tier. Raw batch identity, batch allocation IDs, facility ledger, manual adjustments, quarantine notes and internal audit details require facility scope.

The recommendation and logistics serializers already omit out-of-scope donor allocation IDs and batch details. Rejection narratives now use eligibility codes for out-of-scope donors, so detailed domain messages cannot introduce raw batch identifiers. The explanation redactor independently removes raw donor batches even if donor-safety metadata is absent. Aggregate comparisons remain intact.

## Donor-only transfer explanations

A transfer participant may inspect the shared transfer record from either endpoint. Donor-only viewers receive transfer context and public facility metadata, with recipient operational quantities, demand, policy, stockout booleans and horizon redacted. The builder skips recipient intelligence calculations entirely for those viewers.

The internal ExplanationFactBundle stockoutPrediction fields `usableAvailableQuantity`, `confirmedInboundQuantity`, `openProposedQuantity`, `isCurrentlyStockedOut`, `willStockoutWithinHorizon` and `horizonDays` now accept null for redaction. Existing scoped values remain populated. The shelfLifePolicyMissing flag also accepts null for a redacted recipient policy, distinguishing unknown from missing. Disclosures explicitly state donor-only recipient redaction. This changes no Prisma schema.

## Antigravity handoff

No dashboard UI component or client adapter is modified. The dashboard server layout adds the evaluator-mode notice and walkthrough links. The public homepage, entry button and evaluator pages are part of evaluator access ownership.

The API explanation envelope stays compatible with the existing explanation panel. Deterministic previews include `facts.ephemeralPreview=true` and an `uncertaintyDisclosures` entry. Out-of-scope donor raw arrays stay empty as before. If a future UI renders the internal nullable stockout facts, it must display a redacted/unknown state instead of coercing null to zero. Existing aggregate donor numeric DTOs retain their types and semantics.

## Circuit lifetime and clocks

Only provider failure counters and an operational cooldown deadline are shared between requests within one process. Provider/model/credential/timeout configuration changes reset that state. No bundle, narrative or visibility scope is stored in the breaker. Fixed scenario time continues to determine domain facts and generatedAt. Wall-clock time determines cooldown and cached-failure recovery.
