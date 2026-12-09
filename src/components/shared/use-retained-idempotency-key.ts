"use client";

import * as React from "react";
import { createIdempotencyKey } from "@/lib/api-response";

/**
 * Keeps the same idempotency key for identical retries after failure and
 * generates a new key whenever inputs change or a request completes.
 */
export function useRetainedIdempotencyKey(prefix: string) {
  const retainedRef = React.useRef<{ signature: string; key: string } | null>(
    null,
  );

  const getKey = React.useCallback(
    (signature: string): string => {
      if (retainedRef.current?.signature === signature) {
        return retainedRef.current.key;
      }
      const nextKey = createIdempotencyKey(prefix);
      retainedRef.current = { signature, key: nextKey };
      return nextKey;
    },
    [prefix],
  );

  const clearKey = React.useCallback(() => {
    retainedRef.current = null;
  }, []);

  return { getKey, clearKey };
}
