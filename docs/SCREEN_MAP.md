# MediBridge — Complete Application Screen Map & Architecture

> Phase 0D: `IMPLEMENTATION_CONTRACT.md` is binding where earlier draft text conflicts. Phase 0C.3 verification was skipped by owner choice; see `PHASE_1_READINESS.md`.

**Status:** Phase 0B Draft — Pending Phase 0A Contract Reconciliation
**Scope:** Complete Navigation Tree, Page Hierarchy, Screen-by-Screen Architecture (all 12 required attributes), RBAC Permission Matrix, Modal/Drawer Inventory, User Journeys, Complete Transfer Lifecycle Coverage, and Implementation Order
**Target Stack:** Next.js App Router, TypeScript, PostgreSQL (Neon) + Prisma, Auth.js, Tailwind CSS, shadcn/ui, Recharts, Leaflet
**Architectural Grounding:** MediBridge Global Project Context & Feature Scope. **Dependency Notice:** Phase 0A documentation (`docs/PROJECT_SPEC.md`, `docs/ARCHITECTURE.md`, database schema, and API specification) was not present in this workspace. No database table names or API endpoint paths have been fabricated; all data and API dependencies are specified by logical capability and tagged `[Pending Phase 0A Contract]` for strict reconciliation once Phase 0A files are available.

## 1. Complete Navigation Tree & Page Hierarchy

Public authentication routes live under `app/(auth)/`. All authenticated operational screens live under `app/(app)/` inside a shared persistent layout (`Sidebar`, `TopHeader`, `GlobalFilterProvider`, `CommandPalette`, `AiContextualDrawer`, `NotificationPopover`).

| Level | Navigation Group | Screen ID | Screen Name | Route Path | 
| ----- | ----- | ----- | ----- | ----- | 
| Public | Authentication | `S-00A` | Sign In | `/login` | 
| Public / First-Run | Onboarding | `S-00B` | Role & Facility Scope Onboarding | `/onboarding` | 
| Domain 1 | Command | `S-01` | Operational Dashboard | `/dashboard` | 
| Domain 1 | Command | `S-02` | Emergency Intelligence | `/intelligence/emergency` | 
| Domain 1 | Command | `S-20` | Notifications & Alerts Center | `/notifications` | 
| Domain 2 | Network & Inventory | `S-03` | Facility & Organization Directory | `/facilities` | 
| Domain 2 | Network & Inventory (Child) | `S-04` | Facility Detail | `/facilities/[facilityId]` | 
| Domain 2 | Network & Inventory | `S-05` | Medicine Catalogue | `/medicines` | 
| Domain 2 | Network & Inventory | `S-06` | Inventory & Transaction Ledger Hub | `/inventory` | 
| Domain 2 | Network & Inventory (Child) | `S-07` | Batch Detail & Genealogy | `/inventory/batches/[batchId]` | 
| Domain 3 | Predictive Intelligence | `S-08` | Stockout Intelligence & Forecasting | `/intelligence/stockouts` | 
| Domain 3 | Predictive Intelligence | `S-09` | Expiry Intelligence & FEFO | `/intelligence/expiry` | 
| Domain 4 | Redistribution & Logistics | `S-10` | Redistribution Centre | `/redistribution` | 
| Domain 4 | Redistribution & Logistics | `S-11` | Logistics Network Map | `/logistics/map` | 
| Domain 4 | Redistribution & Logistics | `S-12` | Transportation Comparison | `/logistics/transport` | 
| Domain 4 | Redistribution & Logistics | `S-13` | Transfers & Tracking Pipeline | `/transfers` | 
| Domain 4 | Redistribution & Logistics (Child) | `S-13B` | Create Transfer Request | `/transfers/new` | 
| Domain 4 | Redistribution & Logistics (Child) | `S-14` | Transfer Detail, Dispatch & Receipt | `/transfers/[transferId]` | 
| Domain 4 | Redistribution & Logistics | `S-15` | Procurement Centre | `/procurement` | 
| Domain 5 | Decision Support & Governance | `S-16` | AI Decision Assistant | `/assistant` | 
| Domain 5 | Decision Support & Governance | `S-17` | Scenario Simulator | `/simulator` | 
| Domain 5 | Decision Support & Governance | `S-18` | Analytics & Audit Logs | `/analytics` | 
| Domain 5 | Decision Support & Governance | `S-19` | Administration & Settings | `/admin` | 
| System | Boundary States | `S-ERR` | Access Denied (`403`), Not Found (`404`), Error (`500`) | Next.js `forbidden` / `not-found` / `error` | 

## 2. Role-to-Screen Permission Matrix

Roles are enforced server-side via Auth.js and reflected visually in navigation and action controls. *(Exact role enum identifiers to be verified against Phase 0A.)*

