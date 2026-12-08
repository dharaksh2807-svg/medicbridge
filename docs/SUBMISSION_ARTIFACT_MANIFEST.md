# Submission artifact manifest

## Verification method

On December 9, 2026, repository-wide path/import searches checked `src/`, `scripts/`, `tests/`, npm scripts and Prisma configuration. The list below contains historical documentation with zero runtime/test/configuration path references. Documentation links are a separate dependency class and must be reconciled if these files are omitted from a future submission copy. This manifest leaves the existing repository history available for engineering provenance.

## Eligible historical report exclusions

The following reports can be omitted from the executable submission. They contain earlier task handoffs, reviews and implementation status. Keep `FINAL_OPTIMIZATION.md` as the current verification record, and update links from retained documentation when packaging.

- `docs/PHASE_1A_COMPLETION.md`
- `docs/PHASE_1A_FOUNDATION.md`
- `docs/PHASE_1_FINAL_ACCEPTANCE.md`
- `docs/PHASE_2A_BACKEND.md`
- `docs/PHASE_2K_REMEDIATION.md`
- `docs/PHASE_2L_PRODUCTION_INTELLIGENCE.md`
- `docs/PHASE_3F_REDISTRIBUTION_UI.md`
- `docs/PHASE_3G_REMEDIATION.md`
- `docs/PHASE_3H_INTEGRATION.md`
- `docs/PHASE_4A_BACKEND.md`
- `docs/PHASE_4A_CONTRACT_PROPOSAL.md`
- `docs/PHASE_4C_PROCUREMENT_UI.md`
- `docs/PHASE_4D_COMPLETION.md`
- `docs/PHASE_4E_COMPLETION.md`
- `docs/PHASE_4E_INTEGRATION_PENDING.md`
- `docs/phase-2i/ARCHITECTURE.md`
- `docs/phase-2i/ASSUMPTIONS_AND_GAPS.md`
- `docs/phase-2i/DEPENDENCIES.md`
- `docs/phase-2i/FILE_MANIFEST.md`
- `docs/phase-2i/IMPLEMENTATION.md`
- `docs/phase-2i/INTEGRATION_GUIDE.md`
- `docs/phase-2i/README.md`
- `docs/phase-2i/TERMINAL_COMMANDS.md`
- `docs/phase-2i/TEST_REPORT.md`

## Removed after dependency verification

- `scripts/seed.ts` was a retired 301-line foundation-only runner. Npm and Prisma use `scripts/seed/run.ts`. Tests import `scripts/seed/index` and `scripts/seed/run` explicitly. The sole documentary path reference in `PHASE_1A_FOUNDATION.md` now points to the current runner. Its removal preserves the active seed guard and transactional synthetic seed.
- The root layout's duplicate skip link targeted the absent dashboard `#main`. The dashboard already provides a working skip link to `#main-content`.
- Inline emergency score-factor badges duplicated the selected alert's full triage explanation. The queue retains urgency, score and inspect actions, while the detailed factors remain available.

## Required retention

- Keep `IMPLEMENTATION_CONTRACT.md`, the five authoritative specification documents, `DECISIONS.md`, owner-approval/conflict-resolution records, `PHASE_1_READINESS.md`, the explanation specification and current scenario/API documentation. These define binding rules or explain their authority.
- Keep `PHASE_0C1_FINAL_REVIEW.md` and `PHASE_0C1_DECISIONS.md`. Core algorithm fixture source-reference arrays cite these paths. These are documentary citations, but preserving them keeps the supplied regression evidence traceable.
- Keep `PHASE_6A_RELEASE.md` for prior acceptance evidence reused by this task.
- Keep all tests and `tests/fixtures/**`, including historical scenario/verifier files. They remain imported by legitimate tests.
- Keep all `src/**/mock-*.ts` files. Direct tests and component barrel imports still depend on them, including production-mode rejection-of-fallback regressions. A filename containing “mock” does not establish that a file is unused. Production API modes enforce their explicit fallback policy.
- Keep `scripts/seed/**`, `scripts/seed-guard.ts`, migrations, package/lock files, `components.json`, source and public assets. Every runtime dependency has a source import. Developer tooling supports build, test, CSS, lint, formatting, Prisma or the configured shadcn generator.

## Generated and private artifact exclusions

Existing ignore rules already exclude `.env*` except `.env.example`, `.vercel/`, `node_modules/`, `.next/`, `out/`, `coverage/`, `src/generated/`, `*.tsbuildinfo` and `.DS_Store`. Reproduce dependencies, Prisma output, coverage and builds from the committed scripts. Private credentials, database dumps and local verification environments belong outside the submission.

The final submission workspace applies the 24 listed historical report exclusions. It also removes the redundant `docs/PROGRESS.md` status log and compressed `artifacts/Phase0A_Documentation.tar.xz` archive. Approved operational API details from the Phase 2A and Phase 4A reports are consolidated in `docs/API_OPERATIONS.md`. Retained documentation links resolve to the consolidated records. Original history remains in the source repository. See [submission verification](SUBMISSION_VERIFICATION.md) for the exported identity and actual checks.
