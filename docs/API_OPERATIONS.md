# Operational API addenda

These approved contract details are retained from the accepted source while historical completion reports are excluded. The binding implementation contract and later API bindings govern precedence.

## Core resource APIs

## HTTP and TypeScript integration

All routes use `/api/v1`, authenticated Auth.js sessions, Zod input schemas and `Cache-Control: no-store`. Single-resource responses use `ApiSuccess<T>`; lists use `Paginated<T>`. Successful mutations and exact retries return HTTP 200. Errors use the approved `ApiError` envelope with a generated request ID. JSON mutation requests must use `Content-Type: application/json`; cross-origin browser mutations are forbidden. Requests are limited to 64 KiB.

Import existing resource DTOs from `src/contracts/dto.ts`; additional supplier, consumption, purchase-order and dashboard DTOs and Zod schemas are in `src/contracts/core.ts`. Facility responses additionally expose `timezone`, and medicine responses expose `active`; these fields are optional in the TypeScript baseline for compatibility with existing consumers, and always populated by these endpoints.

All mutations, including master-data updates and PO state transitions, require body fields `reason` and `idempotencyKey` (8–128 characters). The binding Phase 0C.2 idempotency rule applies to state changes as well as stock changes. Keep the same key when retrying a request; generate a new key for a new operation. A key is bound to the authenticated actor, action, target and parsed payload. A mismatched retry returns 409 `IDEMPOTENCY_CONFLICT`.

| Endpoint | Methods | Response / filters |
|---|---|---|
| `/facilities` | GET, POST | `FacilityDTO`; GET `page`, `pageSize`, `q`, `type`, `status` |
| `/facilities/:facilityId` | GET, PATCH | `FacilityDTO` |
| `/medicines` | GET, POST | `MedicineDTO`; GET `page`, `pageSize`, `q`, `category`, `criticality` |
| `/medicines/:id` | GET, PATCH | `MedicineDTO` |
| `/suppliers` | GET, POST | `SupplierDTO`; GET `page`, `pageSize`, `q`, `status`, `medicineId` |
| `/suppliers/:id` | GET, PATCH | `SupplierDTO` |
| `/facilities/:facilityId/inventory` | GET | Paginated `InventoryPositionDTO`; `medicineId`, `q`, `page`, `pageSize` |
| `/facilities/:facilityId/medicines/:medicineId/batches` | GET | Paginated `BatchDTO`; `page`, `pageSize`; expiry/received-at/ID order |
| `/batches/:batchId` | GET | `BatchDTO` |
| `/inventory/receipts` | POST | `BatchDTO` |
| `/inventory/consumption` | POST | `ConsumptionDTO` |
| `/inventory/adjustments` | POST | `BatchDTO` |
| `/batches/:batchId/quarantine` | POST | `BatchDTO` |
| `/batches/:batchId/release-quarantine` | POST | `BatchDTO` |
| `/facilities/:facilityId/ledger` | GET | Paginated `LedgerEntryDTO`; `medicineId`, `batchId`, `eventType`, `from`, `to`, `page`, `pageSize` |
| `/facilities/:facilityId/medicines/:medicineId/consumption` | GET | Paginated `ConsumptionDayDTO`; inclusive date-only `from`/`to`, `granularity=day`, `page`, `pageSize` |
| `/purchase-orders` | GET, POST | `PurchaseOrderDTO`; GET `facilityId`, `supplierId`, `status`, `q` (supplier name), `page`, `pageSize` |
| `/purchase-orders/:id` | GET | `PurchaseOrderDTO` |
| `/purchase-orders/:id/submit` | POST | `PurchaseOrderDTO` |
| `/purchase-orders/:id/approve` | POST | `PurchaseOrderDTO` |
| `/purchase-orders/:id/receive` | POST | `PurchaseOrderDTO` |
| `/dashboard` | GET | `DashboardDTO`; optional `facilityId` |

Pagination defaults to page 1 / 25 records, maximum 100 records per page; page numbers are capped at 21,474,836 to keep offsets within the database integer range. Search is case-insensitive and bounded to 200 characters. Invalid and repeated query parameters are rejected. Missing consumption days are absent, never filled with invented zero observations. Ledger date filters are ISO timestamps; consumption filters and expiry are calendar dates.

## Mutation examples

Append `reason` and `idempotencyKey` to each example:

```ts
// POST /inventory/receipts
{ facilityId, medicineId, batchNumber, expiryDate: "2027-06-30", quantity: 100 }

// POST /inventory/consumption
{ facilityId, medicineId, consumedAt: "2026-12-06T00:00:00Z",
  batchAllocations: [{ batchId, quantity: 5 }] }

// POST /inventory/adjustments: signed delta, never a replacement balance
{ facilityId, batchId, quantityDelta: -2 }

// POST /batches/:batchId/quarantine or release-quarantine
{ quantity: 3 }

// POST /purchase-orders
{ facilityId, supplierId, currency: "INR", expectedDeliveryAt: "2026-12-10T00:00:00Z",
  lines: [{ medicineId, quantity: 100, unitCostMinor: 125 }] }

// POST /purchase-orders/:id/receive
{ lines: [{ lineId, quantity: 50, batchNumber: "SYNTHETIC-LOT", expiryDate: "2027-06-30" }] }
```

