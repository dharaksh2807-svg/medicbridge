# MediBridge — Synthetic Seed & Reproducible Scenario Expected Outputs

**Label:** `SYNTHETIC_DEMO_DATA` (All facilities, coordinates, medicines, batches, consumption series, suppliers, purchase orders, transfers, and transport prices are deterministic synthetic fixtures.)  
**Fixed Clock (`SCENARIO_AS_OF`):** `2026-12-06T00:00:00.000Z` (`Asia/Kolkata` local date: `2026-12-06`)  
**Demo Currency:** `INR` (stored in integer minor units / paise, `source: "CONFIGURED_SIMULATION"`)  
**Seed Version Marker:** `medibridge-synthetic-engine-v1`

---

## 1. Dataset Summary

| Entity | Count / Coverage | Notes |
|---|---|---|
| Facilities | `10` (`DEMO-A` .. `DEMO-J`) | Simulated coordinates, `Asia/Kolkata`, mixed `AMBIENT`, `COLD_CHAIN`, `CONTROLLED`, `FROZEN` capabilities |
| Medicines | `30` (`DEMO-X`, `SYN-MED-02` .. `SYN-MED-30`) | Covers `CRITICAL` (8), `HIGH` (9), `NORMAL` (8), `LOW` (5); ambient, cold-chain, light-sensitive, controlled |
| Batches & Ledger | `273` batches, `7,778` ledger entries | Multiple batches per facility & medicine; every batch reconciles chronologically against `InventoryLedgerEntry` deltas |
| Historical Consumption | `7,492` records across `90` days (`-90d` .. `-1d`) | Daily records for all 30 medicines plus missing-day `LIMITED` data quality fixture (`DEMO-G` / `SYN-MED-10`) |
| Suppliers & Catalogue | `5` suppliers, `54+` `SupplierMedicine` offers | Varied lead times (`2`–`7` days), MOQs, pack sizes, `INR` unit costs |
| Purchase Orders | `6` POs across all `5` statuses | `DRAFT`, `SUBMITTED`, `APPROVED`, `ORDERED` (full + partial receipt), `RECEIVED` |
| Transfers | `5` non-flagship transfers | `PROPOSED`, `RESERVED`, `IN_TRANSIT`, `PARTIALLY_RECEIVED` (good + damaged quarantined), `COMPLETED` |
| Transport Profiles | `4` `CONFIGURED_SIMULATION` profiles | Ambient van, Cold-chain van (`240 min` max transit), Regional truck (`2000` cap), Cold-chain express (`180 min` max) |
| Route Fixtures | `16` `SIMULATED` directed corridors | Road distances strictly exceed Haversine straight-line distances; long-haul `DEMO-I -> DEMO-A` (`640 km`, `19 h`) |

---

## 2. Flagship Three-Facility Demo Scenario (`SCN-FLAGSHIP-DEMO`)

- **Medicine:** `DEMO-X` — Medicine X (Synthetic), `10 mg TABLET`, `HIGH` criticality, `AMBIENT`.
- **Recipient (`DEMO-A` — Synthetic Central Community Hospital):**
  - Usable available: `20` (`DEMO-0-0`: `10` @ `2026-12-16`; `DEMO-0-1`: `10` @ `2027-06-04`)
  - Confirmed inbound: `0`
  - 90-day ADU: `5.0` units/day (`SUFFICIENT`)
  - Days of supply: `4.0` days
  - Safety stock (`10`) breach: `2026-12-09T00:00:00.000Z`
  - Projected stockout: `2026-12-10T00:00:00.000Z`
  - Delivery deadline (`60 min` buffer): `2026-12-09T23:00:00.000Z`
  - Recipient target (`7d × 5 + 10`): `45` units. Current-time deficit is `25`. Runtime need at arrival is `26` after flooring projected remaining stock to `19` units (binding contract §6).
  - Urgency tier: `HIGH`
- **Donor Candidate 1 (`DEMO-B` — Synthetic North District Hospital) — Rank #1:**
  - Batches: `DEMO-1-0` (`40` usable, `2026-12-16`), `DEMO-1-1` (`60` physical, `20` quarantined, `40` usable, `2027-06-04`)
  - Total usable: `80`; `ADU = 1.0`; `safetyStock = 30`; 7-day buffer = `7`
  - Donor surplus: `43` units
  - `feasible: true`, `transferableQuantity: 26`, FEFO allocation: `DEMO-1-0` (`26` units, `11` inclusive usable calendar days at arrival)
  - Straight-line: `3.213 km`; Simulated road: `4.5 km`; ETA: `84 min` (`2026-12-06T01:24:00.000Z`); Margin: `+5616 min` (`ON_TIME`)
  - Simulated cost (`INR`): `28100` paise (₹281.00), `1081` paise/unit (₹10.81/unit)
