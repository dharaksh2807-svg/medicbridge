# MediBridge — Test Plan

> Phase 0D: `IMPLEMENTATION_CONTRACT.md` is binding where earlier draft text conflicts. Phase 0C.3 verification was skipped by owner choice; see `PHASE_1_READINESS.md`.

## 1. Testing objectives

Verify deterministic calculations, inventory integrity, permission enforcement, valid workflow transitions, API contracts and browser usability. All test data must be synthetic.

## 2. Test layers

### Unit tests
Pure domain functions:
- usable inventory calculation;
- rolling average/exponential smoothing;
- projected stockout and safety-stock breach;
- FEFO and expiry exposure;
- emergency scoring;
- Haversine distance;
- route provenance/fallback;
- ETA and deadline;
- transport cost;
- donor eligibility and ranking;
- procurement quantity;
- simulation isolation.

### Integration tests
- Prisma repositories and API routes.
- Inventory receipt/consumption/adjustment.
- Reservation/release.
- Transfer approval/dispatch/partial receipt.
- Purchase order receipt.
- Audit event creation.
- RBAC and facility scoping.
- Idempotency and concurrency.

### Browser tests
- Login/logout.
- Navigation and filters.
- Dashboard and facility pages.
- Inventory and batch detail.
- Intelligence screens.
- Map and donor comparison.
- Approval and transfer timeline.
- Procurement and simulation.
- Responsive layout and error states.

## 3. Critical scenario matrix

| ID | Scenario | Expected |
|---|---|---|
| INV-01 | Receipt of valid batch | Physical quantity and ledger increase atomically |
| INV-02 | Consumption exceeds usable stock | Rejected; no balance or ledger mutation |
| INV-03 | Duplicate idempotency key | Same result or conflict; never double apply |
| INV-04 | Quarantine batch | Quarantined quantity excluded from usable stock |
| INV-05 | Expired batch | Excluded from usable stock and donor allocation |
| FC-01 | Positive stable consumption | Forecast and days of supply deterministic |
| FC-02 | Zero consumption history | No fabricated stockout date |
| FC-03 | Confirmed inbound arrives before stockout | Projection includes it on arrival date, not earlier |
| FC-04 | Safety-stock breach without stockout | Breach and stockout reported separately |
| EXP-01 | Two eligible batches | FEFO orders earliest expiry first |
| EXP-02 | Quarantined/expired batch | Not allocated |
| EM-01 | Critical medicine and imminent shortage | Higher configured priority with reason codes |
| LOG-01 | Valid coordinates | Haversine result within tolerance |
| LOG-02 | Routing provider unavailable | Simulated fallback labelled as simulated |
| LOG-03 | Missing road distance | ETA/cost feasibility unknown, not zero |
| RED-01 | Donor at safety stock | Transferable quantity zero |
| RED-02 | Multiple donors | Hard constraints applied before ranking |
| RED-03 | Cheaper donor arrives late | Rejected if deadline is mandatory |
| RED-04 | Shelf life too short at arrival | Candidate rejected |
| TR-01 | Approval by requester | Rejected when separation-of-duties policy applies |
| TR-02 | Approval | Reservation and state transition atomic |
| TR-03 | Duplicate dispatch | No second stock deduction |
| TR-04 | Partial receipt | Received quantity added; remainder stays in transit |
| TR-05 | Cancel before dispatch | Reservation released |
| PO-01 | Draft PO | Not counted as confirmed inbound |
| PO-02 | Purchase receipt | Batch and ledger receipt created |
| SIM-01 | Demand shock simulation | Outputs change; operational ledger unchanged |
| AUTH-01 | Out-of-scope facility access | 403/404 according to disclosure policy |
| AUTH-02 | Read-only auditor mutation | Forbidden |
| AUD-01 | Stock mutation | Actor, action, reason and reference audited |

## 4. Concurrency and integrity tests

- Two simultaneous transfer approvals compete for same batch; total reservation cannot exceed usable available.
- Two simultaneous dispatch attempts for same transfer; only one succeeds.
- Duplicate receipt request with same idempotency key does not duplicate recipient stock.
- Stale version update returns conflict.
- Ledger totals reconcile with batch balances after each scenario.

## 5. Acceptance gates

### Gate 1 — Foundation
- App boots.
- Prisma schema validates.
- Migration and seed succeed.
- Auth works.
- Typecheck and production build pass.

### Gate 2 — Core
- Inventory positions reconcile.
- Forecasting and expiry unit tests pass.
- RBAC blocks out-of-scope requests.

