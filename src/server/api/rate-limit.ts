/** Best-effort, per-process protection. Deployment-wide limits belong at the edge. */
export function createRateLimiter(maxKeys = 10_000) {
  const windows = new Map<string, { count: number; expiresAt: number }>();
  let nextSweep = 0;
  return (key: string, limit: number, now = Date.now()): boolean => {
    if (now >= nextSweep) {
      for (const [identity, window] of windows) {
        if (window.expiresAt <= now) windows.delete(identity);
      }
      nextSweep = now + 60_000;
    }
    let window = windows.get(key);
    if (!window || window.expiresAt <= now) {
      if (!window && windows.size >= maxKeys) return false;
      window = { count: 0, expiresAt: now + 60_000 };
      windows.set(key, window);
    }
    if (window.count >= limit) return false;
    window.count++;
    return true;
  };
}

export const consumeRateLimit = createRateLimiter();
