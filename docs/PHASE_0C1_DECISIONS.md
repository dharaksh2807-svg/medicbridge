# MediBridge — Phase 0C.1 Critical Business & Architecture Decision Proposals

**Status:** Draft Proposals — Pending Project Owner Sign-Off
**Authoring Role:** Principal Healthcare Software Architect & Business Rules Analyst
**Scope:** Resolving Phase 0C audit ambiguities across RBAC, Inventory Accounting, Transfer Reservation, Transfer Receipt, Transfer Cancellation, and Multi-Facility Redistribution
**Target Horizon:** Reliable five-day hackathon prototype (modular monolith: Next.js App Router, TypeScript, Neon PostgreSQL, Prisma, Auth.js)
**Governance Rule:** No existing Phase 0A/0B documents or application code have been modified. No proposal in this document takes effect until explicitly approved by the Project Owner.

---

## 1. Decision Classification Summary

To separate settled baselines from items requiring immediate sign-off, all architecture and business rules are classified into three buckets:

### 1.1 Decisions Already Established (Locked in Phase 0A — No Re-Decision Needed)

| ID | Established Rule | Authoritative Source |
| :--- | :--- | :--- |
| `EST-01` | Modular monolith (Next.js App Router + Neon PostgreSQL + Prisma + Auth.js); no microservices or message brokers | `docs/DECISIONS.md` (ADR-001, ADR-002) |
| `EST-02` | PostgreSQL is the sole source of truth; inventory ledger and audit events are append-only (compensating entries only) | `docs/DECISIONS.md` (ADR-002, ADR-003), `docs/DATABASE_SCHEMA.md` §6 |
| `EST-03` | Deterministic baseline forecasting (rolling average default, optional exponential smoothing); no ML models | `docs/DECISIONS.md` (ADR-004), `docs/ALGORITHMS.md` §2 |
| `EST-04` | AI is strictly advisory/explanatory with mandatory template fallback; AI never calculates authoritative stock or approves transfers | `docs/DECISIONS.md` (ADR-005), `docs/PROJECT_SPEC.md` §4.14 |
| `EST-05` | Routing isolated behind `RoutingProvider` interface with deterministic simulated fallback; straight-line distance never labelled road distance | `docs/DECISIONS.md` (ADR-006), `docs/ARCHITECTURE.md` §7 |
| `EST-06` | Human approval required for operational transfers and purchase orders; separation of duties enforced | `docs/DECISIONS.md` (ADR-007), `docs/PROJECT_SPEC.md` §4.15 |
| `EST-07` | Synthetic data only; zero patient data; explicit provenance labels (`VERIFIED`, `ESTIMATED`, `SIMULATED`) | `docs/DECISIONS.md` (ADR-008), `docs/PROJECT_SPEC.md` §1 |
| `EST-08` | Single-writer ownership of Prisma schema, migrations, and shared DTOs/contracts (Codex lead) | `docs/DECISIONS.md` (ADR-009), `AGENTS.md` |

### 1.2 Decisions Requiring Project Owner Approval (Phase 0C.1 Proposals)

| Decision ID | Domain | Proposal Summary | Approval Status |
| :--- | :--- | :--- | :--- |
| `DEC-01` | RBAC | Canonical 6-role enum & Phase 0B UI alignment | Pending Approval |
| `DEC-02` | RBAC | Role-to-action permission matrix & facility-scope boundary | Pending Approval |
| `DEC-03` | RBAC | Transfer approval, dispatch, receipt, cancellation authority & separation of duties | Pending Approval |
| `DEC-04` | Inventory Accounting | Disjoint batch buckets, real-time expiry evaluation & non-nullable `batchId` 4-delta ledger | Pending Approval |
| `DEC-05` | Inventory Accounting | Delete duplicate `InboundSupply` table; compute confirmed inbound from `Transfer` + `PurchaseOrderLine` | Pending Approval |
| `DEC-06` | Inventory Accounting | End-to-end idempotency keys across ledger & transfer events | Pending Approval |
| `DEC-07` | Transfer Reservation | Atomic `PENDING_APPROVAL -> RESERVED` approval+reservation with ordered row locking | Pending Approval |
| `DEC-08` | Transfer Reservation | Reservation expiry & automatic/manual release policy | Pending Approval |
| `DEC-09` | Transfer Receipt | Full & partial receipt batch upsert, recipient batch tracking, and discrepancy (`EXCEPTION`) closure | Pending Approval |
| `DEC-10` | Transfer Cancellation | Cancellation authority, allowed states, reservation release, and audit rules | Pending Approval |
| `DEC-11` | Multi-Facility Redistribution | 1-to-1 transfer model for split fulfillment & contention handling without an LP solver | Pending Approval |
| `DEC-12` | Multi-Facility Redistribution | Projection-based donor safety stock, arrival-time recipient need, pre-expiry cap & cold-chain transport guards | Pending Approval |

### 1.3 Recommendations Requiring Further Investigation (Phase 1 Pre-Flight / Technical Spikes)

