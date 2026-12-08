# MediBridge — Database Schema Specification

> Phase 0D: `IMPLEMENTATION_CONTRACT.md` is binding where earlier draft text conflicts. Phase 0C.3 verification was skipped by owner choice; see `PHASE_1_READINESS.md`.

**ORM:** Prisma  
**Database:** PostgreSQL (Neon)  
**ID convention:** UUID or CUID2; choose one convention consistently during Phase 1.  
**Time:** Store timestamps in UTC (`timestamptz`).  
**Money:** Prisma Decimal or integer minor units plus ISO currency; do not use JS floating point for persisted money.

This is the logical schema baseline. Codex owns the final Prisma schema and migrations. Do not let parallel agents independently change it.

## 1. Entity inventory

### Identity and access
- `User`: id, name, email (unique), password/auth provider fields, active, createdAt, updatedAt.
- `Role`: id, code (unique), name.
- `UserRole`: userId, roleId.
- `FacilityMembership`: userId, facilityId, scope/active.
- `AuditEvent`: id, actorUserId nullable for system action, action, entityType, entityId, facilityId nullable, reason, metadata JSON, requestId, createdAt. Append-only.

### Facility and catalogue
- `Facility`: id, code unique, name, type, address fields, latitude, longitude, timezone, status, storageCapabilities JSON, createdAt, updatedAt.
- `Medicine`: id, canonicalCode unique, genericName, displayName, strength, dosageForm, unitOfMeasure, category, configuredCriticality, storageRequirements JSON, active.
- `Supplier`: id, code unique, name, leadTimeDays, minimumOrderQuantity, packSize, status, contact metadata.

### Inventory and consumption
- `MedicineBatch`: id, facilityId, medicineId, batchNumber, expiryDate, receivedAt, qualityStatus, storageStatus, physicalQuantity, reservedQuantity, quarantinedQuantity, expiredQuantity, version, createdAt, updatedAt. Unique `(facilityId, medicineId, batchNumber)`.
- `InventoryLedgerEntry`: id, facilityId, medicineId, batchId nullable only for non-batch aggregate events where explicitly allowed, eventType, quantityDelta, bucket, referenceType, referenceId, reason, idempotencyKey unique, actorUserId, createdAt. Append-only.
- `ConsumptionRecord`: id, facilityId, medicineId, consumedOn, quantity, source, confidence, createdAt. Index `(facilityId, medicineId, consumedOn)`.
- `StockPolicy`: id, facilityId, medicineId, safetyStockQuantity, reviewPeriodDays, forecastHorizonDays, criticalityOverride nullable, updatedAt. Unique `(facilityId, medicineId)`.

### Supply and procurement
- `PurchaseOrder`: id, facilityId, supplierId, status, orderedAt nullable, expectedDeliveryAt nullable, currency, subtotal, createdBy, approvedBy nullable, createdAt, updatedAt.
- `PurchaseOrderLine`: id, purchaseOrderId, medicineId, quantityOrdered, quantityReceived, unitCost, packSizeSnapshot.
- `InboundSupply`: id, facilityId, medicineId, batchId nullable, sourceType (`PURCHASE_ORDER`/`TRANSFER`), sourceId, quantityExpected, quantityReceived, expectedArrivalAt, status.

### Logistics and transfers
- `Transfer`: id, code unique, donorFacilityId, recipientFacilityId, medicineId, status, proposedQuantity, approvedQuantity nullable, dispatchedQuantity nullable, receivedQuantity default 0, requiredBy nullable, estimatedArrivalAt nullable, routeSnapshot JSON, costSnapshot JSON, priority, recommendationId nullable, requestedBy, approvedBy nullable, dispatchedBy nullable, receivedBy nullable, createdAt, updatedAt, version.
- `TransferLineBatch`: id, transferId, donorBatchId, allocatedQuantity, dispatchedQuantity, receivedQuantity, batchExpirySnapshot.
- `TransferEvent`: id, transferId, fromStatus nullable, toStatus, actorUserId, note, metadata JSON, createdAt.
- `Recommendation`: id, facilityId (recipient), medicineId, status, predictedStockoutAt nullable, requiredQuantity, priorityScore, reasonCodes JSON, inputSnapshot JSON, createdAt, expiresAt nullable.
- `RecommendationCandidate`: id, recommendationId, donorFacilityId, feasible, rejectionCodes JSON, transferableQuantity, geographicDistanceKm nullable, roadDistanceKm nullable, etaMinutes nullable, deadlineMarginMinutes nullable, estimatedCostMinor nullable, currency nullable, rankScore nullable, routeSource nullable, calculationSnapshot JSON.
- `RouteCache`: id, originFacilityId, destinationFacilityId, provider, distanceMeters, durationSeconds, retrievedAt, expiresAt, routeGeometry nullable. Optional for prototype; simulated fixtures can be stored separately.

### Simulation and explanations
- `SimulationRun`: id, name, createdBy, scenarioType, inputSnapshot JSON, outputSnapshot JSON, status, createdAt.
- `DecisionExplanation`: id, recommendationId nullable, transferId nullable, provider, text, facts JSON, createdAt.

## 2. Required constraints and indexes

