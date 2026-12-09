# Security

MediBridge is a synthetic-data hackathon prototype. Please send vulnerability details privately to the repository owner through the event's private contact channel. Public issues should omit credentials, operational details and exploit payloads.

## Implemented controls

- Auth.js credentials authentication with hashed passwords and eight-hour JWT sessions. Active roles and facility memberships reload for protected requests. Session cookies use the framework's HTTPS security attributes.
- Server-side scope enforcement separates network candidate summaries from raw foreign inventory, ledger and audit details. Independent approval enforces separation of duties.
- Strict Zod request validation, mutation-origin checks and bounded 64 KiB JSON body reads. Oversized streams are cancelled.
- Inventory operations lock rows, recheck balances and atomically persist bucket deltas, ledger, audit, lifecycle and idempotency records. Stable locking protects concurrent reservations. Receipt references prevent duplicate deliveries under new request keys.
- Append-only database protection for ledger/events/audit. Corrections use compensating events.
- Process-local throttles allow 30 logins per normalized account/minute, 200 logins per worker/minute and 20 requests per user/expensive endpoint/minute. Identity storage is bounded.
- MIME-sniffing protection, frame denial, restricted frame/base/object CSP directives, referrer policy and disabled unused device permissions.
- AI accepts entity IDs, builds authoritative scoped facts server-side, redacts foreign batch details and verifies output. Currency-labelled costs must match structured minor-unit values. Provider failure and failed verification use deterministic fallback.
- Server-only credentials remain in ignored environments. The repository omits environment files, database dumps, build output, dependency trees and original Git history.

## Verification scope

The complete local suite exercised authentication, role/facility denial, separation of duties, concurrent stock protection, idempotency, dispatch/receipt/exception transitions and simulation isolation. Focused provider and currency regressions verify that a paise amount labelled as rupees is rejected while valid rupee/paise output is accepted. [Verification record](docs/SUBMISSION_VERIFICATION.md)

The final optimization report contains prior secret and generated-client scans, header checks and dependency-audit evidence. Submission-specific redacted scans and exact-value checks are reported separately. [Accepted-source report](docs/FINAL_OPTIMIZATION.md)

## Remaining boundaries

Throttles apply per process. AI checks use bounded numeric and pattern-based verification and need human review. Provider availability depends on credentials, quota and network. The current synthetic prototype has no patient-data integration, clinical validation or production security certification. Deployment-wide abuse controls and comprehensive penetration testing remain future work.

## Safe environment operations

Use separate local, preview and production databases and authentication secrets. Migrations use the direct Neon connection. Runtime uses its pooled TLS connection. Provision synthetic users only in a fresh explicitly designated demo database. The seed rejects production and preserves existing marked data on repeat execution.

The production shared privileged password stays private. Evaluator credential provisioning requires owner authorization and must preserve production inventory and history. [Evaluator provisioning](docs/security/EVALUATOR_PROVISIONING.md) · [Evaluator guide](docs/EVALUATOR_GUIDE.md)
