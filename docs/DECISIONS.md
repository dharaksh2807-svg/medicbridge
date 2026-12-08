# MediBridge — Architecture Decision Record

## Phase 4A: Lifecycle resolution and additive operational APIs

The owner explicitly approved retaining the binding lifecycle on December 7,
2026: approval atomically enters RESERVED, full receipt enters COMPLETED, and
EXCEPTION remains. No lifecycle amendment. Before shared implementation edits,
the Codex lead approves the API and receipt-reference schema additions documented
in [PHASE_4A_BACKEND.md](API_OPERATIONS.md), including transit/extension actions,
strict server validation, verified receipt and per-delivery duplicate protection.

> Phase 0D: `IMPLEMENTATION_CONTRACT.md` is binding where earlier draft text conflicts. Phase 0C.3 verification was skipped by owner choice; see `PHASE_1_READINESS.md`.

## ADR-001: Modular monolith
**Decision:** One Next.js application and one PostgreSQL database with modular domain boundaries.  
**Reason:** Five-day hackathon timeline; lower operational complexity and easier integration.  
**Consequence:** Enforce module ownership and avoid circular dependencies.

## ADR-002: PostgreSQL is the source of truth
**Decision:** Neon PostgreSQL stores master data, inventory, ledger, workflow and audit.  
**Reason:** Relational consistency and transactional stock operations.  
**Consequence:** All authoritative mutations pass through server-side services and transactions.

## ADR-003: Append-only inventory ledger
**Decision:** Every stock movement is recorded as an immutable ledger event.  
**Reason:** Traceability, reconciliation and prevention of silent balance edits.  
**Consequence:** Corrections require compensating events; balance convention must be consistent.

## ADR-004: Deterministic baseline forecasting
**Decision:** Start with rolling average and optional exponential smoothing.  
**Reason:** Explainable, testable and achievable without training data.  
**Consequence:** Forecasts are estimates; display data quality and assumptions.

## ADR-005: AI is explanatory, not authoritative
**Decision:** LLM may explain structured results; it cannot calculate authoritative quantities, approve transfers or mutate stock.  
**Reason:** Reproducibility, safety and auditability.  
**Consequence:** Template explanations are mandatory fallback.

## ADR-006: Routing provider adapter with simulated fallback
**Decision:** Isolate OSRM-compatible routing behind an interface; use deterministic fixtures when unavailable.  
**Reason:** Demo reliability and provider independence.  
**Consequence:** Every route carries provenance; straight-line and road distance remain distinct.

## ADR-007: Human approval for operational actions
**Decision:** Transfers and purchase orders require authorised human approval.  
**Reason:** Prototype is decision support, not autonomous supply-chain execution.  
**Consequence:** Implement role scope, separation of duties and audit trail.

## ADR-008: Synthetic data only
**Decision:** No patient data or real facility inventory is used.  
**Reason:** Hackathon scope and privacy.  
**Consequence:** All demo data and logistics pricing must be labelled synthetic/simulated.

## ADR-009: Shared contracts have a single owner
**Decision:** Codex lead owns Prisma schema, migrations, DTOs and API contracts.  
**Reason:** Prevent parallel agents from creating incompatible models.  
**Consequence:** Other agents work against approved contracts and submit change proposals.

## 10. Open decisions to resolve before implementation
1. Choose UUID or CUID2 consistently.
2. Confirm Prisma major version and exact Neon adapter/connection configuration.
3. Confirm Auth.js provider and password strategy for seeded demo users.
4. Decide whether inventory ledger stores signed deltas, bucket movements, or both; ensure reconciliation.
5. Define facility timezone policy for expiry date boundaries.
6. Define minimum remaining shelf life per recipient/medicine; no universal default should be presented as clinical policy.
7. Choose currency and synthetic pricing profile for demo.
8. Decide if OSRM public endpoint is used or only simulated route fixtures; do not depend on public service availability.
9. Confirm whether map tiles are available without an API key and comply with provider usage policy.
10. Confirm exact transfer state transitions for post-dispatch cancellation/loss/damage.
11. Define how partial receipt discrepancies are resolved.
12. Confirm which user roles can approve transfers and purchase orders in demo.
13. Decide whether to include optional Gemini API integration or template-only explanations.
14. Define forecast window, alpha and data sufficiency threshold in configuration.
15. Confirm demo clock and seed reset approach.


