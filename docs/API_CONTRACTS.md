# MediBridge — API Contracts

## Phase 4A operational transfer addendum

The owner resolved the Phase 4A state-list conflict in favor of the binding
lifecycle. Codex lead approves the concrete additive API/schema decisions in
[PHASE_4A_BACKEND.md](API_OPERATIONS.md) before shared implementation changes.
That addendum supplies strict mutation bodies, in-transit and reservation-extension
actions, verified per-delivery receipt identity, discrepancy closure, version
checks and scoped detail/list DTOs. No APPROVED or RECEIVED transfer state is added.

> Phase 0D: `IMPLEMENTATION_CONTRACT.md` is binding where earlier draft text conflicts. Phase 0C.3 verification was skipped by owner choice; see `PHASE_1_READINESS.md`.

**Base path:** `/api/v1`  
**Format:** JSON  
**Authentication:** Auth.js session; all mutation endpoints require authenticated, authorised user.  
**Validation:** Zod at API boundary.  
**Dates:** ISO 8601 UTC.  
**Pagination:** page-based for prototype.

## 1. Shared response shapes

### Success
```ts
type ApiSuccess<T> = { data: T; meta?: { requestId: string } };
type Paginated<T> = {
  data: T[];
  pagination: { page: number; pageSize: number; total: number };
};
```

### Error
```ts
type ApiError = {
  error: {
    code: string;
    message: string;
    details?: unknown;
    requestId: string;
  };
};
```

Common codes: `UNAUTHENTICATED`, `FORBIDDEN`, `NOT_FOUND`, `VALIDATION_ERROR`, `INSUFFICIENT_STOCK`, `INVALID_STATE_TRANSITION`, `IDEMPOTENCY_CONFLICT`, `CONCURRENT_MODIFICATION`, `PROVIDER_UNAVAILABLE`, `INTERNAL_ERROR`.

## 2. Shared DTOs

