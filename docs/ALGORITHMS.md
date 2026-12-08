# MediBridge — Deterministic Algorithms and Business Rules

> Phase 0D: `IMPLEMENTATION_CONTRACT.md` is binding where earlier draft text conflicts. Phase 0C.3 verification was skipped by owner choice; see `PHASE_1_READINESS.md`.

All algorithms in this document are baselines for a hackathon prototype, not clinically validated models. Implement them as pure TypeScript functions with explicit inputs, outputs, assumptions and unit tests.

## 1. Inventory calculations

For a batch:
```text
usableAvailable = max(0,
  physicalQuantity
  - reservedQuantity
  - quarantinedQuantity
  - expiredQuantity
)
```
The data model must enforce disjoint blocked buckets. `inTransit` is calculated separately from dispatched but not yet received transfer quantities.

Facility/medicine position is the sum of batch quantities plus separately reported inbound supply. Never add inbound to physical on-hand.

## 2. Demand baseline

Use daily consumption series `x[t]`, with missing observations represented as missing rather than silently zero.

### Simple rolling average
For last `n` valid days:
```text
ADU = sum(x[t]) / count(valid observations)
```
If data coverage is below configured threshold, return `LIMITED` or `INSUFFICIENT`.

### Exponential smoothing
```text
forecast[t+1] = alpha * actual[t] + (1 - alpha) * forecast[t]
```
`alpha` is configured in `[0,1]`; document default and test it. For the first forecast, initialise with mean of initial valid observations.

A short hackathon prototype may use rolling average as default and exponential smoothing as an alternative. Do not claim forecast accuracy without backtesting.

## 3. Days of supply and stockout projection

```text
daysOfSupply = usableAvailable / ADU
```
If `ADU <= 0`, days of supply and stockout date are unknown/not predicted, not infinity presented as a precise date.

For daily projection:
```text
projectedStock[d] =
  previousProjectedStock
  + confirmedReceiptsArrivingOnDay[d]
  - forecastDemand[d]
```
Only confirmed/approved inbound quantities with expected arrival are included. Proposed transfers and draft purchase orders are not guaranteed supply.

Predicted stockout is the first day projected usable stock falls below or equal to zero, depending on the chosen end-of-day convention. Specify and test the convention. Safety-stock breach is the first day projected stock falls below configured safety stock; it is not the same as stockout.

## 4. Reorder point and procurement

Basic reorder point:
```text
ROP = forecastDemandDuringLeadTime + safetyStock
```
Suggested order quantity:
```text
netNeed = max(0, targetStock - projectedStockAtReceipt)
suggestedOrder = roundUpToPackSize(max(MOQ, netNeed))
```
Apply MOQ only when an order is actually recommended; avoid recommending an unnecessary MOQ when `netNeed = 0`. `targetStock` may include lead-time demand plus review-period demand plus safety stock. Do not double-count confirmed inbound supply or approved transfers.

## 5. Expiry intelligence and FEFO

- A batch is expired when `expiryDate < currentDate` using facility-local date policy; document timezone boundary.
- Eligible batch must be quality-released, not quarantined, not expired and have usable quantity.
- FEFO sorts eligible batches by expiry ascending, then receivedAt ascending, then stable ID.
- Project expected consumption before expiry using configured demand allocation.
- Potential expiry exposure:
```text
potentiallyUnused = max(0, usableBatchQuantity - projectedConsumptionAllocatedBeforeExpiry)
```
This is an estimate and should include data-quality and forecast assumptions. Do not label all near-expiry stock as waste.

For redistribution, minimum remaining shelf life at expected receipt must satisfy recipient's configured threshold. If no threshold exists, return `UNKNOWN` or require human review; do not invent a universal clinical rule.

## 6. Emergency prioritisation

Hard constraints and urgency labels must be separate from a weighted ranking score.

Suggested transparent factors:
- `stockoutUrgency`: derived from predicted stockout horizon and configured thresholds.
- `medicineCriticality`: configured value, not inferred by AI.
- `demandSurge`: ratio of recent demand to baseline.
- `serviceDependency`: explicitly configured facility-level operational dependency.

Example normalised score:
```text
priorityScore =
  w1 * stockoutUrgency
+ w2 * medicineCriticality
+ w3 * demandSurge
+ w4 * serviceDependency
```
Weights sum to 1 and are configuration. Return component scores and reason codes. If key data is missing, return an uncertainty flag and do not silently treat missing values as zero.

## 7. Geographic distance and route

Haversine:
```text
a = sin²(Δφ/2) + cos(φ1) * cos(φ2) * sin²(Δλ/2)
c = 2 * atan2(√a, √(1-a))
distanceKm = R * c
```
Use Earth radius `R = 6371.0088 km`. Validate latitude `[-90,90]` and longitude `[-180,180]`.

Haversine is straight-line distance only. Road distance and travel duration come from routing provider or labelled simulated fixtures.

## 8. Transportation time and deadline

```text
totalETA =
  dispatchPreparation
+ loadingHandling
+ travelDuration
+ receivingHandling
```
```text
expectedArrival = departureAt + totalETA
deliveryDeadline = predictedStockoutAt - safetyBuffer
deadlineMargin = deliveryDeadline - expectedArrival
```
Feasibility:
- `ON_TIME` if margin >= 0 and all required estimates exist.
- `LATE` if margin < 0.
- `UNKNOWN` if a required input is unavailable.

ETA is an estimate. Show source and timestamp.

## 9. Transportation cost

