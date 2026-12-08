export { DashboardShell, type DashboardShellProps } from "./dashboard-shell";
export { AuthenticatedDashboardShell } from "./authenticated-dashboard-shell";
export { AppSidebar } from "./app-sidebar";
export { AppHeader } from "./app-header";
export {
  Breadcrumbs,
  buildBreadcrumbs,
  type BreadcrumbItem,
  type BreadcrumbsProps,
} from "./breadcrumbs";
export { FacilitySelector } from "./facility-selector";
export {
  GlobalSearchTrigger,
  GlobalSearchDialog,
} from "./global-search";
export { NotificationIndicator } from "./notification-indicator";
export { UserProfileMenu } from "./user-profile-menu";
export {
  ShellProvider,
  useShell,
  type RoutingEngineHealth,
  type ShellContextValue,
  type ShellProviderProps,
} from "./shell-context";
export {
  NAV_GROUPS,
  ROUTE_SEGMENT_LABELS,
  type NavBadgeKey,
  type NavBadgeTone,
  type NavGroupConfig,
  type NavItemConfig,
} from "./nav-config";
export {
  MOCK_DEMO_USERS,
  MOCK_FACILITIES,
  MOCK_FACILITY_IDS,
  MOCK_NAV_BADGE_COUNTS,
  MOCK_NOTIFICATIONS,
  MOCK_SEARCH_ITEMS,
} from "./mock-shell-data";
