# MediBridge — UI/UX Architecture & Implementation Specification

> Phase 0D: `IMPLEMENTATION_CONTRACT.md` is binding where earlier draft text conflicts. Phase 0C.3 verification was skipped by owner choice; see `PHASE_1_READINESS.md`.

**Status:** Phase 0B Draft — Pending Phase 0A Contract Reconciliation
**Scope:** Complete Enterprise Healthcare Design System, Four Intelligence Dimensions, Shell Architecture, Screen-by-Screen UI/UX Specification, and Accessibility Standards
**Target Stack:** Next.js App Router, TypeScript, Tailwind CSS, shadcn/ui, Recharts, Leaflet, Auth.js (RBAC)
**Architectural Grounding:** MediBridge Global Project Context & Feature Scope. **Dependency Notice:** Phase 0A documentation (`docs/PROJECT_SPEC.md`, `docs/ARCHITECTURE.md`, database schema, and API specification) was not present in this workspace during authoring. No database entities or API endpoints have been invented; all data/API references are marked for reconciliation against Phase 0A once available.

---

## 1. Enterprise Healthcare Design System

### 1.1 Product Design Principles & Visual Direction

MediBridge is an operational healthcare medicine supply-intelligence command platform used by pharmacy directors, regional supply coordinators, logistics officers, and hospital/clinic administrators.

- **Clinical Clarity Over Decoration:** Crisp cool-neutral workspace (`#F8FAFC`) paired with deep clinical navy chrome (`#0F172A` / `#1E3A5F`) and restrained medical blue interactive accents (`#1D4ED8` / `#2563EB`). Zero decorative gradients, glassmorphism, or ungrounded visual noise.
- **Decision-First Density:** Operational tables and intelligence panels present high-signal metrics (days of cover, FEFO rank, ETA vs. deadline margin, transport cost) with `tabular-nums` alignment so operators can triage shortages in seconds.
- **Data Provenance Transparency:** Every displayed figure that is **Verified** (ledger/facility record), **Estimated** (deterministic forecast, OSRM route, or cost model), or **Simulated** (synthetic seed data, OSRM fallback route, or scenario sandbox) carries a standardized provenance badge.
- **Strict Separation of UI and Business Logic:** Frontend components collect validated user inputs and render deterministic backend outputs. The UI never computes authoritative inventory balances, stockout dates, optimization rankings, or transfer approvals client-side.
- **AI Advisory Boundary:** AI explanations are visually isolated (indigo tint surface `#EEF2FF`, `1px solid #C7D2FE` border, explicit disclaimer footer) and strictly read-only—AI never invents inventory, calculates authoritative quantities, or approves transfers.

### 1.2 Color System (Tailwind CSS & CSS Variables)

All foreground/background pairs meet WCAG 2.1 AA contrast (`>= 4.5:1` normal text, `>= 3:1` large text and UI controls).

| Token | Hex | Tailwind Equivalent | Usage |
| :--- | :--- | :--- | :--- |
| `--surface-canvas` | `#F8FAFC` | `slate-50` | Main application workspace background |
| `--surface-card` | `#FFFFFF` | `white` | Primary cards, tables, modals, drawers |
| `--surface-subtle` | `#F1F5F9` | `slate-100` | Table headers, secondary panels, hover rows |
| `--chrome-navy` | `#0F172A` | `slate-900` | Primary sidebar background, dark headers |
| `--chrome-navy-hover` | `#1E293B` | `slate-800` | Active/hover sidebar navigation items |
| `--brand-primary` | `#1E40AF` | `blue-800` | Primary brand mark, active emphasis |
| `--brand-action` | `#2563EB` | `blue-600` | Primary CTA buttons, active tabs, focus rings |
| `--brand-action-hover` | `#1D4ED8` | `blue-700` | Primary CTA hover state |
| `--border-default` | `#E2E8F0` | `slate-200` | Card borders, dividers, table cell rules |
| `--border-strong` | `#CBD5E1` | `slate-300` | Input borders, interactive outlines |
| `--text-primary` | `#0F172A` | `slate-900` | Headings, primary table values, KPI figures |
| `--text-secondary` | `#475569` | `slate-600` | Labels, metadata, helper copy |
| `--text-muted` | `#64748B` | `slate-500` | Placeholders, timestamps, captions |

#### Semantic Status & Clinical Risk Palette

Every status indicator pairs **color + icon + text label** (never color alone).

| Semantic State | Text Hex | Surface Hex | Border Hex | Operational Meaning |
| :--- | :--- | :--- | :--- | :--- |
| **Critical / Emergency** | `#991B1B` | `#FEF2F2` | `#FECACA` | Stockout imminent (`<= 3 days`), expired batch, SLA breach, life-saving shortage |
| **Warning / At Risk** | `#9A3412` | `#FFF7ED` | `#FED7AA` | Low stock (`4–7 days`), expiring soon (`<= 30 days`), delayed transit, fallback route |
| **Caution / Watch** | `#854D0E` | `#FEFCE8` | `#FEF08A` | Moderate watch (`8–14 days`), expiring `31–60 days`, pending approval |
| **Healthy / Verified** | `#166534` | `#F0FDF4` | `#BBF7D0` | Optimal coverage, FEFO compliant, delivered/reconciled, verified ledger record |
| **Surplus / Donor** | `#075985` | `#F0F9FF` | `#BAE6FD` | Excess stock eligible for redistribution, available donor capacity |
| **AI Advisory** | `#3730A3` | `#EEF2FF` | `#C7D2FE` | AI explanation panels, decision rationale cards, assistant drawer |
| **Neutral / Draft** | `#334155` | `#F1F5F9` | `#CBD5E1` | Draft requisition, archived record, scenario baseline |

#### Data Provenance Badges

| Badge | Style | Meaning |
| :--- | :--- | :--- |
| `VERIFIED` | Emerald outline (`#166534` / `#F0FDF4`) | Grounded in PostgreSQL ledger or confirmed facility record |
| `ESTIMATED` | Amber outline (`#9A3412` / `#FFF7ED`) | Deterministic forecast (rolling average / exponential smoothing), OSRM route, or cost calculation |
| `SIMULATED` | Blue dashed outline (`#1E40AF` / `#EFF6FF`) | Synthetic dataset value, OSRM simulated fallback route, or scenario sandbox output |

### 1.3 Typography

- **Primary Sans:** `Inter` (`next/font/google`) for all headings, navigation, prose, and form labels.
- **Monospace:** `JetBrains Mono` for batch numbers, SKU/ATC codes, transfer IDs, ledger IDs, coordinates, and audit references.
- **Numeric Tabular Alignment:** Apply `tabular-nums` (`font-variant-numeric: tabular-nums`) to all KPIs, table numbers, distances, ETAs, costs, dates, and percentages.

| Role | Size / Line-Height | Weight | Tracking | Usage |
| :--- | :--- | :--- | :--- | :--- |
| Page Title (`H1`) | `24px / 32px` | `600` | `-0.02em` | Screen header title |
| Section Heading (`H2`) | `18px / 26px` | `600` | `-0.01em` | Card group titles, drawer headers |
| Card Title (`H3`) | `15px / 22px` | `600` | `0` | Panel and table headers |
| KPI Figure | `28px / 34px` | `700` | `-0.02em` | Primary metric numbers (`tabular-nums`) |
| Body Default | `14px / 20px` | `400` | `0` | Prose, modal copy, form controls |
| Table Cell / Compact | `13px / 18px` | `400 / 500` | `0` | Dense operational tables |
| Micro Label / Badge | `11px / 16px` | `600` | `+0.04em` | Uppercase column headers, status pills |

