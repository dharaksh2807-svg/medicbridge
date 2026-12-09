# Final evaluator security implementation plan

Task ID FINAL-EVALUATOR-SECURITY. Authoritative baseline fca6f7032b7ec37369ddce12acf10df6352ead1c.

The owner's detailed request authorizes local implementation and testing on codex/final-evaluator-security. The candidate stays local for owner review.

## Design decisions

Use the existing Auth.js JWT session flow with a second credentials provider. It verifies a fixed dedicated evaluator account using a server-held isolated password. Server configuration requires a demo environment, a fixed scenario clock and explicit synthetic facility IDs. Every request reloads the account's active status, sole AUDITOR role and active memberships. Disablement revokes evaluator sessions on their next protected request.

Deny evaluator non-read API requests centrally, except the existing explanation endpoint which returns verified cached content or a labelled deterministic response without writes or Gemini calls. Provide a fixed stateless simulator example through a dedicated evaluator page. Keep the dashboard and its client adapters under Antigravity ownership.

Network donor eligibility, transferable quantities, aggregate safety comparisons, routes, ETA and simulated costs remain permitted summaries under contract section 1.2. Raw batch identity, ledger, notes and internal audit data remain facility scoped. Correct confirmed leaks at serialization boundaries. Transfer explanations allow either endpoint and omit recipient operational facts for donor-only viewers.

Share only circuit state between explanation requests, partitioned by provider configuration. Keep scenario timestamps fixed and use an operational clock for cooldown. Preserve fact verification and per-request visibility hashing.

Integration execution requires an explicit isolated TEST_DATABASE_URL and a disposable schema. Check build availability and port before connecting. Use local disposable PostgreSQL for acceptance.

## Execution and evidence

- [x] Add failing authentication and endpoint permission tests, implement evaluator provider, session checks, guarded provisioning and public entry.
- [x] Add stateless simulation inspection and explanation read-only tests. Preserve ordinary users' Gemini path.
- [x] Reproduce C4 and C7 boundaries, fix confirmed disclosure and breaker behavior, verify focused regressions.
- [x] Harden integration target selection and diagnostics. Add HTTP authorization and accounting lifecycle tests within the time cap.
- [x] Run focused tests, typecheck, lint and local build. Inspect the diff, record actual results and remaining gaps, commit locally.

## Review focus

A forged evaluator credential body must never select another identity. Stale sessions must fail after disablement or role escalation. Public explanations must perform no provider calls or writes. Donor-only explanations must omit recipient stock facts and preserve transfer access. Missing or production-equivalent integration targets must fail before database connection.
