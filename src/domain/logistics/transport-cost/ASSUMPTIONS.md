# Transportation Cost Intelligence — Assumptions & Design Boundaries

This document records every deterministic formula, monetary rounding rule, synthetic pricing boundary, validation check, and data-quality rule in `src/domain/logistics/transport-cost/`. It aligns with `docs/ALGORITHMS.md` (§9, §12 #7 & #9), `docs/API_CONTRACTS.md` (`CostEstimateDTO`), `docs/IMPLEMENTATION_CONTRACT.md` (§6, §7), `prisma/schema.prisma` (`TransportPricingProfile`), and `scripts/seed/catalog.ts`.

## 1. Synthetic Pricing Policy (No Real-World Market Prices)

1. **No Hardcoded Market Prices**: This module never hardcodes or claims real-world transport or carrier market prices.
2. **Explicit Synthetic Labelling**: All built-in vehicle profiles in `SYNTHETIC_TRANSPORT_PRICING_PROFILES` (`config.ts`) are explicitly labelled with:
   - `isSynthetic: true`
   - `source: "CONFIGURED_SIMULATION"`
   - Display names containing `"Synthetic ... (Simulated)"`
   - Demo currency `INR` in integer minor units (paise), aligned with `scripts/seed/catalog.ts`.
3. **Provenance Propagation**: Whenever synthetic pricing is used, the evaluation emits `SYNTHETIC_PRICING_CONFIGURATION_USED`, sets `isSyntheticPricing: true`, and caps `dto.source` at `"CONFIGURED_SIMULATION"` (never `"QUOTE"`).

## 2. Monetary Arithmetic & Precision (`money.ts`)

1. **Integer Minor Units**: All monetary rates, surcharges, additional charges, actual costs, and totals are represented as safe integers in minor units (e.g., paise for `INR`, cents for `USD`/`EUR`, yen for `JPY`). Non-integer minor-unit inputs are rejected with `NON_INTEGER_MINOR_UNIT`.
2. **Rounding Policy**: Rounding occurs only at currency minor-unit boundaries (`distanceCostMinor`, `costPerUnitMinor`) using deterministic half-away-from-zero (`roundToMinorUnit`) with a `1e-9` epsilon guard against IEEE-754 floating-point artefacts.
3. **Currency Consistency**: Every currency field must be a 3-letter uppercase ISO-4217 code (`^[A-Z]{3}$`). Request currency, pricing profile currency, and every `additionalCharges[i].currency` must match identically; any mismatch triggers `CURRENCY_MISMATCH` and blocks total cost computation (`totalEstimatedCostMinor = null`).

## 3. Cost Calculation Formulas (`components.ts`, `engine.ts`)

1. **Distance-Based Cost**:
   - `distanceCostMinor = roundToMinorUnit(roadDistanceKm * ratePerKmMinor)`
   - Also retains `exactAmountMinor` (rounded to 4 decimals) for audit transparency.
2. **Fixed Trip Charges**:
   - Combines `fixedVehicleMinor` + `handlingCostMinor` as `subtotalMinor`.
   - Computes `tripsRequired = deliveredQuantity === 0 ? 1 : ceil(deliveredQuantity / maxUnitsPerTrip)`.
   - When `deliveredQuantity > maxUnitsPerTrip`, emits `CAPPED_BY_VEHICLE_CAPACITY` and sets `effectiveUnitsPerTrip = maxUnitsPerTrip` (per `IMPLEMENTATION_CONTRACT.md` §6).
3. **Special Handling**:
   - Applied strictly when `requiresSpecialHandling === true`.
   - When not required, `amountMinor = 0` and `applied = false` (emitting `SPECIAL_HANDLING_NOT_REQUIRED_ZEROED` if the profile has a non-zero special handling rate).
   - When required and rate is missing, emits `MISSING_SPECIAL_HANDLING_RATE` (blocking error).
4. **Cold-Chain Cost**:
   - Derived server-side from `requiresColdChain === true` OR `storageRequirement` in `{ REFRIGERATED_2_8C, FROZEN_MINUS_20C, ULTRA_COLD_MINUS_70C }` (emitting `COLD_CHAIN_SURCHARGE_DERIVED_FROM_STORAGE` when derived from storage requirement).
   - When not required, `amountMinor = 0` and `applied = false` (emitting `COLD_CHAIN_NOT_REQUIRED_SURCHARGE_ZEROED` if the profile has a non-zero cold-chain rate, and `COLD_CHAIN_VEHICLE_USED_FOR_AMBIENT` if a refrigerated vehicle is selected for ambient cargo).
5. **Additional Charges**:
   - Sum of validated, currency-consistent itemized charges (`TOLL`, `ESCORT`, `WAITING`, `PERMIT`, `INSURANCE`, `OTHER`).
6. **Total Estimated Transportation Cost**:
   - `totalEstimatedCostMinor = fixedVehicleMinor + distanceCostMinor + handlingCostMinor + specialHandlingMinor + coldChainCostMinor + additionalChargesTotalMinor`
   - **Incomplete/Invalid Guard (`ALGORITHMS.md` §9)**: If transport is ineligible, any blocking validation error occurs, or any required input/rate/currency is missing, `totalEstimatedCostMinor` is strictly `null` — never silently `0`.
7. **Cost Per Unit**:
   - `costPerUnitMinor = roundToMinorUnit(totalEstimatedCostMinor / effectiveQuantity)`
   - Per `ALGORITHMS.md` §12 #7, strictly `null` when `deliveredQuantity <= 0`, missing, or `totalEstimatedCostMinor === null`. Never produces `Infinity` or `NaN`.
   - When `config.capUnitCostQuantityAtVehicleCapacity` is `true` (default) and `deliveredQuantity > maxUnitsPerTrip`, unit cost is computed against `effectiveUnitsPerTrip` (single-trip capacity) so single-trip cost is not understated across unpriced extra trips.

## 4. Hard Transport Eligibility Gates (`validation.ts`)

A shipment option is marked `eligible: false` (`eligibilityStatus: "INELIGIBLE"`, `totalEstimatedCostMinor: null`, `dataQuality.level: "INVALID"`) when any hard constraint fails:
- `INELIGIBLE_TRANSPORT_PROFILE`: Pricing profile has `isEligible === false`.
- `INELIGIBLE_ROUTE_UNAVAILABLE`: Upstream routing signals `routeFeasible === false`.
- `INELIGIBLE_COLD_CHAIN_UNSUPPORTED`: Cold-chain is required but `profile.supportsColdChain === false`.
- `INELIGIBLE_COLD_CHAIN_TRANSIT_EXCEEDED`: Cold-chain is required and `estimatedTransitMinutes > profile.maxColdChainTransitMinutes`.
- `INELIGIBLE_COLD_CHAIN_LIMIT_UNSPECIFIED`: Cold-chain is required, `config.requireColdChainTransitLimit === true` (default), and `profile.maxColdChainTransitMinutes === null`.

## 5. Estimated vs. Actual Cost Comparison (`variance.ts`)

- Compares `actualCost.totalCostMinor` against `totalEstimatedCostMinor`:
  - `varianceMinor = actualTotalMinor - estimatedTotalMinor` (`> 0` = `OVER_BUDGET`, `< 0` = `UNDER_BUDGET`, `0` = `ON_BUDGET`).
  - `variancePercent = (varianceMinor / estimatedTotalMinor) * 100` (or `null` if `estimatedTotalMinor === 0` with non-zero actual).
  - `withinTolerance = |varianceMinor| <= varianceToleranceMinor || |variancePercent| <= varianceTolerancePercent` (defaults: `1000` minor units or `5%`).
- Currency mismatch (`ACTUAL_COST_CURRENCY_MISMATCH`), negative actuals (`ACTUAL_COST_NEGATIVE_VALUE`), or unavailable estimate (`ACTUAL_COST_UNAVAILABLE`) mark comparison `comparable: false` and `direction: "UNCOMPARABLE"` without corrupting the forward estimate.
- Supports optional itemized component variances and unit-cost variance (`actualCostPerUnitMinor - estimatedUnitCostMinor`).

## 6. Cost-Data Quality Indicator (`data-quality.ts`)

- **`INVALID` (`score = 0.00`, `dtoSource = "INCOMPLETE"`)**: Ineligible transport or non-missing validation errors (negative values, currency mismatch, malformed numbers, unknown vehicle type).
- **`INCOMPLETE` (`score = 0.10–0.40`, `dtoSource = "INCOMPLETE"`)**: No structural/eligibility errors, but required inputs or rates are missing (`totalEstimatedCostMinor === null`).
- **Complete estimates (`totalEstimatedCostMinor !== null`)**:
  - Base score: `1.00` (`VERIFIED_QUOTE`), `0.80` (`HYBRID`), `0.70` (`CONFIGURED_SIMULATION` / synthetic).
  - Deductions: `-0.15` for estimated/unknown road distance, `-0.15` when unit cost cannot be computed (zero/missing quantity), `-0.05` when `CAPPED_BY_VEHICLE_CAPACITY`, `-0.05` for non-verified manual rate overrides.
  - Levels: `HIGH` (`>= 0.85`), `MEDIUM` (`0.55–0.84`), `LOW` (`< 0.55`).
  - `dtoSource`: `"QUOTE"` only for unoverridden verified quotes with verified distance; `"CONFIGURED_SIMULATION"` for synthetic or hybrid estimates.
