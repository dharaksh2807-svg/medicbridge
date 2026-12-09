# MediBridge

[![Verify MediBridge](https://github.com/dharaksh2807-svg/medicbridge/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/dharaksh2807-svg/medicbridge/actions/workflows/ci.yml)

### Essential-medicine supply intelligence

**The Last-Mile Healthcare Crisis: Preventing Essential Medicine Stockouts Before They Happen**

Hackathon vertical — **Healthcare operations and essential-medicine supply intelligence**.

**[Open the live demo](https://medibridge-theta-eight.vercel.app)** · [Evaluator walkthrough](docs/EVALUATOR_GUIDE.md) · [Verification evidence](docs/SUBMISSION_VERIFICATION.md) · [Security](SECURITY.md)

MediBridge helps healthcare supply teams see a shortage before shelves empty, identify medicine at risk of unused expiry, and compare safe replenishment options across facilities. It combines deterministic demand and inventory engines with controlled redistribution, procurement planning and optional Gemini explanations.

> Synthetic demonstration data throughout. Forecasts and ETAs are estimates. Transport costs are simulated INR values. Authorized people approve operational actions.

## Evaluate in five minutes

1. Open `/` and select **Enter read-only synthetic demo** when enabled on a provisioned demo deployment (navigates to `/evaluator` with read-only `AUDITOR` scope over `DEMO-A`, `DEMO-B`, and `DEMO-C`, zero browser-exposed credentials, and server-side denial on writes), or sign in at `/login` using privileged operator credentials supplied privately by the owner.
2. Inspect **Stockout Intelligence** (`/intelligence/stockouts`) for Medicine X (`DEMO-X`) at Facility A (`DEMO-A`). Review usable stock, consumption, the stockout date and data quality.
3. Open **Redistribution** (`/redistribution`) and compare Facilities B and C. Inspect eligible quantities, donor protection, expiry, ETA and simulated cost (note that cross-facility donor raw batch IDs remain redacted outside an operator's assigned facility scope).
4. Inspect **Decision Explanation** provenance on `/redistribution`: authorized operators trigger verified Gemini generation (`provider=GEMINI_API`), whereas read-only public evaluator sessions read matching cached entries or receive an explicit deterministic preview without LLM calls or persistent writes.
5. Review **Expiry Intelligence** (`/intelligence/expiry`), **Procurement** (`/procurement`), **Logistics Map** (`/logistics/map`), and run an isolated in-memory demand-surge scenario in **Evaluator Simulator** (`/evaluator/simulator`, or `/simulator` for authorized operators).

> **Hosted activation & verification status:** Public read-only evaluator entry is active on [the live demo](https://medibridge-theta-eight.vercel.app) for accepted application commit **`8f149d6f1d0fd9afe2ee28e73912648c1e850ed6`**, served by deployment [`dpl_4QbkYYuctCPremRGLupwsvmw7mab`](https://vercel.com/dharaksh2807-svgs-projects/medibridge/4QbkYYuctCPremRGLupwsvmw7mab) (rollback preserved at `dpl_582YsBcqEkYk8uNHPABqTrJWDb8v`) and verified by GitHub Actions [CI run `48298201304`](https://github.com/dharaksh2807-svg/medicbridge/actions/runs/48298201304) (`success`). Live hosted checks on this deployment verified `/api/health/ready` (`200`), anonymous one-click evaluator entry (`AUDITOR` role scoped to `DEMO-A`, `DEMO-B`, and `DEMO-C`), the `/evaluator` walkthrough, all five capabilities, stateless `/evaluator/simulator`, `"Cross-facility batch IDs redacted"` enforcement, HTTP `403` write denial (`403`/`404` out-of-scope blocking), deterministic non-persistent evaluator fallback (`provider=DETERMINISTIC_TEMPLATE`, `0` DB writes), and unchanged operational KPI counts. Fresh hosted Gemini `gemini-3.1-flash-lite` generation for authorized users (`platform_admin` 6 cited fact keys in `19.310s`, `inventory_officer` 5 cited fact keys in `17.054s`, `cached: false`, `fallbackUsed: false`, `safetyViolations: []`) was verified on earlier releases ([`dpl_JCrAceEzXTBs1k24DRfAGb3Hp87N`](https://vercel.com/dharaksh2807-svgs-projects/medibridge/JCrAceEzXTBs1k24DRfAGb3Hp87N) / [CI `48258312478`](https://github.com/dharaksh2807-svg/medicbridge/actions/runs/48258312478) and baseline [`48236460777`](https://github.com/dharaksh2807-svg/medicbridge/actions/runs/48236460777)), and was **not reverified** on accepted application commit `8f149d6f1d0fd9afe2ee28e73912648c1e850ed6`.

## Five core capabilities

| Capability | What the evaluator can inspect | Operational result |
| --- | --- | --- |
| **Predictive stockout intelligence** | Consumption history, rolling-average/exponential-smoothing forecasts, FEFO daily depletion, confirmed inbound and separate safety-stock breach/stockout dates | Earlier, explainable shortage warnings |
| **Medicine expiry intelligence** | Batch eligibility, inclusive facility-local expiry, FEFO order and estimated potentially unused units | Visibility into stock that could be redistributed before expiry |
| **Smart redistribution** | Hard eligibility checks, donor safety horizon, recipient need at arrival, route provenance, ETA, capacity and cost comparison | A human-approved, ledger-backed transfer |
| **Procurement planning** | Lead-time demand, safety stock, confirmed supply, supplier compatibility, pack size and MOQ | A scoped purchase proposal with independent approval and controlled receipt |
| **AI decision intelligence** | Server-constructed facts, optional Gemini narration, verification, scope redaction and deterministic fallback | Readable advisory explanations tied to authoritative results |

Emergency triage, the logistics map, inventory ledger and simulator connect these workflows. The map includes a list alternative. Status text accompanies color indicators.

## Reproducible flagship

A fresh isolated seed uses the fixed clock `2026-12-06T00:00:00.000Z`.

| Result | Expected output |
| --- | --- |
| Recipient | Facility A, Medicine X (`DEMO-X`) |
| Usable stock / estimated usage | 20 units / 5 units per day |
| Days of supply / projected stockout | 4 days / December 10, 2026 |
| Target / stock projected at arrival | 45 units / 19 units |
| Need at arrival | **26 units** |
| Donor B | **26 units, 84-minute ETA, ₹281.00 simulated total, ₹10.81/unit** |
| Donor C | 13 units, 88-minute ETA |
| December 16 batch expiry | 11 inclusive usable calendar days at December 6 local arrival |

B's ETA includes 30 minutes preparation, 20 handling, 14 travel and 20 receiving. The cost is stored as `28100` paise. Cost per unit is rounded to `1081` paise. Hosted operational history can change these outputs. [Scenario](docs/DEMO_SCENARIO.md) · [Expected outputs](tests/fixtures/EXPECTED_OUTPUTS.md)

## How a decision becomes an operation

```mermaid
flowchart LR
    A[Scoped stock and consumption] --> B[Forecast shortage and expiry]
    B --> C[Check donor eligibility]
    C --> D[Compare quantity, ETA and cost]
    D --> E[Human proposal and independent approval]
    E --> F[Atomic stock reservation]
    F --> G[Dispatch and verified receipt]
    G --> H[Ledger, audit and refreshed intelligence]
    D --> I[Advisory AI explanation]
    B --> J[Procurement planning]
```

Approval atomically enters `RESERVED`. Dispatch consumes stored reservations. Receipt accounts separately for good, damaged and missing quantities. Idempotent retries preserve inventory. [Binding lifecycle and accounting](docs/IMPLEMENTATION_CONTRACT.md)

### Roles and facility scope

| Canonical role | Demonstration responsibility |
| --- | --- |
| `PLATFORM_ADMIN` | Global configuration, scoped oversight and authorized operations |
| `FACILITY_MANAGER` | Assigned-facility oversight and independent donor approval |
| `INVENTORY_OFFICER` | Assigned-facility inventory, transfer requests and receipts |
| `LOGISTICS_COORDINATOR` | Authorized dispatch, transit and receipt coordination |
| `PROCUREMENT_OFFICER` | Replenishment proposals and purchase-order submission |
| `AUDITOR` | Read-only inspection within authorized scope |

The seed places the inventory officer at A, the facility manager and logistics coordinator at B, and the other scoped roles at A. Roles combine with active facility memberships. Each protected request reloads authorization server-side. The requester cannot approve their own transfer or purchase order. [Permissions and access](docs/EVALUATOR_GUIDE.md)

## Architecture

```mermaid
flowchart TB
    U[Authorized browser] --> W[Next.js App Router UI]
    W --> API[Authenticated API endpoints]
    API --> S[Application services and scope checks]
    S --> D[Pure deterministic domain engines]
    S --> P[Prisma transactions and row locks]
    P --> DB[(PostgreSQL on Neon)]
    DB --- L[Append-only ledger and audit]
    S --> R[Optional OSRM-compatible adapter]
    R --> RF[Deterministic simulated fallback]
    S --> F[Redacted structured fact bundle]
    F --> G[Optional Gemini narrator]
    G --> V[Schema, numeric, currency and safety verification]
    V --> T[Verified explanation or deterministic template]
```

One modular monolith owns the UI, APIs and services. PostgreSQL is authoritative. Domain functions accept explicit inputs and an injected clock. AI explains structured results, while deterministic engines calculate quantities and eligibility. Optional provider failures use labelled fallbacks.

| Layer | Stack |
| --- | --- |
| Application | Next.js 16.5 App Router, React 19.3, TypeScript 6 |
| Persistence | PostgreSQL, Neon, Prisma 7 and `pg` adapter |
| Authentication | Auth.js / NextAuth 4 credentials and eight-hour JWT sessions |
| Interface | Tailwind CSS 4, shadcn/ui, Recharts, Leaflet map |
| Providers | OSRM-compatible routing adapter, Gemini REST API |
| Verification / hosting | Vitest with V8 coverage, ESLint, Vercel |

### Decision algorithms

- **Availability** subtracts reserved, quarantined and expired buckets from physical stock. Blocked buckets are disjoint. In-transit supply stays separate from on-hand.
- **Demand** uses observed consumption with explicit missing-data quality. Rolling mean and configurable exponential smoothing feed deterministic daily FEFO projections.
- **Stockout** is the first projected depleted day. Safety-stock breach has a separate timestamp. Only eligible confirmed inbound enters projected supply.
- **Expiry** includes the facility-local expiry date. FEFO sorts by expiry, received date and stable ID. Potential unused quantity subtracts estimated consumption before expiry.
- **Redistribution** rejects unsuitable candidates before ranking. Donor review-horizon safety, recipient need at arrival, shelf life, cold chain and vehicle capacity constrain quantity. Emergency urgency tier precedes the weighted tie-break score.
- **Procurement** computes net need at receipt, applies compatible supplier lead time, and rounds positive need to MOQ/pack rules. Costs use integer minor units.
- **Simulation** evaluates a copied authorized snapshot and persists a hypothetical run. Operational balances and ledger history stay isolated.

[Algorithms](docs/ALGORITHMS.md) · [Architecture](docs/ARCHITECTURE.md) · [Schema](docs/DATABASE_SCHEMA.md) · [API contracts](docs/API_CONTRACTS.md) · [Operational API addenda](docs/API_OPERATIONS.md)

## Run locally

### Prerequisites

Use Node.js 22.12+ on the 22.x line, or Node.js 24, npm and PostgreSQL. The submission was verified with Node 24.18.0 and a fresh loopback-only PostgreSQL 16.16 instance.

```sh
npm ci
cp .env.example .env
npm run db:generate
```

Configure the ignored `.env` using [.env.example](.env.example).

| Variable | Required configuration |
| --- | --- |
| `DATABASE_URL` | Runtime PostgreSQL URL. Hosted Neon uses the TLS-enabled pooled endpoint |
| `DIRECT_URL` | Matching direct connection for controlled migrations |
| `AUTH_SECRET` | Unique cryptographically random secret of at least 32 bytes |
| `NEXTAUTH_URL` | Exact origin, locally `http://localhost:3000` |
| `APP_ENV` | `development` locally or `demo` with the frozen clock |
| `SCENARIO_AS_OF` | `2026-12-06T00:00:00.000Z` for the reproducible scenario |

### Database and safe seeding

Provision a **fresh isolated local or designated demo database**. Configure `ALLOW_DEMO_SEED=true`, matching `SEED_DATABASE_HOST` and `SEED_DATABASE_NAME`, and a private `DEMO_SEED_PASSWORD` of 16–128 characters.

```sh
npm run db:validate
npm run db:migrate
npm run db:seed
npm run dev
```

The seed rejects production environments and nonempty unmarked databases. Repeated seeding preserves data and passwords. Fresh provisioning creates 10 facilities, 30 medicines, 273 batches and 7,492 consumption records. Seed accounts use `<lowercase_role_code>@demo.medibridge.invalid` with the private password you supplied. Production inventory remains outside local setup.

For a production-mode local run use `npm run build`, then `npm start`.

### Guarded public evaluator provisioning (owner-approved only)

By default (`EVALUATOR_DEMO_ENABLED=false`), homepage anonymous evaluator entry is disabled and server checks reject evaluator sign-in. Provisioning requires explicit owner approval, a dedicated single-purpose PostgreSQL/Neon target acknowledgement, and zero secret exposure in git, client bundles, or logs. See [docs/security/EVALUATOR_PROVISIONING.md](docs/security/EVALUATOR_PROVISIONING.md) for the complete protocol.

1. **Provision identity once from an approved operator shell** (using direct PostgreSQL URL in an ignored env file — never pass secrets in CLI args and never put local provisioning flags into Vercel runtime):
   - Required variables: `ALLOW_EVALUATOR_PROVISION=true`, `EVALUATOR_PROVISION_DATABASE_URL`, exact `EVALUATOR_PROVISION_DATABASE_HOST`, exact `EVALUATOR_PROVISION_DATABASE_NAME`, `APP_ENV=demo`, `SCENARIO_AS_OF=2026-12-06T00:00:00.000Z`, `EVALUATOR_USER_ID` (new UUID), `EVALUATOR_PASSWORD` (unique CSPRNG secret, 32–128 chars, distinct from `DEMO_SEED_PASSWORD`), and `EVALUATOR_FACILITY_IDS` (comma-separated UUIDs restricted to `DEMO-*` facilities, e.g. `DEMO-A`, `DEMO-B`, `DEMO-C`).
   - Run `npx tsx scripts/provision-evaluator.ts` (creates `evaluator@demo.medibridge.invalid` with sole `AUDITOR` role and verifies password non-reuse inside a serializable transaction; exact reruns are idempotent no-ops).
2. **Enable hosted runtime on Vercel** (strictly omit `ALLOW_EVALUATOR_PROVISION`, `EVALUATOR_PROVISION_DATABASE_*`, `ALLOW_DEMO_SEED`, `SEED_DATABASE_*`, and `DIRECT_URL` from hosted runtime):
   - Server runtime variables: pooled `DATABASE_URL`, environment-unique `AUTH_SECRET`, canonical `NEXTAUTH_URL`, `APP_ENV=demo`, `SCENARIO_AS_OF`, `EVALUATOR_DEMO_ENABLED=true`, `EVALUATOR_USER_ID`, `EVALUATOR_PASSWORD`, and `EVALUATOR_FACILITY_IDS`.
   - Vercel revocation: changing `EVALUATOR_DEMO_ENABLED=false` (or removing/rotating evaluator runtime variables) in Vercel Project Settings takes effect only after **redeploying** the production deployment (or rolling back), because running Vercel deployments keep the environment snapshot they were built/deployed with. Once redeployed with `EVALUATOR_DEMO_ENABLED=false`, homepage entry is hidden and active evaluator sessions fail closed (`401`) on their next server request. For immediate revocation before a redeploy completes, set `active = false` on `evaluator@demo.medibridge.invalid` in PostgreSQL (`requirePrincipal()` reloads user status on every request).

### Optional providers

Set `OSRM_BASE_URL` for routing. Route output distinguishes straight-line distance, estimated provider road distance, cached provenance and simulated road distance.

For Gemini, configure the following server-only values and restart the application.

```dotenv
MEDIBRIDGE_AI_EXPLANATIONS_ENABLED=true
GEMINI_API_KEY=<private provider key>
GEMINI_EXPLANATION_MODEL=gemini-3.1-flash-lite
GEMINI_EXPLANATION_TIMEOUT_MS=15000
```

Credentialed verification confirmed this model is available and generated an application explanation with `provider: GEMINI_API`, the expected `modelId` and `fallbackUsed: false`. Provider availability depends on account access, quota and network conditions. Schema/safety failures produce deterministic fallback with explicit metadata. [Historical Gemini evidence](docs/SUBMISSION_VERIFICATION.md#gemini-verification)

## Verification and judging evidence

Database-independent development requires no private environment file or database connection.

```sh
npm ci
npm test
```

`npm test` generates the Prisma client before test discovery. Database/HTTP tests skip when their opt-in environment is absent. `npm run test:coverage` uses the same generation step.

Build before running the complete database/HTTP suite. Explicitly set `TEST_DATABASE_URL` to isolated local PostgreSQL with create-schema permission.

```sh
npm run quality:check
npm run lint
npm run typecheck
npm run db:validate
npm run backtest
npm run build
MEDIBRIDGE_AI_EXPLANATIONS_ENABLED=false npm run test:integration -- --coverage
```

The integration runner creates a unique `medibridge_test_*` schema, applies all migrations, seeds synthetic fixtures, starts the built app on port 3187, runs the entire suite and removes its schema. `TEST_DATABASE_URL` is mandatory. The runner rejects a target matching the configured application `DATABASE_URL` or `DIRECT_URL`. Keep port 3187 available.

The December 9 architecture report records adapter regressions, serializer compatibility, and clean-checkout results, while accepted application commit `8f149d6f1d0fd9afe2ee28e73912648c1e850ed6` consolidates those changes with repository hygiene (`8,316,778` bytes fresh clone including `.git`). [Final architecture verification](docs/FINAL_ARCHITECTURE.md)

| Judging criterion | Actual evidence and scope |
| --- | --- |
| **Code Quality** | Modular services and pure engines, strict TypeScript, shared Zod runtime contracts, three retained migrations, and test-only mock fixture isolation. `npm run quality:check` reported `360` source files, `3683` functions, `218` assertions (`19` non-null, `0` double assertions; down from `268` assertions in `5f536ad`), `0` dependency cycles, `0` boundary violations, and `0` duplicate body groups. ESLint (`--max-warnings=0`), `npm run typecheck`, `npm run db:validate`, and `npm run build` passed. Fresh single-branch clone size measured `8,316,778` bytes (`worktree 6,367,936 B`, `.git 1,948,842 B`, `591` files; strictly `< 10,000,000` bytes) |
| **Security** | Real Auth.js/RBAC/scope, separation-of-duties, idempotency, retry-key retention & saved-order recovery, concurrent-stock integration tests, and hardened evaluator security boundaries (`AUDITOR`-only allowlisted `DEMO-A`/`B`/`C` scope, donor batch redaction, server-side `403` mutation denial, foreign-facility `403`/`404` blocking, Gemini non-generation/non-persistence on preview miss, and circuit breakers) |
| **Efficiency** | Measured against protected baseline `5f536ad` on the same local PostgreSQL `medibridge_inspect` dataset: built JS chunks changed from `66` files / `2,767,188 B` to `70` files / `2,886,415 B` (`+116.4 KiB`) while keeping Recharts strictly isolated to chart-rendering routes (`/evaluator/simulator`, `/intelligence/stockouts`, `/redistribution`, `/procurement`) and zero Recharts on `/`, `/login`, `/evaluator`, `/dashboard`, `/intelligence/expiry`, `/logistics/map`, and `/facilities`; `/evaluator` decoded JS dropped `-37,031 B`. Paired alternating warm HTTP p50 latencies (5 warmup + 20 alternating requests) remained within `+0.56 ms` to `+5.42 ms` (`GET /api/v1/dashboard/executive`: `142.17 -> 145.39 ms`; `GET /api/v1/intelligence/stockout`: `96.68 -> 98.41 ms`; `GET /api/v1/redistribution/recommendations`: `120.57 -> 124.18 ms`; `GET /api/v1/logistics/network`: `135.18 -> 140.60 ms`; `GET /api/v1/procurement/recommendations`: `53.57 -> 54.13 ms`; `GET /evaluator/simulator`: `5.28 -> 6.67 ms`) |
| **Testing** | Consolidated isolated PostgreSQL acceptance on `8f149d6f1d0fd9afe2ee28e73912648c1e850ed6` (`MEDIBRIDGE_AI_EXPLANATIONS_ENABLED=false npm run test:integration -- --coverage`) passed **947 tests across 106 files** (`0` failed, `0` skipped) in `39.43s`, measuring **81.59% statements (12,694/15,557), 72.81% branches (12,207/16,764), 74.86% functions (2,755/3,680), and 83.13% lines (12,103/14,558)**. Clean-environment `env -i` `npm ci && npm test` passed **90/90** database-independent files (`839` passed, `108` expected opt-in skips). `npm run backtest` reproduced 84 synthetic series (`2.27%` rolling-average 7-day horizon WMAPE) |
| **Accessibility** | **99 passing viewport accessibility checks** (`0` violations): authenticated admin `scripts/a11y-check.ts` passed **69/69** checks across **23 routes** at `1440x900`, `1024x768`, and `390x900` plus keyboard skip-link, global search dialog, mobile drawer, collapsed sidebar, and `InventoryEventModal` focus/Escape checks; anonymous evaluator Playwright/axe passed **30/30** checks across 10 evaluator/walkthrough/capability/error routes at `1440`, `1024`, and `390` px (`0` horizontal overflow) |
| **Problem Statement Alignment** | All five requested capabilities connect shortage detection to safe replenishment, expiry rescue, interactive evaluator simulator visuals, guided decision walkthrough, and transparent AI provenance |

### Distinction between local acceptance and hosted verification

- **Local consolidated acceptance (`8f149d6f1d0fd9afe2ee28e73912648c1e850ed6`):** Full maintainability, lint, typecheck, Prisma validation, forecast backtesting, production Next.js build, 106-file / 947-test isolated PostgreSQL suite with V8 coverage (`81.59%` statements, `72.81%` branches, `74.86%` functions, `83.13%` lines), 99 Playwright/axe browser checks (`69` admin across `23` routes + `30` evaluator across `1440`/`1024`/`390` px + interactive focus checks), clean-checkout `env -i npm ci && npm test`, fresh-clone footprint (`8,316,778` bytes), and paired `5f536ad` chunk/payload/latency benchmarks ran locally against disposable PostgreSQL 16 (`127.0.0.1`) with `MEDIBRIDGE_AI_EXPLANATIONS_ENABLED=false`.
- **Hosted acceptance (current application release — `8f149d6f1d0fd9afe2ee28e73912648c1e850ed6`):** GitHub Actions [CI run `48298201304`](https://github.com/dharaksh2807-svg/medicbridge/actions/runs/48298201304) succeeded and Vercel deployed [`dpl_4QbkYYuctCPremRGLupwsvmw7mab`](https://vercel.com/dharaksh2807-svgs-projects/medibridge/4QbkYYuctCPremRGLupwsvmw7mab) to `https://medibridge-theta-eight.vercel.app` (with rollback `dpl_582YsBcqEkYk8uNHPABqTrJWDb8v` preserved). Live checks on `dpl_4QbkYYuctCPremRGLupwsvmw7mab` confirmed `/api/health/ready` (`200`), public read-only evaluator entry (`Enter read-only synthetic demo` -> `/evaluator`), all five capabilities, `/evaluator/simulator`, `"Cross-facility batch IDs redacted"` enforcement, `403` write denial (`403`/`404` out-of-scope blocking), deterministic non-persistent evaluator preview (`DETERMINISTIC_TEMPLATE`, `0` DB writes), zero page/5xx errors, and unchanged operational KPI counts (`0` unexpected DB writes).
- **Historical hosted Gemini evidence (earlier releases):** Fresh hosted `gemini-3.1-flash-lite` generations for authorized accounts (`platform_admin` `19.310s` with 6 cited fact keys; non-admin `inventory_officer` `17.054s` with 5 cited fact keys; `cached: false`, `fallbackUsed: false`, `safetyViolations: []`) were verified on earlier releases ([`dpl_JCrAceEzXTBs1k24DRfAGb3Hp87N`](https://vercel.com/dharaksh2807-svgs-projects/medibridge/JCrAceEzXTBs1k24DRfAGb3Hp87N) / [CI `48258312478`](https://github.com/dharaksh2807-svg/medicbridge/actions/runs/48258312478), and three earlier generations on `0aefd2f717029a8cd5c66f67aa6799ffe57ec6a0` under `dpl_HmoKoyec94da9eTntdNqsEFeS9Hz` / [CI `48236460777`](https://github.com/dharaksh2807-svg/medicbridge/actions/runs/48236460777)), and were **not reverified** on accepted application commit `8f149d6f1d0fd9afe2ee28e73912648c1e850ed6`. [Historical hosted evidence](docs/SUBMISSION_VERIFICATION.md) · [Final evaluator security report](docs/security/FINAL_EVALUATOR_SECURITY_REPORT.md) · [Historical local excellence evidence](docs/FINAL_EXCELLENCE.md)

`npm run backtest` reproduces chronological forecast holdouts over 84 synthetic series. Rolling-average 7-day horizon WMAPE measured 2.27% on this synthetic dataset. Real-world forecast accuracy remains unvalidated. `npm run test:a11y` checks a running, locally seeded application with privately supplied demo credentials. [Forecast backtesting](docs/FORECAST_BACKTESTING.md)

## Assumptions and limitations

- Facilities, coordinates, medicine stock, consumption and supplier offers are synthetic. The fixed scenario date supports reproducibility.
- Forecasts use deterministic baselines evaluated through synthetic holdouts. Configured policy supplies medicine criticality. Clinical accuracy and real-world impact have not been measured.
- Routing and ETA remain estimates. INR costs remain simulated. Missing shelf-life policy requires human review.
- AI verification checks schema, grounded numbers, currency units, cited keys and selected safety patterns. It provides bounded safeguards with human review.
- Throttles are per process. Multi-instance Vercel deployments and worker restarts have separate windows. Distributed abuse controls remain follow-up infrastructure work.
- Accessibility evidence covers representative automated and keyboard checks. Comprehensive screen-reader and WCAG conformance testing remains outstanding.
- Hosted production checks on `8f149d6f1d0fd9afe2ee28e73912648c1e850ed6` (`dpl_4QbkYYuctCPremRGLupwsvmw7mab`) passed health readiness, evaluator authentication, facility scope/mutation protection, five capability screens, `/evaluator/simulator`, deterministic explanation preview, and operational database parity; fresh hosted `gemini-3.1-flash-lite` generations were verified on earlier releases (`dpl_JCrAceEzXTBs1k24DRfAGb3Hp87N`, `dpl_HmoKoyec94da9eTntdNqsEFeS9Hz`) and not reverified on `8f149d6f1d0fd9afe2ee28e73912648c1e850ed6`. These checks establish observed functionality without an uptime SLA. Private operator/admin credentials remain owner-managed through a private channel. The final Hack2Skill attempt has not been consumed.

## Submission provenance and documentation

This repository is a clean submission export originally seeded from accepted source commit **`a389585f1abc1e336af43ed8dae09cf1b0dd6f42`** (`codex/final-optimization`), subsequently advanced to baseline `5f536adcbbc3ac827e8fb25aeeff4c63c2f5aaba`, and fast-forward published on `main` via accepted application commit **`8f149d6f1d0fd9afe2ee28e73912648c1e850ed6`** (`integration/final-acceptance`, integrating `codex/final-architecture` and `antigravity/final-experience` with repository hygiene; `8,316,778` bytes fresh clone). Original development history remains in the source repository; no original `.git` history was imported.

[Product specification](docs/PROJECT_SPEC.md) · [Binding implementation contract](docs/IMPLEMENTATION_CONTRACT.md) · [Evaluator guide](docs/EVALUATOR_GUIDE.md) · [Final excellence](docs/FINAL_EXCELLENCE.md) · [Final architecture](docs/FINAL_ARCHITECTURE.md) · [Evaluator security](docs/security/FINAL_EVALUATOR_SECURITY_REPORT.md)

Existing licensing decisions are preserved. The accepted source contains no license file.
