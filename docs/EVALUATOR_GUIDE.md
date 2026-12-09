# Evaluator guide

## Demo access

[Open MediBridge](https://medibridge-theta-eight.vercel.app). Obtain the private demo password from the project owner through the event's private access channel. Public source contains account names only.

| Account | Seeded scope | Suggested use |
| --- | --- | --- |
| `auditor@demo.medibridge.invalid` | Facility A | Read-only inspection |
| `inventory_officer@demo.medibridge.invalid` | Facility A | Shortage review, transfer request and recipient receipt |
| `facility_manager@demo.medibridge.invalid` | Facility B | Independent donor approval |
| `logistics_coordinator@demo.medibridge.invalid` | Facility B | Dispatch and transit coordination |
| `procurement_officer@demo.medibridge.invalid` | Facility A | Procurement proposals |
| `platform_admin@demo.medibridge.invalid` | Global | Owner-supervised demonstration |

The current production shared password is privileged and stays private. Dedicated evaluator access remains an owner decision. A read-only auditor session covers inspection. Scoped advisory explanations are available to authorized auditors. Simulation execution and operational workflow actions require their respective write permissions. For a fresh local demonstration, the seed uses the private password you supply.

## Five-minute inspection

| Step | Screen | Inspect |
| --- | --- | --- |
| 1 | `/dashboard` and `/intelligence/stockouts` | Facility/medicine context, usable stock, demand quality, separate stockout and safety breach |
| 2 | `/intelligence/expiry` | Expiry date, inclusive usable days, FEFO, estimated potentially unused units |
| 3 | `/redistribution` | Medicine X at A, feasible donor comparison, quantity, shelf life, ETA and simulated cost |
| 4 | Recommendation detail | Generate explanation, inspect provider/model/fallback metadata and advisory notice |
| 5 | `/procurement` | Supplier compatibility, lead time, net need, MOQ and pack constraints |
| 6 | `/simulator` | Demand-surge before/after comparison, simulation provenance and isolated persistence |

Use `/logistics/map` for route provenance and its accessible list alternative. `/intelligence/emergency` shows urgency tiers and score factors. `/inventory` exposes scoped positions and ledger history.

## Expected flagship results

The fresh seed fixes `scenarioAsOf` at `2026-12-06T00:00:00.000Z`. Select Facility `DEMO-A` and medicine `DEMO-X`.

- 20 usable units, estimated usage 5/day, 4 days of supply and December 10 projected stockout.
- A 45-unit target with 19 projected units at arrival produces a 26-unit need.
- B offers 26 units with 84 minutes total ETA and simulated ₹281.00 total / ₹10.81 per unit.
- C offers 13 units with 88 minutes total ETA.
- The December 16 batch has 11 inclusive usable calendar days at December 6 local arrival.

Operational history in the shared hosted demo can alter recommendations. Historical fixture cases use their own explicit inputs. [Detailed expected outputs](../tests/fixtures/EXPECTED_OUTPUTS.md)

## Controlled end-to-end workflow

Use a fresh isolated local dataset for inventory-changing demonstrations. The shared production dataset requires an owner-supervised operational session.

1. Sign in as the inventory officer at A and generate a recommendation for Medicine X.
2. Compare B/C eligibility, policy warnings, donor safety, expiry and route/cost provenance.
3. Create and submit a feasible transfer proposal.
4. Sign in as the different facility manager at B. Approve to atomically reserve stock.
5. Sign in as logistics coordinator at B. Dispatch the reserved shipment and mark transit.
6. Sign in as the inventory officer at A. Attest verification, provide a delivery reference and record good/damaged quantities.
7. Inspect partial receipt or completion, ledger entries and the audit timeline. Missing units use the explicit exception workflow.
8. For procurement, create/submit as procurement officer and approve as a different authorized actor. Receive only outstanding quantities into eligible batch identities.

## AI and safety inspection

Generate an explanation using an authorized recommendation. A successful configured Gemini result identifies `provider: GEMINI_API`, `modelId: gemini-3.1-flash-lite`, `fallbackUsed: false` and `fallbackReason: null`. Inspect numbers against the structured recommendation. Monetary `*Minor` fields contain paise. The narration must preserve units, synthetic/estimated provenance and human-approval requirements.

Hosted release verification for application commit `0aefd2f717029a8cd5c66f67aa6799ffe57ec6a0` passed three distinct fresh generations using `gemini-3.1-flash-lite`. Each returned `provider: GEMINI_API`, `cached: false`, `fallbackUsed: false`, `fallbackReason: null`, valid authoritative citations and zero safety violations. Full application response times were 12.193, 12.501 and 14.559 seconds. Quantities and paise amounts matched the authoritative recommendation. An auditor refreshed the verified explanation through the UI and saw grounded-AI provenance.

The same application release passed 824 tests across 92 files with zero failures/skips, all 42 Playwright/axe viewport checks across 21 routes and interactive keyboard checks. GitHub Actions passed, and native Git integration deployed production `dpl_HmoKoyec94da9eTntdNqsEFeS9Hz`. Hosted health, authentication, scope protection and all five capability screens passed at desktop/mobile widths. Operational inventory and production credentials/configuration were preserved. [Successful release CI](https://github.com/dharaksh2807-svg/medicbridge/actions/runs/48236460777) · [Verified production deployment](https://vercel.com/dharaksh2807-svgs-projects/medibridge/HmoKoyec94da9eTntdNqsEFeS9Hz)

Unconfigured, failed or safety-rejected providers continue to use deterministic fallback with explicit metadata. Quota, latency and network failures remain possible. Earlier hosted timeout/citation failures and local recovery diagnostics remain historical evidence. Two pre-release GET timeouts recovered on targeted retries, with no matching 5xx requests observed and an unconfirmed original transport cause. Automated accessibility checks do not establish comprehensive assistive-technology conformance. [Historical local evidence and limitations](FINAL_EXCELLENCE.md) · [First-submission evidence](SUBMISSION_VERIFICATION.md)

Evaluator access remains an owner-managed auditor session or private event-channel handoff. The shared privileged password stays private. The final Hack2Skill submission attempt has not been used.