### 1.4 Spacing, Borders, Shadows & Icons

- **Spacing Scale:** `4px` base unit. Dense panel padding `16px` (`p-4`); overview card padding `20px` (`p-5`); section gap `20px`–`24px` (`gap-5` / `gap-6`); inline control gap `8px`–`12px` (`gap-2` / `gap-3`).
- **Borders & Radii:** Flat-first card hierarchy using `1px solid #E2E8F0`. Border radii: `8px` (`rounded-lg`) for cards/modals, `6px` (`rounded-md`) for inputs/buttons, `9999px` (`rounded-full`) for status pills and notification counters.
- **Shadows:**
  - `shadow-none` on default static cards and tables.
  - `shadow-sm` on sticky headers, floating map legends, and active dropdown triggers.
  - `shadow-lg` on modals, slide-over drawers, command palette, and toast stacks.
- **Iconography (`lucide-react`, `1.75px` stroke):**
  - Navigation: `LayoutDashboard`, `Siren`, `Building2`, `Pill`, `Boxes`, `TrendingDown`, `CalendarClock`, `ArrowLeftRight`, `Map`, `Truck`, `ClipboardCheck`, `ShoppingCart`, `Sparkles`, `FlaskConical`, `BarChart3`, `Bell`, `Settings`.
  - Operational Semantics: `Snowflake` (Cold-Chain 2–8°C), `AlertTriangle` (Warning/At Risk), `ShieldAlert` (Critical/Emergency), `CheckCircle2` (Verified/Delivered), `Clock` (ETA/Deadline), `Route` (Road Distance), `Banknote` (Transport Cost).
  - Sizes: `16px` inline/table/buttons, `18px` sidebar nav, `20px` card headers, `24px` empty states.

### 1.5 Layout System & Responsive Breakpoints

| Breakpoint | Width | Layout & Sidebar Behaviour | Grid Structure |
| :--- | :--- | :--- | :--- |
| Mobile (`default` / `sm`) | `< 768px` | Sidebar hidden in slide-over `Sheet`; top bar shows hamburger + concise title + `Filters (N)` trigger | Single-column stack; KPIs 2-up; tables convert to scannable operational cards or horizontal-scroll pinned-first-column tables |
| Tablet (`md`) | `768px – 1023px` | Collapsible drawer sidebar; compact header with filter popover | 2-column card grids; 60/40 split views stack vertically; drawers open at `480px` width |
| Compact Desktop (`lg`) | `1024px – 1279px` | `68px` icon-rail sidebar (expandable to `256px` overlay) | 12-column operational grid; split table + inspector panels active |
| Desktop Command (`xl` / `2xl`) | `>= 1280px` | Persistent `256px` expanded navy sidebar (user-collapsible to `68px` rail); max content width `1600px` centered | Full 12-column split layouts, 5-up KPI rows, full-bleed map canvas with floating inspector |

---

## 2. The Four Intelligence Dimensions (Interactive Decision Architecture)

The four logistics and risk intelligence dimensions are **interactive decision levers** embedded across Emergency Triage, Redistribution Centre, Logistics Map, Transport Comparison, and Transfer Approval—never decorative dashboard KPIs.

### 2.1 Distance Intelligence
- **What It Displays:** Both **Haversine Straight-Line Distance (km)** and **OSRM Road Network Distance (km)**, plus **Detour Ratio** (`Road / Straight-Line`) and routing source provenance (`OSRM` vs `SIMULATED FALLBACK`).
- **How Users Interact With It:**
  - Click any two facilities on `/logistics/map` to measure point-to-point road vs. straight-line distance.
  - Filter candidate donors in `/redistribution` and `/logistics/transport` by maximum road-distance radius.
  - Inspect route geometry polyline on the map to verify mountain/rural corridor detours before selecting a donor.
- **How It Influences Transfer Decisions:** Eliminates geographically close donors that suffer severe road detours; directly feeds deterministic travel-time and per-kilometer transport cost calculations.

### 2.2 Transportation Time & ETA Intelligence
- **What It Displays:** Breakdown of **Preparation & Cold-Chain Packing Buffer**, **Estimated Road Transit Time**, **Arrival ETA (local timestamp)**, **Hard Delivery Deadline** (latest arrival before projected stockout), and **Deadline Margin** (`+4h 15m slack` in emerald vs `-2h 10m breach` in crimson).
- **How Users Interact With It:**
  - Adjust dispatch start time or vehicle speed tier (`Standard` vs `Express`) in `/logistics/transport` to recalculate ETA deterministically.
  - Toggle *"Only show donors meeting delivery deadline"* in `/redistribution` and `/intelligence/emergency`.
  - Monitor live SLA countdown pills during transit on `/transfers/[transferId]`.
- **How It Influences Transfer Decisions:** Serves as a hard feasibility gate—donors whose ETA breaches the recipient's delivery deadline are flagged as infeasible for emergency fulfillment, automatically steering coordinators to faster donors or external procurement.

### 2.3 Emergency & Urgency Intelligence
- **What It Displays:** **Priority Tier (`Tier 1 Critical`, `Tier 2 High`, `Tier 3 Elevated`)**, transparent **Deterministic Priority Score** (weighted breakdown of Medicine Essentiality + Hours/Days Until Stockout + Facility Criticality), and active **Escalation Path**.
- **How Users Interact With It:**
  - Triage shortages in strict deterministic rank order on `/intelligence/emergency`.
  - Click a priority badge to inspect the exact score formula inputs (no black-box scoring).
  - Trigger `Fast-Track Transfer Request` (marks transfer `Emergency` priority at the top of `/transfers` approval queue) or `Escalate to Procurement`.
- **How It Influences Transfer Decisions:** Resolves competition when multiple facilities need the same limited surplus batch, prioritizing life-saving medicines and imminent stockouts over routine replenishment.

### 2.4 Transportation Cost Intelligence
- **What It Displays:** Itemized deterministic cost model (`Base Dispatch Fee + Per-km Distance Rate + Cold-Chain Surcharge + Urgency Multiplier = Total Estimated Cost`), **Cost Per Unit Delivered**, and comparison against **Value of Expiry Waste Avoided / External Procurement Cost** (tagged `ESTIMATED` or `SIMULATED`).
- **How Users Interact With It:**
  - Switch Optimization Objective in `/redistribution` between `Balanced`, `Fastest Delivery`, `Minimize Expiry Waste`, and `Lowest Transport Cost` to observe immediate deterministic re-ranking.
  - Compare candidate donors and vehicle modes on the *Transit Time vs. Cost* scatter plot in `/logistics/transport`.
  - Filter out economically unviable micro-transfers via max-cost or max-cost-per-unit thresholds.
- **How It Influences Transfer Decisions:** Prevents expensive long-haul transfers for low-urgency or low-quantity gaps where local procurement or batching multiple SKUs into a single transfer is superior.

---

## 3. Shared Component, State & Accessibility Standards

