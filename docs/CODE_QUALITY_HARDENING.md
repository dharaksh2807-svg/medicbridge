# Code quality hardening

Historical primary-hardening evidence for commit `6574e7b`. That work was subsequently integrated and published as `c033ee3`. Current candidate evidence is in [Final excellence](FINAL_EXCELLENCE.md).

## Scope and execution plan

Task `FINAL-CODE-QUALITY-HARDENING` starts from first-submission commit `b03bd893c33d7c2cdcbb45aeabe9c3829db777c9`. Remote main and the clean local tree matched before work. Local rollback branch `rollback/first-submission-b03bd89` preserves that identity. Implementation stays on local `codex/code-quality-hardening` in the submission workspace. Final diff approval is required before publishing or deployment.

The goal is measurable maintainability improvement while preserving UI markup, calculations, operational contracts, database schema, security and live provider settings. Hack2Skill's initial Code Quality score was 89 and overall was 96.69. Future scores require an evaluator rerun.

- [x] Consolidate client response decoding and repeated procurement inbound projection. Preserve domain-specific errors and fallback gates. Add failure-path tests before replacing the repeated implementations.
- [x] Separate facility presentation and table definitions from loading/scope orchestration. Preserve controlled filter state, markup and accessible names. Check rendered output through existing tests and focused characterization.
- [x] Move shared display/data contracts below components and isolate cohesive backend transfer eligibility from state-changing transaction orchestration. Keep locking order, permissions and ledger behavior.
- [x] Validate Gemini provider envelopes and narrative fields with existing schemas. Cover malformed/truncated/provider-failure responses and safety behavior without calling external services in CI.
- [x] Add maintainability checks for dependency cycles and architectural direction, using the existing TypeScript compiler. Report measured function decision counts and duplication without arbitrary pass thresholds. Add reproducible least-privilege GitHub Actions with isolated PostgreSQL.
- [x] Run focused tests during implementation, review references/diff, then one consolidated isolated-database acceptance cycle with coverage, lint, typecheck, schema validation and production build.

## Measurement method

AST inspection excludes generated Prisma source and declarations. Function decision count is one plus if/conditional/loop/case/catch nodes and logical AND/OR/nullish operators, excluding nested functions. This is a reproducible cyclomatic proxy and is separate from an evaluator's private scoring. Function line spans and nested decision depth identify review targets. Exact duplicated bodies normalize whitespace and ignore bodies shorter than 150 characters. Dependency analysis resolves internal TypeScript imports/exports and reports cycles and layer violations.

The baseline scan found 322 source files, 3,706 functions, 317 type assertions, 12,795 aggregate function decision counts, 17 duplicate-body groups and zero cycles in the initial static-import scan. The final analyzer also traverses import-type expressions and found one pre-existing type-only DTO/transfer-contract cycle, which was removed. The highest component was FacilityDetailView at 1,438 lines / 120 decisions. Business algorithm hotspots were recorded and remain governed by the binding contract. Large fixture files contain synthetic scenarios and imported builders, so size alone is insufficient evidence for deletion.

## Review focus

Authorization failures must preserve domain error classes and request IDs. Mounted structured 404 errors must remain distinguishable from unavailable endpoints. Missing observations and unconfirmed supply must preserve their classifications. Tab changes must retain filter state and scope restrictions. Malformed Gemini fields must fail closed and preserve fallback behavior without leaking provider payloads.

## Results

## Measured source improvements

The following comparisons use the exact accepted commit and the final local source with the same analyzer. Function complexity excludes nested functions and includes logical/nullish operators, so it is a cyclomatic proxy. There is no invented cognitive-complexity or evaluator score.

| Measure | Accepted source | Hardened source |
| --- | --- | --- |
| Production TypeScript/TSX lines | 98,820 | 97,703 |
| Exact duplicate body groups | 17 | 13 |
| Duplicate instances beyond the first copy | 21 | 16 |
| Reversed architectural dependencies | 3 | 0 |
| Internal dependency cycles, including type imports | 1 | 0 |
| Type assertions, including const assertions | 317 | 292 |
| Non-null assertions | 60 | 53 |
| Double assertions | 8 | 8 |
| Aggregate function complexity proxy | 12,795 | 12,617 |

