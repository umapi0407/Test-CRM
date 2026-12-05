const assert = require('assert');
const fs = require('fs');
const path = require('path');
const Module = require('module');
const mongoose = require('mongoose');
const axios = require('axios');

// Install in-memory ioredis mock BEFORE loading redis.service / cache.service so no TCP socket opens
const fakeStore = new Map();
const fakeHashes = new Map();
const fakeZsets = new Map();
const fakeLists = new Map();
const redisOpLog = [];
let forceFailKeysCall = false;

function globToRegex(pattern) {
  const escaped = String(pattern)
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*')
    .replace(/\?/g, '.');
  return new RegExp(`^${escaped}$`);
}

function createFakePipeline(client) {
  const ops = [];
  const pipe = {
    del: (...args) => { ops.push(['del', args]); return pipe; },
    rpush: (key, ...vals) => { ops.push(['rpush', key, vals]); return pipe; },
    ltrim: (key, start, stop) => { ops.push(['ltrim', key, start, stop]); return pipe; },
    expire: (key, ttl) => { ops.push(['expire', key, ttl]); return pipe; },
    hset: (key, field, val) => { ops.push(['hset', key, field, val]); return pipe; },
    zadd: (key, score, member) => { ops.push(['zadd', key, score, member]); return pipe; },
    zrem: (key, member) => { ops.push(['zrem', key, member]); return pipe; },
    hdel: (key, field) => { ops.push(['hdel', key, field]); return pipe; },
    exec: async () => {
      redisOpLog.push('multi.exec');
      const results = [];
      for (const op of ops) {
        const cmd = op[0];
        if (cmd === 'del') results.push([null, await client.del(...op[1])]);
        else if (cmd === 'rpush') results.push([null, await client.rpush(op[1], ...op[2])]);
        else if (cmd === 'ltrim') results.push([null, await client.ltrim(op[1], op[2], op[3])]);
        else if (cmd === 'expire') results.push([null, await client.expire(op[1], op[2])]);
        else if (cmd === 'hset') results.push([null, await client.hset(op[1], op[2], op[3])]);
        else if (cmd === 'zadd') results.push([null, await client.zadd(op[1], op[2], op[3])]);
        else if (cmd === 'zrem') results.push([null, await client.zrem(op[1], op[2])]);
        else if (cmd === 'hdel') results.push([null, await client.hdel(op[1], op[2])]);
      }
      return results;
    }
  };
  return pipe;
}

