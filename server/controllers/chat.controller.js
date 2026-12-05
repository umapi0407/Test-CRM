const mongoose = require('mongoose');
const axios = require('axios');
const { Message, Contact, Setting } = require('../models');
const { normalizePhone } = require('../utils/phoneNormalizer');
const cacheService = require('../services/cache.service');
const redisService = require('../services/redis.service');
const logger = require('../utils/logger');

/**
 * Filter chats according to agent permissions & query params
 */
function filterChatsByAgentPermissions(chats, req) {
  return chats.filter(chat => {
    if (req.role === 'agent') {
      const queryAgentId = req.query.assignedAgentId;
      if (queryAgentId !== undefined) {
        if (queryAgentId === 'null') {
          const assignedIdStr = chat.assignedAgentId ? chat.assignedAgentId.toString() : null;
          if (assignedIdStr !== null) return false;
        } else if (queryAgentId === req.agentId.toString()) {
          const assignedIdStr = chat.assignedAgentId ? chat.assignedAgentId.toString() : null;
          if (assignedIdStr !== req.agentId.toString()) return false;
        } else {
          return false;
        }
      }
    } else if (req.query.assignedAgentId !== undefined) {
      const targetAgent = req.query.assignedAgentId === 'null' ? null : req.query.assignedAgentId;
      const assignedIdStr = chat.assignedAgentId ? chat.assignedAgentId.toString() : null;
      if (assignedIdStr !== targetAgent) {
        return false;
      }
    }
    return true;
  });
}

class ChatController {
  constructor() {
    this.getChats = this.getChats.bind(this);
    this.clearChat = this.clearChat.bind(this);
  }