| Function | Before decisions | After decisions | Other change |
| --- | --- | --- | --- |
| FacilityDetailView | 120 | 41 | 1,438 → 555 lines, maximum decision nesting 5 → 3 |
| normalizeTransferRecord | 42 | 30 | Maximum nesting 7 → 2, supported array precedence retained |
| normalizeProcurementRecommendation | 50 | 44 | 244 → 188 lines, server enrichment validated |
| fetchProcurementDetail | 27 | 23 | 199 → 166 lines, shared inbound projection |
| releaseOrDispatch | 29 | 9 | 121 → 52 lines, maximum nesting 10 → 3 |
| validateExtendReservation | 41 | 34 | Shared integrity guards and removed unreachable relation compatibility branch |
| Transfer error adapter | 17 | 6 | Shared decoding, retained domain error class/messages |
| Procurement error adapter | 12 | 4 | Shared decoding and consistent default status mapping |
| Redistribution error adapter | 10 | 4 | Shared decoding, retained fallback authorization behavior |
| Gemini provider generate | 11 | 6 | Schema-validated envelope/narrative and sanitized parse failure |

The facility overview, KPI availability policy and static column definitions form cohesive presentation modules. Parent state retains filters and live loading. Repeated KPI availability and risk-tone logic is consolidated. All 18 temporary exact-markup comparisons against the accepted component passed across six tabs in loaded/loading/restricted states. The temporary baseline component/test was removed after characterization.

Transfer eligibility checks now share stored-allocation and reservation-balance invariants. Dispatch loads a complete typed eligibility context after locks, removing non-null assertions. State transitions, row locks, idempotency, ledger writes and audit writes retain their existing transaction orchestrator. No schema, migration, stock algorithm or API payload/status contract changed.

Shared display/facility/dashboard contracts now live under `src/contracts`. Existing component type entry points re-export them so callers retain their imports. Canonical transfer status has one lower-level definition, eliminating the DTO/contract type cycle. These moves are approved by the Codex lead under this hardening request and preserve every contract shape.

## Reference-verified cleanup

The retired `resolveFacilityDetail` preview resolver and the fixture module's duplicate `fetchFacilityLedgerFromApi` had zero imports/calls outside their module. The fixture barrel does not export that module. Repository-wide source/test searches confirmed their absence. Removing that resolver made its private `makeSeries`, `createBatch`, `buildFacilityStockSummary`, shortage constants, expiry/consumption builders and fallback ledger chain unreachable. That chain and the unused scenario-date constant were removed together, totaling 1,578 lines in the historical facility fixture file.

`FALLBACK_FACILITIES`, `MOCK_MEDICINES`, `buildAllTransfers`, `mergeFacilitiesWithMetrics` and the dashboard's existing directory-fetch entry point remain because callers use them. Every other referenced mock-named module and every legitimate fixture/test remains. The current live-hydration ledger fetcher remains. No test assertion was deleted. Five unused React namespace imports were removed following compiler diagnostics.

## Type safety and validation

- TypeScript now enforces `noUnusedLocals` and `noUnusedParameters`. Lint fails on warnings. Generated coverage/export output is excluded from source linting, alongside existing build/generated exclusions.
- Shared error decoding accepts only typed fields from untrusted envelopes, distinguishes mounted structured 404 responses from unavailable endpoints, and preserves domain-specific error classes and request IDs.
- Procurement supply classification is implemented once for list/detail paths. Enriched arrays, facility/medicine metadata, supplier offers and scalar explanation facts are runtime-validated. Incompatible confirmed source/status pairs are excluded instead of being reinterpreted as approved supply.
- Gemini envelopes and narrative fields use Zod validation. Provider values are not string-coerced into valid-looking fields. Identity, model and provenance remain server-owned. Invalid JSON produces a sanitized stable error. Verification covers disclosures and constraint text as well as headline/summary/key factors.

## Exact acceptance outcomes

Node 24.18.0, npm 11.16.0 and a fresh SCRAM-authenticated PostgreSQL 16.16 cluster bound only to `127.0.0.1:55483` supported the local checks. Private acceptance environment values were supplied to child processes. The existing ignored `.env`, including Gemini key/model/timeout settings, remained byte-identical. Hosted databases and production configuration were outside these checks.

