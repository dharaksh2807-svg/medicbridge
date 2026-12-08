# MediBridge — Approved Implementation Contract

**Status:** Binding Phase 1 baseline; Phase 0D frozen. Phase 0C.3 independent verification skipped by owner.
**Authority:** Project-owner approval in the conversation dated 2026-12-06, based on `docs/PHASE_0C1_FINAL_REVIEW.md`.
**Scope:** Binding implementation contract for Phase 1. This document supersedes conflicting draft statements in Phase 0A/0B documents. Phase 0D authorizes Phase 1 implementation; see `PHASE_1_READINESS.md`.

## 1. Canonical identity and access control

### 1.1 Canonical roles
Use exactly these role codes across Prisma, Auth.js, API guards, UI and seeds:
- `PLATFORM_ADMIN`
- `FACILITY_MANAGER`
- `INVENTORY_OFFICER`
- `LOGISTICS_COORDINATOR`
- `PROCUREMENT_OFFICER`
- `AUDITOR`

A user may hold multiple roles. Effective permissions are the union of role permissions, constrained to the user's active `FacilityMembership` facility IDs. `PLATFORM_ADMIN` has platform-wide scope. Auditor permissions remain read-only; combining AUDITOR with a write role does not remove the write role, but audit access itself never grants mutation rights.

### 1.2 Visibility tiers
- Authenticated users may read the medicine catalogue, active facility directory metadata and aggregated/eligible donor-candidate summaries returned by redistribution/logistics APIs.
- Facility-scoped operational details (raw inventory, batches, ledger, quarantine notes, internal audit events) require active membership in that facility or `PLATFORM_ADMIN`.
- Network candidate summaries must not disclose another facility's raw ledger, manual adjustments, quarantine notes or internal audit details.
- Authenticated out-of-scope requests return `403 FORBIDDEN`; unauthenticated requests return `401 UNAUTHENTICATED`.
- Add `GET /api/v1/facilities/:facilityId/ledger`.

### 1.3 Transfer authority
- Propose/submit: `FACILITY_MANAGER` or `INVENTORY_OFFICER` scoped to donor or recipient facility; or platform admin.
- Approve/reject: `FACILITY_MANAGER` scoped to the donor facility, or platform admin; approver must differ from requester (`actorUserId !== requestedBy`).
- Dispatch: `LOGISTICS_COORDINATOR`, `FACILITY_MANAGER` or `INVENTORY_OFFICER` scoped to donor facility; or platform admin.
- Receive: `INVENTORY_OFFICER`, `FACILITY_MANAGER` or `LOGISTICS_COORDINATOR` scoped to recipient facility; or platform admin.
- Purchase orders: `PROCUREMENT_OFFICER` creates/submits; approval requires a target-facility `FACILITY_MANAGER`, platform admin, or a different procurement officer (`approverId !== createdBy`); receipt into batch inventory requires target-facility `INVENTORY_OFFICER`, `FACILITY_MANAGER` or platform admin.
- All permissions are checked server-side for every route/action. Hiding a UI control is not authorization.

## 2. Inventory accounting and ledger

### 2.1 Batch quantity buckets
`MedicineBatch` stores integer non-negative:
- `physicalQuantity`
- `reservedQuantity`
- `quarantinedQuantity`
- `expiredQuantity`

`reservedQuantity`, `quarantinedQuantity` and `expiredQuantity` are disjoint subsets of physical quantity. Enforce:
`reserved + quarantined + expired <= physical`.
`usableAvailableQuantity = max(0, physical - reserved - quarantined - expired)`.
In-transit is calculated from transfer shipment lines; it is not part of either facility's batch physical quantity.

### 2.2 Ledger representation
`InventoryLedgerEntry.batchId` is non-nullable. Every entry contains signed integer deltas `physicalDelta`, `reservedDelta`, `quarantinedDelta`, `expiredDelta` (default zero), plus event type, actor, timestamp, reason, source reference and correlation/idempotency metadata. Append-only; corrections use compensating entries. Database checks and a domain validator enforce resulting bucket values and the subset invariant.