| Screen ID & Route | System Admin | Regional Supply Coordinator | Facility Pharmacist | Logistics Officer | Read-Only Auditor | 
| ----- | ----- | ----- | ----- | ----- | ----- | 
| `S-00A` `/login` | Public | Public | Public | Public | Public | 
| `S-00B` `/onboarding` | First Login | First Login | First Login | First Login | First Login | 
| `S-01` `/dashboard` | Full | Full | Facility-Scoped + Network Summary | Full | Read-Only | 
| `S-02` `/intelligence/emergency` | Full | Full + Escalate | View Facility + Request | View Logistics | Read-Only | 
| `S-20` `/notifications` | Full | Full | Facility-Scoped | Logistics-Scoped | Read-Only | 
| `S-03` `/facilities` | Full CRUD | Full CRUD | View All | View All | Read-Only | 
| `S-04` `/facilities/[facilityId]` | Full CRUD | Full CRUD | View All / Own Facility Ops | View All | Read-Only | 
| `S-05` `/medicines` | Full CRUD | Full CRUD | View | View | Read-Only | 
| `S-06` `/inventory` | Full + Ledger | View All + Log Tx | Full Own Facility | View Reserved | Read-Only | 
| `S-07` `/inventory/batches/[batchId]` | Full | View + Propose | Full Own + Quarantine | View Reserved | Read-Only | 
| `S-08` `/intelligence/stockouts` | Full + Recalc | Full + Recalc | View Own + Network | View | Read-Only | 
| `S-09` `/intelligence/expiry` | Full | Full + Propose | Full Own + Quarantine | View | Read-Only | 
| `S-10` `/redistribution` | Full | Full + Draft Transfer | View / Propose Own Surplus | View Routes | Read-Only | 
| `S-11` `/logistics/map` | Full | Full | View | Full | Read-Only | 
| `S-12` `/logistics/transport` | Full | Full + Draft Transfer | View | Full | Read-Only | 
| `S-13` `/transfers` | Full + Approve | Approve / Reject / Create | Request / Track Own | Dispatch / Track | Read-Only | 
| `S-13B` `/transfers/new` | Create | Create | Create (Own Facility) | Hidden (`403`) | Hidden (`403`) | 
| `S-14` `/transfers/[transferId]` | Full Lifecycle | Approve / Reject / Cancel | Confirm Receipt / Own Dispatch | Dispatch / Transit Updates | Read-Only | 
| `S-15` `/procurement` | Full | Full + Submit Req | View / Request | View | Read-Only | 
| `S-16` `/assistant` | Full (Advisory) | Full (Advisory) | Full (Scoped Advisory) | Full (Advisory) | Read-Only | 
| `S-17` `/simulator` | Full | Full | View / Run Local | Run Logistics | Read-Only | 
| `S-18` `/analytics` | Full + Export | Full + Export | Facility Analytics | Logistics Analytics | Full + Export | 
| `S-19` `/admin` | Full | Hidden (`403`) | Hidden (`403`) | Hidden (`403`) | Hidden (`403`) | 

## 3. Screen-by-Screen Architecture Specification

Every screen below defines all 12 required architectural attributes: **Screen ID, Name, Route, Roles/Permissions, Purpose, Main Components, Available Actions, Navigation Destinations, Required Data, API Dependencies, Important States, and Related Workflows**.

### `S-00A` — Sign In (`/login`)

* **Roles & Permissions:** Unauthenticated public access (authenticated users redirect to `/dashboard`).

* **Purpose:** Authenticate users via Auth.js and establish role and facility scope in session.

* **Main Components:** `AuthCard`, `CredentialsSignInForm`, `SyntheticDemoNotice`, `InlineAuthErrorAlert`.

* **Available Actions:** Submit credentials / SSO sign-in.

* **Navigation Destinations:** `/onboarding` (first-time login) or `/dashboard` (`S-01`).

* **Required Data:** Auth session state, configured identity providers.

* **API Dependencies:** `[Pending Phase 0A Contract: Auth.js session & sign-in handler]`.

* **Important States:** Loading submit button, invalid credentials error, suspended account error, session-expired notice.

* **Related Workflows:** Authentication & Onboarding Flow.

### `S-00B` — Role & Facility Scope Onboarding (`/onboarding`)

* **Roles & Permissions:** Authenticated first-login users.

* **Purpose:** Confirm assigned role, default facility/region filter scope, and synthetic-data operational notice before entering command views.

* **Main Components:** `OnboardingStepperCard`, `RolePermissionSummary`, `DefaultFacilitySelector`, `ConfirmAndContinueCTA`.

* **Available Actions:** Confirm default workspace scope and acknowledge operational rules.

* **Navigation Destinations:** `/dashboard` (`S-01`).

* **Required Data:** Authenticated user profile, assigned role, accessible facilities/organizations.

* **API Dependencies:** `[Pending Phase 0A Contract: User profile & preferences update]`.

* **Important States:** Loading profile, validation error if facility scope required but unset.

* **Related Workflows:** Authentication & Onboarding Flow.

### `S-01` — Operational Dashboard (`/dashboard`)

* **Roles & Permissions:** All authenticated roles (scoped for Facility Pharmacist; read-only for Auditor).

* **Purpose:** Executive single-pane operational overview of stockout risks, expiry exposure, redistribution impact, transfer pipeline, and network health.

* **Main Components:** `EmergencyAlertBanner`, `KpiStatCard` (x5), `PriorityActionQueueCard`, `NetworkMiniMap`, `TransferPipelineSummary`, `DemandSupplyAreaChart`, `ExpiryBucketBarChart`, `RecentAuditTimeline`.

* **Available Actions:** Filter globally, switch queue tabs, open row inspection drawer, launch AI explanation drawer, navigate to filtered deep views.

* **Navigation Destinations:** `S-02`, `S-08`, `S-09`, `S-10`, `S-11`, `S-13`, `S-14`, `S-15`, `S-17`, `S-18`.

* **Required Data:** Aggregated KPI counts, top urgent risks, network geo-nodes, active transfer counts, 14-day demand vs. supply series, expiry horizon buckets, recent audit events.

* **API Dependencies:** `[Pending Phase 0A Contract: Dashboard summary aggregator, Forecast summary, Active transfers summary, Audit feed]`.

* **Important States:** Healthy/zero-risk empty state, per-widget skeleton loaders, isolated widget error fallback, OSRM simulated-fallback indicator.

* **Related Workflows:** Flow A (Stockout -> Redistribution), Flow B (Expiry -> Surplus), Emergency Triage.

### `S-02` — Emergency Intelligence (`/intelligence/emergency`)

* **Roles & Permissions:** All authenticated roles; Escalate/Fast-Track actions restricted to Admin & Coordinator (Pharmacist can request).

* **Purpose:** Priority-rank imminent life-saving shortages against hard delivery deadlines and verify whether any donor can beat the deadline.

