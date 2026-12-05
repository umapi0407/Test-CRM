const { redisClient, isRedisConnected } = require('../config/redis');
const logger = require('../utils/logger');
const { getPerfStore, recordRedisOp } = require('../middleware/perfMonitor');

class RedisService {
  constructor() {
    this._cacheStats = { hits: 0, misses: 0 };
  }

  /**
   * Generic GET
   */
  async get(key) {
    if (!redisClient || !isRedisConnected()) {
      this._cacheStats.misses += 1;
      return null;
    }
    try {
      const data = await redisClient.get(key);
      if (!data) {
        this._cacheStats.misses += 1;
        return null;
      }
      this._cacheStats.hits += 1;
      try {
        return JSON.parse(data);
      } catch (e) {
        return data;
      }
    } catch (err) {
      this._cacheStats.misses += 1;
      logger.error(`[RedisService GET Error] Key: ${key}, Error: ${err.message}`);
      return null;
    }
  }

  /**
   * Generic MGET for batch reads (returns array aligned with keys)
   */
  async mget(keys) {
    if (!redisClient || !isRedisConnected() || !Array.isArray(keys) || keys.length === 0) {
      return null;
    }
    try {
      const rawValues = await redisClient.mget(...keys);
      return rawValues.map(data => {
        if (data === null || data === undefined) {
          this._cacheStats.misses += 1;
          return null;
        }
        this._cacheStats.hits += 1;
        try {
          return JSON.parse(data);
        } catch (e) {
          return data;
        }
      });
    } catch (err) {
      logger.error(`[RedisService MGET Error] Error: ${err.message}`);
      return null;
    }
  }

  /**
   * Execute a Redis pipeline batch safely
   */
  async execPipeline(buildFn) {
    if (!redisClient || !isRedisConnected()) return false;
    try {
      const pipeline = redisClient.pipeline();
      buildFn(pipeline);
      await pipeline.exec();
      return true;
    } catch (err) {
      logger.error(`[RedisService PIPELINE Error] Error: ${err.message}`);
      return false;
    }
  }

  /**
   * Generic SET with optional TTL in seconds
   */
  async set(key, value, ttlSeconds = null) {
    if (!redisClient || !isRedisConnected()) return false;
    try {
      const stringValue = typeof value === 'object' ? JSON.stringify(value) : String(value);
      if (ttlSeconds && ttlSeconds > 0) {
        await redisClient.set(key, stringValue, 'EX', ttlSeconds);
      } else {
        await redisClient.set(key, stringValue);
      }
      return true;
    } catch (err) {
      logger.error(`[RedisService SET Error] Key: ${key}, Error: ${err.message}`);
      return false;
    }
  }

  /**
   * Generic DEL (single or array of keys)
   */
  async del(keys) {
    if (!redisClient || !isRedisConnected()) return false;
    try {
      const keyList = Array.isArray(keys) ? keys : [keys];
      if (keyList.length === 0) return true;
      await redisClient.del(...keyList);
      return true;
    } catch (err) {
      logger.error(`[RedisService DEL Error] Keys: ${keys}, Error: ${err.message}`);
      return false;
    }
  }

  /**
   * Set expire on key
   */
  async expire(key, ttlSeconds) {
    if (!redisClient || !isRedisConnected()) return false;
    try {
      await redisClient.expire(key, ttlSeconds);
      return true;
    } catch (err) {
      logger.error(`[RedisService EXPIRE Error] Key: ${key}, Error: ${err.message}`);
      return false;
    }
  }

  /**
   * HSET object or field/value
   */
  async hset(key, fieldOrObj, value = null) {
    if (!redisClient || !isRedisConnected()) return false;
    try {
      if (typeof fieldOrObj === 'object' && fieldOrObj !== null) {
        const flattened = {};
        for (const [k, v] of Object.entries(fieldOrObj)) {
          flattened[k] = typeof v === 'object' && v !== null ? JSON.stringify(v) : (v === undefined || v === null ? '' : String(v));
        }
        if (Object.keys(flattened).length > 0) {
          await redisClient.hset(key, flattened);
        }
      } else if (typeof fieldOrObj === 'string') {
        const valStr = typeof value === 'object' && value !== null ? JSON.stringify(value) : (value === undefined || value === null ? '' : String(value));
        await redisClient.hset(key, fieldOrObj, valStr);
      }
      return true;
    } catch (err) {
      logger.error(`[RedisService HSET Error] Key: ${key}, Error: ${err.message}`);
      return false;
    }
  }

