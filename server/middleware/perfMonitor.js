const { AsyncLocalStorage } = require('node:async_hooks');
const { monitorEventLoopDelay } = require('node:perf_hooks');

const perfStorage = new AsyncLocalStorage();

const SLOW_API_THRESHOLD_MS = Number(process.env.PERF_SLOW_MS || 300);
const MAX_TRACKED_ROUTES = 100;
const ROUTE_SAMPLE_WINDOW = 200;

const routeStatsMap = new Map();
let loopDelayMonitor = null;

function ensureLoopMonitorStarted() {
  if (loopDelayMonitor) return loopDelayMonitor;
  try {
    loopDelayMonitor = monitorEventLoopDelay({ resolution: 20 });
    loopDelayMonitor.enable();
  } catch (e) {
    loopDelayMonitor = null;
  }
  return loopDelayMonitor;
}

function recordRouteSample(routeKey, durationMs, statusCode) {
  if (!routeKey) return;
  let entry = routeStatsMap.get(routeKey);
  if (!entry) {
    if (routeStatsMap.size >= MAX_TRACKED_ROUTES) {
      const oldestKey = routeStatsMap.keys().next().value;
      if (oldestKey !== undefined) routeStatsMap.delete(oldestKey);
    }
    entry = { samples: [], cursor: 0, count: 0, errors5xx: 0 };
    routeStatsMap.set(routeKey, entry);
  }
  entry.count += 1;
  if (statusCode >= 500) entry.errors5xx += 1;
  if (entry.samples.length < ROUTE_SAMPLE_WINDOW) {
    entry.samples.push(durationMs);
  } else {
    entry.samples[entry.cursor] = durationMs;
    entry.cursor = (entry.cursor + 1) % ROUTE_SAMPLE_WINDOW;
  }
}

function percentileFromSorted(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[idx].toFixed(2));
}

function getPerfSnapshot() {
  const mem = process.memoryUsage();
  const routes = {};
  for (const [key, entry] of routeStatsMap.entries()) {
    const sorted = [...entry.samples].sort((a, b) => a - b);
    routes[key] = {
      count: entry.count,
      errors5xx: entry.errors5xx,
      p50Ms: percentileFromSorted(sorted, 50),
      p95Ms: percentileFromSorted(sorted, 95),
      p99Ms: percentileFromSorted(sorted, 99)
    };
  }

  let eventLoopDelayMs = null;
  if (loopDelayMonitor) {
    eventLoopDelayMs = {
      p50Ms: Number((loopDelayMonitor.percentile(50) / 1e6).toFixed(2)),
      p95Ms: Number((loopDelayMonitor.percentile(95) / 1e6).toFixed(2)),
      p99Ms: Number((loopDelayMonitor.percentile(99) / 1e6).toFixed(2)),
      maxMs: Number((loopDelayMonitor.max / 1e6).toFixed(2))
    };
  }

  return {
    uptimeSec: Math.round(process.uptime()),
    memory: {
      rssMB: Number((mem.rss / (1024 * 1024)).toFixed(2)),
      heapUsedMB: Number((mem.heapUsed / (1024 * 1024)).toFixed(2)),
      heapTotalMB: Number((mem.heapTotal / (1024 * 1024)).toFixed(2))
    },
    eventLoopDelayMs,
    routes
  };
}

function resetPerfStatsForTests() {
  routeStatsMap.clear();
  if (loopDelayMonitor) {
    loopDelayMonitor.reset();
  }
}

/**
 * Check if performance monitoring is enabled (default: true unless explicitly 'false')
 */
function isPerfEnabled() {
  return process.env.ENABLE_PERF_LOGGING !== 'false';
}

/**
 * Check if Morgan HTTP request/performance logs are enabled via .env.
 * Logs are shown only when ENABLE_MORGAN_LOGS is explicitly 'true'.
 */
function isMorganLoggingEnabled() {
  const rawVal = process.env.ENABLE_MORGAN_LOGS ?? process.env.enable_morgan_logs ?? '';
  return String(rawVal).trim().toLowerCase() === 'true';
}

/**
 * Retrieve the active request's performance store (or null outside HTTP requests)
 */
