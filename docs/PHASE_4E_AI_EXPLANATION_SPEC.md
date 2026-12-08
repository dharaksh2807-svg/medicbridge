# MediBridge — Phase 4E: AI Decision Explanation & Safety Technical Specification

**Status:** Implemented on feature branch `feat/phase-4e-ai-explanations`
**Binding Baseline:** `docs/IMPLEMENTATION_CONTRACT.md`, `docs/ALGORITHMS.md`, `docs/ARCHITECTURE.md`

## 1. Architecture Overview

The MediBridge explanation layer is a strictly read-only narration boundary downstream of the deterministic domain engines (`src/domain/forecasting`, `src/domain/expiry`, `src/domain/emergency`, logistics, redistribution, and procurement).

1. **Contract (`src/contracts/explanations.ts`):** Strict Zod v4 schema (`explanationFactBundleSchema`) covering all 16 required explanation fields plus mandatory uncertainty/provenance metadata.
2. **RBAC Redactor & Hashing (`src/domain/explanations/redactor.ts`):** Enforces `IMPLEMENTATION_CONTRACT.md` §1.2 cross-facility visibility tiers (`AGGREGATED_CANDIDATE_SUMMARY` vs `SCOPED_FACILITY_DETAIL`) and computes deterministic SHA-256 `factBundleHash` cache keys.
3. **Deterministic Templates (`src/domain/explanations/templates.ts`):** Pure, zero-dependency renderers for all 7 scenarios (`STOCKOUT_PREDICTION`, `EXPIRY_RISK`, `DONOR_SELECTION`, `REJECTED_DONOR`, `EMERGENCY_PRIORITISATION`, `PROCUREMENT`, `DELIVERY_DELAY`), serving as both default offline mode and guaranteed safety fallback.
4. **Post-Generation Safety Verifier (`src/domain/explanations/verifier.ts`):** Enforces zero invented quantities (numeric allowlist with integer minor-unit INR `/ 100` projection), blocks clinical treatment/dosing/substitution advice, blocks unauthorized transfer/PO approval claims, validates `citedFactKeys`, and requires mandatory uncertainty disclosures.
5. **Orchestrator (`src/domain/explanations/orchestrator.ts`):** Coordinates optional LLM execution, circuit breaking (5 consecutive failures -> 60s cooldown), safety verification, and silent deterministic fallback.
6. **Optional Gemini Provider (`src/server/providers/gemini-explanation-provider.ts`):** Server-only adapter gated behind `MEDIBRIDGE_AI_EXPLANATIONS_ENABLED="true"` and `GEMINI_API_KEY`.
7. **Service & Route (`src/server/services/explanations.ts`, `src/app/api/v1/explanations/route.ts`):** Enforces facility RBAC scope, caches in `DecisionExplanation`, and logs `EXPLANATION_SAFETY_FALLBACK` to `AuditEvent`.

## 2. Structured Explanation Contract (16 Required Fields)

1. `recommendationId` (plus optional `transferId`, `transferCode`, `purchaseOrderId`)
2. `recipientFacility`
3. `donorFacility` (nullable for non-transfer scenarios)
4. `medicineAndBatch` (canonical medicine metadata + FEFO-ordered batches)
5. `shortageCause` (primary cause enum, `urgencyTier`, clamped `priorityScore`, `demandSurgeRatio`, `reasonCodes`)
6. `stockoutPrediction` (pre-computed `usableAvailableQuantity`, `confirmedInboundQuantity`, `openProposedQuantity`, ADU, `daysOfSupply`, `projectedStockoutAt`, `safetyStockBreachAt`, `dataQuality`, `UNVALIDATED_PROTOTYPE_BASELINE`)
7. `transferQuantity` (need at arrival, transferable/recommended quantities, `cappedByVehicleCapacity`, procurement MOQ/pack size/supplier fields)
8. `donorSafetyInformation` (horizon-protected safety stock, residual stock, `donorDemandDataLimited`, RBAC `visibilityTier`)
9. `expiryInformation` (facility-local date, days until expiry, remaining shelf life at arrival, policy minimum, `shelfLifePolicyMissing`, potentially unused estimate, `requiresHumanReview`)
10. `distance` (separate Haversine straight-line vs road distance, route source, timestamp, provenance)
11. `eta` (preparation/handling/travel/receiving minutes, total ETA, expected arrival, original arrival, delay minutes, `isEstimate: true`)
12. `deliveryDeadline` (deadline timestamp, safety buffer, margin minutes, `ON_TIME | LATE | UNKNOWN`, rescue flag)
13. `transportationCost` (integer minor units, ISO 3-char currency `INR`, itemized breakdown, `CONFIGURED_SIMULATION | QUOTE | INCOMPLETE`)
14. `constraintsPassed` (typed code/category/severity/summary/metrics)
15. `constraintsFailed` (typed code/category/severity/summary/metrics)
16. `recommendedNextAction` (advisory action code, summary, required `RoleCode[]`, `requiresHumanApproval: true`, `isAutomatedExecutionPermitted: false`)

## 3. Safety Rules Enforcement

- **Do not invent facts:** Closed-world strict Zod input + `citedFactKeys` path verification.
- **Do not invent quantities:** Post-generation numeric allowlist check rejects any number absent from the authorized bundle.
- **Do not independently calculate authoritative stock:** Only pre-computed `usableAvailableQuantity` enters the bundle; raw ledger rows are excluded.
- **Do not make clinical treatment decisions:** Clinical policy guard rejects dosing, prescribing, therapeutic substitution, or patient-outcome claims; service risk is strictly `FACILITY_SERVICE_CONTINUITY`.
- **Do not approve transfers:** Read-only service boundary + approval-claim guard + mandatory `ADVISORY_NOTICE`.
- **Clearly disclose uncertainty:** Mandatory disclosures for `UNVALIDATED_PROTOTYPE_BASELINE`, `LIMITED`/`INSUFFICIENT` demand quality, `SIMULATED`/`ESTIMATED` provenance, `DONOR_DEMAND_DATA_LIMITED`, `SHELF_LIFE_POLICY_MISSING`, and `UNCONFIGURED` criticality.
- **Use only authorised structured data:** Server-side `requireScope` + `redactFactBundleForVisibility` + exclusion of untrusted free-text notes.

## 4. Optional Gemini API Integration & Cost Considerations (December 2026 Rates)

- **Environment variables:** `MEDIBRIDGE_AI_EXPLANATIONS_ENABLED` (default `"false"`), `GEMINI_API_KEY`, `GEMINI_EXPLANATION_MODEL` (default `"gemini-3.5-flash-lite"`), `GEMINI_EXPLANATION_TIMEOUT_MS` (default `4000`).
- **Standard API rates per 1M tokens (input / output / cached input):**
  - `gemini-3.5-flash-lite` (recommended default): \$0.30 / \$2.50 / \$0.03 (~ \$0.895 per 1,000 uncached calls at 900 in / 250 out tokens)
  - `gemini-4-hydrogen`: \$1.50 / \$7.50 / \$0.075 (~ \$3.225 per 1,000 calls)
  - `gemini-4-neon`: \$3.00 / \$15.00 / \$0.15 (~ \$6.450 per 1,000 calls)
  - `DeterministicTemplateExplanationProvider`: \$0.00 at all volumes, <1ms latency.
- **Cost controls:** `factBundleHash` caching in `DecisionExplanation`, deterministic-first routing for `LOW` urgency, `maxOutputTokens: 600`, `temperature: 0.1`, and optional Batch API (50% discount) for scheduled nightly digests.
