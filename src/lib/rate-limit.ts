/**
 * Fixed-window request limiter kept in memory. Each server instance counts separately, so it
 * slows abuse of a paid endpoint rather than enforcing an exact global quota.
 */
export function createRateLimiter(limit: number, windowMs: number, maxClients = 10_000) {
  const windows = new Map<string, { start: number; count: number }>();
  /** Returns 0 when the request is allowed, otherwise the seconds to wait. */
  return (client: string, now = Date.now()): number => {
    const current = windows.get(client);
    if (current && now - current.start < windowMs) {
      if (current.count >= limit) return Math.ceil((current.start + windowMs - now) / 1000);
      current.count++;
      return 0;
    }
    // Re-inserting keeps the map ordered by window start, so expired entries are at the front.
    windows.delete(client);
    for (const [key, entry] of windows) {
      if (now - entry.start < windowMs && windows.size < maxClients) break;
      windows.delete(key);
    }
    windows.set(client, { start: now, count: 1 });
    return 0;
  };
}

/** The caller's address as set by the hosting proxy (Vercel overwrites these headers). */
export function clientAddress(headers: Headers): string {
  return headers.get("x-real-ip") ?? headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
}