Use integer minor units or decimal-safe arithmetic:
```text
distanceCost = roadDistanceKm * ratePerKm
totalCost =
  fixedVehicle
+ distanceCost
+ handling
+ specialHandling
+ coldChain
costPerUnit = totalCost / deliveredQuantity
```
Round only at defined currency precision. If road distance, pricing profile or currency is missing, total cost is incomplete/unknown, not zero. Pricing is synthetic/configured unless a verified quote is supplied.

## 10. Donor eligibility

Apply hard constraints before ranking:
1. Donor != recipient.
2. Facility active and eligible.
3. Same compatible medicine identity, strength and dosage form.
4. Batch quality released and not expired/quarantined.
5. Remaining shelf life at expected receipt meets recipient requirement.
6. Transferable quantity > 0 after reservations and safety stock.
7. Storage/handling compatibility.
8. Transport route/ETA feasible when deadline is mandatory.
9. No conflicting reservation or transfer oversubscription.

Per donor:
```text
donorSurplus = max(0, donorUsableAvailable - donorSafetyStock)
recipientNeed = max(0, recipientTargetStock - recipientProjectedStock)
transferQty = min(donorSurplus, recipientNeed)
```
Allocate batches FEFO while satisfying shelf-life and compatibility constraints.

A recipient's required quantity should be based on projected deficit at the relevant time, not merely a UI-entered quantity.

## 11. Donor ranking

Only feasible candidates are ranked. Suggested normalised criteria:
- urgency/deadline margin;
- ETA;
- total cost or cost per unit;
- road distance;
- donor residual stock risk;
- expiry suitability.

Weights must be configurable and returned in result. Hard constraints always override score. Do not hide ranking behind a single unexplained LLM output. If criteria are incomparable or missing, mark candidate ranking as incomplete and expose the reason.

## 12. Simulation

Simulation must clone a serialisable snapshot of relevant state and apply hypothetical deltas in memory or isolated simulation tables. It must not call inventory mutation services or write operational ledger events. Return baseline, scenario, deltas and assumptions.

## 13. Required unit test cases

- Zero/missing consumption.
- Insufficient history.
- Demand surge.
- Incoming receipt exactly on projected stockout date.
- Stock reaches safety stock but not zero.
- Batch expires today / yesterday / tomorrow under chosen timezone rule.
- Equal expiry FEFO tie-break.
- Quarantined and expired stock excluded.
- Donor at exact safety stock.
- Donor surplus split across batches.
- Donor late despite lower cost.
- Missing route or cost data.
- Cold-chain mismatch.
- Partial receipt.
- Duplicate dispatch/receipt idempotency.
- Simulation leaves production balances unchanged.


## 12. Approved Phase 0C.2 algorithm amendments (binding)
These rules supersede conflicting draft formulas above. See `IMPLEMENTATION_CONTRACT.md` for full edge-case definitions.

1. **Inventory:** `usableAvailable = max(0, physical - reserved - quarantined - expired)`; blocked buckets are disjoint subsets. In-transit is derived separately from shipment lines.
2. **Expiry:** Compare batch DATE to facility-local as-of date. Expired or non-RELEASED batches have zero usable quantity. Daily projection depletes FEFO buckets and expires a bucket when `expiryDay < projectionDay`.
3. **Donor safety:** Transferable quantity is bounded by minimum projected donor stock over configurable donor review horizon minus safety stock (default review horizon 7 days). If donor demand data is INSUFFICIENT, fallback to current usable stock minus safety stock and emit DONOR_DEMAND_DATA_LIMITED.
4. **Recipient need:** Evaluate projected need at expected arrival, not recommendation creation time.
5. **Stockout rescue:** If recipient usable stock is zero, emit ALREADY_STOCKED_OUT and rank feasible donors by ETA rather than rejecting all as LATE. Null stockout date is not an invented deadline.
6. **Shelf-life cap:** If recipient ADU > 0, cap each batch to floor(remaining shelf-life days at arrival × recipient ADU). If ADU <= 0, skip that demand-based cap and emit RECIPIENT_DEMAND_UNKNOWN. Null minimum shelf-life policy emits SHELF_LIFE_POLICY_MISSING and requires human review; never invent a clinical default.
7. **Transport constraints:** Cold-chain compatibility and max cold-chain transit minutes are hard constraints. Derive cold-chain surcharge server-side from medicine storage requirements. Cap per-trip quantity at maxUnitsPerTrip with CAPPED_BY_VEHICLE_CAPACITY. Cost per unit is null when delivered quantity <= 0.
8. **Emergency order:** Sort by urgency tier (CRITICAL_IMMINENT, HIGH, MODERATE, LOW) first; clamped weighted score [0,1] is only a tie-breaker.
9. **Money and clock:** Persist integer minor units with INR demo currency. All time-sensitive calculations accept injected clock; demo/test use fixed scenarioAsOf.

## Phase 2K approved inclusive expiry policy

The owner-approved clarification in `IMPLEMENTATION_CONTRACT.md` section 14 resolves H-06 and AMB-06. Count the facility-local expiry date as usable. Donor expiry consumption uses `max(0, calendarDateGap + 1)`. Recipient remaining shelf life, minimum shelf-life checks and consumption caps use the same inclusive count from the recipient-local arrival date. Arrival after expiry always has zero transferable quantity. Batch-aware forecasting requires the facility timezone and expires a bucket when `expiryDay < localProjectionDay`.

SCN-03 now projects 26 consumed and 64 unused units. Its previous 24 and 66 estimates excluded the expiry date despite that date being usable.
