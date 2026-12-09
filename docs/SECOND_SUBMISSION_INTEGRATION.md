# Second submission selective integration

This integration was published as `c033ee395ab9b7531fabb3dc5276b686eeaea2c8` and deployed through native Git integration after owner approval. The remaining sections retain its pre-publication evidence. Current local candidate status is in [Final excellence](FINAL_EXCELLENCE.md).

Task `FINAL-SELECTIVE-INTEGRATION` was completed locally on 9 December 2026 in `/Users/dharaksh/Projects/MediBridge-Submission`, branch `codex/final-selective-integration`. Publication, deployment and the second Hack2Skill attempt await owner approval. The resulting commit is available through the branch tip and Git history.

## Verified foundations and selection

Both workspaces were clean before integration. Primary commit `6574e7bd429f840b621a81cfdcaf49459b38d248` descends from first-submission rollback `b03bd893c33d7c2cdcbb45aeabe9c3829db777c9`. The rollback branch remains intact. Secondary commit `db11cf5aa3e1125501fdacc5d89d45720b0648c0` descends from original accepted source `a389585f1abc1e336af43ed8dae09cf1b0dd6f42`. Secondary objects were fetched directly from its local filesystem Git repository.

| Selected secondary commit | Included scope |
| --- | --- |
| `f3463889d45688fd03e8e25b8fe144b1b3650631` | Accessibility fixes, browser checks and required test dependencies |
| `3c3d428bfc98dda288cb8424c2a1fa5cb6eae4e1` | Pure chronological forecast backtesting, tests and measured synthetic report |
| `6809b7386e921c49d36e9910c24c064b63fda634` | Node runtime declarations, costly-request throttles, routing URL guards and hook dependency corrections |
| `db11cf5aa3e1125501fdacc5d89d45720b0648c0` | Expanded domain, API, service and UI behavioral tests |

Performance refactoring `88c9a76f4edc79c81d4dbc4efe2c0956b86be523` was excluded. Primary intelligence, transfer, procurement, redistribution and explanation runtime services retain their implementations. Primary Gemini provider and full-narrative safety verifier remain byte-identical. Database schema and migrations remain unchanged.

## Reconciled overlaps

- Facility accessibility fixes were mapped onto the primary extracted overview and retained orchestration. Description-list markup, contrast and responsive search were corrected within existing appearance and workflows.
- Historical facility detail builders needed by incoming UI tests live only in `tests/fixtures/facility-ui-detail.ts`. The production preview resolver remains removed. Existing referenced master fixtures are reused.
- The complete explanation bundle moved from the primary test into `tests/fixtures/explanation-bundle.ts`. Incoming provider tests now use that valid bundle and the current required narrative schema. Strict provider and failure assertions remain.
- An incoming inventory test assumed the excluded lazy-batch implementation. It now asserts the retained primary eager request, followed by no redundant refetch on tab activation. Receipt, idempotency and ledger assertions remain.
- All 84 primary test/fixture files remain. AST comparison retained all 3,183 full original assertion expressions, ignoring formatting trivia. Incoming unused React imports were removed under the existing strict compiler settings.
- Package scripts and lockfile contain the union of necessary development tools. Five test/browser development dependencies were added. Runtime dependency versions are unchanged.
- Exactly one CI workflow retains primary pinned actions/container, read-only permissions, ephemeral authentication secret and one complete isolated test invocation. Forecast backtesting is an additional gate. Existing ESLint and architectural checks remain enforced.

## Combined maintainability measurements

The same TypeScript AST analyzer measures source excluding generated Prisma/declaration files. Decision counts include branching and logical/nullish operators and exclude nested function bodies. Exact duplicate groups normalize whitespace and omit bodies shorter than 150 characters. These measurements do not predict evaluator scores.

| Metric | First submission `b03bd89` | Primary `6574e7b` | Integrated candidate |
| --- | ---: | ---: | ---: |
| Production TS/TSX lines | 98,820 | 97,703 | 98,330 |
| Exact duplicate-body groups | 17 | 13 | 13 |
| Duplicate instances beyond first copy | 21 | 16 | 16 |
| Architectural violations | 3 | 0 | 0 |
| Internal cycles including type imports | 1 | 0 | 0 |
| Type assertions including const assertions | 317 | 292 | 294 |
| Non-null assertions | 60 | 53 | 55 |
| Double assertions | 8 | 8 | 8 |
| Aggregate decision-count proxy | 12,795 | 12,617 | 12,675 |