| Exact command, with the isolated environment supplied | Actual outcome |
| --- | --- |
| `npm ci` | Exit 0. 747 packages installed, 754 audited, zero reported vulnerabilities |
| `npm run quality:check` | Exit 0. Zero cycles and zero architectural violations |
| `npm run lint` | Final exit 0, zero warnings/errors |
| `npm run db:validate` | Exit 0, schema valid |
| `npm run typecheck` | Exit 0, Prisma generation, Next route types and strict TypeScript including unused-symbol checks |
| `npm run build` | Exit 0, complete production build |
| `npm run test:integration -- --coverage` | Instrumented test-stage retry exited 0. **694 tests / 68 files passed, zero failures and skips, 18.51 s**. All migrations and synthetic seed applied in a disposable schema, then removed |
| `git diff --check` | Exit 0 |

The first consolidated cycle stopped at a React children-prop lint error in a new test. The test was corrected using normal React children arguments, with no rule suppression. The cycle resumed from lint, reusing the successful install and architectural check.

The first complete test attempt returned 666 passes and 28 HTTP connection-refused failures because its local application stopped accepting connections. That attempt's disposable schema was removed. A server-instrumented auth-only diagnostic passed all seven tests. Only the failed test stage was then retried with the instrumentation, producing the successful complete result above. Installation, lint, schema, typecheck and build gates were not repeated for that retry. The connection loss did not reproduce, and its original cause remains unresolved. Server exit instrumentation in the successful checks recorded orderly shutdown after the tests.

Focused red/green tests preceded shared decoder, supply projection, reservation invariants, schema rejection and complete-narrative verification changes. Targeted adapter tests passed 45 cases, provider/narrative tests passed 34 cases, reservation/transfer tests passed 38 cases, and facility/dashboard tests passed. Final complete acceptance includes all retained tests and the new behavioral cases.

Existing warnings remain visible for the parent-directory lockfile, ESLint 9's upstream deprecation, npm lifecycle-script allow-list notices and the `pg` concurrent-query deprecation. No dependency upgrade or warning-suppression rule was introduced.

## Coverage changes

The prior measured coverage comes from the retained accepted optimization report and its local coverage JSON. That run predates the first submission's narrow explanation fixes. It is an explicitly historical comparison. An additional unchanged-baseline suite was avoided. Source metrics above compare the exact requested baseline directly.

| Scope/metric | Prior measured run | Hardened complete run |
| --- | --- | --- |
| All statements | 63.88% (9790/15324) | 65.15% (9923/15229) |
| All branches | 58.10% (9745/16770) | 59.27% (9779/16497) |
| All functions | 52.82% (1955/3701) | 53.85% (1975/3667) |
| All lines | 65.59% (9374/14290) | 66.87% (9503/14211) |
| Domain statements | 89.71% | 89.80% |
| Server statements | 68.22% | 73.16% |
| Component statements | 48.74% | 49.67% |
| Gemini provider statements | 0% | 91.42% |
| Server error boundary statements | 93.33% | 100% |
| Procurement API client statements | 63.93% | 67.39% |
| Transfer API client statements | 85.19% | 85.32% |
| Redistribution API client statements | 66.30% | 65.50% |

New shared response decoding measured 95.65% statements / 90.19% branches. Shared procurement supply projection measured 100% statements/branches/functions/lines. Reservation eligibility measured 91.02% statements / 80.41% branches. Facility KPIs measured 100% statements / 84.48% branches.

The redistribution module's local percentage decreased as decoding/key-generation branches moved into the tested shared module. All-source coverage includes unimported TS/TSX, excluding generated Prisma/declarations. The separate production HTTP server contributes functional assertions separately from in-process V8 counters. Denominators changed through genuine dead-code removal and reusable modules. No artificial coverage threshold, ignore annotation or trivial padding test was added.

## Reproducible maintainability checks and CI

```sh
npm run quality:check
npm run --silent quality:report -- --ref b03bd893c33d7c2cdcbb45aeabe9c3829db777c9
npm run --silent quality:report
```

The baseline report intentionally exits 1 for its historical cycle and three layer violations. The current check passes. Complexity and exact duplication are diagnostics, with no arbitrary threshold. Cycles and reversed dependencies fail the check. Type-only imports, re-exports and literal dynamic imports are traversed. Typecheck handles resolution errors separately.

The new `.github/workflows/ci.yml` runs on pull requests, main pushes and manual dispatch. It pins action commits and the PostgreSQL 16.16 image digest, uses Node 22.23.2 within the approved engine range, grants only `contents: read`, disables credential persistence and generates an ephemeral session secret. Its PostgreSQL credentials belong only to the disposable job service. Gemini is disabled for automated tests. One integration invocation applies migrations, seeds and removes its own schema. Only coverage summary JSON is retained for seven days.

