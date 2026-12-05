const redisService = require('./redis.service');
const logger = require('../utils/logger');

// Global key TTL defaults (in seconds)
const TTL_USER = 86400;       // 24 hours
const TTL_SETTING = 43200;    // 12 hours
const TTL_CONTACT = 86400;    // 24 hours
const TTL_CHAT = 604800;      // 7 days
const TTL_MESSAGES = 259200;  // 3 days
const TTL_CAMPAIGNS = 300;     // 5 minutes
const TTL_LOGS_PREVIEW = 120;  // 2 minutes (Page 1 preview)

class CacheService {
  /**
   * Helper: Cache-Aside with Single-Flight Stampede Protection
   */
  async getOrSet(cacheKey, fetchDbFn, ttlSeconds = 300) {
    // 1. Try reading from Redis first
    const cachedData = await redisService.get(cacheKey);
    if (cachedData !== null) {
      return { data: cachedData, source: 'cache' };
    }

    // 2. Cache MISS: Acquire Lock to prevent stampede
    const lockKey = cacheKey;
    const acquired = await redisService.acquireLock(lockKey, 5000);

    if (!acquired) {
      // Another concurrent request is populating the cache, wait 100ms and check Redis again
      await new Promise(resolve => setTimeout(resolve, 100));
      const retryCache = await redisService.get(cacheKey);
      if (retryCache !== null) {
        return { data: retryCache, source: 'cache' };
      }
    }

    try {
      // 3. Query Database
      const freshData = await fetchDbFn();

      // 4. Cache fresh data if non-null
      if (freshData !== null && freshData !== undefined) {
        await redisService.set(cacheKey, freshData, ttlSeconds);
      }

      return { data: freshData, source: 'db' };
    } finally {
      if (acquired) {
        await redisService.releaseLock(lockKey);
      }
    }
  }

  // --- USER CACHE ---
  getUserKey(userId) {
    return `crm:v1:user:${userId}`;
  }

  async getUser(userId) {
    return await redisService.get(this.getUserKey(userId));
  }

  async setUser(userId, userData) {
    return await redisService.set(this.getUserKey(userId), userData, TTL_USER);
  }

  async invalidateUser(userId) {
    return await redisService.del(this.getUserKey(userId));
  }

  // --- SETTINGS CACHE ---
  getSettingKey(userId) {
    return `crm:v1:setting:${userId}`;
  }

  getWabaKey(phoneNumberId) {
    return `crm:v1:waba:${phoneNumberId}`;
  }

  getSettingByWabaKey(businessAccountId) {
    return `crm:v1:setting:waba:${businessAccountId}`;
  }

  async getSettingByUserId(userId) {
    return await redisService.get(this.getSettingKey(userId));
  }

  async getOrSetSetting(userId, SettingModel) {
    if (!userId) return null;
    const uid = String(userId);
    const { data } = await this.getOrSet(
      this.getSettingKey(uid),
      async () => {
        const q = SettingModel.findOne({ userId });
        return q && typeof q.lean === 'function' ? await q.lean() : await q;
      },
      TTL_SETTING
    );
    return data;
  }

  async getOrSetSettingByWabaId(wabaId, SettingModel) {
    if (!wabaId) return null;
    const { data } = await this.getOrSet(
      this.getSettingByWabaKey(wabaId),
      async () => {
        const q = SettingModel.findOne({ businessAccountId: wabaId });
        return q && typeof q.lean === 'function' ? await q.lean() : await q;
      },
      TTL_SETTING
    );
    return data;
  }

  async setSettingByUserId(userId, settingData) {
    const plainSetting = settingData && typeof settingData.toObject === 'function'
      ? settingData.toObject()
      : settingData;
    const tasks = [redisService.set(this.getSettingKey(userId), plainSetting, TTL_SETTING)];
    if (plainSetting && plainSetting.phoneNumberId) {
      tasks.push(redisService.set(this.getWabaKey(plainSetting.phoneNumberId), userId, TTL_SETTING));
    }
    if (plainSetting && plainSetting.businessAccountId) {
      tasks.push(redisService.set(this.getSettingByWabaKey(plainSetting.businessAccountId), plainSetting, TTL_SETTING));
    }
    await Promise.all(tasks);
    return true;
  }