| Item ID | Topic | Why Investigation Is Needed | Suggested Owner & Timing |
| :--- | :--- | :--- | :--- |
| `INV-01` | Prisma major version, Neon pooled vs. direct connection string, and UUID vs. CUID2 | Environment-dependent (`docs/DECISIONS.md` §10 #1–2); affects migration CLI and serverless cold starts on Vercel | Codex Lead — Day 1 Morning |
| `INV-02` | Auth.js v5 Credentials provider password hashing & seeded demo login flow | Must verify Vercel Edge/Node runtime compatibility for password hashing (`bcrypt` vs `bcryptjs`/WebCrypto) | Codex Lead — Day 1 Morning |
| `INV-03` | Public OSRM endpoint latency vs. fixture-only default for live demo | Public OSRM demo server has rate limits and no SLA (`docs/DECISIONS.md` §10 #8); confirm whether fixture-first with optional OSRM toggle is safest | Logistics / Codex Lead — Day 3 |
| `INV-04` | Leaflet basemap tile provider policy without API keys | OSM tile servers throttle automated/high-traffic requests (`docs/DECISIONS.md` §10 #9); verify CartoDB Positron or fallback attribution compliance | Frontend Agent — Day 3 |
| `INV-05` | Demo currency, synthetic cost rate card & fixed `scenarioAsOf` demo clock | Required so seeded fixtures and unit tests produce deterministic screenshots and demo numbers (`docs/DEMO_SCENARIO.md` §4, §8) | Project Owner + Data Agent — Day 1 |

---

## 2. Area 1 — Role-Based Access Control (RBAC)

### `DEC-01`: Canonical Roles & Phase 0A / Phase 0B Alignment

- **Existing documented rule:** `docs/PROJECT_SPEC.md` §3 defines 6 roles (`Platform admin`, `Facility manager`, `Inventory officer`, `Logistics coordinator`, `Procurement officer`, `Read-only auditor`). `docs/UI_SPECIFICATION.md` and `docs/SCREEN_MAP.md` (authored before Phase 0A was available) define 5 different role names (`System Admin`, `Regional Supply Coordinator`, `Facility Pharmacist`, `Logistics Officer`, `Read-Only Auditor`) and omit `Procurement officer`.
- **Ambiguity or conflict:** Role enum codes and counts conflict directly between Phase 0A and Phase 0B, creating guaranteed mismatch between Auth.js session roles, backend permission helpers, and UI route gating.
- **Proposed practical resolution:** Adopt Phase 0A's **6 canonical role codes** as the single system-wide enum:
  1. `PLATFORM_ADMIN` (Platform admin — global scope)
  2. `FACILITY_MANAGER` (Facility manager — assigned 1..N facilities)
  3. `INVENTORY_OFFICER` (Inventory officer — assigned 1..N facilities)
  4. `LOGISTICS_COORDINATOR` (Logistics coordinator — assigned 1..N facilities or regional scope)
  5. `PROCUREMENT_OFFICER` (Procurement officer — assigned 1..N facilities or global)
  6. `AUDITOR` (Read-only auditor — assigned 1..N facilities or global)
- **Operational consequences:** Users may hold multiple roles (`UserRole`) and explicit facility assignments (`FacilityMembership`). Phase 0B UI permission matrices must be updated to use these exact 6 codes; no extra role-hierarchy engine is needed.
- **Affected documents, APIs, and database entities:**
  - *Docs:* `docs/PROJECT_SPEC.md` §3, `docs/UI_SPECIFICATION.md`, `docs/SCREEN_MAP.md`, `docs/API_CONTRACTS.md`
  - *APIs:* Auth.js session callback, all `/api/v1/*` permission guards
  - *DB Entities:* `Role`, `UserRole`, `FacilityMembership`
- **Human approval required:** **YES — Pending Project Owner Approval**

### `DEC-02`: Permissions per Role & Facility-Level Access Restrictions

- **Existing documented rule:** `docs/PROJECT_SPEC.md` §3 & §4.18 and `docs/ARCHITECTURE.md` §6 require server-side role + facility-scope checks on every protected operation, returning `403` or `404` for out-of-scope access. `docs/API_CONTRACTS.md` §3 marks only a subset of endpoints with role requirements.
- **Ambiguity or conflict:** Several endpoints (`POST /redistribution/recommendations`, `POST /simulations`, `POST /explanations`, `GET /facilities/:id/inventory`, `GET /audit-events`) do not state exact role permissions or whether users can view stock levels of *other* facilities to select donors.
- **Proposed practical resolution:** Apply two clear scoping rules across all endpoints:
  1. **Network Read Visibility (Read-Only):** All authenticated roles can read the **Medicine Catalogue** and **aggregated/eligible donor availability** across active facilities (necessary to compare donors on Redistribution/Map screens). Detailed batch-level mutations, internal adjustments, and facility-scoped audit logs are restricted to facilities in the user's `FacilityMembership` (unless `PLATFORM_ADMIN`).
  2. **Role Mutation Matrix:**
     - `PLATFORM_ADMIN`: Full CRUD on facilities, medicines, users, config, and global audit read.
     - `FACILITY_MANAGER`: Propose/submit/approve/cancel transfers (within scope), run recalculations & simulations, view facility analytics.
     - `INVENTORY_OFFICER`: Receive, consume, adjust, quarantine/release batches, and confirm transfer receipt within assigned facility.
     - `LOGISTICS_COORDINATOR`: Evaluate routes/ETA/cost, dispatch approved transfers, update transit status, close transit exceptions within assigned scope.
     - `PROCUREMENT_OFFICER`: Generate procurement recommendations, create/submit/approve/receive purchase orders within assigned scope.
     - `AUDITOR`: Read-only access to operational screens and `GET /audit-events` filtered strictly to `FacilityMembership` (or global if granted global audit scope). Zero mutations.
  3. **Out-of-Scope HTTP Status:** Return `403 FORBIDDEN` when role lacks permission or facility is outside scope (consistent, easier to debug in a 5-day hackathon than mixed 403/404).
- **Operational consequences:** Eliminates the paradox where a facility manager cannot see donor candidates at another hospital, while strictly preventing unauthorized writes or cross-facility data leaks.
- **Affected documents, APIs, and database entities:**
  - *Docs:* `docs/API_CONTRACTS.md` §3, `docs/SCREEN_MAP.md` §2, `docs/TEST_PLAN.md` (`AUTH-01`, `AUTH-02`)
  - *APIs:* All `/api/v1/*` route handlers; add `GET /api/v1/facilities/:facilityId/ledger`
  - *DB Entities:* `FacilityMembership`, `AuditEvent`
- **Human approval required:** **YES — Pending Project Owner Approval**

### `DEC-03`: Transfer Action Authority & Separation of Duties

- **Existing documented rule:** `docs/PROJECT_SPEC.md` §4.15 & `docs/API_CONTRACTS.md` §4 state: *"Transfer approval checks separation of duties"* and *"Facility manager: approve within delegated scope."*
- **Ambiguity or conflict:** A transfer spans **two** facilities (`donorFacilityId` and `recipientFacilityId`). Phase 0A does not specify whether the approver must hold scope on the **donor** facility, the **recipient** facility, or both. Without donor-scope enforcement, a recipient manager could approve draining another hospital's inventory.
- **Proposed practical resolution:** Enforce role + facility-side rules per transfer transition:
  - **Propose & Submit (`PROPOSED -> PENDING_APPROVAL`):** `FACILITY_MANAGER` or `INVENTORY_OFFICER` with scope on either `recipientFacilityId` or `donorFacilityId` (or `PLATFORM_ADMIN`).
  - **Approve / Reject (`PENDING_APPROVAL -> RESERVED / REJECTED`):** `FACILITY_MANAGER` with explicit scope on **`donorFacilityId`** (or `PLATFORM_ADMIN`), **AND** strict separation of duties: `actorUserId !== transfer.requestedBy` (no self-approval, even for `PLATFORM_ADMIN` in demo mode).
  - **Dispatch (`RESERVED -> DISPATCHED` / `IN_TRANSIT`):** `LOGISTICS_COORDINATOR`, `FACILITY_MANAGER`, or `INVENTORY_OFFICER` with scope on **`donorFacilityId`** (or `PLATFORM_ADMIN`).
  - **Receive (`DISPATCHED / IN_TRANSIT / PARTIALLY_RECEIVED -> PARTIALLY_RECEIVED / COMPLETED`):** `INVENTORY_OFFICER`, `FACILITY_MANAGER`, or `LOGISTICS_COORDINATOR` with scope on **`recipientFacilityId`** (or `PLATFORM_ADMIN`).
  - **Cancel:** See `DEC-10`.
- **Operational consequences:** Guarantees donor facilities retain sovereign control over outbound stock, directly matches `docs/DEMO_SCENARIO.md` §6 step 7 (*"Sign in as an authorised approver who is not the requester"*), and is enforced in one shared `assertTransferPermission()` helper.
- **Affected documents, APIs, and database entities:**
  - *Docs:* `docs/PROJECT_SPEC.md` §3 & §4.15, `docs/ARCHITECTURE.md` §6, `docs/API_CONTRACTS.md` §3–4, `docs/TEST_PLAN.md` (`TR-01`)
  - *APIs:* `POST /api/v1/transfers`, `/submit`, `/approve`, `/reject`, `/dispatch`, `/receive`, `/cancel`
  - *DB Entities:* `Transfer`, `FacilityMembership`, `UserRole`
- **Human approval required:** **YES — Pending Project Owner Approval**

---

## 3. Area 2 — Inventory Accounting

### `DEC-04`: Disjoint Batch Buckets, Real-Time Expiry Rule & 4-Delta Immutable Ledger

- **Existing documented rule:** `docs/DATABASE_SCHEMA.md` §1 & §3 define `MedicineBatch` buckets (`physicalQuantity`, `reservedQuantity`, `quarantinedQuantity`, `expiredQuantity`) with `usableAvailable = physical - reserved - quarantined - expired` and `0 <= reserved + quarantined + expired <= physical`. `InventoryLedgerEntry` allows nullable `batchId` and stores a single `(quantityDelta, bucket)`. `docs/ALGORITHMS.md` §5 also declares a batch expired whenever `expiryDate < currentDate`.
- **Ambiguity or conflict:**
  1. Single-bucket `InventoryLedgerEntry` cannot represent two-bucket operations like `DISPATCH` (`physical -Q` AND `reserved -Q`) in one row, breaking `SUM(ledger) == batch` reconciliation (`docs/DECISIONS.md` #4).
  2. Nullable `batchId` breaks batch-level ledger reconciliation.
  3. Overnight expiry (`expiryDate < currentDate`) before an `EXPIRE` event runs causes `usableAvailable` to overstate usable stock—or causes `reserved + quarantined + expired <= physical` to fail if the expiring batch still has `reservedQuantity > 0`.
- **Proposed practical resolution:**
  1. **Batch Buckets & Invariant:** Keep the 4 integer buckets on `MedicineBatch` with DB `CHECK` constraints enforcing all `>= 0` and `reservedQuantity + quarantinedQuantity + expiredQuantity <= physicalQuantity`. `inTransitQuantity` is NEVER stored on `MedicineBatch`; it is computed from `TransferLineBatch` (`dispatchedQuantity - receivedQuantity`) for transfers in `DISPATCHED | IN_TRANSIT | PARTIALLY_RECEIVED`.
  2. **Real-Time Usable Calculation:** Store `expiryDate` as a calendar `DATE` (`YYYY-MM-DD`). Define one pure function: if `expiryDate < todayInFacilityTimezone` OR `qualityStatus !== 'RELEASED'`, `usableAvailable = 0`; otherwise `usableAvailable = physicalQuantity - reservedQuantity - quarantinedQuantity - expiredQuantity`.
  3. **Ledger Schema (Non-Nullable `batchId`, 4 Signed Deltas):** Make `InventoryLedgerEntry.batchId` **non-nullable** and store `physicalDelta`, `reservedDelta`, `quarantinedDelta`, `expiredDelta` (integers defaulting to `0`). Every event type maps deterministically:
     - `RECEIPT` / `TRANSFER_RECEIPT` / `ADJUSTMENT_IN`: `physicalDelta: +Q`
     - `CONSUMPTION` / `ADJUSTMENT_OUT`: `physicalDelta: -Q`
     - `RESERVE`: `reservedDelta: +Q`
     - `RELEASE_RESERVATION`: `reservedDelta: -Q`
     - `QUARANTINE`: `quarantinedDelta: +Q` (requires `Q <= usableAvailable`)
     - `RELEASE_QUARANTINE`: `quarantinedDelta: -Q`
     - `EXPIRE`: `expiredDelta: +Q` (if batch has `reservedQuantity > 0`, release reservation first in same transaction)
     - `DISPATCH`: `physicalDelta: -Q, reservedDelta: -Q`
     - `WRITE_OFF`: `physicalDelta: -Q` plus `-Q` from `expiredDelta` or `quarantinedDelta` (whichever bucket is written off)
  4. **Immutability:** Append-only table; no `UPDATE` or `DELETE` service methods; corrections require compensating entries with mandatory `reason`.
- **Operational consequences:** Guarantees exact mathematical reconciliation (`SUM(ledger.*Delta) === MedicineBatch.*Quantity`) via a single SQL query, eliminates ghost reservations, and removes overnight-expiry race bugs.
- **Affected documents, APIs, and database entities:**
  - *Docs:* `docs/DATABASE_SCHEMA.md` §1–4, `docs/ARCHITECTURE.md` §4, `docs/ALGORITHMS.md` §1 & §5, `docs/DECISIONS.md` #4–5
  - *APIs:* All `/api/v1/inventory/*`, `/api/v1/batches/*`, `/api/v1/transfers/*`
  - *DB Entities:* `MedicineBatch`, `InventoryLedgerEntry`
- **Human approval required:** **YES — Pending Project Owner Approval**

### `DEC-05`: Remove Duplicate `InboundSupply` Table & Standardize Confirmed Inbound Calculation

- **Existing documented rule:** `docs/DATABASE_SCHEMA.md` §1 defines `InboundSupply(sourceType: PURCHASE_ORDER | TRANSFER, sourceId, quantityExpected, quantityReceived, expectedArrivalAt, status)` alongside `Transfer` and `PurchaseOrderLine`.
- **Ambiguity or conflict:** `InboundSupply` duplicates `Transfer` and `PurchaseOrderLine` with a polymorphic, unenforced `sourceId`. Any missed sync or partial receipt causes drift and procurement/stockout double-counting.
- **Proposed practical resolution:** **Delete `InboundSupply` from the Prisma schema.** Replace it with one shared server-side helper `getConfirmedInboundRemaining(facilityId, medicineId)`:
  - Transfers with `status IN ('RESERVED', 'DISPATCHED', 'IN_TRANSIT', 'PARTIALLY_RECEIVED')`: remaining = `max(0, (dispatchedQuantity ?? approvedQuantity) - receivedQuantity)`.
  - PurchaseOrderLines where `PurchaseOrder.status IN ('APPROVED', 'ORDERED')`: remaining = `max(0, quantityOrdered - quantityReceived)`.
  - Exclude `PROPOSED`, `PENDING_APPROVAL`, `REJECTED`, `CANCELLED`, `EXCEPTION`, and `DRAFT` / `SUBMITTED` POs.
- **Operational consequences:** Eliminates an entire class of sync bugs, simplifies Phase 1 schema and migrations, and guarantees Stockout Projections and Procurement Recommendations never double-count partially received transfers or POs.
- **Affected documents, APIs, and database entities:**
  - *Docs:* `docs/DATABASE_SCHEMA.md` §1, `docs/ALGORITHMS.md` §3–4, `docs/TEST_PLAN.md` (`FC-03`, `PO-01`)
  - *APIs:* `GET /api/v1/intelligence/stockout`, `GET /api/v1/procurement/recommendations`, `POST /api/v1/procurement/recommendations/generate`
  - *DB Entities:* Remove `InboundSupply`; query `Transfer` + `PurchaseOrderLine`
- **Human approval required:** **YES — Pending Project Owner Approval**

### `DEC-06`: Idempotency Keys & Replay Semantics

- **Existing documented rule:** `docs/DATABASE_SCHEMA.md` §1 puts a unique `idempotencyKey` on `InventoryLedgerEntry`; `docs/API_CONTRACTS.md` §3–4 requires `idempotencyKey` on stock mutations and transfer transitions.
- **Ambiguity or conflict:** Non-ledger transitions (`submit`, `reject`, `cancel` of unreserved transfer, `PO approve`) do not write to `InventoryLedgerEntry`, leaving them unprotected. Also, it is unspecified whether a retried `idempotencyKey` returns `200 OK` (idempotent replay) or `409 IDEMPOTENCY_CONFLICT`.
- **Proposed practical resolution:**
  1. Require client-generated `idempotencyKey` (UUID string) on all stock-changing and transfer/PO state-transition `POST` endpoints.
  2. Enforce uniqueness on `InventoryLedgerEntry.idempotencyKey` AND add a unique `idempotencyKey` column on `TransferEvent` (and `PurchaseOrder` transition/receipt entries).
  3. **Replay rule (5-day pragmatic):** If an identical `idempotencyKey` already exists for the same action/entity, return `409 IDEMPOTENCY_CONFLICT` with the existing entity ID in `error.details` (or return the current entity state with `200 OK` if payload matches). Recommend **`200 OK` with current entity state for exact duplicate retries** on network-retried mutations, and `409` if the key is reused for a different entity.
- **Operational consequences:** Prevents duplicate stock deductions, duplicate reservations, and duplicate recipient receipts on double-click or network retry without building a separate distributed idempotency service.
- **Affected documents, APIs, and database entities:**
  - *Docs:* `docs/DATABASE_SCHEMA.md` §1–2, `docs/API_CONTRACTS.md` §1 & §4, `docs/TEST_PLAN.md` (`INV-03`, `TR-03`)
  - *APIs:* All mutation endpoints in `/inventory/*`, `/batches/*`, `/transfers/*`, `/purchase-orders/*`
  - *DB Entities:* `InventoryLedgerEntry`, `TransferEvent`
- **Human approval required:** **YES — Pending Project Owner Approval**

---

## 4. Area 3 — Transfer Reservation

### `DEC-07`: Atomic Approval + Reservation & Concurrent Approval Locking

- **Existing documented rule:** `docs/DATABASE_SCHEMA.md` §5 lists `PENDING_APPROVAL -> APPROVED -> RESERVED -> DISPATCHED` as separate states, while §5 line 99 notes *"Approval and reservation should be one atomic operation."* `docs/API_CONTRACTS.md` §3 passes `batchAllocations` at `/dispatch` rather than `/approve`.
- **Ambiguity or conflict:** Separating `APPROVED` and `RESERVED` creates a race window where approved stock is unreserved. Passing `batchAllocations` at `/dispatch` contradicts reserving specific batches at approval. Concurrent approvals touching multiple batches risk PostgreSQL deadlocks.
- **Proposed practical resolution:**
  1. **When Stock Becomes Reserved:** Stock is NOT reserved in `PROPOSED` or `PENDING_APPROVAL`. Stock becomes reserved **atomically upon approval** (`PENDING_APPROVAL -> RESERVED`), removing the intermediate unreserved `APPROVED` state from the active state machine.
  2. **Atomic Approval Transaction (`POST /transfers/:id/approve`):** Inside a single Prisma `$transaction`:
     - Lock the `Transfer` row `FOR UPDATE` and verify `status === 'PENDING_APPROVAL'`, `0 < approvedQuantity <= proposedQuantity`, and separation of duties (`DEC-03`).
     - Lock all eligible donor `MedicineBatch` rows for `(donorFacilityId, medicineId)` using `SELECT ... FOR UPDATE ORDER BY id ASC` (canonical ID ordering eliminates deadlocks).
     - Re-run deterministic donor safety-stock check and FEFO batch allocation inside the transaction.
     - Create `TransferLineBatch` rows (`allocatedQuantity`, `batchNumberSnapshot`, `batchExpirySnapshot`), increment `MedicineBatch.reservedQuantity`, write `RESERVE` `InventoryLedgerEntry` rows, transition `Transfer.status = 'RESERVED'`, write `TransferEvent` and `AuditEvent`.
  3. **Concurrent Approval Handling:** The second concurrent transaction blocks on the row lock, sees the reduced `usableAvailableQuantity`, and cleanly fails with `409 INSUFFICIENT_STOCK` (no partial corruption, no silent oversubscription).
  4. **Dispatch Alignment:** `POST /transfers/:id/dispatch` consumes the already-reserved `TransferLineBatch` rows (no ad-hoc batch re-picking at dispatch).
- **Operational consequences:** Eliminates the approval-to-reservation race condition, prevents PostgreSQL deadlocks, and keeps the transfer state machine clean and testable in 5 days.
- **Affected documents, APIs, and database entities:**
  - *Docs:* `docs/DATABASE_SCHEMA.md` §5, `docs/ARCHITECTURE.md` §5, `docs/API_CONTRACTS.md` §3 (`/approve`, `/dispatch`), `docs/TEST_PLAN.md` (`TR-02`, §4)
  - *APIs:* `POST /api/v1/transfers/:id/approve`, `POST /api/v1/transfers/:id/dispatch`
  - *DB Entities:* `Transfer`, `TransferLineBatch`, `MedicineBatch`, `InventoryLedgerEntry`, `TransferEvent`, `AuditEvent`
- **Human approval required:** **YES — Pending Project Owner Approval**

### `DEC-08`: Reservation Expiry & Release Policy

- **Existing documented rule:** `docs/DATABASE_SCHEMA.md` §5 specifies reservation release on cancellation (`RESERVED -> CANCELLED`), and `docs/ARCHITECTURE.md` §4 mentions release on cancellation/rejection before dispatch. No reservation TTL/expiry rule is defined.
- **Ambiguity or conflict:** If a transfer is approved (`RESERVED`) and never dispatched (or a reserved batch approaches expiry while waiting for dispatch), donor stock stays locked indefinitely.
- **Proposed practical resolution (5-day pragmatic):**
  1. **No Background Cron Daemon Required:** Do not add a background job scheduler for a 5-day prototype. Instead, add an optional `reservationExpiresAt` timestamp on `Transfer` (default: `min(requiredBy, approvedAt + 48 hours)` or `approvedAt + 48 hours` if `requiredBy` is null).
  2. **Explicit Release Paths:** Reservations are released atomically via `RELEASE_RESERVATION` ledger entries (`reservedDelta: -Q`) in three cases: (a) authorized Cancellation (`DEC-10`), (b) manual `Release Expired Reservation` action by Donor `FACILITY_MANAGER` / `PLATFORM_ADMIN` when `now > reservationExpiresAt` (transitions transfer to `CANCELLED` with reason `RESERVATION_EXPIRED`), or (c) batch expiration before dispatch (`DEC-04`).
  3. **UI Visibility:** Flag overdue reservations (`now > reservationExpiresAt`) with an amber warning badge on `/transfers` and `/inventory`.
- **Operational consequences:** Prevents permanently trapped donor stock without adding cron infrastructure or surprise background mutations during a live demo.
- **Affected documents, APIs, and database entities:**
  - *Docs:* `docs/DATABASE_SCHEMA.md` §1 & §5, `docs/UI_SPECIFICATION.md` (Screen 15)
  - *APIs:* `POST /api/v1/transfers/:id/cancel`
  - *DB Entities:* `Transfer` (add optional `reservationExpiresAt`), `MedicineBatch`, `InventoryLedgerEntry`
- **Human approval required:** **YES — Pending Project Owner Approval**

---

## 5. Area 4 — Transfer Receipt

### `DEC-09`: Full/Partial Receipt, Damaged/Missing Quantities, Batch Upsert & Reconciliation

- **Existing documented rule:** `docs/DATABASE_SCHEMA.md` §1 & §5 support `PARTIALLY_RECEIVED -> COMPLETED` and optionally `EXCEPTION` for lost/damaged/short shipments (`docs/DECISIONS.md` #10–11). `docs/API_CONTRACTS.md` §3 `/transfers/:id/receive` accepts `batchReceipts: [{ transferLineBatchId, quantity, condition }]`.
- **Ambiguity or conflict:**
  1. `TransferLineBatch` lacks `batchNumberSnapshot` and `recipientBatchId`, and `MedicineBatch` has a unique constraint `(facilityId, medicineId, batchNumber)`—so a second partial receipt of the same batch crashes on `INSERT`.
  2. It is undefined how `condition` (`GOOD` vs `DAMAGED` / `QUARANTINED`) affects recipient stock buckets, and how missing/short units are closed out so they do not remain stuck in `inTransit` forever.
- **Proposed practical resolution:**
  1. **Accepted (`GOOD`) Quantity:** Inside `$transaction` (locking `Transfer`, `TransferLineBatch`, and recipient `MedicineBatch`):
     - Validate `0 < acceptedQty <= (line.dispatchedQuantity - line.receivedQuantity - line.discrepancyQuantity)`.
     - **Upsert** recipient `MedicineBatch` on `(recipientFacilityId, medicineId, line.batchNumberSnapshot)` with `expiryDate = line.batchExpirySnapshot` (increment `physicalQuantity += acceptedQty` if batch already exists at recipient; create if new), store `recipientBatchId`, and write `TRANSFER_RECEIPT` (`physicalDelta: +acceptedQty`).
  2. **Damaged / Rejected-on-Arrival (`DAMAGED`) Quantity:** If a receipt reports damaged units (`damagedQty`), either (a) record `physicalDelta: +damagedQty, quarantinedDelta: +damagedQty` into the recipient batch via `TRANSFER_RECEIPT` + `QUARANTINE` so damaged physical units are tracked as quarantined and excluded from `usableAvailable`, OR (b) record them as transit loss via `discrepancyQuantity` if rejected at dock and not accepted into physical storage. **Recommended for 5-day prototype:** Accept into recipient batch as `quarantinedQuantity` when `condition === 'DAMAGED'` (visible in ledger & batch detail, `usableAvailable = 0`), and handle **missing/lost-in-transit** units via explicit `EXCEPTION` closure.
  3. **Partial vs. Complete Transition:**
     - If `SUM(receivedQuantity + discrepancyQuantity) === SUM(dispatchedQuantity)` across all lines -> transition `Transfer.status = 'COMPLETED'` (or `'EXCEPTION'` if any `discrepancyQuantity > 0`).
     - Otherwise -> transition `Transfer.status = 'PARTIALLY_RECEIVED'`, leaving exact remaining balance `dispatchedQuantity - receivedQuantity - discrepancyQuantity` in transit.
  4. **Closing Missing/Short Shipments:** Add `POST /api/v1/transfers/:id/close-exception` (`FACILITY_MANAGER` on recipient/donor, `LOGISTICS_COORDINATOR`, or `PLATFORM_ADMIN`, mandatory `reason`) to record remaining unreceived units as `discrepancyQuantity`, transition to `EXCEPTION`, clear `inTransit` to `0`, and write an immutable `TransferEvent` + `AuditEvent` (zero stock added to recipient).
- **Operational consequences:** Guarantees partial receipts never fail on unique constraints, damaged units never pollute usable stock, missing units never permanently inflate `inTransit`, and every unit dispatched is 100% accounted for (`dispatched === receivedGood + receivedQuarantined + transitDiscrepancy + stillInTransit`).
- **Affected documents, APIs, and database entities:**
  - *Docs:* `docs/DATABASE_SCHEMA.md` §1, §2, §5; `docs/API_CONTRACTS.md` §3 (`/receive`, add `/close-exception`); `docs/DECISIONS.md` #10–11; `docs/TEST_PLAN.md` (`TR-04`)
  - *APIs:* `POST /api/v1/transfers/:id/receive`, `POST /api/v1/transfers/:id/close-exception`
  - *DB Entities:* `Transfer`, `TransferLineBatch` (add `batchNumberSnapshot`, `recipientBatchId`, `discrepancyQuantity`), `MedicineBatch`, `InventoryLedgerEntry`, `TransferEvent`, `AuditEvent`
- **Human approval required:** **YES — Pending Project Owner Approval**

---

## 6. Area 5 — Transfer Cancellation

### `DEC-10`: Cancellation Authority, Allowed States, Inventory Release & Audit Rules

- **Existing documented rule:** `docs/DATABASE_SCHEMA.md` §5 allows `APPROVED/RESERVED -> CANCELLED` with reservation release; `docs/DECISIONS.md` #10 leaves post-dispatch cancellation open; `docs/API_CONTRACTS.md` §3 defines `POST /transfers/:id/cancel` with `{ reason, idempotencyKey }`.
- **Ambiguity or conflict:** Who is allowed to cancel a transfer, whether `PROPOSED`/`PENDING_APPROVAL` transfers can be cancelled, and whether post-dispatch cancellation is allowed are not explicitly settled.
- **Proposed practical resolution:**
  1. **Allowed Cancellation States:** Cancellation is permitted **strictly pre-dispatch**: `PROPOSED`, `PENDING_APPROVAL`, and `RESERVED`.
  2. **Post-Dispatch Prohibition:** Once `DISPATCHED`, `IN_TRANSIT`, or `PARTIALLY_RECEIVED`, cancellation is **blocked** (`422 INVALID_STATE_TRANSITION`). Physical goods already in transit must be resolved via Receipt (`DEC-09`) or Exception Closure (`POST /transfers/:id/close-exception`), never silently undone.
  3. **Who Can Cancel:**
     - In `PROPOSED` / `PENDING_APPROVAL`: Original requester (`requestedBy`), `FACILITY_MANAGER` on donor or recipient, or `PLATFORM_ADMIN`.
     - In `RESERVED`: `FACILITY_MANAGER` on **donor** or **recipient** facility, or `PLATFORM_ADMIN` (not `INVENTORY_OFFICER` alone once approved).
  4. **Inventory Release & Audit:** Inside one `$transaction`: if `status === 'RESERVED'`, lock donor `MedicineBatch` rows (`ORDER BY id ASC`), decrement `reservedQuantity` by `TransferLineBatch.allocatedQuantity`, write `RELEASE_RESERVATION` ledger entries (`reservedDelta: -Q`), set `Transfer.status = 'CANCELLED'`, and write mandatory-reason `TransferEvent` + `AuditEvent`.
- **Operational consequences:** Keeps physical reality and database state 100% aligned—no "un-dispatching" trucks that already left the dock—while giving managers a clean, audited escape hatch before dispatch.
- **Affected documents, APIs, and database entities:**
  - *Docs:* `docs/DATABASE_SCHEMA.md` §5, `docs/API_CONTRACTS.md` §3 (`/cancel`), `docs/DECISIONS.md` #10, `docs/TEST_PLAN.md` (`TR-05`)
  - *APIs:* `POST /api/v1/transfers/:id/cancel`
  - *DB Entities:* `Transfer`, `TransferLineBatch`, `MedicineBatch`, `InventoryLedgerEntry`, `TransferEvent`, `AuditEvent`
- **Human approval required:** **YES — Pending Project Owner Approval**

---

## 7. Area 6 — Multi-Facility Redistribution

### `DEC-11`: Multi-Donor & Multi-Recipient Allocation Strategy (No LP Solver)

- **Existing documented rule:** `docs/DATABASE_SCHEMA.md` §1 models 1 recipient per `Recommendation` with $N$ `RecommendationCandidate` rows and 1-to-1 `Transfer` (`donorFacilityId -> recipientFacilityId`). `docs/PROJECT_SPEC.md` §2 explicitly lists *"complex optimisation solvers"* as a non-goal.
- **Ambiguity or conflict:** When one recipient needs more than any single donor can supply (split fulfillment), or when two recipients target the same donor (contention), Phase 0A does not define how remaining need and donor contention are handled without a solver.
- **Proposed practical resolution (5-day pragmatic):**
  1. **Keep 1-to-1 `Transfer` Records:** Each physical shipment from one donor to one recipient remains one `Transfer` row.
  2. **Split Fulfillment (1 Recipient <- Multiple Donors):** Support split fulfillment naturally by creating multiple sequential `Transfer` records against the same `Recommendation` (e.g., 50 units from Donor B + 30 units from Donor C). Because `DEC-05` counts `RESERVED` transfers as confirmed inbound, refreshing recommendations automatically reduces `recipientNeed` to the exact uncovered gap (`30` units). Also display a non-blocking UI helper (`Uncovered Need Remaining: 30 units`) after creating Transfer #1.
  3. **Donor Contention (Multiple Recipients <- 1 Donor):** Do **not** build a global multi-commodity solver. Instead: (a) rank network-wide shortages by Emergency Tier (`CRITICAL` first) on the Redistribution/Emergency dashboards so coordinators approve highest-urgency transfers first; (b) show `donorPendingProposalCount` as an advisory warning on candidate cards; and (c) rely on atomic row locking at approval (`DEC-07`) as the authoritative safeguard against oversubscription.
- **Operational consequences:** Fully supports both multi-donor and multi-recipient workflows using simple, deterministic, independently testable code that fits cleanly inside a 5-day schedule.
- **Affected documents, APIs, and database entities:**
  - *Docs:* `docs/ALGORITHMS.md` §10–11, `docs/API_CONTRACTS.md` (`DonorCandidateDTO`, `RecommendationDTO`), `docs/UI_SPECIFICATION.md` (Screen 11)
  - *APIs:* `POST /api/v1/redistribution/recommendations`, `POST /api/v1/redistribution/recommendations/:id/refresh`
  - *DB Entities:* `Recommendation`, `RecommendationCandidate`, `Transfer`
- **Human approval required:** **YES — Pending Project Owner Approval**

### `DEC-12`: Donor Safety Stock, Arrival-Time Recipient Need, Pre-Expiry Cap & Cold-Chain Transport Guards

- **Existing documented rule:** `docs/ALGORITHMS.md` §3, §5, §8, §10 define:
  - `donorSurplus = max(0, donorUsableAvailable - donorSafetyStock)`
  - `recipientNeed = max(0, recipientTargetStock - recipientProjectedStock)`
  - `deliveryDeadline = predictedStockoutAt - safetyBuffer` (hard constraint when mandatory)
  - Storage compatibility checked at facility level only.
- **Ambiguity or conflict:** Four deterministic calculation gaps identified in Phase 0C:
  1. `donorSurplus` ignores the donor's own forecast demand and mid-horizon expiring batches.
  2. `recipientNeed` does not specify the evaluation date for `recipientProjectedStock`.
  3. `usableAvailable === 0` (already stocked out) causes `deadlineMargin < 0`, rejecting *every* donor as `LATE`.
  4. FEFO transfer allocation can ship more units than the recipient can consume before expiry, and cold-chain vehicle / max transit time constraints are missing.
- **Proposed practical resolution:**
  1. **Expiry-Aware Daily Projection:** Run the daily projection loop over a FEFO-sorted array of `{ qty, expiryDay }` buckets so mid-horizon expiring batches drop out on their expiry date.
  2. **Projection-Based Donor Safety Stock:** Compute `donorSurplus = max(0, minProjectedDonorStockOverHorizon - donorSafetyStock)` over `donorReviewPeriodDays` (default 7 days), verifying post-transfer donor retains `>= donorSafetyStock` of non-expiring stock.
  3. **Recipient Need at Expected Arrival:** Evaluate `recipientProjectedStock` at `expectedArrivalAt` (including confirmed inbound arriving `<= expectedArrivalAt`): `recipientNeed = max(0, recipientTargetStock - projectedStockAt(expectedArrivalAt))` where `recipientTargetStock = ceil(recipientADU * recipientReviewPeriodDays) + recipientSafetyStock`.
  4. **Rescue Mode & Proactive Mode for Deadlines:** If `recipientUsableAvailable === 0`, flag `ALREADY_STOCKED_OUT` and do **not** hard-reject donors for `LATE`—rank all otherwise-feasible donors by minimum ETA. If `predictedStockoutAt === null`, treat deadline feasibility as `ON_TIME`.
  5. **Pre-Expiry Consumption Cap & Cold-Chain Transport Guard:** Cap per-batch transfer quantity to `min(batchUsableQty, floor(remainingShelfLifeDaysAtArrival * recipientADU))` when `recipientADU > 0`. Add `TransportPricingProfile` (and `SupplierMedicine` for procurement) with `supportsColdChain`, `maxUnitsPerTrip`, and `maxColdChainTransitMinutes` enforced as hard constraints in `evaluateDonorEligibility()`.
- **Operational consequences:** Prevents draining donors into stockout, prevents shipping instant-waste near-expiry surpluses, keeps emergency rescue transfers working when a facility hits zero stock, and enforces realistic cold-chain logistics—all in pure, unit-testable TypeScript.
- **Affected documents, APIs, and database entities:**
  - *Docs:* `docs/ALGORITHMS.md` §3, §5, §8, §9, §10, §11; `docs/DATABASE_SCHEMA.md` §1; `docs/API_CONTRACTS.md` §2–3; `docs/TEST_PLAN.md` §3
  - *APIs:* `/api/v1/intelligence/stockout`, `/api/v1/redistribution/recommendations`, `/api/v1/logistics/cost-estimates`
  - *DB Entities:* `StockPolicy` (add `minRemainingShelfLifeDays`, `deliverySafetyBufferMinutes`, `serviceDependencyScore`), `TransportPricingProfile` (new), `SupplierMedicine` (new)
- **Human approval required:** **YES — Pending Project Owner Approval**

---

## 8. Project Owner Approval Checklist

Review each proposal below and reply with your sign-off (e.g., *"Approve all DEC-01 to DEC-12"* or specify edits to individual IDs). Once approved, Codex Lead will patch the Phase 0A/0B documents and proceed to Phase 1.

| Check | Decision ID | Topic | Proposed Default | Owner Decision (`APPROVE` / `MODIFY`) |
| :--- | :--- | :--- | :--- | :--- |
| `[ ]` | `DEC-01` | Canonical RBAC Roles | Lock Phase 0A's 6 roles (`PLATFORM_ADMIN`, `FACILITY_MANAGER`, `INVENTORY_OFFICER`, `LOGISTICS_COORDINATOR`, `PROCUREMENT_OFFICER`, `AUDITOR`); update Phase 0B UI docs to match | |
| `[ ]` | `DEC-02` | Role Permissions & Scoping | Network read for catalogue & donor availability; facility-scoped mutations; consistent `403 FORBIDDEN` for out-of-scope access; add `GET /facilities/:id/ledger` | |
| `[ ]` | `DEC-03` | Transfer Authority & SoD | Approver must have `donorFacilityId` scope + `approverId !== requestedBy`; Dispatcher needs donor/logistics scope; Receiver needs `recipientFacilityId` scope | |
| `[ ]` | `DEC-04` | Batch Buckets & 4-Delta Ledger | Non-nullable `batchId`, 4 signed bucket deltas on `InventoryLedgerEntry`, `DATE`-based facility-timezone expiry check, `usableAvailable = 0` when expired/unreleased | |
| `[ ]` | `DEC-05` | Confirmed Inbound Source | Delete duplicate `InboundSupply` table; compute remaining inbound via one shared helper over `Transfer` + `PurchaseOrderLine` | |
| `[ ]` | `DEC-06` | Idempotency Keys | Unique `idempotencyKey` on `InventoryLedgerEntry` + `TransferEvent`; exact duplicate retry returns current state (`200 OK`), mismatched reuse returns `409` | |
| `[ ]` | `DEC-07` | Atomic Approval & Locking | Collapse `APPROVED` + `RESERVED` into one atomic `$transaction`; lock `Transfer` then `MedicineBatch` (`ORDER BY id ASC`); dispatch consumes reserved lines | |
| `[ ]` | `DEC-08` | Reservation Expiry & Release | Optional `reservationExpiresAt` (default 48h or `requiredBy`); explicit manual release / cancellation with `RELEASE_RESERVATION` (no cron daemon) | |
| `[ ]` | `DEC-09` | Receipt, Upsert & Exceptions | Upsert recipient batch on `(facilityId, medicineId, batchNumber)`; damaged receipts enter `quarantinedQuantity`; add `/close-exception` for missing transit units | |
| `[ ]` | `DEC-10` | Transfer Cancellation | Pre-dispatch only (`PROPOSED`, `PENDING_APPROVAL`, `RESERVED`); post-dispatch blocked (`422`); releases reservation atomically with mandatory reason & audit | |
| `[ ]` | `DEC-11` | Multi-Donor / Multi-Recipient | Keep 1-to-1 `Transfer` rows; split fulfillment via sequential transfers + auto-updated remaining need; contention protected by priority ordering + atomic row locks | |
| `[ ]` | `DEC-12` | Redistribution & Logistics Math | Expiry-aware daily projection; projection-based donor safety stock; arrival-time recipient need; `usableAvailable == 0` rescue mode; pre-expiry cap; add `TransportPricingProfile` & `SupplierMedicine` | |