Workflow YAML parsing and invariants were validated locally. Action refs and the container manifest were verified. Native GitHub Actions execution awaits owner-approved publication. Local acceptance exercises the same npm commands against isolated PostgreSQL.

## Secret scan and retained-test checks

The final tracked-source and 61 generated-client-file scans found zero exact matches for six private values from the existing local environment and the disposable acceptance environment. The private environment file's SHA-256 matched its pre-acceptance fingerprint. Schema, migrations, dependency versions and lockfile match the rollback commit.

The redacted Gitleaks file scan exited 1 with four `generic-api-key` findings. They are the same synthetic idempotency literals previously documented in procurement/transfer UI tests. Each was inspected. No credential was identified, no suppression was added and no fixture was renamed to evade detection. Private scanner reports and local PostgreSQL data stay outside the repository.

Every original test/fixture file remains. An AST comparison matched all 3,096 original full assertion expressions against the current tests, ignoring formatting trivia and trailing commas. The new cases add failure-path and behavioral assertions. All 35 local Markdown file links resolve. The tracked submission remains approximately 5.62 MB.

## Remaining risks and approval boundary

Large components and domain validators remain elsewhere, including the recommendation inspector and transport-cost validator. Eight double assertions and 53 non-null assertions remain in the existing codebase. Type re-export entry points remain for legitimate caller compatibility. AI safety checks remain bounded validators and require human review. UI event-handler coverage remains lower than domain coverage.

The transient HTTP-server loss remains unexplained despite successful diagnostics/retry. The CI workflow has not executed on GitHub. Live Gemini network generation, hosted performance, accessibility and production acceptance were not rerun for this local refactoring. Their accepted evidence and private configuration remain available. No new Hack2Skill evaluation has established a 98+ overall score or updated criterion scores.

The local diff is ready for owner review. Remote main remains the first-submission baseline. No remote branch, deployment or production-data operation is part of this task. The next step is owner approval of the final diff before any publication decision.


## Exact changed-file manifest

- `.github/workflows/ci.yml`
- `README.md`
- `docs/CODE_QUALITY_HARDENING.md`
- `eslint.config.mjs`
- `package.json`
- `scripts/check-maintainability.ts`
- `src/components/dashboard/types.ts`
- `src/components/facilities/facility-detail-columns.tsx`
- `src/components/facilities/facility-detail-view.tsx`
- `src/components/facilities/facility-kpis.tsx`
- `src/components/facilities/facility-operational-cards.tsx`
- `src/components/facilities/facility-overview.tsx`
- `src/components/facilities/mock-facilities-data.ts` *(relocated to `tests/fixtures/facilities-mock-data.ts` in final hygiene)*
- `src/components/facilities/types.ts`
- `src/components/intelligence/stockout/stockout-filter-bar.tsx`
- `src/components/logistics/network-list-view.tsx`
- `src/components/procurement/api-client.ts`
- `src/components/procurement/response-schemas.ts`
- `src/components/procurement/supply-context.ts`
- `src/components/redistribution/api-client.ts`
- `src/components/shared/types.ts`
- `src/components/transfers/api-client.ts`
- `src/components/transfers/transfer-recommendation-card.tsx`
- `src/components/transfers/transfer-status-cards.tsx`
- `src/components/transfers/transfer-timeline.tsx`
- `src/contracts/dashboard-views.ts`
- `src/contracts/display.ts`
- `src/contracts/dto.ts`
- `src/contracts/facility-views.ts`
- `src/contracts/logistics-views.ts`
- `src/contracts/redistribution-views.ts`
- `src/contracts/transfer-status.ts`
- `src/contracts/transfers.ts`
- `src/domain/explanations/verifier.ts`
- `src/lib/api-response.ts`
- `src/server/api/errors.ts`
- `src/server/providers/gemini-explanation-provider.ts`
- `src/server/services/executive-dashboard.ts`
- `src/server/services/transfer-reservation.ts`
- `src/server/services/transfers.ts`
- `tests/unit/api-errors.test.ts`
- `tests/unit/api-response.test.ts`
- `tests/unit/explanations.test.ts`
- `tests/unit/facility-kpis.test.ts`
- `tests/unit/facility-operational-panel.test.ts`
- `tests/unit/maintainability.test.ts`
- `tests/unit/procurement-supply.test.ts`
- `tests/unit/procurement-ui.test.ts`
- `tests/unit/transfer-reservation.test.ts`
- `tsconfig.json`
