# MediBridge — Product and System Specification

> Phase 0D: `IMPLEMENTATION_CONTRACT.md` is binding where earlier draft text conflicts. Phase 0C.3 verification was skipped by owner choice; see `PHASE_1_READINESS.md`.

**Status:** Phase 0A architecture baseline  
**Target:** Five-day AI-assisted hackathon prototype  
**Data policy:** Synthetic demonstration data only  
**Architecture:** Modular monolith

## 1. Product purpose

MediBridge is a multi-facility medicine-supply intelligence platform. It helps authorised healthcare operations staff identify likely medicine shortages before stockout, detect potentially avoidable expiry, compare donor facilities, evaluate transport feasibility and cost, and submit controlled redistribution or procurement proposals.

The prototype demonstrates decision support using synthetic facility, inventory, batch, consumption, supplier and transport data. It is not a clinical decision system and does not connect to real hospital systems.

## 2. Goals and non-goals

### Goals
- Give authorised users a facility-level view of medicine availability and risk.
- Maintain traceable, batch-aware inventory movements.
- Estimate demand and projected stockout dates from historical consumption.
- identify expiry exposure and apply FEFO to eligible batches.
- Find donor candidates without violating donor safety stock or batch constraints.
- Compare geographic distance, road distance, ETA, deadline feasibility and estimated transport cost.
- Produce explainable redistribution and procurement recommendations.
- Require human approval for operational transfers and purchases.
- Provide deterministic scenario simulation and audit history.

### Non-goals for the hackathon
- Patient-level data, patient recommendations or clinical prescribing.
- Real-world hospital/pharmacy integrations, EHR/ERP integrations or production procurement.
- Autonomous ordering, dispatch, approval or inventory adjustment.
- Guaranteed live traffic, vehicle tracking or real carrier quotes.
- A trained ML forecasting model or claims of clinically validated accuracy.
- Microservices, Kubernetes, event streaming infrastructure or complex optimisation solvers.

## 3. Users and roles

| Role | Purpose | Typical permissions |
|---|---|---|
| Platform admin | Configure prototype and users | Manage users, facilities, catalogue, configuration; view audit |
| Facility manager | Operate one or more assigned facilities | View facility inventory, request transfers, approve within delegated scope |
| Inventory officer | Maintain stock records | Receive, issue, adjust, quarantine and inspect batches within assigned facility |
| Logistics coordinator | Assess and coordinate movement | Compare routes, prepare dispatch, update transit and receipt records |
| Procurement officer | Manage replenishment proposals | Review supplier data, prepare and submit purchase proposals |
| Read-only auditor | Review decisions and records | Read permitted records and audit history; no mutation |

Permissions must be enforced server-side. A user may have one or more roles and facility scopes. The demo may seed accounts for each role.

## 4. Functional modules and acceptance criteria

### 4.1 Facility management
- Create, edit, list and view facilities.
- Store name, code, type, address, latitude/longitude, timezone, operating status, storage capabilities and contact metadata.
- Filter facilities by type, status and inventory risk.
- **Acceptance:** facility list/detail works; invalid coordinates and duplicate codes are rejected; facility scope is enforced.

### 4.2 Medicine catalogue
- Store generic name, brand/display name if applicable, strength, dosage form, unit of measure, category, criticality configuration and storage requirements.
- Identify a medicine consistently by catalogue ID and clinically meaningful attributes (ingredient/form/strength); do not match on display name alone.
- **Acceptance:** search/filter/detail works; duplicate catalogue identities are prevented or explicitly reviewed.

### 4.3 Batch-level inventory
- Track each batch by facility, medicine, batch/lot number, expiry date, received date, quality status, storage requirements and quantities.
- Distinguish physical on-hand, reserved, quarantined, expired and in-transit quantities.
- **Acceptance:** batch detail and facility inventory totals reconcile to ledger; unusable stock is excluded from available stock.