### 3.1 Forms, Tables, Filters, Modals, Drawers & Notifications
- **Forms:** Built with accessible label-input pairing, inline real-time format hints, and authoritative server-side validation error summaries at both field level and form banner level. Destructive or irreversible actions (Quarantine Batch, Reject Transfer, Reset Synthetic Seed) require explicit confirmation modals with mandatory reason inputs.
- **Tables (`@tanstack/react-table` + `shadcn/ui Table`):** Sticky `#F1F5F9` header (`h-10`), `44px` default row height (`36px` compact toggle), left-aligned text, right-aligned `tabular-nums` numbers, server-side pagination (`25 / 50 / 100`), multi-column sorting, column visibility menu, and non-destructive slide-over row inspection.
- **Filters & Search:** Global Header Filters (`Region`, `Facility Scope`, `Forecast Horizon`, `Essentiality`) persist in URL search parameters across navigation. Screen-local filter toolbars show removable active filter chips and a single-click `Reset` action. Global `Cmd+K` / `Ctrl+K` Command Palette searches facilities, medicines, batches, transfers, and routes.
- **Modals vs. Drawers:** Use **Modals** for focused, blocking transactional mutations (Log Inventory Transaction, Approve/Reject Transfer, Create Facility, Quarantine Batch). Use **Slide-Over Drawers** (`480px`–`600px` desktop, full bottom sheet mobile) for non-blocking inspection (Medicine Distribution, Batch Audit History, Map Route Inspector, AI Explanation Context, Audit Diff).
- **Notifications & Alerts:**
  - *Inline Alerts:* Persistent contextual banners inside screens (e.g., OSRM Fallback Active, Sandbox Mode, AI Guardrail).
  - *Toast Notifications (`Sonner`):* Bottom-right stack (`4s` auto-dismiss for success; persistent for errors) with direct entity deep links.
  - *Notification Bell Popover & `/notifications` Center:* Unread counter badge in header for critical stockouts, pending approvals, SLA breaches, and received deliveries.

### 3.2 Standardized UI States (Every Screen & Widget)
- **Loading:** Exact-dimension skeleton shimmers matching final KPI/table/chart footprints to eliminate Cumulative Layout Shift (CLS). Dynamic Leaflet maps display a neutral gray container with centered progress label.
- **Empty:** Purposeful clinical empty states distinguishing *"No data matches active filters"* (with `Clear Filters` CTA) from *"Healthy / Zero Risks"* (emerald confirmation card) and *"First-Time Unseeded State"* (Admin CTA).
- **Error:** Per-widget error boundaries so a map tile failure or AI provider outage never blocks core tables or transfer workflows; always includes actionable retry and fallback status.
- **Success:** Immediate optimistic/confirmed toast feedback with entity link plus updated `VERIFIED` state indicator after server mutation completes.
- **Validation:** Explicit inline field messages + server-enforced business rule banners (e.g., preventing negative available stock, cold-chain vehicle mismatch, or invalid transfer state transitions).

### 3.3 Accessibility Requirements (WCAG 2.1 AA)
- **Keyboard Navigation:** Full Tab/Shift+Tab traversal, visible `2px solid #2563EB` focus rings (`focus-visible`), `Esc` closes modals/drawers/popovers, arrow-key navigation in Command Palette and dropdowns, and skip-to-main-content link.
- **Screen Readers & ARIA:** Semantic landmarks (`<nav>`, `<header>`, `<main>`), `aria-live="polite"` for toasts/filter result counts, `aria-live="assertive"` for critical emergency banners and form submission errors, `aria-sort` on sortable table headers.
- **Color & Motion:** Never encode status by color alone (always pair with icon + label). Respect `prefers-reduced-motion` by disabling route polyline animations and drawer slide transitions.
- **Charts & Maps Accessibility:** Every Recharts visualization includes a `View as Data Table` toggle and descriptive `aria-label`. Leaflet maps provide a keyboard-accessible sibling list/table view (`List / Map` toggle) so no workflow depends solely on pointer map interaction.

### 3.4 Data Visualization (`Recharts`) & Map (`Leaflet`) Standards
- **Recharts Palette Order:** Navy (`#1E40AF`), Teal (`#0D9488`), Amber (`#D97706`), Crimson (`#DC2626`), Slate (`#64748B`). Horizontal dashed gridlines only (`#E2E8F0`), custom tooltips displaying exact units and data provenance (`VERIFIED` / `ESTIMATED` / `SIMULATED`).
- **Leaflet Basemap & Overlays:** Loaded via `next/dynamic(..., { ssr: false })`. Desaturated light cartographic basemap; facility markers distinguished by shape (Hospital = circle/cross, Clinic = square, Pharmacy = hexagon, Regional Depot/Warehouse = diamond) and colored by worst risk tier; solid blue polylines for OSRM road routes and dashed indigo polylines for simulated fallback routes.

---

## 4. Application Shell: Navigation, Sidebar & Global Header

### 4.1 Application Navigation (Item 1)
Built on Next.js App Router nested layouts (`app/(app)/layout.tsx`) organized into 5 operational domains: **Command**, **Network & Inventory**, **Predictive Intelligence**, **Redistribution & Logistics**, and **Decision Support & Governance**. Active filters and tabs persist in URL query parameters for shareable deep links.

### 4.2 Sidebar Structure (Item 2)
- **Dimensions:** `256px` expanded (`xl+`), `68px` icon rail (`lg+`), slide-over drawer (`< lg`). Deep navy (`#0F172A`) with `3px` `#3B82F6` active left indicator.
- **Top Brand Block:** MediBridge mark + `Synthetic Data Mode` environment pill.
- **Groups & Live Badges:**
  - *Command:* Dashboard (`/dashboard`), Emergency Intelligence (`/intelligence/emergency` — critical count badge), Notifications & Alerts (`/notifications` — unread badge).
  - *Network & Inventory:* Facilities & Organizations (`/facilities`), Medicine Catalogue (`/medicines`), Inventory & Batches (`/inventory`).
  - *Predictive Intelligence:* Stockout Intelligence (`/intelligence/stockouts` — `< 7d` risk badge), Expiry Intelligence (`/intelligence/expiry` — `<= 30d` badge).
  - *Redistribution & Logistics:* Redistribution Centre (`/redistribution` — actionable match badge), Logistics Network Map (`/logistics/map`), Transport Comparison (`/logistics/transport`), Transfers & Tracking (`/transfers` — pending/in-transit badge), Procurement Centre (`/procurement`).
  - *Decision Support & Governance:* AI Assistant (`/assistant`), Scenario Simulator (`/simulator`), Analytics & Audit Logs (`/analytics`), Admin & Settings (`/admin` — Admin only).
- **Footer:** Rail collapse toggle, OSRM routing health dot (`OSRM Live` / `Simulated Fallback`), and user profile menu (name, role badge, assigned facility, Sign Out).

### 4.3 Header & Global Filters (Item 3)
- **Sticky Top Bar (`56px`, `#FFFFFF`, `1px solid #E2E8F0` bottom border):**
  - *Left:* Mobile menu trigger (`< lg`), dynamic breadcrumb trail.
  - *Center:* Global Command Search trigger (`Search facilities, medicines, batches, transfers... ⌘K`).
  - *Right:* Persistent Global Filters (`Organization / Region`, `Facility Scope`, `Forecast Horizon: 7d / 14d / 30d`, `Essentiality`), active filter reset button, Notification Bell popover, and AI Assistant contextual drawer toggle.

