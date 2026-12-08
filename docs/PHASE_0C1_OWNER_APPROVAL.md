# MediBridge — Phase 0C.1 Project Owner Approval Package

**Status:** Awaiting Project Owner Sign-Off (Gate Before Phase 0C.2)
**Prepared For:** Project Owner (Dharaksh Kataria)
**Reference Review:** `docs/PHASE_0C1_FINAL_REVIEW.md`
**Rule:** No Phase 0A/0B documents will be modified and Phase 1 implementation will not begin until you explicitly record your decision (`APPROVE` / `MODIFY` / `REJECT`) for each item below.

## 1. Unambiguous Owner Approval Table (`DEC-01` – `DEC-12`)

| ID | Area | Reviewer Recommendation | Exact Final Rule Proposed for Sign-Off | Owner Decision (`APPROVE` / `MODIFY` / `REJECT`) | Owner Notes | 
| ----- | ----- | ----- | ----- | ----- | ----- | 
| `DEC-01` | RBAC — Canonical Roles | **APPROVE** | Lock Phase 0A's 6 canonical roles (`PLATFORM_ADMIN`, `FACILITY_MANAGER`, `INVENTORY_OFFICER`, `LOGISTICS_COORDINATOR`, `PROCUREMENT_OFFICER`, `AUDITOR`) across Prisma, Auth.js, APIs, and Phase 0B UI docs; multi-role permissions evaluate as union within `FacilityMembership` scope (global for `PLATFORM_ADMIN`). | `[ ]` |  | 
| `DEC-02` | RBAC — Visibility & Scope | **MODIFY** | Split Network Read (catalogue, active facilities, eligible donor candidate summaries) from Facility-Scoped Read/Write (ledger, internal audit, inventory mutations); return consistent `403 FORBIDDEN` out-of-scope; add `GET /api/v1/facilities/:facilityId/ledger`; enforce PO approval separation of duties (`approverId !== createdBy`) and facility-side PO receipt. | `[ ]` |  | 
| `DEC-03` | RBAC — Transfer Authority & SoD | **APPROVE** | Propose/Submit: `FACILITY_MANAGER` or `INVENTORY_OFFICER` (donor or recipient scope). Approve/Reject: `FACILITY_MANAGER` with **`donorFacilityId`** scope (or `PLATFORM_ADMIN`) AND `actorUserId !== requestedBy`. Dispatch: donor or logistics scope. Receive: **`recipientFacilityId`** scope. | `[ ]` |  | 
| `DEC-04` | Inventory — Buckets & Ledger | **MODIFY** | Non-nullable `InventoryLedgerEntry.batchId` with 4 signed integer deltas (`physicalDelta`, `reservedDelta`, `quarantinedDelta`, `expiredDelta`); DB `CHECK` constraints enforce `>= 0` and `reserved + quarantined + expired <= physical`; `expiryDate` as `DATE` checked in facility timezone (`usableAvailable = 0` when expired/unreleased); `EXPIRE` releases reservations & clears overlapping quarantine in same tx; `WRITE_OFF` only from expired/quarantined; `CONSUMPTION` writes ledger + `ConsumptionRecord` in same tx. | `[ ]` |  | 
| `DEC-05` | Inventory — Inbound Source | **APPROVE** | Delete duplicate `InboundSupply` table; compute remaining confirmed inbound via one shared helper over `Transfer` (`RESERVED`, `DISPATCHED`, `IN_TRANSIT`, `PARTIALLY_RECEIVED`: `(dispatched ?? approved) - receivedGood - receivedDamaged - discrepancy`) and `PurchaseOrderLine` (`APPROVED`, `ORDERED`: `ordered - received`). | `[ ]` |  | 
| `DEC-06` | Inventory — Idempotency | **MODIFY** | Add lightweight `IdempotencyRecord(key PK, action, entityType, entityId, requestHash, createdAt)` checked at start of every mutation `$transaction`; remove single-column `UNIQUE` on `InventoryLedgerEntry.idempotencyKey` (keep indexed for correlation) so multi-batch operations never self-collide; exact retry returns `200 OK` with current entity, mismatched reuse returns `409`. | `[ ]` |  | 
| `DEC-07` | Transfers — Atomic Reservation | **APPROVE** | Collapse `APPROVED` + `RESERVED` into one atomic `PENDING_APPROVAL -> RESERVED` `$transaction` on `/approve`; lock `Transfer` then donor `MedicineBatch` rows via `SELECT ... FOR UPDATE ORDER BY id ASC`; enforce `0 < approvedQuantity <= proposedQuantity` and donor safety stock inside tx; `/dispatch` consumes reserved `TransferLineBatch` rows only. | `[ ]` |  | 
| `DEC-08` | Transfers — Reservation Expiry | **MODIFY** | Add optional `Transfer.reservationExpiresAt` (default `min(requiredBy, approvedAt + 48h)` or `approvedAt + 48h`); evaluate against injectable `clock.now()` (`scenarioAsOf` in demo/test, never raw `new Date()`); no cron daemon; `/dispatch` rejects expired reservations (`422 RESERVATION_EXPIRED`) until extended or cancelled/released (`RELEASE_RESERVATION`). | `[ ]` |  | 
| `DEC-09` | Transfers — Receipt & Exceptions | **MODIFY** | Add `batchNumberSnapshot`, `recipientBatchId`, `receivedGoodQuantity`, `receivedDamagedQuantity`, `discrepancyQuantity` to `TransferLineBatch` (`good + damaged + discrepancy <= dispatched`); upsert recipient `MedicineBatch` on `(facilityId, medicineId, batchNumber)` with `expiryDate` match guard (`409 BATCH_EXPIRY_MISMATCH`); damaged receipts enter `quarantinedQuantity`; add `POST /api/v1/transfers/:id/close-exception` for transit loss. | `[ ]` |  | 
| `DEC-10` | Transfers — Cancellation | **APPROVE** | Allow cancellation strictly pre-dispatch (`PROPOSED`, `PENDING_APPROVAL`, `RESERVED`); block post-dispatch (`422 INVALID_STATE_TRANSITION`); `RESERVED` cancellation restricted to donor/recipient `FACILITY_MANAGER` or `PLATFORM_ADMIN`; release reservations atomically (`RELEASE_RESERVATION`) with mandatory `reason` and `AuditEvent`. | `[ ]` |  | 
| `DEC-11` | Redistribution — Multi-Facility | **APPROVE** | Keep 1-to-1 `Transfer` rows; support split fulfillment via sequential transfers + auto-updated remaining need (plus informational `openProposedQuantity` UI badge); handle donor contention via Emergency Tier priority ordering and atomic row locking at approval (no LP solver). | `[ ]` |  | 
| `DEC-12` | Redistribution — Math & Cold-Chain | **MODIFY** | Expiry-aware FEFO daily projection; projection-based donor safety stock (with `DONOR_DEMAND_DATA_LIMITED` fallback if donor history insufficient); arrival-time recipient need; `usableAvailable === 0` rescue mode (rank by fastest ETA, never reject all as `LATE`); pre-expiry transfer cap (skipped with `RECIPIENT_DEMAND_UNKNOWN` if `ADU <= 0`); `SHELF_LIFE_POLICY_MISSING` if null; add `TransportPricingProfile` & `SupplierMedicine`; enforce cold-chain vehicle/max-transit hard checks; cap `maxUnitsPerTrip`; tier emergency sorting before weighted tie-breaker. | `[ ]` |  | 

