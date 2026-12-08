# Phase 3E — Logistics Network Map Assumptions & Backend Integration Notes

## 1. Assigned Ownership & Boundary Compliance
- Route implemented: `src/app/(dashboard)/logistics/map/page.tsx` (`/logistics/map`)
- Components implemented: `src/components/logistics/*`
- Tests implemented: `tests/unit/logistics-map.test.ts`
- Unmodified shared boundaries: `package.json`, `package-lock.json`, `prisma/schema.prisma`, `src/contracts/*`, `src/server/*`, `src/domain/*`, `src/app/api/*`.

## 2. Leaflet Integration Without Modifying `package.json`
- Because `package.json` and `package-lock.json` are locked and `leaflet` is not pre-installed in `node_modules`, `src/components/logistics/leaflet-loader.ts` dynamically loads Leaflet `1.9.4` CSS and JS in the browser from redundant CDNs (`unpkg.com` with `cdn.jsdelivr.net` fallback) inside an SSR-disabled `next/dynamic(..., { ssr: false })` boundary (`src/components/logistics/interactive-leaflet-map.tsx`).
- Strict TypeScript typings (`src/components/logistics/leaflet-types.ts`) cover all used Leaflet primitives without `any`.
- **Two resilience fallbacks** ensure zero blocked workflows:
  1. **Tile provider outage (`tileerror`)**: If CARTO Positron tiles fail, the Leaflet canvas stays interactive over a coordinate grid overlay and surfaces a non-blocking banner with an OSM fallback option.
  2. **Script/CDN unavailable or offline**: `InteractiveLeafletMap` renders `SchematicNetworkFallback` (`src/components/logistics/schematic-network-fallback.tsx`), preserving every marker click, recipient/donor selection, route polyline distinction, and inspector workflow.
- **WCAG 2.1 AA sibling view**: `NetworkListView` (`src/components/logistics/network-list-view.tsx`) ensures full keyboard/screen-reader navigation without pointer dependency.

## 3. Approved DTO & Backend 3A–3D Integration Dependencies
`src/components/logistics/api-client.ts` consumes the frozen Phase 0 DTO shapes in `src/contracts/dto.ts` (`FacilityDTO`, `MedicineDTO`, `RouteDTO`, `TransportEstimateDTO`, `CostEstimateDTO`, `DonorCandidateDTO`, `RecommendationDTO`, `TransferDTO`):

| Capability | Expected Endpoint (`docs/API_CONTRACTS.md`) | Current Mock Fallback Behavior | Integration Notes |
|---|---|---|---|
| Active Facilities & Coordinates | Server `loadActiveFacilitiesSafe()` (`Facility` table) + `GET /api/v1/facilities` | `FALLBACK_LOGISTICS_FACILITIES` (`DEMO-A`..`DEMO-J`) | Server page already loads live active `FacilityDTO` metadata when PostgreSQL is reachable and aligns by facility `id` / `code`. |
| Shortage Recipients & Ranked Donors | `GET /api/v1/redistribution/recommendations`, `POST /api/v1/redistribution/recommendations` | `MOCK_SHORTAGE_RECOMMENDATIONS` (aligned to `EXPECTED_OUTPUTS.md` scenarios 1–6 & flagship demo) | `fetchLogisticsNetworkSnapshot()` merges live `RecommendationDTO` payloads automatically once Task 3D mounts the endpoints. Auth errors (`401`/`403`) propagate fail-closed without fallback. |
| Point-to-Point Road Route | `POST /api/v1/logistics/route-estimates` | `MOCK_ROUTE_CORRIDORS` (`SIMULATED`) or geometric Haversine + `UNAVAILABLE` | `evaluateCorridorRoute()` never fabricates road distance from Haversine straight-line distance when a corridor is missing (`roadDistanceKm: null`, `source: "UNAVAILABLE"`). |
| ETA & Delivery Deadline | `POST /api/v1/logistics/transport-estimates` | Static pre-computed `TransportEstimateDTO` fixtures & `buildProfileVariantForCandidate` | Prep, handling, travel, receiving minutes, `deliveryDeadlineAt`, `deadlineMarginMinutes`, and `feasibility` (`ON_TIME` / `LATE` / `UNKNOWN`). |
| Itemized Transport Cost | `POST /api/v1/logistics/cost-estimates` | Static `INR` paise fixtures (`CONFIGURED_SIMULATION`) | Missing road distance yields `totalCostMinor: null` and `source: "INCOMPLETE"` instead of zero cost. |
| Active Pipeline Transfers | `GET /api/v1/transfers` | `MOCK_ACTIVE_TRANSFERS` (`TRF-IN-TRANSIT-01`, `TRF-PARTIAL-01`, `TRF-RESERVED-01`, `TRF-PROPOSED-01`) | Updated to `VERIFIED` provenance when `/api/v1/transfers` returns live records. |

## 4. Assumptions & Provenance Guarantees
- **Route provenance distinction**: Routing-provider results (`OSRM`, `OTHER_PROVIDER`, `CACHE`) render as solid medical-blue polylines (`#2563EB`) with `ESTIMATED` provenance; deterministic fixture fallbacks (`SIMULATED`) render as dashed indigo polylines (`#4F46E5`) with `SIMULATED` badges; infeasible/deadline-missed corridors render as dashed crimson polylines (`#DC2626`); unavailable routes render no road line (`UNAVAILABLE`).
- **No fabricated live traffic**: All fixture routes use fixed `scenarioAsOf` (`2026-12-06T00:00:00.000Z`) and are explicitly labelled simulated/estimated.
- **No client-side authoritative mutations**: Opening a transfer recommendation from `/logistics/map` inspects structured facts and deep-links to `/redistribution`, `/logistics/transport`, or `/transfers/new` (subject to server-enforced RBAC and separation of duties).
