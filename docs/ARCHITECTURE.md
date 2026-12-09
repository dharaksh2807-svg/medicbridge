# MediBridge — Architecture

> Phase 0D: `IMPLEMENTATION_CONTRACT.md` is binding where earlier draft text conflicts. Phase 0C.3 verification was skipped by owner choice; see `PHASE_1_READINESS.md`.

## 1. Architectural style

Use a **modular monolith**: one Next.js App Router application, one PostgreSQL database, one Prisma data-access layer and clearly separated domain modules. Domain calculation modules are pure TypeScript where practical. No microservices or message broker are required for the prototype.

```text
Browser
  |
  v
Next.js App Router
  |-- UI / route handlers / server actions
  |-- Auth.js session + RBAC
  |-- Application services (use cases)
  |-- Domain modules (pure calculations)
  |-- Prisma repositories / transactions
  |
  v
Neon PostgreSQL

External adapters (optional)
  |-- Routing provider (OSRM-compatible)
  |-- Gemini explanation provider
  |-- Vercel deployment
```

## 2. Layer responsibilities

### Presentation
- Server and client components.
- Forms, tables, charts, maps and filters.
- Client-side validation for usability only; server validation remains authoritative.
- Never calculate authoritative stock or permissions in the browser.

### Application services
- Orchestrate use cases: receive stock, record consumption, propose transfer, approve, dispatch, receive, generate procurement proposal.
- Enforce transaction boundaries and call domain rules.
- Return DTOs, not Prisma models.

### Domain
Suggested modules:
- `facilities`
- `catalogue`
- `inventory`
- `consumption`
- `forecasting`
- `expiry`
- `emergency`
- `logistics/distance`
- `logistics/transport-time`
- `logistics/transport-cost`
- `redistribution`
- `procurement`
- `transfers`
- `simulation`
- `audit`
- `explanations`

Pure functions accept typed input and return typed results. No direct database, network or framework dependencies.

### Infrastructure
- Prisma client and repositories.
- Auth.js.
- Routing adapter.
- Optional LLM adapter.
- Logging and environment configuration.

## 3. Suggested source structure

```text
src/
  app/
    (auth)/
    (dashboard)/
    api/
  components/
    shared/
    dashboard/
    facilities/
    inventory/
    intelligence/
    logistics/
    redistribution/
    procurement/
    transfers/
  contracts/
    dto/
    schemas/
  domain/
    forecasting/
    expiry/
    emergency/
    logistics/
      distance/
      transport-time/
      transport-cost/
    redistribution/
    procurement/
    inventory/
    simulation/
  server/
    auth/
    db/
    permissions/
    repositories/
    services/
  lib/
prisma/
  schema.prisma
  migrations/
scripts/
  seed/
tests/
  unit/
  integration/
  scenarios/
docs/
```

Keep the existing scaffold if one exists; adapt paths rather than duplicating equivalent structures.

## 4. Source of truth and inventory consistency

PostgreSQL is the source of truth. The inventory transaction ledger is append-only. Do not use frontend-calculated totals as authoritative.

Use batch-level quantity buckets:
- `physicalQuantity`: physical units recorded at facility.
- `reservedQuantity`: subset of physical quantity allocated but not dispatched.
- `quarantinedQuantity`: subset blocked from use.
- `expiredQuantity`: subset no longer usable.
- `inTransitQuantity`: represented by transfer/shipment records, not donor or recipient on-hand.

For clarity and to avoid double counting, define:
`usableAvailable = physicalQuantity - reservedQuantity - quarantinedQuantity - expiredQuantity`
provided all quantities are disjoint subsets except reserved, which is a commitment against physical quantity. Enforce:
`0 <= reserved + quarantined + expired <= physicalQuantity`.
If the implementation chooses separate status-specific batch balances, document the equivalent invariant and do not mix conventions.

On dispatch:
- donor physical quantity decreases;
- donor reservation decreases;
- in-transit quantity on transfer/shipment increases.
On receipt:
- in-transit decreases;
- recipient physical quantity increases for accepted quantity.
On rejection/cancellation before dispatch:
- reservation is released.
On partial receipt:
- received quantity enters recipient stock; remaining quantity remains in transit or is resolved by an explicit exception action.

Every operation is an atomic database transaction plus an append-only ledger event.

## 5. Transaction and concurrency strategy

- Use Prisma `$transaction` for all multi-record stock/state changes.
- Locking: use an appropriate PostgreSQL row-lock strategy for affected inventory/batch rows where concurrent approvals could oversubscribe stock. If using optimistic concurrency, add a version field and retry/reject on conflict.
- Check available quantity inside the transaction, not before it only.
- Use unique idempotency keys for externally retried mutation requests.
- Add unique constraints for one ledger event per idempotent operation.
- Never allow a transfer state update without its required stock movement.
- Keep audit event and domain mutation in the same transaction where possible.