* **Main Components:** `TriageHeader`, `PriorityTierCards`, `EmergencyQueueTable`, `EmergencyTriagePanel`, `DeliveryDeadlineTimeline`, `CandidateDonorQuickMatchList`, `AiTriageBriefCard`.

* **Available Actions:** Inspect deterministic priority score breakdown, fast-track transfer request, escalate to procurement, open AI triage brief, compare routes.

* **Navigation Destinations:** `S-13B` (`/transfers/new?priority=emergency&...`), `S-12` (`/logistics/transport`), `S-15` (`/procurement`), `S-04` (`/facilities/[id]`).

* **Required Data:** Priority-scored shortages, essentiality weights, hard delivery deadlines, top feasible donor routes/ETAs/costs, routing engine health status.

* **API Dependencies:** `[Pending Phase 0A Contract: Emergency prioritization query, Feasibility/ETA evaluation, AI explanation service]`.

* **Important States:** Zero-emergencies emerald state, deadline-breach warning, OSRM simulated-fallback banner, loading skeletons.

* **Related Workflows:** Flow A (Emergency Stockout -> Fast-Track Transfer), Flow C (Deadline Breach -> Procurement).

### `S-03` — Facility & Organization Directory (`/facilities`)

* **Roles & Permissions:** All authenticated roles view; Admin & Coordinator create/edit facilities and organizations.

* **Purpose:** Manage and browse organizations, hospitals, clinics, pharmacies, and regional depots with risk and cold-chain visibility.

* **Main Components:** `OrganizationFacilityTabs`, `FacilityTypeSummaryStrip`, `FacilityDataTable`, `SplitMapPanel`, `FacilityCreateEditModal`.

* **Available Actions:** Search/filter facilities, toggle Table/Split Map view, create/edit facility or organization, jump to facility inventory.

* **Navigation Destinations:** `S-04` (`/facilities/[facilityId]`), `S-06` (`/inventory?facilityId=...`), `S-11` (`/logistics/map?facilityId=...`).

* **Required Data:** Organizations, facility registry (type, coordinates, cold-chain, capacity), aggregated risk/surplus counts per facility.

* **API Dependencies:** `[Pending Phase 0A Contract: Organizations list/CRUD, Facilities list/CRUD with health metrics]`.

* **Important States:** Filtered empty state, unseeded Admin state, modal validation errors, loading skeletons.

* **Related Workflows:** Network Onboarding, Facility Stock Audit.

### `S-04` — Facility Detail (`/facilities/[facilityId]`)

* **Roles & Permissions:** All authenticated roles view; Admin/Coordinator edit metadata; Facility Pharmacist logs transactions and requests transfers for own facility.

* **Purpose:** Complete single-facility operational command view covering profile, location, batch inventory, consumption forecast, transfers, and audit ledger.

* **Main Components:** `FacilityProfileHeader`, `FacilityHealthKpis`, `FacilityLocationMiniMap`, `FacilityInventoryTable`, `ConsumptionTrendChart`, `FacilityTransfersList`, `FacilityLedgerTable`.

* **Available Actions:** Edit facility, log inventory transaction, initiate transfer request, switch operational tabs, inspect batch detail.

* **Navigation Destinations:** `S-03`, `S-07` (`/inventory/batches/[batchId]`), `S-13B` (`/transfers/new`), `S-14` (`/transfers/[transferId]`).

* **Required Data:** Facility profile, active batches, 90-day consumption & forecast series, inbound/outbound transfers, facility transaction ledger.

* **API Dependencies:** `[Pending Phase 0A Contract: Facility detail, Facility batches, Consumption/forecast series, Facility transfers, Facility ledger]`.

* **Important States:** `404 Facility Not Found`, per-tab empty/loading/error states.

* **Related Workflows:** Facility Inventory Management, Flow A, Flow B.

### `S-05` — Medicine Catalogue (`/medicines`)

* **Roles & Permissions:** All authenticated roles view; Admin & Coordinator create/edit catalogue records.

* **Purpose:** Authoritative master catalogue of essential medicines, formulations, cold-chain/storage rules, and network stock distribution.

* **Main Components:** `MedicineCatalogueTable`, `EssentialityBadge`, `ColdChainBadge`, `MedicineDetailDrawer`, `MedicineDistributionChart`, `MedicineFormModal`.

* **Available Actions:** Search/filter medicines, inspect facility-by-facility distribution in drawer, add/edit medicine, export CSV, jump to batches.

* **Navigation Destinations:** `S-06` (`/inventory?medicineId=...`), `S-08` (`/intelligence/stockouts?medicineId=...`), `S-10` (`/redistribution?medicineId=...`).

* **Required Data:** Medicine catalogue records, storage/essentiality metadata, aggregated network stock & risk counts per medicine.

* **API Dependencies:** `[Pending Phase 0A Contract: Medicine catalogue list/CRUD, Medicine network distribution query]`.

* **Important States:** Empty search state, duplicate-code validation error, loading skeletons.

* **Related Workflows:** Catalogue Governance, Batch Receipt Entry.

### `S-06` — Inventory & Transaction Ledger Hub (`/inventory`)

* **Roles & Permissions:** All view (Logistics sees reserved/transferable); Admin, Coordinator, and Facility Pharmacist (own facility) log validated ledger transactions.

* **Purpose:** FEFO-ordered batch inventory management and immutable, auditable inventory transaction ledger.

* **Main Components:** `InventoryTabs` (`Batch Inventory` | `Transaction Ledger`), `InventorySummaryBar`, `BatchInventoryTable`, `FefoPriorityBadge`, `TransactionLedgerTable`, `LogTransactionModal`.

* **Available Actions:** Log Receipt / Dispense / Adjustment / Disposal transaction, switch to Ledger tab, inspect batch detail, filter by expiry/status.

* **Navigation Destinations:** `S-07` (`/inventory/batches/[batchId]`), `S-04` (`/facilities/[id]`), `S-14` (`/transfers/[id]`).