class FakeRedis {
  constructor() {
    this.status = 'ready';
    this._handlers = {};
  }
  on(event, fn) {
    this._handlers[event] = fn;
    if (event === 'connect' || event === 'ready') {
      queueMicrotask(() => fn());
    }
    return this;
  }
  async ping() { return 'PONG'; }
  async get(k) {
    redisOpLog.push(`get:${k}`);
    return fakeStore.has(k) ? fakeStore.get(k) : null;
  }
  async mget(...keys) {
    const flat = keys.flat();
    return flat.map((k) => (fakeStore.has(k) ? fakeStore.get(k) : null));
  }
  async set(k, v) {
    redisOpLog.push(`set:${k}`);
    fakeStore.set(k, String(v));
    return 'OK';
  }
  async setex(k, _ttl, v) { return this.set(k, v); }
  async expire() { return 1; }
  async exists(k) {
    return (fakeStore.has(k) || fakeHashes.has(k) || fakeZsets.has(k) || fakeLists.has(k)) ? 1 : 0;
  }
  async del(...keys) {
    redisOpLog.push(`del:${keys.length}`);
    let count = 0;
    for (const k of keys.flat()) {
      if (fakeStore.delete(k)) count++;
      if (fakeHashes.delete(k)) count++;
      if (fakeZsets.delete(k)) count++;
      if (fakeLists.delete(k)) count++;
    }
    return count;
  }
  async keys() {
    if (forceFailKeysCall) throw new Error('FORBIDDEN: redisClient.keys() must not be used');
    return Array.from(new Set([...fakeStore.keys(), ...fakeHashes.keys(), ...fakeZsets.keys(), ...fakeLists.keys()]));
  }
  async scan(cursor, _matchTok, pattern, _countTok, count = 200) {
    redisOpLog.push(`scan:${cursor}:${pattern}:${count}`);
    const re = globToRegex(pattern);
    const allKeys = Array.from(new Set([
      ...fakeStore.keys(),
      ...fakeHashes.keys(),
      ...fakeZsets.keys(),
      ...fakeLists.keys()
    ])).sort();
    const startIdx = Number(cursor) || 0;
    const pageSize = 2; // Force multi-cursor scanning in tests
    const page = allKeys.slice(startIdx, startIdx + pageSize);
    const matched = page.filter((k) => re.test(k));
    const nextCursor = startIdx + pageSize >= allKeys.length ? '0' : String(startIdx + pageSize);
    return [nextCursor, matched];
  }
  async incr(k) {
    const cur = Number(fakeStore.get(k) || 0) + 1;
    fakeStore.set(k, String(cur));
    return cur;
  }
  async incrby(k, inc = 1) {
    const cur = Number(fakeStore.get(k) || 0) + Number(inc);
    fakeStore.set(k, String(cur));
    return cur;
  }
  async decr(k) {
    const cur = Number(fakeStore.get(k) || 0) - 1;
    fakeStore.set(k, String(cur));
    return cur;
  }
  async hset(k, f, v) {
    if (!fakeHashes.has(k)) fakeHashes.set(k, new Map());
    const h = fakeHashes.get(k);
    if (f && typeof f === 'object') {
      for (const [entryKey, entryVal] of Object.entries(f)) {
        h.set(entryKey, String(entryVal));
      }
    } else {
      h.set(f, String(v));
    }
    return 1;
  }
  async hget(k, f) {
    return fakeHashes.get(k)?.get(f) ?? null;
  }
  async hmget(k, ...fields) {
    const m = fakeHashes.get(k);
    return fields.flat().map((f) => (m ? (m.get(f) ?? null) : null));
  }
  async hdel(k, ...fields) {
    const m = fakeHashes.get(k);
    if (!m) return 0;
    let c = 0;
    for (const f of fields.flat()) {
      if (m.delete(f)) c++;
    }
    return c;
  }
  async hgetall(k) {
    const m = fakeHashes.get(k);
    if (!m) return {};
    return Object.fromEntries(m.entries());
  }
  async zadd(k, score, member) {
    if (!fakeZsets.has(k)) fakeZsets.set(k, new Map());
    fakeZsets.get(k).set(member, Number(score));
    return 1;
  }
  async zrem(k, member) {
    return fakeZsets.get(k)?.delete(member) ? 1 : 0;
  }
  async zrevrange(k, start, stop) {
    const m = fakeZsets.get(k);
    if (!m) return [];
    const sorted = Array.from(m.entries())
      .sort((a, b) => (b[1] - a[1]) || b[0].localeCompare(a[0]))
      .map(([member]) => member);
    const end = stop < 0 ? sorted.length + stop : stop;
    return sorted.slice(start, end + 1);
  }
  async zrevrank(k, member) {
    const m = fakeZsets.get(k);
    if (!m || !m.has(member)) return null;
    const sorted = Array.from(m.entries())
      .sort((a, b) => (b[1] - a[1]) || b[0].localeCompare(a[0]))
      .map(([mem]) => mem);
    const idx = sorted.indexOf(member);
    return idx >= 0 ? idx : null;
  }
  async zcard(k) {
    return fakeZsets.get(k)?.size || 0;
  }
  async rpush(k, ...vals) {
    if (!fakeLists.has(k)) fakeLists.set(k, []);
    fakeLists.get(k).push(...vals.flat().map(String));
    return fakeLists.get(k).length;
  }
  async lpush(k, ...vals) {
    if (!fakeLists.has(k)) fakeLists.set(k, []);
    fakeLists.get(k).unshift(...vals.flat().map(String));
    return fakeLists.get(k).length;
  }
  async ltrim(k, start, stop) {
    const arr = fakeLists.get(k) || [];
    const len = arr.length;
    const normStart = start < 0 ? Math.max(0, len + start) : start;
    const normStop = stop < 0 ? len + stop : stop;
    fakeLists.set(k, arr.slice(normStart, normStop + 1));
    return 'OK';
  }
  async lrange(k, start, stop) {
    const arr = fakeLists.get(k) || [];
    const len = arr.length;
    const normStart = start < 0 ? Math.max(0, len + start) : start;
    const normStop = stop < 0 ? len + stop : stop;
    return arr.slice(normStart, normStop + 1);
  }
  pipeline() {
    return createFakePipeline(this);
  }
  multi() {
    return createFakePipeline(this);
  }
  async quit() { return 'OK'; }
}

