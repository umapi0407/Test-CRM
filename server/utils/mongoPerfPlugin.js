const { getPerfStore, recordMongoQuery } = require('../middleware/perfMonitor');
const logger = require('./logger');

const SLOW_QUERY_THRESHOLD_MS = Math.max(50, Number(process.env.MONGO_SLOW_QUERY_MS || 250));
const MAX_IN_FLIGHT = 5000;

const workerStats = {
  totalQueries: 0,
  slowQueries: 0,
  totalMs: 0
};

function getWorkerMongoStats() {
  return { ...workerStats };
}

function resetWorkerMongoStats() {
  workerStats.totalQueries = 0;
  workerStats.slowQueries = 0;
  workerStats.totalMs = 0;
}

// Internal MongoDB handshake/housekeeping commands that shouldn't skew business query metrics
const IGNORED_COMMANDS = new Set([
  'hello',
  'ismaster',
  'isMaster',
  'ping',
  'endSessions',
  'saslStart',
  'saslContinue',
  'buildInfo',
  'getLastError',
  'whatsmyuri'
]);

/**
 * Attaches driver-level command monitoring to Mongoose's MongoClient.
 * Captures the active AsyncLocalStorage request store when a command starts
 * (or aggregates non-HTTP background worker metrics cleanly) and records exact
 * execution time + slow-query warnings—without logging any query parameters or PII.
 */
function attachMongoCommandMonitor(mongoClient) {
  if (!mongoClient || typeof mongoClient.on !== 'function') return;
  if (mongoClient._perfMonitorAttached) return;
  mongoClient._perfMonitorAttached = true;

  const inFlight = new Map();

  mongoClient.on('commandStarted', (event) => {
    if (!event || IGNORED_COMMANDS.has(event.commandName)) return;
    if (inFlight.size >= MAX_IN_FLIGHT) {
      const oldestKey = inFlight.keys().next().value;
      if (oldestKey !== undefined) inFlight.delete(oldestKey);
    }
    const store = getPerfStore();
    inFlight.set(event.requestId, {
      store,
      commandName: event.commandName || 'unknown',
      startNs: process.hrtime.bigint()
    });
  });

  const completeCommand = (event) => {
    if (!event) return;
    const entry = inFlight.get(event.requestId);
    if (!entry) return;
    inFlight.delete(event.requestId);

    const durationMs =
      typeof event.duration === 'number'
        ? event.duration
        : Number(process.hrtime.bigint() - entry.startNs) / 1_000_000;

    if (entry.store) {
      recordMongoQuery(durationMs, entry.store);
    } else {
      workerStats.totalQueries += 1;
      workerStats.totalMs += durationMs;
    }

    if (durationMs >= SLOW_QUERY_THRESHOLD_MS) {
      if (!entry.store) workerStats.slowQueries += 1;
      logger.warn(`[SLOW MONGO QUERY] cmd=${entry.commandName} context=${entry.store ? 'http' : 'worker'} duration=${durationMs.toFixed(1)}ms`);
    }
  };

  mongoClient.on('commandSucceeded', completeCommand);
  mongoClient.on('commandFailed', completeCommand);
}

module.exports = {
  attachMongoCommandMonitor,
  getWorkerMongoStats,
  resetWorkerMongoStats
};
