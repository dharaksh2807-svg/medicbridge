"use client";
import { isNavigationAvailable } from "./nav-config";

import * as React from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  Activity,
  FlaskConical,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldPlus,
  X,
} from "lucide-react";
import { useDialogFocus } from "@/components/shared/use-dialog-focus";
import { cn } from "@/components/shared/utils";
import { ROLE_DISPLAY_LABELS } from "@/components/shared/status-badge";
import {
  NAV_GROUPS,
  type NavBadgeTone,
  type NavItemConfig,
} from "./nav-config";
import { useShell } from "./shell-context";

const BADGE_TONE_CLASSES: Record<NavBadgeTone, string> = {
  critical: "bg-[#991B1B] text-white border-[#EF4444]/40",
  warning: "bg-[#9A3412] text-white border-[#F97316]/40",
  caution: "bg-[#854D0E] text-white border-[#FACC15]/40",
  surplus: "bg-[#075985] text-sky-50 border-[#38BDF8]/40",
  neutral: "bg-slate-700 text-slate-100 border-slate-600",
};

function isItemActive(pathname: string, item: NavItemConfig): boolean {
  if (item.href === "/dashboard") {
    return pathname === "/dashboard" || pathname === "/";
  }
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

function SidebarNavContent({
  collapsed,
  navLabel = "Primary operational navigation",
  onNavigate,
  onToggleCollapseOverride,
}: {
  collapsed: boolean;
  navLabel?: string;
  onNavigate?: () => void;
  onToggleCollapseOverride?: () => void;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { user, navBadges, routingHealth, toggleSidebarCollapsed } = useShell();

  const preservedQuery = React.useMemo(() => {
    const next = new URLSearchParams();
    const facilityId = searchParams.get("facilityId");
    const horizon = searchParams.get("horizon");
    if (facilityId) next.set("facilityId", facilityId);
    if (horizon) next.set("horizon", horizon);
    const str = next.toString();
    return str ? `?${str}` : "";
  }, [searchParams]);

  const primaryRole = user.roles[0] ?? "AUDITOR";

  return (
    <div className="flex h-full flex-col bg-[#0F172A] text-slate-200">
      {/* Top Brand Block */}
      <div
        className={cn(
          "flex h-14 shrink-0 items-center border-b border-[#1E293B]",
          collapsed ? "justify-center px-2" : "justify-between px-4",
        )}
      >
        <Link
          href={`/dashboard${preservedQuery}`}
          onClick={onNavigate}
          className="flex min-w-0 items-center gap-2.5 rounded-md py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
          title="MediBridge Operational Command"
        >
          <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-[#1E40AF] text-white ring-1 ring-blue-400/30">
            <ShieldPlus className="size-4.5" aria-hidden="true" />
          </span>
          {!collapsed ? (
            <span className="min-w-0">
              <span className="block truncate text-[15px] leading-5 font-semibold tracking-tight text-white">
                MediBridge
              </span>
              <span className="inline-flex items-center gap-1 text-[10px] font-medium uppercase tracking-[0.05em] text-sky-300">
                <FlaskConical className="size-2.5" aria-hidden="true" />
                Synthetic Data Mode
              </span>
            </span>
          ) : (
            <span className="sr-only">MediBridge Operational Command</span>
          )}
        </Link>
      </div>

      {/* Navigation Groups */}
      <nav
        aria-label={navLabel}
        className="mb-navy-scroll flex-1 space-y-3 overflow-y-auto px-2.5 py-2.5"
      >
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter(
            (item) =>
              isNavigationAvailable(item.href) &&
              (!item.requiredRoles ||
                item.requiredRoles.some((role) => user.roles.includes(role))),
          );
          if (visibleItems.length === 0) return null;

          return (
            <div key={group.id} className="space-y-1">
              {!collapsed ? (
                <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-[0.07em] text-slate-400">
                  {group.label}
                </p>
              ) : (
                <div
                  className="mx-2 my-1 border-t border-[#1E293B]"
                  aria-hidden="true"
                />
              )}

              <ul className="space-y-0.5">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const active = isItemActive(pathname, item);
                  const badgeCount = item.badgeKey
                    ? navBadges[item.badgeKey]
                    : undefined;
                  const showBadge =
                    typeof badgeCount === "number" && badgeCount > 0;
                  const badgeTone = item.badgeTone ?? "neutral";
                  const targetHref = `${item.href}${preservedQuery}`;

                  return (
                    <li key={item.id}>
                      <Link
                        href={targetHref}
                        onClick={onNavigate}
                        aria-current={active ? "page" : undefined}
                        title={collapsed ? item.label : undefined}
                        className={cn(
                          "group relative flex items-center rounded-md text-[13px] leading-5 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]",
                          collapsed
                            ? "justify-center px-2 py-2"
                            : "gap-2.5 px-2.5 py-1.5",
                          active
                            ? "bg-[#1E293B] text-white"
                            : "text-slate-300 hover:bg-[#1E293B]/70 hover:text-white",
                        )}
                      >
                        {/* 3px #3B82F6 active left bar per UI_SPECIFICATION.md §4.2 */}
                        {active ? (
                          <span
                            aria-hidden="true"
                            className="absolute inset-y-1.5 left-0 w-[3px] rounded-r bg-[#3B82F6]"
                          />
                        ) : null}

                        <Icon
                          className={cn(
                            "size-[18px] shrink-0",
                            active
                              ? "text-[#60A5FA]"
                              : "text-slate-400 group-hover:text-slate-200",
                          )}
                          aria-hidden="true"
                        />

                        <span
                          className={
                            collapsed ? "sr-only" : "min-w-0 flex-1 truncate"
                          }
                        >
                          {item.label}
                        </span>
                        {!collapsed ? (
                          showBadge ? (
                            <span
                              className={cn(
                                "mb-tabular inline-flex items-center rounded-full border px-1.5 py-0.5 text-[10px] leading-none font-semibold",
                                BADGE_TONE_CLASSES[badgeTone],
                              )}
                            >
                              {badgeCount}
                              {item.badgeSuffix
                                ? ` · ${item.badgeSuffix}`
                                : ""}
                            </span>
                          ) : null
                        ) : showBadge ? (
                          <>
                            <span
                              aria-hidden="true"
                              className="absolute top-1.5 right-1.5 size-2 rounded-full bg-[#3B82F6]"
                            />
                            <span className="sr-only">
                              {`, ${badgeCount} items`}
                            </span>
                          </>
                        ) : null}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>

      {/* Footer: Routing Adapter Health, Rail Toggle, Role Summary */}
      <div className="shrink-0 space-y-2 border-t border-[#1E293B] p-2.5">
        {!collapsed ? (
          <div className="flex items-center justify-between gap-2 rounded-md border border-[#1E293B] bg-[#0B1220] px-2.5 py-2 text-[11px]">
            <div className="flex min-w-0 items-center gap-2">
              <span
                className={cn(
                  "size-2 shrink-0 rounded-full",
                  routingHealth === "OSRM_LIVE"
                    ? "bg-emerald-400"
                    : "bg-amber-400",
                )}
                aria-hidden="true"
              />
              <span className="truncate font-medium text-slate-300">
                {routingHealth === "OSRM_LIVE"
                  ? "OSRM Routing Live"
                  : "Simulated Routing"}
              </span>
            </div>
            <Activity
              className="size-3.5 shrink-0 text-slate-400"
              aria-hidden="true"
            />
          </div>
        ) : (
          <div
            className="flex justify-center py-1"
            title={
              routingHealth === "OSRM_LIVE"
                ? "OSRM Routing Live"
                : "Simulated Routing Fallback Active"
            }
          >
            <span
              className={cn(
                "size-2.5 rounded-full",
                routingHealth === "OSRM_LIVE"
                  ? "bg-emerald-400"
                  : "bg-amber-400",
              )}
              aria-hidden="true"
            />
          </div>
        )}

        <div
          className={cn(
            "flex items-center",
            collapsed ? "justify-center" : "justify-between gap-2 px-1",
          )}
        >
          {!collapsed ? (
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-slate-200">
                {user.name}
              </p>
              <p className="truncate text-[11px] text-slate-400">
                {ROLE_DISPLAY_LABELS[primaryRole]}
              </p>
            </div>
          ) : null}

          <button
            type="button"
            onClick={onToggleCollapseOverride ?? toggleSidebarCollapsed}
            className="hidden size-8 shrink-0 items-center justify-center rounded-md text-slate-300 transition-colors hover:bg-[#1E293B] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] lg:inline-flex"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? (
              <PanelLeftOpen className="size-4" aria-hidden="true" />
            ) : (
              <PanelLeftClose className="size-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

export function AppSidebar() {
  const { mobileNavOpen, setMobileNavOpen, sidebarCollapsed } = useShell();
  const [compactOverlayOpen, setCompactOverlayOpen] = React.useState(false);
  const compactDrawerRef = React.useRef<HTMLDivElement>(null);
  const compactCloseRef = React.useRef<HTMLButtonElement>(null);
  const mobileDrawerRef = React.useRef<HTMLDivElement>(null);
  const closeButtonRef = React.useRef<HTMLButtonElement>(null);

  useDialogFocus({
    open: compactOverlayOpen,
    containerRef: compactDrawerRef,
    initialFocusRef: compactCloseRef,
    onClose: () => setCompactOverlayOpen(false),
  });

  useDialogFocus({
    open: mobileNavOpen,
    containerRef: mobileDrawerRef,
    initialFocusRef: closeButtonRef,
    onClose: () => setMobileNavOpen(false),
  });

  return (
    <>
      {/* XL+ Desktop Persistent Sidebar (256px expanded, collapsible to 68px rail) */}
      <aside
        aria-label="Sidebar navigation"
        className={cn(
          "hidden shrink-0 border-r border-[#1E293B] bg-[#0F172A] transition-[width] duration-200 xl:sticky xl:top-0 xl:block xl:h-screen",
          sidebarCollapsed ? "xl:w-[68px]" : "xl:w-64",
        )}
      >
        <SidebarNavContent collapsed={sidebarCollapsed} />
      </aside>

      {/* LG Compact Desktop Rail (1024px–1279px): 68px rail, expandable to 256px overlay */}
      <aside
        aria-label="Compact desktop navigation rail"
        aria-hidden={compactOverlayOpen || undefined}
        className="hidden shrink-0 border-r border-[#1E293B] bg-[#0F172A] lg:sticky lg:top-0 lg:block lg:h-screen lg:w-[68px] xl:hidden"
      >
        <SidebarNavContent
          collapsed
          onToggleCollapseOverride={() => setCompactOverlayOpen(true)}
        />
      </aside>

      {/* LG Overlay Drawer (1024px–1279px when expanded) */}
      {compactOverlayOpen ? (
        <div
          ref={compactDrawerRef}
          tabIndex={-1}
          className="fixed inset-0 z-50 hidden lg:flex xl:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Expanded navigation drawer"
        >
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[1px]"
            onClick={() => setCompactOverlayOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 flex h-full w-64 flex-col bg-[#0F172A] shadow-lg">
            <button
              ref={compactCloseRef}
              type="button"
              onClick={() => setCompactOverlayOpen(false)}
              aria-label="Collapse expanded navigation"
              className="absolute top-3 right-3 z-20 inline-flex size-8 items-center justify-center rounded-md text-slate-300 hover:bg-[#1E293B] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
            <SidebarNavContent
              collapsed={false}
              navLabel="Expanded operational navigation"
              onNavigate={() => setCompactOverlayOpen(false)}
              onToggleCollapseOverride={() => setCompactOverlayOpen(false)}
            />
          </div>
        </div>
      ) : null}

      {/* Mobile & Tablet Slide-Over Navigation Sheet (< lg) */}
      {mobileNavOpen ? (
        <div
          ref={mobileDrawerRef}
          tabIndex={-1}
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation drawer"
        >
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-[1px]"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col bg-[#0F172A] shadow-lg">
            <button
              ref={closeButtonRef}
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Close navigation menu"
              className="absolute top-3 right-3 z-20 inline-flex size-8 items-center justify-center rounded-md text-slate-300 hover:bg-[#1E293B] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
            <SidebarNavContent
              collapsed={false}
              navLabel="Mobile operational navigation"
              onNavigate={() => setMobileNavOpen(false)}
            />
          </div>
        </div>
      ) : null}
    </>
  );
}