const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'ioredis') return FakeRedis;
  return origLoad.apply(this, arguments);
};

const models = require('../models');
const redisService = require('../services/redis.service');
const cacheService = require('../services/cache.service');
const chatController = require('../controllers/chat.controller');
const messageController = require('../controllers/message.controller');
const externalApiController = require('../controllers/externalApi.controller');
const templateMessageService = require('../services/templateMessage.service');
const bulkSenderService = require('../services/bulkSender.service');
const metaClient = require('../integrations/meta/meta.client');

Module._load = origLoad;

function clearFakeRedis() {
  fakeStore.clear();
  fakeHashes.clear();
  fakeZsets.clear();
  fakeLists.clear();
  redisOpLog.length = 0;
}

function makeChainable(result) {
  const chain = {
    select() { return chain; },
    sort() { return chain; },
    skip() { return chain; },
    limit() { return chain; },
    populate() { return chain; },
    lean() { return Promise.resolve(result); },
    then(onFulfilled, onRejected) {
      return Promise.resolve(result).then(onFulfilled, onRejected);
    }
  };
  return chain;
}

function createMockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    set(k, v) { this.headers[k] = String(v); return this; },
    setHeader(k, v) { this.headers[k] = String(v); },
    status(c) { this.statusCode = c; return this; },
    json(p) { this.body = p; return this; },
    send(p) { this.body = p; return this; }
  };
}

