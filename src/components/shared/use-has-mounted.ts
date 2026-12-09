"use client";

import { useSyncExternalStore } from "react";

const emptySubscribe = () => () => {};

/** Recharts renders its deterministic placeholder during server rendering. */
export function useHasMounted(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
}
