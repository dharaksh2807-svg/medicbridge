"use client";

import * as React from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Rows3,
} from "lucide-react";
import { cn } from "./utils";
import { Button } from "./button";
import { EmptyState, type EmptyStateProps } from "./empty-state";
import { ErrorState, type ErrorStateProps } from "./error-state";
import { TableSkeleton } from "./skeletons";

export type SortDirection = "asc" | "desc";

export interface SortState {
  columnId: string;
  direction: SortDirection;
}

export interface DataTableColumn<T> {
  id: string;
  header: string;
  align?: "left" | "right" | "center";
  mono?: boolean;
  numeric?: boolean;
  sortable?: boolean;
  hideable?: boolean;
  defaultHidden?: boolean;
  minWidthClass?: string;
  headerClassName?: string;
  cellClassName?: string;
  /** Value used when built-in client sorting is active. */
  sortValue?: (row: T) => string | number | null | undefined;
  renderCell: (row: T) => React.ReactNode;
}

export interface DataTableProps<T> {
  data: T[];
  columns: DataTableColumn<T>[];
  getRowId: (row: T, index: number) => string;
  caption?: string;
  toolbar?: React.ReactNode;
  isLoading?: boolean;
  error?: ErrorStateProps | null;
  emptyState?: EmptyStateProps;
  onRowClick?: (row: T) => void;
  selectedRowId?: string | null;
  renderMobileCard?: (row: T) => React.ReactNode;
  defaultCompact?: boolean;
  enableDensityToggle?: boolean;
  enableColumnToggle?: boolean;
  /** External controlled sort (for server-side sorting). */
  sortState?: SortState | null;
  onSortChange?: (next: SortState | null) => void;
  /** Pagination props (supports server-side or automatic client slicing). */
  pagination?: {
    page: number;
    pageSize: number;
    total: number;
    pageSizeOptions?: number[];
    onPageChange: (page: number) => void;
    onPageSizeChange?: (pageSize: number) => void;
  };
  clientPagination?: boolean;
  defaultPageSize?: number;
  className?: string;
}