async function runTests() {
  await new Promise((resolve) => setImmediate(resolve));
  console.log('--- RUNNING PHASE 3 PERFORMANCE & CONTRACT TESTS ---');

  const userId = new mongoose.Types.ObjectId();
  const userIdStr = userId.toString();

  // TEST 1: redisService SCAN delPattern, rpushBatch pipeline, non-PII stats, cacheService bugfixes & unread safety
  {
    clearFakeRedis();
    redisService.resetCacheStats();
    forceFailKeysCall = true;
    try {
      await redisService.set('crm:v1:tmp:a', { x: 1 }, 60);
      await redisService.set('crm:v1:tmp:b', { x: 2 }, 60);
      await redisService.set('crm:v1:tmp:c', { x: 3 }, 60);
      await redisService.set('crm:v1:keep:1', { x: 4 }, 60);

      await redisService.get('crm:v1:tmp:a'); // hit
      await redisService.get('crm:v1:missing_key'); // miss
      const stats = redisService.getCacheStats();
      assert.strictEqual(stats.hits, 1);
      assert.strictEqual(stats.misses, 1);

      const deleted = await redisService.delPattern('crm:v1:tmp:*');
      assert.strictEqual(deleted, true);
      assert.strictEqual(await redisService.get('crm:v1:tmp:a'), null);
      assert.deepStrictEqual(await redisService.get('crm:v1:keep:1'), { x: 4 });
      assert(redisOpLog.some((entry) => entry.startsWith('scan:')), 'delPattern must use cursor SCAN');

      redisOpLog.length = 0;
      const items = [
        { _id: '1', content: 'm1' },
        { _id: '2', content: 'm2' },
        { _id: '3', content: 'm3' }
      ];
      await redisService.rpushBatch('crm:v1:msgs:test', items, 2, 120);
      assert.strictEqual(redisOpLog.filter((e) => e === 'multi.exec').length, 1);
      const cachedMsgs = await redisService.lrange('crm:v1:msgs:test', 0, -1);
      assert.strictEqual(cachedMsgs.length, 2);
      assert.strictEqual(cachedMsgs[0].content, 'm2');
      assert.strictEqual(cachedMsgs[1].content, 'm3');

      // cacheService.getContact bug fix & canonical phone key
      await cacheService.setContact(userIdStr, '+91 98765-43210', { _id: 'c1', name: 'Alice', phone: '919876543210' });
      const fetchedContact = await cacheService.getContact(userIdStr, '919876543210');
      assert.strictEqual(fetchedContact?.name, 'Alice');

      // patchChatSummaryContact & markChatContactDeleted preserve thread & update contact fields
      await cacheService.updateChatSummary(userIdStr, '919876543210', {
        phone: '919876543210',
        name: '919876543210',
        isSaved: false,
        unreadCount: 2,
        lastMessage: { content: 'Hi', createdAt: new Date() }
      }, Date.now());
      await cacheService.patchChatSummaryContact(userIdStr, '919876543210', {
        _id: 'c_saved',
        name: 'Alice Updated',
        phone: '919876543210',
        tags: ['VIP']
      });
      let summary = await cacheService.getChatSummary(userIdStr, '919876543210');
      assert.strictEqual(summary.name, 'Alice Updated');
      assert.strictEqual(summary.isSaved, true);
      assert.strictEqual(summary.unreadCount, 2);

      await cacheService.markChatContactDeleted(userIdStr, '919876543210');
      summary = await cacheService.getChatSummary(userIdStr, '919876543210');
      assert.strictEqual(summary.isSaved, false);
      assert.strictEqual(summary._id, null);
      assert.strictEqual(summary.lastMessage.content, 'Hi');

      // incrementUnreadCount cold-start DB fallback (+1 new incoming already in DB -> max/sync accuracy)
      const countAfterCold = await cacheService.incrementUnreadCount(userIdStr, '919999000011', async () => 5);
      assert.strictEqual(countAfterCold, 5);
      const countAfterNext = await cacheService.incrementUnreadCount(userIdStr, '919999000011', async () => 999);
      assert.strictEqual(countAfterNext, 6);

      // syncMessageToChatCache preserves unread count by default (outgoing message doesn't wipe unread badge)
      await cacheService.updateChatSummary(userIdStr, '919999000011', {
        phone: '919999000011',
        name: 'Bob',
        isSaved: true,
        unreadCount: 6,
        lastMessage: { content: 'Old', createdAt: new Date(1000) }
      }, 1000);
      await cacheService.syncMessageToChatCache({
        userId: userIdStr,
        phone: '919999000011',
        message: {
          _id: 'm_out',
          direction: 'OUTGOING',
          content: 'Reply',
          type: 'TEXT',
          status: 'SENT',
          createdAt: new Date(2000)
        },
        contact: { _id: 'c_bob', name: 'Bob', phone: '919999000011' }
      });
      const bobSummary = await cacheService.getChatSummary(userIdStr, '919999000011');
      assert.strictEqual(bobSummary.unreadCount, 6);

      // resetUnreadCount resets both unread key and summary unreadCount
      await cacheService.resetUnreadCount(userIdStr, '919999000011');
      const bobReset = await cacheService.getChatSummary(userIdStr, '919999000011');
      assert.strictEqual(bobReset.unreadCount, 0);
      assert.strictEqual(await cacheService.getUnreadCount(userIdStr, '919999000011'), 0);

      console.log('✅ Test 1 Passed: SCAN delPattern, single-pipeline rpushBatch, getContact fix, chat patching & unread lifecycle');
    } finally {
      forceFailKeysCall = false;
    }
  }

  // TEST 2: chat.controller.js warm Redis cache skips Contact.find & Message.aggregate, deterministic phone sort
  {
    clearFakeRedis();
    const origSettingFindOne = models.Setting.findOne;
    const origMsgFindOne = models.Message.findOne;
    const origMsgAgg = models.Message.aggregate;
    const origContactFind = models.Contact.find;

    try {
      const sameTime = new Date('2026-12-01T10:00:00Z');
      models.Setting.findOne = () => makeChainable({ userId, unreadResetAt: null });

      // Pre-warm Redis with 2 chats that share identical timestamps
      await cacheService.updateChatSummary(userIdStr, '919000000002', {
        phone: '919000000002',
        name: 'Beta',
        lastMessage: { _id: 'm2', content: 'Hi 2', createdAt: sameTime }
      }, sameTime.getTime());
      await cacheService.updateChatSummary(userIdStr, '919000000001', {
        phone: '919000000001',
        name: 'Alpha',
        lastMessage: { _id: 'm1', content: 'Hi 1', createdAt: sameTime }
      }, sameTime.getTime());
      await cacheService.markChatsWarmed(userIdStr, 2);
      await redisService.set(`crm:v1:userPurgedBP:${userIdStr}`, '1', 600);

      let contactFindCalls = 0;
      let msgAggCalls = 0;
      models.Contact.find = () => { contactFindCalls++; return makeChainable([]); };
      models.Message.aggregate = () => {
        msgAggCalls++;
        return { allowDiskUse: async () => [] };
      };
      // Latest DB message matches Redis top chat ('919000000002' at identical timestamp in Redis ZREVRANGE)
      models.Message.findOne = () => makeChainable({ _id: 'm2', contactPhone: '919000000002', createdAt: sameTime });

      const res = createMockRes();
      await chatController.getChats({
        workspaceId: userIdStr,
        user: { _id: userId, role: 'USER' },
        query: { page: '1', limit: '50' }
      }, res);

      assert.strictEqual(res.statusCode, 200);
      assert.strictEqual(res.body.length, 2);
      assert.strictEqual(contactFindCalls, 0, 'Warm Redis hit must not query Contact.find');
      assert.strictEqual(msgAggCalls, 0, 'Warm Redis hit must not run Message.aggregate');
      assert.strictEqual(res.body[0].phone, '919000000002', 'Identical timestamps must preserve Redis ZREVRANGE deterministic order');
      assert.strictEqual(res.body[1].phone, '919000000001');

      console.log('✅ Test 2 Passed: Warm chat list hit runs 0 Contact.find & 0 Message.aggregate queries with deterministic sort');
    } finally {
      models.Setting.findOne = origSettingFindOne;
      models.Message.findOne = origMsgFindOne;
      models.Message.aggregate = origMsgAgg;
      models.Contact.find = origContactFind;
    }
  }

  // TEST 3: message.controller.js default full history vs opt-in keyset pagination with tie-breaking
  {
    clearFakeRedis();
    const origMsgFind = models.Message.find;
    try {
      const t1 = new Date('2026-12-01T10:00:00.000Z');
      const tTie = new Date('2026-12-01T10:01:00.000Z');
      const msgs = [
        { _id: new mongoose.Types.ObjectId('640000000000000000000001'), contactPhone: '919111122223', createdAt: t1, content: 'oldest' },
        { _id: new mongoose.Types.ObjectId('640000000000000000000002'), contactPhone: '919111122223', createdAt: tTie, content: 'tie_low' },
        { _id: new mongoose.Types.ObjectId('640000000000000000000003'), contactPhone: '919111122223', createdAt: tTie, content: 'tie_high' },
        { _id: new mongoose.Types.ObjectId('640000000000000000000004'), contactPhone: '919111122223', createdAt: new Date('2026-12-01T10:02:00.000Z'), content: 'newest' }
      ];

      models.Message.find = (filter) => {
        // Basic filter matching for chronological & keyset cursor queries
        const matched = msgs.filter((m) => {
          if (!filter.$or) return true;
          return filter.$or.some((clause) => {
            if (clause.createdAt && clause.createdAt.$lt) {
              return m.createdAt < clause.createdAt.$lt;
            }
            if (clause.createdAt && clause._id && clause._id.$lt) {
              return m.createdAt.getTime() === new Date(clause.createdAt).getTime() && m._id.toString() < clause._id.$lt.toString();
            }
            return false;
          });
        });
        let curSort = { createdAt: 1 };
        let curLimit = null;
        const chain = {
          sort(s) { curSort = s; return chain; },
          limit(n) { curLimit = n; return chain; },
          lean() {
            let out = [...matched];
            if (curSort.createdAt === -1) {
              out.sort((a, b) => (b.createdAt - a.createdAt) || b._id.toString().localeCompare(a._id.toString()));
            } else {
              out.sort((a, b) => (a.createdAt - b.createdAt) || a._id.toString().localeCompare(b._id.toString()));
            }
            if (curLimit !== null) out = out.slice(0, curLimit);
            return Promise.resolve(out);
          }
        };
        return chain;
      };

      // Default unparameterized call -> returns all 4 messages & warms cache via rpushBatch
      redisOpLog.length = 0;
      const defaultRes = createMockRes();
      await messageController.getHistory({
        workspaceId: userIdStr,
        user: { _id: userIdStr },
        params: { phone: '919111122223' },
        query: {}
      }, defaultRes);
      assert.strictEqual(defaultRes.body.length, 4);
      assert.strictEqual(defaultRes.body[0].content, 'oldest');
      assert.strictEqual(defaultRes.body[3].content, 'newest');
      assert.strictEqual(redisOpLog.filter((e) => e === 'multi.exec').length, 1);

      // Opt-in cursor page 1 (?limit=2) -> returns tie_high & newest, plus X-Has-More & X-Next-Cursor
      const page1Res = createMockRes();
      await messageController.getHistory({
        workspaceId: userIdStr,
        user: { _id: userIdStr },
        params: { phone: '919111122223' },
        query: { limit: '2' }
      }, page1Res);
      assert.strictEqual(page1Res.body.length, 2);
      assert.strictEqual(page1Res.body[0].content, 'tie_high');
      assert.strictEqual(page1Res.body[1].content, 'newest');
      assert.strictEqual(page1Res.headers['X-Has-More'], 'true');
      const [beforeIso, beforeId] = String(page1Res.headers['X-Next-Cursor']).split('|');
      assert(beforeIso && beforeId);

      // Opt-in cursor page 2 (?limit=2&before=...&beforeId=...) -> returns oldest & tie_low (tie handled without skipping!)
      const page2Res = createMockRes();
      await messageController.getHistory({
        workspaceId: userIdStr,
        user: { _id: userIdStr },
        params: { phone: '919111122223' },
        query: { limit: '2', before: beforeIso, beforeId }
      }, page2Res);
      assert.strictEqual(page2Res.body.length, 2);
      assert.strictEqual(page2Res.body[0].content, 'oldest');
      assert.strictEqual(page2Res.body[1].content, 'tie_low');
      assert.strictEqual(page2Res.headers['X-Has-More'], 'false');

      console.log('✅ Test 3 Passed: messageController full-history default + opt-in keyset tie-breaking cursor pagination verified');
    } finally {
      models.Message.find = origMsgFind;
    }
  }

  // TEST 4: templateMessageService preloaded context + Redis Meta mediaId caching + single Contact query
  {
    clearFakeRedis();
    const origSettingFindOne = models.Setting.findOne;
    const origTemplateFindOne = models.Template.findOne;
    const origContactFindOne = models.Contact.findOne;
    const origContactUpdateOne = models.Contact.updateOne;
    const origMsgFindByIdAndUpdate = models.Message.findByIdAndUpdate;
    const origMsgCountDocs = models.Message.countDocuments;
    const origProtoSave = models.Message.prototype.save;
    const origAxiosGet = axios.get;
    const origAxiosPost = axios.post;

    try {
      let settingQueries = 0;
      let templateQueries = 0;
      let contactFindQueries = 0;
      let mediaDownloadCalls = 0;
      let mediaUploadCalls = 0;
      let metaSendCalls = 0;

      models.Setting.findOne = () => { settingQueries++; return makeChainable(null); };
      models.Template.findOne = () => { templateQueries++; return makeChainable(null); };
      models.Contact.findOne = () => {
        contactFindQueries++;
        return makeChainable({ _id: new mongoose.Types.ObjectId(), userId, name: 'VIP', phone: '919800000001' });
      };
      models.Contact.updateOne = async () => ({ acknowledged: true });
      models.Message.countDocuments = async () => 5;
      models.Message.prototype.save = async function () { return this; };
      models.Message.findByIdAndUpdate = async (id, update) => ({ _id: id, ...update.$set });

      axios.get = async (url) => {
        if (url.includes('127.0.0.1:4040')) {
          return { data: { tunnels: [] } };
        }
        mediaDownloadCalls++;
        assert(url.includes('hero.jpg'));
        return {
          data: Buffer.from('fake-image-bytes'),
          headers: { 'content-type': 'image/jpeg' }
        };
      };
      axios.post = async (url) => {
        if (url.endsWith('/media')) {
          mediaUploadCalls++;
          return { data: { id: 'meta_media_cached_999' } };
        }
        metaSendCalls++;
        return { data: { messages: [{ id: `wamid.bulk.${metaSendCalls}` }] } };
      };

      const preloadedSetting = { userId, phoneNumberId: 'pn_123', accessToken: 'tok_abc', lastMetaSyncAt: new Date(), dailyLimit: 1000 };
      const preloadedTemplate = {
        _id: new mongoose.Types.ObjectId(),
        name: 'promo_img',
        status: 'APPROVED',
        category: 'MARKETING',
        language: 'en_US',
        header: { type: 'IMAGE' },
        body: 'Hi {{1}}',
        buttons: []
      };

      const r1 = await templateMessageService.sendTemplateMessageHelper({
        userId,
        phone: '919800000001',
        templateId: preloadedTemplate._id,
        headerParam: 'https://cdn.example.com/hero.jpg',
        bodyParams: ['Alice'],
        preloadedSetting,
        preloadedTemplate
      });

      await templateMessageService.sendTemplateMessageHelper({
        userId,
        phone: '919800000002',
        templateId: preloadedTemplate._id,
        headerParam: 'https://cdn.example.com/hero.jpg',
        bodyParams: ['Bob'],
        preloadedSetting,
        preloadedTemplate
      });

      assert.strictEqual(settingQueries, 0, 'preloadedSetting must avoid Setting.findOne');
      assert.strictEqual(templateQueries, 0, 'preloadedTemplate must avoid Template.findOne');
      assert.strictEqual(contactFindQueries, 2, 'Exactly 1 Contact query per recipient (not 2)');
      assert.strictEqual(mediaDownloadCalls, 1, 'Remote media URL must be downloaded once across recipients');
      assert.strictEqual(mediaUploadCalls, 1, 'Meta /media upload must happen once across recipients');
      assert.strictEqual(metaSendCalls, 2);

      console.log('✅ Test 4 Passed: templateMessageService skips duplicate lookups and caches Meta mediaId across bulk sends');
    } finally {
      const dummyUpload = path.join(__dirname, '..', 'uploads', 'image_b0423673071359e7ff62ec7f2766b1bfe8682ee426b8d6672f8aab0619ba7648.jpg');
      if (fs.existsSync(dummyUpload)) fs.unlinkSync(dummyUpload);
      models.Setting.findOne = origSettingFindOne;
      models.Template.findOne = origTemplateFindOne;
      models.Contact.findOne = origContactFindOne;
      models.Contact.updateOne = origContactUpdateOne;
      models.Message.findByIdAndUpdate = origMsgFindByIdAndUpdate;
      models.Message.countDocuments = origMsgCountDocs;
      models.Message.prototype.save = origProtoSave;
      axios.get = origAxiosGet;
      axios.post = origAxiosPost;
    }
  }

  // TEST 5: bulkSenderService.processCampaignRecord & single-pass updateCampaignAggregates + externalApi.controller + metaClient retry policy
  {
    clearFakeRedis();
    const origHelper = templateMessageService.sendTemplateMessageHelper;
    const origCampaignUpdateOne = models.BulkCampaign.updateOne;
    const origCampaignFindByIdAndUpdate = models.BulkCampaign.findByIdAndUpdate;
    const origBulkLogAgg = models.BulkCampaignLog.aggregate;
    const origContactFau = models.Contact.findOneAndUpdate;
    const origUserFindById = models.User.findById;
    const origTplFind = models.Template.find;
    const origTplFindOne = models.Template.findOne;
    const origAxiosGet = axios.get;
    const origAxiosPost = axios.post;

    try {
      const tplId = new mongoose.Types.ObjectId();
      const campaignObj = { _id: new mongoose.Types.ObjectId(), userId, sentCount: 0, failedCount: 0, headerParam: null };
      const settingObj = { userId, phoneNumberId: 'pn_1', accessToken: 'tok_1' };
      const templateObj = { _id: tplId, name: 'welcome' };
      const logObj = { _id: new mongoose.Types.ObjectId(), phone: '+91 98111 22233', name: 'Lead', parameters: ['Lead'], save: async () => {} };

      let receivedPreloaded = false;
      let campaignIncCalled = false;
      templateMessageService.sendTemplateMessageHelper = async (args) => {
        receivedPreloaded = (args.preloadedSetting === settingObj && args.preloadedTemplate === templateObj);
        return { metaMessageId: 'wamid.camp.1' };
      };
      models.BulkCampaign.updateOne = async (_filter, update) => {
        if (update.$inc?.sentCount === 1) campaignIncCalled = true;
        return { modifiedCount: 1 };
      };
      models.Contact.findOneAndUpdate = () => makeChainable({ _id: new mongoose.Types.ObjectId(), name: 'Lead', phone: '919811122233' });

      const campRes = await bulkSenderService.processCampaignRecord({
        campaign: campaignObj,
        log: logObj,
        setting: settingObj,
        template: templateObj
      });
      assert.strictEqual(campRes.success, true);
      assert.strictEqual(receivedPreloaded, true);
      assert.strictEqual(campaignIncCalled, true);

      // Single-pass updateCampaignAggregates
      models.BulkCampaignLog.aggregate = async () => ([
        { _id: 'SENT', count: 10 },
        { _id: 'DELIVERED', count: 7 },
        { _id: 'READ', count: 4 },
        { _id: 'FAILED', count: 1 }
      ]);
      let savedCounts = null;
      models.BulkCampaign.findByIdAndUpdate = (_id, update) => {
        savedCounts = update.$set;
        return makeChainable({ _id: campaignObj._id, userId, ...update.$set });
      };
      const aggCampaign = await bulkSenderService.updateCampaignAggregates(campaignObj._id);
      assert.deepStrictEqual(savedCounts, { sentCount: 10, deliveredCount: 7, readCount: 4, failedCount: 1 });
      assert.strictEqual(aggCampaign.deliveredCount, 7);

      // externalApi.controller getTemplates & getTemplateById contract
      models.User.findById = () => makeChainable({ _id: userId, featuresEnabled: { thirdPartyApi: true, templates: true } });
      models.Template.find = () => makeChainable([{ _id: tplId, name: 'welcome', status: 'APPROVED', language: 'en_US' }]);
      models.Template.findOne = () => makeChainable({ _id: tplId, name: 'welcome', templateId: 'meta_tpl_1', status: 'APPROVED', language: 'en_US' });

      const extListRes = createMockRes();
      await externalApiController.getTemplates({ user: { _id: userId }, query: {} }, extListRes);
      assert.strictEqual(extListRes.statusCode, 200);
      assert.strictEqual(extListRes.body.success, true);
      assert.strictEqual(extListRes.body.count, 1);
      assert.strictEqual(extListRes.body.templates[0].name, 'welcome');

      const extOneRes = createMockRes();
      await externalApiController.getTemplateById({ user: { _id: userId }, params: { templateId: 'welcome' } }, extOneRes);
      assert.strictEqual(extOneRes.statusCode, 200);
      assert.strictEqual(extOneRes.body.success, true);
      assert.strictEqual(extOneRes.body.template.name, 'welcome');

      // metaClient: GET retries transient 503, POST timeout NEVER retries
      let getAttempts = 0;
      axios.get = async () => {
        getAttempts++;
        if (getAttempts < 3) {
          const e = new Error('Service Unavailable');
          e.response = { status: 503, data: { error: { message: 'Temporary' } } };
          throw e;
        }
        return { data: { data: [{ name: 't1' }] } };
      };
      const tpls = await metaClient.getTemplates('waba_1', 'tok_1');
      assert.strictEqual(getAttempts, 3);
      assert.strictEqual(tpls.data.length, 1);

      let postAttempts = 0;
      axios.post = async () => {
        postAttempts++;
        const timeoutErr = new Error('timeout of 20000ms exceeded');
        timeoutErr.code = 'ECONNABORTED';
        throw timeoutErr;
      };
      let sendFailed = false;
      try {
        await metaClient.sendMessage('pn_1', 'tok_1', { messaging_product: 'whatsapp', to: '919800000001' });
      } catch (_e) {
        sendFailed = true;
      }
      assert.strictEqual(sendFailed, true);
      assert.strictEqual(postAttempts, 1, 'POST /messages must NEVER retry automatically on timeout');

      console.log('✅ Test 5 Passed: bulkSender atomic $inc + $group, externalApi contracts, & metaClient GET-only retry verified');
    } finally {
      templateMessageService.sendTemplateMessageHelper = origHelper;
      models.BulkCampaign.updateOne = origCampaignUpdateOne;
      models.BulkCampaign.findByIdAndUpdate = origCampaignFindByIdAndUpdate;
      models.BulkCampaignLog.aggregate = origBulkLogAgg;
      models.Contact.findOneAndUpdate = origContactFau;
      models.User.findById = origUserFindById;
      models.Template.find = origTplFind;
      models.Template.findOne = origTplFindOne;
      axios.get = origAxiosGet;
      axios.post = origAxiosPost;
    }
  }

  console.log('\n🎉 ALL PHASE 3 PERFORMANCE & CONTRACT TESTS PASSED!');
}

runTests()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('❌ Phase 3 test failed:', err);
    process.exit(1);
  });