function getPerfStore() {
  return perfStorage.getStore() || null;
}

/**
 * Credit MongoDB command execution time & count to the active request store
 */
function recordMongoQuery(durationMs, targetStore = null) {
  const store = targetStore || perfStorage.getStore();
  if (!store) return;
  store.dbQueries += 1;
  store.mongoMs += Math.max(0, Number(durationMs) || 0);
}

/**
 * Credit Redis command execution time & count to the active request store
 */
function recordRedisOp(durationMs, targetStore = null) {
  const store = targetStore || perfStorage.getStore();
  if (!store) return;
  store.redisOps += 1;
  store.redisMs += Math.max(0, Number(durationMs) || 0);
}

/**
 * Normalize URL path for logging: masks ObjectIds, phone numbers, and strips query strings
 * so no PII, customer phones, search queries, or tokens ever appear in logs.
 */
function sanitizeRoutePath(req) {
  let rawPath = '';
  if (req.route && req.route.path) {
    const routePath = typeof req.route.path === 'string' ? req.route.path : String(req.route.path);
    rawPath = `${req.baseUrl || ''}${routePath}`;
  } else {
    rawPath = (req.originalUrl || req.url || req.path || '/').split('?')[0];
  }

  return rawPath
    .replace(/\/[0-9a-fA-F]{24}(?=\/|$)/g, '/:id')
    .replace(/\/\+?\d{6,20}(?=\/|$)/g, '/:phone');
}

/**
 * Finalize request timings safely
 */
function finalizeStore(store, res) {
  if (!store) return null;
  if (!store.finalized) {
    const endNs = process.hrtime.bigint();
    store.totalMs = Number(endNs - store.startNs) / 1_000_000;
    if (!store.payloadBytes && res) {
      const contentLen = res.getHeader ? res.getHeader('content-length') : 0;
      if (contentLen) store.payloadBytes = Number(contentLen) || 0;
    }
    store.nodeMs = Math.max(0, store.totalMs - store.mongoMs - store.redisMs - store.jsonMs);
    store.finalized = true;
  }
  return store;
}

/**
 * Express middleware that creates the AsyncLocalStorage context per request,
 * measures JSON serialization, payload size, and exposes Server-Timing headers.
 */
function perfContextMiddleware(req, res, next) {
  if (!isPerfEnabled()) return next();
  ensureLoopMonitorStarted();

  const store = {
    startNs: process.hrtime.bigint(),
    mongoMs: 0,
    dbQueries: 0,
    redisMs: 0,
    redisOps: 0,
    jsonMs: 0,
    payloadBytes: 0,
    totalMs: 0,
    nodeMs: 0,
    finalized: false
  };

  req._perfMetrics = store;

  const origJson = res.json.bind(res);
  const origSend = res.send.bind(res);
  let jsonStartNs = null;

  res.json = function wrappedJson(body) {
    jsonStartNs = process.hrtime.bigint();
    return origJson(body);
  };

  res.send = function wrappedSend(body) {
    if (jsonStartNs !== null) {
      store.jsonMs += Number(process.hrtime.bigint() - jsonStartNs) / 1_000_000;
      jsonStartNs = null;
    }

    if (body !== undefined && body !== null) {
      try {
        if (Buffer.isBuffer(body)) {
          store.payloadBytes = body.length;
        } else if (typeof body === 'string') {
          store.payloadBytes = Buffer.byteLength(body, 'utf8');
        }
      } catch (e) {
        // Ignore payload measurement errors
      }
    }

    // Defer headers for non-Buffer objects when Express delegates res.send(obj) -> res.json(obj)
    if (typeof body === 'object' && !Buffer.isBuffer(body)) {
      return origSend(body);
    }

    const totalSoFarMs = Number(process.hrtime.bigint() - store.startNs) / 1_000_000;
    const nodeSoFarMs = Math.max(0, totalSoFarMs - store.mongoMs - store.redisMs - store.jsonMs);

    if (!res.headersSent) {
      res.setHeader(
        'Server-Timing',
        `redis;dur=${store.redisMs.toFixed(2)}, mongo;dur=${store.mongoMs.toFixed(2)}, json;dur=${store.jsonMs.toFixed(2)}, node;dur=${nodeSoFarMs.toFixed(2)}, total;dur=${totalSoFarMs.toFixed(2)}`
      );
      res.setHeader('X-DB-Queries', String(store.dbQueries));
      res.setHeader('X-Payload-Bytes', String(store.payloadBytes));
    }

    return origSend(body);
  };

  res.on('finish', () => {
    const finalized = finalizeStore(store, res);
    if (finalized) {
      const routeKey = `${req.method} ${sanitizeRoutePath(req)}`;
      recordRouteSample(routeKey, finalized.totalMs, res.statusCode || 0);
    }
  });

  perfStorage.run(store, () => next());
}

