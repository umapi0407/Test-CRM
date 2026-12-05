// Lightweight client-side response cache + in-flight request deduplication (no external dependencies).

interface CacheEntry<T = any> {
  data: T;
  expiresAt: number;
}

const MAX_CACHE_ENTRIES = 100;
const responseCache = new Map<string, CacheEntry>();
const inFlightRequests = new Map<string, Promise<any>>();

/**
 * Fetches JSON via cached response when fresh, or shares a single in-flight Promise across concurrent mounts.
 */
export async function fetchJsonWithCache<T = any>(
  cacheKey: string,
  fetcher: () => Promise<T>,
  ttlMs: number = 30_000,
  forceRefresh: boolean = false
): Promise<T> {
  const now = Date.now();

  if (!forceRefresh) {
    const cached = responseCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      return cached.data as T;
    }
    if (cached) {
      responseCache.delete(cacheKey);
    }

    const pending = inFlightRequests.get(cacheKey);
    if (pending) {
      return pending as Promise<T>;
    }
  }

  const reqPromise = (async () => {
    const result = await fetcher();
    if (ttlMs > 0) {
      while (responseCache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = responseCache.keys().next().value;
        if (!oldestKey) break;
        responseCache.delete(oldestKey);
      }
      responseCache.set(cacheKey, {
        data: result,
        expiresAt: Date.now() + ttlMs
      });
    }
    return result;
  })();

  inFlightRequests.set(cacheKey, reqPromise);
  try {
    return await reqPromise;
  } finally {
    if (inFlightRequests.get(cacheKey) === reqPromise) {
      inFlightRequests.delete(cacheKey);
    }
  }
}

export function seedClientCache<T = any>(cacheKey: string, data: T, ttlMs: number = 30_000): void {
  if (!cacheKey || ttlMs <= 0) return;
  while (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (!oldestKey) break;
    responseCache.delete(oldestKey);
  }
  responseCache.set(cacheKey, {
    data,
    expiresAt: Date.now() + ttlMs
  });
}

export function invalidateClientCache(prefix?: string): void {
  if (!prefix) {
    responseCache.clear();
    return;
  }
  for (const key of responseCache.keys()) {
    if (key.startsWith(prefix)) {
      responseCache.delete(key);
    }
  }
}
