const axios = require('axios');
const { Setting, Message } = require('../models');
const logger = require('../utils/logger');
const cacheService = require('./cache.service');

/**
 * Maps Meta Graph API messaging_limit_tier string to a numeric daily message limit.
 * Supports TIER_50, TIER_250, TIER_1K, TIER_2K, TIER_10K, TIER_100K, TIER_UNLIMITED
 */
function parseTierToNumericLimit(tier) {
  if (!tier) return 2000;
  
  const upper = String(tier).toUpperCase().trim();
  
  if (upper.includes('250')) return 250;
  if (upper.includes('50')) return 50;
  if (upper.includes('1K') || upper.includes('1000')) return 1000;
  if (upper.includes('2K') || upper.includes('2000')) return 2000;
  if (upper.includes('10K') || upper.includes('10000')) return 10000;
  if (upper.includes('100K') || upper.includes('100000')) return 100000;
  if (upper.includes('UNLIMITED')) return 9999999;
  
  // Try regex match for custom numeric tier strings like TIER_500 or 500
  const match = upper.match(/(\d+)/);
  if (match) {
    const num = parseInt(match[1], 10);
    if (!isNaN(num) && num > 0) return num;
  }
  
  return 2000; // Default safety fallback
}

/**
 * Fetches real-time Meta Business Account messaging limit tier directly from Meta Graph API
 * and updates the Setting document in MongoDB.
 */
async function syncMetaLimitTier(userId) {
  try {
    const setting = await Setting.findOne({ userId });
    if (!setting || !setting.phoneNumberId || !setting.accessToken) {
      return null;
    }

    // Bypass Meta API call for test/mock tokens
    if (setting.accessToken.startsWith('test_') || setting.accessToken.startsWith('mock_')) {
      logger.info(`[META_LIMIT] Mock token detected for user ${userId}. Using cached/default limit.`);
      return setting;
    }

    let rawTier = null;
    let qualityRating = null;

    // 1. Try querying Phone Number ID for all possible Meta limit field names
    try {
      const phoneUrl = `https://graph.facebook.com/v25.0/${setting.phoneNumberId}?fields=whatsapp_business_manager_messaging_limit,messaging_limit_tier,messaging_limit,quality_rating`;
      const phoneRes = await axios.get(phoneUrl, {
        headers: { Authorization: `Bearer ${setting.accessToken}` },
        timeout: 10000
      });
      if (phoneRes.data) {
        rawTier = phoneRes.data.whatsapp_business_manager_messaging_limit
          || phoneRes.data.messaging_limit_tier
          || phoneRes.data.messaging_limit;
        qualityRating = phoneRes.data.quality_rating;
      }
    } catch (phoneErr) {
      logger.warn(`[META_LIMIT] Phone level limit fetch error: ${phoneErr.message}`);
    }

    // 2. Fallback to Business Account ID (WABA) if phone level field was not returned
    if (!rawTier && setting.businessAccountId) {
      try {
        const wabaUrl = `https://graph.facebook.com/v25.0/${setting.businessAccountId}?fields=whatsapp_business_manager_messaging_limit`;
        const wabaRes = await axios.get(wabaUrl, {
          headers: { Authorization: `Bearer ${setting.accessToken}` },
          timeout: 10000
        });
        if (wabaRes.data?.whatsapp_business_manager_messaging_limit) {
          rawTier = wabaRes.data.whatsapp_business_manager_messaging_limit;
        }
      } catch (wabaErr) {
        logger.warn(`[META_LIMIT] WABA level limit fetch error: ${wabaErr.message}`);
      }
    }

    if (rawTier) {
      const numericLimit = parseTierToNumericLimit(rawTier);
      setting.messagingLimitTier = rawTier;
      setting.dailyLimit = numericLimit;
      if (qualityRating) setting.qualityRating = qualityRating;
      setting.lastMetaSyncAt = new Date();

      await setting.save();
      cacheService.setSettingByUserId(userId, setting).catch(() => {});
      logger.info(`[META_LIMIT] Synced Meta Limit for user ${userId}: ${rawTier} (${numericLimit} msgs/day)`);
    }

    return setting;
  } catch (error) {
    logger.error(`[META_LIMIT] Failed to sync Meta Limit for user ${userId}:`, error.message);
    return await Setting.findOne({ userId });
  }
}

/**
 * Calculates current 24-hour message limit usage statistics.
 */
async function getDailyMessageUsage(userId, preloadedSetting = null) {
  try {
    let setting = preloadedSetting || await cacheService.getOrSetSetting(userId, Setting);
    
    // Auto-sync if last sync was > 1 hour ago or missing
    const ONE_HOUR = 60 * 60 * 1000;
    if (!setting?.lastMetaSyncAt || (Date.now() - new Date(setting.lastMetaSyncAt).getTime() > ONE_HOUR)) {
      const synced = await syncMetaLimitTier(userId);
      if (synced) setting = synced;
    }

    const dailyLimit = setting?.dailyLimit || 1000;
    const messagingLimitTier = setting?.messagingLimitTier || 'TIER_1K';
    const qualityRating = setting?.qualityRating || 'UNKNOWN';

    // Start of today (midnight)
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    // Count outgoing messages sent today
    const sentToday = await Message.countDocuments({
      userId,
      direction: 'OUTGOING',
      createdAt: { $gte: startOfDay }
    });

    const remainingLimit = Math.max(0, dailyLimit - sentToday);
    const isExhausted = sentToday >= dailyLimit;
    const usagePercentage = Math.min(100, Math.round((sentToday / dailyLimit) * 100));

    return {
      sentToday,
      dailyLimit,
      remainingLimit,
      isExhausted,
      usagePercentage,
      messagingLimitTier,
      qualityRating,
      lastMetaSyncAt: setting?.lastMetaSyncAt || null
    };
  } catch (error) {
    logger.error(`[META_LIMIT] Error getting daily usage for user ${userId}:`, error);
    return {
      sentToday: 0,
      dailyLimit: 1000,
      remainingLimit: 1000,
      isExhausted: false,
      usagePercentage: 0,
      messagingLimitTier: 'TIER_1K',
      qualityRating: 'UNKNOWN',
      lastMetaSyncAt: null
    };
  }
}

module.exports = {
  parseTierToNumericLimit,
  syncMetaLimitTier,
  getDailyMessageUsage
};