---

## 5. Screen-by-Screen UI/UX Specifications

*(Each screen below specifies all 10 required dimensions: Layout hierarchy, Main components, Information displayed, Tables and charts, User interactions, Filters, Empty states, Loading states, Error states, and Mobile/responsive behaviour.)*

### Screen 4: Operational Dashboard (`/dashboard`)
- **Layout Hierarchy:** (1) Conditional Critical Emergency Alert Strip; (2) 5-column KPI Summary Row; (3) 12-column Split Workspace (8-col Tabbed Priority Action Queue + 4-col Live Network Mini-Map & Transfer Pipeline Summary); (4) 12-column Analytics Row (6-col Demand vs. Supply Coverage Chart + 6-col Expiry Horizon Breakdown & Recent Audit Feed).
- **Main Components:** `EmergencyAlertBanner`, `KpiStatCard`, `PriorityActionQueueCard`, `NetworkMiniMap`, `TransferPipelineSummary`, `DemandSupplyAreaChart`, `ExpiryBucketBarChart`, `RecentAuditTimeline`.
- **Information Displayed:** Critical stockouts (`<= 7d`), expiring batches (`<= 30d`), actionable redistributions & units savable, active transfers in transit (on-time vs. delayed), network stock health score, top urgent action items with recommended path (`Redistribute` vs `Procure`).
- **Tables and Charts:** Compact 8-row Priority Action Queue Table; Recharts Dual-Series Demand vs. Supply Area Chart; Recharts Expiry Horizon Horizontal Stacked Bar Chart.
- **User Interactions:** Click KPI card to jump to filtered intelligence screen; click queue row to open quick-inspection drawer (`Inspect Forecast`, `Explain with AI`, `Initiate Redistribution`); click mini-map to open `/logistics/map`.
- **Filters:** Inherits Global Header Filters + local queue tabs (`All Urgent`, `Stockouts`, `Expiring`, `Pending Transfers`).
- **Empty States:** Emerald clinical confirmation card (*"All monitored facilities are above safety-stock thresholds for the selected horizon"*) with link to Scenario Simulator.
- **Loading States:** 5 KPI skeletons, 6-row table skeleton, rectangular chart and map shimmers matching exact container heights.
- **Error States:** Isolated per-widget error cards with retry buttons so partial failures never blank the dashboard.
- **Mobile/Responsive Behaviour:** KPIs stack 2-up (5th full-width); 12-column rows stack vertically; queue rows render as stacked triage cards; mini-map compacts to `200px` height.

### Screen 5: Facility & Organization Directory and Detail (`/facilities` & `/facilities/[facilityId]`)
- **Layout Hierarchy:**
  - *Directory:* Page header (`Add Facility`, `Manage Organizations` tab, `Table / Split Map` toggle) -> Facility Type Summary Strip (Hospitals, Clinics, Pharmacies, Regional Depots, Critical Risk count) -> Filter Toolbar + Directory Table (or 60/40 Table + Leaflet Map).
  - *Detail:* Facility Profile Header Banner (name, code, organization, facility type, cold-chain badge, coordinates, quick actions) -> 4 Facility Health KPIs -> 5-Tab Workspace (`Overview & Location`, `Inventory & Batches`, `Consumption & Forecast`, `Transfers`, `Transaction Ledger`).
- **Main Components:** `OrganizationFacilityTabs`, `FacilityDataTable`, `FacilityCreateEditModal`, `SplitMapPanel`, `FacilityLocationMiniMap`, `FacilityInventoryTable`, `ConsumptionTrendChart`, `FacilityLedgerTable`.
- **Information Displayed:** Organization/network affiliation, facility type (`Hospital`, `Clinic`, `Pharmacy`, `Warehouse/Depot` — aligned to Phase 0A enum), region, coordinates, cold-chain capability, storage utilization %, active SKUs, critical shortages, expiring batches, surplus donation eligibility, consumption trends, and immutable ledger history.
- **Tables and Charts:** Sortable Directory Table with inline storage utilization bar; Facility Batch Table; Recharts Historical Consumption (`VERIFIED`) + Deterministic Forecast (`ESTIMATED`) chart.
- **User Interactions:** Row click opens Facility Detail; row hover highlights map marker; `Record Transaction` opens ledger entry modal; tab switching syncs to URL (`?tab=inventory`).
- **Filters:** Search by name/code, Organization, Facility Type (Hospital / Clinic / Pharmacy / Depot), Region, Risk Status, Cold-Chain toggle; per-tab filters inside Detail view.
- **Empty States:** *"No facilities match active filters"* with reset CTA; Admin empty-DB prompt to add facility or load synthetic seed.
- **Loading States:** Summary strip + 10-row table skeleton + map placeholder; Detail preserves tab bar while loading active tab skeleton.
- **Error States:** Inline retry banners; `404 Facility Not Found`; field-level form validation errors.
- **Mobile/Responsive Behaviour:** Split map becomes segmented `List / Map` switch; directory table converts to facility cards; Detail tabs scroll horizontally.

### Screen 6: Medicine Catalogue (`/medicines`)
- **Layout Hierarchy:** Page header (`Add Medicine`, `Export CSV`) -> Essentiality & Storage Quick-Filter Pills -> Dense Medicine Catalogue Table + Slide-Over Medicine Specification & Network Distribution Drawer.
- **Main Components:** `MedicineCatalogueTable`, `EssentialityBadge`, `ColdChainBadge`, `MedicineDetailDrawer`, `MedicineFormModal`.
- **Information Displayed:** Generic name, formulation, strength, unit of measure, therapeutic category, essentiality tier (`Critical / Life-Saving`, `Essential`, `Standard`), storage requirement (`Ambient`, `Cold-Chain 2–8°C`, `Frozen`), safety stock policy, total network stock, facilities stocked vs. at risk.
- **Tables and Charts:** Paginated Catalogue Table; Recharts horizontal bar chart inside the Detail Drawer showing stock across facilities.
- **User Interactions:** Click row to inspect network distribution drawer; click `View All Batches` to deep-link to `/inventory?medicineId=...`; Admin/Coordinator edit modal.
- **Filters:** Search by name/code/category, Essentiality Tier, Storage/Cold-Chain Requirement, Network Status (`Has Shortage`, `Has Surplus`, `Healthy`).
- **Empty States:** *"No medicines match the current search and filters"* with reset action.
- **Loading States:** 12-row table skeleton; compact drawer skeleton on row selection.
- **Error States:** Retry banner on fetch error; inline duplicate-code or invalid storage validation errors in modal.
- **Mobile/Responsive Behaviour:** Mobile list cards with essentiality/cold-chain badges; drawer opens as full-screen sheet.

### Screen 7: Inventory, Batch Detail & Transaction Ledger (`/inventory` & `/inventory/batches/[batchId]`)
- **Layout Hierarchy:**
  - *Hub:* Page header (`Log Inventory Transaction`) -> Top Tabs (`Batch Inventory — FEFO Ordered` | `Transaction Ledger`) -> Inventory Summary Bar -> Filter Toolbar + Dense Operational Table.
  - *Batch Detail:* Breadcrumb header -> Status & FEFO Banner -> 2-column Metadata & Quantity Allocation Card (`On Hand = Available + Reserved`) -> Chronological Batch Audit Ledger.
