# MediBridge — Phase 0C.1.1 Independent Final Decision Review

**Status:** Independent Technical Review — Pending Project Owner Approval
**Reviewer Role:** Principal Healthcare Software Architect & Independent Technical Reviewer
**Inputs Reviewed:** `AGENTS.md`, Phase 0A (`PROJECT_SPEC.md`, `ARCHITECTURE.md`, `DATABASE_SCHEMA.md`, `API_CONTRACTS.md`, `ALGORITHMS.md`, `TEST_PLAN.md`, `DECISIONS.md`, `DEMO_SCENARIO.md`, `DEVELOPMENT_PLAN.md`), Phase 0B (`UI_SPECIFICATION.md`, `SCREEN_MAP.md`), Phase 0C Audit Findings, and `docs/PHASE_0C1_DECISIONS.md`
**Governance:** No existing Phase 0A/0B/0C.1 documents or application code were modified. No decisions are assumed approved.

---

## 1. Executive Review Summary

All 12 decisions (`DEC-01` through `DEC-12`) in `docs/PHASE_0C1_DECISIONS.md` are directionally sound for a five-day hackathon modular monolith. However, independent technical verification identified **6 decisions requiring targeted modifications (`DEC-02`, `DEC-04`, `DEC-06`, `DEC-08`, `DEC-09`, `DEC-12`)** before Phase 0C.2 document patching begins.

In particular, this review caught an **additional critical defect in `DEC-06`** (a single-column `UNIQUE` constraint on `InventoryLedgerEntry.idempotencyKey` would crash any multi-batch approval, dispatch, receipt, or consumption that writes 2+ ledger rows in one request), alongside subtle bucket-overlap, demo-clock, recipient-batch-upsert, and PO separation-of-duties edge cases in `DEC-02`, `DEC-04`, `DEC-08`, `DEC-09`, and `DEC-12`.

| Recommendation | Count | Decision IDs |
| :--- | :--- | :--- |
| **APPROVE** (with minor implementation notes) | 6 | `DEC-01`, `DEC-03`, `DEC-05`, `DEC-07`, `DEC-10`, `DEC-11` |
| **MODIFY** (concrete edge cases / conflicts resolved below) | 6 | `DEC-02`, `DEC-04`, `DEC-06`, `DEC-08`, `DEC-09`, `DEC-12` |
| **REJECT** | 0 | None |

---

## 2. Independent Decision-by-Decision Technical Review

### `DEC-01` — Six Canonical RBAC Roles
- **Technical Correctness:** Sound. Locks Phase 0A's 6 canonical roles (`PLATFORM_ADMIN`, `FACILITY_MANAGER`, `INVENTORY_OFFICER`, `LOGISTICS_COORDINATOR`, `PROCUREMENT_OFFICER`, `AUDITOR`) and resolves the Phase 0A vs. Phase 0B role-naming conflict.
- **Hidden Edge Cases:** A user can hold multiple rows in `UserRole` and multiple rows in `FacilityMembership`. If a user holds `FACILITY_MANAGER` and `AUDITOR`, permissions must evaluate as a **union of allowed actions** strictly within the user's assigned `FacilityMembership` IDs (unless `PLATFORM_ADMIN` or global `AUDITOR` flag is set), never leaking write permissions onto non-member facilities.
- **Conflicts with Other Decisions:** None. Aligns directly with `DEC-02` and `DEC-03`.
- **5-Day Feasibility:** High (~1 hour in Prisma seed + Auth.js session callback).
- **Recommendation:** **APPROVE**
- **Exact Recommended Final Rule:** Use the 6 canonical role codes (`PLATFORM_ADMIN`, `FACILITY_MANAGER`, `INVENTORY_OFFICER`, `LOGISTICS_COORDINATOR`, `PROCUREMENT_OFFICER`, `AUDITOR`) across Prisma, Auth.js, API guards, and UI matrices. Evaluate multi-role users via permission union constrained to their `FacilityMembership` facility IDs (except `PLATFORM_ADMIN`, who has global scope).
- **Affected Entities, APIs & Docs:** `Role`, `UserRole`, `FacilityMembership`; Auth.js session callback; `docs/UI_SPECIFICATION.md`, `docs/SCREEN_MAP.md`, `docs/API_CONTRACTS.md`.

---

