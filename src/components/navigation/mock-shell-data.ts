import type {
  CanonicalRoleCode,
  GlobalSearchItem,
  ShellFacilitySummary,
  ShellNotificationItem,
  ShellUserProfile,
} from "../shared/types";
import type { NavBadgeKey } from "./nav-config";

/**
 * SYNTHETIC DEMONSTRATION FIXTURES (Phase 1B Mock Shell Data)
 * Aligned to docs/DEMO_SCENARIO.md and Phase 0C.2 canonical roles.
 * Replace via server-loaded DTOs / API endpoints during Phase 1 integration.
 */

export const MOCK_FACILITY_IDS = {
  A: "10000000-0000-4000-8000-000000000001",
  B: "10000000-0000-4000-8000-000000000002",
  C: "10000000-0000-4000-8000-000000000003",
} as const;

export const MOCK_FACILITIES: ShellFacilitySummary[] = [
  {
    id: MOCK_FACILITY_IDS.A,
    code: "DEMO-A",
    name: "Synthetic Central Community Hospital",
    type: "HOSPITAL",
    status: "ACTIVE",
    region: "Metro Central (Synthetic)",
    storageCapabilities: ["AMBIENT"],
    riskTone: "critical",
  },
  {
    id: MOCK_FACILITY_IDS.B,
    code: "DEMO-B",
    name: "Synthetic North District Hospital",
    type: "HOSPITAL",
    status: "ACTIVE",
    region: "Metro North (Synthetic)",
    storageCapabilities: ["AMBIENT", "COLD_CHAIN_2_8C"],
    riskTone: "surplus",
  },
  {
    id: MOCK_FACILITY_IDS.C,
    code: "DEMO-C",
    name: "Synthetic East Care Centre",
    type: "CLINIC",
    status: "ACTIVE",
    region: "Metro East (Synthetic)",
    storageCapabilities: ["AMBIENT"],
    riskTone: "healthy",
  },
];

export const MOCK_DEMO_USERS: Record<CanonicalRoleCode, ShellUserProfile> = {
  PLATFORM_ADMIN: {
    id: "20000000-0000-4000-8000-000000000001",
    name: "Demo Platform Admin",
    email: "platform_admin@demo.medibridge.invalid",
    roles: ["PLATFORM_ADMIN"],
    facilityIds: [MOCK_FACILITY_IDS.A, MOCK_FACILITY_IDS.B, MOCK_FACILITY_IDS.C],
    isMockPreview: true,
  },
  FACILITY_MANAGER: {
    id: "20000000-0000-4000-8000-000000000002",
    name: "Demo Facility Manager",
    email: "facility_manager@demo.medibridge.invalid",
    roles: ["FACILITY_MANAGER"],
    facilityIds: [MOCK_FACILITY_IDS.B],
    isMockPreview: true,
  },
  INVENTORY_OFFICER: {
    id: "20000000-0000-4000-8000-000000000003",
    name: "Demo Inventory Officer",
    email: "inventory_officer@demo.medibridge.invalid",
    roles: ["INVENTORY_OFFICER"],
    facilityIds: [MOCK_FACILITY_IDS.A],
    isMockPreview: true,
  },
  LOGISTICS_COORDINATOR: {
    id: "20000000-0000-4000-8000-000000000004",
    name: "Demo Logistics Coordinator",
    email: "logistics_coordinator@demo.medibridge.invalid",
    roles: ["LOGISTICS_COORDINATOR"],
    facilityIds: [MOCK_FACILITY_IDS.B],
    isMockPreview: true,
  },
  PROCUREMENT_OFFICER: {
    id: "20000000-0000-4000-8000-000000000005",
    name: "Demo Procurement Officer",
    email: "procurement_officer@demo.medibridge.invalid",
    roles: ["PROCUREMENT_OFFICER"],
    facilityIds: [MOCK_FACILITY_IDS.A],
    isMockPreview: true,
  },
  AUDITOR: {
    id: "20000000-0000-4000-8000-000000000006",
    name: "Demo Read-Only Auditor",
    email: "auditor@demo.medibridge.invalid",
    roles: ["AUDITOR"],
    facilityIds: [MOCK_FACILITY_IDS.A],
    isMockPreview: true,
  },
};

export const MOCK_NOTIFICATIONS: ShellNotificationItem[] = [
  {
    id: "notif-stockout-demo-a",
    category: "STOCKOUT",
    severity: "critical",
    title: "Projected Stockout · Medicine X (DEMO-A)",
    summary:
      "Synthetic Central Community Hospital projected at ~4 days of supply (20 usable units vs 5/day baseline).",
    facilityCode: "DEMO-A",
    entityCode: "DEMO-X",
    timestampLabel: "Scenario baseline",
    href: "/intelligence/stockouts",
    actionLabel: "Inspect Stockout",
    read: false,
    provenance: "ESTIMATED",
  },
  {
    id: "notif-transfer-pending",
    category: "TRANSFER",
    severity: "caution",
    title: "Pending Approval · TRF-DEMO-001",
    summary:
      "Proposed redistribution from DEMO-B to DEMO-A awaits authorized donor facility manager approval.",
    facilityCode: "DEMO-B",
    entityCode: "TRF-DEMO-001",
    timestampLabel: "15m ago (simulated)",
    href: "/transfers",
    actionLabel: "Review Transfer",
    read: false,
    provenance: "SIMULATED",
  },
  {
    id: "notif-expiry-watch",
    category: "EXPIRY",
    severity: "warning",
    title: "Near-Expiry Batch · BATCH-B-NEAR",
    summary:
      "Eligible batch at Synthetic North District Hospital approaching 30-day FEFO review window.",
    facilityCode: "DEMO-B",
    entityCode: "BATCH-B-NEAR",
    timestampLabel: "1h ago (simulated)",
    href: "/intelligence/expiry",
    actionLabel: "Inspect Expiry",
    read: false,
    provenance: "ESTIMATED",
  },
  {
    id: "notif-routing-fallback",
    category: "SYSTEM",
    severity: "neutral",
    title: "Simulated Routing Fixtures Active",
    summary:
      "Using deterministic INR rate card and simulated road distance fixtures while live OSRM is optional.",
    timestampLabel: "System status",
    href: "/logistics/map",
    actionLabel: "Open Network Map",
    read: true,
    provenance: "SIMULATED",
  },
];