```ts
type UUID = string;
type ISODateTime = string;
type Quantity = number; // integer base units unless medicine says otherwise

type FacilityDTO = {
  id: UUID; code: string; name: string; type: string; status: string;
  latitude: number | null; longitude: number | null;
  address: string | null; storageCapabilities: string[];
};

type MedicineDTO = {
  id: UUID; canonicalCode: string; genericName: string; displayName: string;
  strength: string; dosageForm: string; unitOfMeasure: string;
  category: string; criticality: "CRITICAL" | "HIGH" | "NORMAL" | "LOW";
  storageRequirements: string[];
};

type InventoryPositionDTO = {
  facilityId: UUID; medicineId: UUID;
  physicalQuantity: Quantity; reservedQuantity: Quantity;
  quarantinedQuantity: Quantity; expiredQuantity: Quantity;
  usableAvailableQuantity: Quantity;
  inTransitInboundQuantity: Quantity;
  asOf: ISODateTime;
};

type BatchDTO = {
  id: UUID; facilityId: UUID; medicineId: UUID; batchNumber: string;
  expiryDate: string; qualityStatus: string; physicalQuantity: Quantity;
  reservedQuantity: Quantity; quarantinedQuantity: Quantity;
  expiredQuantity: Quantity; usableAvailableQuantity: Quantity;
};

type ForecastDTO = {
  facilityId: UUID; medicineId: UUID; method: "ROLLING_AVERAGE" | "EXPONENTIAL_SMOOTHING";
  averageDailyUsage: number; projectedStockoutAt: ISODateTime | null;
  daysOfSupply: number | null; safetyStockBreachAt: ISODateTime | null;
  horizonDays: number; dataQuality: "SUFFICIENT" | "LIMITED" | "INSUFFICIENT";
  assumptions: string[]; reasonCodes: string[];
};

type RouteDTO = {
  originFacilityId: UUID; destinationFacilityId: UUID;
  straightLineDistanceKm: number | null; roadDistanceKm: number | null;
  travelDurationMinutes: number | null;
  source: "OSRM" | "OTHER_PROVIDER" | "CACHE" | "SIMULATED" | "UNAVAILABLE";
  originalSource?: "OSRM" | "OTHER_PROVIDER" | "SIMULATED" | null;
  retrievedAt: ISODateTime | null;
};

type TransportEstimateDTO = {
  preparationMinutes: number; handlingMinutes: number;
  travelMinutes: number; receivingMinutes: number;
  totalEtaMinutes: number | null; expectedArrivalAt: ISODateTime | null;
  deliveryDeadlineAt: ISODateTime | null; deadlineMarginMinutes: number | null;
  feasibility: "ON_TIME" | "LATE" | "UNKNOWN";
};

type CostEstimateDTO = {
  currency: string; fixedVehicleMinor: number; distanceCostMinor: number;
  handlingCostMinor: number; specialHandlingMinor: number;
  coldChainCostMinor: number; totalCostMinor: number | null;
  costPerUnitMinor: number | null; source: "CONFIGURED_SIMULATION" | "QUOTE" | "INCOMPLETE";
};

type DonorCandidateDTO = {
  donorFacility: FacilityDTO; feasible: boolean; rejectionCodes: string[];
  transferableQuantity: Quantity; batchAllocations: Array<{ batchId: UUID; quantity: Quantity; expiryDate: string }>;
  route: RouteDTO; transport: TransportEstimateDTO; cost: CostEstimateDTO;
  rankScore: number | null; rankFactors: Record<string, number | string>;
};

type RecommendationDTO = {
  id: UUID; recipientFacilityId: UUID; medicineId: UUID;
  requiredQuantity: Quantity; predictedStockoutAt: ISODateTime | null;
  priority: "CRITICAL" | "HIGH" | "MODERATE" | "LOW";
  reasonCodes: string[]; candidates: DonorCandidateDTO[];
  createdAt: ISODateTime;
};

type TransferDTO = {
  id: UUID; code: string; donorFacilityId: UUID; recipientFacilityId: UUID;
  medicineId: UUID; status: string; proposedQuantity: Quantity;
  approvedQuantity: Quantity | null; dispatchedQuantity: Quantity | null;
  receivedQuantity: Quantity; requiredBy: ISODateTime | null;
  estimatedArrivalAt: ISODateTime | null;
};

type ProcurementRecommendationDTO = {
  facilityId: UUID; medicineId: UUID; usableAvailableQuantity: Quantity;
  projectedDemandDuringLeadTime: Quantity; confirmedInboundQuantity: Quantity;
  safetyStockQuantity: Quantity; suggestedOrderQuantity: Quantity;
  supplierId: UUID | null; estimatedCostMinor: number | null; currency: string | null;
  reasonCodes: string[];
};
```

## 3. Endpoint catalogue

### Facilities
- `GET /facilities?page=&pageSize=&q=&type=&status=` → `Paginated<FacilityDTO>`
- `GET /facilities/:id` → `ApiSuccess<FacilityDTO>`
- `POST /facilities` (admin) body `{ code, name, type, address?, latitude?, longitude?, timezone?, storageCapabilities? }`
- `PATCH /facilities/:id` (admin) partial facility fields.

### Medicines
- `GET /medicines?page=&pageSize=&q=&category=&criticality=`
- `GET /medicines/:id`
- `POST /medicines` (admin) body medicine master fields.
- `PATCH /medicines/:id` (admin).

### Inventory
- `GET /facilities/:facilityId/inventory?medicineId=&q=&page=&pageSize=` → paginated inventory positions.
- `GET /facilities/:facilityId/medicines/:medicineId/batches`
- `GET /batches/:batchId`
- `POST /inventory/receipts` body `{ facilityId, medicineId, batchNumber, expiryDate, quantity, reason, idempotencyKey }`
- `POST /inventory/consumption` body `{ facilityId, medicineId, batchAllocations: [{ batchId, quantity }], consumedAt, reason, idempotencyKey }`
- `POST /inventory/adjustments` body `{ facilityId, batchId, quantityDelta, reason, idempotencyKey }` (permission-gated; reason mandatory)
- `POST /batches/:batchId/quarantine` body `{ quantity, reason, idempotencyKey }`
- `POST /batches/:batchId/release-quarantine` body `{ quantity, reason, idempotencyKey }`