## 2. Pre-Phase-1 Technical Configuration Sign-Off (`INV-01`, `INV-05`)

These two technical items should be confirmed alongside your decision sign-off so Day 1 schema and seed fixtures start cleanly:

| ID | Configuration Choice | Recommended Default for 5-Day Prototype | Owner Decision | 
| ----- | ----- | ----- | ----- | 
| `INV-01` | Primary Key Format & Neon/Prisma Setup | Standard `UUID` (`@default(uuid())`) across all Prisma models; Neon pooled URL for runtime + direct URL for `prisma migrate` | `[ ]` | 
| `INV-05` | Demo Currency & Fixed `scenarioAsOf` Clock | Currency: `INR` (or `USD` — please confirm your preference) with clearly labelled `SIMULATED` synthetic rate cards; fixed `scenarioAsOf` ISO date stored in seed config | `[ ]` | 

*(Deferred items requiring no sign-off now: `INV-02` Auth.js hashing resolved during Phase 1 Day 1; `INV-03` OSRM endpoint and `INV-04` Leaflet tiles resolved during Day 3 Logistics/Map wave.)*

## 3. How to Sign Off

Reply in chat with one of the following:

* **Fast-Track Approval:** *"Approve all DEC-01 to DEC-12 with the Phase 0C.1.1 recommended final rules, UUIDs, and \[INR / USD\] demo currency — proceed to Phase 0C.2."*

* **Selective Approval:** List any specific Decision ID you want modified or rejected (e.g., *"Approve all except DEC-08: change default TTL to 24h"*).

Once you sign off, Phase 0C.2 will update the authoritative Phase 0A and Phase 0B documents cleanly before Phase 1 scaffolding begins.


## 4. Owner sign-off recorded — 2026-12-06
**Status: APPROVED.** The project owner approved DEC-01 through DEC-12 using the exact modified final rules in `PHASE_0C1_FINAL_REVIEW.md`. INV-01 approved: UUID primary keys, Neon pooled runtime connection and direct migration connection. INV-05 approved: INR demo currency and fixed scenarioAsOf clock. INV-02 deferred to Phase 1; INV-03 and INV-04 deferred to logistics implementation. This approval authorizes Phase 0C.2 documentation updates only; it does not authorize application implementation. See `IMPLEMENTATION_CONTRACT.md` for the consolidated binding contract.