  async invalidateSetting(userId, phoneNumberId = null, businessAccountId = null) {
    const keys = [this.getSettingKey(userId)];
    if (phoneNumberId) keys.push(this.getWabaKey(phoneNumberId));
    if (businessAccountId) keys.push(this.getSettingByWabaKey(businessAccountId));
    await redisService.del(keys);
  }

  async getUserIdByPhoneNumberId(phoneNumberId) {
    return await redisService.get(this.getWabaKey(phoneNumberId));
  }

  // --- CONTACT CACHE ---
  getContactKey(userId, phone) {
    return `crm:v1:contact:${userId}:${this.canonicalizeChatPhone(phone)}`;
  }

  async getContact(userId, phone) {
    return await redisService.get(this.getContactKey(userId, phone));
  }

  async setContact(userId, phone, contactData) {
    return await redisService.set(this.getContactKey(userId, phone), contactData, TTL_CONTACT);
  }

  async patchChatSummaryContact(userId, phone, contactDoc, oldPhone = null) {
    try {
      const userIdStr = String(userId);
      const canonNew = this.canonicalizeChatPhone(phone || contactDoc?.phone);
      if (!userIdStr || !canonNew || !contactDoc) return;

      const plainContact = typeof contactDoc.toObject === 'function' ? contactDoc.toObject() : contactDoc;
      await this.setContact(userIdStr, canonNew, plainContact);

      // If phone changed, remove old contact/chat keys cleanly
      const canonOld = oldPhone ? this.canonicalizeChatPhone(oldPhone) : '';
      let existing = await this.getChatSummary(userIdStr, canonNew);
      if (!existing && canonOld && canonOld !== canonNew) {
        existing = await this.getChatSummary(userIdStr, canonOld);
        if (existing) {
          await this.removeChat(userIdStr, canonOld);
        }
      }
      if (!existing) return;

      const updatedSummary = {
        ...existing,
        phone: plainContact.phone || existing.phone,
        _id: plainContact._id || existing._id,
        name: plainContact.name || existing.name,
        email: plainContact.email ?? existing.email ?? '',
        tags: Array.isArray(plainContact.tags) ? plainContact.tags : (existing.tags || []),
        notes: plainContact.notes ?? existing.notes ?? '',
        about: plainContact.about || existing.about || 'Hey there! I am using WhatsApp.',
        isSaved: true,
        isStarred: !!plainContact.isStarred,
        needsAction: !!plainContact.needsAction,
        assignedAgentId: plainContact.assignedAgentId || null,
        customAttributes: plainContact.customAttributes
          ? (plainContact.customAttributes instanceof Map
              ? Object.fromEntries(plainContact.customAttributes)
              : plainContact.customAttributes)
          : (existing.customAttributes || {})
      };

      const ts = new Date(updatedSummary.lastMessage?.createdAt || updatedSummary.lastActivity || Date.now()).getTime();
      await this.updateChatSummary(userIdStr, canonNew, updatedSummary, ts);
    } catch (err) {
      logger.warn(`[CacheService patchChatSummaryContact Warning] ${err.message}`);
    }
  }

  async markChatContactDeleted(userId, phone) {
    try {
      const userIdStr = String(userId);
      const canon = this.canonicalizeChatPhone(phone);
      if (!userIdStr || !canon) return;

      await redisService.del(this.getContactKey(userIdStr, canon));
      const existing = await this.getChatSummary(userIdStr, canon);
      if (!existing) return;

      const updatedSummary = {
        ...existing,
        _id: null,
        name: existing.phone || canon,
        email: '',
        tags: [],
        notes: '',
        isSaved: false,
        isStarred: false,
        needsAction: false,
        assignedAgentId: null,
        customAttributes: {}
      };
      const ts = new Date(updatedSummary.lastMessage?.createdAt || updatedSummary.lastActivity || Date.now()).getTime();
      await this.updateChatSummary(userIdStr, canon, updatedSummary, ts);
    } catch (err) {
      logger.warn(`[CacheService markChatContactDeleted Warning] ${err.message}`);
    }
  }