### 4.4 Inventory transaction ledger
- Append-only record of receipts, issues/consumption, adjustments, reservations, releases, dispatches, receipts, quarantine and expiry/write-off events.
- Every mutation records actor, timestamp, reason, source reference and idempotency key where relevant.
- Balances are derived from or reconciled against ledger events; never silently overwrite balances.
- **Acceptance:** every stock-changing operation creates a ledger event; duplicate requests do not double-apply; negative available stock is blocked.

### 4.5 Consumption history
- Record dated quantity consumed by facility and medicine; optional source label and confidence.
- Support synthetic daily history and aggregated periods.
- **Acceptance:** charts and forecasting use consistent units and time windows; missing data is identified, not treated as zero without an explicit rule.

### 4.6 Stockout intelligence
- Calculate average daily usage and a deterministic baseline forecast.
- Project inventory by day using eligible stock and confirmed incoming supply at expected arrival.
- Identify projected stockout and safety-stock breach separately.
- **Acceptance:** output includes inputs, method, horizon, prediction date or “not predicted”, data-quality status and explanation codes.

### 4.7 Expiry and FEFO
- Identify expired and soon-to-expire batches.
- Estimate quantity likely to remain unused before expiry using recipient consumption and expected arrival.
- FEFO orders eligible batches by earliest expiry; exclude expired, quarantined, unreleased or otherwise ineligible batches.
- **Acceptance:** batch eligibility is explicit; expiry exposure is an estimate, not a certainty; FEFO ordering is testable.

### 4.8 Emergency intelligence
- Combine predicted stockout horizon, configured medicine criticality, demand surge and service-dependency configuration.
- Produce transparent urgency categories and reason codes.
- **Acceptance:** score is deterministic and configurable; clinical criticality is explicitly configured and never inferred by an LLM.

### 4.9 Distance and routing
- Validate coordinates; calculate Haversine distance.
- Use a routing-provider adapter for road distance/duration, with deterministic simulated fallback.
- Label route provenance: provider, cached or simulated.
- **Acceptance:** straight-line distance is never labelled road distance; provider failure produces an explicit fallback state.

### 4.10 Transportation time and delivery deadline
- ETA = dispatch preparation + loading/handling + travel + receiving time.
- Deadline = predicted stockout time minus configured safety buffer.
- Calculate deadline margin and on-time/late/unknown feasibility.
- **Acceptance:** all components and assumptions are visible; estimated ETA is not represented as guaranteed.

### 4.11 Transportation cost
- Configurable fixed vehicle charge, distance rate, handling, special handling, cold-chain surcharge and other charges.
- Calculate total estimate and cost per unit; currency must be consistent.
- **Acceptance:** no invented market prices; missing rates produce unknown/incomplete cost, not zero cost.

### 4.12 Donor-recipient matching and redistribution
- Identify recipient need and donor candidates for the same compatible medicine.
- Apply hard eligibility constraints before ranking.
- Protect donor safety stock and existing reservations.
- Respect batch quality, remaining shelf life, storage compatibility, transport and deadline.
- **Acceptance:** each candidate returns feasible/infeasible status, quantity, reasons and comparison factors; cheapest or nearest donor cannot override a hard constraint.

### 4.13 Procurement
- Estimate replenishment need using demand, usable stock, confirmed inbound supply, lead time, review period, safety stock and pack/MOQ constraints.
- Distinguish draft, submitted, approved, ordered and received purchase orders.
- **Acceptance:** only confirmed/approved inbound supply is included according to documented policy; no double-counting with transfers or purchase orders.

### 4.14 AI decision explanations
- Optional LLM turns structured, deterministic outputs into readable explanations.
- Deterministic templates are mandatory fallback.
- LLM cannot calculate authoritative stock, invent facts, change scores, approve or dispatch.
- **Acceptance:** explanation references structured facts and uncertainty; system remains functional without an LLM API key.

### 4.15 Transfer approval and tracking
- Proposal, approval, reservation, dispatch, transit, partial receipt, completion, rejection and cancellation.
- Enforce role scope, separation of duties and idempotency.
- **Acceptance:** valid state transitions only; all stock changes are transactional and audited.