The added offline backtest and selected guards increase source size and aggregate decisions relative to primary. Primary hotspot improvements remain intact. FacilityDetailView retains 41 decisions and 555 lines, compared with 120 and 1,438 at first submission. Transfer normalization retains 30 decisions versus 42, procurement normalization 44 versus 50, and dispatch/release orchestration 9 versus 29. Remaining hotspots and measurement details are recorded in the [primary hardening report](CODE_QUALITY_HARDENING.md).

## Consolidated acceptance

Node 24.18.0, npm 11.16.0 and fresh SCRAM-authenticated PostgreSQL 16.16 on localhost port 55487 supported acceptance. Private environment values were passed to child processes. The full suite used a disposable schema, applied all migrations and synthetic fixtures, and removed the schema. Browser and Gemini checks used separately seeded local data. Production/shared databases and production configuration were untouched.

| Command or check | Actual result |
| --- | --- |
| `npm ci` | Exit 0, 787 packages installed, 794 audited, zero reported vulnerabilities |
| `npm run quality:check` | Exit 0, zero cycles and architectural violations |
| `npm run lint` | Exit 0, zero warnings/errors |
| `npm run typecheck` | Exit 0, strict TypeScript and generated route/client types |
| `npm run db:validate` | Exit 0, valid Prisma schema |
| `npm run backtest` | Exit 0, 84 synthetic series, chronological holdouts and explicit missing-day handling |
| `npm run build` | Exit 0, production build |
| `npm run test:integration -- --coverage` | 746 tests / 80 files passed, zero failures/skips, 30.38 seconds |
| `npm run test:a11y` | 21 routes × desktop/mobile, all 42 viewport checks passed |
| Browser interactive checks | Zero issues in skip-link navigation, search focus/Escape and mobile navigation, including axe scans |
| Browser runtime | Zero page errors, console errors and failed local API/asset requests |
| Fresh authenticated Gemini explanation | `GEMINI_API`, `gemini-3.1-flash-lite`, `fallbackUsed=false`, `cached=false` |

The complete test run passed on its first attempt with explicit child-server diagnostics. The prior primary HTTP connection loss did not recur. Captured server shutdown was orderly. No failure was suppressed. Existing parent-lockfile, npm lifecycle allow-list, upstream ESLint deprecation and `pg` concurrent-query warnings remain visible.

| Coverage | Prior primary run | Integrated complete run |
| --- | ---: | ---: |
| Statements | 65.15% | 81.38% (12,514 / 15,376) |
| Branches | 59.27% | 72.29% (11,983 / 16,574) |
| Functions | 53.85% | 74.89% (2,754 / 3,677) |
| Lines | 66.87% | 82.98% (11,918 / 14,361) |

Coverage includes unimported source. The separate HTTP server contributes functional assertions separately from in-process V8 counters. Primary and integrated denominators differ through the selected backtest and accessibility/security changes. No ignore annotations, threshold manipulation or trivial padding tests were added.

Authenticated Gemini verification generated a fresh local recommendation. Required quantity 26, DEMO-B transferable quantity 26, ETA 84 minutes and simulated cost 28,100 paise matched authoritative fields. Safety violations were empty. The explanation disclosed synthetic/estimated provenance and required human approval. Inventory buckets, ledger count, transfer states and purchase-order states matched before/after browser and Gemini checks.

The backtest reproduces 2.27% rolling-average seven-day horizon WMAPE across 1,173 windows and 6,408 daily points. These are low-noise synthetic measurements. Real-world forecast accuracy, clinical outcomes and operational impact remain unvalidated. [Backtest method and limitations](FORECAST_BACKTESTING.md)

## Release integrity

Tracked source measured 5.97 MB across 506 files, below the 10 MB limit. All 43 local Markdown links resolved. No environment files, generated output, caches or database dumps are tracked. The private source environment file remained byte-identical. Exact private-value scans across tracked source and 62 generated client files found zero matches.

The redacted Gitleaks scan returned four `generic-api-key` findings, all previously documented synthetic idempotency literals in the unchanged procurement/transfer UI tests. Each finding maps to the retained baseline fixture. No credential was identified and no suppression was added. Scanner exit 1 is recorded rather than described as a clean scanner pass. Local health and readiness returned HTTP 200, and an unauthenticated protected recommendation request returned HTTP 401.