  async invalidateContact(userId, phone) {
    const contactKey = this.getContactKey(userId, phone);
    const summaryKey = this.getChatSummaryKey(userId, phone);
    return await redisService.del([contactKey, summaryKey]);
  }

  // --- CHAT LIST & SUMMARY CACHE ---
  canonicalizeChatPhone(phone) {
    const str = String(phone || '').trim();
    if (!str) return '';
    if (/^\+?[\d\s\-().]+$/.test(str)) {
      return str.replace(/\D/g, '') || str;
    }
    return str;
  }

  getChatListKey(userId) {
    return `crm:v1:user:${userId}:chats`;
  }

  getChatsWarmedKey(userId) {
    return `crm:v1:user:${userId}:chats_warmed`;
  }

  getChatSummaryKey(userId, phone) {
    return `crm:v1:chat:${userId}:${this.canonicalizeChatPhone(phone)}`;
  }

  getUnreadKey(userId, phone) {
    return `crm:v1:unread:${userId}:${this.canonicalizeChatPhone(phone)}`;
  }

  async getChatsWarmedInfo(userId) {
    return await redisService.get(this.getChatsWarmedKey(userId));
  }

  async markChatsWarmed(userId, totalCount) {
    return await redisService.set(
      this.getChatsWarmedKey(userId),
      { warmedAt: Date.now(), totalCount },
      TTL_CHAT
    );
  }

  async clearChatsWarmed(userId) {
    return await redisService.del(this.getChatsWarmedKey(userId));
  }

  /**
   * Convenience helper to update Redis chat summary & ZSET score from a saved Message & optional Contact
   */
  async syncMessageToChatCache({ userId, phone, contact = null, message, unreadCount = null }) {
    try {
      const userIdStr = String(userId);
      const canonicalPhone = this.canonicalizeChatPhone(phone || message?.contactPhone);
      if (!userIdStr || !canonicalPhone || !message) return;

      const existing = await this.getChatSummary(userIdStr, canonicalPhone);
      const resolvedPhone = contact?.phone || existing?.phone || canonicalPhone;
      const msgTime = new Date(message.createdAt || Date.now()).getTime();

      const summary = {
        phone: resolvedPhone,
        _id: contact?._id || existing?._id || undefined,
        name: contact?.name || existing?.name || resolvedPhone,
        email: contact?.email ?? existing?.email ?? '',
        tags: contact?.tags || existing?.tags || [],
        notes: contact?.notes ?? existing?.notes ?? '',
        about: contact?.about || existing?.about || 'Hey there! I am using WhatsApp.',
        lastActivity: message.createdAt || new Date(),
        isSaved: Boolean(contact || existing?.isSaved),
        isStarred: contact ? !!contact.isStarred : !!existing?.isStarred,
        needsAction: contact ? !!contact.needsAction : !!existing?.needsAction,
        assignedAgentId: contact ? (contact.assignedAgentId || null) : (existing?.assignedAgentId || null),
        customAttributes: contact?.customAttributes
          ? (contact.customAttributes instanceof Map ? Object.fromEntries(contact.customAttributes) : contact.customAttributes)
          : (existing?.customAttributes || {}),
        unreadCount: typeof unreadCount === 'number' ? unreadCount : (existing?.unreadCount || 0),
        lastMessage: {
          _id: message._id,
          metaMessageId: message.metaMessageId,
          content: message.content,
          direction: message.direction,
          createdAt: message.createdAt || new Date(),
          type: message.type,
          status: message.status
        }
      };

      await this.updateChatSummary(userIdStr, canonicalPhone, summary, msgTime);
    } catch (err) {
      logger.warn(`[CacheService syncMessageToChatCache Warning] ${err.message}`);
    }
  }

  /**
   * Add or update chat in Redis Sorted Set & Summary Hash
   */
  async updateChatSummary(userId, phone, chatSummary, timestamp = Date.now()) {
    const canonicalPhone = this.canonicalizeChatPhone(phone);
    if (!canonicalPhone) return;

    const chatListKey = this.getChatListKey(userId);
    const summaryKey = this.getChatSummaryKey(userId, canonicalPhone);

    // Ensure duplicate raw phone formatting isn't left in ZSET
    if (phone && String(phone) !== canonicalPhone) {
      await redisService.zrem(chatListKey, String(phone)).catch(() => {});
    }

    // 1. Add canonical phone number to ZSET with timestamp score
    await redisService.zadd(chatListKey, timestamp, canonicalPhone);
    await redisService.expire(chatListKey, TTL_CHAT);

    // 2. Store chat summary in Redis JSON String
    await redisService.set(summaryKey, chatSummary, TTL_CHAT);
  }