* **Required Data:** Batch stock records (on-hand, reserved, available, expiry, FEFO rank), immutable transaction ledger rows.

* **API Dependencies:** `[Pending Phase 0A Contract: Batch inventory query, Transaction ledger query, Create ledger transaction mutation]`.

* **Important States:** Non-negative stock validation error, reservation-conflict error, empty filter state, loading skeletons.

* **Related Workflows:** Inventory Auditing, FEFO Dispensing, Transfer Reconciliation.

### `S-07` — Batch Detail & Genealogy (`/inventory/batches/[batchId]`)

* **Roles & Permissions:** All view; Admin & own-facility Pharmacist quarantine or adjust; Coordinator proposes surplus transfer.

* **Purpose:** Inspect single-batch lifecycle, available vs. reserved allocation, FEFO rank, and every immutable ledger movement.

* **Main Components:** `BatchHeader`, `FefoStatusBanner`, `QuantityAllocationBar`, `BatchAuditLedger`, `QuarantineBatchModal`.

* **Available Actions:** Quarantine batch (with reason), log adjustment, propose surplus redistribution.

* **Navigation Destinations:** `S-06`, `S-04`, `S-10` (`/redistribution?donorBatchId=...`), `S-14`.

* **Required Data:** Batch metadata, FEFO rank, active transfer reservations, batch ledger history.

* **API Dependencies:** `[Pending Phase 0A Contract: Batch detail, Batch ledger history, Quarantine/adjust batch mutation]`.

* **Important States:** `404 Batch Not Found`, `403 Restricted Facility`, depleted/expired read-only banner.

* **Related Workflows:** Flow B (Expiry Prevention), Batch Quarantine & Audit.

### `S-08` — Stockout Intelligence & Forecasting (`/intelligence/stockouts`)

* **Roles & Permissions:** All view; Admin & Coordinator trigger deterministic forecast recalculation.

* **Purpose:** Identify projected stockouts using deterministic rolling average / exponential smoothing forecasts and surface hard delivery deadlines.

* **Main Components:** `ForecastModelPill`, `SeverityKpiStrip`, `StockoutRiskTable`, `ForecastBurnDownChart`, `FormulaBreakdownCard`, `AiRiskExplanationCard`.

* **Available Actions:** Inspect burn-down curve and formula inputs, compare rolling average vs. exponential smoothing, trigger forecast run, request AI explanation, find donors or escalate to procurement.

* **Navigation Destinations:** `S-10` (`/redistribution?recipientFacilityId=...&medicineId=...`), `S-15` (`/procurement`), `S-04`.

* **Required Data:** Deterministic demand forecasts, current available stock, safety stock thresholds, projected stockout dates, delivery deadlines, 30-day actual consumption.

* **API Dependencies:** `[Pending Phase 0A Contract: Stockout risk list, Deterministic forecast detail/recalc, AI explanation service]`.

* **Important States:** Insufficient history (`< 7d`) fallback warning, zero-stockout healthy state, loading skeletons.

* **Related Workflows:** Flow A (Stockout -> Redistribution), Flow C (Unfeasible -> Procurement).

### `S-09` — Expiry Intelligence & FEFO (`/intelligence/expiry`)

* **Roles & Permissions:** All view; Coordinator/Admin propose bulk surplus redistribution; Pharmacist quarantines expired stock.

* **Purpose:** Prevent medicine waste by forecasting unconsumed expiring stock before expiry and flagging FEFO compliance violations.

* **Main Components:** `ExpiryHorizonKpis`, `ExpiryHorizonChart`, `FefoComplianceSummaryCard`, `ExpiringBatchTable`, `QuarantineOrDisposeModal`.

* **Available Actions:** Filter by expiry window or waste risk, bulk-select surplus batches for redistribution, quarantine expired batches, inspect batch detail.

* **Navigation Destinations:** `S-07` (`/inventory/batches/[batchId]`), `S-10` (`/redistribution?donorBatchId=...`).

* **Required Data:** Expiring batches, forecasted local consumption before expiry, projected waste units, FEFO violation flags.

* **API Dependencies:** `[Pending Phase 0A Contract: Expiry intelligence & waste-risk query, Batch quarantine mutation]`.

* **Important States:** Missing consumption history fallback (raw countdown only), empty window state, loading skeletons.

* **Related Workflows:** Flow B (Expiry Waste Prevention -> Surplus Donation).

### `S-10` — Redistribution Centre (`/redistribution`)

* **Roles & Permissions:** All view; Admin & Coordinator run optimization and draft transfers; Pharmacist proposes own-facility surplus.

* **Purpose:** Deterministic donor-recipient matching and multi-objective optimization balancing distance, ETA, expiry savings, donor safety stock, and transport cost.

* **Main Components:** `OptimizationObjectiveTabs`, `ImpactKpiStrip`, `RecommendationRankTable`, `MatchInspectorPanel`, `FeasibilityChecklist`, `BeforeAfterCoverChart`, `AiExplanationPanel`.

* **Available Actions:** Run deterministic optimization pass, switch optimization objective, adjust quantity within safe bounds, compare alternative donors, create transfer request, view AI rationale.

* **Navigation Destinations:** `S-12` (`/logistics/transport`), `S-13B` (`/transfers/new?recommendationId=...`), `S-14`, `S-15` (`/procurement`).

* **Required Data:** Deterministic redistribution recommendations, donor/recipient before/after cover, FEFO batches, route distance/ETA/cost, feasibility flags.

* **API Dependencies:** `[Pending Phase 0A Contract: Redistribution optimization run/list, AI explanation service, Create transfer mutation]`.

* **Important States:** Stale-ledger conflict alert, no-feasible-match empty state (links to Procurement), OSRM fallback badge, loading overlay.

* **Related Workflows:** Flow A, Flow B, Flow C.