- **Donor Candidate 2 (`DEMO-C` — Synthetic East Care Centre) — Rank #2:**
  - Total usable: `45`; `ADU = 1.0`; `safetyStock = 25`; 7-day buffer = `7`
  - Donor surplus: `13` units
  - `feasible: true`, `transferableQuantity: 13`, FEFO allocation: `DEMO-2-0` (`13` units)
  - Straight-line: `3.976 km`; Simulated road: `5.6 km`; ETA: `88 min` (`2026-12-06T01:28:00.000Z`); Margin: `+5612 min` (`ON_TIME`)
  - Simulated cost (`INR`): `30080` paise (₹300.80), `2314` paise/unit (₹23.14/unit)

---

The flagship above is reconciled to the production service on December 9, 2026. B ETA is `30 + 20 + 14 + 20 = 84` minutes and C ETA is `30 + 20 + 18 + 20 = 88`. B cost per unit is `round(28100 / 26) = 1081` paise. Historical seed recommendation snapshots and the fixture-only scenario verifier retain their original illustrative handling inputs. They are tested as fixtures, while current operational recommendations are calculated by the runtime service. Other historical tables below remain fixture expectations.

## 3. Six Reproducible Scenarios — Expected Outputs

### Scenario 1 (`SCN-01-IMMINENT-STOCKOUT`): Imminent Stockout
- **Pair:** `DEMO-A` / `SYN-MED-02` (Ceftriaxone Sodium 1g Vial, `CRITICAL`)
- **Batches:** `B-A-M02-01` (`12` usable, `2027-01-20`), `B-A-M02-02` (`6` physical, `6` expired @ `2026-12-04`, `0` usable)
- **Inbound:** `PO-DRAFT-01` (`100` units, status `DRAFT`) is **excluded** -> `confirmedInboundQuantity = 0`
- **Expected:**
  - `usableAvailableQuantity = 12`
  - `averageDailyUsage = 8.0` (`SUFFICIENT`, 90d)
  - `daysOfSupply = 1.5`
  - `safetyStockBreachAt = "2026-12-06T00:00:00.000Z"` (immediate breach, `12 < 24`)
  - `projectedStockoutAt = "2026-12-08T00:00:00.000Z"`
  - `recipientNeedAtArrival = 68` (`7 * 8 + 24 - 12`)
  - `urgencyTier = "CRITICAL_IMMINENT"`

### Scenario 2 (`SCN-02-DONOR-SAFE-SURPLUS`): Donor With Safe Surplus
- **Donor -> Recipient:** `DEMO-D -> DEMO-A` on `SYN-MED-02`
- **Donor Batches:** `B-D-M02-01` (`110` physical, `10` reserved for `TRF-RESERVED-01` -> `100` usable @ `+60d`), `B-D-M02-02` (`80` usable @ `+240d`)
- **Expected:**
  - Total usable: `180`, `ADU = 4.0`, 7-day donor demand = `28`, `safetyStock = 40`
  - `donorSurplus = 112` (`180 - 28 - 40`)
  - `feasible = true`, `transferableQuantity = 68` (allocated FEFO from `B-D-M02-01`, leaving `112` post-transfer usable >= `40 + 28`)
  - Straight-line: `11.178 km`; Simulated road: `15.2 km`; ETA: `105 min` (`2026-12-06T01:45:00.000Z`); Margin: `+2655 min` (`ON_TIME`)
  - Simulated cost (`INR`): `47360` paise (₹473.60), `696` paise/unit

### Scenario 3 (`SCN-03-APPROACHING-EXPIRY`): Batch Approaching Expiry
- **Medicine:** `SYN-MED-03` (Azithromycin 500mg Tablet, `HIGH`), Recipient `DEMO-F` (`minRemainingShelfLifeDays = 10`, `usable = 15`, `ADU = 5.0`, `daysOfSupply = 3.0`, `need = 35`, `projectedStockoutAt = "2026-12-09T00:00:00.000Z"`)
- **Donor `DEMO-E`:**
  - `B-E-M03-01` has `90` usable units and expires on `2026-12-18`, a calendar gap of `12d`. The inclusive window contains December 6 through December 18, or `13` usable calendar days. At `DEMO-E` `ADU = 2.0`, estimated local consumption is `26` and **`potentiallyUnused = 64`**. Phase 2K corrects the earlier `24` consumed and `66` unused values, which omitted consumption on the expiry date.
  - `B-E-M03-03` (`30` quarantined) is excluded
  - `donorSurplus = 166`, `feasible = true`, `transferableQuantity = 35` from `B-E-M03-01` (`12d >= 10d`), ETA `85 min`, Margin `+4145 min`, Simulated cost `36380` paise (`1039` paise/unit)