### Gate 3 — Logistics
- Route provenance is explicit.
- ETA/deadline and cost calculations pass deterministic tests.
- Donor hard constraints pass.

### Gate 4 — Operations
- Approval, reservation, dispatch, receipt and partial receipt pass.
- Audit trail exists.
- Idempotency and concurrency tests pass.

### Gate 5 — Release
- Full browser path works.
- No critical console/network errors.
- Production smoke test passes.
- Demo outputs match expected values.

## 6. Quality commands

Use actual package scripts defined by the scaffold. Expected categories:
- `npm run lint`
- `npm run typecheck`
- `npm run test`
- `npm run test:e2e` (if configured)
- `npm run build`
- `npx prisma validate`
- migration status command appropriate to configured Prisma version.

Do not report a command as passed unless it was executed and exited successfully.


## 8. Phase 0C.2 mandatory acceptance tests
Add these cases to the existing suite. They are required acceptance criteria; no tests are claimed to have run during this documentation-only phase.

- **AUTH:** Multi-role permission union remains facility-membership constrained; PLATFORM_ADMIN global; donor summaries do not expose raw batch/ledger/quarantine/audit details; out-of-scope authenticated = 403; unauthenticated = 401; PO creator cannot self-approve; PO receipt requires facility inventory authority.
- **LEDGER:** batchId required; four signed deltas; reject negative resulting buckets and reserved + quarantined + expired > physical; expiry releases reservations and clears quarantine before expiring; WRITE_OFF only from expired/quarantined; consumption + ConsumptionRecord atomic.
- **IDEMPOTENCY:** one multi-batch request can write multiple ledger rows with one request key; exact retry has no duplicate effects; same key/different request hash returns 409.
- **TRANSFER:** concurrent approvals cannot oversubscribe; stable lock order; approval immediately reserves; dispatch uses reserved allocations only; fixed scenarioAsOf controls reservation expiry; expired dispatch returns 422; cancellation releases reservation once and is blocked after dispatch.
- **RECEIPT:** partial good/damaged receipt; damaged units increase physical and quarantined equally; batch expiry mismatch returns 409; close-exception records discrepancy and removes it from confirmed inbound; good + damaged + discrepancy never exceeds dispatched.
- **REDISTRIBUTION:** donor insufficient-data fallback reason; arrival-time recipient need; already-stocked-out rescue; ADU <= 0 skips shelf-life demand cap; missing shelf-life policy requires review; cold-chain hard constraints; vehicle capacity cap; urgency tier precedes weighted score.
- **CONFIG:** UUID schema; pooled runtime/direct migration URLs; INR minor-unit calculations; fixed scenarioAsOf deterministic seeds.


## 9. Phase 2I — Core Algorithm Regression Fixtures & Ambiguity Register

Independent pure-domain regression fixtures live under `tests/fixtures/core-algorithms/` (separate from the seeded end-to-end demo fixtures in `tests/fixtures/scenarios.ts`). Every fixture records its `input`, `expected` (strictly `null` when a business rule is ambiguous), `explanation`, `specReferences`, and `boundaryConditions`.

### 9.1 Fixture Coverage Matrix (43 cases across 8 domains: 34 deterministic, 9 ambiguous-rule gates)

