const Redis = require('ioredis');
const logger = require('../utils/logger');

let redisClient = null;
let isRedisConnected = false;

const redisUrl = process.env.REDIS_URL || process.env.REDIS_URI;
const redisHost = process.env.REDIS_HOST || '127.0.0.1';
const redisPort = parseInt(process.env.REDIS_PORT || '6379', 10);
const redisPassword = process.env.REDIS_PASSWORD || undefined;

const redisOptions = {
  maxRetriesPerRequest: 3,
  enableOfflineQueue: true,
  connectTimeout: 5000,
  retryStrategy(times) {
    const delay = Math.min(times * 100, 3000);
    logger.warn(`[REDIS] Retrying connection attempt #${times} in ${delay}ms...`);
    return delay;
  }
};

if (redisPassword) {
  redisOptions.password = redisPassword;
}

try {
  if (redisUrl) {
    redisClient = new Redis(redisUrl, redisOptions);
  } else {
    redisClient = new Redis({
      host: redisHost,
      port: redisPort,
      ...redisOptions
    });
  }

  redisClient.on('connect', () => {
    isRedisConnected = true;
    logger.info('[REDIS] Connected to Redis successfully');
  });

  redisClient.on('ready', () => {
    isRedisConnected = true;
    logger.info('[REDIS] Redis client ready for commands');
  });

  redisClient.on('error', (err) => {
    isRedisConnected = false;
    logger.error(`[REDIS Error] Redis connection error: ${err.message}`);
  });

  redisClient.on('close', () => {
    isRedisConnected = false;
    logger.warn('[REDIS] Redis connection closed');
  });

  redisClient.on('reconnecting', () => {
    logger.info('[REDIS] Reconnecting to Redis...');
  });
} catch (err) {
  logger.error(`[REDIS Exception] Failed to initialize Redis client: ${err.message}`);
  redisClient = null;
  isRedisConnected = false;
}

const checkRedisHealth = async () => {
  if (!redisClient || !isRedisConnected) {
    return { status: 'down', message: 'Redis client disconnected' };
  }
  try {
    const pingRes = await redisClient.ping();
    return { status: pingRes === 'PONG' ? 'up' : 'degraded', response: pingRes };
  } catch (err) {
    return { status: 'down', error: err.message };
  }
};

module.exports = {
  redisClient,
  isRedisConnected: () => isRedisConnected,
  checkRedisHealth
};
