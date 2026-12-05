const assert = require('assert');
const EventEmitter = require('events');
const Module = require('module');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');

// In-memory FakeRedis supporting get, set, del, mget, pipeline/exec, and Lua eval tracking
const fakeStore = new Map();
const fakeHashes = new Map();
const redisCalls = [];
let nextEvalResult = [1, 9, 0, 0];

function createFakePipeline(client) {
  const ops = [];
  const pipe = {
    set: (k, v, ...rest) => { ops.push(['set', k, v, rest]); return pipe; },
    del: (...keys) => { ops.push(['del', keys]); return pipe; },
    rpush: () => pipe,
    ltrim: () => pipe,
    expire: () => pipe,
    exec: async () => {
      const out = [];
      for (const op of ops) {
        if (op[0] === 'set') out.push([null, await client.set(op[1], op[2], ...op[3])]);
        else if (op[0] === 'del') out.push([null, await client.del(...op[1])]);
      }
      return out;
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
    if (event === 'connect' || event === 'ready') fn();
    return this;
  }
  async ping() { return 'PONG'; }
  async get(k) {
    redisCalls.push({ cmd: 'get', key: k });
    return fakeStore.has(k) ? fakeStore.get(k) : null;
  }
  async mget(...keys) {
    const flat = keys.flat();
    redisCalls.push({ cmd: 'mget', count: flat.length });
    return flat.map((k) => (fakeStore.has(k) ? fakeStore.get(k) : null));
  }
  async set(k, v) {
    redisCalls.push({ cmd: 'set', key: k });
    fakeStore.set(k, String(v));
    return 'OK';
  }
  async setex(k, _t, v) { return this.set(k, v); }
  async del(...keys) {
    let c = 0;
    for (const k of keys.flat()) {
      if (fakeStore.delete(k)) c++;
      if (fakeHashes.delete(k)) c++;
    }
    return c;
  }
  async ttl() {
    redisCalls.push({ cmd: 'ttl' });
    throw new Error('Separate ttl() RTT must not be called');
  }
  async incr() {
    redisCalls.push({ cmd: 'incr' });
    throw new Error('Separate incr() RTT must not be called');
  }
  async eval(_script, numKeys, ...args) {
    redisCalls.push({ cmd: 'eval', numKeys, args });
    return nextEvalResult;
  }
  pipeline() { return createFakePipeline(this); }
  multi() { return createFakePipeline(this); }
  async hset() { return 1; }
  async hget() { return null; }
  async hgetall() { return {}; }
  async zrevrange() { return []; }
  async zcard() { return 0; }
  async quit() { return 'OK'; }
}

// Install FakeRedis before loading modules
const origLoad = Module._load;
Module._load = function (request) {
  if (request === 'ioredis') return FakeRedis;
  return origLoad.apply(this, arguments);
};

const models = require('../models');
const redisService = require('../services/redis.service');
const authMiddleware = require('../middleware/auth.middleware');
const requireAdsResponseAccess = require('../middleware/adsResponseAuth.middleware');
const requireCatalogAccess = require('../middleware/catalogAuth.middleware');
const requireGroupAccess = require('../middleware/groupAuth.middleware');
const rateLimiterService = require('../services/rateLimiter.service');
const { createRateLimiter } = require('../middleware/rateLimiter.middleware');
const bulkSenderController = require('../controllers/bulkSender.controller');
const webhookController = require('../controllers/webhook.controller');
const mongoPerfPlugin = require('../utils/mongoPerfPlugin');
const externalMongoPool = require('../utils/externalMongoPool');
const workflowOutboundRunner = require('../services/workflowOutboundRunner');
const workflowEngine = require('../services/workflowEngine');
const aiFlowEngine = require('../services/aiFlowEngine');

Module._load = origLoad;

function resetFakeRedis() {
  fakeStore.clear();
  fakeHashes.clear();
  redisCalls.length = 0;
}

function makeChainable(result) {
  const chain = {
    select() { return chain; },
    sort() { return chain; },
    skip() { return chain; },
    limit() { return chain; },
    populate() { return chain; },
    allowDiskUse() { return chain; },
    lean() { return chain; },
    cursor() {
      return {
        async *[Symbol.asyncIterator]() {
          for (const item of result) yield item;
        }
      };
    },
    then(onFulfilled, onRejected) {
      return Promise.resolve(result).then(onFulfilled, onRejected);
    }
  };
  return chain;
}

function createMockRes() {
  const chunks = [];
  return {
    statusCode: 200,
    headers: {},
    headersSent: false,
    body: null,
    chunks,
    set(k, v) { this.headers[k] = String(v); return this; },
    setHeader(k, v) { this.headers[k] = String(v); },
    status(c) { this.statusCode = c; return this; },
    json(p) { this.body = p; this.headersSent = true; return this; },
    send(p) { this.body = p; this.headersSent = true; return this; },
    write(chunk) { this.headersSent = true; chunks.push(String(chunk)); },
    end() { this.ended = true; }
  };
}

async function runTests() {
  await new Promise((r) => setImmediate(r));
  console.log('--- RUNNING PHASE 4 NODE.JS & API OPTIMIZATION TESTS ---');

  const userId = new mongoose.Types.ObjectId();
  const userIdStr = userId.toString();

  // TEST 1: Auth lean caching + downstream feature middlewares reuse req.userObject (0 extra DB queries) + cache invalidation
  {
    resetFakeRedis();
    const origUserFindOne = models.User.findOne;
    const origUserFindById = models.User.findById;

    try {
      let findOneCalls = 0;
      let findByIdCalls = 0;
      let currentGroupsEnabled = true;

      models.User.findOne = () => {
        findOneCalls++;
        return makeChainable({
          _id: userId,
          email: 'owner@test.com',
          name: 'Owner',
          role: 'user',
          status: 'active',
          isDeleted: false,
          isTimePeriodOver: false,
          apiKey: 'ic_test_key_123',
          featuresEnabled: { adsResponses: true, catalog: true, groups: currentGroupsEnabled }
        });
      };
      models.User.findById = () => {
        findByIdCalls++;
        return makeChainable(null);
      };

      const token = jwt.sign({ _id: userIdStr, email: 'owner@test.com', role: 'user' }, authMiddleware.JWT_SECRET);

      // Request 1: cold miss -> 1 User.findOne, 0 User.findById across all 3 feature guards
      const req1 = { headers: { authorization: `Bearer ${token}` }, query: {}, originalUrl: '/api/groups' };
      const res1 = createMockRes();
      let nextCount1 = 0;
      await new Promise((resolve) => authMiddleware.authenticateToken(req1, res1, () => { nextCount1++; resolve(); }));
      assert.strictEqual(nextCount1, 1);
      await requireAdsResponseAccess(req1, createMockRes(), () => { nextCount1++; });
      await requireCatalogAccess(req1, createMockRes(), () => { nextCount1++; });
      await requireGroupAccess(req1, createMockRes(), () => { nextCount1++; });

      assert.strictEqual(nextCount1, 4);
      assert.strictEqual(findOneCalls, 1, 'First JWT auth must hit User.findOne once');
      assert.strictEqual(findByIdCalls, 0, 'Feature middlewares must reuse req.userObject without extra User.findById');

      // Request 2: warm Redis hit -> 0 DB queries total across auth + all 3 feature guards!
      const req2 = { headers: { authorization: `Bearer ${token}` }, query: {}, originalUrl: '/api/catalog' };
      const res2 = createMockRes();
      let nextCount2 = 0;
      await new Promise((resolve) => authMiddleware.authenticateToken(req2, res2, () => { nextCount2++; resolve(); }));
      await requireAdsResponseAccess(req2, createMockRes(), () => { nextCount2++; });
      await requireCatalogAccess(req2, createMockRes(), () => { nextCount2++; });
      await requireGroupAccess(req2, createMockRes(), () => { nextCount2++; });

      assert.strictEqual(nextCount2, 4);
      assert.strictEqual(findOneCalls, 1, 'Warm user_access cache must skip User.findOne');
      assert.strictEqual(findByIdCalls, 0);

      // Cache invalidation test: toggle groups -> false, invalidate, verify immediate 403 block
      currentGroupsEnabled = false;
      await authMiddleware.invalidateUserAuthCache(userIdStr, 'ic_test_key_123');
      const req3 = { headers: { authorization: `Bearer ${token}` }, query: {}, originalUrl: '/api/groups' };
      const res3 = createMockRes();
      await new Promise((resolve) => authMiddleware.authenticateToken(req3, res3, () => resolve()));
      let blockedNextCalled = false;
      const resBlock = createMockRes();
      await requireGroupAccess(req3, resBlock, () => { blockedNextCalled = true; });
      assert.strictEqual(blockedNextCalled, false);
      assert.strictEqual(resBlock.statusCode, 403);
      assert.strictEqual(findOneCalls, 2);

      console.log('✅ Test 1 Passed: Lean auth cache, zero-query downstream feature guards, and immediate invalidation verified');
    } finally {
      models.User.findOne = origUserFindOne;
      models.User.findById = origUserFindById;
    }
  }

  // TEST 2: Single-RTT Lua script rate limiter (allowed, blocked, and webhook bypass)
  {
    resetFakeRedis();
    nextEvalResult = [1, 14, 0, 0];
    const allowRes = await rateLimiterService.consume('user_1', 'general');
    assert.strictEqual(allowRes.allowed, true);
    assert.strictEqual(allowRes.remaining, 14);
    assert.strictEqual(allowRes.isBlocked, false);
    assert.strictEqual(redisCalls.filter((c) => c.cmd === 'eval').length, 1, 'Allowed rate limit must run exactly 1 Redis EVAL RTT');

    // Violation / progressive block returned atomically from Lua
    redisCalls.length = 0;
    nextEvalResult = [0, 0, 120, 2];
    const limitRes = await rateLimiterService.consume('user_1', 'login');
    assert.strictEqual(limitRes.allowed, false);
    assert.strictEqual(limitRes.retryAfterSeconds, 120);
    assert.strictEqual(limitRes.violationCount, 2);
    assert.strictEqual(limitRes.isBlocked, true);
    assert.strictEqual(redisCalls.filter((c) => c.cmd === 'eval').length, 1);

    // Middleware 429 headers + JSON contract + webhook bypass
    const mw = createRateLimiter('login');
    nextEvalResult = [-1, 0, 45, 0];
    const blockReq = { originalUrl: '/api/auth/login', headers: {}, body: { email: 'a@b.com' }, ip: '1.2.3.4' };
    const blockRes = createMockRes();
    await mw(blockReq, blockRes, () => { throw new Error('Should not proceed on 429'); });
    assert.strictEqual(blockRes.statusCode, 429);
    assert.strictEqual(blockRes.headers['Retry-After'], '45');
    assert.strictEqual(blockRes.body.success, false);

    let webhookNext = false;
    await mw({ originalUrl: '/api/webhook', headers: {} }, createMockRes(), () => { webhookNext = true; });
    assert.strictEqual(webhookNext, true);

    console.log('✅ Test 2 Passed: Single-RTT Lua rateLimiter & 429/webhook middleware contracts verified');
  }

  // TEST 3: BulkSenderController streaming CSV cursor + parallel queries, Webhook fast-200 ACK, and MongoPerfPlugin worker tracking
  {
    resetFakeRedis();
    const origCampFindOne = models.BulkCampaign.findOne;
    const origLogCount = models.BulkCampaignLog.countDocuments;
    const origLogFind = models.BulkCampaignLog.find;
    const origSetFindOne = models.Setting.findOne;

    try {
      const campId = new mongoose.Types.ObjectId();
      models.BulkCampaign.findOne = () => makeChainable({ _id: campId, name: 'Diwali "VIP"' });
      models.BulkCampaignLog.countDocuments = async () => 2;
      let cursorUsed = false;
      const sampleLogs = [
        { phone: '919800000001', name: 'Alice "A"', orderId: 'ORD1', amount: '100', status: 'SENT', metaMessageId: 'wamid1', errorMessage: '', sentAt: new Date('2026-12-01T10:00:00Z') },
        { phone: '919800000002', name: 'Bob', orderId: '', amount: '', status: 'FAILED', metaMessageId: '', errorMessage: 'Rate "Limit"', sentAt: null }
      ];
      models.BulkCampaignLog.find = () => ({
        select() { return this; },
        sort() { return this; },
        skip() { return this; },
        limit() { return this; },
        lean() { return this; },
        cursor() {
          cursorUsed = true;
          return {
            async *[Symbol.asyncIterator]() {
              for (const row of sampleLogs) yield row;
            }
          };
        }
      });

      const csvRes = createMockRes();
      await bulkSenderController.downloadReport({ user: { _id: userIdStr }, params: { id: campId.toString() } }, csvRes);
      assert.strictEqual(cursorUsed, true, 'downloadReport must use streaming Mongoose .cursor()');
      assert.strictEqual(csvRes.ended, true);
      const csvOutput = csvRes.chunks.join('');
      assert(csvOutput.includes('Phone,Name,OrderId,Amount,Status,MetaMessageId,ErrorMessage,SentAt'));
      assert(csvOutput.includes('"Alice ""A"""'));
      assert(csvOutput.includes('"Rate ""Limit"""'));

      // Webhook fast-200 flush order check: res.status(200).send('EVENT_RECEIVED') fires BEFORE entry DB queries
      const eventOrder = [];
      models.Setting.findOne = () => {
        eventOrder.push('Setting.findOne');
        return makeChainable(null);
      };
      const hookReq = {
        headers: {},
        app: { get: () => null },
        body: {
          object: 'whatsapp_business_account',
          entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: 'pn_missing' }, messages: [] } }] }]
        }
      };
      const hookRes = {
        headersSent: false,
        status(code) {
          eventOrder.push(`res.status(${code})`);
          return {
            send: (txt) => {
              this.headersSent = true;
              eventOrder.push(`res.send(${txt})`);
            }
          };
        }
      };
      await webhookController.receivePayload(hookReq, hookRes);
      assert.deepStrictEqual(eventOrder.slice(0, 3), ['res.status(200)', 'res.send(EVENT_RECEIVED)', 'Setting.findOne']);

      // MongoPerfPlugin background worker metrics + slow-query tracking
      mongoPerfPlugin.resetWorkerMongoStats();
      const fakeMongoClient = new EventEmitter();
      mongoPerfPlugin.attachMongoCommandMonitor(fakeMongoClient);
      fakeMongoClient.emit('commandStarted', { requestId: 101, commandName: 'find' });
      fakeMongoClient.emit('commandSucceeded', { requestId: 101, duration: 310 });
      fakeMongoClient.emit('commandStarted', { requestId: 102, commandName: 'ping' }); // ignored
      fakeMongoClient.emit('commandSucceeded', { requestId: 102, duration: 5 });

      const wStats = mongoPerfPlugin.getWorkerMongoStats();
      assert.strictEqual(wStats.totalQueries, 1);
      assert.strictEqual(wStats.slowQueries, 1);
      assert.strictEqual(wStats.totalMs, 310);

      console.log('✅ Test 3 Passed: CSV streaming cursor, fast-200 webhook flush order, and worker slow-query tracking verified');
    } finally {
      models.BulkCampaign.findOne = origCampFindOne;
      models.BulkCampaignLog.countDocuments = origLogCount;
      models.BulkCampaignLog.find = origLogFind;
      models.Setting.findOne = origSetFindOne;
    }
  }

  // TEST 4: workflowOutboundRunner DB-pushed filter + batched relative-schedule aggregations + externalMongoPool LRU reuse
  {
    resetFakeRedis();
    const origContactFind = models.Contact.find;
    const origMessageAgg = models.Message.aggregate;
    const origMessageFindOne = models.Message.findOne;
    const origRunScheduled = workflowOutboundRunner.runScheduledWorkflow;

    try {
      // 4A. Filter pushdown + lean projection + batched relative schedule (0 Message.findOne calls!)
      let lastContactFilter = null;
      const oldSentAt = new Date(Date.now() - 4 * 3600 * 1000); // 4 hours ago
      const replyAfter = new Date(Date.now() - 1 * 3600 * 1000); // 1 hour ago

      models.Contact.find = (filter) => {
        lastContactFilter = filter;
        return makeChainable([
          { _id: 'c1', name: 'Due Lead', phone: '919800000001', tags: ['VIP'], customAttributes: { status: 'Initial' } },
          { _id: 'c2', name: 'Replied Lead', phone: '919800000002', tags: ['VIP'], customAttributes: { status: 'Initial' } },
          { _id: 'c3', name: 'TooRecent Lead', phone: '919800000003', tags: ['VIP'], customAttributes: { status: 'Initial' } }
        ]);
      };

      let msgFindOneCalls = 0;
      models.Message.findOne = () => {
        msgFindOneCalls++;
        throw new Error('checkRelativeScheduledWorkflow must NOT call sequential Message.findOne inside loop');
      };

      let aggCount = 0;
      models.Message.aggregate = async (pipeline) => {
        aggCount++;
        const match = pipeline[0].$match;
        if (match.direction === 'OUTGOING') {
          return [
            { _id: '919800000001', messageId: 'm_out_1', createdAt: oldSentAt },
            { _id: '919800000002', messageId: 'm_out_2', createdAt: oldSentAt },
            { _id: '919800000003', messageId: 'm_out_3', createdAt: new Date(Date.now() - 10 * 60 * 1000) } // 10m ago < 2h
          ];
        }
        if (match.direction === 'INCOMING') {
          return [
            { _id: '919800000002', lastIncomingAt: replyAfter } // c2 replied!
          ];
        }
        return [];
      };

      let triggeredContacts = null;
      workflowOutboundRunner.runScheduledWorkflow = async (_wfId, _io, dueContacts) => {
        triggeredContacts = dueContacts;
      };

      const workflowDoc = {
        _id: new mongoose.Types.ObjectId(),
        userId,
        name: 'FollowUp',
        nodes: {
          sch_1: {
            type: 'schedule',
            next: 'sel_1',
            schedule: { frequency: 'relative', relativeAmount: 2, relativeUnit: 'hours', skipIfReplied: true }
          },
          sel_1: {
            type: 'select_leads',
            next: 'send_1',
            leadsFilter: { field: 'tags', operator: 'equals', value: 'VIP' }
          }
        }
      };

      await workflowOutboundRunner.checkRelativeScheduledWorkflow(workflowDoc, null);

      assert(lastContactFilter.tags, 'Tag equality filter must push regex condition to MongoDB Contact.find');
      assert.strictEqual(msgFindOneCalls, 0);
      assert.strictEqual(aggCount, 2, 'Expected 1 batched OUTGOING agg + 1 batched INCOMING agg');
      assert.strictEqual(triggeredContacts.length, 1);
      assert.strictEqual(triggeredContacts[0].phone, '919800000001');
      assert.strictEqual(fakeStore.get(`crm:v1:rel_flow:${workflowDoc._id}:919800000001:m_out_1`), 'EXECUTED');
      assert.strictEqual(fakeStore.get(`crm:v1:rel_flow:${workflowDoc._id}:919800000002:m_out_2`), 'SKIPPED_REPLIED');

      // 4B. External MongoClient pooling reuse & zero per-call close
      let connectCount = 0;
      let closeCount = 0;
      class FakeExtMongoClient {
        constructor(uri) { this.uri = uri; }
        async connect() { connectCount++; }
        async close() { closeCount++; }
        db() {
          return {
            collection() {
              return {
                find() { return { limit() { return { toArray: async () => [{ _id: 'd1', name: 'Order 1' }] }; } }; },
                async insertOne() { return { insertedId: 'ins_1' }; }
              };
            }
          };
        }
      }
      externalMongoPool.setMongoClientConstructor(FakeExtMongoClient);

      try {
        await externalMongoPool.clearExternalMongoPool();
        const cfg = { uri: 'mongodb://user:pass@cluster.example.com:27017/crm', collection: 'orders' };
        // Fire 2 concurrent reads + 1 sequential call -> should only connect ONCE and close ZERO times!
        const [rA, rB] = await Promise.all([
          externalMongoPool.getPooledMongoDb(cfg),
          externalMongoPool.getPooledMongoDb(cfg)
        ]);
        const rC = await externalMongoPool.getPooledMongoDb(cfg);
        assert(rA.db && rB.db && rC.db);
        assert.strictEqual(connectCount, 1, 'Concurrent/repeated calls on same external URI must reuse 1 pooled MongoClient');
        assert.strictEqual(closeCount, 0, 'Pooled MongoClient must stay open across calls');

        await externalMongoPool.evictPooledMongoClient(cfg.uri);
        assert.strictEqual(closeCount, 1);
      } finally {
        externalMongoPool.setMongoClientConstructor(null);
        await externalMongoPool.clearExternalMongoPool();
      }

      console.log('✅ Test 4 Passed: Workflow filter pushdown, batched relative scheduler, & external MongoClient pool verified');
    } finally {
      models.Contact.find = origContactFind;
      models.Message.aggregate = origMessageAgg;
      models.Message.findOne = origMessageFindOne;
      workflowOutboundRunner.runScheduledWorkflow = origRunScheduled;
    }
  }

  console.log('\n🎉 ALL PHASE 4 NODE.JS & API OPTIMIZATION TESTS PASSED!');
}

runTests()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('❌ Phase 4 test failed:', err);
    process.exit(1);
  });