### `DEC-02` — Network Visibility & Facility-Level Permissions
- **Technical Correctness:** Partially flawed as written. Two gaps: (1) does not cleanly separate **network-level donor candidate visibility** from **facility-scoped operational detail reads**, creating ambiguity against `TEST_PLAN.md` (`AUTH-01`); (2) grants `PROCUREMENT_OFFICER` create + submit + approve + receive on purchase orders, which violates separation of duties (`ADR-007`) and lets procurement officers mutate facility batch inventory directly.
- **Hidden Edge Cases:**
  1. A `FACILITY_MANAGER` at Facility A must see eligible surplus at Facility B during redistribution, yet MUST receive `403 FORBIDDEN` when requesting Facility B's raw ledger (`GET /facilities/B/ledger`) or Facility B's audit log.
  2. Self-approval of a Purchase Order by the same `PROCUREMENT_OFFICER` bypasses human dual-control.
- **Conflicts with Other Decisions:** Conflicts with `EST-06` (`ADR-007` separation of duties) on PO approval and `DEC-03`'s facility-side ownership model on PO receipt.
- **5-Day Feasibility:** High (one centralized `server/permissions/policy.ts` module).
- **Recommendation:** **MODIFY**
- **Exact Recommended Final Rule:**
  1. **Network Read Tier (All Authenticated Roles):** Read access to Medicine Catalogue, active Facility directory metadata, and aggregated/eligible donor candidate summaries returned by `/redistribution/*` and `/logistics/*` (never exposing another facility's internal audit logs, manual adjustments, or quarantine notes).
  2. **Facility-Scoped Tier (`FacilityMembership` or `PLATFORM_ADMIN`):** Required for facility inventory mutations, facility ledger (`GET /api/v1/facilities/:facilityId/ledger`), and facility-scoped `GET /api/v1/audit-events`.
  3. **Procurement Separation of Duties:** `PROCUREMENT_OFFICER` creates/submits POs; PO **approval** requires `FACILITY_MANAGER` (target facility), `PLATFORM_ADMIN`, or a *different* `PROCUREMENT_OFFICER` (`approverId !== createdBy`); PO **receipt** into batches requires `INVENTORY_OFFICER`, `FACILITY_MANAGER` (target facility), or `PLATFORM_ADMIN`.
  4. **Consistent Unauthorized Response:** Return `403 FORBIDDEN` for authenticated out-of-scope or unauthorized requests (`401` only when unauthenticated).
- **Affected Entities, APIs & Docs:** `FacilityMembership`, `PurchaseOrder`, `AuditEvent`; all `/api/v1/*` handlers + new `GET /api/v1/facilities/:facilityId/ledger`; `docs/API_CONTRACTS.md`, `docs/SCREEN_MAP.md`, `docs/TEST_PLAN.md` (`AUTH-01`).

---

### `DEC-03` — Transfer Authority & Separation of Duties
- **Technical Correctness:** Sound. Requiring `donorFacilityId` scope for transfer approval prevents a recipient facility from unilaterally draining a donor's stock, and `actorUserId !== transfer.requestedBy` cleanly enforces separation of duties.
- **Hidden Edge Cases:** If a `FACILITY_MANAGER` at Donor B initiates a proactive surplus donation to Recipient A, `actorUserId !== requestedBy` still requires a second authorized approver (another manager on Donor B or `PLATFORM_ADMIN`), which is safe and consistent.
- **Conflicts with Other Decisions:** None. Pairs cleanly with `DEC-02`, `DEC-07`, and `DEC-10`.
- **5-Day Feasibility:** High (single `assertTransferTransitionPermission(actor, transfer, action)` helper).
- **Recommendation:** **APPROVE**
- **Exact Recommended Final Rule:**
  - Propose/Submit: `FACILITY_MANAGER` or `INVENTORY_OFFICER` with scope on donor or recipient (or `PLATFORM_ADMIN`).
  - Approve/Reject: `FACILITY_MANAGER` with **`donorFacilityId`** scope (or `PLATFORM_ADMIN`) AND `actorUserId !== transfer.requestedBy`.
  - Dispatch: `LOGISTICS_COORDINATOR`, `FACILITY_MANAGER`, or `INVENTORY_OFFICER` with **`donorFacilityId`** scope (or `PLATFORM_ADMIN`).
  - Receive: `INVENTORY_OFFICER`, `FACILITY_MANAGER`, or `LOGISTICS_COORDINATOR` with **`recipientFacilityId`** scope (or `PLATFORM_ADMIN`).
- **Affected Entities, APIs & Docs:** `Transfer`, `FacilityMembership`, `UserRole`; `POST /api/v1/transfers/*`; `docs/PROJECT_SPEC.md`, `docs/API_CONTRACTS.md`, `docs/TEST_PLAN.md` (`TR-01`).

---

### `DEC-04` — Inventory Ledger, Four Quantity Buckets & Reconciliation
- **Technical Correctness:** Core 4-delta ledger design (`physicalDelta`, `reservedDelta`, `quarantinedDelta`, `expiredDelta` with non-nullable `batchId`) is excellent, but **three edge cases must be tightened** before implementation.
- **Hidden Edge Cases:**
  1. **`EXPIRE` on a partially quarantined batch:** If `physical = 100`, `quarantined = 30`, `expired = 0`, adding `expiredDelta = +100` violates `reserved + quarantined + expired <= physical` (`130 > 100`).
  2. **`WRITE_OFF` source bucket ambiguity:** Writing off usable stock directly skips quarantine/expiry audit semantics; `WRITE_OFF` should only remove stock from `expiredQuantity` or `quarantinedQuantity` (active shrinkage uses `ADJUSTMENT_OUT`).
  3. **`ConsumptionRecord` drift:** `POST /inventory/consumption` must write both `InventoryLedgerEntry` (`CONSUMPTION`, `physicalDelta: -Q`) and `ConsumptionRecord` inside the **same Prisma `$transaction`**, or forecasting inputs will drift from ledger deductions.
- **Conflicts with Other Decisions:** Ties directly into `DEC-06` (multi-batch ledger writes) and `DEC-09` (damaged receipt quarantine).
- **5-Day Feasibility:** High (pure domain validator + DB `CHECK` constraints in migration).
- **Recommendation:** **MODIFY**
- **Exact Recommended Final Rule:**
  1. Non-nullable `InventoryLedgerEntry.batchId` with 4 signed integer deltas (`physicalDelta`, `reservedDelta`, `quarantinedDelta`, `expiredDelta`, default `0`). DB `CHECK` constraints enforce all batch buckets `>= 0` and `reserved + quarantined + expired <= physical`.
  2. `expiryDate` stored as calendar `DATE` (`YYYY-MM-DD`). Pure `computeUsableAvailable(batch, asOfFacilityDate)` returns `0` immediately if `batch.expiryDate < asOfFacilityDate` or `batch.qualityStatus !== 'RELEASED'`.
  3. **`EXPIRE` transition rule:** Inside `$transaction`, if `reservedQuantity > 0`, release linked reservations first (`reservedDelta: -reservedQuantity`); move remaining non-expired stock into `expiredQuantity` while clearing any overlapping `quarantinedQuantity` (`quarantinedDelta: -quarantinedQuantity, expiredDelta: +(physicalQuantity - expiredQuantity)`) so the sum invariant always holds.
  4. **`WRITE_OFF` rule:** Must deduct `physicalDelta: -Q` and `-Q` from either `expiredDelta` or `quarantinedDelta` (never usable stock).
  5. **`CONSUMPTION` atomicity:** `POST /api/v1/inventory/consumption` writes `InventoryLedgerEntry` + `ConsumptionRecord` in the same `$transaction`.
- **Affected Entities, APIs & Docs:** `MedicineBatch`, `InventoryLedgerEntry`, `ConsumptionRecord`; `/api/v1/inventory/*`, `/api/v1/batches/*`; `docs/DATABASE_SCHEMA.md`, `docs/ALGORITHMS.md`, `docs/DECISIONS.md` (#4–5).

---

### `DEC-05` — Single Source of Truth for Inbound Supply
- **Technical Correctness:** Strong. Deleting `InboundSupply` eliminates polymorphic-FK drift and dual-source bugs.
- **Hidden Edge Cases:** When `DEC-09` records a transit discrepancy (`discrepancyQuantity > 0`) on a `PARTIALLY_RECEIVED` transfer, remaining inbound MUST subtract both `receivedQuantity` (good + damaged) AND `discrepancyQuantity`, otherwise lost units continue inflating stockout/procurement projections.
- **Conflicts with Other Decisions:** Must use `DEC-09`'s exact `TransferLineBatch` quantity fields.
- **5-Day Feasibility:** High (reduces schema size and eliminates sync code).
- **Recommendation:** **APPROVE** (aligned to `DEC-09` discrepancy deduction).
- **Exact Recommended Final Rule:** Remove `InboundSupply` from Prisma schema. Implement one shared helper `getConfirmedInboundRemaining(facilityId, medicineId)`:
  - Transfers in `('RESERVED', 'DISPATCHED', 'IN_TRANSIT', 'PARTIALLY_RECEIVED')`: `max(0, (dispatchedQuantity ?? approvedQuantity) - receivedGoodQuantity - receivedDamagedQuantity - discrepancyQuantity)`.
  - PurchaseOrderLines where `PurchaseOrder.status IN ('APPROVED', 'ORDERED')`: `max(0, quantityOrdered - quantityReceived)`.
  - Exclude `PROPOSED`, `PENDING_APPROVAL`, `REJECTED`, `CANCELLED`, `EXCEPTION`, and `DRAFT` / `SUBMITTED` POs.
- **Affected Entities, APIs & Docs:** Delete `InboundSupply`; query `Transfer`, `TransferLineBatch`, `PurchaseOrder`, `PurchaseOrderLine`; `/api/v1/intelligence/stockout`, `/api/v1/procurement/*`; `docs/DATABASE_SCHEMA.md`, `docs/ALGORITHMS.md`.

---

### `DEC-06` — Idempotency & Retry Semantics
- **Technical Correctness:** **Contains a critical bug as proposed in Phase 0C.1.** Placing a single-column `UNIQUE` constraint on `InventoryLedgerEntry.idempotencyKey` breaks any request that mutates **multiple batches** in one call (`POST /inventory/consumption` with 2 batches, `POST /transfers/:id/approve` allocating 2 FEFO batches, `POST /transfers/:id/dispatch`, or `POST /transfers/:id/receive` with 2 lines), because row #2 fails the unique constraint on the same `idempotencyKey`!
- **Hidden Edge Cases:**
  1. Multi-batch mutations self-collide on `InventoryLedgerEntry.idempotencyKey`.
  2. Returning `200 OK` on an exact retry requires knowing which entity/operation the key originally executed against; verifying a simple `scope + requestHash` prevents accidental key reuse across different payloads.
- **Conflicts with Other Decisions:** Blocks `DEC-04` (batch-level ledger), `DEC-07` (multi-batch FEFO reservation), and `DEC-09` (multi-line receipt) if left unchanged.
- **5-Day Feasibility:** High (a single 6-column `IdempotencyRecord` table checked at the start of every mutation `$transaction` is simpler and safer than per-table unique keys).
- **Recommendation:** **MODIFY**
- **Exact Recommended Final Rule:**
  1. Add a lightweight `IdempotencyRecord(key PK, action, entityType, entityId, requestHash, createdAt)` table; keep `idempotencyKey` on `InventoryLedgerEntry` and `TransferEvent` as a **non-unique indexed correlation column** (removing the single-column `UNIQUE` constraint on `InventoryLedgerEntry.idempotencyKey`).
  2. Inside every mutation `$transaction`: insert `IdempotencyRecord` first. On unique violation: if `action` + `requestHash` match, return `200 OK` with current entity state; if mismatched, return `409 IDEMPOTENCY_CONFLICT`.
- **Affected Entities, APIs & Docs:** Add `IdempotencyRecord`; update `InventoryLedgerEntry`, `TransferEvent`; all mutation endpoints; `docs/DATABASE_SCHEMA.md`, `docs/API_CONTRACTS.md`, `docs/TEST_PLAN.md` (`INV-03`, `TR-03`).

---

### `DEC-07` — Atomic Reservation & Database Locking
- **Technical Correctness:** Sound. Collapsing `APPROVED` and `RESERVED` into one atomic `$transaction` with canonical-order row locking (`ORDER BY id ASC`) eliminates both the unreserved-approval race window and multi-batch deadlocks.
- **Hidden Edge Cases:** Prisma's standard ORM methods do not emit `FOR UPDATE`. The service MUST execute `tx.$queryRaw` (`SELECT id FROM "MedicineBatch" WHERE "facilityId" = $1 AND "medicineId" = $2 ORDER BY id ASC FOR UPDATE`) inside `prisma.$transaction` before reading balances and writing reservations.
- **Conflicts with Other Decisions:** Removes the standalone `APPROVED` status from `Transfer` (transitions directly `PENDING_APPROVAL -> RESERVED`); `API_CONTRACTS.md` `/dispatch` must no longer accept ad-hoc `batchAllocations`—it dispatches the reserved `TransferLineBatch` rows.
- **5-Day Feasibility:** High (~40 lines in `transfers.service.ts`).
- **Recommendation:** **APPROVE**
- **Exact Recommended Final Rule:** Collapse `APPROVED` + `RESERVED` into a single atomic `PENDING_APPROVAL -> RESERVED` transition on `POST /api/v1/transfers/:id/approve`. Lock `Transfer` first, then lock donor `MedicineBatch` rows via `SELECT ... FOR UPDATE ORDER BY id ASC` inside `$transaction`, validate donor safety stock and `0 < approvedQuantity <= proposedQuantity`, allocate FEFO `TransferLineBatch` rows, write `RESERVE` ledger entries, and fail concurrent oversubscription with `409 INSUFFICIENT_STOCK`. `POST /api/v1/transfers/:id/dispatch` consumes only reserved `TransferLineBatch` rows.
- **Affected Entities, APIs & Docs:** `Transfer`, `TransferLineBatch`, `MedicineBatch`, `InventoryLedgerEntry`, `TransferEvent`, `AuditEvent`; `POST /api/v1/transfers/:id/approve`, `/dispatch`; `docs/DATABASE_SCHEMA.md` §5, `docs/API_CONTRACTS.md` §3, `docs/TEST_PLAN.md` (`TR-02`).

---

### `DEC-08` — Reservation Expiry & Release Policy
- **Technical Correctness:** Partially incomplete. While avoiding a cron daemon is the right 5-day decision, `DEC-08` leaves two operational gaps: (1) whether `dispatch` is allowed after `reservationExpiresAt` has passed, and (2) evaluating expiry against wall-clock `new Date()` instead of the demo's injectable `scenarioAsOf` clock (`DEMO_SCENARIO.md` §4).
- **Hidden Edge Cases:**
  1. If seeded demo transfers have fixed dates relative to `scenarioAsOf`, comparing `reservationExpiresAt` to wall-clock `new Date()` breaks the demo as soon as 48 hours pass.
  2. Allowing silent dispatch of an expired reservation risks shipping stock after the recipient has already procured externally.
- **Conflicts with Other Decisions:** Interacts with `DEMO_SCENARIO.md` §4 (`scenarioAsOf` clock) and `DEC-07` (`/dispatch` guard).
- **5-Day Feasibility:** High (1 nullable column `reservationExpiresAt` + injectable `clock.now()` check).
- **Recommendation:** **MODIFY**
- **Exact Recommended Final Rule:**
  1. Store optional `Transfer.reservationExpiresAt` (default `min(requiredBy, approvedAt + 48h)` or `approvedAt + 48h` if `requiredBy` is null).
  2. Always compare against injectable `clock.now()` (`scenarioAsOf` in demo/test mode), never raw wall-clock `new Date()`.
  3. No background cron daemon. On `POST /api/v1/transfers/:id/dispatch`, if `reservationExpiresAt != null && clock.now() > reservationExpiresAt`, reject with `422 RESERVATION_EXPIRED` unless a Donor `FACILITY_MANAGER` or `PLATFORM_ADMIN` explicitly cancels & releases it (`RELEASE_RESERVATION`) or extends the reservation.
- **Affected Entities, APIs & Docs:** `Transfer`; `POST /api/v1/transfers/:id/dispatch`, `/cancel`; `docs/DATABASE_SCHEMA.md`, `docs/API_CONTRACTS.md`, `docs/DEMO_SCENARIO.md`.

---

### `DEC-09` — Partial Receipt, Damaged Stock & Transit Discrepancies
- **Technical Correctness:** Directionally right, but the `TransferLineBatch` schema and API payload need explicit separation of **good**, **damaged**, and **missing/discrepancy** quantities, plus an expiry-date safety check on recipient batch upsert.
- **Hidden Edge Cases:**
  1. If a single shipment line delivers `40 GOOD` + `10 DAMAGED` of the same batch, a single `receivedQuantity` column loses the distinction between usable accepted stock and quarantined damaged stock.
  2. If the recipient already holds a batch with the same `(facilityId, medicineId, batchNumber)` whose `expiryDate` differs from `batchExpirySnapshot` (bad data entry), blindly upserting would merge two different expiry dates.
- **Conflicts with Other Decisions:** Directly governs `DEC-05`'s remaining inbound calculation.
- **5-Day Feasibility:** High (3 integer columns on `TransferLineBatch` + 1 `/close-exception` route).
- **Recommendation:** **MODIFY**
- **Exact Recommended Final Rule:**
  1. On `TransferLineBatch`, store `batchNumberSnapshot`, `batchExpirySnapshot`, nullable `recipientBatchId`, `allocatedQuantity`, `dispatchedQuantity`, `receivedGoodQuantity` (default 0), `receivedDamagedQuantity` (default 0), and `discrepancyQuantity` (default 0), enforcing `receivedGoodQuantity + receivedDamagedQuantity + discrepancyQuantity <= dispatchedQuantity`.
  2. On `POST /api/v1/transfers/:id/receive`, accept `{ transferLineBatchId, goodQuantity, damagedQuantity }` per line. Upsert recipient `MedicineBatch` on `(recipientFacilityId, medicineId, batchNumberSnapshot)`; if an existing batch has a different `expiryDate`, abort with `409 BATCH_EXPIRY_MISMATCH`. Add `goodQuantity` via `TRANSFER_RECEIPT` (`physicalDelta: +goodQuantity`) and `damagedQuantity` via `TRANSFER_RECEIPT` + `QUARANTINE` (`physicalDelta: +damagedQuantity, quarantinedDelta: +damagedQuantity`, keeping `usableAvailable` unaffected).
  3. Transition to `COMPLETED` when all lines satisfy `receivedGood + receivedDamaged === dispatched`; `PARTIALLY_RECEIVED` while remainder `> 0`.
  4. Add `POST /api/v1/transfers/:id/close-exception` (`FACILITY_MANAGER`, `LOGISTICS_COORDINATOR`, or `PLATFORM_ADMIN`, mandatory `reason`) to record remaining unreceived units in `discrepancyQuantity`, set status to `EXCEPTION`, zero `inTransit`, and write `TransferEvent` + `AuditEvent`.
- **Affected Entities, APIs & Docs:** `Transfer`, `TransferLineBatch`, `MedicineBatch`, `InventoryLedgerEntry`, `TransferEvent`, `AuditEvent`; `POST /api/v1/transfers/:id/receive`, new `POST /api/v1/transfers/:id/close-exception`; `docs/DATABASE_SCHEMA.md`, `docs/API_CONTRACTS.md`, `docs/TEST_PLAN.md` (`TR-04`).

---

### `DEC-10` — Transfer Cancellation & Inventory Release
- **Technical Correctness:** Sound. Strictly pre-dispatch cancellation (`PROPOSED`, `PENDING_APPROVAL`, `RESERVED`) with mandatory `reason`, atomic `RELEASE_RESERVATION`, and post-dispatch `422` prohibition prevents physically impossible rollbacks.
- **Hidden Edge Cases:** Inside the cancel `$transaction`, assert `batch.reservedQuantity >= line.allocatedQuantity` before decrementing to catch any invariant corruption early.
- **Conflicts with Other Decisions:** Cleanly hands off post-dispatch issues to `DEC-09` (`/close-exception`).
- **5-Day Feasibility:** High.
- **Recommendation:** **APPROVE**
- **Exact Recommended Final Rule:** Allow `POST /api/v1/transfers/:id/cancel` only in `PROPOSED`, `PENDING_APPROVAL` (requester, donor/recipient `FACILITY_MANAGER`, or `PLATFORM_ADMIN`), and `RESERVED` (donor/recipient `FACILITY_MANAGER` or `PLATFORM_ADMIN`). Block cancellation once `DISPATCHED` or later (`422 INVALID_STATE_TRANSITION`). When cancelling from `RESERVED`, lock donor batches (`ORDER BY id ASC`), verify `reservedQuantity >= allocatedQuantity`, decrement `reservedQuantity`, write `RELEASE_RESERVATION` ledger rows, set status `CANCELLED`, and write mandatory-reason `TransferEvent` + `AuditEvent`.
- **Affected Entities, APIs & Docs:** `Transfer`, `TransferLineBatch`, `MedicineBatch`, `InventoryLedgerEntry`, `TransferEvent`, `AuditEvent`; `POST /api/v1/transfers/:id/cancel`; `docs/DATABASE_SCHEMA.md`, `docs/API_CONTRACTS.md`, `docs/TEST_PLAN.md` (`TR-05`).

---

### `DEC-11` — Multi-Donor & Multi-Recipient Allocation
- **Technical Correctness:** Sound and appropriately scoped for a 5-day hackathon (avoids LP solver over-engineering while supporting both split fulfillment and donor contention safely).
- **Hidden Edge Cases:** Between creating Transfer #1 (`PROPOSED`, not yet `RESERVED`) and approving it, `DEC-05` rightly excludes `PROPOSED` transfers from confirmed inbound—so a coordinator could accidentally propose a duplicate transfer for the same need. Showing an informational `openProposedQuantity` badge on Redistribution prevents accidental double-proposal without polluting authoritative forecasts.
- **Conflicts with Other Decisions:** Depends on `DEC-05` (confirmed inbound) and `DEC-07` (atomic contention locking).
- **5-Day Feasibility:** High.
- **Recommendation:** **APPROVE**
- **Exact Recommended Final Rule:** Keep 1-to-1 `Transfer` rows (`donorFacilityId -> recipientFacilityId`). Support split fulfillment via sequential transfers against the same need (with remaining need recalculated automatically once each transfer reaches `RESERVED`, plus an informational `openProposedQuantity` UI indicator). Handle multi-recipient contention via Emergency Tier priority ordering in UI and atomic batch row locks (`DEC-07`) at approval.
- **Affected Entities, APIs & Docs:** `Recommendation`, `RecommendationCandidate`, `Transfer`; `/api/v1/redistribution/*`; `docs/ALGORITHMS.md`, `docs/API_CONTRACTS.md`, `docs/UI_SPECIFICATION.md`.

---

### `DEC-12` — Expiry-Aware Redistribution, Safety Stock, ETA & Cold-Chain Constraints
- **Technical Correctness:** Mostly strong, but **four boundary conditions must be specified** so pure domain unit tests don't break on edge cases:
  1. Null `StockPolicy.minRemainingShelfLifeDays` must NOT invent a hardcoded clinical default (`ALGORITHMS.md` §5 line 82 & `DECISIONS.md` #6).
  2. Donor with `dataQuality === 'INSUFFICIENT'` (`ADU = 0`) needs an explicit fallback + warning reason code rather than silently assuming zero donor demand.
  3. Recipient with `ADU <= 0` must skip the `floor(remainingShelfLifeDays * recipientADU)` cap (otherwise proactive replenishment is capped to `0`!) and emit `RECIPIENT_DEMAND_UNKNOWN`.
  4. Exceeding `maxUnitsPerTrip` should **cap** `transferableQuantity` with reason code `CAPPED_BY_VEHICLE_CAPACITY`, not reject a valid donor.
- **Hidden Edge Cases:** Also note Phase 0C's emergency prioritisation fix (`M-1`): sort lexicographically by Urgency Tier (`CRITICAL_IMMINENT` -> `HIGH` -> `MODERATE` -> `LOW`) before applying the clamped `[0, 1]` weighted tie-breaker, and derive `coldChain` cost surcharge server-side from `Medicine.storageRequirements` (`M-2`).
- **Conflicts with Other Decisions:** Requires `TransportPricingProfile` and `SupplierMedicine` tables plus 3 new fields on `StockPolicy` (zero conflict with other decisions).
- **5-Day Feasibility:** High (all pure TypeScript functions in `src/domain/`, ~150 lines total + unit tests).
- **Recommendation:** **MODIFY**
- **Exact Recommended Final Rule:**
  1. Daily stockout projection depletes FEFO-sorted `{ qty, expiryDay }` buckets and expires buckets when `expiryDay < d`.
  2. Donor surplus = `max(0, minProjectedDonorStockOverHorizon - donorSafetyStock)` over `donorReviewPeriodDays` (default 7d), ensuring post-transfer donor retains `>= donorSafetyStock` of non-expiring stock; if donor consumption data is `INSUFFICIENT`, fall back to `donorUsableAvailable - donorSafetyStock` and emit `DONOR_DEMAND_DATA_LIMITED`.
  3. Recipient need evaluated at `expectedArrivalAt`: `max(0, recipientTargetStock - projectedStockAt(expectedArrivalAt))`.
  4. If `recipientUsableAvailable === 0`, flag `ALREADY_STOCKED_OUT` and do NOT reject donors for `LATE`—rank feasible donors by minimum ETA. If `predictedStockoutAt === null`, treat deadline feasibility as `ON_TIME`.
  5. Pre-expiry transfer cap: when `recipientADU > 0`, cap per-batch qty to `min(batchUsableQty, floor(remainingShelfLifeDaysAtArrival * recipientADU))`; when `recipientADU <= 0`, skip cap and emit `RECIPIENT_DEMAND_UNKNOWN`. If `StockPolicy.minRemainingShelfLifeDays` is null, emit `SHELF_LIFE_POLICY_MISSING` (require human review; never invent a clinical default).
  6. Add `TransportPricingProfile` and `SupplierMedicine` tables; enforce `supportsColdChain` and `maxColdChainTransitMinutes` as hard constraints for cold-chain medicines; cap single-trip quantity at `maxUnitsPerTrip` (`CAPPED_BY_VEHICLE_CAPACITY`); derive cold-chain surcharge server-side and guard `deliveredQuantity <= 0 -> costPerUnitMinor = null`.
  7. Sort emergencies by hard Urgency Tier first, weighted clamped score second.
- **Affected Entities, APIs & Docs:** `StockPolicy` (+ `minRemainingShelfLifeDays`, `deliverySafetyBufferMinutes`, `serviceDependencyScore`), new `TransportPricingProfile`, new `SupplierMedicine`; `/api/v1/intelligence/*`, `/api/v1/redistribution/*`, `/api/v1/logistics/*`, `/api/v1/procurement/*`; `docs/DATABASE_SCHEMA.md`, `docs/ALGORITHMS.md`, `docs/API_CONTRACTS.md`, `docs/TEST_PLAN.md`.

---

## 3. Technical Investigations Classification (`INV-01` – `INV-05`)

| ID | Investigation Topic | Classification | Rationale & Action |
| :--- | :--- | :--- | :--- |
| `INV-01` | Prisma major version, Neon pooled vs. direct connection URLs, and UUID vs. CUID2 | **Must resolve before Phase 1** | Locks `schema.prisma` ID strategy (`@default(uuid())` recommended for standard PostgreSQL `UUID` compatibility) and migration config before the first migration is generated. |
| `INV-05` | Demo currency, synthetic cost rate card & fixed `scenarioAsOf` demo clock | **Must resolve before Phase 1** | Required immediately to author deterministic Day 1 seed fixtures (`TransportPricingProfile`, `SupplierMedicine`, batch expiry dates) and unit test baselines (`DEC-08`). |
| `INV-02` | Auth.js v5 Credentials provider password hashing & seeded demo login flow | **Can resolve during Phase 1** | Handled during Day 1 Auth.js scaffold (`bcryptjs` or Node `crypto.scrypt` works cleanly on Vercel Node runtime); does not block domain schema. |
| `INV-03` | Public OSRM endpoint vs. fixture-only default for live demo | **Can be deferred** | Isolated behind `RoutingProvider` interface (Day 3); deterministic fixture provider is already the safe default for demo reliability. |
| `INV-04` | Leaflet basemap tile provider policy without API keys | **Can be deferred** | Pure frontend concern (Day 3 Map UI); zero impact on schema, APIs, or domain logic. |

---

## 4. Explicit List of Decisions Requiring Project Owner Approval Before Phase 0C.2

Phase 0C.2 (patching Phase 0A/0B documents to lock the Phase 1 baseline) is gated on explicit Project Owner approval of **all 12 decisions**:

- **Ready to Approve As-Is (6):** `DEC-01`, `DEC-03`, `DEC-05`, `DEC-07`, `DEC-10`, `DEC-11`
- **Approve With Phase 0C.1.1 Modifications (6):** `DEC-02`, `DEC-04`, `DEC-06`, `DEC-08`, `DEC-09`, `DEC-12`
- **Pre-Phase-1 Config Choices to Confirm Alongside Sign-Off (2):** `INV-01` (UUID vs. CUID2) and `INV-05` (demo currency + `scenarioAsOf` date)

See `docs/PHASE_0C1_OWNER_APPROVAL.md` for the structured sign-off table.
