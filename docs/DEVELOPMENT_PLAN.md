# MediBridge — Five-Day Development Plan

## 1. Delivery strategy

Build a complete vertical demo path first:
**facility inventory → shortage prediction → donor matching → route/ETA/cost comparison → human approval → dispatch/receipt → updated inventory and audit.**

Then add procurement, simulation, analytics and visual polish. Avoid building every screen before the end-to-end path works.

## 2. Phase plan

| Phase | Target | Main outputs | Exit gate |
|---|---|---|---|
| 0 | Specification | Approved docs, schema, API and UI contracts | Critical ambiguities resolved |
| 1 | Foundation | Next.js scaffold, DB, Prisma, Auth.js, shell, seeds | App boots; migration and seed pass |
| 2 | Core intelligence | Facilities, catalogue, inventory, consumption, forecast, expiry, emergency | Stock and risk views work |
| 3 | Logistics | Distance, route, ETA, deadline, cost, donor matching | Candidate comparison is deterministic |
| 4 | Operations | Transfer workflow, procurement, explanations, simulation | Approval-to-receipt works |
| 5 | QA/integration | Tests, browser QA, security and data integrity | Critical scenarios pass |
| 6 | Release/demo | Vercel, smoke tests, demo script | Live demo is reproducible |

## 3. Five-day schedule (indicative)

### Day 1 — Architecture and foundation
- Finish Phase 0 review.
- Codex owns scaffold, Prisma schema/migrations, Auth.js, validation and contracts.
- Frontend agent builds shell after scaffold exists.
- Data agent prepares deterministic fixtures against approved schema.
- Human creates Neon project, securely configures environment and verifies Git.

### Day 2 — Core inventory and intelligence
- Backend CRUD and inventory ledger.
- UI: dashboard, facilities, medicines, inventory, stockout, expiry, emergency.
- Pure modules: forecasting, FEFO, emergency scoring.
- Independent tests and audit.
- End-of-day: one facility/medicine can show inventory and risk.

### Day 3 — Logistics and redistribution
- Route provider interface and simulated routes.
- ETA, deadline and cost modules.
- Donor eligibility and ranking.
- Map and redistribution UI.
- End-of-day: multiple donor candidates compared with reasons.

### Day 4 — Operations
- Transfer state machine and transactional inventory changes.
- Approval, dispatch, receipt and partial receipt.
- Procurement recommendations and screens.
- Explanation templates/optional LLM and isolated simulation.
- End-of-day: complete shortage-to-transfer workflow.

### Day 5 — QA and release
- Merge reviewed work.
- Unit, integration and scenario tests.
- Browser and responsive QA.
- Verify permissions, idempotency and ledger reconciliation.
- Deploy to Vercel and run production smoke tests.
- Prepare demo data reset and scripted walkthrough.

Time estimates are planning estimates, not guarantees. Keep a 20–30% contingency buffer. If only three days are available, defer advanced simulation, extensive analytics and live routing; preserve the end-to-end transfer workflow.

## 4. Parallel work allocation

### Single-writer ownership
- Codex lead: Prisma schema, migrations, shared contracts, backend application services, integration.
- Antigravity: shell and assigned UI routes/components.
- Gemini Hydrogen: pure domain algorithms and fixtures in assigned directories.
- Gemini Neon: read-only independent review of algorithms/contracts.
- Human owner: credentials, environment, approval of schema/API changes, merges and final acceptance.

### Dependency gates
- UI can build against approved DTOs and mock fixtures while backend endpoints are under construction.
- Pure algorithms can be implemented after DTOs and formulas are approved.
- Routing, ETA and cost can be implemented independently behind stable interfaces.
- Transfer integration depends on inventory ledger and state machine being approved.
- Final integration begins only after feature branches pass their own tests.

## 5. Git strategy

Use one repository and `main` as the stable integration branch. Use feature branches/worktrees for simultaneous writers. Do not have multiple agents edit the same files.

Suggested branches:
- `codex/backend-foundation`
- `codex/transfer-workflow`
- `antigravity/app-shell`
- `antigravity/dashboard`
- `antigravity/inventory-ui`
- `antigravity/intelligence-ui`
- `gemini/forecasting`
- `gemini/expiry`
- `gemini/emergency`
- `gemini/logistics`
- `gemini/tests`

For a five-day solo project, reduce the number of worktrees by grouping tasks with non-overlapping ownership. Review diffs and run tests before merge. Do not blindly merge agent output.

## 6. Human tasks

Before coding:
- Create GitHub repo and local project.
- Create Neon project and environment variables.
- Confirm Node/npm versions and app scaffold.
- Review architecture and data definitions.

During development:
- Provide agent access to correct worktree.
- Approve terminal commands and installs.
- Resolve shared-contract changes centrally.
- Review test reports and merge changes.
- Verify synthetic scenario outputs.

Before release:
- Configure Vercel environment variables.
- Run production migrations.
- Verify authentication callbacks.
- Run live smoke test.
- Ensure demo data is synthetic and resettable.

## 7. Scope control

Must-have: inventory ledger, forecasting baseline, expiry/FEFO, donor eligibility, route/ETA/cost estimate, transfer approval and receipt, audit, role checks, deterministic demo.

Should-have: procurement workflow, map, scenario simulation, AI narrative explanation.

Defer if time is short: live traffic, live vehicle tracking, advanced optimisation, external hospital integrations, elaborate admin, extensive analytics, real AI dependency.


## 8. Phase 0C.2 approved implementation baseline
Phase 0C.2 has incorporated the owner-approved decisions into `IMPLEMENTATION_CONTRACT.md`. Phase 0C.3 independent verification was explicitly skipped by the owner; Phase 0D freeze authorizes Phase 1. See `PHASE_1_READINESS.md`.

Phase 1 setup must use UUID IDs, Neon pooled runtime URL and direct migration URL, INR simulated rate cards, and a fixed injected scenarioAsOf. Prisma schema must include IdempotencyRecord, required batch-level four-delta ledger, StockPolicy extensions, TransportPricingProfile, SupplierMedicine and expanded TransferLineBatch; it must not include InboundSupply. Implement canonical six-role RBAC and transaction rules from the contract before dependent workflows.

INV-02 (Auth.js credential hashing/demo login) is resolved during Phase 1. INV-03 routing provider choice and INV-04 tile policy are resolved during logistics implementation. These are explicitly deferred, not Phase 0 blockers.


## 9. Phase 0D freeze
Phase 0A and 0B documentation and Phase 0C audit are complete. Owner approved DEC-01–DEC-12 with the modified final-review rules, INV-01 and INV-05. Phase 0C.2 corrections merged in PR #1; Phase 0C.3 independent verification was skipped by owner choice. Phase 0D freezes the binding implementation contract. INV-02 is deferred to Phase 1, INV-03 and INV-04 to logistics. See `SUBMISSION_VERIFICATION.md` and `PHASE_1_READINESS.md`.
