# Submission verification

Historical first-submission packaging evidence. Current deployment and local candidate status are in [Final excellence](FINAL_EXCELLENCE.md).

## Identity and scope

Task `FINAL-SUBMISSION`, December 9, 2026, Asia/Kolkata.

- Source workspace `/Users/dharaksh/Projects/MediBridge`.
- Source branch `codex/final-optimization`.
- Accepted source SHA `a389585f1abc1e336af43ed8dae09cf1b0dd6f42`.
- Submission workspace `/Users/dharaksh/Projects/MediBridge-Submission`, branch `main`.
- Destination [dharaksh2807-svg/medicbridge](https://github.com/dharaksh2807-svg/medicbridge).

The source was clean at the accepted SHA, the destination directory was absent and the destination public repository had zero branches before export. `git archive` exported only accepted tracked source. A separate Git repository records packaging and release fixes. Original history remains in the original repository. One dependency installation initially ran in the source directory and refreshed ignored dependencies. Its tracked tree and HEAD remained clean at the accepted SHA.

## Cleanup and retained source

Applied the 24 historical-report exclusions from the accepted artifact manifest. Also removed the redundant progress log and compressed Phase 0A documentation archive. Consolidated the approved Phase 2A/4A operational API details before excluding their reports. Reconciled retained Markdown links.

Retained every source module, test, fixture, migration, seed guard/runner, dependency and configuration required by the executable application. Comparison against the accepted tree found zero missing executable files. Changes under executable paths are limited to the Gemini provider, explanation verifier, authoritative explanation service, the existing explanation unit-test file and one new explanation-facts integration regression. `.env.example` documents the selected lower-latency model and 15-second provider timeout.

Binding specifications, approval/conflict-resolution records, fixture-cited historical decisions, current scenario/API documentation, the explanation specification and the two accepted evidence reports remain. Existing licensing decisions are preserved. The accepted source has no license file.

The submission omits original Git history, private environment files, database dumps, caches, dependency trees, generated Prisma output, coverage and production build artifacts. The local verification environment and logs are ignored or stored outside the repository.

## Clean installation and database isolation

The submission clean installation ran `npm ci` with Node 24.18.0 and npm 11.16.0. It added 747 packages, audited 754 and reported zero vulnerabilities. Installer warnings identified deprecated ESLint 9 and four package lifecycle scripts absent from npm's optional allow-scripts list. Installation, Prisma generation and build completed successfully with the accepted lockfile.

Fresh SCRAM-authenticated PostgreSQL 16.16 listened only on `127.0.0.1:55479`. New random local database/auth/seed credentials were generated. Only authorized Gemini settings were read from the private source environment. Hosted Neon URLs and the shared demo password were excluded from the local environment.

`npm run db:migrate` applied all three migrations to the new local database. `npm run db:seed` returned APPLIED with 10 facilities, 30 medicines, 273 batches and 7,492 consumption records. The full suite independently created, migrated, seeded and removed its own disposable schema. Local Gemini checks used the separate fresh public schema. No shared hosted database operation was performed.

## Exact verification results

| Command | Actual outcome |
| --- | --- |
| `npm ci` | Exit 0, zero reported dependency vulnerabilities |
| `npm run db:generate` | Exit 0, Prisma Client 7.10.1 generated |
| `npm run db:validate` | Exit 0, schema valid |
| `npm run db:migrate` | Exit 0, all three migrations applied locally |
| `npm run db:seed` | Exit 0, fresh synthetic dataset APPLIED |
| `npm run build` | Exit 0, complete production build, rerun after the focused provider/verifier changes |
| `MEDIBRIDGE_AI_EXPLANATIONS_ENABLED=false npm run test:integration -- --coverage` | Exit 0, 60 files / 634 tests passed, zero failures and skips, 23.28 s |
| `MEDIBRIDGE_AI_EXPLANATIONS_ENABLED=false npm run test:integration -- tests/integration/explanation-facts.test.ts` | Red/green remediation, final exit 0, one real-database fact-scope regression passed and its disposable schema was removed |
| `npm test -- tests/unit/explanations.test.ts` | Red/green remediation, final exit 0, 20 tests passed, including four added unit regressions |
| `npm run lint` | Final exit 0, zero warnings/errors after moving ignored coverage output outside the source tree |
| `npm run typecheck` | Exit 0, Prisma generation, Next route types and TypeScript completed |

The complete suite ran **once**, before the credentialed check revealed the currency defect. Final targeted tests and compiler/build checks cover the narrow remediation. The final source contains five more tests than that complete-run count. The full suite was not repeated after remediation.

The currency regression initially failed because a known minor-unit number labelled as INR passed the verifier. The provider regression initially failed because the JSON output ceiling was 600 tokens. The final verifier rejects currency-labelled amounts that disagree with structured monetary values, and accepts correct rupees or explicitly labelled paise. Provider instructions preserve paise units, bound narrative length, and distinguish aggregate candidate warnings from selected-donor facts. A 1,600-token output ceiling accommodates the structured explanation and required disclosures.

A post-coverage lint invocation exited 0 with two warnings in generated coverage JavaScript. Moving ignored coverage outside the workspace yielded a clean final lint. Next builds retain the existing parent-lockfile warning. The local server emitted a `pg` concurrent-query deprecation warning. These warnings remain disclosed with the successful outcomes.

Initial root-commit `git diff --cached --check` flags inherited trailing whitespace in retained historical Markdown and fixtures, including Markdown hard line breaks. Those accepted fixture/specification bytes are retained. Release-specific code is reviewed against the accepted source separately.

### Measured complete-run coverage

| Scope | Statements | Branches | Functions | Lines |
| --- | --- | --- | --- | --- |
| All configured source | 63.88% (9790/15324) | 58.10% (9745/16770) | 52.82% (1955/3701) | 65.59% (9374/14290) |
| Domain engines, accepted report | 89.71% | 82.09% | 93.93% | 90.35% |

All-source coverage includes unimported `src` TS/TSX and excludes generated Prisma files/declarations. The separate production HTTP server contributes functional assertions separately from in-process V8 counters. Coverage predates the final focused currency/provider remediation. Generated reports stay outside the submission.

## Gemini verification

An authorized private `GEMINI_API_KEY` was present. The model-list API returned HTTP 200 and included configured `gemini-3.5-flash-lite`. The authenticated application flow signed in a seeded authorized user, generated a fresh Medicine X recommendation at A and posted its authoritative ID to `/api/v1/explanations` in AUTO mode.

The first live result returned Gemini metadata without fallback, but manual review found `28100` paise labelled INR. This prompted the narrowly scoped provider/verifier correction and regression tests. Subsequent checks observed a 4-second provider timeout and an incomplete JSON response. The final configuration uses a 15-second timeout and a 1,600-token JSON ceiling with concise output instructions. Fallback handled these failures and numeric/clinical-pattern rejections safely. A live narrative also applied an aggregate rejected-donor warning to selected donor B. The prompt alone did not resolve this scope error. A new integration regression failed against the service because recipient shortage causes included warnings from rejected donors. The explanation service now supplies recipient intelligence uncertainty flags in that section, while selected-donor conditions retain their own structured fields. The regression passes after this correction.

The original model remained available. A lower-latency model, `gemini-3.1-flash-lite`, was selected for the submission configuration after availability probes. Minimal JSON probes returned HTTP 200 in 1,511 ms for 3.1 and 7,941 ms for 3.5. These single diagnostic observations are not performance guarantees. An advertised 2.5 model returned 404 and was excluded. The provider adapter and authoritative engines retain their existing architecture. An additional live attempt exposed a numeric-verifier false rejection of a legitimate leading-zero day copied from an ISO timestamp. A unit regression reproduced that rejection. The verifier now recognizes explicit ISO date/time components while preserving checks on unknown numeric values. Final uncached verification is recorded below after these corrections.

### Final successful application result

| Field | Observed value |
| --- | --- |
| Provider | `GEMINI_API` |
| Actual model | `gemini-3.1-flash-lite` |
| Fallback | `false`, reason `null` |
| Cache | `false`, fresh scoped generation |
| Request | Authenticated inventory officer at A, authoritative recommendation ID, AUTO mode |
| Local explanation request duration | 2,279 ms, one diagnostic observation |
| Facts checked | 20 usable units, 5/day demand, 4 days of supply, 26-unit need, B offers 26, 84-minute ETA, 28,100 paise total |
| Narrative review | Correct selected donor, December 10 projected stockout, December 9 deadline and explicit paise units |
| Safety | Zero verifier violations, simulated/estimated provenance, unvalidated baseline and human-approval advisory |

The final response correctly described simulated donor safety and cached simulated distance. The explanation used the selected donor conditions. The selected model and 15-second timeout are explicit configuration choices based on the credentialed checks. Provider response variability and external quota/network conditions still apply.

## Security scans

`gitleaks dir <tracked-export> --redact=100 --report-format json` exited 1 with four `generic-api-key` findings. They match the accepted report's synthetic idempotency test literals in `tests/unit/procurement-ui.test.ts` and `tests/unit/transfer-ui.test.ts`. The relevant lines pass synthetic retry keys to mocked requests. Manual inspection identified no credential. No suppression or test deletion was added.

Exact-value scanning checked all five configured private source values for database URLs, auth secret, seed password and Gemini key against staged source and generated client-static files. There were zero matches across the 61 generated client files. Final tracked/history scans are checked again at publication. Private values and raw scanner reports remain outside the repository.

## Reused efficiency and accessibility evidence

These are accepted-source results from the optimization report, reused as requested. They were not rerun as broad audits for packaging.

- Five sequential warm local requests per endpoint measured emergency intelligence median 314.1 → 102.5 ms and executive dashboard 339.1 → 165.3 ms. Medicine catalogue control was 3.2 → 3.5 ms. This is a small local sample.
- Fresh-seed PostgreSQL plans used the existing consumption and batch indexes, with representative execution times of 0.062 and 0.014 ms.
- Chromium/axe inspected simulator, emergency, inventory and logistics-map views at 390 × 900 and 1440 × 900. All eight sampled states had zero axe violations/unlabelled form controls, and document width matched viewport width.
- Keyboard checks covered skip navigation, visible focus, mobile emergency-card selection, filtering/pagination and the map list toggle. Emergency DOM nodes dropped from 14,965 to 1,856, with 10 desktop rows per page.

The full methodology, raw timing samples, coverage caveats, security checks and remaining boundaries remain in the accepted report. [Final optimization](FINAL_OPTIMIZATION.md) · [Prior hosted release](PHASE_6A_RELEASE.md)

## Judging criteria

| Criterion | Evidence |
| --- | --- |
| Code Quality | Modular monolith, pure engines, shared typed/Zod contracts, preserved migrations, successful compiler/lint/build gates |
| Security | Real auth/RBAC/facility tests, independent approvals, transactional ledger/idempotency/concurrency tests, bounded inputs, redacted and exact-value scans |
| Efficiency | Measured accepted-source aggregation improvements, bounded formatter reuse, existing indexes and queue pagination |
| Testing | Fresh complete 634-test run plus 20 focused explanation tests after remediation, explicit V8 coverage scope |
| Accessibility | Eight representative accepted-source axe/viewport states, keyboard/focus checks and map list alternative |
| Problem Statement Alignment | Stockout prediction, expiry rescue, constrained redistribution, procurement planning and advisory AI explanations tied to a reproducible flagship |

## Hosted acceptance and limitations

Read-only inspection confirmed existing production liveness/readiness at HTTP 200. The current production release uses a prior source commit and lacks Gemini environment configuration. Its rollback target is recorded in the handoff. Native Git connection, production Gemini configuration, exact submission deployment, live screens/mobile acceptance, GitHub deployment association and evaluator-access handoff require owner approval.

The current verdict is **CONDITIONAL** until approved hosted acceptance and private evaluator access finish. No Hack2Skill submission has been performed. [Release handoff](RELEASE_HANDOFF.md)

## File manifest relative to the accepted source

- Runtime edits in `src/server/providers/gemini-explanation-provider.ts`, `src/domain/explanations/verifier.ts` and `src/server/services/explanations.ts`.
- Regression additions in `tests/unit/explanations.test.ts` and new `tests/integration/explanation-facts.test.ts`.
- Configuration example update in `.env.example`.
- Evaluator documentation in `README.md`, new `SECURITY.md`, `docs/EVALUATOR_GUIDE.md`, `docs/API_OPERATIONS.md`, `docs/SUBMISSION_VERIFICATION.md` and `docs/RELEASE_HANDOFF.md`.
- Packaging/reference reconciliation in `docs/SUBMISSION_ARTIFACT_MANIFEST.md`, `docs/API_CONTRACTS.md`, `docs/DECISIONS.md`, `docs/AGENT_TASKS.md` and `docs/DEVELOPMENT_PLAN.md`.
- Twenty-four excluded historical reports, one redundant progress log and one compressed documentation archive, as recorded in the manifest.

Next recommended task is owner-approved native Git production integration and exact-commit hosted acceptance, followed by private evaluator-access delivery.
