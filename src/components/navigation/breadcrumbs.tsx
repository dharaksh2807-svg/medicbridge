"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, Home } from "lucide-react";
import { cn } from "@/components/shared/utils";
import { ROUTE_SEGMENT_LABELS } from "./nav-config";
import { useShell } from "./shell-context";

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

const NON_ROUTABLE_SEGMENTS = new Set(["intelligence", "logistics", "batches"]);

export function buildBreadcrumbs(
  pathname: string,
  customLabels?: Record<string, string>,
): BreadcrumbItem[] {
  const clean = pathname.split("?")[0] || "/";
  const parts = clean.split("/").filter(Boolean);

  if (parts.length === 0 || (parts.length === 1 && parts[0] === "dashboard")) {
    return [{ label: "Operational Dashboard" }];
  }

  const items: BreadcrumbItem[] = [];
  let accumulated = "";

  parts.forEach((segment, index) => {
    accumulated += `/${segment}`;
    const isLast = index === parts.length - 1;
    const label =
      customLabels?.[accumulated] ??
      customLabels?.[segment] ??
      ROUTE_SEGMENT_LABELS[segment] ??
      decodeURIComponent(segment)
        .replace(/[-_]/g, " ")
        .replace(/\b\w/g, (char) => char.toUpperCase());

    items.push({
      label,
      href: isLast || NON_ROUTABLE_SEGMENTS.has(segment) ? undefined : accumulated,
    });
  });

  return items;
}

export interface BreadcrumbsProps {
  customLabels?: Record<string, string>;
  className?: string;
}

export function Breadcrumbs({
  customLabels,
  className,
}: BreadcrumbsProps) {
  const pathname = usePathname();
  const { customBreadcrumbLabels, withShellParams } = useShell();

  const mergedLabels = React.useMemo(
    () => ({ ...customBreadcrumbLabels, ...customLabels }),
    [customBreadcrumbLabels, customLabels],
  );

  const items = React.useMemo(
    () => buildBreadcrumbs(pathname, mergedLabels),
    [pathname, mergedLabels],
  );

  return (
    <nav
      aria-label="Breadcrumb"
      className={cn("min-w-0 flex items-center", className)}
    >
      <ol className="flex min-w-0 items-center gap-1 text-[13px] leading-5">
        <li className="hidden shrink-0 items-center sm:flex">
          <Link
            href={withShellParams("/dashboard")}
            aria-label="Operational Dashboard Home"
            className="inline-flex size-7 items-center justify-center rounded-md text-[#64748B] transition-colors hover:bg-[#F1F5F9] hover:text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
          >
            <Home className="size-3.5" aria-hidden="true" />
          </Link>
        </li>

        {items.map((item, idx) => {
          const isLast = idx === items.length - 1;
          const hideOnMobile = !isLast && idx < items.length - 2;

          return (
            <li
              key={`${item.label}-${idx}`}
              className={cn(
                "min-w-0 items-center gap-1",
                hideOnMobile ? "hidden md:flex" : "flex",
              )}
            >
              <ChevronRight
                className={cn(
                  "size-3.5 shrink-0 text-[#94A3B8]",
                  idx === 0 && "hidden sm:block",
                )}
                aria-hidden="true"
              />
              {item.href && !isLast ? (
                <Link
                  href={withShellParams(item.href)}
                  className="max-w-[140px] truncate rounded px-1.5 py-0.5 font-medium text-[#475569] transition-colors hover:bg-[#F1F5F9] hover:text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] sm:max-w-[220px] xl:max-w-[280px]"
                >
                  {item.label}
                </Link>
              ) : (
                <span
                  aria-current={isLast ? "page" : undefined}
                  className={cn(
                    "max-w-[170px] truncate px-1 sm:max-w-[260px] lg:max-w-[340px] xl:max-w-[420px]",
                    isLast
                      ? "font-semibold text-[#0F172A]"
                      : "font-medium text-[#64748B]",
                  )}
                >
                  {item.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