  /**
   * Batch warm all chat summaries & ZSET order into Redis in chunks
   */
  async warmAllChats(userId, chats) {
    if (!Array.isArray(chats)) return;
    const chatListKey = this.getChatListKey(userId);

    // Clear stale ZSET before writing authoritative full index so deleted/duplicate entries are removed
    await redisService.del(chatListKey);

    const CHUNK_SIZE = 250;
    for (let i = 0; i < chats.length; i += CHUNK_SIZE) {
      const chunk = chats.slice(i, i + CHUNK_SIZE);
      await redisService.execPipeline((pipeline) => {
        for (const chat of chunk) {
          const canonicalPhone = this.canonicalizeChatPhone(chat.phone);
          if (!canonicalPhone) continue;
          const ts = new Date(chat.lastMessage?.createdAt || chat.lastActivity || 0).getTime() || Date.now();
          pipeline.zadd(chatListKey, ts, canonicalPhone);
          pipeline.set(this.getChatSummaryKey(userId, canonicalPhone), JSON.stringify(chat), 'EX', TTL_CHAT);
          if (typeof chat.unreadCount === 'number') {
            pipeline.set(this.getUnreadKey(userId, canonicalPhone), String(chat.unreadCount), 'EX', TTL_CHAT);
          }
        }
        pipeline.expire(chatListKey, TTL_CHAT);
      });
    }

    await this.markChatsWarmed(userId, chats.length);
  }

  /**
   * Batch get cached chat summaries & unread counts
   */
  async getChatSummariesAndUnreadsBatch(userId, phones) {
    if (!Array.isArray(phones) || phones.length === 0) return { summaries: [], unreads: [] };
    const summaryKeys = phones.map(p => this.getChatSummaryKey(userId, p));
    const unreadKeys = phones.map(p => this.getUnreadKey(userId, p));
    const [summaries, unreads] = await Promise.all([
      redisService.mget(summaryKeys),
      redisService.mget(unreadKeys)
    ]);
    return { summaries: summaries || [], unreads: unreads || [] };
  }

  /**
   * Get cached chat summary
   */
  async getChatSummary(userId, phone) {
    const canonical = this.canonicalizeChatPhone(phone);
    let val = await redisService.get(this.getChatSummaryKey(userId, canonical));
    if (!val && phone && String(phone) !== canonical) {
      val = await redisService.get(`crm:v1:chat:${userId}:${phone}`);
    }
    return val;
  }

  /**
   * Get unread count for a contact
   */
  async getUnreadCount(userId, phone) {
    const val = await redisService.get(this.getUnreadKey(userId, phone));
    return val ? parseInt(val, 10) : 0;
  }

  async incrementUnreadCount(userId, phone, syncFallbackFn = null) {
    const key = this.getUnreadKey(userId, phone);
    if (typeof syncFallbackFn === 'function') {
      const existing = await redisService.get(key);
      if (existing === null || existing === undefined) {
        const dbUnread = Number(await syncFallbackFn()) || 1;
        await redisService.set(key, dbUnread, TTL_CHAT);
        return dbUnread;
      }
    }
    const val = await redisService.incrby(key, 1);
    await redisService.expire(key, TTL_CHAT);
    return val;
  }

  async resetUnreadCount(userId, phone) {
    const canon = this.canonicalizeChatPhone(phone);
    await redisService.set(this.getUnreadKey(userId, canon), 0, TTL_CHAT);
    const existing = await this.getChatSummary(userId, canon);
    if (existing && existing.unreadCount !== 0) {
      existing.unreadCount = 0;
      const ts = new Date(existing.lastMessage?.createdAt || existing.lastActivity || Date.now()).getTime();
      await this.updateChatSummary(userId, canon, existing, ts);
    }
    return true;
  }

