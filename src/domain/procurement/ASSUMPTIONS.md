# MediBridge — Phase 4D Procurement Recommendation Engine Assumptions

1. **Prototype Baseline:** All formulas follow `docs/ALGORITHMS.md §4` and `docs/IMPLEMENTATION_CONTRACT.md §4, §5, §7, §11`. They are deterministic baselines for a synthetic-data prototype and are not clinically validated.
2. **Demand & Missing History:** Daily consumption observations exclude missing days (`null` or omitted dates) rather than coercing them to zero, reusing `@/domain/forecasting`. When valid observations are below `limitedHistoryDays` (default `3`), `dataQuality` is `INSUFFICIENT` and `requiresHumanReview` is set to `true`.
3. **Zero Demand:** When `forecastDailyDemand <= 0`, demand-driven replenishment cannot be projected. By default (`allowOrderOnZeroDemand: false`), automatic order recommendation is suppressed (`suggestedOrderQuantity = 0`) and flagged with `ZERO_DEMAND_HISTORY` (plus `SAFETY_STOCK_BELOW_THRESHOLD_WITH_ZERO_DEMAND` and `REVIEW_REQUIRED` if usable stock is below configured safety stock).
4. **Target Stock (Order-Up-To Policy):**
   - `demandDuringLeadTime = ADU * effectiveLeadTimeDays`
   - `demandDuringReviewPeriod = ADU * reviewPeriodDays`
   - `safetyStock = stockPolicy.safetyStockQuantity ?? (ADU * defaultSafetyStockDays)`
   - `reorderPoint = demandDuringLeadTime + safetyStock`
   - `targetStock = demandDuringLeadTime + demandDuringReviewPeriod + safetyStock`
   - `targetStockAtDelivery = demandDuringReviewPeriod + safetyStock`
5. **Anti-Double-Counting Invariants:**
   - Opening stock strictly uses `usableAvailableQuantity` (never adding `inTransitInboundQuantity`).
   - Confirmed POs (`APPROVED`, `ORDERED`) contribute `max(0, quantityOrdered - quantityReceived)`. `DRAFT`/`SUBMITTED` are excluded; `RECEIVED` is excluded because it is already in physical stock.
   - Approved incoming transfers (`RESERVED`, `DISPATCHED`, `IN_TRANSIT`, `PARTIALLY_RECEIVED`) contribute `max(0, (dispatchedQuantity ?? approvedQuantity ?? 0) - receivedGood - receivedDamaged - discrepancy)`.
   - Unapproved incoming transfers (`PROPOSED`, `PENDING_APPROVAL`) are NEVER counted as guaranteed supply; they are reported strictly as informational `openProposedIncomingTransferQuantity`.
   - Outgoing committed transfers (`direction = "OUTGOING"`) are already excluded from `usableAvailableQuantity` via `reservedQuantity` or decremented `physicalQuantity`, so they are never deducted a second time.
   - Repeated PO/transfer entries with the same canonical key are deduplicated and flagged with `DUPLICATE_SUPPLY_DEDUPLICATED`.
   - Each confirmed inbound item is placed into at most one mutually exclusive window: `BY_DELIVERY` `(asOf, deliveryDate]`, `DURING_REVIEW_PERIOD` `(deliveryDate, deliveryDate + reviewPeriodDays]`, `AFTER_HORIZON`, `OVERDUE_UNRECEIVED` `(<= asOf)`, or `MISSING_ETA`.
6. **MOQ & Pack-Size Constraints:** Applied strictly when `residualPurchaseQuantity > 0`: `suggestedOrderQuantity = ceil(max(MOQ, residualPurchaseQuantity) / packSize) * packSize`. When `residualPurchaseQuantity === 0`, `suggestedOrderQuantity = 0` so unnecessary MOQ orders are never emitted.
7. **Supplier Availability & Missing Lead Time:** Only `ACTIVE` suppliers with matching `medicineId` and `isAvailable !== false` are eligible. Missing lead times fall back to `config.fallbackLeadTimeDays` (default `5`) with `SUPPLIER_LEAD_TIME_MISSING` and `requiresHumanReview = true`. If no supplier is eligible, `supplierId = null`, `estimatedCostMinor = null`, `currency = null`, `costProvenance = "INCOMPLETE"`, and `NO_AVAILABLE_SUPPLIER` is emitted.
8. **Currency & Determinism:** Costs are integer minor units (`INR` default in demo data) labelled `SIMULATED` unless a verified/quoted provenance is supplied. All dates require an explicit `asOf` or injected `clock`.
