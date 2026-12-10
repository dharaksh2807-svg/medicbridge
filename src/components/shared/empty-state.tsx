import * as React from "react";
import { CheckCircle2, Database, FilterX, Inbox } from "lucide-react";
import { cn } from "./utils";
import { Button } from "./button";

export type EmptyStateVariant = "default" | "filtered" | "healthy" | "unseeded";

const VARIANT_CONFIG: Record<
  EmptyStateVariant,
  {
    icon: React.ComponentType<{ className?: string }>;
    containerClass: string;
    iconWrapperClass: string;
    iconClass: string;
    defaultTitle: string;
    defaultDescription: string;
  }
> = {
  default: {
    icon: Inbox,
    containerClass: "border-[#E2E8F0] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)]",
    iconWrapperClass: "border-[#E2E8F0] bg-[#F8FAFC]",
    iconClass: "text-[#475569]",
    defaultTitle: "No records available",
    defaultDescription:
      "There are currently no operational records in this view.",
  },
  filtered: {
    icon: FilterX,
    containerClass: "border-[#E2E8F0] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)]",
    iconWrapperClass: "border-[#E2E8F0] bg-[#F8FAFC]",
    iconClass: "text-[#475569]",
    defaultTitle: "No records match active filters",
    defaultDescription:
      "Try clearing or broadening your facility scope, horizon, or search criteria.",
  },
  healthy: {
    icon: CheckCircle2,
    containerClass: "border-[#BBF7D0] bg-[#F0FDF4]/60",
    iconWrapperClass: "border-[#BBF7D0] bg-white",
    iconClass: "text-[#166534]",
    defaultTitle: "All monitored thresholds are healthy",
    defaultDescription:
      "No active shortages, breaches, or urgent alerts detected for the selected scope.",
  },
  unseeded: {
    icon: Database,
    containerClass: "border-[#99F6E4] bg-[#F0FDFA]/70",
    iconWrapperClass: "border-[#99F6E4] bg-white",
    iconClass: "text-[#0F766E]",
    defaultTitle: "Synthetic dataset not yet initialized",
    defaultDescription:
      "Ask an administrator to configure facilities or initialize the synthetic demonstration seed.",
  },
};

export interface EmptyStateProps {
  variant?: EmptyStateVariant;
  title?: string;
  description?: string;
  headingLevel?: "h2" | "h3";
  icon?: React.ComponentType<{ className?: string }>;
  actionLabel?: string;
  onAction?: () => void;
  secondaryAction?: React.ReactNode;
  className?: string;
}

export function EmptyState({
  variant = "default",
  title,
  description,
  headingLevel = "h3",
  icon,
  actionLabel,
  onAction,
  secondaryAction,
  className,
}: EmptyStateProps) {
  const cfg = VARIANT_CONFIG[variant];
  const Icon = icon ?? cfg.icon;
  const Heading = headingLevel;

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "flex flex-col items-center justify-center rounded-lg border px-6 py-10 text-center",
        cfg.containerClass,
        className,
      )}
    >
      <div
        className={cn(
          "flex size-11 items-center justify-center rounded-lg border",
          cfg.iconWrapperClass,
        )}
      >
        <Icon className={cn("size-5", cfg.iconClass)} aria-hidden="true" />
      </div>
      <Heading className="mt-4 text-[15px] font-semibold text-[#0F172A]">
        {title ?? cfg.defaultTitle}
      </Heading>
      <p className="mt-1.5 max-w-md text-sm text-[#475569]">
        {description ?? cfg.defaultDescription}
      </p>
      {(actionLabel && onAction) || secondaryAction ? (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          {actionLabel && onAction ? (
            <Button
              variant={variant === "healthy" ? "outline" : "default"}
              size="sm"
              onClick={onAction}
            >
              {actionLabel}
            </Button>
          ) : null}
          {secondaryAction}
        </div>
      ) : null}
    </div>
  );
}
