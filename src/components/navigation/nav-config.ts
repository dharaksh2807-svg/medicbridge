import type * as React from "react";
import {
  ArrowLeftRight,
  BarChart3,
  Bell,
  Boxes,
  Building2,
  CalendarClock,
  ClipboardCheck,
  FlaskConical,
  LayoutDashboard,
  Map,
  Pill,
  Settings,
  ShoppingCart,
  Siren,
  Sparkles,
  TrendingDown,
  Truck,
} from "lucide-react";
import type { CanonicalRoleCode } from "../shared/types";

export type NavBadgeTone =
  "critical" | "warning" | "caution" | "surplus" | "neutral";

export type NavBadgeKey =
  | "criticalEmergencies"
  | "unreadNotifications"
  | "stockoutRisks"
  | "expiringBatches"
  | "redistributionMatches"
  | "activeTransfers";

export interface NavItemConfig {
  id: string;
  label: string;
  shortLabel?: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  badgeKey?: NavBadgeKey;
  badgeTone?: NavBadgeTone;
  badgeSuffix?: string;
  /** Advisory UI-only visibility hint; server APIs enforce actual RBAC. */
  requiredRoles?: CanonicalRoleCode[];
}

export interface NavGroupConfig {
  id: string;
  label: string;
  items: NavItemConfig[];
}

export const NAV_GROUPS: NavGroupConfig[] = [
  {
    id: "command",
    label: "Command",
    items: [
      {
        id: "dashboard",
        label: "Operational Dashboard",
        shortLabel: "Dashboard",
        href: "/dashboard",
        icon: LayoutDashboard,
      },
      {
        id: "emergency",
        label: "Emergency Intelligence",
        shortLabel: "Emergency",
        href: "/intelligence/emergency",
        icon: Siren,
        badgeKey: "criticalEmergencies",
        badgeTone: "critical",
      },
      {
        id: "notifications",
        label: "Notifications & Alerts",
        shortLabel: "Alerts",
        href: "/notifications",
        icon: Bell,
        badgeKey: "unreadNotifications",
        badgeTone: "warning",
      },
    ],
  },
  {
    id: "network-inventory",
    label: "Network & Inventory",
    items: [
      {
        id: "facilities",
        label: "Facilities",
        href: "/facilities",
        icon: Building2,
      },
      {
        id: "medicines",
        label: "Medicine Catalogue",
        shortLabel: "Medicines",
        href: "/medicines",
        icon: Pill,
      },
      {
        id: "inventory",
        label: "Inventory & Batches",
        shortLabel: "Inventory",
        href: "/inventory",
        icon: Boxes,
      },
    ],
  },
  {
    id: "predictive-intelligence",
    label: "Predictive Intelligence",
    items: [
      {
        id: "stockouts",
        label: "Stockout Intelligence",
        shortLabel: "Stockouts",
        href: "/intelligence/stockouts",
        icon: TrendingDown,
        badgeKey: "stockoutRisks",
        badgeTone: "warning",
        badgeSuffix: "<7d",
      },
      {
        id: "expiry",
        label: "Expiry Intelligence",
        shortLabel: "Expiry",
        href: "/intelligence/expiry",
        icon: CalendarClock,
        badgeKey: "expiringBatches",
        badgeTone: "caution",
        badgeSuffix: "≤30d",
      },
    ],
  },
  {
    id: "redistribution-logistics",
    label: "Redistribution & Logistics",
    items: [
      {
        id: "redistribution",
        label: "Redistribution Centre",
        shortLabel: "Redistribute",
        href: "/redistribution",
        icon: ArrowLeftRight,
        badgeKey: "redistributionMatches",
        badgeTone: "surplus",
      },
      {
        id: "logistics-map",
        label: "Logistics Network Map",
        shortLabel: "Network Map",
        href: "/logistics/map",
        icon: Map,
      },
      {
        id: "logistics-transport",
        label: "Transport Comparison",
        shortLabel: "Transport",
        href: "/logistics/transport",
        icon: Truck,
      },
      {
        id: "transfers",
        label: "Transfers & Tracking",
        shortLabel: "Transfers",
        href: "/transfers",
        icon: ClipboardCheck,
        badgeKey: "activeTransfers",
        badgeTone: "neutral",
      },
      {
        id: "procurement",
        label: "Procurement Centre",
        shortLabel: "Procurement",
        href: "/procurement",
        icon: ShoppingCart,
      },
    ],
  },
  {
    id: "governance",
    label: "Decision Support & Governance",
    items: [
      {
        id: "assistant",
        label: "AI Assistant",
        href: "/assistant",
        icon: Sparkles,
      },
      {
        id: "simulator",
        label: "Scenario Simulator",
        shortLabel: "Simulator",
        href: "/simulator",
        icon: FlaskConical,
      },
      {
        id: "analytics",
        label: "Analytics & Audit Logs",
        shortLabel: "Analytics",
        href: "/analytics",
        icon: BarChart3,
      },
      {
        id: "admin",
        label: "Admin & Settings",
        shortLabel: "Admin",
        href: "/admin",
        icon: Settings,
        requiredRoles: ["PLATFORM_ADMIN"],
      },
    ],
  },
];

/**
 * Segment labels for dynamic breadcrumb construction across all Screen Map routes.
 */
export const ROUTE_SEGMENT_LABELS: Record<string, string> = {
  dashboard: "Operational Dashboard",
  intelligence: "Predictive Intelligence",
  emergency: "Emergency Intelligence",
  stockout: "Stockout Intelligence",
  stockouts: "Stockout Intelligence",
  expiry: "Expiry Intelligence",
  notifications: "Notifications & Alerts",
  facilities: "Facilities",
  medicines: "Medicine Catalogue",
  inventory: "Inventory & Batches",
  batches: "Batches",
  redistribution: "Redistribution Centre",
  logistics: "Logistics",
  map: "Network Map",
  transport: "Transport Comparison",
  transfers: "Transfers & Tracking",
  new: "New Transfer Request",
  procurement: "Procurement Centre",
  assistant: "AI Assistant",
  simulator: "Scenario Simulator",
  analytics: "Analytics & Audit Logs",
  admin: "Admin & Settings",
};

/** Routes whose UI has not been mounted in the prototype. */
export const UNAVAILABLE_NAV_PATHS = [
  "/notifications",
  "/logistics/transport",
  "/assistant",
  "/analytics",
  "/admin",
];
export function isNavigationAvailable(href: string): boolean {
  return !UNAVAILABLE_NAV_PATHS.includes(href.split("?")[0]);
}
