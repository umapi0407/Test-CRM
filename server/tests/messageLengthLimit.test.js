const assert = require('assert');
const path = require('path');

// Mock config/redis before requiring message.controller so tests run cleanly offline
const redisConfigPath = require.resolve(path.join(__dirname, '../config/redis'));
require.cache[redisConfigPath] = {
  id: redisConfigPath,
  filename: redisConfigPath,
  loaded: true,
  exports: {
    redisClient: { get: async () => null, set: async () => 'OK', del: async () => 1 },
    isRedisConnected: () => false,
    checkRedisHealth: async () => ({ status: 'down' })
  }
};

const messageController = require('../controllers/message.controller');

function createMockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    }
  };
}

async function runTests() {
  console.log('--- RUNNING MESSAGE LENGTH LIMIT TESTS ---');

  // Test 1: Rejects text longer than 4000 characters
  {
    const req = {
      body: { phone: '919876543210', text: 'a'.repeat(4001) },
      user: { _id: '6a4648511e86158dab8db3ca' }
    };
    const res = createMockRes();
    await messageController.sendMessage(req, res);
    assert.strictEqual(res.statusCode, 400);
    assert.strictEqual(res.body.error, 'Message text cannot exceed 4000 characters');
    console.log('✅ Test 1 Passed: Rejects 4001-character message with HTTP 400');
  }

  // Test 2: Allows exactly 4000 characters past length validation
  {
    const req = {
      body: { phone: 'invalid', text: 'a'.repeat(4000) },
      user: { _id: '6a4648511e86158dab8db3ca' }
    };
    const res = createMockRes();
    await messageController.sendMessage(req, res);
    assert.strictEqual(res.statusCode, 400);
    assert.notStrictEqual(res.body.error, 'Message text cannot exceed 4000 characters');
    assert.ok(res.body.error.includes('Invalid phone number format'));
    console.log('✅ Test 2 Passed: Allows 4000-character message past length guard');
  }

  // Test 3: Handles non-string/missing text when file is attached
  {
    const req = {
      body: { phone: 'invalid', file: { filename: 'doc.pdf' } },
      user: { _id: '6a4648511e86158dab8db3ca' }
    };
    const res = createMockRes();
    await messageController.sendMessage(req, res);
    assert.strictEqual(res.statusCode, 400);
    assert.ok(res.body.error.includes('Invalid phone number format'));
    console.log('✅ Test 3 Passed: Allows attachment-only payload without text');
  }

  console.log('--- ALL MESSAGE LENGTH LIMIT TESTS PASSED (3/3) ---');
}

runTests().catch((err) => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