## Judging evidence and approval boundary

| Criterion | Integrated evidence |
| --- | --- |
| Code Quality | Retained hotspot simplification, shared adapters, zero cycles/boundary violations, strict typing and reproducible checks |
| Security | Retained RBAC/scope/transaction tests, added route/provider failure assertions, throttles and routing URL guards |
| Efficiency | Primary performance paths retained, incoming performance refactor excluded, browser showed no failed local requests |
| Testing | 746 passing behavioral tests, improved all-source coverage and isolated PostgreSQL transactions |
| Accessibility | All 42 desktop/mobile automated checks and interactive keyboard checks passed |
| Problem Statement Alignment | Five established capabilities retained, safe deterministic recommendations and transparent synthetic forecast evidence |

The authenticated GitHub credential now grants `repo` and `workflow` scopes with push permission. Remote repository remains public, with exactly one branch `main` at the rollback SHA. Hosted CI execution awaits approved publication. Current production deployment and evaluator access retain their existing release status. No hosted deployment or second hackathon attempt was performed.

Automated accessibility checks do not establish comprehensive screen-reader or WCAG conformance. Eight double assertions, 55 non-null assertions and larger existing validators/components remain. Per-process throttling retains its distributed-instance limitation. No new evaluation establishes 98+ overall or changed category scores. Local integration is ready for final diff review, with publication and deployment requiring owner approval.

## Exact integration changed-file manifest

- `.github/workflows/ci.yml`
- `README.md`
- `docs/FORECAST_BACKTESTING.md`
- `docs/SECOND_SUBMISSION_INTEGRATION.md`
- `package-lock.json`
- `package.json`
- `scripts/a11y-check.ts`
- `scripts/backtest-forecasts.ts`
- `src/app/api/v1/logistics/cost-estimates/route.ts`
- `src/app/api/v1/logistics/network/route.ts`
- `src/app/api/v1/logistics/route-estimates/route.ts`
- `src/app/api/v1/logistics/transport-estimates/route.ts`
- `src/app/api/v1/redistribution/recommendations/[id]/refresh/route.ts`
- `src/app/api/v1/redistribution/recommendations/[id]/revalidate/route.ts`
- `src/app/api/v1/redistribution/recommendations/[id]/route.ts`
- `src/app/api/v1/redistribution/recommendations/route.ts`
- `src/app/icon.svg`
- `src/components/dashboard/executive-dashboard.tsx`
- `src/components/dashboard/stockout-trend-chart.tsx`
- `src/components/facilities/facility-detail-view.tsx`
- `src/components/facilities/facility-directory-view.tsx`
- `src/components/facilities/facility-overview.tsx`
- `src/components/intelligence/stockout/stockout-risk-table.tsx`
- `src/components/logistics/logistics-map-workspace.tsx`
- `src/components/logistics/schematic-network-fallback.tsx`
- `src/components/navigation/global-search.tsx`
- `src/components/procurement/procurement-calculation-inspector.tsx`
- `src/components/procurement/procurement-centre-client.tsx`
- `src/components/procurement/procurement-charts.tsx`
- `src/components/redistribution/candidate-comparison-table.tsx`
- `src/components/shared/card.tsx`
- `src/components/shared/data-table.tsx`
- `src/components/shared/empty-state.tsx`
- `src/components/shared/status-badge.tsx`
- `src/components/transfers/approvals-workspace-client.tsx`
- `src/domain/forecasting/backtest.ts`
- `src/domain/forecasting/index.ts`
- `src/domain/logistics/distance/osrm-provider.ts`
- `tests/fixtures/explanation-bundle.ts`
- `tests/fixtures/facility-ui-detail.ts`
- `tests/integration/services-extended.test.ts`
- `tests/ui/facilities-logistics-stockout.test.tsx`
- `tests/ui/inventory-interactions.test.tsx`
- `tests/ui/medicines-and-search.test.tsx`
- `tests/ui/procurement-and-transfers.test.tsx`
- `tests/ui/shell-and-api-clients.test.tsx`
- `tests/unit/a11y-components.test.tsx`
- `tests/unit/api-routes-and-pages.test.tsx`
- `tests/unit/domain-coverage.test.ts`
- `tests/unit/explanations.test.ts`
- `tests/unit/forecast-backtesting.test.ts`
- `tests/unit/gemini-provider.test.ts`
- `tests/unit/route-security.test.ts`
- `vitest.config.ts`
