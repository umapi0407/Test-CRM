const assert = require('assert');
const express = require('express');
const http = require('http');

const {
  perfContextMiddleware,
  getPerfSnapshot,
  resetPerfStatsForTests
} = require('../middleware/perfMonitor');

async function runTests() {
  console.log('--- RUNNING PHASE 1 BATCH 1.3 TESTS ---');

  resetPerfStatsForTests();

  const app = express();
  app.use(perfContextMiddleware);

  let stringifyCalls = 0;
  app.get('/api/test-json/:id', (req, res) => {
    const payload = { ok: true, items: [1, 2, 3] };
    res.json(payload);
  });

  app.get('/api/test-send-obj', (req, res) => {
    const payload = {
      toJSON() {
        stringifyCalls++;
        return { message: 'via res.send(obj)' };
      }
    };
    res.send(payload);
  });

  app.get('/api/test-error', (req, res) => {
    res.status(500).json({ error: 'boom' });
  });

  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;

  try {
    const res1 = await fetch(`http://127.0.0.1:${port}/api/test-json/6a4648511e86158dab8db3ca`);
    assert.strictEqual(res1.status, 200);
    assert(res1.headers.get('server-timing'), 'Server-Timing must be set for res.json');
    assert(Number(res1.headers.get('x-payload-bytes')) > 0);

    const res2 = await fetch(`http://127.0.0.1:${port}/api/test-send-obj`);
    const data2 = await res2.json();
    assert.strictEqual(data2.message, 'via res.send(obj)');
    assert.strictEqual(stringifyCalls, 1, 'res.send(object) must serialize payload only once');
    assert(res2.headers.get('server-timing'), 'Server-Timing must still be set for res.send(object)');
    assert(Number(res2.headers.get('x-payload-bytes')) > 0);

    const res3 = await fetch(`http://127.0.0.1:${port}/api/test-error`);
    assert.strictEqual(res3.status, 500);

    await new Promise((r) => setTimeout(r, 25));

    const snap = getPerfSnapshot();
    assert(snap.memory.rssMB > 0 && snap.memory.heapUsedMB > 0);
    assert(snap.eventLoopDelayMs && typeof snap.eventLoopDelayMs.p95Ms === 'number');
    assert.strictEqual(snap.routes['GET /api/test-json/:id'].count, 1);
    assert.strictEqual(snap.routes['GET /api/test-error'].errors5xx, 1);

    console.log('✅ Test 1 Passed: res.send(obj) serializes once; route histograms & event-loop delay captured:', JSON.stringify(snap.routes));
  } finally {
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
  }

  console.log('\n🎉 ALL PHASE 1 BATCH 1.3 TESTS PASSED!');
}

runTests().catch((err) => {
  console.error('❌ Batch 1.3 test failed:', err);
  process.exit(1);
});
