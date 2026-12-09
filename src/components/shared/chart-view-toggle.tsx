"use client";

import { BarChart3, Table2 } from "lucide-react";
import { Button } from "./button";

export function ChartViewToggle({
  viewAsTable,
  onToggle,
  title,
}: {
  viewAsTable: boolean;
  onToggle: () => void;
  title: string;
}) {
  return (
    <Button
      variant="outline"
      size="xs"
      onClick={onToggle}
      aria-pressed={viewAsTable}
      aria-label={
        viewAsTable ? `Show ${title} chart` : `View ${title} as data table`
      }
    >
      {viewAsTable ? (
        <>
          <BarChart3 className="size-3.5" aria-hidden="true" />
          <span>Chart</span>
        </>
      ) : (
        <>
          <Table2 className="size-3.5" aria-hidden="true" />
          <span>Data Table</span>
        </>
      )}
    </Button>
  );
}
