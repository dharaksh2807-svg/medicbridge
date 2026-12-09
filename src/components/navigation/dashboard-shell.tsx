"use client";

import * as React from "react";
import { AppHeader } from "./app-header";
import { AppSidebar } from "./app-sidebar";
import { GlobalSearchDialog } from "./global-search";
import { ShellProvider, type ShellProviderProps } from "./shell-context";

export interface DashboardShellProps
  extends Omit<ShellProviderProps, "children"> {
  children: React.ReactNode;
  topBanner?: React.ReactNode;
  onSignOut?: () => void;
}

export function DashboardShell({
  children,
  topBanner,
  onSignOut,
  ...providerProps
}: DashboardShellProps) {
  return (
    <ShellProvider {...providerProps}>
      <div className="mb-shell-root flex min-h-screen w-full bg-[#F8FAFC] text-[#0F172A]">
        {/* WCAG 2.1 AA Skip Link */}
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-[#0F172A] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:ring-2 focus:ring-[#3B82F6]"
        >
          Skip to main content
        </a>

        <AppSidebar />

        <div className="flex min-w-0 flex-1 flex-col">
          <AppHeader onSignOut={onSignOut} />
          {topBanner}
          <main id="main-content" tabIndex={-1} className="min-w-0 flex-1 focus:outline-none">
            {children}
          </main>
        </div>

        <GlobalSearchDialog />
      </div>
    </ShellProvider>
  );
}