  /**
   * Remove chat from Redis
   */
  async removeChat(userId, phone) {
    const canonical = this.canonicalizeChatPhone(phone);
    const chatListKey = this.getChatListKey(userId);
    const summaryKey = this.getChatSummaryKey(userId, canonical);
    const unreadKey = this.getUnreadKey(userId, canonical);
    const messagesKey = this.getMessagesKey(userId, canonical);

    await redisService.zrem(chatListKey, canonical);
    if (phone && String(phone) !== canonical) {
      await redisService.zrem(chatListKey, String(phone));
    }
    await redisService.del([summaryKey, unreadKey, messagesKey]);
  }

  // --- RECENT MESSAGES CACHE ---
  getMessagesKey(userId, phone) {
    return `crm:v1:messages:${userId}:${phone}`;
  }

  async pushRecentMessage(userId, phone, messageDoc) {
    const key = this.getMessagesKey(userId, phone);
    await redisService.rpush(key, messageDoc, 100);
    await redisService.expire(key, TTL_MESSAGES);
  }

  async pushRecentMessagesBatch(userId, phone, messageDocs) {
    if (!Array.isArray(messageDocs) || messageDocs.length === 0) return false;
    const key = this.getMessagesKey(userId, phone);
    return await redisService.rpushBatch(key, messageDocs, 100, TTL_MESSAGES);
  }

  async getRecentMessages(userId, phone) {
    return await redisService.lrange(this.getMessagesKey(userId, phone), 0, -1);
  }

  async invalidateRecentMessages(userId, phone) {
    return await redisService.del(this.getMessagesKey(userId, phone));
  }

  // --- CAMPAIGNS & CAMPAIGN LOGS CACHE ---
  getCampaignListKey(userId, page = 1, limit = 10, raw = false) {
    return `crm:v1:campaigns:list:${userId}:p${page}:l${limit}:r${raw}`;
  }

  getCampaignKey(userId, campaignId) {
    return `crm:v1:campaign:${userId}:${campaignId}`;
  }

  getCampaignLogsKey(campaignId, status = '', page = 1, limit = 30) {
    const cleanStatus = (status || 'ALL').toUpperCase();
    return `crm:v1:campaign:logs:${campaignId}:${cleanStatus}:p${page}:l${limit}`;
  }

  async getCampaignsList(userId, page, limit, raw) {
    return await redisService.get(this.getCampaignListKey(userId, page, limit, raw));
  }

  async setCampaignsList(userId, page, limit, raw, data, ttlSeconds = TTL_CAMPAIGNS) {
    return await redisService.set(this.getCampaignListKey(userId, page, limit, raw), data, ttlSeconds);
  }

  async getCampaign(userId, campaignId) {
    return await redisService.get(this.getCampaignKey(userId, campaignId));
  }

  async setCampaign(userId, campaignId, data, ttlSeconds = TTL_CAMPAIGNS) {
    return await redisService.set(this.getCampaignKey(userId, campaignId), data, ttlSeconds);
  }

  async getCampaignLogs(campaignId, status, page, limit) {
    return await redisService.get(this.getCampaignLogsKey(campaignId, status, page, limit));
  }

  async setCampaignLogs(campaignId, status, page, limit, data, ttlSeconds = TTL_LOGS_PREVIEW) {
    return await redisService.set(this.getCampaignLogsKey(campaignId, status, page, limit), data, ttlSeconds);
  }

  async invalidateCampaigns(userId, campaignId = null) {
    try {
      const promises = [];
      if (userId) {
        promises.push(redisService.delPattern(`crm:v1:campaigns:list:${userId}:*`));
      }
      if (campaignId) {
        if (userId) {
          promises.push(redisService.del(this.getCampaignKey(userId, campaignId)));
        } else {
          promises.push(redisService.delPattern(`crm:v1:campaign:*:${campaignId}`));
        }
        promises.push(redisService.delPattern(`crm:v1:campaign:logs:${campaignId}:*`));
      }
      await Promise.all(promises);
      return true;
    } catch (err) {
      logger.error(`[CacheService invalidateCampaigns Error] ${err.message}`);
      return false;
    }
  }

  async del(keys) {
    return await redisService.del(keys);
  }
}

module.exports = new CacheService();
