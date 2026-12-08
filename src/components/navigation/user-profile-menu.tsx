"use client";

import * as React from "react";
import Link from "next/link";
import {
  Building2,
  Check,
  ChevronDown,
  FlaskConical,
  LogOut,
  ShieldCheck,
} from "lucide-react";
import { cn } from "../shared/utils";
import { ROLE_DISPLAY_LABELS, RoleBadge } from "../shared/status-badge";
import type { CanonicalRoleCode } from "../shared/types";
import { useShell } from "./shell-context";

const ALL_CANONICAL_ROLES: CanonicalRoleCode[] = [
  "PLATFORM_ADMIN",
  "FACILITY_MANAGER",
  "INVENTORY_OFFICER",
  "LOGISTICS_COORDINATOR",
  "PROCUREMENT_OFFICER",
  "AUDITOR",
];

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function UserProfileMenu({
  onSignOut,
  className,
}: {
  onSignOut?: () => void;
  className?: string;
}) {
  const { user, switchDemoRole, facilities } = useShell();
  const [open, setOpen] = React.useState(false);

  const containerRef = React.useRef<HTMLDivElement>(null);
  const triggerRef = React.useRef<HTMLButtonElement>(null);

  const primaryRole = user.roles[0] ?? "AUDITOR";

  const scopedFacilityCodes = React.useMemo(() => {
    if (user.roles.includes("PLATFORM_ADMIN")) {
      return ["All Facilities"];
    }
    const codes = facilities
      .filter((f) => user.facilityIds.includes(f.id))
      .map((f) => f.code);
    return codes.length > 0 ? codes : ["Unassigned"];
  }, [user, facilities]);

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
        aria-haspopup="menu"
        className="flex h-9 items-center gap-2 rounded-md border border-[#CBD5E1] bg-white px-2 text-left transition-colors hover:border-[#94A3B8] hover:bg-[#F8FAFC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
      >
        <span className="sr-only">User profile and role menu </span>
        <span aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center rounded-full bg-[#0F172A] text-[11px] font-semibold text-white">
          {getInitials(user.name)}
        </span>
        <span className="hidden max-w-[190px] truncate text-xs font-semibold text-[#0F172A] xl:inline 2xl:max-w-[240px]">
          {user.name}
        </span>
        <span className="hidden rounded bg-[#EEF2FF] px-1.5 py-0.5 text-[10px] font-semibold text-[#3730A3] md:inline">
          {ROLE_DISPLAY_LABELS[primaryRole]}
        </span>
        <ChevronDown
          className="size-3.5 shrink-0 text-[#64748B]"
          aria-hidden="true"
        />
      </button>

      {open ? (
        <div
          role="menu"
          aria-label="Account and role details"
          className="absolute right-0 z-40 mt-1.5 w-72 max-w-[calc(100vw-2rem)] rounded-lg border border-[#E2E8F0] bg-white shadow-lg"
        >
          {/* User Identity Summary */}
          <div className="space-y-2 border-b border-[#E2E8F0] p-3.5">
            <div>
              <p className="text-sm font-semibold text-[#0F172A]">
                {user.name}
              </p>
              <p className="mb-mono truncate text-[11px] text-[#64748B]">
                {user.email}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {user.roles.map((role) => (
                <RoleBadge key={role} role={role} compact />
              ))}
            </div>

            <div className="flex items-center gap-1.5 text-[11px] text-[#475569]">
              <Building2 className="size-3.5 shrink-0 text-[#64748B]" aria-hidden="true" />
              <span>
                Scope:{" "}
                <strong className="mb-mono text-[#0F172A]">
                  {scopedFacilityCodes.join(", ")}
                </strong>
              </span>
            </div>
          </div>

          {/* Demo Role Preview Switcher (only shown when mock mode is active) */}
          {user.isMockPreview ? (
            <div className="border-b border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.05em] text-[#1E40AF]">
                <FlaskConical className="size-3" aria-hidden="true" />
                <span>UI Role Preview (Mock)</span>
              </div>
              <p className="mt-0.5 text-[11px] text-[#64748B]">
                Preview shell visibility only. Server APIs enforce real RBAC.
              </p>

              <div className="mt-2 grid grid-cols-1 gap-1">
                {ALL_CANONICAL_ROLES.map((role) => {
                  const selected = user.roles.includes(role);
                  return (
                    <button
                      key={role}
                      type="button"
                      role="menuitemradio"
                      aria-checked={selected}
                      onClick={() => switchDemoRole(role)}
                      className={cn(
                        "flex items-center justify-between rounded px-2 py-1 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]",
                        selected
                          ? "bg-[#EFF6FF] font-semibold text-[#1E40AF]"
                          : "text-[#334155] hover:bg-white",
                      )}
                    >
                      <span>{ROLE_DISPLAY_LABELS[role]}</span>
                      {selected ? (
                        <Check className="size-3.5 text-[#2563EB]" aria-hidden="true" />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="border-b border-[#E2E8F0] px-3.5 py-2 text-[11px] text-[#475569]">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="size-3.5 text-[#166534]" aria-hidden="true" />
                Session verified on server
              </span>
            </div>
          )}

          {/* Sign Out Action */}
          <div className="p-1.5">
            {onSignOut ? (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onSignOut();
                }}
                className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-xs font-medium text-[#991B1B] hover:bg-[#FEF2F2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
              >
                <LogOut className="size-3.5" aria-hidden="true" />
                <span>Sign out</span>
              </button>
            ) : (
              <Link
                href="/login"
                role="menuitem"
                onClick={() => setOpen(false)}
                className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-xs font-medium text-[#991B1B] hover:bg-[#FEF2F2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
              >
                <LogOut className="size-3.5" aria-hidden="true" />
                <span>Sign out</span>
              </Link>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