  /**
   * HGETALL
   */
  async hgetall(key) {
    if (!redisClient || !isRedisConnected()) return null;
    try {
      const result = await redisClient.hgetall(key);
      if (!result || Object.keys(result).length === 0) return null;
      return result;
    } catch (err) {
      logger.error(`[RedisService HGETALL Error] Key: ${key}, Error: ${err.message}`);
      return null;
    }
  }

  /**
   * HGET single field
   */
  async hget(key, field) {
    if (!redisClient || !isRedisConnected()) return null;
    try {
      const val = await redisClient.hget(key, field);
      return val;
    } catch (err) {
      logger.error(`[RedisService HGET Error] Key: ${key}, Field: ${field}, Error: ${err.message}`);
      return null;
    }
  }

  /**
   * ZADD for Sorted Sets (e.g. Chat order)
   */
  async zadd(key, score, member) {
    if (!redisClient || !isRedisConnected()) return false;
    try {
      const memberStr = typeof member === 'object' ? JSON.stringify(member) : String(member);
      await redisClient.zadd(key, score, memberStr);
      return true;
    } catch (err) {
      logger.error(`[RedisService ZADD Error] Key: ${key}, Member: ${member}, Error: ${err.message}`);
      return false;
    }
  }

  /**
   * ZREVRANGE to get paginated items sorted by score descending
   */
  async zrevrange(key, start, stop) {
    if (!redisClient || !isRedisConnected()) return null;
    try {
      const members = await redisClient.zrevrange(key, start, stop);
      return members || [];
    } catch (err) {
      logger.error(`[RedisService ZREVRANGE Error] Key: ${key}, Error: ${err.message}`);
      return null;
    }
  }

  /**
   * ZCARD to get total count in Sorted Set
   */
  async zcard(key) {
    if (!redisClient || !isRedisConnected()) return 0;
    try {
      const count = await redisClient.zcard(key);
      return count || 0;
    } catch (err) {
      logger.error(`[RedisService ZCARD Error] Key: ${key}, Error: ${err.message}`);
      return 0;
    }
  }

  /**
   * ZREM to remove member from Sorted Set
   */
  async zrem(key, member) {
    if (!redisClient || !isRedisConnected()) return false;
    try {
      await redisClient.zrem(key, String(member));
      return true;
    } catch (err) {
      logger.error(`[RedisService ZREM Error] Key: ${key}, Member: ${member}, Error: ${err.message}`);
      return false;
    }
  }

  /**
   * INCRBY / INCR
   */
  async incrby(key, increment = 1) {
    if (!redisClient || !isRedisConnected()) return null;
    try {
      const newVal = await redisClient.incrby(key, increment);
      return newVal;
    } catch (err) {
      logger.error(`[RedisService INCRBY Error] Key: ${key}, Error: ${err.message}`);
      return null;
    }
  }

  /**
   * Push message to recent messages List
   */
  async rpush(key, value, maxLen = 100) {
    if (!redisClient || !isRedisConnected()) return false;
    try {
      const stringValue = typeof value === 'object' ? JSON.stringify(value) : String(value);
      const pipeline = redisClient.pipeline();
      pipeline.rpush(key, stringValue);
      if (maxLen && maxLen > 0) {
        pipeline.ltrim(key, -maxLen, -1);
      }
      await pipeline.exec();
      return true;
    } catch (err) {
      logger.error(`[RedisService RPUSH Error] Key: ${key}, Error: ${err.message}`);
      return false;
    }
  }