### Consumption and intelligence
- `GET /facilities/:facilityId/medicines/:medicineId/consumption?from=&to=&granularity=day`
- `GET /intelligence/stockout?facilityId=&medicineId=&priority=`
- `GET /intelligence/stockout/:facilityId/:medicineId`
- `GET /intelligence/expiry?facilityId=&withinDays=`
- `GET /intelligence/emergency?facilityId=&priority=`
- `POST /intelligence/recalculate` (scoped permission) body `{ facilityIds?: UUID[], medicineIds?: UUID[] }`; response `{ jobStatus: "COMPLETED", calculatedAt }` for synchronous prototype.

### Redistribution
- `POST /redistribution/recommendations` body `{ recipientFacilityId, medicineId, requiredQuantity?, requiredBy?, maxCandidates? }`
- Response `ApiSuccess<RecommendationDTO>`.
- `GET /redistribution/recommendations?status=&facilityId=`
- `GET /redistribution/recommendations/:id`
- `POST /redistribution/recommendations/:id/refresh` body `{}`.

### Logistics
- `POST /logistics/route-estimates` body `{ originFacilityId, destinationFacilityId, departureAt?, transportProfile? }` → route + provenance.
- `POST /logistics/transport-estimates` body `{ route, preparationMinutes, handlingMinutes, receivingMinutes, requiredBy? }`.
- `POST /logistics/cost-estimates` body `{ roadDistanceKm, quantity, currency, pricingProfileId, specialHandling?, coldChain? }`.

### Transfers
- `POST /transfers` body `{ recommendationId?, donorFacilityId, recipientFacilityId, medicineId, proposedQuantity, requiredBy?, reason }` → `TransferDTO` in `PROPOSED`.
- `POST /transfers/:id/submit` body `{ idempotencyKey }` → pending approval.
- `POST /transfers/:id/approve` body `{ approvedQuantity, note?, idempotencyKey }`.
- `POST /transfers/:id/reject` body `{ reason, idempotencyKey }`.
- `POST /transfers/:id/dispatch` body `{ dispatchedAt?, batchAllocations: [{ batchId, quantity }], note?, idempotencyKey }`.
- `POST /transfers/:id/receive` body `{ receivedAt?, batchReceipts: [{ transferLineBatchId, quantity, condition }], note?, idempotencyKey }`.
- `POST /transfers/:id/cancel` body `{ reason, idempotencyKey }`.
- `GET /transfers?facilityId=&status=&page=&pageSize=`
- `GET /transfers/:id` → transfer detail and event timeline.

### Procurement
- `GET /procurement/recommendations?facilityId=`
- `POST /procurement/recommendations/generate` body `{ facilityId, medicineIds?: UUID[] }`
- `POST /purchase-orders` body `{ facilityId, supplierId, lines: [{ medicineId, quantity, unitCostMinor }], currency, reason }`
- `POST /purchase-orders/:id/submit`
- `POST /purchase-orders/:id/approve`
- `POST /purchase-orders/:id/receive` body `{ lines: [{ lineId, quantity, batchNumber, expiryDate }], idempotencyKey }`
- `GET /purchase-orders/:id`

### Simulation, explanations and audit
- `POST /simulations` body `{ name, scenarioType, inputs }` → `SimulationRunDTO`; must not mutate operational inventory.
- `GET /simulations/:id`
- `POST /explanations` body `{ recommendationId?; transferId? }` → explanation from structured facts.
- `GET /audit-events?facilityId=&entityType=&entityId=&from=&to=&page=&pageSize=` (auditor/admin).

## 4. Mutation rules

- Every stock mutation requires idempotency key and reason.
- Server derives user and facility scope from session, never from trusted client claims.
- Quantity checks occur inside database transaction.
- Transfer approval checks separation of duties.
- Dispatch can only use approved/reserved allocations.
- Receipt cannot exceed dispatched-unreceived quantity.
- Procurement receipt creates batch and ledger receipt events.
- Simulation endpoints operate on copied input snapshots only.

## 5. Example error response

```json
{
  "error": {
    "code": "INSUFFICIENT_STOCK",
    "message": "The requested quantity exceeds eligible available stock.",
    "details": { "requested": 20, "available": 12 },
    "requestId": "req_example"
  }
}
```


## 7. Approved Phase 0C.2 API contract amendments (binding)
These amendments supersede conflicting endpoint/status/DTO statements above. Full transaction semantics are in `IMPLEMENTATION_CONTRACT.md`.