  /**
   * Build chat objects from aggregated latest messages, contacts, and unread counts
   */
  async _hydrateChatsFromMessages(userIdObj, userIdStr, reqUserId, lastMessages) {
    if (!lastMessages || lastMessages.length === 0) return [];

    // Deduplicate by canonical phone, keeping the newest message per contact
    const canonicalMap = new Map();
    const rawPhonesSet = new Set();
    for (const msg of lastMessages) {
      if (!msg || !msg._id) continue;
      rawPhonesSet.add(msg._id);
      const canon = cacheService.canonicalizeChatPhone(msg._id);
      if (!canon) continue;
      rawPhonesSet.add(canon);
      if (/^\d+$/.test(canon)) rawPhonesSet.add(`+${canon}`);

      const existing = canonicalMap.get(canon);
      if (!existing || new Date(msg.createdAt).getTime() > new Date(existing.createdAt).getTime()) {
        canonicalMap.set(canon, { ...msg, _canonicalPhone: canon });
      }
    }

    const dedupedMessages = Array.from(canonicalMap.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    const allContactPhones = Array.from(rawPhonesSet);

    const [unreadCounts, contacts] = await Promise.all([
      allContactPhones.length > 0 ? Message.aggregate([
        {
          $match: {
            userId: { $in: [userIdObj, userIdStr] },
            contactPhone: { $in: allContactPhones },
            direction: 'INCOMING',
            status: 'DELIVERED'
          }
        },
        {
          $group: {
            _id: '$contactPhone',
            count: { $sum: 1 }
          }
        }
      ]).allowDiskUse(true) : [],
      allContactPhones.length > 0 ? Contact.find({
        userId: reqUserId,
        phone: { $in: allContactPhones }
      }).select('phone name email tags notes about lastActivity isStarred needsAction assignedAgentId customAttributes').lean() : []
    ]);

    const unreadMap = {};
    unreadCounts.forEach(item => {
      const canon = cacheService.canonicalizeChatPhone(item._id);
      unreadMap[canon] = (unreadMap[canon] || 0) + item.count;
    });

    const contactMap = {};
    contacts.forEach(contact => {
      const canon = cacheService.canonicalizeChatPhone(contact.phone);
      if (canon && !contactMap[canon]) {
        contactMap[canon] = contact;
      }
      if (contact.phone) {
        contactMap[contact.phone] = contact;
      }
    });

    return dedupedMessages.map(msg => {
      const canon = msg._canonicalPhone;
      const contact = contactMap[canon] || contactMap[msg._id];
      const unreadCount = unreadMap[canon] || 0;
      const resolvedPhone = contact?.phone || canon || msg._id;

      return {
        phone: resolvedPhone,
        _id: contact ? contact._id : undefined,
        name: contact ? contact.name : resolvedPhone,
        email: contact?.email || '',
        tags: contact?.tags || [],
        notes: contact?.notes || '',
        about: contact?.about || 'Hey there! I am using WhatsApp.',
        lastActivity: msg.createdAt || contact?.lastActivity,
        isSaved: !!contact,
        isStarred: contact ? !!contact.isStarred : false,
        needsAction: contact ? !!contact.needsAction : false,
        assignedAgentId: contact ? contact.assignedAgentId : null,
        customAttributes: contact?.customAttributes || {},
        unreadCount,
        lastMessage: {
          _id: msg.messageId,
          metaMessageId: msg.metaMessageId,
          content: msg.content,
          direction: msg.direction,
          createdAt: msg.createdAt,
          type: msg.type,
          status: msg.status
        }
      };
    });
  }

  /**
   * Get contacts with active conversations (chats)
   * GET /api/chats
   */
  async getChats(req, res) {
    try {
      const userIdStr = req.user._id.toString();
      const userIdObj = new mongoose.Types.ObjectId(req.user._id);
      const page = Math.max(1, parseInt(req.query.page, 10) || 1);
      const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 20));
      const skip = (page - 1) * limit;

      // Resolve businessPhone from cache (1 hour TTL) to avoid hitting Setting + Meta on every poll
      let businessPhone = '15556549046';
      try {
        const bpRes = await cacheService.getOrSet(
          `crm:v1:userBusinessPhone:${userIdStr}`,
          async () => {
            const setting = await cacheService.getOrSetSetting(req.user._id, Setting);
            if (setting && setting.phoneNumberId && setting.accessToken) {
              try {
                const metaRes = await axios.get(
                  `https://graph.facebook.com/v25.0/${setting.phoneNumberId}?fields=display_phone_number`,
                  { headers: { Authorization: `Bearer ${setting.accessToken}` }, timeout: 5000 }
                );
                return normalizePhone(metaRes.data?.display_phone_number || '') || '15556549046';
              } catch (e) {
                return '15556549046';
              }
            }
            return '15556549046';
          },
          3600
        );
        if (bpRes && (bpRes.data || typeof bpRes === 'string')) {
          businessPhone = bpRes.data || bpRes;
        }
      } catch (e) {
        businessPhone = '15556549046';
      }

      const purgedPhones = Array.from(new Set(['15556549046', '+15556549046', businessPhone, businessPhone ? `+${businessPhone}` : ''].filter(Boolean)));

      // Purge residual business-number records at most once every 10 minutes per user (not on every poll)
      const purgeThrottleKey = `crm:v1:userPurgedBP:${userIdStr}`;
      const recentlyPurged = await redisService.get(purgeThrottleKey);
      if (!recentlyPurged) {
        redisService.set(purgeThrottleKey, '1', 600).catch(() => {});
        for (const p of purgedPhones) {
          cacheService.removeChat(userIdStr, p).catch(() => {});
        }
        Contact.deleteMany({ userId: userIdObj, phone: { $in: purgedPhones } }).catch(() => {});
        Message.deleteMany({ userId: userIdObj, contactPhone: { $in: purgedPhones } }).catch(() => {});
      }

      const matchFilter = {
        userId: { $in: [userIdObj, userIdStr] },
        recipientType: { $ne: 'group' },
        contactPhone: { $nin: ['', null, ...purgedPhones] }
      };

      // 1. Check if Redis has the full warmed chat index AND verify freshness against MongoDB
      const chatListKey = cacheService.getChatListKey(userIdStr);
      const [warmedInfo, totalCachedCount] = await Promise.all([
        cacheService.getChatsWarmedInfo(userIdStr),
        redisService.zcard(chatListKey)
      ]);

      if (warmedInfo && totalCachedCount > 0) {
        // O(1) indexed freshness check: see if MongoDB has a newer message than Redis top chat
        const [topPhoneArr, latestDbMsg] = await Promise.all([
          redisService.zrevrange(chatListKey, 0, 0),
          Message.findOne(matchFilter)
            .sort({ createdAt: -1 })
            .select('_id contactPhone content direction type status createdAt metaMessageId')
            .lean()
        ]);

        let cacheHealthy = true;
        if (latestDbMsg) {
          const topPhone = topPhoneArr && topPhoneArr[0];
          const topSummary = topPhone ? await cacheService.getChatSummary(userIdStr, topPhone) : null;
          if (!topSummary || !topSummary.lastMessage) {
            cacheHealthy = false;
          } else {
            const dbTime = new Date(latestDbMsg.createdAt).getTime();
            const redisTime = new Date(topSummary.lastMessage.createdAt || topSummary.lastActivity || 0).getTime();
            const dbCanon = cacheService.canonicalizeChatPhone(latestDbMsg.contactPhone);
            const redisCanon = cacheService.canonicalizeChatPhone(topSummary.phone);

            if (
              dbTime > redisTime ||
              (dbTime === redisTime && dbCanon !== redisCanon) ||
              (dbCanon === redisCanon && String(topSummary.lastMessage._id || '') !== String(latestDbMsg._id))
            ) {
              // Delta sync: fetch only recent messages since redisTime (with 60s safety window) and update Redis
              try {
                const sinceDate = new Date(Math.max(0, redisTime - 60000));
                const deltaMsgs = await Message.aggregate([
                  { $match: { ...matchFilter, createdAt: { $gte: sinceDate } } },
                  { $sort: { createdAt: -1 } },
                  {
                    $group: {
                      _id: '$contactPhone',
                      messageId: { $first: '$_id' },
                      metaMessageId: { $first: '$metaMessageId' },
                      content: { $first: '$content' },
                      direction: { $first: '$direction' },
                      createdAt: { $first: '$createdAt' },
                      type: { $first: '$type' },
                      status: { $first: '$status' }
                    }
                  },
                  { $sort: { createdAt: -1 } }
                ]).allowDiskUse(true);

                const deltaChats = await this._hydrateChatsFromMessages(userIdObj, userIdStr, req.user._id, deltaMsgs);
                for (const chat of deltaChats) {
                  const ts = new Date(chat.lastMessage?.createdAt || chat.lastActivity || Date.now()).getTime();
                  await cacheService.updateChatSummary(userIdStr, chat.phone, chat, ts);
                }
              } catch (deltaErr) {
                logger.warn(`[CHAT DELTA SYNC ERROR] ${deltaErr.message}`);
                cacheHealthy = false;
              }
            }
          }
        }

        if (cacheHealthy) {
          const currentTotalCached = await redisService.zcard(chatListKey);
          if (skip >= currentTotalCached) {
            res.set('X-Total-Count', String(currentTotalCached));
            res.set('X-Has-More', 'false');
            return res.json([]);
          }

          const cachedPhones = await redisService.zrevrange(chatListKey, skip, skip + limit - 1);
          if (cachedPhones && cachedPhones.length > 0) {
            const { summaries, unreads } = await cacheService.getChatSummariesAndUnreadsBatch(userIdStr, cachedPhones);

            const cachedChats = [];
            let missingCache = false;

            for (let i = 0; i < cachedPhones.length; i++) {
              const phone = cachedPhones[i];
              const cleanP = (phone || '').replace(/\D/g, '');
              if (cleanP === '15556549046' || (businessPhone && cleanP === businessPhone)) {
                cacheService.removeChat(userIdStr, phone).catch(() => {});
                continue;
              }
              const summary = summaries[i];
              if (summary && summary.phone && summary.name) {
                const cleanSummaryP = (summary.phone || '').replace(/\D/g, '');
                if (cleanSummaryP === '15556549046' || (businessPhone && cleanSummaryP === businessPhone)) {
                  cacheService.removeChat(userIdStr, phone).catch(() => {});
                  continue;
                }
                const unreadVal = unreads[i];
                summary.unreadCount = unreadVal !== null && unreadVal !== undefined ? parseInt(unreadVal, 10) : (summary.unreadCount || 0);
                cachedChats.push(summary);
              } else {
                missingCache = true;
                break;
              }
            }

            if (!missingCache) {
              // Sync fresh contact metadata & latest message ONLY when explicitly requested via ?refresh=true
              // Normal cache-hit polls already passed O(1) top-message freshness and receive in-place write-through updates
              if (req.query.refresh === 'true' || req.query.sync === 'true') {
                try {
                  const cleanCachedPhones = cachedPhones.map(p => (p || '').replace(/\D/g, '')).filter(Boolean);
                  const plusPhones = cleanCachedPhones.map(p => `+${p}`);
                  const allQueryPhones = Array.from(new Set([...cachedPhones, ...cleanCachedPhones, ...plusPhones]));

                  const [freshContacts, latestMsgs] = await Promise.all([
                    Contact.find({
                      userId: req.user._id,
                      phone: { $in: allQueryPhones }
                    }).select('phone tags name isStarred needsAction about notes assignedAgentId customAttributes').lean(),
                    Message.aggregate([
                      {
                        $match: {
                          userId: { $in: [userIdObj, userIdStr] },
                          recipientType: { $ne: 'group' },
                          contactPhone: { $in: allQueryPhones }
                        }
                      },
                      { $sort: { createdAt: -1 } },
                      {
                        $group: {
                          _id: '$contactPhone',
                          messageId: { $first: '$_id' },
                          metaMessageId: { $first: '$metaMessageId' },
                          content: { $first: '$content' },
                          direction: { $first: '$direction' },
                          createdAt: { $first: '$createdAt' },
                          type: { $first: '$type' },
                          status: { $first: '$status' }
                        }
                      }
                    ]).allowDiskUse(true)
                  ]);

                  const freshContactMap = {};
                  freshContacts.forEach(c => {
                    freshContactMap[c.phone] = c;
                    const canon = cacheService.canonicalizeChatPhone(c.phone);
                    if (canon) freshContactMap[canon] = c;
                  });

                  const msgMap = {};
                  latestMsgs.forEach(m => {
                    const canon = cacheService.canonicalizeChatPhone(m._id);
                    const existing = msgMap[canon];
                    if (!existing || new Date(m.createdAt).getTime() > new Date(existing.createdAt).getTime()) {
                      msgMap[canon] = m;
                    }
                  });

                  cachedChats.forEach(chat => {
                    const cleanChatPhone = cacheService.canonicalizeChatPhone(chat.phone);
                    const fresh = freshContactMap[chat.phone] || freshContactMap[cleanChatPhone];
                    if (fresh) {
                      chat.tags = fresh.tags || [];
                      if (fresh.name) chat.name = fresh.name;
                      chat.isStarred = !!fresh.isStarred;
                      chat.needsAction = !!fresh.needsAction;
                      chat.notes = fresh.notes || '';
                      chat.about = fresh.about || '';
                      chat.assignedAgentId = fresh.assignedAgentId || null;
                      chat.customAttributes = fresh.customAttributes || chat.customAttributes || {};
                      chat.isSaved = true;
                    }

                    const latestMsgDoc = msgMap[cleanChatPhone];
                    if (latestMsgDoc) {
                      const cachedMsgId = chat.lastMessage?._id ? String(chat.lastMessage._id) : '';
                      const dbMsgId = latestMsgDoc.messageId ? String(latestMsgDoc.messageId) : '';
                      const isChanged = !chat.lastMessage ||
                        cachedMsgId !== dbMsgId ||
                        chat.lastMessage.status !== latestMsgDoc.status ||
                        chat.lastMessage.content !== latestMsgDoc.content;

                      if (isChanged) {
                        chat.lastActivity = latestMsgDoc.createdAt || chat.lastActivity;
                        chat.lastMessage = {
                          _id: latestMsgDoc.messageId,
                          metaMessageId: latestMsgDoc.metaMessageId,
                          content: latestMsgDoc.content,
                          direction: latestMsgDoc.direction,
                          createdAt: latestMsgDoc.createdAt,
                          type: latestMsgDoc.type,
                          status: latestMsgDoc.status
                        };
                        cacheService.updateChatSummary(
                          userIdStr,
                          cleanChatPhone || chat.phone,
                          chat,
                          new Date(latestMsgDoc.createdAt || Date.now()).getTime()
                        ).catch(() => {});
                      }
                    }
                  });
                } catch (syncErr) {
                  logger.warn(`[CHAT CACHE SYNC ERROR] Failed to sync fresh contacts: ${syncErr.message}`);
                }
              }

              // Deduplicate by canonical phone and sort strictly by latest message timestamp descending
              const seenClean = new Set();
              const dedupedCachedChats = [];
              for (const chat of cachedChats) {
                const clean = cacheService.canonicalizeChatPhone(chat.phone);
                if (clean && !seenClean.has(clean)) {
                  seenClean.add(clean);
                  dedupedCachedChats.push(chat);
                } else if (!clean) {
                  dedupedCachedChats.push(chat);
                }
              }

              dedupedCachedChats.sort((a, b) => {
                const timeA = new Date(a.lastMessage?.createdAt || a.lastActivity || 0).getTime();
                const timeB = new Date(b.lastMessage?.createdAt || b.lastActivity || 0).getTime();
                return (timeB - timeA) || String(b.phone || '').localeCompare(String(a.phone || ''));
              });

              const hasMoreRaw = skip + limit < currentTotalCached;
              res.set('X-Total-Count', String(currentTotalCached));
              res.set('X-Has-More', String(hasMoreRaw));

              const filteredChats = filterChatsByAgentPermissions(dedupedCachedChats, req);
              logger.info(`[CHAT CACHE HIT] Served ${filteredChats.length} chats (page=${page}, limit=${limit}, totalCached=${currentTotalCached}) for user ${userIdStr}`);
              return res.json(filteredChats);
            }
          }
        }
      }

      // 2. Cache MISS or Cold/Unwarmed Index: Query MongoDB Aggregation for ALL chats & warm Redis
      logger.info(`[CHAT CACHE MISS] Executing MongoDB aggregation for user ${userIdStr} (page=${page}, limit=${limit})`);

      const lastMessages = await Message.aggregate([
        { $match: matchFilter },
        { $sort: { createdAt: -1 } },
        {
          $group: {
            _id: '$contactPhone',
            messageId: { $first: '$_id' },
            metaMessageId: { $first: '$metaMessageId' },
            content: { $first: '$content' },
            direction: { $first: '$direction' },
            createdAt: { $first: '$createdAt' },
            type: { $first: '$type' },
            status: { $first: '$status' }
          }
        },
        { $sort: { createdAt: -1 } }
      ]).allowDiskUse(true);

      const allChats = await this._hydrateChatsFromMessages(userIdObj, userIdStr, req.user._id, lastMessages);
      const totalChatsCount = allChats.length;

      // Warm entire chat index into Redis so subsequent pages & refreshes hit Redis immediately
      const warmPromise = cacheService.warmAllChats(userIdStr, allChats).catch(e => {
        logger.warn(`[CHAT CACHE WARM ERROR] ${e.message}`);
      });
      if (totalChatsCount <= 1500) {
        await warmPromise;
      }

      const pagedChats = allChats.slice(skip, skip + limit);
      const hasMoreRaw = skip + limit < totalChatsCount;
      res.set('X-Total-Count', String(totalChatsCount));
      res.set('X-Has-More', String(hasMoreRaw));

      const filteredChats = filterChatsByAgentPermissions(pagedChats, req);
      return res.json(filteredChats);
    } catch (err) {
      logger.error(`[GET CHATS Error] ${err.message}`);
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * Clear chat history for a specific phone number
   * POST /api/chats/clear
   */
  async clearChat(req, res) {
    const { phone } = req.body;
    if (!phone) {
      return res.status(400).json({ error: 'Phone number is required' });
    }

    try {
      const { normalizePhone } = require('../utils/phoneNormalizer');
      const normalizedPhone = normalizePhone(phone);
      await Message.deleteMany({ userId: req.user._id, contactPhone: normalizedPhone });

      // Evict Redis keys for this chat
      await cacheService.removeChat(req.user._id.toString(), normalizedPhone);

      res.json({ message: 'Chat history cleared successfully' });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }
}

module.exports = new ChatController();
