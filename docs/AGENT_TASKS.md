# MediBridge — Agent Task Ownership and Coordination

> Phase 0D: `IMPLEMENTATION_CONTRACT.md` is binding where earlier draft text conflicts. Phase 0C.3 verification was skipped by owner choice; see `PHASE_1_READINESS.md`.

## 1. Global rules

1. Read `AGENTS.md` and relevant docs before coding.
2. Work only in assigned paths.
3. One writer per file. Reviewers are read-only unless explicitly assigned a patch.
4. Never change Prisma schema, shared DTOs or API contracts without Codex lead approval.
5. Do not create duplicate domain logic in UI.
6. Do not add dependencies without explaining why.
7. No secrets in prompts, source, commits or logs.
8. Use synthetic data only.
9. Run assigned tests and report exact commands/results.
10. Do not claim success without evidence.

## 2. Ownership matrix

| Area | Primary owner | Review |
|---|---|---|
| Architecture and shared documentation | Codex lead | Gemini Neon + human |
| Prisma schema and migrations | Codex lead only | Gemini Neon read-only |
| Shared DTOs/Zod contracts | Codex lead only | All agents read |
| Backend routes/services | Codex | Gemini tests |
| App shell/navigation | Antigravity | Human visual review |
| Dashboard/facility UI | Antigravity | Codex integration |
| Inventory UI | Antigravity | Codex integration |
| Stockout/expiry/emergency UI | Antigravity | Gemini logic review |
| Forecasting pure functions | Gemini Hydrogen | Gemini Neon |
| Expiry/FEFO pure functions | Gemini Hydrogen | Gemini Neon |
| Emergency scoring pure functions | Gemini Hydrogen/Neon design | Gemini Neon |
| Distance/ETA/cost pure functions | Gemini Hydrogen | Gemini Neon |
| Donor matching/ranking | Gemini Hydrogen with Neon design review | Codex + Neon |
| Transfer workflow | Codex | Gemini adversarial tests |
| Procurement engine | Gemini Hydrogen | Codex integration |
| Simulation engine | Gemini Hydrogen | Gemini Neon |
| Browser QA | Antigravity | Human |
| Final integration/release | Codex | Human |

## 3. Task definitions

### A. Codex lead
- Own `prisma/schema.prisma`, migrations, `src/contracts/**`, `src/server/**`, API route handlers and transfer application services.
- Define stable contracts before parallel algorithms start.
- Integrate pure domain modules without changing their formulas silently.
- Keep `main` stable; use a feature branch for work.

### B. Antigravity
- Own assigned `src/app` route segments and `src/components` directories.
- Consume approved DTOs.
- Use mock fixtures only while endpoints are unavailable; clearly isolate them and replace them during integration.
- Do not implement stock calculations, RBAC or state transitions in client code.

### C. Gemini Hydrogen
- Own only assigned `src/domain/<module>/**` and `tests/unit/<module>/**`.
- Implement pure TypeScript functions.
- Do not import Prisma, Next.js or network clients into domain functions.
- Return structured reason codes and explicit assumptions.

### D. Gemini Neon
- Default to read-only reviewer.
- Independently recalculate fixtures and inspect edge cases.
- Report reproducible defects with input, expected and actual outputs.
- Do not rewrite a module unless assigned a separate review-fix branch.

### E. Human project owner
- Own credentials, Neon/Vercel setup, branch/worktree creation, permissions, acceptance decisions and merges.
- Resolve architecture conflicts.
- Run the end-to-end demo.

## 4. Completion report template

Every agent must finish with:

```text
Task ID:
Branch/worktree:
Files created:
Files modified:
Files intentionally not touched:
Implementation summary:
Tests run (exact commands):
Test results:
Typecheck/lint/build results:
Assumptions:
Known limitations:
Blockers/dependencies:
Commit SHA (if committed):
Next recommended task:
```

## 5. Merge protocol

1. Agent reports completion and commit SHA.
2. Owner inspects changed-file list and diff.
3. Confirm no shared schema/contracts were changed without approval.
4. Run relevant tests and typecheck.
5. Merge one workstream at a time.
6. Re-run integration tests after merge.
7. Record decision and commit in `docs/SUBMISSION_VERIFICATION.md`.

Never run parallel merges into the same target branch.


## 6. Phase 0C.2 approved contract ownership
`docs/IMPLEMENTATION_CONTRACT.md` is binding for all agents. Codex lead owns schema, IdempotencyRecord, DTO/API contracts, RBAC, ledger services, transfer transaction/state machine and integration. Gemini Hydrogen implements only assigned pure domain functions after consuming the contract. Antigravity consumes the canonical six role codes and updated screen/action matrix; it must not use legacy role labels. Gemini Neon independently verifies acceptance cases in `TEST_PLAN.md`. No agent may reintroduce InboundSupply, a separate APPROVED transfer state, unique per-ledger-row idempotency key, or client-side authoritative calculations.