| Domain | Fixture File | Deterministic Cases | Ambiguous-Rule Cases | Key Boundary Conditions |
|---|---|---|---|---|
| Stockout forecasting | `tests/fixtures/core-algorithms/stockout-forecasting.fixtures.ts` | `SF-01`, `SF-05`, `SF-06` | `SF-02` (`AMB-02`), `SF-03` (`AMB-01`), `SF-04` (`AMB-03`) | Strict zero crossing, `usable === 0` with `physical > 0`, horizon-exceeding supply, exact-zero boundary, repeating-decimal ADU (`10/3`), exponential smoothing init window |
| Safety-stock breaches | `tests/fixtures/core-algorithms/safety-stock-breaches.fixtures.ts` | `SS-01`, `SS-02`, `SS-04`, `SS-05` | `SS-03` (`AMB-04`) | Breach without stockout, exact `stock === safetyStock` (no breach), donor at exact safety stock (`surplus = 0`), mid-horizon batch expiry inside 7-day donor review horizon, Day-0 vs Day-1 breach |
| Expiry & FEFO | `tests/fixtures/core-algorithms/expiry-fefo.fixtures.ts` | `EF-01`, `EF-02`, `EF-03`, `EF-04`, `EF-05` | `EF-06` (`AMB-06`) | UTC vs `Asia/Kolkata` midnight boundary, `PENDING_QC`/quarantined/reserved exclusion, 3-level FEFO tie-break (`expiryDate -> receivedAt -> id`), `floor(days * recipientADU)` cap, `null` `minRemainingShelfLifeDays` (`SHELF_LIFE_POLICY_MISSING`), inclusive vs exclusive day count |
| Demand surges | `tests/fixtures/core-algorithms/demand-surges.fixtures.ts` | `DS-01`, `DS-02`, `DS-03` | `DS-04` (`AMB-07`) | Disjoint recent/baseline windows (4.0x surge, 1.0x steady, 0.5x drop), unequal window lengths compared by ADU not sums, zero-baseline (`8 / 0`) division guard |
| Emergency priority | `tests/fixtures/core-algorithms/emergency-priority.fixtures.ts` | `EP-01`, `EP-02`, `EP-03` | `EP-04` (`AMB-08`) | Lexicographic `UrgencyTier` overrides higher score on lower tier, same-tier weighted tie-break, `[0, 1]` score clamping, `StockPolicy.criticalityOverride`, unratified tier cutoffs & missing-factor scoring |
| Incoming supply | `tests/fixtures/core-algorithms/incoming-supply.fixtures.ts` | `IN-01`, `IN-02`, `IN-03`, `IN-04` | `IN-05` (`AMB-09`, `AMB-10`) | `dispatched ?? approved` minus good/damaged/discrepancy, all 6 excluded transfer statuses & 3 excluded PO statuses, receipt on exact stockout day vs 1 day after, inbound never added to `usableAvailableQuantity`, null/overdue ETA & inbound expiry |
| Missing / incomplete data | `tests/fixtures/core-algorithms/missing-incomplete-data.fixtures.ts` | `MD-01`, `MD-03`, `MD-04`, `MD-05`, `MD-06`, `MD-07` | `MD-02` (`AMB-11`) | `null` observations excluded (never 0) while explicit `0` is valid, `ADU === 0` (`daysOfSupply = null`, `RECIPIENT_DEMAND_UNKNOWN`), donor `INSUFFICIENT` fallback (`DONOR_DEMAND_DATA_LIMITED`), missing route (`UNKNOWN`), missing cost (`INCOMPLETE`) & `delivered <= 0` (`costPerUnitMinor = null`), coordinate range validation |
| Operational & Phase 1 regression | `tests/fixtures/core-algorithms/phase1-and-operational-regression.fixtures.ts` | `OP-01`..`OP-06` | None | Simultaneous approval contention, multi-batch idempotency replay/409, invalid buckets/self-transfer/over-receipt, 4-delta ledger reconciliation, cross-facility 403/401 & SoD RBAC, Phase 1 `usableQuantity`/`inTransitQuantity` regression |

### 9.2 Ambiguous Business Rules Register (Expected Results Intentionally Withheld)

Per Phase 2I rules, no expected result was invented for the following specification gaps. Project Owner / Codex Lead sign-off is required before converting these fixtures to deterministic assertions:

