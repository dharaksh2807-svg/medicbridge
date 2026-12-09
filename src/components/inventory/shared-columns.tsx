"use client";

import Link from "next/link";
import type { DataTableColumn } from "@/components/shared/data-table";

export function buildBatchNumberColumn<
  T extends { id: string; batchNumber: string },
>(withShellParams: (href: string) => string): DataTableColumn<T> {
  return {
    id: "batchNumber",
    header: "Batch Number",
    mono: true,
    sortable: true,
    sortValue: (b) => b.batchNumber,
    renderCell: (b) => (
      <Link
        href={withShellParams(`/inventory/batches/${b.id}`)}
        onClick={(e) => e.stopPropagation()}
        className="mb-mono font-semibold text-[#1E40AF] hover:underline"
      >
        {b.batchNumber}
      </Link>
    ),
  };
}

export function buildLedgerReferenceColumn<
  T extends { referenceType: string; referenceId: string },
>(withShellParams: (href: string) => string): DataTableColumn<T> {
  return {
    id: "reference",
    header: "Reference",
    mono: true,
    renderCell: (e) =>
      e.referenceType === "TRANSFER" ? (
        <Link
          href={withShellParams(`/transfers/${e.referenceId}`)}
          className="text-xs text-[#1E40AF] hover:underline"
        >
          {e.referenceType} · {e.referenceId.slice(0, 8)}
        </Link>
      ) : (
        <span className="text-xs text-[#64748B]">
          {e.referenceType} · {e.referenceId.slice(0, 8)}
        </span>
      ),
  };
}