### Authorization
Canonical roles are PLATFORM_ADMIN, FACILITY_MANAGER, INVENTORY_OFFICER, LOGISTICS_COORDINATOR, PROCUREMENT_OFFICER, AUDITOR. Enforce facility scope server-side. Network donor candidate summaries are readable by authenticated roles but raw ledger/audit/batch details require facility membership or PLATFORM_ADMIN. Return 401 when unauthenticated and 403 when authenticated but unauthorized/out-of-scope. Add `GET /api/v1/facilities/:facilityId/ledger`.

### Mutation idempotency
Every stock/state mutation requires an Idempotency-Key (or documented body key) recorded in IdempotencyRecord with action/entity/requestHash. Exact retry returns current resource without reapplying; same key with different action/payload returns `409 IDEMPOTENCY_CONFLICT`. A single request may create multiple ledger rows; ledger idempotency key is not unique.

### Transfer amendments
- `POST /api/v1/transfers/:id/approve`: atomically locks Transfer and donor batches in stable ID order, validates eligibility and reserves FEFO allocations; transition PENDING_APPROVAL -> RESERVED. No intermediate APPROVED state.
- `POST /api/v1/transfers/:id/dispatch`: dispatches only previously reserved TransferLineBatch allocations; reject expired reservation with `422 RESERVATION_EXPIRED` based on injected clock.
- `POST /api/v1/transfers/:id/cancel`: pre-dispatch only; mandatory reason; atomically releases reservations. Post-dispatch cancellation returns `422 INVALID_STATE_TRANSITION`.
- `POST /api/v1/transfers/:id/receive`: per-line `{ transferLineBatchId, goodQuantity, damagedQuantity }`; damaged stock enters quarantine. Recipient batch expiry mismatch returns `409 BATCH_EXPIRY_MISMATCH`.
- Add `POST /api/v1/transfers/:id/close-exception`: mandatory reason; records remaining missing quantity as discrepancy and resolves corresponding in-transit balance.
- TransferLineBatch accounting enforces good + damaged + discrepancy <= dispatched. Inbound helper subtracts all three accounted quantities.

### Procurement separation
PROCUREMENT_OFFICER creates/submits purchase orders. Approval requires a different authorised approver (target FACILITY_MANAGER, PLATFORM_ADMIN or different PROCUREMENT_OFFICER); receipt into inventory requires target-facility INVENTORY_OFFICER/FACILITY_MANAGER or PLATFORM_ADMIN.


## 8. Phase 2A concrete backend contract

Codex lead approves the additive contracts in [PHASE_2A_BACKEND.md](API_OPERATIONS.md) for the explicitly requested Phase 2A implementation. The existing baseline routes and DTO fields are preserved. Supplier CRUD, purchase-order listing, dashboard aggregation, daily consumption response shapes and all required mutation reason/idempotency fields are specified there and in `src/contracts/core.ts`. Facility DTO adds optional `timezone`; medicine DTO adds optional `active`, always returned by the backend. These additions do not authorize redistribution or forecast implementation.

## 9. Phase 2L production intelligence contract

The owner authorized production intelligence integration following Phase 2K checkpoint `3f88e45`. The Codex lead approves the additive read models and query schemas in `src/contracts/intelligence.ts`. Existing canonical forecast fields are preserved. The concrete five-endpoint shapes, scope and role rules, null/unavailable fields and read-only recalculation behavior are recorded in `SUBMISSION_VERIFICATION.md`.

These routes connect persisted PostgreSQL inputs to the corrected forecasting, expiry and emergency engines. They preserve the approved inclusive facility-local expiry policy. Production screens disable mock fallback. Recipient matching, routing and valuation are explicit unavailable fields pending their respective integrations.

## 10. Phase 3H logistics & redistribution integration addendum

Codex lead approves the Phase 3H authenticated read-only advisory endpoints and contracts in `src/contracts/phase-three.ts`, `src/contracts/phase-three-responses.ts`, `src/contracts/logistics-views.ts`, and `src/contracts/redistribution-views.ts` on top of the frozen baseline DTOs:

