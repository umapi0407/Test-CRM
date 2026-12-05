const { redisClient, isRedisConnected } = require('../config/redis');
const config = require('../config/rateLimit.config');
const logger = require('../utils/logger');

// Single-RTT Redis Lua script: checks blockKey, runs Token Bucket, and applies progressive temporary block atomically
const TOKEN_BUCKET_LUA = `
local blockTtl = redis.call('TTL', KEYS[2])
if blockTtl and blockTtl > 0 then
    return { -1, 0, blockTtl, 0 }
end

local bucket = redis.call('HMGET', KEYS[1], 'tokens', 'lastRefilledAt')
local capacity = tonumber(ARGV[1])
local refillRatePerMs = tonumber(ARGV[2])
local now = tonumber(ARGV[3])
local requested = tonumber(ARGV[4])
local violationDecaySec = tonumber(ARGV[5])

local tokens = capacity
local lastRefilledAt = now

if bucket[1] and bucket[2] then
    tokens = tonumber(bucket[1])
    lastRefilledAt = tonumber(bucket[2])

    local elapsed = math.max(0, now - lastRefilledAt)
    tokens = math.min(capacity, tokens + (elapsed * refillRatePerMs))
end

if tokens >= requested then
    tokens = tokens - requested
    redis.call('HMSET', KEYS[1], 'tokens', tokens, 'lastRefilledAt', now)
    local expireSeconds = math.max(600, math.ceil(capacity / (refillRatePerMs * 1000) * 2))
    redis.call('EXPIRE', KEYS[1], expireSeconds)
    return { 1, math.floor(tokens), 0, 0 }
end

redis.call('HMSET', KEYS[1], 'tokens', tokens, 'lastRefilledAt', now)
local expireSeconds = math.max(600, math.ceil(capacity / (refillRatePerMs * 1000) * 2))
redis.call('EXPIRE', KEYS[1], expireSeconds)

local violationCount = redis.call('INCR', KEYS[3])
redis.call('EXPIRE', KEYS[3], violationDecaySec)

local durCount = #ARGV - 5
local idx = math.min(violationCount, durCount)
local blockDurationSec = tonumber(ARGV[5 + idx]) or 60
redis.call('SET', KEYS[2], 'blocked', 'EX', blockDurationSec)

return { 0, 0, blockDurationSec, violationCount }
`;

class RateLimiterService {
  constructor() {
    this.luaSha = null;
  }

  /**
   * Evaluates rate limit for a key against a specific tier policy
   * @param {string} rawKey Target identifier (userId, IP, or email/phone)
   * @param {string} tier Tier name from config (general, login, register, strict, etc.)
   * @returns {Promise<{ allowed: boolean, remaining: number, retryAfterSeconds: number, limit: number, isBlocked: boolean }>}
   */
  async consume(rawKey, tierName = 'general') {
    const tierConfig = config.tiers[tierName] || config.tiers.general;
    const keyPrefix = config.redisPrefixes[tierConfig.keyType] || config.redisPrefixes.user;
    
    const targetKey = `${keyPrefix}${rawKey}`;
    const blockKey = `${config.redisPrefixes.block}${rawKey}`;
    const violationKey = `${config.redisPrefixes.violations}${rawKey}`;

    // Fail-open if Redis is unavailable
    if (!redisClient || !isRedisConnected()) {
      logger.warn(`[RATE LIMITER] Redis disconnected. Failing open for key: ${rawKey}`);
      return {
        allowed: true,
        remaining: tierConfig.capacity,
        retryAfterSeconds: 0,
        limit: tierConfig.capacity,
        isBlocked: false,
        fallback: true
      };
    }

    try {
      // Single atomic Redis EVAL: checks blockKey TTL, updates Token Bucket, and sets progressive block if depleted
      const capacity = tierConfig.capacity;
      const refillRatePerMs = tierConfig.refillPerMinute / 60000;
      const now = Date.now();
      const requested = 1;
      const durations = Array.isArray(config.progressiveBlockDurations) && config.progressiveBlockDurations.length > 0
        ? config.progressiveBlockDurations
        : [60];

      const result = await redisClient.eval(
        TOKEN_BUCKET_LUA,
        3,
        targetKey,
        blockKey,
        violationKey,
        capacity,
        refillRatePerMs,
        now,
        requested,
        config.violationsDecaySeconds,
        ...durations
      );

      const status = Number(result[0]);
      if (status === -1) {
        const blockTtl = Math.max(1, Number(result[2]) || 60);
        logger.warn(`[RATE LIMITER] Request blocked for key "${rawKey}". Block TTL: ${blockTtl}s`);
        return {
          allowed: false,
          remaining: 0,
          retryAfterSeconds: blockTtl,
          limit: capacity,
          isBlocked: true
        };
      }

      if (status === 0) {
        const blockDurationSec = Math.max(1, Number(result[2]) || 60);
        const violationCount = Number(result[3]) || 1;
        logger.warn(
          `[RATE LIMITER BLOCK CREATED] Key "${rawKey}" exceeded limit. Violation #${violationCount}. Blocked for ${blockDurationSec}s.`
        );
        return {
          allowed: false,
          remaining: 0,
          retryAfterSeconds: blockDurationSec,
          limit: capacity,
          isBlocked: true,
          violationCount
        };
      }

      const remainingTokens = Math.max(0, Number(result[1]) || 0);
      return {
        allowed: true,
        remaining: remainingTokens,
        retryAfterSeconds: 0,
        limit: capacity,
        isBlocked: false
      };
    } catch (err) {
      logger.error(`[RATE LIMITER EXCEPTION] ${err.message}. Failing open for safety.`);
      return {
        allowed: true,
        remaining: tierConfig.capacity,
        retryAfterSeconds: 0,
        limit: tierConfig.capacity,
        isBlocked: false,
        fallback: true
      };
    }
  }

  /**
   * Helper to normalize login identifiers (email or phone) before key generation
   */
  normalizeIdentifier(identifier) {
    if (!identifier || typeof identifier !== 'string') return 'anonymous';
    return identifier.trim().toLowerCase().replace(/\s+/g, '');
  }

  /**
   * Helper to extract client IP accurately across proxies / reverse proxies
   */
  extractClientIp(req) {
    const xForwardedFor = req.headers['x-forwarded-for'];
    if (xForwardedFor) {
      const ips = xForwardedFor.split(',').map(ip => ip.trim());
      if (ips.length > 0 && ips[0]) return ips[0];
    }
    return req.ip || req.connection?.remoteAddress || '127.0.0.1';
  }
}

module.exports = new RateLimiterService();
