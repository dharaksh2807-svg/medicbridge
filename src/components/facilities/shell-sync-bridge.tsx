"use client";

import * as React from "react";
import { useShell } from "@/components/navigation/shell-context";
import type {
  ForecastHorizonDays,
  ShellFacilitySummary,
} from "@/components/shared/types";

export interface ShellBridgeState {
  activeFacilityId: string | null;
  forecastHorizon: ForecastHorizonDays;
  accessibleFacilities: ShellFacilitySummary[];
  allFacilities: ShellFacilitySummary[];
  setActiveFacilityId: (id: string | null) => void;
  setForecastHorizon: (days: ForecastHorizonDays) => void;
  resetGlobalFilters: () => void;
}

interface ShellSyncBridgeProps {
  breadcrumbKey?: string;
  breadcrumbLabel?: string;
  onSync: (state: ShellBridgeState) => void;
}

/**
 * Mounts only after client hydration so server-side unit tests calling
 * `renderToStaticMarkup` outside `ShellProvider` stay safe while live browser
 * sessions stay synchronized with header scope and forecast horizon controls.
 */
function ConnectedShellBridge({
  breadcrumbKey,
  breadcrumbLabel,
  onSync,
}: ShellSyncBridgeProps) {
  const {
    activeFacilityId,
    forecastHorizon,
    accessibleFacilities,
    facilities,
    setActiveFacilityId,
    setForecastHorizon,
    resetGlobalFilters,
    setCustomBreadcrumbLabel,
  } = useShell();

  React.useEffect(() => {
    onSync({
      activeFacilityId,
      forecastHorizon,
      accessibleFacilities,
      allFacilities: facilities,
      setActiveFacilityId,
      setForecastHorizon,
      resetGlobalFilters,
    });
  }, [
    activeFacilityId,
    forecastHorizon,
    accessibleFacilities,
    facilities,
    setActiveFacilityId,
    setForecastHorizon,
    resetGlobalFilters,
    onSync,
  ]);

  React.useEffect(() => {
    if (breadcrumbKey && breadcrumbLabel) {
      setCustomBreadcrumbLabel(breadcrumbKey, breadcrumbLabel);
    }
  }, [breadcrumbKey, breadcrumbLabel, setCustomBreadcrumbLabel]);

  return null;
}

const emptySubscribe = () => () => {};

export function ShellSyncBridge(props: ShellSyncBridgeProps) {
  const mounted = React.useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  if (!mounted) return null;
  return <ConnectedShellBridge {...props} />;
}
