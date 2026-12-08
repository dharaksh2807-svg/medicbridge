# MediBridge — Deterministic Demonstration Scenario

> Phase 0D: `IMPLEMENTATION_CONTRACT.md` is binding where earlier draft text conflicts. Phase 0C.3 verification was skipped by owner choice; see `PHASE_1_READINESS.md`.

## 1. Purpose

Demonstrate prevention of a projected medicine stockout through batch-aware donor comparison, logistics evaluation and human-approved transfer. All names, coordinates, quantities, rates and events below are synthetic.

## 2. Facilities

Use three fictional facilities in one synthetic metro region. Coordinates are illustrative and must be labelled simulated.

| Facility                                | Role in scenario  | Example coordinates |
| --------------------------------------- | ----------------- | ------------------- |
| Facility A — Central Community Hospital | Recipient         | 23.2599, 77.4126    |
| Facility B — North District Hospital    | Potential donor   | 23.2800, 77.3900    |
| Facility C — East Care Centre           | Alternative donor | 23.2500, 77.4500    |

Do not imply these are actual facility locations.

## 3. Medicine X scenario

Medicine X is a synthetic catalogue item. Use consistent unit, strength and dosage form across all facilities.

Initial inventory (illustrative):

- Facility A: 20 usable units.
- Facility B: 100 physical units across batches; 20 reserved/blocked as configured; donor safety stock 30.
- Facility C: 45 usable units; donor safety stock 25.

Facility A synthetic consumption:

- Recent average: 5 units/day.
- Demand spike: optional scenario, not baseline.
- Confirmed inbound: none.

Baseline expected result:

- Facility A has approximately 4 days of supply before stockout, subject to the projection convention and current usable balance.
- Facility B can offer no more than its eligible surplus above safety stock and existing reservations.
- Facility C may offer a smaller alternative.
- Exact transferable quantity must be calculated from seeded batches and policy, not hardcoded in the UI.

## 4. Batch/expiry data

Create at least two batches per facility:

- one long-dated eligible batch;
- one near-expiry batch;
- optionally one quarantined or expired batch excluded from transfer.

Use dates relative to a fixed scenario clock so tests are reproducible. Store `scenarioAsOf` in fixture rather than relying on machine current date.

## 5. Synthetic logistics profiles

Configure:

- simulated road distance and duration for B → A and C → A;
- preparation, loading, handling and receiving times;
- synthetic fixed vehicle fee and per-km rate;
- optional cold-chain surcharge and compatibility.

Every result must display `SIMULATED`. Do not use illustrative rates as real market quotes.

## 6. Expected user journey

1. Sign in as the inventory officer scoped to A. The seeded facility manager belongs to B and can independently approve the donor movement.
2. Dashboard shows a shortage alert for Medicine X.
3. Open stockout detail and inspect consumption history, projected inventory and data quality.
4. Open redistribution recommendation.
5. Compare B and C:
   - eligible batch quantity;
   - residual donor stock after transfer;
   - expiry at expected arrival;
   - road distance and route source;
   - ETA and deadline margin;
   - estimated cost and currency;
   - feasible/rejected reason codes.
6. Select feasible candidate and submit transfer proposal.
7. Sign in as an authorised approver who is not the requester.
8. Approve; reservation is created.
9. Logistics coordinator dispatches approved quantity.
10. Recipient records partial or full receipt.
11. Recipient physical inventory increases only by accepted received quantity.
12. Stockout projection recalculates and audit timeline shows all actions.
13. Run a what-if demand increase scenario; verify operational inventory remains unchanged.

## 7. Additional scenarios

- **Expiry prevention:** a donor batch is at risk of unused expiry; FEFO recommends earliest eligible batch, but only if recipient shelf-life threshold is met.
- **Late donor:** nearest/cheapest donor cannot meet deadline and is rejected or clearly ranked infeasible.
- **Safety-stock protection:** donor has apparent stock but no transferable surplus after reservations and safety stock.
- **Provider outage:** routing adapter fails; simulated route fallback is labelled and confidence reduced.
- **Demand surge:** recipient demand increases; stockout date moves earlier and urgency changes.
- **Procurement:** no feasible donor exists; procurement recommendation uses lead time and confirmed inbound supply.

## 8. Demo integrity

- Freeze scenario clock and seed data.
- Provision a fresh isolated demo database for a clean seed. Repeat seeding preserves existing history and passwords.
- Keep expected outputs in automated tests.
- Clearly label synthetic, simulated and estimated information.
- Do not claim real-time hospital integration, validated clinical predictions or live transport quotes.

## 9. Approved deterministic clock and accounting rules

The demo uses a fixed ISO `scenarioAsOf` from seed configuration, injected into every expiry, forecast, reservation-expiry, ETA/deadline and simulation calculation. Never rely on wall-clock `new Date()` in deterministic domain decisions. Expiry is evaluated using each facility's local calendar date. A fresh seed with the same scenario clock produces the same initial outputs.

Demo currency is INR; all synthetic transport and supplier rates are labelled SIMULATED and stored in integer minor units. Transfer approval reserves donor batches atomically; dispatch consumes reserved allocations; receipt separates good and damaged quantities; missing units are closed through an explicit exception/discrepancy action. No simulated operation mutates production or patient data.

## 10. Reconciled flagship runtime

At the fixed seed clock, the recipient target is 45 units. At the expected arrival the projected usable quantity is floored to 19, so need is 26. Donor B supplies 26 with an 84-minute ETA and a simulated cost of ₹281.00, or ₹10.81 per unit. Donor C can supply 13 with an 88-minute ETA. Both ETAs include preparation, handling, travel and receipt. Expiry on December 16 gives 11 usable calendar days at the December 6 local arrival. See the runtime flagship regression in `tests/integration/redistribution.test.ts` and the binding contract sections 6 and 14.