Facility create fields match the baseline; timezone defaults to UTC, status to ACTIVE and storage capabilities to an empty array. Medicine uses `criticality` (mapped to persisted `configuredCriticality`), defaults `active=true` and empty storage requirements. Supplier create requires `code`, `name`, `leadTimeDays`, `minimumOrderQuantity`, `packSize`; optional status, structured contact metadata and `medicines` offers. Each offer has `medicineId`, `leadTimeDays`, `minimumOrderQuantity`, `packSize`, `unitCostMinor`, `currency: "INR"`. Supplier PATCH upserts supplied offers and retains omitted offers. Master PATCH rejects empty changes. No hard-delete API exists.

## Permission and accounting behavior

- Authenticated roles read medicine/supplier catalogues and active facility directory metadata. Inactive facility metadata requires membership or platform admin. Master writes require platform admin.
- Raw batches, positions, consumption, ledger, POs and dashboard totals require facility scope. Without a facility filter, dashboard/PO lists are restricted to the actor's memberships; zero memberships yields empty results. Admin has global scope.
- Direct inventory receipt, consumption, adjustment and quarantine preserve the existing Phase 1 permission helper: INVENTORY_OFFICER or PLATFORM_ADMIN. PO create/submit requires scoped PROCUREMENT_OFFICER or admin. Approval requires a different scoped FACILITY_MANAGER/PROCUREMENT_OFFICER or admin; even admin cannot self-approve. PO receipt requires scoped INVENTORY_OFFICER/FACILITY_MANAGER or admin.
- The server reloads roles/memberships from PostgreSQL on every request. Clients cannot submit authoritative stock totals, actor identity, approval identity or status changes.
- Every stock mutation acquires stable batch row locks and commits balance changes, four-delta append-only ledger entries, audit and idempotency together. New-batch identity locks prevent races before a row exists. Consumption allocations are requested movements only: every batch identity and quantity is rechecked against current database eligibility inside the transaction.
- Expiry uses the facility-local date and injected clock. An expired or unreleased batch has zero usable quantity. Today's expiry remains eligible. Quarantined/reserved/expired buckets are never consumed or adjusted out as usable stock. Receipt into an existing batch requires matching expiry and RELEASED quality; new receipts require compatible facility storage. Expired receipts are rejected. Consumption cannot predate batch receipt or be future dated.
- Adjustments are signed movements, never balance replacement; history corrections require compensating entries. Quarantine applies only to currently available stock and cannot take reserved units. Write-off, reservation cancellation and automatic expiry transitions remain outside this phase.
- Purchase orders progress DRAFT → SUBMITTED → APPROVED → RECEIVED. Seeded ORDERED orders can also receive. Partial receipt retains APPROVED/ORDERED until all lines are received. No arbitrary status update or new ORDERED endpoint was invented. Receipt cannot exceed outstanding quantity; one request accepts at most one receipt entry per PO line (use separate idempotent requests for multiple lots). All lines succeed or roll back together.
- PO quantities must satisfy the selected SupplierMedicine MOQ/pack size. Submitted `unitCostMinor` must equal the configured synthetic supplier price; stale prices return 409 `PRICE_CHANGED`. The server calculates subtotal in integer minor units. Currency is INR and provenance SYNTHETIC.

## Aggregation semantics and limitations

Inventory positions cover facility/medicine pairs with batches, stock policies or shipments in transit. Empty tracked stock-policy positions remain visible. In-transit is derived using the existing `inTransitQuantity` domain helper and remains separate from physical stock. Existing `usableQuantity` is reused for every batch, inventory position and dashboard. No new forecast, FEFO allocation, clinical or redistribution algorithm is introduced.

Dashboard reads use one repeatable-read transaction and return scoped counts, the six quantity totals, all-time recorded consumption and PO counts by status. Quantity totals are sums of catalogue base units across medicines, not a clinical equivalence or financial valuation. `expiredQuantity` is the persisted ledger bucket; past-date unprocessed batches still have zero usability. `intelligenceStatus: "NOT_IMPLEMENTED"` explicitly marks forecasts/risk as unavailable. UI integration is the next task; the existing dashboard page remains unchanged.

Aggregation currently materializes the selected scope's batches/daily groups before paginating aggregate rows. This is appropriate for the bounded synthetic prototype; larger datasets should move grouping to SQL without changing shared eligibility semantics. There is no externally verified data or live supplier pricing.


## Transfer lifecycle APIs

## Authority and decisions