## 7. Phase 0C.2 owner-approved decisions
**Status:** DEC-01 through DEC-12 approved by the project owner using the exact modified rules in `docs/PHASE_0C1_FINAL_REVIEW.md`. This section and `docs/IMPLEMENTATION_CONTRACT.md` supersede earlier open/draft alternatives.

- DEC-01: canonical six roles; permission union constrained by facility memberships.
- DEC-02: network summary vs facility-scoped operational visibility; procurement separation of duties; 401/403 distinction.
- DEC-03: donor-scoped approval with requester/approver separation; donor-scoped dispatch; recipient-scoped receipt.
- DEC-04: required batch ledger and four signed bucket deltas; disjoint bucket invariant; atomic consumption; expiry/write-off semantics.
- DEC-05: remove InboundSupply; derive confirmed inbound from eligible transfer and PO lines.
- DEC-06: request-level IdempotencyRecord; non-unique ledger/event correlation keys.
- DEC-07: atomic PENDING_APPROVAL -> RESERVED using stable-order PostgreSQL row locks; dispatch reserved allocations only.
- DEC-08: 48-hour/requiredBy reservation expiry using injected clock; no cron daemon.
- DEC-09: good/damaged/discrepancy receipt accounting, expiry mismatch guard and close-exception endpoint.
- DEC-10: pre-dispatch-only cancellation with atomic reservation release and mandatory reason.
- DEC-11: one donor/recipient per Transfer; sequential split fulfillment; no LP solver.
- DEC-12: expiry-aware FEFO projection, donor safety fallback, arrival-time need, shelf-life warnings, cold-chain hard constraints, capacity cap and urgency-tier-first ordering.

INV-01 approved: UUID IDs; Neon pooled runtime and direct migration URLs. INV-05 approved: INR and fixed scenarioAsOf. INV-02 deferred to Phase 1; INV-03 and INV-04 deferred to logistics implementation. No remaining Phase 0C.1 owner approvals are open.


## ADR-010: Phase 2A backend integration details (Codex lead approval)

The owner requested backend core implementation on 2026-12-07. Codex lead approves the additive endpoint/DTO definitions in `API_OPERATIONS.md` and `src/contracts/core.ts`: supplier catalogue CRUD, PO listing, scoped dashboard totals, daily observed consumption groups and body reason/idempotency fields for every mutation. Existing inventory/PO role policy is retained. PO price must match the configured synthetic SupplierMedicine offer; subtotal is calculated server-side. Partial PO receipt retains APPROVED/ORDERED until fully received.

A normalized medicine identity unique SQL index implements the product requirement to prevent duplicate ingredient/form/strength/unit catalogue entries without changing Prisma model fields or rewriting history. The migration fails for pre-existing duplicates; it never auto-merges them. Domain ownership is preserved: existing inventory helpers are reused, and no forecasting/redistribution domain module is added. Integration tests use disposable PostgreSQL schemas and the existing synthetic seed. See Phase 2A handoff for exact payloads, permissions, defaults and limits.


## Phase 5A local integration decision — December 8, 2026

Codex lead approved the executive dashboard presentation endpoint documented in `API_CONTRACTS.md`. It reuses scoped authoritative services and the existing UI layout. Unsupported summary metrics remain unavailable. The transfer, procurement, explanation and simulation bindings use existing operational contracts. Transfer explanation stock visibility is recipient-scoped. Simulation snapshots are creator-scoped and rechecked against current facility memberships. The simulation adapter rejects mixed facility-local dates and excludes inbound lacking ETA. These adapter limits preserve the existing domain engine and avoid fabricated inputs.