- `GET /api/v1/logistics/network`: returns `LogisticsNetworkPayload` (`facilities`, `shortages`, `activeTransfers` scoped to user facilities with resolved distance/ETA and empty `waypoints: []` unless real road geometry exists, DB `transportProfiles`, `routingHealth`, `dataSource: "api"`, `Cache-Control: no-store`).
- `POST /api/v1/logistics/route-estimates`: strict `{ originFacilityId, destinationFacilityId, medicineId?, pricingProfileId?, departureAt? }` request validated via `logisticsRequestSchema` (rejecting client-supplied distance/cost overrides with `422`). Requires membership scope on `originFacilityId` OR `destinationFacilityId` (or `PLATFORM_ADMIN`); resolves persisted `RouteCache` entries (retaining `source: "CACHE"` and `originalSource`), optional `OSRM_BASE_URL` provider, or deterministic simulated fixtures. Future `departureAt` returns `422 DEPARTURE_UNAVAILABLE`.
- `POST /api/v1/logistics/transport-estimates` & `POST /api/v1/logistics/cost-estimates`: strict `logisticsRequestSchema` requiring `medicineId` (`422`) and `destinationFacilityId` scope (`403`). Derives storage requirements, FEFO transferable quantity, cold-chain constraints, and simulated INR costs strictly server-side from database snapshots.
- `GET /api/v1/redistribution/recommendations`, `GET /api/v1/redistribution/recommendations/:id`, `POST /api/v1/redistribution/recommendations`, `POST /api/v1/redistribution/recommendations/:id/refresh`, `POST /api/v1/redistribution/recommendations/:id/revalidate`, and `POST /api/v1/explanations`:
  - Enforce authentication (`401`) and recipient facility scope (`403`); `POST /recommendations` and `POST /revalidate` enforce `propose` transfer authority (`403` for read-only roles such as `AUDITOR`).
  - Redact raw foreign donor `batchAllocations` and `batchDetails` (`[]`) whenever the donor facility is outside the actor's facility scope while preserving aggregate candidate feasibility, safety stock, INR cost, expiry rescue totals, and ranking scores.
  - Enforce advisory safety gates on `/revalidate` (`409 RECOMMENDATION_INELIGIBLE` when exceeding feasible quantity; `422 HUMAN_REVIEW_REQUIRED` when safety or transport evidence requires human review).
  - Remain strictly non-mutating with `operationsAvailable: false`; transfer proposal submission, approval, dispatch, and receipt mutations remain deferred to Phase 4.


## Phase 5A local integration bindings

The Codex lead approved the following presentation binding during local acceptance on December 8, 2026. Existing operational mutation contracts and schemas continue to govern the mounted clients.

- `GET /api/v1/dashboard/executive` accepts `horizonDays` of 7, 14 or 30, `criticality` of ALL, CRITICAL, HIGH, NORMAL or LOW, and optional UUID `facilityId`. It returns the standard success envelope containing the executive dashboard view model. Authentication and active facility scope are enforced through the existing operational and intelligence services. Counts and chart points come from persisted synthetic records and deterministic calculations. Unsupported health percentages and donor surplus are null. Historical activity is explicitly unavailable. `unavailableCalculationCount` identifies incomplete calculation coverage. The component isolates responses by the current facility, horizon and criticality selection.
- Procurement recommendation list, detail and generation routes now use the Phase 4D engine over scoped PostgreSQL snapshots. Recommendation IDs are deterministic facility-medicine view identities. Generation recalculates guidance and does not create purchase orders or change inventory. Existing PO APIs retain authorization, separation of duties and idempotency enforcement.
- `POST /api/v1/explanations` accepts exactly one authoritative UUID `recommendationId` or `transferId`, plus optional AUTO or DETERMINISTIC_ONLY `mode`. Client fact bundles are rejected. The response preserves Phase 3H `provider`, `text` and `facts.asOf`, alongside the Phase 4E structured output. Stock and forecast facts come from server calculations. Donor batch details require donor membership. Transfer explanations containing recipient stock require recipient membership. Cache lookup follows fresh authorization and uses the redacted facts, model and current facility visibility scope.
- Simulation list/detail are creator-scoped, with platform-admin access. Saved snapshots also require current membership in every included facility. Execution uses authorized snapshots and persists only `SimulationRun`. Confirmed inbound remaining comes from the canonical helper. Inbound with missing ETA is excluded from simulated arrivals. The current engine accepts one facility-local scenario date, so requests spanning different local dates are rejected explicitly.

No Prisma schema, migration, shared operational DTO or transfer lifecycle changes were needed for these bindings.
