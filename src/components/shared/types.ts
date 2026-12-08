/**
 * Shared frontend display contracts aligned to docs/API_CONTRACTS.md
 * and Phase 0C.2 approved rules.
 */

import type { RoleCode } from "@/contracts/auth";

export type CanonicalRoleCode = RoleCode;

export type DataProvenance = "VERIFIED" | "ESTIMATED" | "SIMULATED";

export type SemanticTone =
  | "critical"
  | "warning"
  | "caution"
  | "healthy"
  | "surplus"
  | "ai"
  | "neutral";

export type CanonicalTransferStatus =
  | "PROPOSED"
  | "PENDING_APPROVAL"
  | "RESERVED"
  | "DISPATCHED"
  | "IN_TRANSIT"
  | "PARTIALLY_RECEIVED"
  | "COMPLETED"
  | "REJECTED"
  | "CANCELLED"
  | "EXCEPTION";

export type MedicineCriticality = "CRITICAL" | "HIGH" | "NORMAL" | "LOW";

export type UrgencyTier = "CRITICAL_IMMINENT" | "HIGH" | "MODERATE" | "LOW";

export type ForecastDataQuality = "SUFFICIENT" | "LIMITED" | "INSUFFICIENT";

export type RouteSource =
  | "OSRM"
  | "OTHER_PROVIDER"
  | "CACHE"
  | "SIMULATED"
  | "UNAVAILABLE";

export type ForecastHorizonDays = 7 | 14 | 30;

export interface ShellFacilitySummary {
  id: string;
  code: string;
  name: string;
  type: "HOSPITAL" | "CLINIC" | "PHARMACY" | "WAREHOUSE" | string;
  status: string;
  region?: string;
  storageCapabilities: string[];
  riskTone?: SemanticTone;
}

export interface ShellUserProfile {
  id: string;
  name: string;
  email: string;
  roles: CanonicalRoleCode[];
  facilityIds: string[];
  isMockPreview?: boolean;
}

export type NotificationCategory =
  | "STOCKOUT"
  | "EXPIRY"
  | "TRANSFER"
  | "SLA"
  | "SYSTEM";

export interface ShellNotificationItem {
  id: string;
  category: NotificationCategory;
  severity: "critical" | "warning" | "caution" | "healthy" | "neutral";
  title: string;
  summary: string;
  facilityCode?: string;
  entityCode?: string;
  timestampLabel: string;
  href: string;
  actionLabel: string;
  read: boolean;
  provenance: DataProvenance;
}

export interface GlobalSearchItem {
  id: string;
  group: "Screen" | "Facility" | "Medicine" | "Batch" | "Transfer";
  title: string;
  subtitle: string;
  code?: string;
  href: string;
  tone?: SemanticTone;
  provenance?: DataProvenance;
}
