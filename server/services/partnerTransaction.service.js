const crypto = require('crypto');
const redisService = require('./redis.service');
const logger = require('../utils/logger');

// Fallback in-memory map if Redis is unavailable
const memoryStore = new Map();

class PartnerTransactionService {
  constructor() {
    // Periodically clean memoryStore expired entries
    setInterval(() => {
      const now = Date.now();
      for (const [key, item] of memoryStore.entries()) {
        if (item.expiresAt && item.expiresAt < now) {
          memoryStore.delete(key);
        }
      }
    }, 60000);
  }

  /**
   * Save Idempotency Cache
   * @param {string} partnerId
   * @param {string} idempotencyKey
   * @param {Object} responseData
   * @param {number} ttlSeconds
   */
  async setIdempotency(partnerId, idempotencyKey, responseData, ttlSeconds = 86400) {
    const key = `crm:v1:partner:idempotency:${partnerId}:${idempotencyKey}`;
    const success = await redisService.set(key, responseData, ttlSeconds);
    if (!success) {
      memoryStore.set(key, {
        value: responseData,
        expiresAt: Date.now() + (ttlSeconds * 1000)
      });
    }
  }

  /**
   * Get Idempotency Cache
   * @param {string} partnerId
   * @param {string} idempotencyKey
   */
  async getIdempotency(partnerId, idempotencyKey) {
    const key = `crm:v1:partner:idempotency:${partnerId}:${idempotencyKey}`;
    const data = await redisService.get(key);
    if (data) return data;

    const memItem = memoryStore.get(key);
    if (memItem && memItem.expiresAt > Date.now()) {
      return memItem.value;
    }
    return null;
  }

  /**
   * Create short-lived launch transaction
   * @param {Object} txData
   * @param {number} ttlSeconds (default 15 minutes)
   */
  async createLaunchTransaction(txData, ttlSeconds = 900) {
    const txId = 'tx_' + crypto.randomBytes(32).toString('hex');
    const key = `crm:v1:partner:tx:${txId}`;
    
    const payload = {
      txId,
      ...txData,
      status: 'PENDING',
      createdAt: new Date().toISOString()
    };

    const success = await redisService.set(key, payload, ttlSeconds);
    if (!success) {
      memoryStore.set(key, {
        value: payload,
        expiresAt: Date.now() + (ttlSeconds * 1000)
      });
    }

    return { txId, payload };
  }

  /**
   * Get launch transaction
   * @param {string} txId
   */
  async getLaunchTransaction(txId) {
    const key = `crm:v1:partner:tx:${txId}`;
    const data = await redisService.get(key);
    if (data) return data;

    const memItem = memoryStore.get(key);
    if (memItem && memItem.expiresAt > Date.now()) {
      return memItem.value;
    }
    return null;
  }

  /**
   * Invalidate / Consume launch transaction (one-time use enforcement)
   * @param {string} txId
   */
  async consumeLaunchTransaction(txId) {
    const key = `crm:v1:partner:tx:${txId}`;
    await redisService.del(key);
    memoryStore.delete(key);
  }
}

module.exports = new PartnerTransactionService();
