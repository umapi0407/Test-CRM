const assert = require('assert');
const EventEmitter = require('events');
const http = require('http');
const path = require('path');

// Mock config/redis before requiring redis.service so tests run cleanly offline
const redisConfigPath = require.resolve(path.join(__dirname, '../config/redis'));
require.cache[redisConfigPath] = {
  id: redisConfigPath,
  filename: redisConfigPath,
  loaded: true,
  exports: {
    redisClient: {
      get: async () => JSON.stringify({ ok: true }),
      ping: async () => 'PONG'
    },
    isRedisConnected: () => true,
    checkRedisHealth: async () => ({ status: 'up' })
  }
};

const express = require('express');
const morgan = require('morgan');
const {
  perfContextMiddleware,
  createMorganPerfMiddleware,
  isMorganLoggingEnabled,
  sanitizeRoutePath,
  recordMongoQuery
} = require('../middleware/perfMonitor');
const { attachMongoCommandMonitor } = require('../utils/mongoPerfPlugin');
const redisService = require('../services/redis.service');

async function runTests() {
  console.log('--- RUNNING MORGAN & PERF MONITOR TESTS ---');

  // Test 1: Route sanitization masks phone numbers, ObjectIds, and strips query strings
  {
    const reqPhone = { originalUrl: '/api/messages/919876543210?token=secret123&search=Umang' };
    assert.strictEqual(sanitizeRoutePath(reqPhone), '/api/messages/:phone');

    const reqId = { originalUrl: '/api/contacts/6a4648511e86158dab8db3ca?foo=bar' };
    assert.strictEqual(sanitizeRoutePath(reqId), '/api/contacts/:id');

    const reqMatched = { baseUrl: '/api/chats', route: { path: '/:phone/clear' }, originalUrl: '/api/chats/+919876543210/clear' };
    assert.strictEqual(sanitizeRoutePath(reqMatched), '/api/chats/:phone/clear');
    console.log('✅ Test 1 Passed: Sanitizer masks phones, ObjectIds, and strips query strings');
  }

  // Test 2: MongoDB command monitor tracks non-internal commands and ignores ping/hello
  {
    const fakeClient = new EventEmitter();
    attachMongoCommandMonitor(fakeClient);

    await new Promise((resolve) => {
      const { perfStorage } = require('../middleware/perfMonitor');
      const store = { startNs: process.hrtime.bigint(), mongoMs: 0, dbQueries: 0, redisMs: 0, redisOps: 0, jsonMs: 0, payloadBytes: 0 };
      perfStorage.run(store, () => {
        // Ignored internal ping
        fakeClient.emit('commandStarted', { requestId: 1, commandName: 'ping' });
        fakeClient.emit('commandSucceeded', { requestId: 1, duration: 5 });

        // Tracked find & aggregate
        fakeClient.emit('commandStarted', { requestId: 2, commandName: 'find' });
        fakeClient.emit('commandSucceeded', { requestId: 2, duration: 42.5 });

        fakeClient.emit('commandStarted', { requestId: 3, commandName: 'aggregate' });
        fakeClient.emit('commandSucceeded', { requestId: 3, duration: 110.25 });

        assert.strictEqual(store.dbQueries, 2);
        assert.strictEqual(Number(store.mongoMs.toFixed(2)), 152.75);
        resolve();
      });
    });
    console.log('✅ Test 2 Passed: MongoDB command monitor tracks query count & execution time');
  }

  // Test 3: End-to-end Express + Morgan + Redis + MongoDB + Server-Timing headers + PII scrubbing + ENABLE_MORGAN_LOGS toggle
  {
    const origEnvVal = process.env.ENABLE_MORGAN_LOGS;
    process.env.ENABLE_MORGAN_LOGS = 'true';
    assert.strictEqual(isMorganLoggingEnabled(), true);

    const app = express();
    app.use(perfContextMiddleware);

    // Capture morgan output cleanly via stream override on a test morgan instance
    const morganLines = [];
    const origStreamWrite = morgan.compile;
    assert(typeof origStreamWrite === 'function');

    // Also attach standard createMorganPerfMiddleware and spy console/stdout briefly
    const captureMiddleware = (req, res, next) => {
      const origWrite = process.stdout.write;
      process.stdout.write = (chunk, ...rest) => {
        const str = String(chunk);
        if (str.includes('[PERF]')) {
          morganLines.push(str.trim());
        }
        return origWrite.call(process.stdout, chunk, ...rest);
      };
      res.on('finish', () => {
        // Restore after morgan finishes (morgan runs on finish too, so restore after next tick)
        setTimeout(() => { process.stdout.write = origWrite; }, 20);
      });
      next();
    };

    app.use(captureMiddleware);
    app.use(createMorganPerfMiddleware(morgan));

    app.get('/api/messages/:phone', async (req, res) => {
      await redisService.get('crm:v1:test:key');
      recordMongoQuery(18.5);
      res.json({ secretCustomerBody: 'DO_NOT_LOG_THIS_MESSAGE', count: 1 });
    });

    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;

    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/messages/919876543210?access_token=SUPER_SECRET`);
      const body = await response.json();
      assert.strictEqual(body.count, 1);

      const serverTiming = response.headers.get('server-timing');
      const dbQueriesHeader = response.headers.get('x-db-queries');
      const payloadBytesHeader = response.headers.get('x-payload-bytes');

      assert(serverTiming && serverTiming.includes('mongo;dur=18.50'), `Expected mongo timing, got: ${serverTiming}`);
      assert(serverTiming.includes('redis;dur='), `Expected redis timing, got: ${serverTiming}`);
      assert(serverTiming.includes('total;dur='), `Expected total timing, got: ${serverTiming}`);
      assert.strictEqual(dbQueriesHeader, '1');
      assert(Number(payloadBytesHeader) > 0);

      await new Promise((r) => setTimeout(r, 50));

      assert.strictEqual(morganLines.length, 1, 'Morgan must log exactly 1 [PERF] line when ENABLE_MORGAN_LOGS=true');
      const line = morganLines[0];
      assert(line.includes('/api/messages/:phone'), `Route must be sanitized, got: ${line}`);
      assert(line.includes('mongo: 18.50ms [1 queries]'), `Mongo breakdown missing, got: ${line}`);
      assert(line.includes('[1 ops]'), `Redis ops missing, got: ${line}`);
      assert(!line.includes('919876543210'), 'Phone number must NOT appear in log');
      assert(!line.includes('SUPER_SECRET'), 'Query token must NOT appear in log');
      assert(!line.includes('DO_NOT_LOG_THIS_MESSAGE'), 'Message content must NOT appear in log');

      console.log('✅ Test 3 Passed: Express + Morgan emitted sanitized [PERF] log & Server-Timing headers when ENABLE_MORGAN_LOGS=true');
      console.log('   Sample Morgan output:', line);

      // Test 4: ENABLE_MORGAN_LOGS=false and unset suppress Morgan output while keeping Server-Timing intact
      morganLines.length = 0;
      process.env.ENABLE_MORGAN_LOGS = 'false';
      assert.strictEqual(isMorganLoggingEnabled(), false);

      const resOff = await fetch(`http://127.0.0.1:${port}/api/messages/919876543210`);
      await resOff.json();
      await new Promise((r) => setTimeout(r, 50));
      assert.strictEqual(morganLines.length, 0, 'Morgan must NOT log when ENABLE_MORGAN_LOGS=false');

      delete process.env.ENABLE_MORGAN_LOGS;
      assert.strictEqual(isMorganLoggingEnabled(), false);

      const resUnset = await fetch(`http://127.0.0.1:${port}/api/messages/919876543210`);
      await resUnset.json();
      await new Promise((r) => setTimeout(r, 50));
      assert.strictEqual(morganLines.length, 0, 'Morgan must NOT log when ENABLE_MORGAN_LOGS is unset');

      console.log('✅ Test 4 Passed: Morgan logs are suppressed when ENABLE_MORGAN_LOGS=false or unset');
    } finally {
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
      if (origEnvVal === undefined) delete process.env.ENABLE_MORGAN_LOGS;
      else process.env.ENABLE_MORGAN_LOGS = origEnvVal;
    }
  }

  console.log('\n🎉 ALL 4 PERF MONITOR TESTS PASSED!');
  process.exit(0);
}

runTests().catch((err) => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
