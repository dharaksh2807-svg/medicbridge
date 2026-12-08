"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, Bell, CheckCheck } from "lucide-react";
import { cn } from "../shared/utils";
import { ProvenanceBadge, StatusBadge } from "../shared/status-badge";
import { useShell } from "./shell-context";

export function NotificationIndicator({ className }: { className?: string }) {
  const {
    notifications,
    unreadCount,
    markNotificationRead,
    markAllNotificationsRead,
    withShellParams,
  } = useShell();

  const [open, setOpen] = React.useState(false);
  const [filterMode, setFilterMode] = React.useState<"ALL" | "UNREAD">("ALL");

  const containerRef = React.useRef<HTMLDivElement>(null);
  const triggerRef = React.useRef<HTMLButtonElement>(null);

  const hasCriticalUnread = React.useMemo(
    () => notifications.some((n) => !n.read && n.severity === "critical"),
    [notifications],
  );

  const visibleItems = React.useMemo(() => {
    if (filterMode === "UNREAD") {
      return notifications.filter((n) => !n.read);
    }
    return notifications;
  }, [notifications, filterMode]);

  React.useEffect(() => {
    if (!open) return;
    function handleOutsideClick(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className={cn("relative", className)}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="relative inline-flex size-9 items-center justify-center rounded-md border border-[#CBD5E1] bg-white text-[#475569] transition-colors hover:border-[#94A3B8] hover:bg-[#F8FAFC] hover:text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
      >
        <Bell className="size-4" aria-hidden="true" />
        <span className="sr-only">
          {unreadCount > 0 ? `${unreadCount} unread notifications` : "Notifications (no unread alerts)"}
        </span>
        {unreadCount > 0 ? (
          <span
            aria-hidden="true"
            className={cn(
              "mb-tabular absolute -top-1.5 -right-1.5 inline-flex min-w-[18px] items-center justify-center rounded-full px-1 py-0.5 text-[10px] leading-none font-bold text-white ring-2 ring-white",
              hasCriticalUnread ? "bg-[#991B1B]" : "bg-[#2563EB]",
            )}
          >
            {unreadCount}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="Operational alerts and notifications"
          className="fixed inset-x-3 top-16 z-40 rounded-lg border border-[#E2E8F0] bg-white shadow-lg sm:absolute sm:inset-x-auto sm:top-auto sm:right-0 sm:mt-1.5 sm:w-[400px]"
        >
          {/* Popover Header */}
          <div className="flex items-center justify-between gap-2 border-b border-[#E2E8F0] px-4 py-3">
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A]">
                Operational Alerts
              </h2>
              <p className="text-[11px] text-[#64748B]">
                {unreadCount} unread · Synthetic alert feed
              </p>
            </div>

            {unreadCount > 0 ? (
              <button
                type="button"
                onClick={markAllNotificationsRead}
                className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-[#2563EB] hover:bg-[#EFF6FF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
              >
                <CheckCheck className="size-3.5" aria-hidden="true" />
                Mark all read
              </button>
            ) : null}
          </div>

          {/* Filter Pills */}
          <div className="flex items-center gap-1.5 border-b border-[#F1F5F9] bg-[#F8FAFC] px-4 py-2">
            {(["ALL", "UNREAD"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setFilterMode(mode)}
                className={cn(
                  "rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]",
                  filterMode === mode
                    ? "bg-[#0F172A] text-white"
                    : "bg-white text-[#475569] border border-[#E2E8F0] hover:bg-[#F1F5F9]",
                )}
              >
                {mode === "ALL"
                  ? `All (${notifications.length})`
                  : `Unread (${unreadCount})`}
              </button>
            ))}
          </div>

          {/* Alert Feed */}
          <div className="max-h-[360px] divide-y divide-[#E2E8F0] overflow-y-auto">
            {visibleItems.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-[#64748B]">
                You&apos;re all caught up — no unread alerts.
              </div>
            ) : (
              visibleItems.map((item) => (
                <div
                  key={item.id}
                  className={cn(
                    "space-y-1.5 px-4 py-3 transition-colors",
                    !item.read ? "bg-[#F8FAFC]" : "bg-white",
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge
                        tone={item.severity}
                        label={item.category}
                        compact
                      />
                      <ProvenanceBadge provenance={item.provenance} compact />
                    </div>
                    <span className="text-[11px] text-[#64748B]">
                      {item.timestampLabel}
                    </span>
                  </div>

                  <p className="text-[13px] leading-4 font-semibold text-[#0F172A]">
                    {!item.read ? (
                      <span
                        aria-label="Unread"
                        className="mr-1.5 inline-block size-2 rounded-full bg-[#2563EB] align-middle"
                      />
                    ) : null}
                    {item.title}
                  </p>
                  <p className="text-xs leading-4 text-[#475569]">
                    {item.summary}
                  </p>

                  <div className="flex items-center justify-between pt-1">
                    <Link
                      href={withShellParams(item.href)}
                      onClick={() => {
                        markNotificationRead(item.id);
                        setOpen(false);
                      }}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:text-[#1D4ED8] focus-visible:rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
                    >
                      <span>{item.actionLabel}</span>
                      <ArrowRight className="size-3" aria-hidden="true" />
                    </Link>

                    {!item.read ? (
                      <button
                        type="button"
                        onClick={() => markNotificationRead(item.id)}
                        className="text-[11px] font-medium text-[#64748B] hover:text-[#0F172A] focus-visible:rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
                      >
                        Mark read
                      </button>
                    ) : null}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Popover Footer */}
          <div className="border-t border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2.5 text-center">
            <Link
              href={withShellParams("/intelligence/emergency")}
              onClick={() => setOpen(false)}
              className="text-xs font-semibold text-[#1E40AF] hover:underline focus-visible:rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
            >
              Open Emergency Intelligence
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}
