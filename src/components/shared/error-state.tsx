import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Lock,
  RefreshCw,
  SearchX,
  ShieldAlert,
} from "lucide-react";
import { cn } from "./utils";
import { Button } from "./button";

export type ErrorBannerTone = "critical" | "warning" | "caution" | "ai";

const BANNER_STYLES: Record<
  ErrorBannerTone,
  { wrapper: string; icon: string; title: string }
> = {
  critical: {
    wrapper: "border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]",
    icon: "text-[#991B1B]",
    title: "text-[#991B1B]",
  },
  warning: {
    wrapper: "border-[#FED7AA] bg-[#FFF7ED] text-[#9A3412]",
    icon: "text-[#9A3412]",
    title: "text-[#9A3412]",
  },
  caution: {
    wrapper: "border-[#FEF08A] bg-[#FEFCE8] text-[#854D0E]",
    icon: "text-[#854D0E]",
    title: "text-[#854D0E]",
  },
  ai: {
    wrapper: "border-[#C7D2FE] bg-[#EEF2FF] text-[#3730A3]",
    icon: "text-[#3730A3]",
    title: "text-[#3730A3]",
  },
};

export interface ErrorBannerProps {
  tone?: ErrorBannerTone;
  title: string;
  message: string;
  requestId?: string;
  onRetry?: () => void;
  action?: React.ReactNode;
  className?: string;
}

/**
 * Inline contextual banner for partial outages (OSRM fallback, AI unavailable, stale conflict).
 */
export function ErrorBanner({
  tone = "warning",
  title,
  message,
  requestId,
  onRetry,
  action,
  className,
}: ErrorBannerProps) {
  const styles = BANNER_STYLES[tone];
  const Icon = tone === "critical" ? ShieldAlert : AlertTriangle;

  return (
    <div
      role={tone === "critical" ? "alert" : "status"}
      aria-live={tone === "critical" ? "assertive" : "polite"}
      className={cn(
        "flex flex-col gap-3 rounded-lg border px-4 py-3 sm:flex-row sm:items-center sm:justify-between",
        styles.wrapper,
        className,
      )}
    >
      <div className="flex items-start gap-3">
        <Icon className={cn("mt-0.5 size-5 shrink-0", styles.icon)} aria-hidden="true" />
        <div className="min-w-0">
          <p className={cn("text-sm font-semibold", styles.title)}>{title}</p>
          <p className="mt-0.5 text-[13px] leading-[18px] text-[#334155]">
            {message}
          </p>
          {requestId ? (
            <p className="mb-mono mt-1 text-[11px] text-[#64748B]">
              Ref: {requestId}
            </p>
          ) : null}
        </div>
      </div>

      {(onRetry || action) && (
        <div className="flex shrink-0 items-center gap-2 pl-8 sm:pl-0">
          {onRetry ? (
            <Button variant="outline" size="sm" onClick={onRetry}>
              <RefreshCw className="size-3.5" aria-hidden="true" />
              Retry
            </Button>
          ) : null}
          {action}
        </div>
      )}
    </div>
  );
}

export type ErrorStateKind = "error" | "forbidden" | "not_found";

export interface ErrorStateProps {
  kind?: ErrorStateKind;
  title?: string;
  message?: string;
  headingLevel?: "h2" | "h3";
  code?: string;
  requestId?: string;
  currentRoleLabel?: string;
  requiredRoleLabel?: string;
  onRetry?: () => void;
  backHref?: string;
  backLabel?: string;
  className?: string;
}

/**
 * Isolated widget or page boundary error panel.
 * Displays safe structured error metadata (never raw stack traces or secrets).
 */
export function ErrorState({
  kind = "error",
  title,
  message,
  headingLevel = "h2",
  code,
  requestId,
  currentRoleLabel,
  requiredRoleLabel,
  onRetry,
  backHref,
  backLabel = "Return to Dashboard",
  className,
}: ErrorStateProps) {
  const defaults: Record<
    ErrorStateKind,
    {
      icon: React.ComponentType<{ className?: string }>;
      title: string;
      message: string;
      border: string;
      bg: string;
      iconColor: string;
    }
  > = {
    error: {
      icon: ShieldAlert,
      title: "Unable to load operational data",
      message:
        "A temporary service error interrupted this view. Core data remains safe; retry or check network connectivity.",
      border: "border-[#FECACA]",
      bg: "bg-[#FEF2F2]/60",
      iconColor: "text-[#991B1B]",
    },
    forbidden: {
      icon: Lock,
      title: "Access restricted (403)",
      message:
        "Your active role or facility scope does not permit viewing or modifying this operational record.",
      border: "border-[#FED7AA]",
      bg: "bg-[#FFF7ED]/70",
      iconColor: "text-[#9A3412]",
    },
    not_found: {
      icon: SearchX,
      title: "Record not found (404)",
      message:
        "The requested facility, batch, transfer, or resource could not be located in this scope.",
      border: "border-[#E2E8F0]",
      bg: "bg-white",
      iconColor: "text-[#475569]",
    },
  };

  const cfg = defaults[kind];
  const Icon = cfg.icon;
  const Heading = headingLevel;

  return (
    <div
      role="alert"
      aria-live={kind === "error" ? "assertive" : "polite"}
      className={cn(
        "flex flex-col items-center justify-center rounded-lg border px-6 py-10 text-center",
        cfg.border,
        cfg.bg,
        className,
      )}
    >
      <div className="flex size-11 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <Icon className={cn("size-5", cfg.iconColor)} aria-hidden="true" />
      </div>

      <Heading className="mt-4 text-[16px] font-semibold text-[#0F172A]">
        {title ?? cfg.title}
      </Heading>
      <p className="mt-1.5 max-w-md text-sm text-[#475569]">
        {message ?? cfg.message}
      </p>

      {(currentRoleLabel || requiredRoleLabel) && kind === "forbidden" ? (
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-xs text-[#475569]">
          {currentRoleLabel ? (
            <span className="rounded border border-[#CBD5E1] bg-white px-2.5 py-1">
              Current role: <strong>{currentRoleLabel}</strong>
            </span>
          ) : null}
          {requiredRoleLabel ? (
            <span className="rounded border border-[#FED7AA] bg-white px-2.5 py-1">
              Required: <strong>{requiredRoleLabel}</strong>
            </span>
          ) : null}
        </div>
      ) : null}

      {(code || requestId) && (
        <p className="mb-mono mt-3 text-[11px] text-[#64748B]">
          {[code, requestId ? `Ref: ${requestId}` : null].filter(Boolean).join(" · ")}
        </p>
      )}

      {(onRetry || backHref) && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          {onRetry ? (
            <Button variant="default" size="sm" onClick={onRetry}>
              <RefreshCw className="size-3.5" aria-hidden="true" />
              Retry
            </Button>
          ) : null}
          {backHref ? (
            <Button variant="outline" size="sm" asChild>
              <Link href={backHref}>{backLabel}</Link>
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
}
