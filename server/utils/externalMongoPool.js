const { MongoClient: DefaultMongoClient } = require('mongoose').mongo;

let ClientConstructor = DefaultMongoClient;

function setMongoClientConstructor(Ctor) {
  ClientConstructor = Ctor || DefaultMongoClient;
}

const MAX_POOLED_CLIENTS = Math.max(5, Number(process.env.EXTERNAL_MONGO_POOL_MAX || 20));
const CLIENT_IDLE_TTL_MS = Math.max(60_000, Number(process.env.EXTERNAL_MONGO_IDLE_TTL_MS || 10 * 60 * 1000));

const clientCache = new Map(); // uri -> { client, lastUsedAt, uri }
const inFlightConnects = new Map(); // uri -> Promise<MongoClient>

/**
 * Builds a MongoDB connection URI cleanly from config fields or explicit uri.
 */
function buildMongoUri(mongoDbAtlasConfig = {}) {
  const config = mongoDbAtlasConfig || {};
  if (config.uri) return String(config.uri).trim();

  const host = config.host || 'localhost';
  const port = config.port || 27017;
  const user = config.user ? encodeURIComponent(config.user) : '';
  const password = config.password ? encodeURIComponent(config.password) : '';
  const auth = user && password ? `${user}:${password}@` : '';
  const tlsStr = config.useTls ? '?tls=true' : '';
  return `mongodb://${auth}${host}:${port}/${config.database || ''}${tlsStr}`;
}

function closeClientQuietly(client) {
  if (client && typeof client.close === 'function') {
    Promise.resolve(client.close()).catch(() => {});
  }
}

/**
 * Removes and closes a pooled client (used on eviction or topology failures).
 */
async function evictPooledMongoClient(uri) {
  if (!uri) return;
  const entry = clientCache.get(uri);
  if (entry) {
    clientCache.delete(uri);
    closeClientQuietly(entry.client);
  }
}

/**
 * Returns a pooled connected MongoClient + db for repeated AI Flow tool calls,
 * coalescing concurrent connection attempts and bounding pool count via LRU eviction.
 */
async function getPooledMongoDb(mongoDbAtlasConfig = {}) {
  const config = mongoDbAtlasConfig || {};
  const uri = buildMongoUri(config);

  const existing = clientCache.get(uri);
  if (existing && (Date.now() - existing.lastUsedAt) < CLIENT_IDLE_TTL_MS) {
    // Refresh LRU recency order
    clientCache.delete(uri);
    existing.lastUsedAt = Date.now();
    clientCache.set(uri, existing);
    const db = existing.client.db(config.database || undefined);
    return { client: existing.client, db, uri };
  }

  if (existing) {
    clientCache.delete(uri);
    closeClientQuietly(existing.client);
  }

  let connectPromise = inFlightConnects.get(uri);
  if (!connectPromise) {
    connectPromise = (async () => {
      const client = new ClientConstructor(uri, {
        serverSelectionTimeoutMS: 5000,
        maxPoolSize: 5,
        minPoolSize: 0
      });
      await client.connect();

      // Enforce bounded LRU capacity
      while (clientCache.size >= MAX_POOLED_CLIENTS) {
        const oldestKey = clientCache.keys().next().value;
        if (!oldestKey) break;
        const oldestEntry = clientCache.get(oldestKey);
        clientCache.delete(oldestKey);
        closeClientQuietly(oldestEntry?.client);
      }

      clientCache.set(uri, { client, lastUsedAt: Date.now(), uri });
      return client;
    })();

    inFlightConnects.set(uri, connectPromise);
    try {
      await connectPromise;
    } finally {
      inFlightConnects.delete(uri);
    }
  } else {
    await connectPromise;
  }

  const entry = clientCache.get(uri);
  if (!entry) {
    throw new Error('Failed to initialize external MongoDB client');
  }
  entry.lastUsedAt = Date.now();
  return {
    client: entry.client,
    db: entry.client.db(config.database || undefined),
    uri
  };
}

// Periodically prune idle external MongoClients without holding the Node event loop open
const pruneTimer = setInterval(() => {
  const now = Date.now();
  for (const [uri, entry] of clientCache.entries()) {
    if (now - entry.lastUsedAt >= CLIENT_IDLE_TTL_MS) {
      clientCache.delete(uri);
      closeClientQuietly(entry.client);
    }
  }
}, 60_000);
if (typeof pruneTimer.unref === 'function') {
  pruneTimer.unref();
}

function getPoolStats() {
  return {
    size: clientCache.size,
    inFlight: inFlightConnects.size,
    maxSize: MAX_POOLED_CLIENTS
  };
}

async function clearExternalMongoPool() {
  const entries = Array.from(clientCache.values());
  clientCache.clear();
  await Promise.all(entries.map((e) => Promise.resolve(e.client?.close?.()).catch(() => {})));
}

module.exports = {
  buildMongoUri,
  getPooledMongoDb,
  evictPooledMongoClient,
  getPoolStats,
  clearExternalMongoPool,
  setMongoClientConstructor
};