export const MOCK_SEARCH_ITEMS: GlobalSearchItem[] = [
  {
    id: "search-fac-a",
    group: "Facility",
    title: "Synthetic Central Community Hospital",
    subtitle: "Hospital · Metro Central (Synthetic) · Ambient",
    code: "DEMO-A",
    href: `/facilities/${MOCK_FACILITY_IDS.A}`,
    provenance: "SIMULATED",
  },
  {
    id: "search-fac-b",
    group: "Facility",
    title: "Synthetic North District Hospital",
    subtitle: "Hospital · Metro North (Synthetic) · Cold-Chain 2–8°C",
    code: "DEMO-B",
    href: `/facilities/${MOCK_FACILITY_IDS.B}`,
    provenance: "SIMULATED",
  },
  {
    id: "search-fac-c",
    group: "Facility",
    title: "Synthetic East Care Centre",
    subtitle: "Clinic · Metro East (Synthetic) · Ambient",
    code: "DEMO-C",
    href: `/facilities/${MOCK_FACILITY_IDS.C}`,
    provenance: "SIMULATED",
  },
  {
    id: "search-med-x",
    group: "Medicine",
    title: "Synthetic Medicine X (10 mg Tablet)",
    subtitle: "Demo Catalogue Item · Ambient Storage",
    code: "DEMO-X",
    href: "/medicines",
    provenance: "SIMULATED",
  },
  {
    id: "search-batch-b1",
    group: "Batch",
    title: "BATCH-B-LONG · Medicine X",
    subtitle: "DEMO-B · Released · FEFO Eligible",
    code: "BATCH-B-LONG",
    href: "/inventory",
    provenance: "SIMULATED",
  },
  {
    id: "search-trf-001",
    group: "Transfer",
    title: "TRF-DEMO-001 · DEMO-B → DEMO-A",
    subtitle: "Medicine X · Pending Approval",
    code: "TRF-DEMO-001",
    href: "/transfers",
    provenance: "SIMULATED",
  },
  {
    id: "search-scr-dashboard",
    group: "Screen",
    title: "Operational Dashboard",
    subtitle: "Command overview, risk queue, and transfer summary",
    href: "/dashboard",
  },
  {
    id: "search-scr-emergency",
    group: "Screen",
    title: "Emergency Intelligence",
    subtitle: "Deterministic triage tiers and hard delivery deadlines",
    href: "/intelligence/emergency",
  },
  {
    id: "search-scr-stockouts",
    group: "Screen",
    title: "Stockout Intelligence",
    subtitle: "Rolling average / exponential smoothing burn-down forecasts",
    href: "/intelligence/stockouts",
  },
  {
    id: "search-scr-expiry",
    group: "Screen",
    title: "Expiry Intelligence & FEFO",
    subtitle: "Near-expiry batches, FEFO ordering, and waste exposure",
    href: "/intelligence/expiry",
  },
  {
    id: "search-scr-redistribution",
    group: "Screen",
    title: "Redistribution Centre",
    subtitle: "Donor-recipient matching across safety stock and deadlines",
    href: "/redistribution",
  },
  {
    id: "search-scr-map",
    group: "Screen",
    title: "Logistics Network Map",
    subtitle: "Facility nodes, Haversine vs road routes, and active corridors",
    href: "/logistics/map",
  },
  {
    id: "search-scr-transport",
    group: "Screen",
    title: "Transport Comparison",
    subtitle: "Compare ETA, deadline margin, and simulated INR cost",
    href: "/logistics/transport",
  },
  {
    id: "search-scr-procurement",
    group: "Screen",
    title: "Procurement Centre",
    subtitle: "Replenishment guidance and purchase order workflows",
    href: "/procurement",
  },
  {
    id: "search-scr-simulator",
    group: "Screen",
    title: "Scenario Simulator",
    subtitle: "Non-destructive what-if demand, route, and supply stress tests",
    href: "/simulator",
  },
  {
    id: "search-scr-analytics",
    group: "Screen",
    title: "Analytics & Audit Logs",
    subtitle: "Supply chain trends and immutable audit trail",
    href: "/analytics",
  },
];

export const MOCK_NAV_BADGE_COUNTS: Partial<Record<NavBadgeKey, number>> = {
  criticalEmergencies: 1,
  unreadNotifications: 3,
  stockoutRisks: 1,
  expiringBatches: 2,
  redistributionMatches: 2,
  activeTransfers: 1,
};
