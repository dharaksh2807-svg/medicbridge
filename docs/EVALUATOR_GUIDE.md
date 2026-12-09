# Evaluator guide

## Demo access

### Option A: Public read-only evaluator walkthrough (active on hosted demo)

Public read-only evaluator entry is provisioned and enabled (`EVALUATOR_DEMO_ENABLED=true`) in hosted production (see [Evaluator provisioning](security/EVALUATOR_PROVISIONING.md)). Evaluators can open [MediBridge](https://medibridge-theta-eight.vercel.app) and click **Enter read-only synthetic demo** on `/` without entering credentials:

- Enters `/evaluator` using the dedicated `evaluator@demo.medibridge.invalid` identity (`AUDITOR` role only, restricted to `EVALUATOR_FACILITY_IDS`, scoped to active `DEMO-*` facilities such as `DEMO-A`, `DEMO-B`, and `DEMO-C`).
- `/evaluator/simulator` runs the stateless before/after simulation engine over an isolated in-memory fixture (`100` units at `5`/day vs `10`/day) without writing operational data.
- Unauthorized mutation endpoints return HTTP `403`, write/refresh affordances are withheld in evaluator UI, cross-facility donor raw batch IDs remain redacted (`"Cross-facility batch IDs redacted"`), and explanation requests either read matching verified cache entries or return an explicit deterministic preview (`provider: DETERMINISTIC_TEMPLATE`) without Gemini calls or persistent writes.
- Disabling `EVALUATOR_DEMO_ENABLED` removes homepage entry and revokes active evaluator sessions server-side on the next request.

### Option B: Private operator and privileged walkthrough accounts

Obtain the private demo password from the project owner through the event's private access channel for multi-role operational writes or live Gemini testing. Public source contains account names only.

| Account | Seeded scope | Suggested use |
| --- | --- | --- |
| `auditor@demo.medibridge.invalid` | Facility A | Read-only inspection |
| `inventory_officer@demo.medibridge.invalid` | Facility A | Shortage review, transfer request and recipient receipt |
| `facility_manager@demo.medibridge.invalid` | Facility B | Independent donor approval |
| `logistics_coordinator@demo.medibridge.invalid` | Facility B | Dispatch and transit coordination |
| `procurement_officer@demo.medibridge.invalid` | Facility A | Procurement proposals |
| `platform_admin@demo.medibridge.invalid` | Global | Owner-supervised demonstration |

The current production shared password stays privileged and private. Public read-only evaluator entry covers anonymous inspection across the synthetic `DEMO-A`, `DEMO-B`, and `DEMO-C` facilities. Scoped advisory Gemini generations and operational workflow actions require their respective private authorized accounts and permissions. For a fresh local demonstration, the seed uses the private password you supply.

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

**Hosted acceptance (current release):** Public read-only evaluator entry is active on `https://medibridge-theta-eight.vercel.app` (`dpl_JCrAceEzXTBs1k24DRfAGb3Hp87N`, CI [run `48258312478`](https://github.com/dharaksh2807-svg/medicbridge/actions/runs/48258312478)). Hosted checks verified anonymous entry (`Enter read-only synthetic demo` -> `/evaluator`), all five capabilities, `/evaluator/simulator`, `"Cross-facility batch IDs redacted"` enforcement, `403` denial on writes/out-of-scope requests, deterministic non-persistent evaluator preview (`0` DB writes), zero leaked credentials, and two fresh hosted `gemini-3.1-flash-lite` generations for authorized accounts (`platform_admin` `19.310s` with 6 cited fact keys; `inventory_officer` `17.054s` with 5 cited fact keys; `cached: false`, `fallbackUsed: false`, `safetyViolations: []`), with all operational inventory/ledger/transfer/PO counts unchanged.

**Local consolidated acceptance (reused baseline):** On this consolidated codebase, isolated local PostgreSQL acceptance passed **103 test files / 872 tests** (`0` failures/skips; **82.06% statements, 73.58% branches, 75.71% functions, 83.61% lines**), plus **69/69** authenticated admin and **28/28** anonymous evaluator Playwright/axe viewport checks across `1440`, `1024`, and `390` px (`0` violations, `0` horizontal overflow), offline schematic `/logistics/map` fallback, and evaluator mutation-denial/non-persistence checks (`MEDIBRIDGE_AI_EXPLANATIONS_ENABLED=false` except mocked-provider integration assertions).

**Prior baseline hosted evidence:** Baseline release `0aefd2f717029a8cd5c66f67aa6799ffe57ec6a0` earlier passed three distinct hosted `gemini-3.1-flash-lite` generations (12.193, 12.501, and 14.559s) under `dpl_HmoKoyec94da9eTntdNqsEFeS9Hz` ([CI `48236460777`](https://github.com/dharaksh2807-svg/medicbridge/actions/runs/48236460777)).

Unconfigured, failed or safety-rejected providers continue to use deterministic fallback with explicit metadata. Quota, latency and network failures remain possible. Earlier hosted timeout/citation failures and local recovery diagnostics remain historical evidence. Two pre-release GET timeouts recovered on targeted retries, with no matching 5xx requests observed and an unconfirmed original transport cause. Automated accessibility checks do not establish comprehensive assistive-technology conformance. [Final evaluator security report](security/FINAL_EVALUATOR_SECURITY_REPORT.md) · [Evaluator provisioning procedure](security/EVALUATOR_PROVISIONING.md) · [Historical local evidence and limitations](FINAL_EXCELLENCE.md) · [First-submission evidence](SUBMISSION_VERIFICATION.md)

Evaluator access stays strictly controlled: either public read-only evaluator entry (`AUDITOR`-only scope over active synthetic `DEMO-A`, `DEMO-B`, and `DEMO-C` facilities) or an owner-managed private event-channel handoff. The shared privileged password stays private. The final Hack2Skill submission attempt has not been used.