On December 7, 2026 the owner explicitly resolved the Phase 4A state-list conflict
in favor of the existing binding lifecycle. Approval enters RESERVED atomically;
full verified receipt enters COMPLETED; EXCEPTION remains. No APPROVED or RECEIVED
transfer states are introduced. `IMPLEMENTATION_CONTRACT.md` is unchanged.

Before implementation, the Codex lead approves these additive schemas and API
details under the requested Phase 4A scope. All quantities are integer base units;
dates use the injected scenario clock. These APIs expose synthetic operations.

## Requests and transitions

All routes use `/api/v1`, Auth.js, strict Zod validation, existing success/error
envelopes and `Cache-Control: no-store`. All mutations require a body
`idempotencyKey`. Optional `note` fields are supported; `reason` is required for
proposal, reject, cancel, extension and exception closure. Other actions record a
server action description if no note/reason is supplied. Optional nonnegative
`expectedVersion` rejects stale mutations with `409 CONCURRENT_MODIFICATION`;
exact idempotent retries return the current entity.

| Route | Body beyond idempotency/version | Result / authority |
| --- | --- | --- |
| POST /transfers | Existing proposal schema including reason | PROPOSED; donor/recipient manager or inventory officer, or admin |
| POST /transfers/:id/submit | Optional note/reason | PROPOSED -> PENDING_APPROVAL; proposal roles |
| POST /transfers/:id/approve | approvedQuantity, optional note/reason | PENDING_APPROVAL -> RESERVED; different donor manager or admin |
| POST /transfers/:id/reject | reason | PENDING_APPROVAL -> REJECTED; same separation as approve |
| POST /transfers/:id/cancel | reason | Pre-dispatch -> CANCELLED; binding cancellation authority |
| POST /transfers/:id/dispatch | Optional note/reason | RESERVED -> DISPATCHED; donor dispatch roles; no client allocations, quantities or timestamps |
| POST /transfers/:id/in-transit | Optional note/reason | DISPATCHED -> IN_TRANSIT; donor dispatch roles |
| POST /transfers/:id/extend-reservation | reservationExpiresAt, reason | RESERVED -> RESERVED; donor manager/admin; strictly later than current expiry and now |
| POST /transfers/:id/receive | receiptReference, verified: true, batchReceipts: [{ transferLineBatchId, goodQuantity, damagedQuantity }], optional note/reason | Dispatched states -> PARTIALLY_RECEIVED or COMPLETED; recipient receipt roles |
| POST /transfers/:id/close-exception | reason, discrepancies: [{ transferLineBatchId, quantity }] | Dispatched states -> EXCEPTION; manager/logistics of either facility or admin |

Extension explicitly overrides the initial expiry deadline; it neither creates
stock nor extends batch shelf life. Dispatch rechecks expiry, quality, storage and
allocation balances. No implicit renewal. Receipt/exception sources are DISPATCHED,
IN_TRANSIT and PARTIALLY_RECEIVED; partial delivery is optional for full shipments.

Receipt requires a nonempty, per-transfer unique delivery reference (1–128
characters) and the recipient operator's explicit verification attestation.
Add nullable `TransferEvent.receiptReference` and unique `(transferId,
receiptReference)` to enforce delivery identity independently of request keys.
A reference submitted under a new key returns `409 DUPLICATE_RECEIPT`.
Duplicate line IDs, zero-total lines and quantities exceeding outstanding units
are rejected. Good and damaged units enter physical stock; damaged units also
enter quarantine. Expired arrivals cannot be accepted as usable receipts.

Exception closure requires submitted discrepancy lines to match *all* current
outstanding dispatched quantities exactly. The server derives actual deltas;
missing units never enter recipient stock. The terminal state is EXCEPTION.

## Reads, accounting and safety

GET /transfers supports facilityId, status, page and pageSize. GET /transfers/:id
returns the baseline TransferDTO plus version, actors, reservation/approval dates,
shipment lines, good/damaged/discrepancy and in-transit totals, and events.
Only donor/recipient members or admin can read a transfer. Foreign raw batch IDs
are redacted; shipment snapshots and receipt line IDs are visible to both parties.
Internal ledger/audit stays scoped.

Proposal quantity is validated against fresh server-derived eligibility. Approval
re-evaluates FEFO, safety stock projections, recipient need, shelf life, storage
and transport from persisted inputs under locks. Missing required policy/evidence
fails closed. Donor insufficient-demand fallback remains per the binding contract;
missing recipient shelf-life policy requires review. Allocation decisions for the
same medicine are serialized to prevent concurrent recipient-need double counting.
Donor batches are locked in stable UUID order and balances re-read after locks.

Dispatch consumes the entire stored reservation exactly once. Receipt locks the
transfer and recipient batch identities/rows before updating shipment counters,
inventory, ledger and events. Every action has a TransferEvent and an AuditEvent
for each participating facility in the same transaction. Reject has no reservation
to release; RESERVED cancellation releases all linked reservations atomically.

