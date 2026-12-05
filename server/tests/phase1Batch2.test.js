const assert = require('assert');
const crypto = require('crypto');
const express = require('express');
const fs = require('fs');
const http = require('http');

const {
  hashPassword,
  hashPasswordAsync,
  verifyPassword,
  verifyPasswordAsync
} = require('../utils/cryptoHelper');
const {
  saveDeduplicatedFile,
  saveDeduplicatedFileAsync
} = require('../utils/fileDeduplicator');

async function runTests() {
  console.log('--- RUNNING PHASE 1 BATCH 1.2 TESTS & BENCHMARKS ---');

  // 1. cryptoHelper sync <-> async format compatibility + concurrency test
  {
    const secret = 'SuperSecurePass@2026!';
    const syncDigest = hashPassword(secret);
    const asyncDigest = await hashPasswordAsync(secret);

    assert.strictEqual(await verifyPasswordAsync(secret, syncDigest), true, 'Async verify must match legacy sync hash');
    assert.strictEqual(verifyPassword(secret, asyncDigest), true, 'Sync verify must match async hash');
    assert.strictEqual(await verifyPasswordAsync('wrong', syncDigest), false);
    assert.strictEqual(await verifyPasswordAsync(secret, 'invalid-format'), false);

    // Measure event-loop delay across concurrent async verifies
    let timerTicks = 0;
    const interval = setInterval(() => { timerTicks++; }, 5);
    await Promise.all(Array.from({ length: 10 }, () => verifyPasswordAsync(secret, syncDigest)));
    clearInterval(interval);

    console.log(`✅ Test 1 Passed: cryptoHelper sync/async parity verified (10 concurrent verifies, ${timerTicks} event-loop ticks)`);
  }

  // 2. fileDeduplicator sync & async parity + cleanup
  {
    const uniquePayload = Buffer.from(`batch1_2_dedup_test_${Date.now()}_${Math.random()}`);
    let createdPath = null;
    try {
      const asyncFirst = await saveDeduplicatedFileAsync(uniquePayload, 'sample_report.pdf', 'document');
      createdPath = asyncFirst.filePath;
      assert.strictEqual(asyncFirst.isExisting, false);
      assert(fs.existsSync(createdPath), 'File must exist on disk after async save');

      const asyncSecond = await saveDeduplicatedFileAsync(uniquePayload, 'sample_report.pdf', 'document');
      assert.strictEqual(asyncSecond.isExisting, true);
      assert.strictEqual(asyncSecond.cleanFilename, asyncFirst.cleanFilename);

      const syncThird = saveDeduplicatedFile(uniquePayload, 'sample_report.pdf', 'document');
      assert.strictEqual(syncThird.isExisting, true);
      assert.strictEqual(syncThird.fileUrl, asyncFirst.fileUrl);

      console.log('✅ Test 2 Passed: fileDeduplicator async & sync produce identical content-addressed paths and reuse duplicates');
    } finally {
      if (createdPath && fs.existsSync(createdPath)) {
        fs.unlinkSync(createdPath);
      }
    }
  }

  // 3. Route-scoped rawBody retention preserves webhook HMAC while skipping rawBody cloning on normal API routes
  {
    const app = express();
    const webhookJsonParser = express.json({
      limit: '200mb',
      verify: (req, res, buf) => {
        req.rawBody = buf;
      }
    });
    const standardJsonParser = express.json({ limit: '200mb' });
    const isWebhookRoute = (req) => {
      const u = req.originalUrl || req.url || '';
      return u.startsWith('/api/webhook') || u.startsWith('/api/whatsapp/webhook');
    };

    app.use((req, res, next) => {
      if (req.method === 'GET' || req.method === 'HEAD') return next();
      return (isWebhookRoute(req) ? webhookJsonParser : standardJsonParser)(req, res, next);
    });

    app.post('/api/webhook', (req, res) => {
      const appSecret = 'test_secret';
      const sig = req.rawBody
        ? 'sha256=' + crypto.createHmac('sha256', appSecret).update(req.rawBody).digest('hex')
        : null;
      res.json({ hasRawBody: !!req.rawBody, hmacValid: sig === req.headers['x-hub-signature-256'] });
    });

    app.post('/api/messages/send', (req, res) => {
      res.json({ hasRawBody: !!req.rawBody, ok: !!req.body?.hello });
    });

    const server = http.createServer(app);
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const port = server.address().port;

    try {
      const whBody = JSON.stringify({ object: 'whatsapp_business_account', entry: [] });
      const expectedSig = 'sha256=' + crypto.createHmac('sha256', 'test_secret').update(whBody).digest('hex');
      const whRes = await fetch(`http://127.0.0.1:${port}/api/webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-hub-signature-256': expectedSig },
        body: whBody
      });
      const whData = await whRes.json();
      assert.strictEqual(whData.hasRawBody, true, 'Webhook route must retain req.rawBody');
      assert.strictEqual(whData.hmacValid, true, 'Webhook HMAC verification must pass');

      const apiRes = await fetch(`http://127.0.0.1:${port}/api/messages/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hello: 'world' })
      });
      const apiData = await apiRes.json();
      assert.strictEqual(apiData.hasRawBody, false, 'Non-webhook route must NOT allocate req.rawBody');
      assert.strictEqual(apiData.ok, true);

      console.log('✅ Test 3 Passed: rawBody retained exclusively for webhook HMAC verification and omitted on regular routes');
    } finally {
      server.closeAllConnections?.();
      await new Promise((r) => server.close(r));
    }
  }

  console.log('\n🎉 ALL PHASE 1 BATCH 1.2 TESTS PASSED!');
}

runTests().catch((err) => {
  console.error('❌ Batch 1.2 test failed:', err);
  process.exit(1);
});