/**
 * Registers custom PII-safe tokens on morgan and returns configured morgan middleware.
 */
function createMorganPerfMiddleware(morgan) {
  morgan.token('safe-route', (req) => sanitizeRoutePath(req));
  morgan.token('total-ms', (req, res) => {
    const s = finalizeStore(req._perfMetrics, res);
    return `${s ? s.totalMs.toFixed(2) : '0.00'}ms`;
  });
  morgan.token('mongo-ms', (req) => `${req._perfMetrics ? req._perfMetrics.mongoMs.toFixed(2) : '0.00'}ms`);
  morgan.token('db-queries', (req) => (req._perfMetrics ? String(req._perfMetrics.dbQueries) : '0'));
  morgan.token('redis-ms', (req) => `${req._perfMetrics ? req._perfMetrics.redisMs.toFixed(2) : '0.00'}ms`);
  morgan.token('redis-ops', (req) => (req._perfMetrics ? String(req._perfMetrics.redisOps) : '0'));
  morgan.token('json-ms', (req) => `${req._perfMetrics ? req._perfMetrics.jsonMs.toFixed(2) : '0.00'}ms`);
  morgan.token('node-ms', (req, res) => {
    const s = finalizeStore(req._perfMetrics, res);
    return `${s ? s.nodeMs.toFixed(2) : '0.00'}ms`;
  });
  morgan.token('payload-kb', (req, res) => {
    const s = finalizeStore(req._perfMetrics, res);
    return s ? (s.payloadBytes / 1024).toFixed(2) : '0.00';
  });
  morgan.token('slow-tag', (req, res) => {
    const s = finalizeStore(req._perfMetrics, res);
    return s && s.totalMs >= SLOW_API_THRESHOLD_MS ? ' [SLOW]' : '';
  });

  return morgan(
    (tokens, req, res) => {
      const slowFlag = tokens['slow-tag'](req, res);
      return [
        '[PERF]',
        tokens.method(req, res),
        tokens['safe-route'](req, res),
        tokens.status(req, res),
        '| total:',
        tokens['total-ms'](req, res),
        `(redis: ${tokens['redis-ms'](req, res)} [${tokens['redis-ops'](req, res)} ops],`,
        `mongo: ${tokens['mongo-ms'](req, res)} [${tokens['db-queries'](req, res)} queries],`,
        `json: ${tokens['json-ms'](req, res)},`,
        `node: ${tokens['node-ms'](req, res)})`,
        `| size: ${tokens['payload-kb'](req, res)} KB${slowFlag}`
      ].join(' ');
    },
    {
      skip: (req) => {
        if (!isPerfEnabled() || !isMorganLoggingEnabled()) return true;
        const urlPath = (req.originalUrl || req.url || '').split('?')[0];
        if (req.method === 'OPTIONS') return true;
        // Focus on API and health routes; ignore static uploads/assets unless PERF_LOG_ALL=true
        if (process.env.PERF_LOG_ALL !== 'true') {
          return !urlPath.startsWith('/api') && !urlPath.startsWith('/health');
        }
        return false;
      }
    }
  );
}

module.exports = {
  perfStorage,
  getPerfStore,
  recordMongoQuery,
  recordRedisOp,
  sanitizeRoutePath,
  isMorganLoggingEnabled,
  getPerfSnapshot,
  resetPerfStatsForTests,
  perfContextMiddleware,
  createMorganPerfMiddleware
};
