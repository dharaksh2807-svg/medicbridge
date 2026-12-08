# Phase 6A deployment and release

## Release identity

- Task PHASE-6A.
- Branch `codex/phase-6a-release` in `/Users/dharaksh/Projects/MediBridge`.
- Canonical deployment [MediBridge](https://medibridge-theta-eight.vercel.app).
- Vercel project `medibridge` in `dharaksh2807-svgs-projects`.
- Initial deployment `dpl_58TLYtSenWxUXVjmhrK4ptKPGKJk`, built using authenticated `vercel deploy --prod --yes`.
- Release date December 8, 2026 in Asia/Kolkata.
- Acceptance closure verified December 9, 2026, starting from commit `b98ce0c`.

## Files created or modified

- `.env.example` documents required runtime, migration, provisioning and optional provider variables.
- `.gitignore` excludes the local Vercel project link.
- `.vercelignore` excludes local credentials and generated build artifacts from uploads.
- `vercel.json` records framework, installation, build and function duration settings.
- `prisma.config.ts` aligns Prisma seeding with the current synthetic dataset runner.
- `src/app/api/health/route.ts` provides liveness.
- `src/app/api/health/ready/route.ts` provides database readiness.
- `tests/unit/health.test.ts` covers liveness, readiness and sanitized failure responses.
- `docs/PHASE_6A_RELEASE.md` records the deployment procedure and verification evidence.

## Deployment configuration

`vercel.json` selects Next.js, installs with `npm ci`, builds with `npm run build` and allows 60 seconds for server functions. The project uses Node 22.x, matching local verification. Prisma generation runs before every build. Database and authentication code use the Node runtime. All 53 business API route files use the centralized authenticated endpoint wrapper. The dashboard layout requires a fresh server principal and redirects unauthenticated visitors to `/login`.

The Codex lead approves two public infrastructure endpoints under `/api/health`. Their responses contain service status only. Operational API contracts, role permissions and transfer lifecycle continue to use the approved binding contract.

## Environment variables

The complete variable inventory and optional provider defaults are in `.env.example`. Vercel production has these five runtime variables.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Matching Neon pooled endpoint with TLS, stored as a Vercel Secret |
| `AUTH_SECRET` | Fresh production session-signing secret, stored as a Vercel Secret |
| `NEXTAUTH_URL` | `https://medibridge-theta-eight.vercel.app` |
| `APP_ENV` | `demo` |
| `SCENARIO_AS_OF` | `2026-12-06T00:00:00.000Z` |

`DIRECT_URL` belongs to the controlled migration runner. Seed authorization, target acknowledgements, seed passwords and test database URLs belong to local provisioning or isolated test environments. Configure separate database targets and authentication secrets before enabling preview deployments. The hosted demo reuses the existing configured synthetic Neon database, so local operational changes against that database are visible in the deployment.

`.gitignore` excludes environment files and `.vercel`. `.vercelignore` also excludes environment files from deployment uploads while allowing the empty example. The generated client assets were scanned against the configured database URLs, authentication secret and seed password with zero matches. All values remain server-side.

## Database migrations

Run migrations from a trusted release environment with the matching direct Neon URL supplied securely.

```sh
npm ci
npm run db:validate
npm run db:migrate
npm exec prisma migrate status
```

`prisma.config.ts` reads `DIRECT_URL` for Prisma CLI operations. Runtime `getDb()` reads only pooled `DATABASE_URL`, reuses its client per process and caps its connection pool at five connections. Migrations execute as a controlled step before deployment. They are separate from build and startup.

Validation passed. The foundation migration was already applied. This release applied `20261207000000_catalogue_identity` and `20261207010000_transfer_receipt_reference`. The subsequent migration status exited zero and reported all three migrations up to date.

All three applied migration checksums match their repository SQL files. Both release indexes are present. The schema retains six UPDATE/DELETE trigger entries protecting append-only history tables.

## Seed strategy

`npm run db:seed` and Prisma's configured seed entry now both use `scripts/seed/run.ts`. The existing database contains the foundation and additive synthetic seed markers. A repeat seed exited zero and returned `ALREADY_APPLIED`, preserving existing records. Repeat seeding does not rotate account passwords or reset operational history.

Provision a fresh designated demo database locally before deploying it. Supply the explicit seed target acknowledgements, a private seed password and the fixed scenario clock from `.env.example`. The guard rejects `NODE_ENV=production` and `VERCEL_ENV=production`. There is no deployment-time seed or operational reset.

## Authentication callbacks

Credentials use `/api/auth/callback/credentials`. Successful login returns to the canonical `/dashboard` URL. This application passes `AUTH_SECRET` explicitly to NextAuth v4. HTTPS sessions use Secure, HttpOnly, SameSite=Lax cookies. Each protected request reloads active status, roles and memberships from PostgreSQL.

Use the canonical production URL for interactive operation. Additional Vercel deployment aliases can be subject to Vercel Authentication and can differ from the configured mutation origin. A temporary custom alias was removed after this distinction was verified. The generated production domain is publicly reachable through the application's login flow.

## Startup and health checks

For a Node server deployment, build first and start with the existing production script.

```sh
npm run build
npm run start
```

Vercel starts the generated Next.js functions. No long-lived background process is required.

- `GET /api/health` returns HTTP 200 with `{"status":"ok"}` for application liveness.
- `GET /api/health/ready` probes PostgreSQL through the pooled runtime client. It returns HTTP 200 with `{"status":"ready"}` or HTTP 503 with `{"status":"unavailable"}`.
- Both endpoints use `Cache-Control: no-store`. Readiness measures connectivity. Migration status remains a separate release check.

## Verification results

| Command or check | Actual result |
| --- | --- |
| `npm run lint` | Exit 0 |
| `npm run typecheck` | Exit 0 |
| `npm test` | Exit 0, 537 passed and 81 explicitly skipped |
| `npm run build` | Exit 0, Prisma generation and complete Next.js production build |
| `npm run db:validate` | Exit 0 |
| `npm run db:migrate` | Exit 0, two pending migrations applied |
| `npm exec prisma migrate status` | Exit 0, three migrations up to date |
| `npm run db:seed` | Exit 0, existing synthetic seed preserved |
| `vercel deploy --prod --yes` | Exit 0, remote production build READY |
| Health unit regressions | Three tests passed after first confirming the endpoints were missing |
| `git diff --check` | Exit 0 |

The first `npm run test:integration` run created and seeded a disposable schema, then encountered local Neon connectivity failures. It ended with 565 passed, 42 failed and 8 skipped. Cleanup also encountered `EHOSTUNREACH`. The original build was rebuilt while that first run was active.

A second run against the stable final build stalled on IPv6 database sockets. It was stopped with exit 143. Its identified disposable schema was removed explicitly. DNS returned IPv6 addresses ahead of IPv4 on the local machine.

`NODE_OPTIONS=--dns-result-order=ipv4first npm run test:integration` completed all 618 tests with 617 passed and one failed in 1326.50 seconds. The failing case was `Defect 4: accepts canonical AMBIENT and COLD_CHAIN storageStatus across full lifecycle while rejecting unsafe storage mismatches` in `tests/integration/phase-5-bugfixes.test.ts`. Prisma could not start the cold-chain dispatch transaction within the configured acquisition interval. The runner removed its disposable schema. The full suite result remains a failure, independently of the deployed smoke results.

## Deployed smoke tests

The deployment root and login page were opened in the in-app browser. Invalid credentials displayed the expected sign-in error. Authenticated checks exercise the deployed HTTPS application through its normal Auth.js and business HTTP endpoints, including server-rendered pages. These checks are separate from visual interaction with every authenticated screen.

All requested deployed smoke checks passed. The temporary HTTP smoke runner read credentials directly from the ignored local environment and emitted sanitized results only.

| Check | Observed result |
| --- | --- |
| Deployment opened | Root and login rendered in the in-app browser |
| Invalid login | Browser displayed the expected credential rejection |
| Valid login | All six canonical role accounts authenticated through deployed Auth.js callbacks |
| Session protection | Secure, HttpOnly and SameSite=Lax cookie attributes verified |
| Protected routes | Five dashboard pages redirected unauthenticated visitors to login and business APIs returned 401 |
| Dashboard | Authenticated page and scoped executive aggregation API returned 200 |
| Inventory | Authenticated page and scoped persisted inventory API returned 200 |
| Stockout prediction | Authenticated page and batch-aware forecast detail API returned 200 |
| Redistribution | Authenticated page and recommendation generation returned three feasible donors with cached routing and simulated costs |
| RBAC | Foreign inventory access and auditor mutation returned 403 |
| Transfer receipt | Two-unit proposal, independent approval, reservation, dispatch, transit and full receipt completed |
| Retry protection | Exact dispatch and receipt retries succeeded, while a duplicate delivery under a new key returned 409 |
| Persistence | A fresh login read COMPLETED status, and direct PostgreSQL reads confirmed the two-unit recipient increase and RESERVE, DISPATCH and TRANSFER_RECEIPT ledger events |
| Sign out | Session was cleared |

The retained smoke transfer is `c3310ccb-7ced-4d00-9dba-fc3ef5cf58af`. It moved two synthetic units from DEMO-B to DEMO-A and remains in the operational audit history. A local HTTP connection timed out after dispatch. The same persisted transfer was resumed to completion using IPv4-first DNS ordering. The smoke checks did not reset the dataset.

The initial isolated command `NODE_OPTIONS=--dns-result-order=ipv4first npm run test:integration -- tests/integration/phase-5-bugfixes.test.ts -t 'Defect 4:'` exited 1 with one failed and seven skipped. It logged `ECONNRESET` and the selected test reached its 120-second timeout. This was the initial verification blocker. The release changes received an independent read-only review with no findings.

## December 9 acceptance closure

### Cold-chain diagnosis and verification

The original regression combines six scenarios in one test. It covers a complete COLD_CHAIN transfer, a complete AMBIENT transfer, rejection of an AMBIENT batch for a cold-chain medicine, and rejection of AMBIENT, EXCURSION and NON_COMPLIANT storage states introduced after reservation.

An isolated PostgreSQL 16.16 cluster was initialized in a private temporary directory using SCRAM authentication and a generated private credential. It listened only on loopback port 55467. The existing integration runner applied all three migrations and seeded a fresh disposable schema. Its selected tests and assertions were executed directly from the release checkout. The temporary cluster was stopped after local verification.

| Verification | Exact invocation with private connection supplied through the environment | Actual result |
| --- | --- | --- |
| Original cold-chain case on local PostgreSQL | `TEST_DATABASE_URL=<isolated-loopback-url> npm run test:integration -- tests/integration/phase-5-bugfixes.test.ts -t 'Defect 4:'` | Exit 0, one passed and seven deselected, 559 ms |
| Targeted local regressions | `TEST_DATABASE_URL=<isolated-loopback-url> npm run test:integration -- tests/integration/phase-5-bugfixes.test.ts tests/integration/transfers.test.ts tests/integration/transfers-http.test.ts tests/unit/health.test.ts` | Exit 0, four files and 39 tests passed, 4.63 seconds |
| Original 120-second hosted case | `NODE_OPTIONS=--dns-result-order=ipv4first npm run test:integration -- tests/integration/phase-5-bugfixes.test.ts -t 'Defect 4:'` | Exit 1, one timed out and seven deselected, 121.15 seconds including cleanup |
| Hosted timing diagnostic | `NODE_OPTIONS=--dns-result-order=ipv4first TEST_DATABASE_URL=<owned-Neon-disposable-schema-url> APP_ENV=demo node node_modules/vitest/vitest.mjs run tests/integration/phase-5-bugfixes.test.ts -t 'Defect 4:' --no-file-parallelism --testTimeout=300000 --hookTimeout=60000` | Exit 0, one passed and seven deselected, 119.26 seconds |
| `npm run lint` | Existing repository command | Exit 0 |
| `npm run typecheck` | Existing repository command | Exit 0 |

The first attempt to supply the 300-second diagnostic budget through `test:integration` was rejected because that runner already supplies `--testTimeout=120000`. Its disposable schema was removed. The successful diagnostic used direct Vitest invocation with a single timeout option. Its bootstrap applied the same migrations and seed to a newly created Neon schema, recorded a unique ownership comment, closed the migration connection before testing, and opened a fresh connection for verified cleanup afterward.

All original business assertions and the application's 30-second transaction and 10-second acquisition limits were exercised. The measured hosted runtime consumes almost the entire default 120-second test budget. Combined with the recorded EHOSTUNREACH, ECONNRESET and transaction-acquisition failures, the comparison attributes the acceptance failure to database/network timing and connectivity. The complete lifecycle and unsafe-storage safeguards passed on both PostgreSQL targets.

This acceptance commit changes release documentation only. The earlier full hosted run remains recorded as 617 passed and one failed. The fresh 39-test local regression run and the hosted cold-chain timing diagnostic supply the additional acceptance evidence.

### Residual schema ownership and cleanup

Both residual schemas were inspected before deletion.

| Schema | Ownership evidence |
| --- | --- |
| `medibridge_test_e319013d7db92d94` | Current database role owned OID 122880. The engine-v1 synthetic seed marker matched the fixed scenario clock. All 32 added users had test.invalid emails. Fixture creation spanned December 8, 13:45:01–13:46:51 UTC, matching the first failed integration run. Added facility names matched core and HTTP test fixtures in the repository. |
| `medibridge_test_0fb33af3e1c7c316` | Current database role owned OID 132695. The same seed marker was present. All 15 added users had test.invalid emails. Ten added facilities used the Phase 5 donor/recipient prefixes. Fixture creation spanned December 8, 18:09:04–18:10:53 UTC, matching the isolated run beginning at 23:39 Asia/Kolkata. |

Each schema contained exactly the 25 Prisma model tables. Dependency inspection found only internally owned PostgreSQL TOAST tables outside the schema. Owner/OID identities and active usage were checked again inside the cleanup transaction. Both explicitly named schemas were then dropped in that transaction.

Row counts and sorted-content fingerprints across all 26 public tables were compared before cleanup, inside the transaction afterward, and again after commit. They matched exactly. The aggregate SHA-256 fingerprint was `8dce6b533a79e59a2040b1f49b25746cff946a568a224256d538fbd334355d37` before and after cleanup. Both original residual schema names were absent afterward. The hosted acceptance runs also verified removal of their newly created disposable schemas.

### Final release provenance and deployment procedure

The acceptance report is committed on `codex/phase-6a-release` and pushed to the same GitHub branch. The final production deployment is created from that clean checkout using `vercel deploy --prod --yes --meta releaseCommit=<HEAD> --meta githubCommitSha=<HEAD>`. Acceptance requires the remote branch SHA, local HEAD and both deployment metadata values to match, followed by fresh health, credentials callback, protected-route, session-cookie, dashboard and sign-out checks on the canonical URL. The final completion report records the resulting immutable commit SHA and deployment identity.

## Limitations and next task

This deployment is a synthetic-data demonstration with a frozen scenario clock. Routing and transport costs use the deterministic simulated fallback. AI explanations use deterministic templates because no external provider credentials were deployed. The health probe checks database connectivity and does not certify every business invariant.

The existing local synthetic database is shared with the hosted demo. Preview environments require separate provisioning. The public login uses the prototype's credentials flow. Operational authentication hardening and environment isolation require a subsequent release task.

The default 120-second hosted regression deadline has limited headroom for the combined cold-chain case. The acceptance diagnostic used a disclosed 300-second outer test budget and passed in 119.26 seconds. Local connection instability may still affect hosted test runs. The completed deployed smoke transfer is retained in append-only operational history.

The local build reports an ignored parent-directory lockfile. The database driver warns about future TLS-mode semantics. Vercel installation reports an unsupported ESLint release and package install-script notices, while its dependency audit reports zero vulnerabilities. These warnings remain visible in verification output.

Next recommended task is Phase 6B demo acceptance and environment isolation. A dedicated preview database and a network-aware hosted test profile would separate remote transport timing from fast local functional regression checks.
