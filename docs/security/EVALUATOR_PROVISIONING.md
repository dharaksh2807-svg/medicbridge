# Evaluator provisioning and activation

Task FINAL-EVALUATOR-SECURITY. This procedure is prepared for owner review. Production activation requires owner approval.

## Identity and scope

The evaluator identity is `evaluator@demo.medibridge.invalid`, with the name `Read-only synthetic evaluator`. Choose a new UUID for `EVALUATOR_USER_ID`. Assign only AUDITOR and explicit active synthetic facility memberships. This candidate restricts the provisioning allowlist to facility codes beginning `DEMO-`. The flagship walkthrough uses DEMO-A, DEMO-B and DEMO-C.

Generate a unique cryptographically random evaluator password of at least 32 characters and at most 128. Store it in the server secret manager. The browser receives no password. The procedure checks the candidate password against every other stored account hash and refuses reuse. Keep the ordinary shared demo password separate.

## Reviewed local procedure

Run from the candidate worktree after the owner approves the target. Supply values through an ignored environment file or secret manager. Keep credentials out of command arguments and shell history.

Required server values are `APP_ENV=demo`, `SCENARIO_AS_OF` matching the synthetic dataset, `EVALUATOR_DEMO_ENABLED=true`, `EVALUATOR_USER_ID`, `EVALUATOR_PASSWORD` and `EVALUATOR_FACILITY_IDS` as comma-separated facility UUIDs.

The local procedure additionally requires `ALLOW_EVALUATOR_PROVISION=true`, an explicit `EVALUATOR_PROVISION_DATABASE_URL`, and exact acknowledgements in `EVALUATOR_PROVISION_DATABASE_HOST` and `EVALUATOR_PROVISION_DATABASE_NAME`. NODE_ENV and VERCEL_ENV must allow a local non-production runner. Use the direct database connection for this controlled procedure. It creates one identity and its memberships inside a locked serializable transaction.

```sh
npx tsx scripts/provision-evaluator.ts
```

An exact rerun reports that the evaluator already matches and applies no changes. Identity collisions, changed roles, inactive accounts, credential changes and membership drift require manual review. The procedure refuses to overwrite an existing identity or adjust its permissions. It makes no operational inventory, ledger, transfer, purchase-order or simulation changes.

## Hosted runtime after approval

Use the ordinary pooled `DATABASE_URL`, a distinct per-environment `AUTH_SECRET` and the canonical `NEXTAUTH_URL`. Add the evaluator server values above to the reviewed synthetic demo environment. Keep local provisioning acknowledgements out of hosted runtime. The feature flag defaults to false when absent or malformed. Homepage entry appears only with complete valid demo configuration.

The public button calls the dedicated Auth.js `evaluator` provider. It verifies the fixed account's stored hash and sole AUDITOR role. Request bodies cannot choose an account, facility or role. Every protected request reloads active status, roles and memberships and intersects memberships with the server allowlist. Extra roles cause rejection. Disabling `EVALUATOR_DEMO_ENABLED` or deactivating the account revokes protected access on the next request, including existing sessions.

After approved activation, verify public entry, all five capability links, scoped reads, operational 403 responses and ordinary sign-in. Inspect explanation provenance. Evaluators can read matching verified Gemini cache entries. A cache miss returns an explicitly labelled deterministic preview without an LLM call or a persistent explanation write.

## Simulator example

`/evaluator/simulator` runs the existing simulation engine against an illustrative in-memory fixture. It compares 100 units of stock at 5 units per day with a scenario at 10 units per day. It uses the injected scenario clock and saves no run or operational data. The page distinguishes the example from stored synthetic operational inventory.

## Integration testing

Set an explicit isolated `TEST_DATABASE_URL` and optionally `TEST_PORT`. The runner rejects targets matching configured DATABASE_URL or DIRECT_URL, including Neon pooled/direct aliases, encoded hostname aliases and trailing DNS dots. The canonical URL used for checking is also passed to the driver. Host/port query overrides and unsupported driver parameters are refused. It checks the local production build and port before connecting. It migrates and seeds a uniquely named disposable schema, provisions an isolated evaluator twice to exercise idempotency, generates fresh test passwords and an Auth.js secret, disables external providers and removes the schema afterward.

```sh
npm run build
npm run test:integration -- tests/integration/final-security-http.test.ts tests/integration/final-security-services.test.ts
```

A dedicated PostgreSQL database or separate Neon test branch is required. The URL alone cannot prove administrative separation from an undisclosed production target, so the owner must designate an isolated database.
