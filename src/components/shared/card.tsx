import * as React from "react";
import Link from "next/link";
import { ArrowUpRight, Sparkles } from "lucide-react";
import { cn } from "./utils";
import { ProvenanceBadge, StatusBadge } from "./status-badge";
import type { DataProvenance, SemanticTone } from "./types";

export function Card({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-slot="card"
      className={cn(
        "min-w-0 rounded-lg border border-[#E2E8F0] bg-white text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.03)]",
        className,
      )}
      {...props}
    />
  );
}

export function CardHeader({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-slot="card-header"
      className={cn(
        "flex items-start justify-between gap-3 border-b border-[#F1F5F9] px-5 py-3.5",
        className,
      )}
      {...props}
    />
  );
}

export function CardTitle({
  className,
  ...props
}: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h2
      data-slot="card-title"
      className={cn("text-[15px] leading-[22px] font-semibold tracking-[-0.015em] text-[#0F172A]", className)}
      {...props}
    />
  );
}

export function CardDescription({
  className,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p
      data-slot="card-description"
      className={cn("mt-0.5 text-[13px] leading-[18px] text-[#475569]", className)}
      {...props}
    />
  );
}

export function CardAction({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-slot="card-action"
      className={cn("flex shrink-0 items-center gap-2", className)}
      {...props}
    />
  );
}

export function CardContent({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-slot="card-content"
      className={cn("p-5", className)}
      {...props}
    />
  );
}

export function CardFooter({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-slot="card-footer"
      className={cn(
        "flex items-center justify-between gap-3 border-t border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3 text-xs text-[#475569] rounded-b-lg",
        className,
      )}
      {...props}
    />
  );
}

export interface KpiStatCardProps {
  label: string;
  value: string | number;
  unit?: string;
  sublabel?: string;
  tone?: SemanticTone;
  statusLabel?: string;
  provenance?: DataProvenance;
  icon?: React.ComponentType<{ className?: string }>;
  href?: string;
  className?: string;
}

/**
 * Operational KPI summary card using `28px / 34px` bold `tabular-nums` figures
 * and mandatory provenance transparency.
 */
export function KpiStatCard({
  label,
  value,
  unit,
  sublabel,
  tone = "neutral",
  statusLabel,
  provenance,
  icon: Icon,
  href,
  className,
}: KpiStatCardProps) {
  const dotColor: Record<SemanticTone, string | null> = {
    critical: "bg-[#DC2626]",
    warning: "bg-[#D97706]",
    caution: "bg-[#CA8A04]",
    healthy: "bg-[#15803D]",
    surplus: "bg-[#0F766E]",
    ai: "bg-[#4338CA]",
    neutral: null,
  };

  const body = (
    <Card
      className={cn(
        "flex h-full flex-col justify-between p-4 sm:p-5 transition-[border-color,box-shadow,background-color] duration-150",
        href &&
          "hover:border-[#CBD5E1] hover:bg-[#FAFBFC] hover:shadow-[0_2px_8px_rgba(15,23,42,0.05)] focus-within:ring-2 focus-within:ring-[#0F766E]",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] leading-4 font-semibold uppercase tracking-[0.05em] text-[#475569]">
          {dotColor[tone] ? (
            <span
              className={cn("size-1.5 shrink-0 rounded-full", dotColor[tone])}
              aria-hidden="true"
            />
          ) : null}
          <span>{label}</span>
        </span>
        {Icon ? (
          <span className="flex size-7 shrink-0 items-center justify-center rounded-md border border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]">
            <Icon className="size-3.5" aria-hidden="true" />
          </span>
        ) : null}
      </div>

      <div className="mt-2.5 flex items-baseline gap-1.5">
        <span className="mb-tabular text-[26px] leading-[32px] font-semibold tracking-[-0.025em] text-[#0F172A]">
          {value}
        </span>
        {unit ? (
          <span className="text-xs font-medium text-[#64748B]">{unit}</span>
        ) : null}
      </div>

      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          {statusLabel ? (
            <StatusBadge tone={tone} label={statusLabel} compact />
          ) : sublabel ? (
            <span className="text-xs leading-4 text-[#475569]">{sublabel}</span>
          ) : null}
        </div>
        <div className="flex items-center gap-1.5">
          {provenance ? (
            <ProvenanceBadge provenance={provenance} compact />
          ) : null}
          {href ? (
            <ArrowUpRight className="size-3.5 text-[#64748B]" aria-hidden="true" />
          ) : null}
        </div>
      </div>
    </Card>
  );

  if (href) {
    return (
      <Link
        href={href}
        className="block h-full rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2"
      >
        {body}
      </Link>
    );
  }

  return body;
}

export interface AiAdvisoryCardProps {
  title?: string;
  subtitle?: string;
  headingLevel?: "h2" | "h3";
  children: React.ReactNode;
  disclaimer?: string;
  className?: string;
}

/**
 * Visually isolated AI explanation container (`#EEF2FF` tint + `#C7D2FE` border)
 * enforcing MediBridge's strict read-only AI advisory boundary (`ADR-005`).
 */
export function AiAdvisoryCard({
  title = "AI Decision Explanation",
  subtitle = "Read-only narrative grounded in deterministic outputs",
  headingLevel = "h2",
  children,
  disclaimer = "Advisory only: AI explains structured backend metrics and cannot calculate stock, alter scores, or approve transfers.",
  className,
}: AiAdvisoryCardProps) {
  const Heading = headingLevel;
  return (
    <section
      aria-label={title}
      className={cn(
        "overflow-hidden rounded-lg border border-[#C7D2FE] bg-white text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.03)]",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3 border-b border-[#E0E7FF] bg-[#EEF2FF]/70 px-4 py-3">
        <div className="flex items-center gap-2">
          <Sparkles className="size-4 shrink-0 text-[#3730A3]" aria-hidden="true" />
          <div>
            <Heading className="text-sm font-semibold text-[#1E1B4B]">{title}</Heading>
            {subtitle ? (
              <p className="text-xs text-[#4338CA]">{subtitle}</p>
            ) : null}
          </div>
        </div>
        <StatusBadge tone="ai" label="AI Advisory" icon={Sparkles} compact />
      </div>
      <div className="px-4 py-3.5 text-sm leading-5 text-[#1E293B]">
        {children}
      </div>
      <div className="border-t border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2 text-[11px] leading-4 text-[#475569]">
        {disclaimer}
      </div>
    </section>
  );
}
