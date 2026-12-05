import React from 'react';

export interface ApiPerfSample {
  method: string;
  route: string;
  status: number;
  clientWaitMs: number;
  serverTotalMs: number | null;
  redisMs: number | null;
  mongoMs: number | null;
  jsonMs: number | null;
  nodeMs: number | null;
  networkMs: number | null;
  dbQueries: number | null;
  payloadKB: number | null;
  timestamp: string;
}

export interface RenderPerfStats {
  id: string;
  commits: number;
  totalActualMs: number;
  maxActualMs: number;
  lastActualMs: number;
  lastBaseMs: number;
  lastPhase: string;
}

interface PerfRegistry {
  apiSamples: ApiPerfSample[];
  renders: Record<string, RenderPerfStats>;
  summary: () => void;
  rendersSummary: () => void;
  slowest: (limit?: number) => void;
  clear: () => void;
  setVerbose: (enabled: boolean) => void;
}

const MAX_SAMPLES = 200;
const SLOW_API_MS = 300;
const SLOW_RENDER_MS = 16;

function isPerfActive(): boolean {
  try {
    if (localStorage.getItem('CRM_PERF_LOGS') === '0') return false;
    return import.meta.env.DEV || localStorage.getItem('CRM_PERF_LOGS') === '1';
  } catch {
    return import.meta.env.DEV;
  }
}

function isVerboseLogs(): boolean {
  try {
    return localStorage.getItem('CRM_PERF_LOGS') === '1';
  } catch {
    return false;
  }
}

export function sanitizeClientRoute(inputUrl: string): string {
  try {
    const parsed = new URL(inputUrl, window.location.origin);
    return parsed.pathname
      .replace(/\/[0-9a-fA-F]{24}(?=\/|$)/g, '/:id')
      .replace(/\/\+?\d{6,20}(?=\/|$)/g, '/:phone');
  } catch {
    return String(inputUrl || '')
      .split('?')[0]
      .replace(/\/[0-9a-fA-F]{24}(?=\/|$)/g, '/:id')
      .replace(/\/\+?\d{6,20}(?=\/|$)/g, '/:phone');
  }
}

function parseServerTiming(headerVal: string | null): Record<string, number> {
  const result: Record<string, number> = {};
  if (!headerVal) return result;
  const entries = headerVal.split(',');
  for (const entry of entries) {
    const parts = entry.trim().split(';');
    const name = parts[0]?.trim();
    if (!name) continue;
    for (const part of parts.slice(1)) {
      const [k, v] = part.trim().split('=');
      if (k === 'dur' && v !== undefined) {
        const num = parseFloat(v);
        if (!Number.isNaN(num)) result[name] = num;
      }
    }
  }
  return result;
}

function ensureRegistry(): PerfRegistry {
  const win = window as any;
  if (!win.__CRM_PERF__) {
    const registry: PerfRegistry = {
      apiSamples: [],
      renders: {},
      summary() {
        const grouped: Record<string, { count: number; avgWaitMs: number; maxWaitMs: number; avgMongoMs: number; avgRedisMs: number; avgNetworkMs: number; avgQueries: number; avgKB: number }> = {};
        for (const s of registry.apiSamples) {
          const key = `${s.method} ${s.route}`;
          if (!grouped[key]) {
            grouped[key] = { count: 0, avgWaitMs: 0, maxWaitMs: 0, avgMongoMs: 0, avgRedisMs: 0, avgNetworkMs: 0, avgQueries: 0, avgKB: 0 };
          }
          const g = grouped[key];
          g.count += 1;
          g.avgWaitMs += s.clientWaitMs;
          g.maxWaitMs = Math.max(g.maxWaitMs, s.clientWaitMs);
          g.avgMongoMs += s.mongoMs ?? 0;
          g.avgRedisMs += s.redisMs ?? 0;
          g.avgNetworkMs += s.networkMs ?? 0;
          g.avgQueries += s.dbQueries ?? 0;
          g.avgKB += s.payloadKB ?? 0;
        }
        const table = Object.entries(grouped).map(([endpoint, g]) => ({
          endpoint,
          calls: g.count,
          avgWaitMs: Number((g.avgWaitMs / g.count).toFixed(2)),
          maxWaitMs: Number(g.maxWaitMs.toFixed(2)),
          avgRedisMs: Number((g.avgRedisMs / g.count).toFixed(2)),
          avgMongoMs: Number((g.avgMongoMs / g.count).toFixed(2)),
          avgNetworkMs: Number((g.avgNetworkMs / g.count).toFixed(2)),
          avgQueries: Number((g.avgQueries / g.count).toFixed(1)),
          avgKB: Number((g.avgKB / g.count).toFixed(2))
        }));
        console.table(table);
      },
      rendersSummary() {
        const table = Object.values(registry.renders).map((r) => ({
          component: r.id,
          commits: r.commits,
          avgActualMs: Number((r.totalActualMs / Math.max(1, r.commits)).toFixed(2)),
          maxActualMs: Number(r.maxActualMs.toFixed(2)),
          lastActualMs: Number(r.lastActualMs.toFixed(2)),
          lastBaseMs: Number(r.lastBaseMs.toFixed(2)),
          lastPhase: r.lastPhase
        }));
        console.table(table);
      },
      slowest(limit = 15) {
        const sorted = [...registry.apiSamples]
          .sort((a, b) => b.clientWaitMs - a.clientWaitMs)
          .slice(0, limit);
        console.table(sorted);
      },
      clear() {
        registry.apiSamples = [];
        registry.renders = {};
      },
      setVerbose(enabled: boolean) {
        try {
          localStorage.setItem('CRM_PERF_LOGS', enabled ? '1' : '0');
        } catch {}
      }
    };
    win.__CRM_PERF__ = registry;
  }
  return win.__CRM_PERF__;
}