- **Main Components:** `BatchInventoryTable`, `FefoPriorityBadge`, `ExpiryCountdownPill`, `TransactionLedgerTable`, `LogTransactionModal`, `QuantityAllocationBar`, `QuarantineBatchModal`.
- **Information Displayed:** Batch number (monospace), medicine, facility, on-hand / reserved / available quantities, expiry date & countdown, FEFO issue rank, status (`Active`, `Expiring Soon`, `Expired`, `Quarantined`, `Depleted`), immutable ledger entries (`RECEIPT`, `DISPENSE`, `TRANSFER_OUT`, `TRANSFER_IN`, `ADJUSTMENT`, `DISPOSAL`) with actor, timestamp, delta, resulting balance, and reason.
- **Tables and Charts:** FEFO Batch Table, Immutable Ledger Table, stacked horizontal quantity allocation bar on Batch Detail.
- **User Interactions:** Log validated transactions (enforcing non-negative available stock and mandatory adjustment reasons); click batch to inspect detail; click transfer reference in ledger to jump to `/transfers/[transferId]`; quarantine expired/compromised batches.
- **Filters:** Facility, Medicine, Batch Number, Expiry Window, Batch Status, Ledger Transaction Type, Date Range.
- **Empty States:** Contextual empty states per tab with `Clear Filters` or `Log First Receipt` CTA.
- **Loading States:** Sticky-header table skeletons; detail card skeletons.
- **Error States:** Server validation errors inline in transaction modal (e.g., insufficient available units after transfer reservations); `404 Batch Not Found` / `403 Restricted Facility`.
- **Mobile/Responsive Behaviour:** Tablet horizontal scroll with pinned Batch/Medicine column; mobile stacked batch cards with prominent FEFO rank and expiry pill; sticky mobile action bar on Batch Detail.

### Screen 8: Stockout Intelligence (`/intelligence/stockouts`)
- **Layout Hierarchy:** Page header (`Forecast Method` pill + `ESTIMATED` badge + `Recalculate Forecast` CTA) -> 4 Severity KPI Cards -> Split Workspace (Risk-Ranked Stockout Table + Selected Item Forecast & Burn-Down Inspector).
- **Main Components:** `ForecastModelPill`, `StockoutRiskTable`, `DaysOfCoverMeter`, `ForecastBurnDownChart` (Recharts), `AiRiskExplanationCard`, `MitigationActionBar`.
- **Information Displayed:** Facility, medicine, essentiality, available stock, daily forecasted demand (rolling average or exponential smoothing), projected days of cover, stockout date, hard delivery deadline, unit deficit, recommended mitigation (`Redistribute` / `Procure`).
- **Tables and Charts:** Urgency-ranked Stockout Table; Recharts Burn-Down Chart plotting 30-day verified actuals + projected stockout curve with safety-stock line and stockout marker.
- **User Interactions:** Select row to inspect deterministic forecast formula inputs and burn-down chart; toggle `Explain Risk (AI)`; click `Find Donors` -> `/redistribution` or `Review Procurement` -> `/procurement`.
- **Filters:** Severity Tier, Essentiality, Region/Facility, Medicine, Mitigation Path, Forecast Method comparison toggle.
- **Empty States:** *"No projected stockouts within the selected forecast horizon."*
- **Loading States:** 4 KPI skeletons, table skeleton, chart shimmer.
- **Error States:** Amber row badge when `< 7d` consumption history exists (*"Conservative fallback estimate"*); service retry banner.
- **Mobile/Responsive Behaviour:** Tapping a risk card opens the Burn-Down Inspector in a full-height slide-over sheet.

### Screen 9: Expiry Intelligence (`/intelligence/expiry`)
- **Layout Hierarchy:** Page header (`FEFO Compliance` badge + `Bulk Propose Surplus Redistribution` CTA) -> 4 Expiry Horizon KPI Cards -> Top Row (Expiry Timeline Stacked Bar Chart + FEFO Compliance Summary) -> Expiring Batches & Waste-Risk Table.
- **Main Components:** `ExpiryHorizonChart` (Recharts), `FefoComplianceSummaryCard`, `ExpiringBatchTable`, `ConsumeBeforeExpiryIndicator`, `QuarantineOrDisposeModal`.
- **Information Displayed:** Batch number, medicine, facility, available quantity, expiry date, days remaining, forecasted local consumption before expiry (`ESTIMATED`), projected unconsumed waste risk, FEFO violation flag, recommended action (`Redistribute Surplus`, `Prioritize FEFO`, `Quarantine/Dispose`).
- **Tables and Charts:** Recharts 90-day Weekly Stacked Bar Chart (Likely Consumed vs. Projected Waste Risk); Expiring Batches Table with inline days-left vs. burn-rate bar.
- **User Interactions:** Multi-select waste-risk batches to send to Redistribution Centre; quarantine expired stock; inspect FEFO violations.
- **Filters:** Expiry Window (`Expired`, `0–15d`, `16–30d`, `31–60d`, `61–90d`), Waste Risk Only, FEFO Violation Only, Facility, Medicine, Cold-Chain Only.
- **Empty States:** *"No batches expiring within the selected window."*
- **Loading States:** KPI skeletons, chart skeleton, 10-row table skeleton.
- **Error States:** Fallback notice if consumption history is missing (*"Displaying raw expiry countdown; local consumption projection unavailable"*).
- **Mobile/Responsive Behaviour:** Chart simplifies to 4 horizon buckets; table converts to expiry cards highlighting Countdown Pill and Waste Risk Units.

### Screen 10: Emergency Intelligence (`/intelligence/emergency`)
- **Layout Hierarchy:** High-Contrast Triage Header (navy/crimson accent, active emergency count, SLA clock) -> 3 Priority Tier Summary Cards -> Split Workspace (7-col Deterministic Emergency Queue + 5-col Active Triage & Dispatch Readiness Panel).
- **Main Components:** `EmergencyPriorityBadge`, `DeliveryDeadlineCountdown`, `DeterministicPriorityScoreBreakdown`, `CandidateDonorQuickMatchList`, `AiTriageBriefCard`, `EmergencyEscalateModal`.
- **Information Displayed:** Priority rank & deterministic score breakdown, facility, medicine, hours/days to stockout, hard delivery deadline, top 3 feasible donors (with ETA vs. Deadline pass/fail badge and transport cost), cold-chain verification, backup procurement path.
- **Tables and Charts:** Priority-ranked Emergency Queue Table; visual timeline bar (`Now -> Packing -> Transit ETA -> Hard Delivery Deadline`) showing slack or breach margin.
- **User Interactions:** Select emergency to inspect score factors and donor feasibility; click `Fast-Track Transfer Request` (pre-fills `/transfers/new` as Emergency); click `Escalate to Procurement`; open `Explain Priority (AI)`.
- **Filters:** Priority Tier (`Tier 1`, `Tier 2`, `Tier 3`), Feasibility (`Donor Meets Deadline`, `Deadline Breach`), Region, Cold-Chain Required.
- **Empty States:** Calm emerald card: *"No active emergency shortages across monitored facilities."*
- **Loading States:** Triage card and queue row skeletons.
- **Error States:** Prominent amber `Simulated Routing Fallback Active` alert inside Triage Card whenever OSRM is unavailable so operators verify margins manually.
- **Mobile/Responsive Behaviour:** Triage cards stack above queue; tapping an emergency opens the Triage & Dispatch panel in a full-screen sheet.