### 4.16 Scenario simulation
- Run hypothetical demand, supply, route or facility availability changes against an isolated copy of state.
- Never mutate operational inventory.
- **Acceptance:** before/after outputs are reproducible and clearly labelled simulated.

### 4.17 Analytics and audit
- Dashboard metrics, trend charts, recommendation outcomes and inventory movement.
- Audit records for all sensitive mutations and approval transitions.
- **Acceptance:** dashboard metrics reconcile to underlying records; audit events are immutable to normal users.

### 4.18 Role-based access control
- Authentication plus server-side role and facility-scope checks on every protected operation.
- **Acceptance:** unauthorised API requests fail even if UI controls are hidden.

## 5. Key business definitions

- **On-hand:** physically recorded quantity at a facility, including stock that may later be classified as reserved/quarantined/expired depending on the reporting convention. For this system, use a clear batch-level physical quantity and separate allocations/statuses.
- **Reserved:** quantity committed to an approved transfer or other valid allocation but not yet dispatched.
- **Quarantined:** quantity blocked from use pending quality/administrative release.
- **Expired:** quantity whose expiry date has passed, or explicitly written off as expired.
- **In-transit:** quantity dispatched from donor but not yet received at recipient; it is not recipient on-hand.
- **Usable available:** eligible physical quantity minus reserved quantity, excluding quarantined, expired and otherwise blocked quantities.
- **Confirmed incoming:** approved and operationally committed inbound quantity with an expected arrival. It is projected supply, not current on-hand.

## 6. Success criteria for the demo

A user can:
1. Sign in with a demo role.
2. View facilities and medicine inventory.
3. Inspect batch expiry and consumption history.
4. See a predicted shortage with method and data quality.
5. Compare multiple donor candidates.
6. See distance, ETA, deadline margin and transport cost.
7. Submit and approve a transfer with separation of duties.
8. Dispatch and receive a transfer, including partial receipt.
9. See inventory and stockout projections update.
10. Generate procurement guidance and run a what-if scenario.
11. Inspect audit history.

All data and operational results are synthetic/simulated.


## 7. Approved Phase 0C.2 binding decisions
This section supersedes conflicting draft language above; see `IMPLEMENTATION_CONTRACT.md` for complete field/API rules.

### Canonical roles
Use exactly `PLATFORM_ADMIN`, `FACILITY_MANAGER`, `INVENTORY_OFFICER`, `LOGISTICS_COORDINATOR`, `PROCUREMENT_OFFICER`, `AUDITOR`. Multi-role permission union remains constrained by active FacilityMembership; PLATFORM_ADMIN is global. Network-level reads expose catalogue, active facility metadata and aggregated eligible donor summaries only; raw inventory, batches, ledger, quarantine details and internal audit are facility-scoped. Out-of-scope authenticated requests return 403; unauthenticated requests return 401.

### Binding inventory and transfer rules
InventoryLedgerEntry is batch-specific (non-null batchId) and stores signed physical/reserved/quarantined/expired deltas. Buckets are disjoint subsets of physical; usable = max(0, physical - reserved - quarantined - expired); in-transit is transfer-line state, not facility physical stock. Consumption and ConsumptionRecord commit atomically. Idempotency uses IdempotencyRecord keyed per request; ledger/event idempotency keys are indexed correlation fields, not unique per batch row. Transfer approval atomically reserves FEFO batches; no separate APPROVED state. Dispatch consumes only reserved allocations. Cancellation is pre-dispatch only. Receipt distinguishes good, damaged and discrepancy quantities. See the implementation contract for exact state, permission and API rules.

### Approved operational defaults
UUID primary keys; Neon pooled runtime/direct migration URLs; INR currency for simulated rate cards; fixed injected scenarioAsOf clock. All forecasts, costs and routing remain estimates/simulations, not clinical or verified guarantees. DEC-01–DEC-12 are owner-approved using the modified Phase 0C.1.1 rules. INV-02 is resolved during Phase 1; INV-03/04 during logistics implementation.