### `S-11` — Logistics Network Map (`/logistics/map`)

* **Roles & Permissions:** All authenticated roles view; Coordinator/Logistics/Admin inspect full corridor controls.

* **Purpose:** Interactive geospatial visualization of facilities, stockout/surplus clusters, active transfer routes, and distance/ETA corridors.

* **Main Components:** `InteractiveLeafletMap` (SSR-disabled), `MapLayerControlPanel`, `FacilityMarkerCluster`, `RoutePolylineLayer`, `MapLegendCard`, `MapEntityInspectorDrawer`, `RoutingAdapterHealthBadge`.

* **Available Actions:** Toggle layers, inspect facility or route polyline, measure point-to-point distance/ETA/cost between any two facilities, switch to accessible list view.

* **Navigation Destinations:** `S-04` (`/facilities/[id]`), `S-12` (`/logistics/transport`), `S-14` (`/transfers/[id]`).

* **Required Data:** Facility coordinates & worst risk tier, active/recommended route polylines, distance/ETA/cost summaries, OSRM health state.

* **API Dependencies:** `[Pending Phase 0A Contract: Geo-network snapshot, Point-to-point route evaluation]`.

* **Important States:** Tile-load failure schematic fallback, OSRM simulated-fallback dashed route indicator, empty filter toast, loading canvas.

* **Related Workflows:** Distance & Route Verification, Live Transfer Monitoring.

### `S-12` — Transportation Comparison (`/logistics/transport`)

* **Roles & Permissions:** All view; Admin, Coordinator, and Logistics evaluate options; Admin/Coordinator draft transfers.

* **Purpose:** Side-by-side deterministic evaluation of candidate donors, road routes, vehicle/cold-chain modes, ETAs vs. deadlines, and itemized transport costs.

* **Main Components:** `RouteEvaluationQueryBar`, `RoutingStatusBanner`, `CandidateOptionComparisonCards`, `TimeVsCostChart`, `TransportCostBreakdownTable`.

* **Available Actions:** Change recipient need/quantity/dispatch time/vehicle mode, filter by deadline feasibility, compare OSRM vs. simulated baseline, select option to draft transfer.

* **Navigation Destinations:** `S-13B` (`/transfers/new?donorId=...&routeOption=...`), `S-11` (`/logistics/map`), `S-15` (`/procurement`).

* **Required Data:** Candidate donor routes, Haversine & OSRM road distances, transit times, handling buffers, delivery deadline, itemized cost components.

* **API Dependencies:** `[Pending Phase 0A Contract: Multi-route ETA & transport cost comparison query]`.

* **Important States:** Unselected query empty state, deadline-breach warning, cold-chain vehicle mismatch block, OSRM fallback banner.

* **Related Workflows:** Flow A (Route Selection), Four-Dimension Trade-Off Analysis.

### `S-13` — Transfers & Tracking Pipeline (`/transfers`)

* **Roles & Permissions:** All view; Admin & Coordinator approve/reject; Pharmacist requests/tracks own; Logistics dispatches/tracks.

* **Purpose:** Central transfer approval queue and end-to-end lifecycle tracking table/pipeline across all facilities.

* **Main Components:** `TransferStatusTabs`, `TransferPipelineTable`, `SlaCountdownCell`, `ApproveRejectModal`.

* **Available Actions:** Filter by lifecycle stage/priority/SLA, approve or reject pending requests, open transfer detail, start new transfer request.

* **Navigation Destinations:** `S-13B` (`/transfers/new`), `S-14` (`/transfers/[transferId]`).

* **Required Data:** Paginated transfer records, lifecycle counts, SLA status, donor/recipient/medicine summaries.

* **API Dependencies:** `[Pending Phase 0A Contract: Transfers list & status counts, Approve/Reject transfer mutations]`.

* **Important States:** Per-tab empty states, concurrency conflict error, loading skeletons.

* **Related Workflows:** Complete Transfer Lifecycle.

### `S-13B` — Create Transfer Request (`/transfers/new`)

* **Roles & Permissions:** Admin, Regional Coordinator, Facility Pharmacist (own facility). Logistics & Auditor receive `403`.

* **Purpose:** Guided, server-validated transfer request creation bridging intelligence screens (Stockout, Emergency, Redistribution, Transport Comparison) into the formal approval pipeline without gaps.

* **Main Components:** `CreateTransferStepperForm`, `FefoBatchSelector`, `RouteEtaCostPreviewCard`, `ColdChainCompatibilityGuard`, `SubmitTransferCTA`.

* **Available Actions:** Select recipient need, choose donor & FEFO batch(es), verify quantity against donor safety floor, select vehicle/cold-chain mode, review deterministic ETA/cost, submit request.

* **Navigation Destinations:** `S-14` (`/transfers/[newTransferId]`) on success; `S-13` (`/transfers`) on cancel.

* **Required Data:** Accessible facilities, available unreserved FEFO batches, deterministic route/ETA/cost preview, cold-chain requirements.

* **API Dependencies:** `[Pending Phase 0A Contract: Available donor batches query, Route/ETA/cost preview, Create transfer request mutation]`.

* **Important States:** Pre-populated from URL query params, donor safety-floor warning, cold-chain mismatch block, server validation errors.

* **Related Workflows:** Complete Transfer Lifecycle (Step 1: Request).

### `S-14` — Transfer Detail, Dispatch & Receipt (`/transfers/[transferId]`)

* **Roles & Permissions:** All view; Coordinator/Admin approve/reject/cancel; Donor Pharmacist/Logistics mark dispatched & update transit; Recipient Pharmacist confirms final receipt & reconciliation.

* **Purpose:** Single authoritative screen managing the full post-request lifecycle: Approval -> Preparation -> Dispatch Handoff -> Live Transit Tracking -> Final Receipt & Ledger Reconciliation.