### Screen 11: Redistribution Centre (`/redistribution`)
- **Layout Hierarchy:** Page header (`Run Optimization Pass` + Objective Selector: `Balanced`, `Fastest Delivery`, `Minimize Expiry Waste`, `Lowest Transport Cost`) -> 4 Impact KPI Cards (`ESTIMATED`) -> Split Workspace (7-col Ranked Recommendations Table + 5-col Selected Match Inspector with Donor/Recipient Balance, Four-Dimension Feasibility Checklist, AI Explanation Card, and `Create Transfer Request` CTA).
- **Main Components:** `OptimizationObjectiveTabs`, `RecommendationRankTable`, `DonorRecipientComparisonCard`, `FeasibilityChecklist`, `BeforeAfterCoverChart` (Recharts), `AiExplanationPanel`, `CreateTransferModal`.
- **Information Displayed:** Donor -> Recipient, medicine & FEFO batch(es), recommended quantity, donor post-transfer days of cover (safety floor check), recipient post-transfer days of cover, road distance, ETA vs. deadline margin, estimated transport cost, route provenance (`OSRM` vs `SIMULATED`), composite score.
- **Tables and Charts:** Ranked Recommendations Table; Recharts Grouped Bar Chart comparing Donor & Recipient Days of Cover Before vs. After transfer.
- **User Interactions:** Switch optimization objective to re-rank proposals; adjust proposed quantity within server-validated safe bounds; click `Create Transfer Request` (never auto-approved by AI); click `Compare Alternative Donors` -> `/logistics/transport`.
- **Filters:** Recipient, Donor, Medicine, Feasibility (`Feasible Only` vs `Include Tight-Margin`), Cold-Chain Match, Max Distance/Cost, Objective Mode.
- **Empty States:** *"No feasible donor-recipient matches found"* with CTA `Review Procurement Recommendations` (`/procurement`).
- **Loading States:** Optimization progress indicator + Inspector skeletons.
- **Error States:** Stale-stock conflict alert (*"Donor batch balance changed in ledger — refresh recommendations"*).
- **Mobile/Responsive Behaviour:** Recommendations render as match cards; tapping opens Inspector as a slide-over sheet.

### Screen 12: Logistics Network Map (`/logistics/map`)
- **Layout Hierarchy:** Full-bleed Leaflet canvas (`calc(100vh - 56px)`) with collapsible top-left Layer & Filter Panel, bottom-left Map Legend (facility shapes/colors + solid OSRM vs. dashed Simulated polylines), and right floating Entity/Route Inspector Drawer.
- **Main Components:** `InteractiveLeafletMap` (SSR-disabled), `MapLayerControlPanel`, `FacilityMarkerCluster`, `RoutePolylineLayer`, `MapLegendCard`, `MapEntityInspectorDrawer`, `RoutingAdapterHealthBadge`.
- **Information Displayed:** Plotted facilities (colored by worst risk tier), active transfer corridors, recommended redistribution routes, point-to-point Haversine vs. OSRM road distance, ETA, cost, cold-chain flags, and provenance badges.
- **Tables and Charts:** Compact route-leg breakdown table inside the Route Inspector Drawer + accessible `List View` toggle.
- **User Interactions:** Pan/zoom, toggle map layers (`Facilities`, `Surplus Donors`, `Critical Recipients`, `Active Transfers`, `Recommended Routes`, `Cold-Chain`), click two facilities for instant route/ETA/cost inspection, deep-link to Facility Detail or Transport Comparison.
- **Filters:** Region, Facility Type, Risk Tier, Medicine, Route Layer toggles.
- **Empty States:** Map stays centered on network bounds with non-blocking toast: *"No routes match active filters."*
- **Loading States:** Neutral canvas shimmer with *"Loading network geometry..."* status.
- **Error States:** Basemap tile failure fallback banner (*"Basemap tiles unavailable — displaying schematic coordinate grid"*); OSRM outage automatically switches polylines to dashed `SIMULATED` style with legend alert.
- **Mobile/Responsive Behaviour:** Layer controls collapse to a floating `Layers & Filters` pill; inspector opens as a draggable bottom sheet.

### Screen 13: Transportation Comparison (`/logistics/transport`)
- **Layout Hierarchy:** Page header -> Route Evaluation Query Bar (Recipient, Medicine, Quantity, Dispatch Time, Vehicle Mode) -> Routing Engine Status Banner -> Side-by-Side Candidate Donor/Route Comparison Matrix (up to 4 options) -> Time vs. Cost Chart + Itemized Cost Breakdown Table.
- **Main Components:** `RouteEvaluationQueryBar`, `CandidateOptionComparisonCards`, `TransportCostBreakdownTable`, `TimeVsCostChart` (Recharts), `DeliveryDeadlinePassFailBadge`, `SelectRouteCTA`.
- **Information Displayed:** Straight-line vs. road distance (km), detour ratio, transit time + buffer, total ETA, delivery deadline slack/breach, itemized cost (base + per-km + cold-chain + urgency), cost per unit delivered, provenance (`ESTIMATED` / `SIMULATED`).
- **Tables and Charts:** Multi-option Comparison Table highlighting `Fastest`, `Lowest Cost`, and `Best SLA Margin`; Recharts Scatter/Bar Chart of Transit Time vs. Cost with vertical crimson Delivery Deadline line.
- **User Interactions:** Change dispatch time or vehicle mode to recalculate ETA/cost deterministically; compare OSRM vs. Simulated baseline; click `Select & Draft Transfer` -> `/transfers/new`.
- **Filters:** Recipient Need, Vehicle/Cold-Chain Mode, Meets Delivery Deadline Only toggle, Max Cost.
- **Empty States:** *"Select a recipient facility and medicine above to compare candidate donor routes and transportation costs."*
- **Loading States:** Comparison card and chart skeletons.
- **Error States:** Hard deadline breach warning; server-blocked cold-chain mismatch error (non-refrigerated vehicle selected for 2–8°C medicine).
- **Mobile/Responsive Behaviour:** Horizontally swipeable comparison cards or stacked expandable option cards.

### Screen 14: Procurement Centre (`/procurement`)
- **Layout Hierarchy:** Page header (`Export Procurement Plan CSV`, `Create Manual Requisition`) -> 4 Procurement KPI Cards -> Procurement Recommendations Table (bulk-selectable) + Expandable Order Sizing & Rationale Drawer.
- **Main Components:** `ProcurementKpiRow`, `ProcurementRecommendationTable`, `TriggerReasonBadge` (`No Surplus`, `Deadline Breach`, `Cost Threshold`), `OrderSizingDrawer`, `AiProcurementRationaleCard`, `RequisitionStatusTag`.
- **Information Displayed:** Medicine, target facility/hub, current stock, projected deficit, why redistribution was insufficient, recommended order quantity, estimated unit & total cost (`ESTIMATED`), supplier lead time, order-by date, requisition status (`Recommended`, `Drafted`, `Submitted`, `Ordered`).
- **Tables and Charts:** Procurement Recommendations Table; Recharts mini bar chart inside Drawer comparing *Deficit* vs. *Redistributable Surplus* vs. *Recommended Order*.
- **User Interactions:** Bulk-select items to consolidate into a regional draft requisition; adjust order quantity with live cost recalculation; inspect AI explanation; update status (RBAC: Coordinator/Admin).
- **Filters:** Urgency, Facility/Region, Medicine Category, Trigger Reason, Requisition Status.
- **Empty States:** *"No external procurement needed — network inventory and redistribution cover projected demand."*
- **Loading States:** 4 KPI skeletons + 10-row table skeleton.
- **Error States:** Inline quantity validation; RBAC `403` guard on submission.
- **Mobile/Responsive Behaviour:** Procurement cards showing Recommended Qty, Order-By Date, and Trigger Reason pill.