/**
 * Wraps window.fetch globally once to measure frontend API waiting time,
 * network overhead, and backend Server-Timing breakdown without logging PII.
 */
export function installFetchPerfMonitor(): void {
  if (typeof window === 'undefined' || !isPerfActive()) return;
  const win = window as any;
  if (win.__CRM_FETCH_WRAPPED__) return;
  win.__CRM_FETCH_WRAPPED__ = true;

  const registry = ensureRegistry();
  const origFetch = window.fetch.bind(window);

  window.fetch = async function wrappedPerfFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const rawUrl = typeof input === 'string' ? input : (input instanceof URL ? input.toString() : input.url);
    const method = (init?.method || (typeof input !== 'string' && !(input instanceof URL) ? input.method : 'GET') || 'GET').toUpperCase();
    const isApiCall = rawUrl.includes('/api/') || rawUrl.includes('/health/');

    if (!isApiCall) {
      return origFetch(input, init);
    }

    const start = performance.now();
    try {
      const response = await origFetch(input, init);
      const clientWaitMs = performance.now() - start;

      const timings = parseServerTiming(response.headers.get('Server-Timing'));
      const serverTotalMs = timings.total ?? null;
      const redisMs = timings.redis ?? null;
      const mongoMs = timings.mongo ?? null;
      const jsonMs = timings.json ?? null;
      const nodeMs = timings.node ?? null;
      const networkMs = serverTotalMs !== null ? Math.max(0, Number((clientWaitMs - serverTotalMs).toFixed(2))) : null;

      const rawQueries = response.headers.get('X-DB-Queries');
      const rawBytes = response.headers.get('X-Payload-Bytes');
      const dbQueries = rawQueries !== null ? parseInt(rawQueries, 10) : null;
      const payloadKB = rawBytes !== null ? Number((parseInt(rawBytes, 10) / 1024).toFixed(2)) : null;

      const route = sanitizeClientRoute(rawUrl);
      const sample: ApiPerfSample = {
        method,
        route,
        status: response.status,
        clientWaitMs: Number(clientWaitMs.toFixed(2)),
        serverTotalMs,
        redisMs,
        mongoMs,
        jsonMs,
        nodeMs,
        networkMs,
        dbQueries,
        payloadKB,
        timestamp: new Date().toISOString()
      };

      registry.apiSamples.push(sample);
      if (registry.apiSamples.length > MAX_SAMPLES) {
        registry.apiSamples.shift();
      }

      if (isVerboseLogs() || clientWaitMs >= SLOW_API_MS) {
        const tag = clientWaitMs >= SLOW_API_MS ? '[API SLOW]' : '[API PERF]';
        console.log(
          `${tag} ${method} ${route} (${response.status}) | wait: ${sample.clientWaitMs}ms | server: ${serverTotalMs ?? '?'}ms (redis: ${redisMs ?? '?'}ms, mongo: ${mongoMs ?? '?'}ms [${dbQueries ?? '?'}q], node: ${nodeMs ?? '?'}ms) | net: ${networkMs ?? '?'}ms | ${payloadKB ?? '?'} KB`
        );
      }

      return response;
    } catch (err) {
      const clientWaitMs = performance.now() - start;
      const route = sanitizeClientRoute(rawUrl);
      console.warn(`[API PERF ERR] ${method} ${route} failed after ${clientWaitMs.toFixed(2)}ms`);
      throw err;
    }
  };
}

/**
 * React <Profiler> onRender callback to measure component render commit durations.
 */
export const onReactRenderPerf: React.ProfilerOnRenderCallback = (
  id,
  phase,
  actualDuration,
  baseDuration
) => {
  if (!isPerfActive()) return;
  const registry = ensureRegistry();
  if (!registry.renders[id]) {
    registry.renders[id] = {
      id,
      commits: 0,
      totalActualMs: 0,
      maxActualMs: 0,
      lastActualMs: 0,
      lastBaseMs: 0,
      lastPhase: phase
    };
  }
  const stat = registry.renders[id];
  stat.commits += 1;
  stat.totalActualMs += actualDuration;
  stat.maxActualMs = Math.max(stat.maxActualMs, actualDuration);
  stat.lastActualMs = actualDuration;
  stat.lastBaseMs = baseDuration;
  stat.lastPhase = phase;

  if (isVerboseLogs() || actualDuration >= SLOW_RENDER_MS) {
    console.log(
      `[REACT PERF] <${id}> (${phase}) actual: ${actualDuration.toFixed(2)}ms | base: ${baseDuration.toFixed(2)}ms`
    );
  }
};