export function DataTable<T>({
  data,
  columns,
  getRowId,
  caption,
  toolbar,
  isLoading = false,
  error = null,
  emptyState,
  onRowClick,
  selectedRowId = null,
  renderMobileCard,
  defaultCompact = false,
  enableDensityToggle = true,
  enableColumnToggle = true,
  sortState: controlledSort,
  onSortChange,
  pagination,
  clientPagination = false,
  defaultPageSize = 25,
  className,
}: DataTableProps<T>) {
  const [compact, setCompact] = React.useState(defaultCompact);
  const [internalSort, setInternalSort] = React.useState<SortState | null>(null);
  const [columnMenuOpen, setColumnMenuOpen] = React.useState(false);
  const [hiddenColumns, setHiddenColumns] = React.useState<Record<string, boolean>>(
    () => {
      const initial: Record<string, boolean> = {};
      for (const col of columns) {
        if (col.defaultHidden) initial[col.id] = true;
      }
      return initial;
    },
  );
  const [clientPage, setClientPage] = React.useState(1);
  const [clientPageSize, setClientPageSize] = React.useState(defaultPageSize);

  const columnMenuRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!columnMenuOpen) return;
    function handleOutsideClick(event: MouseEvent) {
      if (
        columnMenuRef.current &&
        !columnMenuRef.current.contains(event.target as Node)
      ) {
        setColumnMenuOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setColumnMenuOpen(false);
    }
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [columnMenuOpen]);

  const activeSort = controlledSort !== undefined ? controlledSort : internalSort;

  const visibleColumns = React.useMemo(
    () => columns.filter((col) => !hiddenColumns[col.id]),
    [columns, hiddenColumns],
  );

  const sortedData = React.useMemo(() => {
    if (!activeSort || onSortChange) return data;
    const col = columns.find((c) => c.id === activeSort.columnId);
    if (!col?.sortValue) return data;
    const sortValue = col.sortValue;
    const copy = [...data];
    copy.sort((a, b) => {
      const av = sortValue(a);
      const bv = sortValue(b);
      if (av == null && bv == null) return 0;
      if (av == null) return 1;
      if (bv == null) return -1;
      const cmp =
        typeof av === "number" && typeof bv === "number"
          ? av - bv
          : String(av).localeCompare(String(bv), undefined, { numeric: true });
      return activeSort.direction === "asc" ? cmp : -cmp;
    });
    return copy;
  }, [data, columns, activeSort, onSortChange]);

  const effectiveClientPage = Math.min(
    clientPage, Math.max(1, Math.ceil(sortedData.length / clientPageSize)),
  );

  const paginatedRows = React.useMemo(() => {
    if (!clientPagination || pagination) return sortedData;
    const start = (effectiveClientPage - 1) * clientPageSize;
    return sortedData.slice(start, start + clientPageSize);
  }, [sortedData, clientPagination, pagination, effectiveClientPage, clientPageSize]);

  const effectivePagination = pagination ?? (clientPagination
    ? {
        page: effectiveClientPage,
        pageSize: clientPageSize,
        total: sortedData.length,
        pageSizeOptions: [25, 50, 100],
        onPageChange: setClientPage,
        onPageSizeChange: (nextSize: number) => {
          setClientPageSize(nextSize);
          setClientPage(1);
        },
      }
    : undefined);

  function toggleSort(column: DataTableColumn<T>) {
    if (!column.sortable) return;
    let next: SortState | null;
    if (!activeSort || activeSort.columnId !== column.id) {
      next = { columnId: column.id, direction: "asc" };
    } else if (activeSort.direction === "asc") {
      next = { columnId: column.id, direction: "desc" };
    } else {
      next = null;
    }
    if (onSortChange) onSortChange(next);
    else setInternalSort(next);
  }

  function toggleColumnVisibility(columnId: string) {
    setHiddenColumns((prev) => ({ ...prev, [columnId]: !prev[columnId] }));
  }

  const hideableColumns = columns.filter((col) => col.hideable !== false);

  if (isLoading) {
    return (
      <div className={cn("space-y-3", className)}>
        {toolbar ? <div className="flex flex-wrap items-center justify-between gap-2">{toolbar}</div> : null}
        <TableSkeleton rows={6} columns={Math.max(4, visibleColumns.length)} />
      </div>
    );
  }

  if (error) {
    return (
      <div className={cn("space-y-3", className)}>
        {toolbar ? <div className="flex flex-wrap items-center justify-between gap-2">{toolbar}</div> : null}
        <ErrorState {...error} />
      </div>
    );
  }

  if (data.length === 0) {
    return (
      <div className={cn("space-y-3", className)}>
        {toolbar ? <div className="flex flex-wrap items-center justify-between gap-2">{toolbar}</div> : null}
        <EmptyState {...emptyState} />
      </div>
    );
  }

  const totalPages = effectivePagination
    ? Math.max(1, Math.ceil(effectivePagination.total / effectivePagination.pageSize))
    : 1;
  const startItem = effectivePagination
    ? (effectivePagination.page - 1) * effectivePagination.pageSize + 1
    : 1;
  const endItem = effectivePagination
    ? Math.min(
        effectivePagination.page * effectivePagination.pageSize,
        effectivePagination.total,
      )
    : paginatedRows.length;

  return (
    <div className={cn("space-y-3", className)}>
      {(toolbar || enableDensityToggle || (enableColumnToggle && hideableColumns.length > 0)) && (
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">{toolbar}</div>
          <div className="flex items-center gap-2">
            {enableDensityToggle ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCompact((prev) => !prev)}
                aria-pressed={compact}
                title={compact ? "Switch to default 44px row height" : "Switch to compact 36px row height"}
              >
                <Rows3 className="size-3.5" aria-hidden="true" />
                <span>{compact ? "Compact" : "Default"}</span>
              </Button>
            ) : null}

            {enableColumnToggle && hideableColumns.length > 0 ? (
              <div className="relative" ref={columnMenuRef}>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setColumnMenuOpen((prev) => !prev)}
                  aria-expanded={columnMenuOpen}
                  aria-haspopup="menu"
                >
                  <Columns3 className="size-3.5" aria-hidden="true" />
                  <span>Columns</span>
                </Button>

                {columnMenuOpen ? (
                  <div
                    role="menu"
                    aria-label="Toggle table columns"
                    className="absolute right-0 z-30 mt-1.5 w-56 rounded-lg border border-[#E2E8F0] bg-white p-2 shadow-lg"
                  >
                    <p className="px-2 py-1 text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
                      Visible Columns
                    </p>
                    <div className="mt-1 max-h-60 space-y-0.5 overflow-y-auto">
                      {hideableColumns.map((col) => {
                        const checked = !hiddenColumns[col.id];
                        const onlyOneLeft = checked && visibleColumns.length <= 1;
                        return (
                          <label
                            key={col.id}
                            className={cn(
                              "flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-xs text-[#0F172A] hover:bg-[#F1F5F9]",
                              onlyOneLeft && "cursor-not-allowed opacity-60",
                            )}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={onlyOneLeft}
                              onChange={() => toggleColumnVisibility(col.id)}
                              className="size-3.5 rounded border-[#CBD5E1] accent-[#0F766E]"
                            />
                            <span className="truncate">{col.header}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      )}

      {/* Desktop / Tablet Operational Table */}
      <div className="hidden overflow-hidden rounded-lg border border-[#E2E8F0] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] sm:block">
        <div className="max-w-full overflow-x-auto focus-visible:outline-2 focus-visible:outline-[#0F766E]" role="region" aria-label={caption ?? "Data table"} tabIndex={0}>
          <table className="w-full border-collapse text-left">
            {caption ? <caption className="sr-only">{caption}</caption> : null}
            <thead className="sticky top-0 z-10 bg-[#F8FAFC]">
              <tr className="h-10 border-b border-[#E2E8F0]">
                {visibleColumns.map((col) => {
                  const isSorted = activeSort?.columnId === col.id;
                  const ariaSort: React.AriaAttributes["aria-sort"] = !col.sortable
                    ? undefined
                    : isSorted
                      ? activeSort.direction === "asc"
                        ? "ascending"
                        : "descending"
                      : "none";

                  const alignmentClass =
                    col.align === "right"
                      ? "text-right"
                      : col.align === "center"
                        ? "text-center"
                        : "text-left";

                  return (
                    <th
                      key={col.id}
                      scope="col"
                      aria-sort={ariaSort}
                      className={cn(
                        "px-2.5 text-[11px] leading-tight font-semibold uppercase tracking-[0.04em] text-[#475569] whitespace-normal",
                        alignmentClass,
                        col.minWidthClass,
                        col.headerClassName,
                      )}
                    >
                      {col.sortable ? (
                        <button
                          type="button"
                          onClick={() => toggleSort(col)}
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded py-1 font-semibold uppercase tracking-[0.04em] text-[#475569] hover:text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]",
                            col.align === "right" && "flex-row-reverse",
                          )}
                        >
                          <span>{col.header}</span>
                          {isSorted ? (
                            activeSort.direction === "asc" ? (
                              <ArrowUp className="size-3.5 text-[#0F766E]" aria-hidden="true" />
                            ) : (
                              <ArrowDown className="size-3.5 text-[#0F766E]" aria-hidden="true" />
                            )
                          ) : (
                            <ArrowUpDown className="size-3.5 text-[#94A3B8]" aria-hidden="true" />
                          )}
                        </button>
                      ) : col.header ? (
                        col.header
                      ) : (
                        <span className="sr-only">Actions</span>
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9] text-[13px] leading-[18px] text-[#0F172A]">
              {paginatedRows.map((row, index) => {
                const rowId = getRowId(row, index);
                const selected = selectedRowId === rowId;
                return (
                  <tr
                    key={rowId}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    onKeyDown={
                      onRowClick
                        ? (event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              onRowClick(row);
                            }
                          }
                        : undefined
                    }
                    tabIndex={onRowClick ? 0 : undefined}
                    className={cn(
                      compact ? "h-[36px]" : "h-[44px]",
                      "transition-colors",
                      onRowClick &&
                        "cursor-pointer hover:bg-[#F8FAFC] focus-visible:bg-[#F0FDFA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0F766E]",
                      selected && "bg-[#F0FDFA] shadow-[inset_3px_0_0_#0F766E]",
                    )}
                  >
                    {visibleColumns.map((col) => {
                      const alignmentClass =
                        col.align === "right"
                          ? "text-right"
                          : col.align === "center"
                            ? "text-center"
                            : "text-left";
                      return (
                        <td
                          key={col.id}
                          className={cn(
                            "px-2.5 py-1.5 align-middle",
                            alignmentClass,
                            (col.numeric || col.align === "right") && "mb-tabular",
                            col.mono && "mb-mono text-xs",
                            col.cellClassName,
                          )}
                        >
                          {col.renderCell(row)}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile Scannable Card View (< 640px) */}
      <div className="space-y-2.5 sm:hidden">
        {paginatedRows.map((row, index) => {
          const rowId = getRowId(row, index);
          const selected = selectedRowId === rowId;

          const cardBodyClick = onRowClick
            ? (event: React.MouseEvent<HTMLDivElement>) => {
                const target = event.target as HTMLElement | null;
                if (target?.closest("a,button,input,select,textarea,[role='button']")) {
                  return;
                }
                onRowClick(row);
              }
            : undefined;

          const rowSelectControl = onRowClick ? (
            <div
              role="button"
              tabIndex={0}
              aria-pressed={selected}
              onClick={() => onRowClick(row)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onRowClick(row);
                }
              }}
              className={cn(
                "mb-2.5 flex min-h-9 cursor-pointer items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-[#0F766E]",
                selected
                  ? "border-[#0F766E] bg-[#F0FDFA] text-[#0F766E]"
                  : "border-[#E2E8F0] bg-[#F8FAFC] text-[#0F766E] hover:border-[#0F766E] hover:bg-[#F0FDFA]",
              )}
            >
              <span>{selected ? "Selected Row" : "Select / Inspect Row"}</span>
              <span aria-hidden="true" className="text-[11px] font-medium text-[#475569]">
                {selected ? "Active" : "Enter"}
              </span>
            </div>
          ) : null;

          if (renderMobileCard) {
            return (
              <div
                key={rowId}
                onClick={cardBodyClick}
                className={cn(
                  "rounded-lg border border-[#E2E8F0] bg-white p-4",
                  onRowClick && "cursor-pointer",
                  selected && "border-[#0F766E] bg-[#F0FDFA]/50",
                )}
              >
                {rowSelectControl}
                {renderMobileCard(row)}
              </div>
            );
          }

          return (
            <div
              key={rowId}
              onClick={cardBodyClick}
              className={cn(
                "space-y-2 rounded-lg border border-[#E2E8F0] bg-white p-3.5",
                onRowClick && "cursor-pointer",
                selected && "border-[#0F766E] bg-[#F0FDFA]/50",
              )}
            >
              {rowSelectControl}
              {visibleColumns.map((col) => (
                <div
                  key={col.id}
                  className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-xs"
                >
                  <span className="shrink-0 font-semibold uppercase tracking-[0.04em] text-[#475569]">
                    {col.header || "Action"}
                  </span>
                  <span
                    className={cn(
                      "min-w-0 max-w-full text-right text-[13px] text-[#0F172A]",
                      (col.numeric || col.align === "right") && "mb-tabular",
                      col.mono && "mb-mono text-xs",
                    )}
                  >
                    {col.renderCell(row)}
                  </span>
                </div>
              ))}
            </div>
          );
        })}
      </div>

      {/* Pagination Footer */}
      {effectivePagination ? (
        <div className="flex flex-col gap-3 rounded-lg border border-[#E2E8F0] bg-white px-4 py-2.5 text-xs text-[#475569] sm:flex-row sm:items-center sm:justify-between">
          <div className="mb-tabular">
            Showing <strong className="text-[#0F172A]">{startItem}</strong>–
            <strong className="text-[#0F172A]">{endItem}</strong> of{" "}
            <strong className="text-[#0F172A]">{effectivePagination.total}</strong>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {effectivePagination.onPageSizeChange ? (
              <label className="flex items-center gap-2">
                <span>Rows</span>
                <select
                  value={effectivePagination.pageSize}
                  onChange={(e) =>
                    effectivePagination.onPageSizeChange?.(Number(e.target.value))
                  }
                  className="h-8 rounded-md border border-[#CBD5E1] bg-white px-2 text-xs text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                >
                  {(
                    effectivePagination.pageSizeOptions ?? [25, 50, 100]
                  )
                    .concat(
                      (
                        effectivePagination.pageSizeOptions ?? [25, 50, 100]
                      ).includes(effectivePagination.pageSize)
                        ? []
                        : [effectivePagination.pageSize],
                    )
                    .sort((a, b) => a - b)
                    .map((size) => (
                      <option key={size} value={size}>
                        {size}
                      </option>
                    ))}
                </select>
              </label>
            ) : null}

            <div className="flex items-center gap-1.5">
              <Button
                variant="outline"
                size="icon-xs"
                disabled={effectivePagination.page <= 1}
                onClick={() =>
                  effectivePagination.onPageChange(effectivePagination.page - 1)
                }
                aria-label="Previous page"
              >
                <ChevronLeft className="size-3.5" aria-hidden="true" />
              </Button>
              <span className="mb-tabular px-2 font-medium text-[#0F172A]">
                {effectivePagination.page} / {totalPages}
              </span>
              <Button
                variant="outline"
                size="icon-xs"
                disabled={effectivePagination.page >= totalPages}
                onClick={() =>
                  effectivePagination.onPageChange(effectivePagination.page + 1)
                }
                aria-label="Next page"
              >
                <ChevronRight className="size-3.5" aria-hidden="true" />
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