### Screen 15: Transfer Request, Approval, Dispatch & Tracking (`/transfers`, `/transfers/new`, `/transfers/[transferId]`)
- **Layout Hierarchy:**
  - *Transfer Pipeline (`/transfers`):* Header (`New Transfer Request`, `Table / Pipeline` toggle) -> Lifecycle Tabs with counts (`All`, `Pending Approval`, `Approved / Preparing`, `Dispatched / In Transit`, `Delivered`, `Rejected / Cancelled`) -> Dense Transfers Table.
  - *Create Transfer Request (`/transfers/new`):* Guided 3-step form (1. Recipient Need & Medicine, 2. Donor Facility, FEFO Batch & Quantity, 3. Route, Cold-Chain Vehicle, ETA/Cost Review & Submit) — pre-populated when launched from Redistribution, Emergency, or Transport Comparison.
  - *Transfer Detail & Tracking (`/transfers/[transferId]`):* Header with role-gated Lifecycle Action Bar (`Approve`, `Reject`, `Mark Dispatched`, `Update Transit Status`, `Confirm Receipt`, `Cancel`) -> Horizontal 5-Step Lifecycle Stepper (`Requested` -> `Approved` -> `Dispatched` -> `In Transit` -> `Delivered & Reconciled`) -> 2-column Workspace (7-col Route Map + Batch Manifest Table; 5-col SLA Countdown Card + Immutable Audit Timeline + Collapsed AI Context).
- **Main Components:** `TransferStatusTabs`, `TransferPipelineTable`, `CreateTransferStepperForm`, `TransferLifecycleStepper`, `TransferRouteMap` (Leaflet), `BatchManifestTable`, `ApproveRejectModal`, `DispatchHandoffModal`, `ReceiptReconciliationModal`, `TransferAuditTimeline`.
- **Information Displayed:** Transfer ID (monospace), priority, lifecycle status, donor -> recipient, reserved/dispatched/received batches & quantities, expiry dates, cold-chain check, distance/ETA/cost snapshot, SLA status (`On Time`, `At Risk`, `Delayed`), approver, dispatch & receipt timestamps, discrepancy notes.
- **Tables and Charts:** Transfers Pipeline Table, Batch Manifest Table, Route Tracking Map.
- **User Interactions:** Create transfer request; Coordinator/Admin approves or rejects (mandatory rejection reason); Donor/Logistics confirms dispatch (writes `TRANSFER_OUT`); Recipient Pharmacist confirms receipt & reconciles any damaged/short quantity (writes `TRANSFER_IN` to ledger).
- **Filters:** Status Tab, Priority, Donor, Recipient, Medicine, SLA Status, Date Range.
- **Empty States:** Per-tab empty states (e.g., *"No transfers awaiting your approval"*).
- **Loading States:** Preserved tab bar + table skeleton; stepper and 2-column detail skeletons.
- **Error States:** Optimistic-concurrency conflict banner if transfer state or batch balance changed; invalid state-transition server errors.
- **Mobile/Responsive Behaviour:** Horizontal stepper switches to vertical progress list; transfer pipeline converts to action cards with one-tap inspect/approve.

### Screen 16: Notifications & Alerts Center (`/notifications` + Header Bell Popover)
- **Layout Hierarchy:** Page header (`Mark All Read`, `Alert Preferences` link) -> Category Filter Tabs (`All`, `Critical Stockouts`, `Expiry & FEFO`, `Transfer Approvals`, `Delivery SLA & Transit`, `System / Routing`) -> Chronological Alert Feed with Unread Indicator and Direct Action Buttons.
- **Main Components:** `NotificationCategoryTabs`, `AlertFeedList`, `AlertSeverityIcon`, `DirectActionLinkButton`, `HeaderNotificationPopover`.
- **Information Displayed:** Alert severity, category, concise operational summary, affected facility/medicine/transfer, timestamp, read/unread state, and direct deep-link action (`Review Transfer`, `Inspect Stockout`, `Open Map`).
- **Tables and Charts:** Structured scannable feed list (grouped by Today / Earlier).
- **User Interactions:** Click alert to mark read and navigate directly to the relevant screen/entity; bulk mark read; filter unread only.
- **Filters:** Category tab, Severity (`Critical`, `Warning`, `Info`), Unread Only toggle, Facility scope.
- **Empty States:** *"You're all caught up — no unread alerts."*
- **Loading States:** 8-row notification card skeletons.
- **Error States:** Inline retry banner if alert stream fails to load.
- **Mobile/Responsive Behaviour:** Full-width stacked alert cards with large tap targets; popover becomes full-width drawer on mobile.

### Screen 17: AI Assistant (`/assistant` + Global Contextual Drawer)
- **Layout Hierarchy:** Persistent Top AI Guardrail Banner -> 2-column Desktop Workspace (4-col Context Entity Picker & Session History + 8-col Structured Explanation Thread & Prompt Composer).
- **Main Components:** `AiGuardrailBanner`, `ContextEntityPicker`, `SuggestedOperationalPrompts`, `StructuredAiResponseCard`, `CitationChip` (deep-links to verified/deterministic source), `PromptInputBar`.
- **Information Displayed:** Plain-language explanations of stockout drivers, donor-recipient ranking trade-offs across all 4 intelligence dimensions, procurement rationale, and scenario impact summaries—always citing deterministic backend outputs with provenance badges.
- **Tables and Charts:** Read-only comparison citation tables embedded inside AI responses (strictly grounded in backend data).
- **User Interactions:** Bind session to a Facility, Medicine, Stockout, Transfer, or Recommendation; select starter prompts; click any cited entity chip to navigate to its source screen; copy explanation summary into notes.
- **Filters:** Filter session history by Context Type (`Stockout`, `Redistribution`, `Expiry`, `Logistics`, `Scenario`).
- **Empty States:** 4 contextual starter prompt cards based on active network alerts.
- **Loading States:** Streaming response skeleton (*"Reading deterministic forecast & transfer records..."*).
- **Error States:** Graceful degradation banner when LLM provider is unavailable (*"AI explanation service is temporarily unavailable; all deterministic forecasts, routes, and redistribution tools remain fully operational"*) with links to raw metric panels.
- **Mobile/Responsive Behaviour:** Context sidebar collapses to a top entity-selector sheet; full-height chat layout with sticky composer.