  /**
   * Batch push multiple values to a Redis list in one pipeline (eliminates per-item rpush RTTs)
   */
  async rpushBatch(key, values, maxLen = 100, ttlSeconds = null) {
    if (!redisClient || !isRedisConnected() || !Array.isArray(values) || values.length === 0) {
      return false;
    }
    try {
      const itemsToPush = maxLen && maxLen > 0 && values.length > maxLen
        ? values.slice(-maxLen)
        : values;
      const serialized = itemsToPush.map(v => (typeof v === 'object' ? JSON.stringify(v) : String(v)));

      const pipeline = redisClient.pipeline();
      pipeline.del(key);
      pipeline.rpush(key, ...serialized);
      if (maxLen && maxLen > 0) {
        pipeline.ltrim(key, -maxLen, -1);
      }
      if (ttlSeconds && ttlSeconds > 0) {
        pipeline.expire(key, ttlSeconds);
      }
      await pipeline.exec();
      return true;
    } catch (err) {
      logger.error(`[RedisService RPUSH_BATCH Error] Key: ${key}, Error: ${err.message}`);
      return false;
    }
  }

  /**
   * Get List items
   */
  async lrange(key, start = 0, stop = -1) {
    if (!redisClient || !isRedisConnected()) return null;
    try {
      const items = await redisClient.lrange(key, start, stop);
      if (!items) return [];
      return items.map(item => {
        try {
          return JSON.parse(item);
        } catch (e) {
          return item;
        }
      });
    } catch (err) {
      logger.error(`[RedisService LRANGE Error] Key: ${key}, Error: ${err.message}`);
      return null;
    }
  }

  /**
   * Distributed Lock (Cache Stampede Protection)
   */
  async acquireLock(lockKey, ttlMs = 5000) {
    if (!redisClient || !isRedisConnected()) return false;
    try {
      const result = await redisClient.set(`crm:v1:lock:${lockKey}`, 'LOCKED', 'PX', ttlMs, 'NX');
      return result === 'OK';
    } catch (err) {
      return false;
    }
  }

  /**
   * Release Lock
   */
  async releaseLock(lockKey) {
    if (!redisClient || !isRedisConnected()) return false;
    try {
      await redisClient.del(`crm:v1:lock:${lockKey}`);
      return true;
    } catch (err) {
      return false;
    }
  }

  /**
   * Delete keys matching pattern using non-blocking cursor SCAN (never blocking KEYS *)
   */
  async delPattern(pattern) {
    if (!redisClient || !isRedisConnected()) return false;
    try {
      let cursor = '0';
      do {
        const reply = await redisClient.scan(cursor, 'MATCH', pattern, 'COUNT', 200);
        const nextCursor = Array.isArray(reply) ? String(reply[0]) : '0';
        const keys = Array.isArray(reply) && Array.isArray(reply[1]) ? reply[1] : [];
        cursor = nextCursor;
        if (keys.length > 0) {
          await redisClient.del(...keys);
        }
      } while (cursor !== '0');
      return true;
    } catch (err) {
      logger.error(`[RedisService delPattern Error] Pattern: ${pattern}, Error: ${err.message}`);
      return false;
    }
  }
}

const instance = new RedisService();
for (const methodName of Object.getOwnPropertyNames(RedisService.prototype)) {
  if (methodName === 'constructor') continue;
  const orig = instance[methodName];
  if (typeof orig === 'function') {
    instance[methodName] = async function timedRedisMethod(...args) {
      const store = getPerfStore();
      if (!store) return orig.apply(this, args);
      const startNs = process.hrtime.bigint();
      try {
        return await orig.apply(this, args);
      } finally {
        recordRedisOp(Number(process.hrtime.bigint() - startNs) / 1_000_000, store);
      }
    };
  }
}

instance.getCacheStats = () => {
  const { hits, misses } = instance._cacheStats;
  const total = hits + misses;
  return {
    hits,
    misses,
    hitRate: total > 0 ? Number((hits / total).toFixed(4)) : 0
  };
};

instance.resetCacheStats = () => {
  instance._cacheStats = { hits: 0, misses: 0 };
};

module.exports = instance;