- `RECEIPT`: physical +Q.
- `CONSUMPTION`: physical -Q; corresponding `ConsumptionRecord` is written in the same transaction.
- `RESERVE`: reserved +Q.
- `RELEASE_RESERVATION`: reserved -Q.
- `QUARANTINE`: quarantined +Q only after ensuring the quantity is not reserved; release reservation first if required.
- `RELEASE_QUARANTINE`: quarantined -Q.
- `EXPIRE`: in one transaction release linked reservations first; clear any overlapping quarantine before moving remaining non-expired physical stock into expired bucket. Never violate the subset invariant.
- `WRITE_OFF`: physical -Q and decrement the corresponding expired or quarantined bucket by Q. Do not use WRITE_OFF to silently remove usable stock; use reasoned `ADJUSTMENT_OUT`.
- `DISPATCH`: physical -Q and reserved -Q; transfer in-transit increases by shipment record.
- `TRANSFER_RECEIPT`: recipient physical + accepted good Q; damaged Q enters physical and quarantined together, so it is not usable.

Expiry is a calendar `DATE` interpreted using the facility's local date/timezone. A batch with `expiryDate < asOfFacilityDate` or quality status other than `RELEASED` has zero usable availability.

### 2.3 Consumption atomicity
A consumption request that allocates across multiple batches writes all ledger rows and its `ConsumptionRecord` in one database transaction. Failure rolls back all writes.

## 3. Idempotency

Add `IdempotencyRecord` with primary key `key` and fields `action`, `entityType`, `entityId`, `requestHash`, `createdAt`. Insert/check it at the start of every stock/state-changing mutation transaction. Exact same key + action + request hash returns the current operation/entity result without reapplying effects; same key with different action or payload returns `409 IDEMPOTENCY_CONFLICT`.

`InventoryLedgerEntry.idempotencyKey` and `TransferEvent.idempotencyKey` are indexed correlation fields, not globally unique columns. A single request may legitimately produce multiple batch ledger rows sharing one request key.

## 4. Transfer lifecycle and transactional rules

Canonical lifecycle:
`PROPOSED -> PENDING_APPROVAL -> RESERVED -> DISPATCHED -> IN_TRANSIT -> PARTIALLY_RECEIVED -> COMPLETED`.
Other terminal/exception states: `REJECTED`, `CANCELLED`, `EXCEPTION`. Do not use a separate `APPROVED` state: approval and reservation are one atomic transition.

