# MediBridge

[![Verify MediBridge](https://github.com/dharaksh2807-svg/medicbridge/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/dharaksh2807-svg/medicbridge/actions/workflows/ci.yml)

### Essential-medicine supply intelligence

**The Last-Mile Healthcare Crisis: Preventing Essential Medicine Stockouts Before They Happen**

Hackathon vertical — **Healthcare operations and essential-medicine supply intelligence**.

**[Open the live demo](https://medibridge-theta-eight.vercel.app)** · [Evaluator walkthrough](docs/EVALUATOR_GUIDE.md) · [Verification evidence](docs/SUBMISSION_VERIFICATION.md) · [Security](SECURITY.md)

MediBridge helps healthcare supply teams see a shortage before shelves empty, identify medicine at risk of unused expiry, and compare safe replenishment options across facilities. It combines deterministic demand and inventory engines with controlled redistribution, procurement planning and optional Gemini explanations.

> Synthetic demonstration data throughout. Forecasts and ETAs are estimates. Transport costs are simulated INR values. Authorized people approve operational actions.

## Evaluate in five minutes

1. Open the live demo and sign in using credentials supplied privately by the owner.
2. Inspect **Stockout Intelligence** for Medicine X at Facility A. Review usable stock, consumption, the stockout date and data quality.
3. Open **Redistribution** and compare Facilities B and C. Inspect eligible quantities, donor protection, expiry, ETA and simulated cost.
4. Generate an **AI explanation** from the recommendation. Inspect provider/model metadata and safety disclosures.
5. Review **Expiry Intelligence** and **Procurement**, then run an isolated demand-surge scenario in **Simulator**.

The application release `0aefd2f717029a8cd5c66f67aa6799ffe57ec6a0` was published and deployed through native Git integration. Production acceptance passed health, authentication, facility scope protection and all five capability screens at desktop/mobile widths. Three distinct fresh hosted Gemini generations passed with `provider=GEMINI_API`, `cached=false`, `fallbackUsed=false`, valid authoritative citations and zero safety violations. The auditor also refreshed an explanation through the UI and saw grounded-AI provenance. [Successful release CI](https://github.com/dharaksh2807-svg/medicbridge/actions/runs/48236460777) · [Verified production deployment](https://vercel.com/dharaksh2807-svgs-projects/medibridge/HmoKoyec94da9eTntdNqsEFeS9Hz)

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

The integration runner creates a unique `medibridge_test_*` schema, applies all migrations, seeds synthetic fixtures, starts the built app on port 3187, runs the entire suite and removes its schema. `DIRECT_URL` is a fallback connection, so explicitly supply the local test URL. Keep port 3187 available.

`npm test` and `npm run test:coverage` support database-independent development. Database/HTTP tests skip when their opt-in environment is absent.

| Judging criterion | Actual evidence and scope |
| --- | --- |
| **Code Quality** | Modular services and pure engines, strict TypeScript, shared Zod contracts, three retained migrations. Lint, typecheck, schema validation and production build passed |
| **Security** | Real Auth.js/RBAC/scope, separation-of-duties, idempotency and concurrent-stock integration tests. Transactional ledger/audit. Redacted scan results and limitations are documented |
| **Efficiency** | Accepted-source local medians improved emergency intelligence from 314.1 to 102.5 ms and executive dashboard from 339.1 to 165.3 ms. Five sequential warm samples per endpoint. Small local sample |
| **Testing** | Local excellence acceptance passed 824 tests across 92 files with zero failures/skips. Retains all 746 protected tests and adds cache recovery/scope checks, atomic audit rollback, malformed API/provider validation and operator failure recovery |
| **Accessibility** | Integrated Playwright/axe acceptance passed all 42 checks across 21 routes at 390 and 1440 px, including keyboard/focus, interactive overlays and overflow checks |
| **Problem Statement Alignment** | All five requested capabilities connect shortage detection to safe replenishment, expiry rescue and transparent decision support |

The verified application release measured **82.16% statements, 73.19% branches, 75.78% functions and 83.72% lines** in its accepted local run of **824 tests across 92 files**, with zero failures/skips. All **42 Playwright/axe checks across 21 routes** and interactive keyboard checks passed. Coverage includes unimported source and excludes generated Prisma/declaration files. HTTP-only execution in the separate server contributes assertions separately. The complete isolated PostgreSQL run passed on its first complete execution with server-exit diagnostics enabled. Release CI subsequently passed for the same application SHA.

Hosted Gemini verification used `gemini-3.1-flash-lite` for three distinct uncached recommendations. Full application response times were 12.193, 12.501 and 14.559 seconds, each with no fallback and zero safety violations. Narrated quantities, paise amounts and permitted citations matched authoritative results. Operational inventory, ledger counts/latest entries, transfers, purchase orders and production configuration were preserved. Provider availability still depends on quota and network conditions, and strict verification and deterministic fallback remain enabled.

Earlier timeout/citation failures and local recovery diagnostics remain historical evidence in the linked reports. Two pre-release GET timeouts recovered on targeted retries, with no matching 5xx requests observed. Their original transport cause remains unconfirmed. [Historical local excellence evidence](docs/FINAL_EXCELLENCE.md) · [Historical selective integration evidence](docs/SECOND_SUBMISSION_INTEGRATION.md) · [Code quality hardening](docs/CODE_QUALITY_HARDENING.md) · [First-submission verification](docs/SUBMISSION_VERIFICATION.md)

`npm run backtest` reproduces chronological forecast holdouts over 84 synthetic series. Rolling-average 7-day horizon WMAPE measured 2.27% on this synthetic dataset. Real-world forecast accuracy remains unvalidated. `npm run test:a11y` checks a running, locally seeded application with privately supplied demo credentials. [Forecast backtesting](docs/FORECAST_BACKTESTING.md)

## Assumptions and limitations

- Facilities, coordinates, medicine stock, consumption and supplier offers are synthetic. The fixed scenario date supports reproducibility.
- Forecasts use deterministic baselines evaluated through synthetic holdouts. Configured policy supplies medicine criticality. Clinical accuracy and real-world impact have not been measured.
- Routing and ETA remain estimates. INR costs remain simulated. Missing shelf-life policy requires human review.
- AI verification checks schema, grounded numbers, currency units, cited keys and selected safety patterns. It provides bounded safeguards with human review.
- Throttles are per process. Multi-instance Vercel deployments and worker restarts have separate windows. Distributed abuse controls remain follow-up infrastructure work.
- Accessibility evidence covers representative automated and keyboard checks. Comprehensive screen-reader and WCAG conformance testing remains outstanding.
- Production acceptance passed health, authentication, facility scope protection, five capability screens and three fresh hosted Gemini generations. These checks establish observed functionality, without an availability guarantee. Evaluator credentials remain owner-managed through a private channel. The final Hack2Skill attempt has not been consumed.

## Submission provenance and documentation

This repository is a clean submission export from accepted source commit **`a389585f1abc1e336af43ed8dae09cf1b0dd6f42`**, branch `codex/final-optimization`. Its initial commit records packaging, documentation and the narrowly scoped explanation-verification fixes. Original development history remains in the source repository. No original `.git` history was imported.

[Product specification](docs/PROJECT_SPEC.md) · [Binding implementation contract](docs/IMPLEMENTATION_CONTRACT.md) · [Evaluator guide](docs/EVALUATOR_GUIDE.md) · [Release handoff](docs/RELEASE_HANDOFF.md) · [Cleanup manifest](docs/SUBMISSION_ARTIFACT_MANIFEST.md)

Existing licensing decisions are preserved. The accepted source contains no license file.
