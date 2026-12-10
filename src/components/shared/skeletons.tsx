import * as React from "react";
import { cn } from "./utils";

export function Skeleton({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden="true"
      className={cn("animate-pulse rounded-md bg-[#E2E8F0]/80", className)}
      {...props}
    />
  );
}

export function KpiCardSkeleton({ className }: { className?: string }) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading metric"
      className={cn(
        "rounded-lg border border-[#E2E8F0] bg-white p-5",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <Skeleton className="h-3.5 w-28" />
        <Skeleton className="size-8 rounded-md" />
      </div>
      <Skeleton className="mt-4 h-8 w-24" />
      <div className="mt-4 flex items-center justify-between border-t border-[#F1F5F9] pt-2.5">
        <Skeleton className="h-3 w-32" />
        <Skeleton className="h-5 w-16 rounded-full" />
      </div>
      <span className="sr-only">Loading metric card...</span>
    </div>
  );
}

export function KpiRowSkeleton({
  count = 4,
  className,
}: {
  count?: number;
  className?: string;
}) {
  const gridCols =
    count === 5
      ? "grid-cols-2 sm:grid-cols-3 xl:grid-cols-5"
      : count === 3
        ? "grid-cols-1 sm:grid-cols-3"
        : "grid-cols-1 sm:grid-cols-2 xl:grid-cols-4";

  return (
    <div className={cn("grid gap-4", gridCols, className)}>
      {Array.from({ length: count }).map((_, index) => (
        <KpiCardSkeleton key={index} />
      ))}
    </div>
  );
}

export function TableSkeleton({
  rows = 6,
  columns = 5,
  className,
}: {
  rows?: number;
  columns?: number;
  className?: string;
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading table data"
      className={cn(
        "overflow-hidden rounded-lg border border-[#E2E8F0] bg-white",
        className,
      )}
    >
      <div className="flex h-10 items-center gap-4 border-b border-[#E2E8F0] bg-[#F1F5F9] px-4">
        {Array.from({ length: columns }).map((_, idx) => (
          <Skeleton key={idx} className="h-3 flex-1 bg-[#CBD5E1]/70" />
        ))}
      </div>
      <div className="divide-y divide-[#E2E8F0]">
        {Array.from({ length: rows }).map((_, rowIdx) => (
          <div key={rowIdx} className="flex h-[44px] items-center gap-4 px-4">
            {Array.from({ length: columns }).map((_, colIdx) => (
              <Skeleton
                key={colIdx}
                className={cn(
                  "h-3.5 flex-1",
                  colIdx === 0 && "max-w-[140px]",
                  colIdx === columns - 1 && "max-w-[90px]",
                )}
              />
            ))}
          </div>
        ))}
      </div>
      <span className="sr-only">Loading table rows...</span>
    </div>
  );
}

export function ChartSkeleton({
  heightClass = "h-72",
  className,
}: {
  heightClass?: string;
  className?: string;
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading visualization"
      className={cn(
        "rounded-lg border border-[#E2E8F0] bg-white p-5",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <Skeleton className="h-4 w-44" />
        <Skeleton className="h-6 w-20 rounded-full" />
      </div>
      <div
        className={cn(
          "mt-4 flex items-end gap-2 rounded-md border border-dashed border-[#E2E8F0] bg-[#F8FAFC] p-4",
          heightClass,
        )}
      >
        <Skeleton className="h-[40%] flex-1" />
        <Skeleton className="h-[68%] flex-1" />
        <Skeleton className="h-[52%] flex-1" />
        <Skeleton className="h-[82%] flex-1" />
        <Skeleton className="h-[60%] flex-1" />
        <Skeleton className="h-[46%] flex-1" />
      </div>
      <span className="sr-only">Loading chart data...</span>
    </div>
  );
}

export function MapSkeleton({
  heightClass = "h-[360px]",
  label = "Loading network geometry...",
  className,
}: {
  heightClass?: string;
  label?: string;
  className?: string;
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      className={cn(
        "flex items-center justify-center rounded-lg border border-[#E2E8F0] bg-[#F1F5F9] text-sm font-medium text-[#475569]",
        heightClass,
        className,
      )}
    >
      <div className="flex flex-col items-center gap-2 px-4 text-center">
        <div className="size-6 animate-spin rounded-full border-2 border-[#CBD5E1] border-t-[#0F766E]" />
        <span>{label}</span>
      </div>
    </div>
  );
}

export function DetailDrawerSkeleton({ className }: { className?: string }) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading details"
      className={cn("space-y-5 p-5", className)}
    >
      <div className="space-y-2">
        <Skeleton className="h-5 w-48" />
        <Skeleton className="h-3.5 w-64" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Skeleton className="h-20 rounded-lg" />
        <Skeleton className="h-20 rounded-lg" />
      </div>
      <Skeleton className="h-36 rounded-lg" />
      <Skeleton className="h-28 rounded-lg" />
      <span className="sr-only">Loading detail panel...</span>
    </div>
  );
}