| Ambiguity ID | Fixture ID | Spec Gap / Conflict | Blocking Decision Needed |
|---|---|---|---|
| `AMB-01` | `SF-03-EXACT-ZERO-BOUNDARY` | `docs/ALGORITHMS.md` §3 leaves `<= 0` vs `< 0` open; `IMPLEMENTATION_CONTRACT.md` does not lock timestamp normalization (UTC midnight vs facility-local end-of-day). | Lock `<= 0` vs `< 0` and exact `projectedStockoutAt` timestamp convention. |
| `AMB-02` | `SF-02-EXPONENTIAL-SMOOTHING` | `docs/ALGORITHMS.md` §2 does not define initial window size `k` for exponential smoothing, default `alpha`, default rolling window `n`, or `SUFFICIENT`/`LIMITED`/`INSUFFICIENT` coverage thresholds. | Lock `k`, default `alpha`, default `n`, and coverage cutoffs. |
| `AMB-03` | `SF-04-FRACTIONAL-ADU-AND-BACKLOG` | Unspecified whether daily projection subtracts float or rounded ADU, and whether post-stockout stock clamps at `0` before subsequent confirmed receipts. | Lock float-with-epsilon vs integer depletion and zero-clamping vs backlog carry. |
| `AMB-04` | `SS-03-ALREADY-BELOW-SAFETY-STOCK-ON-AS-OF` | Unspecified whether `initialUsable < safetyStockQuantity` reports `safetyStockBreachAt = asOf` (Day 0) or Day 1, and behavior when `safetyStockQuantity === 0`. | Lock Day-0 vs Day-1 breach reporting and optional `ALREADY_BELOW_SAFETY_STOCK` code. |
| `AMB-06` | `EF-06-EXPIRY-EXPOSURE-DAY-COUNT-AMBIGUITY` | Because `expiryDate === today` is usable, `daysUntilExpiry` and `remainingShelfLifeDaysAtArrival` could be exclusive (`expiryDate - date`) or inclusive (`expiryDate - date + 1`); cross-timezone arrival rule also unspecified. | Lock exclusive vs inclusive calendar-day count and recipient-local timezone rule. |
| `AMB-07` | `DS-04-ZERO-BASELINE-AND-UNSPECIFIED-DEFAULTS` | Unspecified default recent/baseline window lengths, surge threshold (`1.5x` vs `2.0x`), `[0, 1]` normalization curve, and `baselineAdu === 0` (`recent > 0`) fallback. | Lock surge windows, threshold, normalization, and zero-baseline fallback (never `Infinity`). |
| `AMB-08` | `EP-04-TIER-CUTOFFS-AND-MISSING-FACTOR-AMBIGUITY` | Unratified `UrgencyTier` `daysOfSupply`/criticality/surge cutoffs, default weights `(w1..w4)`, criticality-to-`[0,1]` map, and missing-factor score policy (re-normalize weights vs `null`). | Lock tier cutoffs, default weights, criticality map, and missing-factor rule. |
| `AMB-09` / `AMB-10` | `IN-05-MISSING-OR-OVERDUE-ETA-AND-INBOUND-EXPIRY-AMBIGUITY` | Nullable/past-due `estimatedArrivalAt` / `expectedDeliveryAt` scheduling in daily projection (`AMB-09`), and whether inbound transfer `batchExpirySnapshot` enters the FEFO expiry-aware projection queue (`AMB-10`). | Lock overdue/undated inbound scheduling (exclude with warning vs Day 1) and inbound expiry participation. |
| `AMB-11` | `MD-02-ZERO-VALID-OBSERVATIONS-DTO-AMBIGUITY` | `ForecastDTO.averageDailyUsage` is non-nullable `number` in `src/contracts/dto.ts`, while `0 / 0` valid observations is undefined. | Confirm whether `averageDailyUsage = 0` with `dataQuality: "INSUFFICIENT"` is accepted or widen DTO to `number \| null`. |

### 9.3 Highest-Risk Untested Cases (Phase 2 Implementation Gate)

Because Phase 2 pure domain modules (`src/domain/forecasting`, `src/domain/expiry`, `src/domain/emergency`, `src/domain/logistics`, `src/domain/redistribution`) are not yet implemented, all 43 Phase 2I fixtures (outside `OP-06` Phase 1 quantity checks) are currently **untested against production domain code**. The highest-risk untested cases are tracked in `HIGHEST_RISK_UNTESTED_CASES` (`RISK-01` through `RISK-07` in `tests/fixtures/core-algorithms/index.ts`), prioritizing:

1. **`RISK-01` (CRITICAL):** Exact-zero stockout convention (`<= 0` vs `< 0`) and UTC vs facility-local timestamp shifting `deliveryDeadlineAt` by 24 hours.
2. **`RISK-02` (CRITICAL):** Cross-timezone expiry (`Asia/Kolkata` vs UTC midnight) and inclusive vs exclusive remaining-shelf-life day count affecting FEFO caps and expiry rejections.
3. **`RISK-03` (CRITICAL):** Mid-horizon batch expiry inside the 7-day donor review window collapsing donor surplus below naive `usable - ADU*7 - safetyStock`.
4. **`RISK-04` (CRITICAL):** Undated/overdue confirmed inbound masking shortages or expiring mid-horizon after arrival.
5. **`RISK-05` (HIGH):** Null consumption observations coerced to `0` or `0 / 0` producing `NaN` against non-nullable `ForecastDTO.averageDailyUsage`.
6. **`RISK-06` (HIGH):** Unratified `UrgencyTier` cutoffs, zero-baseline surge division (`Infinity`), and missing-factor score handling.
7. **`RISK-07` (HIGH):** IEEE-754 floating-point drift on repeating-decimal ADU (`10 - 3*(10/3)`) and un-clamped negative post-stockout backlog.