## 6. Authentication and authorisation

Auth.js provides authenticated identity. Map users to roles and facility scopes in the database. Centralise checks in server-side permission helpers.

Example policy:
- Admin: platform-wide management.
- Facility manager: assigned facility operations and scoped approvals.
- Inventory officer: assigned facility inventory mutations, no approval of own transfer request.
- Logistics coordinator: route/dispatch/receipt operations within assigned scope.
- Procurement officer: procurement proposals and purchase order workflow.
- Auditor: read-only scoped access.

UI visibility is not security. Every route handler/server action checks permission and facility scope.

## 7. External adapters and resilience

### Routing
Define `RoutingProvider` interface:
- `getRoute(origin, destination, options) -> RouteResult`
- Include provider name, retrieval time, distance, duration and provenance.
- OSRM-compatible provider is optional.
- Deterministic fixture provider is default for demo.
- Straight-line Haversine is a separate field and never substitutes silently for road distance.
- Map UI uses Leaflet with CARTO Positron base tiles, falls back cleanly to a coordinate-grid overlay or `SchematicNetworkFallback` when CDN/tiles are unavailable, and provides an accessible `NetworkListView` alternative.

### AI explanations
Define `ExplanationProvider` interface:
- Input is validated structured recommendation facts.
- Output is text plus source fact IDs / reason codes if supported.
- Template provider is always available.
- LLM provider is optional and cannot mutate business state.

## 8. API conventions

- Prefix: `/api/v1`.
- JSON request and response.
- Dates: ISO 8601 UTC strings.
- Quantities: integer base units unless catalogue explicitly defines fractional units.
- Currency: ISO 4217 code plus decimal amount; avoid floating-point monetary arithmetic in authoritative calculations. Use integer minor units or Prisma Decimal.
- IDs: UUID/CUID consistently; choose one in schema.
- Errors: `{ error: { code, message, details?, requestId } }`.
- Paginated list: `{ data, pagination: { page, pageSize, total } }`.
- Validate with Zod at API boundary.
- Return 401 unauthenticated, 403 forbidden, 404 missing/out-of-scope, 409 conflict, 422 domain validation, 500 unexpected.

## 9. Observability and audit

For the prototype:
- structured server logs with request ID;
- capture mutation actor, facility scope, entity, action, timestamp and reason;
- avoid logging secrets or sensitive user data;
- display data provenance (synthetic, simulated, provider-derived, estimated).

## 10. Deployment

- Vercel for Next.js.
- Neon PostgreSQL.
- Separate local, preview and production environment variables.
- Use pooled connection for runtime and direct connection for migrations where required by the chosen Prisma/Neon configuration.
- Run migrations as a controlled deployment step.
- Seed demo data only in an explicitly designated demo/development environment.
- No production patient data.


## 10. Approved Phase 0C.2 architecture contract
The following rules supersede conflicting draft statements above. The complete normative contract is `IMPLEMENTATION_CONTRACT.md`.

- IDs are UUID. Runtime uses Neon pooled URL; Prisma migration uses direct URL.
- Canonical roles: PLATFORM_ADMIN, FACILITY_MANAGER, INVENTORY_OFFICER, LOGISTICS_COORDINATOR, PROCUREMENT_OFFICER, AUDITOR. Role permissions are unioned within active facility memberships; platform admin is global. Network donor summaries are aggregated; raw ledgers and facility operational detail are facility-scoped.
- Inventory ledger rows require batchId and four signed integer bucket deltas. Buckets are disjoint subsets of physical; enforce nonnegative values and reserved + quarantined + expired <= physical. Consumption ledger and ConsumptionRecord are one transaction.
- Use IdempotencyRecord for request-level idempotency. Ledger/event key fields are non-unique correlation indexes because one request can write multiple batch rows.
- Transfer approval and reservation are one atomic PENDING_APPROVAL -> RESERVED transaction. Lock Transfer then MedicineBatch rows in stable ID order using PostgreSQL FOR UPDATE. Dispatch uses reserved TransferLineBatch allocations only.
- Reservation expiry uses injected clock/scenarioAsOf; no cron daemon. Cancellation is pre-dispatch only. Receipt stores good/damaged/discrepancy separately and supports close-exception.
- Remove InboundSupply; derive confirmed inbound from eligible TransferLineBatch and PurchaseOrderLine records via one helper.
- Redistribution uses expiry-aware daily FEFO projection, donor safety stock, recipient need at ETA, hard cold-chain limits, trip capacity caps and urgency-tier-first ordering.
- Money uses integer minor units, INR demo currency, and SIMULATED provenance. No application code was implemented in Phase 0C.2.
