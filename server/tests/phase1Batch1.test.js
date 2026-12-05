const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const axios = require('axios');

const urlHelper = require('../utils/urlHelper');
const webhookLogger = require('../utils/webhookLogger');
const initMetaAxiosLogger = require('../utils/metaAxiosLogger');

async function runTests() {
  console.log('--- RUNNING PHASE 1 BATCH 1.1 TESTS & BENCHMARKS ---');

  // 1. urlHelper caching, dedup & cooldown tests
  {
    const origGet = axios.get;
    const origPublicUrl = process.env.PUBLIC_URL;
    delete process.env.PUBLIC_URL;
    urlHelper._resetCacheForTests();

    let httpCalls = 0;
    axios.get = async () => {
      httpCalls++;
      await new Promise((r) => setTimeout(r, 25));
      return {
        data: {
          tunnels: [{ proto: 'https', public_url: 'https://cached-ngrok.example.com' }]
        }
      };
    };

    try {
      // 20 concurrent calls should result in only 1 upstream ngrok probe
      const results = await Promise.all(
        Array.from({ length: 20 }, () => urlHelper.getPublicBaseUrl({ headers: {} }))
      );
      assert.strictEqual(httpCalls, 1, 'Expected concurrent calls to deduplicate into 1 ngrok probe');
      results.forEach((r) => assert.strictEqual(r, 'https://cached-ngrok.example.com'));

      // Benchmark 500 cached lookups vs simulated uncached probes
      const startNs = process.hrtime.bigint();
      for (let i = 0; i < 500; i++) {
        await urlHelper.getPublicBaseUrl({ headers: {} });
      }
      const cachedMs = Number(process.hrtime.bigint() - startNs) / 1e6;
      assert.strictEqual(httpCalls, 1, 'Cached TTL calls must not re-probe ngrok');

      // Failure cooldown test
      urlHelper._resetCacheForTests();
      let failCalls = 0;
      axios.get = async () => {
        failCalls++;
        const err = new Error('connect ECONNREFUSED 127.0.0.1:4040');
        err.code = 'ECONNREFUSED';
        throw err;
      };

      const hostReq = { secure: true, headers: { host: 'crm.intency.in' } };
      assert.strictEqual(await urlHelper.getPublicBaseUrl(hostReq), 'https://crm.intency.in');
      assert.strictEqual(await urlHelper.getPublicBaseUrl({ headers: {} }), 'http://localhost:5000');
      assert.strictEqual(failCalls, 1, 'Failure cooldown must skip repeated unreachable 4040 probes');

      // PUBLIC_URL takes precedence with zero HTTP probes
      process.env.PUBLIC_URL = 'https://prod-api.intency.in';
      assert.strictEqual(await urlHelper.getPublicBaseUrl(hostReq), 'https://prod-api.intency.in');
      assert.strictEqual(failCalls, 1);

      console.log(`✅ Test 1 Passed: urlHelper deduplicated 20 concurrent probes & served 500 cached calls in ${cachedMs.toFixed(2)}ms (1 HTTP call total)`);
    } finally {
      axios.get = origGet;
      if (origPublicUrl === undefined) delete process.env.PUBLIC_URL;
      else process.env.PUBLIC_URL = origPublicUrl;
      urlHelper._resetCacheForTests();
    }
  }

  // 2. webhookLogger async non-blocking 50-entry ring buffer + env gate tests
  {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-crm-whlog-'));
    const tmpLogFile = path.join(tmpDir, 'webhook_payload_log.json');
    const origFlag = process.env.ENABLE_WEBHOOK_PAYLOAD_LOG;
    const origDev = process.env.DEVELOPMENT;

    try {
      webhookLogger._resetLoggerForTests(tmpLogFile);

      // Disabled when flag=false
      process.env.ENABLE_WEBHOOK_PAYLOAD_LOG = 'false';
      webhookLogger.logWebhookPayload({ entry: [{ id: 'ignored' }] });
      await webhookLogger._flushForTests();
      assert.strictEqual(fs.existsSync(tmpLogFile), false, 'Should not create log file when disabled');

      // Enabled when flag=true, non-blocking sync invocation & capped at 50 entries
      process.env.ENABLE_WEBHOOK_PAYLOAD_LOG = 'true';
      const syncStartNs = process.hrtime.bigint();
      for (let i = 1; i <= 60; i++) {
        webhookLogger.logWebhookPayload({ seq: i, data: 'x'.repeat(500) });
      }
      const enqueueMs = Number(process.hrtime.bigint() - syncStartNs) / 1e6;

      await webhookLogger._flushForTests();
      const saved = JSON.parse(fs.readFileSync(tmpLogFile, 'utf8'));
      assert.strictEqual(saved.length, 50, 'Ring buffer must cap at 50 entries');
      assert.strictEqual(saved[0].payload.seq, 11);
      assert.strictEqual(saved[49].payload.seq, 60);

      console.log(`✅ Test 2 Passed: webhookLogger queued 60 payloads non-blocking in ${enqueueMs.toFixed(2)}ms and persisted latest 50 entries`);
    } finally {
      webhookLogger._resetLoggerForTests();
      if (origFlag === undefined) delete process.env.ENABLE_WEBHOOK_PAYLOAD_LOG;
      else process.env.ENABLE_WEBHOOK_PAYLOAD_LOG = origFlag;
      if (origDev === undefined) delete process.env.DEVELOPMENT;
      else process.env.DEVELOPMENT = origDev;
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }

  // 3. metaAxiosLogger token masking, payload truncation & env toggle
  {
    const origMetaLogs = process.env.ENABLE_META_API_LOGS;
    const origDev = process.env.DEVELOPMENT;
    try {
      assert.strictEqual(initMetaAxiosLogger.maskToken('Bearer 1234567890abcdefg'), 'Bearer 1234567890...cdefg');
      assert.strictEqual(initMetaAxiosLogger.maskToken('Bearer short'), 'Bearer ***');

      process.env.ENABLE_META_API_LOGS = 'false';
      assert.strictEqual(initMetaAxiosLogger.isMetaApiVerboseLogsEnabled(), false);

      process.env.ENABLE_META_API_LOGS = 'true';
      assert.strictEqual(initMetaAxiosLogger.isMetaApiVerboseLogsEnabled(), true);

      const largeObj = { data: 'A'.repeat(5000) };
      const bounded = initMetaAxiosLogger.formatBoundedJson(largeObj, 200);
      assert(bounded.includes('[truncated '), 'Large payloads must be bounded in logs');
      assert(bounded.length < 300);

      console.log('✅ Test 3 Passed: metaAxiosLogger token masking, env gating, and bounded formatting verified');
    } finally {
      if (origMetaLogs === undefined) delete process.env.ENABLE_META_API_LOGS;
      else process.env.ENABLE_META_API_LOGS = origMetaLogs;
      if (origDev === undefined) delete process.env.DEVELOPMENT;
      else process.env.DEVELOPMENT = origDev;
    }
  }

  console.log('\n🎉 ALL PHASE 1 BATCH 1.1 TESTS PASSED!');
}

runTests().catch((err) => {
  console.error('❌ Batch 1.1 test failed:', err);
  process.exit(1);
});
