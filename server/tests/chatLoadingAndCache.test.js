const assert = require('assert');
const mongoose = require('mongoose');
const path = require('path');

// Mock config/redis BEFORE requiring services so offline tests do not spawn reconnect timers
const redisConfigPath = require.resolve(path.join(__dirname, '../config/redis'));
require.cache[redisConfigPath] = {
  id: redisConfigPath,
  filename: redisConfigPath,
  loaded: true,
  exports: {
    redisClient: null,
    isRedisConnected: () => true,
    checkRedisHealth: async () => true
  }
};

// Lightweight mocks for Mongoose models, RedisService, and CacheService
const redisStore = new Map();
const redisZSets = new Map();

const redisService = require('../services/redis.service');
const cacheService = require('../services/cache.service');
const { Message, Contact, Setting } = require('../models');
const chatController = require('../controllers/chat.controller');

// Stub RedisService methods in-memory so tests run offline without a Redis daemon
redisService.get = async (key) => {
  const val = redisStore.get(key);
  if (val === undefined) return null;
  try { return JSON.parse(val); } catch { return val; }
};
redisService.set = async (key, val) => {
  redisStore.set(key, typeof val === 'object' ? JSON.stringify(val) : String(val));
  return true;
};
redisService.del = async (keys) => {
  const arr = Array.isArray(keys) ? keys : [keys];
  for (const k of arr) {
    redisStore.delete(k);
    redisZSets.delete(k);
  }
  return true;
};
redisService.expire = async () => true;
redisService.zadd = async (key, score, member) => {
  if (!redisZSets.has(key)) redisZSets.set(key, new Map());
  redisZSets.get(key).set(String(member), Number(score));
  return true;
};
redisService.zrem = async (key, member) => {
  if (redisZSets.has(key)) redisZSets.get(key).delete(String(member));
  return true;
};
redisService.zcard = async (key) => {
  return redisZSets.has(key) ? redisZSets.get(key).size : 0;
};
redisService.zrevrange = async (key, start, stop) => {
  if (!redisZSets.has(key)) return [];
  const sorted = Array.from(redisZSets.get(key).entries())
    .sort((a, b) => b[1] - a[1])
    .map(e => e[0]);
  return sorted.slice(start, stop + 1);
};
redisService.mget = async (keys) => {
  return keys.map(k => {
    const val = redisStore.get(k);
    if (val === undefined) return null;
    try { return JSON.parse(val); } catch { return val; }
  });
};
redisService.execPipeline = async (buildFn) => {
  const fakePipeline = {
    zadd: (k, s, m) => {
      if (!redisZSets.has(k)) redisZSets.set(k, new Map());
      redisZSets.get(k).set(String(m), Number(s));
    },
    set: (k, v) => {
      redisStore.set(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
    },
    expire: () => {}
  };
  buildFn(fakePipeline);
  return true;
};
redisService.acquireLock = async () => true;
redisService.releaseLock = async () => true;

function makeRes() {
  const headers = {};
  let statusCode = 200;
  let body = null;
  return {
    set(k, v) { headers[k] = v; },
    status(c) { statusCode = c; return this; },
    json(d) { body = d; return this; },
    getHeaders() { return headers; },
    getStatus() { return statusCode; },
    getBody() { return body; }
  };
}

async function runTests() {
  console.log('--- RUNNING CHAT LOADING & CACHE SYNC TESTS ---');

  const userId = new mongoose.Types.ObjectId();
  const userIdStr = userId.toString();

  // Synthetic dataset: 75 distinct chats + 1 duplicate format (+91...) + 1 group message (empty contactPhone)
  const baseTime = new Date('2026-11-30T10:00:00Z').getTime();
  const dbMessages = [];
  const dbContacts = [];

  for (let i = 1; i <= 75; i++) {
    const phone = `91980000${String(i).padStart(4, '0')}`;
    const msgTime = new Date(baseTime + i * 60000);
    dbMessages.push({
      _id: new mongoose.Types.ObjectId(),
      userId,
      contactPhone: phone,
      recipientType: 'individual',
      direction: 'INCOMING',
      type: 'TEXT',
      content: `Hello ${i}`,
      status: 'DELIVERED',
      createdAt: msgTime,
      metaMessageId: `wamid_${i}`
    });
    dbContacts.push({
      _id: new mongoose.Types.ObjectId(),
      userId,
      name: `Contact ${i}`,
      phone,
      tags: ['Lead'],
      lastActivity: msgTime,
      assignedAgentId: i <= 5 ? new mongoose.Types.ObjectId('6a4648511e86158dab8db3aa') : null
    });
  }

  // Add older duplicate with '+' prefix for Contact 10 (should deduplicate keeping newer)
  dbMessages.push({
    _id: new mongoose.Types.ObjectId(),
    userId,
    contactPhone: '+919800000010',
    recipientType: 'individual',
    direction: 'OUTGOING',
    type: 'TEXT',
    content: 'Old duplicate format msg',
    status: 'SENT',
    createdAt: new Date(baseTime - 10000),
    metaMessageId: 'wamid_dup'
  });

  // Add group message with empty contactPhone (must be excluded from individual chats)
  dbMessages.push({
    _id: new mongoose.Types.ObjectId(),
    userId,
    contactPhone: '',
    recipientType: 'group',
    direction: 'INCOMING',
    type: 'TEXT',
    content: 'Group msg',
    status: 'DELIVERED',
    createdAt: new Date(baseTime + 9999999),
    metaMessageId: 'wamid_grp'
  });

  // Stub Mongoose methods
  Setting.findOne = () => ({ lean: async () => null });
  Contact.deleteMany = async () => ({ deletedCount: 0 });
  Message.deleteMany = async () => ({ deletedCount: 0 });

  Contact.find = (query) => {
    const phones = new Set(query?.phone?.$in || []);
    const matched = dbContacts.filter(c => phones.has(c.phone));
    return {
      select: () => ({ lean: async () => matched }),
      lean: async () => matched
    };
  };

  Message.findOne = (filter) => ({
    sort: () => ({
      select: () => ({
        lean: async () => {
          const valid = dbMessages.filter(m => {
            if (filter?.recipientType?.$ne === 'group' && m.recipientType === 'group') return false;
            if (filter?.contactPhone?.$nin && filter.contactPhone.$nin.includes(m.contactPhone)) return false;
            return true;
          });
          valid.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
          return valid[0] || null;
        }
      })
    })
  });

  Message.aggregate = (pipeline) => ({
    allowDiskUse: async () => {
      const matchStage = pipeline.find(s => s.$match)?.$match || {};
      let filtered = dbMessages.filter(m => {
        if (matchStage.recipientType?.$ne === 'group' && m.recipientType === 'group') return false;
        if (matchStage.contactPhone?.$nin && matchStage.contactPhone.$nin.includes(m.contactPhone)) return false;
        if (matchStage.contactPhone?.$in && !matchStage.contactPhone.$in.includes(m.contactPhone)) return false;
        if (matchStage.direction && m.direction !== matchStage.direction) return false;
        if (matchStage.status && m.status !== matchStage.status) return false;
        if (matchStage.createdAt?.$gte && new Date(m.createdAt) < matchStage.createdAt.$gte) return false;
        return true;
      });

      filtered.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

      const groupStage = pipeline.find(s => s.$group)?.$group;
      if (!groupStage) return filtered;

      if (groupStage.count) {
        const counts = new Map();
        for (const m of filtered) {
          counts.set(m.contactPhone, (counts.get(m.contactPhone) || 0) + 1);
        }
        return Array.from(counts.entries()).map(([k, v]) => ({ _id: k, count: v }));
      }

      const grouped = new Map();
      for (const m of filtered) {
        if (!grouped.has(m.contactPhone)) {
          grouped.set(m.contactPhone, {
            _id: m.contactPhone,
            messageId: m._id,
            metaMessageId: m.metaMessageId,
            content: m.content,
            direction: m.direction,
            createdAt: m.createdAt,
            type: m.type,
            status: m.status
          });
        }
      }
      return Array.from(grouped.values()).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    }
  });

  // TEST 1: Partial Redis cache trap (Redis ZSET has ONLY 20 items & no warmed flag)
  // Expect: Controller ignores incomplete Redis, aggregates ALL 75 chats from MongoDB, warms Redis, returns 50 + X-Has-More: true
  {
    redisStore.clear();
    redisZSets.clear();
    for (let i = 1; i <= 20; i++) {
      const phone = `91980000${String(i).padStart(4, '0')}`;
      await cacheService.updateChatSummary(userIdStr, phone, { phone, name: `Contact ${i}`, lastMessage: { content: `Old ${i}`, createdAt: baseTime } }, baseTime);
    }
    assert.strictEqual(await redisService.zcard(cacheService.getChatListKey(userIdStr)), 20);

    const req = { user: { _id: userId }, query: { page: '1', limit: '50' }, role: 'user' };
    const res = makeRes();
    await chatController.getChats(req, res);

    assert.strictEqual(res.getStatus(), 200);
    assert.strictEqual(res.getBody().length, 50, 'Page 1 must return all 50 chats, not stop at 20');
    assert.strictEqual(res.getHeaders()['X-Total-Count'], '75');
    assert.strictEqual(res.getHeaders()['X-Has-More'], 'true');
    assert.strictEqual(res.getBody()[0].phone, '919800000075', 'Newest chat (75) must be first');
    assert.strictEqual(await redisService.zcard(cacheService.getChatListKey(userIdStr)), 75, 'All 75 chats must now be warmed in Redis');
    console.log('✅ Test 1 Passed: Partial Redis cache trap bypassed; all 75 chats warmed and page 1 (50) returned');
  }

  // TEST 2: Page 2 fetches remaining 25 chats cleanly from warmed Redis cache
  {
    const req = { user: { _id: userId }, query: { page: '2', limit: '50' }, role: 'user' };
    const res = makeRes();
    await chatController.getChats(req, res);

    assert.strictEqual(res.getStatus(), 200);
    assert.strictEqual(res.getBody().length, 25, 'Page 2 must return remaining 25 chats');
    assert.strictEqual(res.getHeaders()['X-Total-Count'], '75');
    assert.strictEqual(res.getHeaders()['X-Has-More'], 'false');
    assert.strictEqual(res.getBody()[0].phone, '919800000025');
    assert.strictEqual(res.getBody()[24].phone, '919800000001');
    console.log('✅ Test 2 Passed: Page 2 served remaining 25 chats cleanly with X-Has-More=false');
  }

  // TEST 3: Stale Redis detection (new message saved directly to MongoDB without updating Redis)
  {
    const newMsgTime = new Date(baseTime + 200 * 60000);
    dbMessages.push({
      _id: new mongoose.Types.ObjectId(),
      userId,
      contactPhone: '919800000002', // previously #74 in list!
      recipientType: 'individual',
      direction: 'INCOMING',
      type: 'TEXT',
      content: 'Brand new uncached message!',
      status: 'DELIVERED',
      createdAt: newMsgTime,
      metaMessageId: 'wamid_new_200'
    });

    const req = { user: { _id: userId }, query: { page: '1', limit: '50' }, role: 'user' };
    const res = makeRes();
    await chatController.getChats(req, res);

    assert.strictEqual(res.getStatus(), 200);
    assert.strictEqual(res.getBody()[0].phone, '919800000002', 'Contact with newest DB message must immediately jump to #1');
    assert.strictEqual(res.getBody()[0].lastMessage.content, 'Brand new uncached message!');
    console.log('✅ Test 3 Passed: Stale Redis detected via O(1) DB freshness check & delta-synced latest chat to #1');
  }

  // TEST 4: Agent filter keeps X-Has-More accurate even when filtered page has < limit items
  {
    const req = {
      user: { _id: userId },
      query: { page: '1', limit: '50', assignedAgentId: '6a4648511e86158dab8db3aa' },
      role: 'user'
    };
    const res = makeRes();
    await chatController.getChats(req, res);

    assert.strictEqual(res.getStatus(), 200);
    assert(res.getBody().length < 50, 'Filtered result has fewer than 50 items on page 1');
    assert.strictEqual(res.getHeaders()['X-Has-More'], 'true', 'X-Has-More must remain true so page 2 is still fetched');
    console.log('✅ Test 4 Passed: X-Has-More reflects raw pagination count even when filtered');
  }

  // TEST 5: Canonical phone key prevents duplicate +91 vs 91 entries
  {
    assert.strictEqual(cacheService.canonicalizeChatPhone('+91 98765-43210'), '919876543210');
    assert.strictEqual(cacheService.canonicalizeChatPhone('919876543210'), '919876543210');
    console.log('✅ Test 5 Passed: Phone canonicalization unifies formatted & unformatted numbers');
  }

  console.log('\n🎉 ALL 5 CHAT LOADING & CACHE SYNC TESTS PASSED!');
  process.exit(0);
}

runTests().catch(err => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
