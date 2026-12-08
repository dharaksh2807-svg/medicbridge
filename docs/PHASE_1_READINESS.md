# Phase 1 readiness

Phase 0D freeze authorizes Phase 1 planning and implementation under `IMPLEMENTATION_CONTRACT.md`. Independent Phase 0C.3 verification was **skipped by owner choice**, not passed. No Phase 1 implementation or acceptance checks have been performed. Historical draft text and review gates in Phase 0A/0B and Phase 0C.1 are superseded by the implementation contract and this freeze record.

## Stack

Next.js App Router, TypeScript, Neon PostgreSQL, Prisma, Auth.js, Tailwind CSS, shadcn/ui, Recharts, Leaflet, OSRM-compatible routing adapter with deterministic simulated fallback, and Vercel. Modular monolith; PostgreSQL is authoritative; synthetic data only.

## Environment and database prerequisites

Proposed configuration names, to be finalized with selected Prisma/Auth.js versions: `DATABASE_URL` (Neon pooled runtime connection), `DIRECT_URL` (direct migration connection), `AUTH_SECRET`, `AUTH_URL` where required by the chosen Auth.js deployment, and `SCENARIO_AS_OF` for a fixed demo clock. Provider-specific variables, if chosen later, are optional and must never be required for the core demo. Store values in secure environment configuration; never commit them. These names are setup guidance, not a claim of existing configuration.

Before setup, the owner provisions a designated Neon development database and secure pooled and direct credentials. Select compatible Node, Prisma and Auth.js versions, verify connection configuration and migration behavior, then establish an isolated demo/seed environment. No database has been connected during Phase 0D.

## Schema and authentication

Codex lead owns the Prisma schema and migrations. Use UUID primary keys; implement the entities and constraints in the binding contract, including batch-level four-delta append-only ledger, disjoint bucket checks, `IdempotencyRecord`, expanded `TransferLineBatch`, `StockPolicy` fields, `TransportPricingProfile` and `SupplierMedicine`. Do not add `InboundSupply`; derive confirmed inbound from eligible lines. Inventory mutations and audit events require transactional integrity, stable row locks where specified, and server validation. Time-dependent rules use an injected clock.

Configure Auth.js with server-side role and active facility membership enforcement. Resolve INV-02 during Phase 1: choose and verify demo credentials/provider and password hashing against the selected versions and runtime. Protect secrets, avoid real patient data, enforce 401/403 semantics, and test scoped access and separation of duties.

## Roles and permissions

Use `PLATFORM_ADMIN`, `FACILITY_MANAGER`, `INVENTORY_OFFICER`, `LOGISTICS_COORDINATOR`, `PROCUREMENT_OFFICER`, `AUDITOR`. Permissions union across roles within active memberships; platform admin is global and auditor is read-only as a role. Authenticated users see catalogue, facility directory metadata and aggregated eligible donor summaries; raw operational records require facility scope or admin.

Transfer proposal/submit: facility manager or inventory officer at donor or recipient, or admin. Approval/rejection: donor facility manager or admin, distinct from requester. Dispatch: donor logistics coordinator, facility manager, inventory officer or admin. Receipt: recipient inventory officer, facility manager, logistics coordinator or admin. Procurement officer creates/submits POs; a different authorized approver approves, and recipient facility inventory authority or admin receives. Cancellation and exception details follow the contract. All checks are server-side.

## Suggested initial structure and shared contracts

Follow `ARCHITECTURE.md` and `AGENT_TASKS.md`: `src/app` for routes and app shell, `src/components` for UI, `src/domain` for pure calculations, `src/server` for services, persistence and permissions, `src/contracts` for shared DTOs and validation, `prisma` for schema/seed, and `tests` for unit and integration coverage. This is a proposed directory layout, not existing code.

Codex lead defines shared TypeScript/Zod contracts for session identity and permissions, API success/errors and pagination, facilities, medicines, batches and inventory positions, consumption, forecasts, routes, transport and cost, recommendations, transfer state/allocations/receipts, procurement, simulation and audit. Reconcile DTOs with approved contract amendments before parallel consumers depend on them. Do not invent APIs to fill UI gaps without documented approval.

## Synthetic seed requirements

Create fictional facilities and medicine, reproducible batch quantities, expiry dates and consumption, memberships for the six roles, stock policies, supplier/transport profiles and a fixed `scenarioAsOf` per the demo scenario and binding contract. Use INR minor units and label rates and routes simulated. Include safe, reproducible donor/recipient and edge-case fixtures; avoid credentials in source and guard any reset to designated demo/development environments.

## Phase 1 acceptance and dependencies

- [ ] App scaffold boots, production build and typecheck pass, and actual versions and commands are recorded.
- [ ] Schema validates; migration and guarded synthetic seed succeed against the designated development database; pooled runtime/direct migration configuration is verified.
- [ ] Auth.js sign-in and server-side role/facility checks work; unauthorized and out-of-scope requests are tested.
- [ ] Seed is deterministic with a fixed injected clock; no secrets or real patient information are committed.
- [ ] Shared schema/DTOs and permissions are reviewed by their owner before downstream work; appropriate tests, lint and build pass with recorded output.

Dependencies: approved contract → selected versions and secure database configuration → scaffold and schema → migration and seed → identity/session and server permissions → shared validated DTOs and services → dependent UI/domain work. Integration of transfers additionally depends on approved ledger/idempotency and transactional inventory services. Phase 1 acceptance is not evidence that later transfer, logistics or production deployment work is complete.

## Deferred investigations and parallel boundaries

- INV-02: Auth.js credentials, hashing and seeded demo login during Phase 1.
- INV-03: OSRM provider choice versus fixtures during logistics implementation; deterministic fallback remains required.
- INV-04: Leaflet tile provider and usage policy during logistics implementation.

Codex lead alone owns schema/migrations, shared DTOs, backend, RBAC and integration. Antigravity owns assigned UI files against approved contracts. Gemini Hydrogen owns assigned pure domain functions and tests. Gemini Neon is read-only unless separately assigned. Use separate branches/worktrees and one writer per file; no parallel writers change shared contracts.

## Known limitations

Phase 0C.3 independent verification was skipped. Older documents retain historical draft language; binding addenda and `IMPLEMENTATION_CONTRACT.md` supersede conflicting statements. Reservation extension is described as permitted in the contract but has no documented endpoint or detailed workflow; resolve the implementation interface through the contract owner without silently changing the approved rule. A null stockout date's ON_TIME treatment is an approved rule and differs from earlier generic UNKNOWN guidance; preserve the binding rule and surface its assumptions.