* **Main Components:** `TransferHeaderActionBar`, `TransferLifecycleStepper`, `TransferRouteMap` (Leaflet), `BatchManifestTable`, `SlaDeadlineCard`, `ApproveRejectModal`, `DispatchHandoffModal`, `ReceiptReconciliationModal`, `TransferAuditTimeline`, `AiDecisionContextAccordion`.

* **Available Actions:** Approve/Reject (with reason), Mark Dispatched (logs `TRANSFER_OUT`), Log Transit Checkpoint/Delay, Confirm Full or Partial Receipt (logs `TRANSFER_IN` & discrepancy), Cancel (if pre-dispatch).

* **Navigation Destinations:** `S-13` (`/transfers`), `S-04` (`/facilities/[id]`), `S-07` (`/inventory/batches/[id]`), `S-06` (`/inventory?tab=ledger`).

* **Required Data:** Full transfer record, batch manifest, route geometry & ETA, SLA deadline, audit event history, optional linked AI explanation snapshot.

* **API Dependencies:** `[Pending Phase 0A Contract: Transfer detail, Approve/Reject/Dispatch/Transit/Receive/Cancel state-transition mutations]`.

* **Important States:** `404 Transfer Not Found`, invalid state-transition error, partial-receipt discrepancy form state, OSRM fallback map indicator.

* **Related Workflows:** Complete Transfer Lifecycle (Steps 2–5: Approval, Dispatch, Tracking, Final Receipt).

### `S-15` — Procurement Centre (`/procurement`)

* **Roles & Permissions:** All view; Admin & Coordinator draft/submit/update requisitions; Pharmacist views & requests.

* **Purpose:** Surface deterministic external procurement recommendations when network redistribution is impossible, too slow, or cost-prohibitive.

* **Main Components:** `ProcurementKpiRow`, `ProcurementRecommendationTable`, `TriggerReasonBadge`, `OrderSizingDrawer`, `AiProcurementRationaleCard`, `RequisitionFormModal`.

* **Available Actions:** Filter by trigger reason, bulk-select items to consolidate regional draft requisition, adjust quantities, update requisition status, export CSV.

* **Navigation Destinations:** `S-04` (`/facilities/[id]`), `S-08` (`/intelligence/stockouts`), `S-10` (`/redistribution`).

* **Required Data:** Uncovered deficits, deterministic order quantities, supplier lead times, estimated unit/total costs, requisition records.

* **API Dependencies:** `[Pending Phase 0A Contract: Procurement recommendations query, Requisition CRUD & status update]`.

* **Important States:** Zero-procurement-needed healthy state, quantity validation errors, loading skeletons.

* **Related Workflows:** Flow C (Unfeasible Redistribution -> Procurement Escalation).

### `S-16` — AI Decision Assistant (`/assistant` + Global Contextual Drawer)

* **Roles & Permissions:** All authenticated roles (strictly advisory/read-only; Auditor cannot save/share notes).

* **Purpose:** Provide plain-language, grounded explanations of deterministic forecasts, donor-recipient rankings, logistics trade-offs, and scenario results without ever altering data.

* **Main Components:** `AiGuardrailBanner`, `ContextEntityPicker`, `SuggestedOperationalPrompts`, `StructuredAiResponseCard`, `CitationChip`, `PromptInputBar`.

* **Available Actions:** Bind context entity, ask operational questions, click cited chips to navigate to source records, copy explanation text.

* **Navigation Destinations:** Deep-links via `CitationChip` to `S-04`, `S-07`, `S-08`, `S-09`, `S-10`, `S-12`, `S-14`, `S-15`, `S-17`.

* **Required Data:** Grounded deterministic context snapshot for selected entity, conversation history.

* **API Dependencies:** `[Pending Phase 0A Contract: Grounded AI explanation streaming endpoint, Context snapshot fetcher]`.

* **Important States:** Streaming skeleton, LLM-unavailable graceful degradation banner (linking to raw deterministic panels), starter-prompt empty state.

* **Related Workflows:** Cross-Screen Decision Verification, Flow D.

### `S-17` — Scenario Simulator (`/simulator`)

* **Roles & Permissions:** Admin, Coordinator, Pharmacist (local scope), Logistics (logistics params); Auditor read-only.

* **Purpose:** Non-destructive deterministic stress testing of demand surges, facility outages, road closures, and supplier delays against live baseline.

* **Main Components:** `SandboxModeBanner`, `ScenarioPresetSelector`, `ParameterControlPanel`, `BaselineVsSimulatedKpiDiffCards`, `ScenarioImpactCharts`, `ImpactedFacilitiesDeltaTable`.

* **Available Actions:** Load preset, adjust stress sliders, run deterministic simulation, save/compare scenario snapshots, request AI impact summary, reset to live baseline.

* **Navigation Destinations:** `S-16` (AI contextual drawer), `S-18` (`/analytics`).

* **Required Data:** Live baseline snapshot, simulation parameters, deterministic simulated deltas, saved scenario snapshots.

* **API Dependencies:** `[Pending Phase 0A Contract: Stateless deterministic scenario simulation runner, Saved scenarios CRUD]`.

* **Important States:** Initial baseline-only prompt, simulation running overlay, parameter bounds validation, timeout retry.

* **Related Workflows:** Flow D (Executive Stress Testing).

### `S-18` — Analytics & Audit Logs (`/analytics`)

* **Roles & Permissions:** All authenticated roles (facility/logistics scoped where applicable); CSV export & full audit logs for Admin, Coordinator, and Auditor.

* **Purpose:** Historical supply-chain performance reporting, forecast accuracy tracking, and immutable system audit trail inspection.

* **Main Components:** `DateRangePicker`, `AnalyticsTabs` (`Analytics` | `Audit Logs`), `AnalyticsKpiRow`, 4 Recharts performance charts, `FacilityBenchmarkTable`, `AuditLogTable`, `AuditEventDetailDrawer`.