- **Donor `DEMO-G` (Contrast Rejection):**
  - `B-G-M03-01`: `50` usable expiring `+8d` (`8 < 10`); `B-G-M03-02` (`15` quarantined) excluded
  - `donorSurplus = 23` (`50 - 7 - 20`), but `feasible = false`, `transferableQuantity = 0`, `rejectionCodes = ["INSUFFICIENT_SHELF_LIFE"]`

### Scenario 4 (`SCN-04-SAFETY-STOCK-CONSTRAINED`): Donor Stock Constrained by Safety Stock
- **Medicine:** `SYN-MED-04` (Insulin Glargine 100 IU/mL Pen, `CRITICAL`, `COLD_CHAIN`), Recipient `DEMO-A` (`usable = 10`, `ADU = 5.0`, `daysOfSupply = 2.0`, `need = 40`, `urgencyTier = "CRITICAL_IMMINENT"`)
- **Constrained Donor `DEMO-C`:** `60` physical (`15` quarantined -> `45` usable), `ADU = 2.0` (`14` over 7d), `safetyStock = 35` -> min projected `31 < 35` -> `donorSurplus = 0`, `feasible = false`, `rejectionCodes = ["INSUFFICIENT_SURPLUS_ABOVE_SAFETY_STOCK"]`
- **Boundary Donor `DEMO-H`:** `40` usable == `40` `safetyStock`, `ADU = 1.0` -> `donorSurplus = 0`, `feasible = false`, `rejectionCodes = ["INSUFFICIENT_SURPLUS_ABOVE_SAFETY_STOCK"]`
- **Valid Cold-Chain Donor `DEMO-D`:** `140` usable, `ADU = 3.0`, `safetyStock = 30` -> `donorSurplus = 89`, `feasible = true`, `transferableQuantity = 40` from `B-D-M04-01`, ETA `115 min` (`<= 240 min` cold-chain max transit), Margin `+2675 min`, Simulated cost `111100` paise (₹1,111.00, includes `20000` cold-chain surcharge), `2778` paise/unit

### Scenario 5 (`SCN-05-DEADLINE-FAILURE`): Transportation Deadline Failure
- **Medicine:** `SYN-MED-05` (Epinephrine 1mg/mL Ampoule, `CRITICAL`), Recipient `DEMO-A` (`usable = 8`, `ADU = 8.0`, `daysOfSupply = 1.0`, `projectedStockoutAt = "2026-12-07T00:00:00.000Z"`, `deliverySafetyBufferMinutes = 180`, `deliveryDeadlineAt = "2026-12-06T21:00:00.000Z"`, `need = 64`)
- **Failing Distant Donor `DEMO-I`:** `donorSurplus = 200`, straight-line `510.123 km`, road `640.0 km`, travel `1140 min` (`19 h`), total ETA `1350 min` (`2026-12-06T22:30:00.000Z`), **`deadlineMarginMinutes = -90`**, `feasibility = "LATE"`, `feasible = false`, `rejectionCodes = ["DEADLINE_MISSED"]`
- **Succeeding Nearby Donor `DEMO-B`:** `donorSurplus = 71`, road `4.5 km`, ETA `99 min` (`2026-12-06T01:39:00.000Z`), `deadlineMarginMinutes = +1161`, `feasibility = "ON_TIME"`, `feasible = true`, `transferableQuantity = 64`, Simulated cost `28100` paise (`439` paise/unit)

### Scenario 6 (`SCN-06-EMERGENCY-DEMAND-INCREASE`): Emergency Demand Increase
- **Pair:** `DEMO-F` / `SYN-MED-07` (Norepinephrine 4mg/4mL Vial, `CRITICAL`), `usable = 32`, `safetyStock = 30`, `PO-SUBMITTED-01` excluded (`confirmedInboundQuantity = 0`)
- **90-Day Consumption Pattern:** Days `-90..-8` = `4/day`; Days `-7..-1` = `16/day` (`demandSurgeRatio = 4.0x`)
- **Expected:**
  - Pre-surge baseline: `ADU = 4.0`, `daysOfSupply = 8.0`
  - Active surge: `ADU = 16.0`, `daysOfSupply = 2.0`, `safetyStockBreachAt = "2026-12-07T00:00:00.000Z"`, `projectedStockoutAt = "2026-12-08T00:00:00.000Z"`, `recipientNeedAtArrival = 110`, `urgencyTier = "CRITICAL_IMMINENT"`
  - Donor `DEMO-D`: `donorSurplus = 89`, `feasible = true`, `transferableQuantity = 89` (`B-D-M07-01`), ETA `102 min`, Margin `+2688 min`, Simulated cost `44120` paise (`496` paise/unit)
  - Isolated What-If (`+50%` shock -> `24/day`): `daysOfSupply = 1.33`, `whatIfRecipientNeed = 166`, operational inventory unchanged (`32` physical)