- Unique: facility.code, medicine.canonicalCode, supplier.code, user.email, transfer.code, inventoryLedgerEntry.idempotencyKey.
- Unique batch identity: `(facilityId, medicineId, batchNumber)`.
- Unique stock policy: `(facilityId, medicineId)`.
- Nonnegative: physical/reserved/quarantined/expired quantities; ordered/received quantities; transfer quantities.
- Batch invariant: `reserved + quarantined + expired <= physical` under the chosen bucket convention.
- `receivedQuantity <= orderedQuantity` and transfer received quantity must not exceed dispatched quantity except for explicitly modelled discrepancy workflow.
- Index inventory by `(facilityId, medicineId)`, batch expiry by `(facilityId, medicineId, expiryDate)`, consumption by `(facilityId, medicineId, consumedOn)`, transfers by `(status, createdAt)`, recommendations by `(facilityId, status, createdAt)`.
- Restrict delete of entities referenced by ledger/audit; use inactive/archive status instead of destructive delete.

## 3. Inventory bucket convention

Use these definitions consistently:
- `physicalQuantity`: quantity physically held at facility.
- `reservedQuantity`: subset of physical quantity committed to transfer; not additional stock.
- `quarantinedQuantity`: subset blocked from use.
- `expiredQuantity`: subset blocked from use.
- `usableAvailableQuantity = physicalQuantity - reservedQuantity - quarantinedQuantity - expiredQuantity`.

Ensure reserved, quarantined and expired subsets do not overlap. If business operations need overlapping reservation and quality blocks, reservation must be released before quarantine, or use a more explicit allocation table.

`inTransitQuantity` is calculated from dispatched transfer lines not yet received; it is not part of batch physical quantity at either facility.

## 4. Ledger event types

At minimum:
- `RECEIPT`
- `CONSUMPTION`
- `ADJUSTMENT_IN`
- `ADJUSTMENT_OUT`
- `RESERVE`
- `RELEASE_RESERVATION`
- `QUARANTINE`
- `RELEASE_QUARANTINE`
- `EXPIRE`
- `DISPATCH`
- `TRANSFER_RECEIPT`
- `WRITE_OFF`

Each event must have signed quantity delta or explicit from/to bucket fields. Define one representation in Prisma and document it. The ledger is append-only; corrections use compensating entries, never edits/deletes.

## 5. Transfer state machine

`PROPOSED -> PENDING_APPROVAL -> APPROVED -> RESERVED -> DISPATCHED -> IN_TRANSIT -> PARTIALLY_RECEIVED -> COMPLETED`

Additional transitions:
- `PENDING_APPROVAL -> REJECTED`
- `APPROVED/RESERVED -> CANCELLED` with reservation release
- `DISPATCHED/IN_TRANSIT -> EXCEPTION` for lost/damaged/short shipment handling (include if time permits)

Do not permit arbitrary status updates. Every transition has a dedicated use case and required permission. Approval and reservation should be one atomic operation or tightly coupled transactions with compensating behaviour documented.

## 6. Deletion and retention

- Ledger, transfer events and audit events are append-only.
- Master data should be deactivated, not hard-deleted once referenced.
- Synthetic demo data may be reset only through an explicit seed/reset command guarded by environment.


## 8. Approved Phase 0C.2 schema corrections (binding)
This section supersedes conflicting schema choices above. See `IMPLEMENTATION_CONTRACT.md` for full semantics.

### Global conventions
- All primary keys use PostgreSQL-compatible UUIDs (`@default(uuid())`). Neon pooled URL is runtime-only; direct URL is used for migrations.
- Currency is ISO code plus integer minor units; demo default is INR and synthetic rates are labelled SIMULATED.

### Required schema changes
- Remove `InboundSupply`; confirmed inbound is derived by shared helper from Transfer shipment lines and eligible PurchaseOrderLine records.
- `MedicineBatch.expiryDate` is a calendar DATE interpreted in facility timezone.
- `InventoryLedgerEntry.batchId` is required. Replace `quantityDelta`/bucket representation with signed integer `physicalDelta`, `reservedDelta`, `quarantinedDelta`, `expiredDelta` (zero defaults). Add database checks for nonnegative buckets and `reserved + quarantined + expired <= physical`. Entries are append-only.
- `InventoryLedgerEntry.idempotencyKey` is indexed but NOT unique. Add `IdempotencyRecord` with primary key `key`, `action`, `entityType`, `entityId`, `requestHash`, `createdAt`. `TransferEvent.idempotencyKey` is also a non-unique correlation field.
- Add `StockPolicy.minRemainingShelfLifeDays` (nullable), `deliverySafetyBufferMinutes`, `serviceDependencyScore`.
- Add `TransportPricingProfile` and `SupplierMedicine` entities.
- Add `Transfer.reservationExpiresAt`; do not model a separate APPROVED state (approval reserves atomically and transitions to RESERVED).
- Expand `TransferLineBatch` with `batchNumberSnapshot`, `batchExpirySnapshot`, nullable `recipientBatchId`, `allocatedQuantity`, `dispatchedQuantity`, `receivedGoodQuantity`, `receivedDamagedQuantity`, `discrepancyQuantity`; enforce good + damaged + discrepancy <= dispatched.

All quantity buckets are disjoint subsets of physical. In-transit quantity is derived from dispatched shipment lines, never stored as facility on-hand. See contract for expiry, write-off, dispatch, receipt and transaction rules.