### Screen 18: Scenario Simulator (`/simulator`)
- **Layout Hierarchy:** Prominent `SIMULATED SCENARIO SANDBOX` Banner (non-destructive notice) -> 2-column Split Workspace (4-col Sticky Parameter Control Panel + 8-col Baseline vs. Simulated Impact Dashboard).
- **Main Components:** `SandboxModeBanner`, `ScenarioPresetSelector` (Demand Surge, Road Closure, Hub Outage, Supplier Delay), `ParameterControls`, `RunSimulationButton`, `BaselineVsSimulatedKpiDiffCards`, `ScenarioImpactCharts` (Recharts), `ImpactedFacilitiesDeltaTable`.
- **Information Displayed:** Configurable stress parameters (demand multiplier %, facility disruption toggle, transit delay %, cost multiplier %, safety-stock floor, horizon) and deterministic before/after deltas (stockouts triggered, units saved, unmet deficit, transport cost delta, deadline breaches).
- **Tables and Charts:** Recharts Grouped Bar Chart (Baseline vs. Simulated outcomes); Recharts Dual-Curve Network Coverage Timeline; Impacted Facilities Delta Table.
- **User Interactions:** Load preset or adjust sliders; run deterministic simulation; compare against live baseline or saved scenarios; open AI impact summary; reset to live baseline.
- **Filters:** Region, Facility subset, Medicine Category scope.
- **Empty States:** Displays live baseline metrics with prompt to choose a preset or adjust parameters and run simulation.
- **Loading States:** Calculation overlay on results pane while keeping parameter controls visible.
- **Error States:** Parameter bounds validation; timeout retry banner.
- **Mobile/Responsive Behaviour:** Segmented top switch (`Configure Parameters` | `Simulation Results`).

### Screen 19: Analytics & Audit Logs (`/analytics`)
- **Layout Hierarchy:** Page header (Date Range Picker, `Export CSV`) -> Top Tabs (`Supply Chain Analytics` | `System Audit Logs`) -> *Analytics:* 4 Executive KPIs + 2x2 Recharts Grid + Facility Performance Benchmark Table; *Audit Logs:* Filterable Immutable Audit Table + Read-Only JSON Diff Drawer.
- **Main Components:** `DateRangePicker`, `AnalyticsKpiRow`, `StockoutPreventionTrendChart`, `ExpiryWasteReductionChart`, `TransportSlaEfficiencyChart`, `ForecastAccuracyChart`, `FacilityBenchmarkTable`, `AuditLogTable`, `AuditEventDetailDrawer`.
- **Information Displayed:** Stockouts prevented, expiry waste avoided, average approval-to-delivery time, on-time SLA %, total transport spend & cost per unit, forecast accuracy (MAE/MAPE vs. verified actuals); immutable audit events (Event ID, timestamp, actor & role, action type, entity, before/after diff).
- **Tables and Charts:** 4 Recharts charts, Facility Benchmark Table, Immutable Audit Log Table.
- **User Interactions:** Click chart points to filter benchmark table; click audit log row to inspect before/after diff drawer; export CSV (RBAC gated).
- **Filters:** Date Range, Region, Facility, Medicine Category (Analytics); Actor, Action Type, Entity Type, Entity ID search, Date Range (Audit Logs).
- **Empty States:** *"No analytics data or audit events recorded for the selected date range."*
- **Loading States:** 2x2 chart skeletons; 15-row audit table skeleton.
- **Error States:** Isolated chart error cards; `403 Forbidden` for unauthorized audit export attempts.
- **Mobile/Responsive Behaviour:** 2x2 grid stacks to single column; audit rows convert to timeline cards with `View Diff` button.

### Screen 20: Administration & Settings (`/admin`)
*(Strictly gated to `System Admin`; non-admin users see a `403 Access Restricted` screen.)*
- **Layout Hierarchy:** Page header -> Left Vertical Settings Rail (`220px` desktop, horizontal tabs mobile): `Users & Roles (RBAC)`, `Forecasting & Thresholds`, `Logistics & Routing Adapter`, `Synthetic Data & Seeding`, `System Health` -> Settings Canvas (`max-w-4xl`) with dirty-state `Save Changes` bar.
- **Main Components:** `AdminSubNav`, `UserRoleManagementTable`, `RolePermissionMatrixPreview`, `ForecastThresholdForm`, `RoutingAdapterConfigCard`, `SyntheticDataManagerCard`, `SystemHealthStatusGrid`.
- **Information Displayed:** User roster, roles, facility scopes, forecasting method/window/alpha, stockout & expiry tier cutoffs, donor safety-stock floor, OSRM endpoint/timeout/fallback toggle, transport cost rate card (`ESTIMATED / SIMULATED`), synthetic dataset counts, service health status.
- **Tables and Charts:** User & Role Table; Read-Only RBAC Permission Matrix Table.
- **User Interactions:** Manage users & roles; update calculation thresholds with inline validation (all mutations logged to Audit Logs); test OSRM connection; reset synthetic dataset via typed confirmation modal.
- **Filters:** User search, Role, Facility, Active/Suspended status.
- **Empty States:** *"No users match your search filter."*
- **Loading States:** Form and table skeletons.
- **Error States:** Cross-field threshold validation (e.g., critical days must be `<` warning days); OSRM test failure displays latency/timeout details while confirming Simulated Fallback remains active.
- **Mobile/Responsive Behaviour:** Horizontal scrollable settings tabs; single-column form fields; sticky bottom save bar.

---

## 6. Authentication, Onboarding & System Boundary States

- **Sign In (`/login`):** Centered navy-accented card on `#F8FAFC`, Auth.js sign-in form, inline invalid-credential alert, keyboard focus management, and non-production synthetic demo role indicator.
- **First-Login Onboarding (`/onboarding`):** Shown only when a newly provisioned user lacks an assigned default facility/region view preference or needs to acknowledge synthetic-data operational rules; redirects immediately to `/dashboard` once confirmed.
- **System Boundary Screens:** Dedicated `403 Insufficient Permissions` (shows current role + required role + Return CTA), `404 Not Found` (with `⌘K` search CTA), and `500 Unexpected Error` (`error.tsx` with retry and digest ID, never raw stack traces).


## Phase 0C.2 — Approved operational and permission contract
This binding addendum supersedes legacy role labels and conflicting transfer/accounting behavior in this UI specification. Use exactly six role codes: PLATFORM_ADMIN, FACILITY_MANAGER, INVENTORY_OFFICER, LOGISTICS_COORDINATOR, PROCUREMENT_OFFICER, AUDITOR. Display names may be human-friendly, but permission checks use these codes and active FacilityMembership scope. Network donor views show aggregated eligible candidate summaries only; never show another facility's raw ledger, quarantine notes, manual adjustments or internal audit details. UI action visibility is advisory; server APIs enforce permissions.

Transfer screens implement PROPOSED → PENDING_APPROVAL → RESERVED → DISPATCHED → IN_TRANSIT → PARTIALLY_RECEIVED → COMPLETED, with REJECTED/CANCELLED/EXCEPTION outcomes. Do not show a separate APPROVED stage. Approval means reservation succeeded atomically. Dispatch uses pre-reserved batch allocations. Reservation expiry is visible and based on the injected scenario clock. Cancellation is unavailable after dispatch. Receipt separately captures good and damaged quantities per shipment batch; missing units use close-exception with mandatory reason. Inventory displays physical, reserved, quarantined, expired, usable and in-transit as distinct quantities; in-transit is not on-hand. Costs use INR and SIMULATED provenance. Full definitions: `IMPLEMENTATION_CONTRACT.md`.
