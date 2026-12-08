"use client";

import { signOut } from "next-auth/react";
import { DashboardShell, type DashboardShellProps } from "./dashboard-shell";

export function AuthenticatedDashboardShell(
  props: Omit<DashboardShellProps, "onSignOut">,
) {
  return (
    <DashboardShell
      {...props}
      onSignOut={() => {
        void signOut({ callbackUrl: "/login" });
      }}
    />
  );
}