### 4.1 Atomic approval/reservation
`POST /api/v1/transfers/:id/approve` performs `PENDING_APPROVAL -> RESERVED` in one Prisma transaction:
1. Check idempotency.
2. Lock Transfer row.
3. Lock all eligible donor MedicineBatch rows in stable `ORDER BY id ASC` order using PostgreSQL `SELECT ... FOR UPDATE` via `tx.$queryRaw`.
4. Re-read balances; validate donor safety stock, quality, expiry, shelf-life, approved quantity (`0 < approvedQuantity <= proposedQuantity)) and FEFO eligibility.
5. Create `TransferLineBatch` allocations, increment reserved bucket, append ledger, transfer and audit events.
6. Commit all changes together; concurrent oversubscription returns `409 INSUFFICIENT_STOCK` or `409 CONCURRENT_MODIFICATION`.
Prisma ORM reads alone do not provide row locks. Dispatch consumes only reserved `TransferLineBatch` allocations; no ad-hoc dispatch allocations are accepted.

### 4.2 Reservation expiry
`reservationExpiresAt = min(requiredBy, approvedAt + 48h)` when requiredBy exists, otherwise `approvedAt + 48h`. Compare using injected `clock.now()`; demo and tests use fixed `scenarioAsOf`, never raw wall-clock `new Date()`. No cron daemon is required. Dispatch after expiry returns `422 RESERVATION_EXPIRED` until an authorised donor facility manager/platform admin extends the reservation or cancels/releases it explicitly.

### 4.3 Cancellation
Cancellation is allowed only before dispatch: `PROPOSED`, `PENDING_APPROVAL`, `RESERVED`. Post-dispatch cancellation returns `422 INVALID_STATE_TRANSITION`; resolve transit losses through exception workflow. A RESERVED cancellation locks batches in stable order, verifies reserved balances cover allocations, decrements reservations and appends `RELEASE_RESERVATION` ledger rows atomically. Mandatory reason and TransferEvent/AuditEvent are required. RESERVED cancellation requires donor/recipient facility manager or platform admin.

### 4.4 Receipt and exceptions
Each `TransferLineBatch` records `batchNumberSnapshot`, `batchExpirySnapshot`, nullable `recipientBatchId`, `allocatedQuantity`, `dispatchedQuantity`, `receivedGoodQuantity`, `receivedDamagedQuantity`, and `discrepancyQuantity` (receipt/discrepancy fields default zero). Enforce:
`receivedGood + receivedDamaged + discrepancy <= dispatched`.

`POST /api/v1/transfers/:id/receive` accepts per line `{ transferLineBatchId, goodQuantity, damagedQuantity }`. Recipient batch identity is `(facilityId, medicineId, batchNumber)`; if an existing batch has a different expiry date from the shipment snapshot, abort with `409 BATCH_EXPIRY_MISMATCH`. Good units increase recipient physical; damaged units increase recipient physical and quarantined together. Complete only when all dispatched quantities are accounted for as good or damaged receipt; otherwise remain partially received.

`POST /api/v1/transfers/:id/close-exception` requires an authorised facility manager, logistics coordinator or platform admin and a mandatory reason. It records the remaining unreceived quantity as discrepancy, closes in-transit quantity for that amount, and writes transfer and audit events. Do not silently convert missing units into recipient stock.

## 5. Inbound supply source of truth

Remove `InboundSupply`. Use one shared `getConfirmedInboundRemaining(facilityId, medicineId)` helper:
- Transfers in `RESERVED`, `DISPATCHED`, `IN_TRANSIT`, `PARTIALLY_RECEIVED`: remaining = `max(0, (dispatchedQuantity ?? approvedQuantity) - receivedGoodQuantity - receivedDamagedQuantity - discrepancyQuantity)`.
- Purchase order lines for POs in `APPROVED` or `ORDERED`: remaining = `max(0, quantityOrdered - quantityReceived)`.
- Exclude proposed/pending/rejected/cancelled/exception transfers and draft/submitted POs.
Inbound is projected supply only; never add it to physical on-hand.

## 6. Redistribution, expiry and logistics

- Daily stock projection uses FEFO-sorted quantity/expiry buckets; expire a bucket when `expiryDay < projectionDay`.
- Donor transferable quantity protects projection-based safety stock over configurable `donorReviewPeriodDays` (default 7). If donor consumption is insufficient, fallback to `donorUsableAvailable - donorSafetyStock` and emit `DONOR_DEMAND_DATA_LIMITED`.
- Recipient need is evaluated at expected arrival: `max(0, recipientTargetStock - projectedStockAt(expectedArrivalAt))`.
- If recipient usable stock is zero, emit `ALREADY_STOCKED_OUT`; do not reject every donor solely as LATE—rank feasible donors by minimum ETA. If predicted stockout date is null, deadline feasibility is ON_TIME only when all required inputs are otherwise present.
- If recipient ADU > 0, cap per-batch quantity by `min(batchUsableQty, floor(remainingShelfLifeDaysAtArrival * recipientADU))`. If ADU <= 0, skip this demand-based cap and emit `RECIPIENT_DEMAND_UNKNOWN`.
- If `StockPolicy.minRemainingShelfLifeDays` is null, emit `SHELF_LIFE_POLICY_MISSING` and require human review; never invent a clinical default.
- Add `StockPolicy.minRemainingShelfLifeDays`, `deliverySafetyBufferMinutes`, `serviceDependencyScore`; add `TransportPricingProfile` and `SupplierMedicine`.
- Cold-chain support and `maxColdChainTransitMinutes` are hard feasibility constraints for cold-chain medicines. Derive cold-chain surcharge server-side from medicine storage requirements. Cap trip quantity at `maxUnitsPerTrip` and emit `CAPPED_BY_VEHICLE_CAPACITY`; do not reject an otherwise valid donor merely because a single trip is smaller than need.
- Emergency ordering is lexicographic by urgency tier (`CRITICAL_IMMINENT`, `HIGH`, `MODERATE`, `LOW`) then clamped weighted score [0,1] as tie-breaker.
- If delivered quantity <= 0, `costPerUnitMinor = null`.

## 7. Purchase orders and currency

Persist money as integer minor units and ISO currency code. Demo currency is `INR`; all rate cards and cost outputs are labelled `SIMULATED` unless a real provider quote is explicitly integrated. Supplier medicine compatibility is represented by `SupplierMedicine`; transport prices by `TransportPricingProfile`. No market price is invented or presented as verified.

## 8. Database connection and identifiers

Use UUID primary keys consistently (`@default(uuid())`). Neon pooled connection URL is used for application runtime; direct connection URL is used for Prisma migrations. Never commit credentials. Prisma major version and Auth.js credential hashing details are verified during Phase 1 setup (INV-02 remains a Phase 1 task).

## 9. Clock and deterministic demo

All time-dependent domain rules accept an injected clock. Seed/demo configuration defines a fixed ISO `scenarioAsOf` and uses it for expiry, reservation TTL, forecasts, transport deadlines and reproducible tests. Store timestamps in UTC; compare medicine expiry using facility-local calendar date. Resetting demo data must restore the same seed state.

## 10. API additions and exact error semantics

- `GET /api/v1/facilities/:facilityId/ledger`: facility-scoped only.
- `POST /api/v1/transfers/:id/close-exception`: mandatory reason and discrepancy quantities.
- `POST /api/v1/transfers/:id/approve`: atomic reserve; returns status RESERVED.
- `POST /api/v1/transfers/:id/receive`: per-line good/damaged quantities.
- `POST /api/v1/transfers/:id/dispatch`: uses reserved allocations only.
- `POST /api/v1/transfers/:id/cancel`: pre-dispatch only.
- `422 RESERVATION_EXPIRED`, `409 BATCH_EXPIRY_MISMATCH`, `409 IDEMPOTENCY_CONFLICT`, `409 INSUFFICIENT_STOCK`, `422 INVALID_STATE_TRANSITION`, `403 FORBIDDEN`, `401 UNAUTHENTICATED`.

Every mutation response follows the shared `ApiSuccess<T>` / `ApiError` envelope; an exact idempotent retry returns the original operation's current resource representation without repeating effects.

## 11. Multi-facility allocation

Keep each `Transfer` one donor-to-one recipient. A need may be split across sequential transfers; recalculate remaining need after each transfer reaches RESERVED. Show proposed-but-not-yet-confirmed quantity as informational `openProposedQuantity` only; do not count it as confirmed inbound. Donor contention is resolved by urgency tier ordering and atomic row locking, not an LP solver.

## 12. Required implementation tests

At minimum test: permission union constrained by memberships; network candidate summary vs raw ledger denial; PO separation of duties; all bucket invariants; partial quarantine expiry; write-off source bucket; atomic consumption + consumption record; multi-batch idempotency; exact retry and mismatched key; concurrent reservation; reservation expiry using fixed demo clock; cancellation release; partial good/damaged receipt; batch expiry mismatch; close-exception; inbound remaining excludes discrepancies; donor insufficient-data fallback; recipient ADU <= 0; missing shelf-life policy; cold-chain constraints; vehicle cap; urgency tier ordering; INR integer-minor-unit costs.

## 13. Phase 0C.2 approval record

Project owner explicitly approved DEC-01 through DEC-12 using the modified rules in `PHASE_0C1_FINAL_REVIEW.md`, UUID IDs, Neon pooled runtime/direct migrations, INR demo currency and fixed `scenarioAsOf`. INV-02, INV-03 and INV-04 are deferred to their implementation phases. This contract records that approval; it does not claim tests or application code have been executed.

## 14. Phase 2K approved expiry-date clarification

The owner approved this correction on December 7, 2026 during remediation integration. It resolves H-06 and fixture ambiguity AMB-06.

- The production convention is inclusive. A released batch remains usable throughout its facility-local expiry date. It expires when the local calendar date is later than the batch DATE.
- `daysUntilExpiry` remains the calendar-date gap, with zero meaning today. Usable calendar days for expiry consumption are `max(0, daysUntilExpiry + 1)`.
- At arrival, use the recipient facility's timezone to derive the local arrival date. Remaining usable shelf-life days are `max(0, expiryDate - arrivalLocalDate + 1)` in calendar days. Apply this same inclusive count to the minimum shelf-life check and `floor(remainingUsableDays * recipientADU)` cap in section 6.
- Arrival on the expiry date has one usable calendar day. Arrival after the expiry date is always unsuitable and has zero redistributable quantity, including when demand or the minimum shelf-life policy is missing.
- Batch-aware forecasting requires an explicit facility timezone. Projection buckets expire only when their expiry DATE precedes the facility-local projection date. Fixed 24-hour forecast intervals retain their existing end-of-interval timestamps.
- Expiry analysis receives an explicit facility-local as-of date. Exact redistribution arrival timestamps require the recipient timezone. The legacy `expectedDeliveryDays` estimate uses whole calendar-day offsets from that local as-of date. Cross-timezone production callers must supply the exact arrival timestamp and recipient timezone.
- SCN-03 covers December 6 through December 18 inclusively. Thirteen usable days at ADU 2 give 26 consumed and 64 potentially unused units. The previous 24 and 66 values omitted the usable expiry date.

This clarification preserves configured clinical policy ownership. Missing shelf-life policies continue to require human review.
