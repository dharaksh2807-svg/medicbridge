import * as React from "react";
import { cn } from "./utils";
import { ProvenanceBadge } from "./status-badge";
import type { DataProvenance } from "./types";

export interface PageHeaderProps {
  title: string;
  description?: string;
  provenance?: DataProvenance;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}

export function PageHeader({
  title,
  description,
  provenance,
  badge,
  actions,
  className,
}: PageHeaderProps) {
  return (
    <div
      className={cn(
        "flex flex-col gap-3.5 border-b border-[#E2E8F0] pb-4 sm:flex-row sm:items-start sm:justify-between",
        className,
      )}
    >
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-[22px] sm:text-[24px] leading-[30px] font-semibold tracking-[-0.025em] text-[#0F172A]">
            {title}
          </h1>
          {provenance ? <ProvenanceBadge provenance={provenance} /> : null}
          {badge}
        </div>
        {description ? (
          <p className="max-w-3xl text-[13.5px] leading-5 text-[#475569]">
            {description}
          </p>
        ) : null}
      </div>

      {actions ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2.5">
          {actions}
        </div>
      ) : null}
    </div>
  );
}

export interface PageContainerProps {
  children: React.ReactNode;
  title?: string;
  description?: string;
  provenance?: DataProvenance;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
  banner?: React.ReactNode;
  fullBleed?: boolean;
  className?: string;
}

/**
 * Standardized MediBridge workspace container (`max-w-[1600px]`, 4px grid spacing).
 */
export function PageContainer({
  children,
  title,
  description,
  provenance,
  badge,
  actions,
  banner,
  fullBleed = false,
  className,
}: PageContainerProps) {
  if (fullBleed) {
    return (
      <div className={cn("relative w-full", className)}>
        {banner ? <div className="px-4 pt-3 sm:px-6">{banner}</div> : null}
        {children}
      </div>
    );
  }

  return (
    <div
      className={cn(
        "mx-auto w-full max-w-[1520px] min-w-0 space-y-5 px-4 py-5 sm:px-6 lg:px-8",
        className,
      )}
    >
      {banner}
      {title ? (
        <PageHeader
          title={title}
          description={description}
          provenance={provenance}
          badge={badge}
          actions={actions}
        />
      ) : null}
      {children}
    </div>
  );
}