* **Available Actions:** Change date range, cross-filter benchmark table from charts, inspect JSON before/after diff in audit drawer, export CSV.

* **Navigation Destinations:** Deep-links from audit events to `S-04`, `S-07`, `S-14`.

* **Required Data:** Aggregated historical KPIs, forecast-vs-actual accuracy series, immutable audit log entries.

* **API Dependencies:** `[Pending Phase 0A Contract: Analytics aggregation queries, Immutable audit log query & CSV export]`.

* **Important States:** Empty date-range state, partial chart error isolation, `403` export guard, loading skeletons.

* **Related Workflows:** Compliance Auditing, Forecast Calibration, Executive Reporting.

### `S-19` — Administration & Settings (`/admin`)

* **Roles & Permissions:** Strictly `System Admin` only (all other roles receive `403`).

* **Purpose:** Manage RBAC users/roles, deterministic forecasting/risk thresholds, OSRM routing adapter & cost rate cards, synthetic seed data, and system health.

* **Main Components:** `AdminSubNav`, `UserRoleManagementTable`, `RolePermissionMatrixPreview`, `ForecastThresholdForm`, `RoutingAdapterConfigCard`, `SyntheticDataManagerCard`, `SystemHealthStatusGrid`.

* **Available Actions:** Provision/edit/suspend users & roles, update thresholds & cost models, test OSRM connection, reset synthetic dataset (typed confirmation).

* **Navigation Destinations:** `S-18` (`/analytics?tab=audit` to inspect config change logs).

* **Required Data:** User roster, role definitions, platform threshold config, routing adapter health, synthetic seed counts.

* **API Dependencies:** `[Pending Phase 0A Contract: Admin users/roles CRUD, Platform config CRUD, OSRM health check, Synthetic seed reset]`.

* **Important States:** Unsaved-changes dirty bar, cross-field threshold validation errors, OSRM test timeout with fallback confirmation, typed-confirmation reset modal.

* **Related Workflows:** RBAC Governance, Platform Calibration.

### `S-20` — Notifications & Alerts Center (`/notifications`)

* **Roles & Permissions:** All authenticated roles (alerts scoped to role/facility visibility).

* **Purpose:** Dedicated operational inbox for stockout alerts, expiry/FEFO warnings, transfer approval requests, transit SLA delays, and routing fallback notices.

* **Main Components:** `NotificationCategoryTabs`, `AlertFeedList`, `AlertSeverityIcon`, `DirectActionLinkButton`.

* **Available Actions:** Filter by category/severity/unread, mark individual or all alerts read, jump directly to actionable screen.

* **Navigation Destinations:** `S-02`, `S-08`, `S-09`, `S-13`, `S-14`, `S-19`.

* **Required Data:** User-scoped notification stream, unread counts by category.

* **API Dependencies:** `[Pending Phase 0A Contract: Notifications list, Mark read / Mark all read mutations]`.

* **Important States:** All-caught-up empty state, loading skeletons, retry banner.

* **Related Workflows:** Alert-Driven Triage, Transfer Approval Handoff.

## 4. Critical Modal & Drawer Inventory

| Overlay Name | Type | Triggered From | Purpose & Validation Rules | 
| ----- | ----- | ----- | ----- | 
| `CommandPalette` (`⌘K`) | Modal | Global Header (`S-01`–`S-20`) | Instant search across facilities, medicines, batches, transfers, and routes | 
| `AiContextualDrawer` | Slide-Over Drawer | Global Header & Intelligence/Transfer screens | Read-only grounded AI explanation pre-loaded with active entity context | 
| `NotificationPopover` | Popover | Global Header Bell | Top 8 recent alerts with quick mark-read and link to `/notifications` (`S-20`) | 
| `FacilityCreateEditModal` | Modal | `S-03`, `S-04` | Create/edit facility profile, type, coordinates, cold-chain, and capacity | 
| `MedicineFormModal` | Modal | `S-05` | Create/edit medicine SKU, formulation, essentiality, and storage rules | 
| `MedicineDetailDrawer` | Slide-Over Drawer | `S-05` | Inspect medicine specs and facility-by-facility stock distribution chart | 
| `LogTransactionModal` | Modal | `S-04`, `S-06`, `S-07` | Record audited Receipt, Dispense, Adjustment, or Disposal (enforces non-negative available balance + mandatory reason) | 
| `QuarantineBatchModal` | Modal | `S-07`, `S-09` | Quarantine expired/compromised batch with mandatory reason; removes from available pool | 
| `ApproveRejectModal` | Modal | `S-13`, `S-14` | Role-gated Coordinator/Admin transfer approval or rejection (mandatory rejection reason) | 
| `DispatchHandoffModal` | Modal | `S-14` | Confirm donor handoff, vehicle/cold-chain check, and atomic `TRANSFER_OUT` ledger write | 
| `ReceiptReconciliationModal` | Modal | `S-14` | Confirm recipient delivery, verify received vs. dispatched quantities, log discrepancies, and atomic `TRANSFER_IN` ledger write | 
| `MapEntityInspectorDrawer` | Slide-Over Drawer | `S-11` | Inspect clicked facility risk summary or route distance/ETA/cost details | 
| `OrderSizingDrawer` | Slide-Over Drawer | `S-15` | Inspect deterministic reorder point, lead time, and redistribution gap rationale | 
| `AuditEventDetailDrawer` | Slide-Over Drawer | `S-18` | Read-only before/after JSON field diff for any immutable audit event | 
| `ResetSyntheticDataModal` | Modal | `S-19` | Admin-only guarded dataset reset requiring typed confirmation phrase | 

## 5. End-to-End User Journeys & Transfer Lifecycle Coverage

### Complete Transfer Lifecycle (Zero-Gap Verification)

Every stage from detection to ledger reconciliation maps to a dedicated, role-gated screen or modal:

1. **Detection & Prioritization:** `S-01` Dashboard / `S-02` Emergency Intelligence / `S-08` Stockout Intelligence / `S-09` Expiry Intelligence.

2. **Matching & Four-Dimension Trade-Off Evaluation:** `S-10` Redistribution Centre (Distance, ETA, Urgency, Cost) + `S-12` Transport Comparison + `S-11` Logistics Map.

3. **Transfer Request Creation:** `S-13B` `/transfers/new` (pre-filled from intelligence screens or manual entry, enforcing FEFO batch selection and cold-chain compatibility).

4. **Approval / Rejection:** `S-13` `/transfers` (Pending Approval tab) & `S-14` `/transfers/[transferId]` (`ApproveRejectModal` — Coordinator/Admin only; triggers notification in `S-20`).

5. **Dispatch Handoff:** `S-14` `/transfers/[transferId]` (`DispatchHandoffModal` — Donor Pharmacist/Logistics; reserves -> dispatches and writes `TRANSFER_OUT` to `S-06` ledger).

6. **Transit & SLA Tracking:** `S-14` `/transfers/[transferId]` (`TransferRouteMap` + SLA countdown) & `S-11` `/logistics/map` (Active Transfers layer).

7. **Final Receipt & Reconciliation:** `S-14` `/transfers/[transferId]` (`ReceiptReconciliationModal` — Recipient Pharmacist confirms full/partial delivery; writes `TRANSFER_IN` to `S-06` ledger and immutable event to `S-18` Audit Logs).

### Cross-Module Navigation Matrix

* **Stockout (`S-08`) -> Redistribution (`S-10`) -> Transport Comparison (`S-12`) -> New Transfer (`S-13B`) -> Transfer Detail (`S-14`).**

* **Expiry (`S-09`) -> Batch Detail (`S-07`) -> Redistribution (`S-10`) -> New Transfer (`S-13B`).**

* **Emergency (`S-02`) / Redistribution (`S-10`) \[No Feasible Donor\] -> Procurement (`S-15`).**

* **Scenario Simulator (`S-17`) -> AI Assistant Drawer (`S-16`) -> Analytics (`S-18`).**

* **Any Alert (`S-20`) -> Exact Target Entity (`S-02`, `S-07`, `S-08`, `S-09`, `S-14`).**

## 6. Phased Screen Implementation Order & Dependencies

1. **Wave 1 — Foundation, Auth & Shell:** Design tokens, `shadcn/ui` primitives, `ProvenanceBadge`, `DataTable`, `AppShell` (`Sidebar`, `TopHeader`, `GlobalFilterProvider`, `CommandPalette`), `S-00A` (`/login`), `S-00B` (`/onboarding`), `S-ERR`. *Depends on:* Phase 0A Auth.js + RBAC middleware.

2. **Wave 2 — Master Data & Auditable Ledger:** `S-03` (`/facilities`), `S-04` (`/facilities/[facilityId]`), `S-05` (`/medicines`), `S-06` (`/inventory`), `S-07` (`/inventory/batches/[batchId]`). *Depends on:* Phase 0A core Prisma schema, ledger transaction APIs, synthetic seed data.

3. **Wave 3 — Predictive Intelligence:** `S-08` (`/intelligence/stockouts`), `S-09` (`/intelligence/expiry`), `S-02` (`/intelligence/emergency`). *Depends on:* Deterministic forecasting, stockout/deadline, FEFO waste, and emergency priority services.

4. **Wave 4 — Logistics, Redistribution, Full Transfer Lifecycle & Procurement:** `S-11` (`/logistics/map`), `S-12` (`/logistics/transport`), `S-10` (`/redistribution`), `S-13` (`/transfers`), `S-13B` (`/transfers/new`), `S-14` (`/transfers/[transferId]`), `S-15` (`/procurement`). *Depends on:* Haversine + OSRM/fallback routing adapter, ETA/cost calculators, redistribution optimizer, transfer state machine, procurement engine.

5. **Wave 5 — Command, Notifications, Decision Support & Governance:** `S-01` (`/dashboard`), `S-20` (`/notifications`), `S-16` (`/assistant` + drawer), `S-17` (`/simulator`), `S-18` (`/analytics`), `S-19` (`/admin`). *Depends on:* Dashboard summary aggregator, notification service, read-only AI adapter, simulation runner, analytics/audit APIs, admin config APIs.

6. **Wave 6 — Hardening & QA:** RBAC enforcement verification, Leaflet SSR/fallback QA, WCAG 2.1 AA keyboard/contrast audit, and responsive testing (`375px`, `768px`, `1280px`, `1536px`) across all screens.

## Phase 0C.2 — Approved route, role and lifecycle reconciliation
This section supersedes the Phase 0B Draft/Pending Phase 0A notice and legacy five-role matrix above. Phase 0A contracts have now been reconciled. Canonical role codes are PLATFORM_ADMIN, FACILITY_MANAGER, INVENTORY_OFFICER, LOGISTICS_COORDINATOR, PROCUREMENT_OFFICER and AUDITOR; replace all legacy labels in permission logic and screen matrices. Human-readable labels may differ, but these codes are authoritative. Role permissions are constrained by active FacilityMembership except PLATFORM_ADMIN. Network donor candidate summaries are visible to authenticated roles; raw facility inventory, batches, ledger and internal audit require facility scope.

Transfer screens implement PENDING_APPROVAL → RESERVED as one approval/reservation action; omit separate APPROVED state. Dispatch uses reserved allocations. Pre-dispatch cancellation requires reason and releases reservations; post-dispatch cancellation is blocked. Receipt captures good and damaged quantities per batch; close-exception records missing/discrepant units. Show expiry, reservation expiry, provenance and INR SIMULATED cost labels. Inventory screens distinguish physical, reserved, quarantined, expired, usable and in-transit quantities. See `IMPLEMENTATION_CONTRACT.md` for binding API and state semantics.
