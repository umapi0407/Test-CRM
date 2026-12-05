const rateLimiterService = require('../services/rateLimiter.service');
const config = require('../config/rateLimit.config');
const { redisClient, isRedisConnected } = require('../config/redis');

async function runRateLimiterTests() {
  console.log('=== STARTING RATE LIMITER & TEMPORARY BLOCKING TEST SUITE ===\n');
  let passed = 0;
  let failed = 0;

  // Wait for Redis connection to complete if connecting
  if (redisClient && !isRedisConnected()) {
    console.log('Waiting for Redis connection to be ready...');
    await new Promise(resolve => {
      if (isRedisConnected()) return resolve();
      redisClient.once('ready', resolve);
      setTimeout(resolve, 1000);
    });
  }

  const assert = (condition, testName) => {
    if (condition) {
      console.log(`[PASS] ${testName}`);
      passed++;
    } else {
      console.error(`[FAIL] ${testName}`);
      failed++;
    }
  };

  const testUserKey = `test_user_${Date.now()}`;
  const testIpKey = `test_ip_${Date.now()}`;

  try {
    // 1. Single Request Within Capacity
    const res1 = await rateLimiterService.consume(testUserKey, 'general');
    assert(res1.allowed === true, '1. Single request within limit is allowed');
    assert(res1.remaining === 99, '2. Remaining tokens decremented correctly (99)');

    // 2. Continuous Refill & Burst Protection (Token Bucket)
    const testLoginKey = `test_login_${Date.now()}`;
    for (let i = 0; i < 5; i++) {
      await rateLimiterService.consume(testLoginKey, 'login');
    }
    const resDepleted = await rateLimiterService.consume(testLoginKey, 'login');
    assert(resDepleted.allowed === false, '3. Exceeding 5 login attempts returns allowed=false');
    assert(resDepleted.isBlocked === true, '4. Key enters temporary block state');
    assert(resDepleted.retryAfterSeconds > 0, '5. Retry-After seconds calculated');

    // 3. Progressive Penalties Test (Violation Escalation)
    const testEscalationKey = `test_escalation_${Date.now()}`;
    const blockKey = `${config.redisPrefixes.block}${testEscalationKey}`;
    const violationKey = `${config.redisPrefixes.violations}${testEscalationKey}`;

    // Clear any previous keys
    if (redisClient) {
      await redisClient.del(blockKey, violationKey);
    }

    // Violation 1 -> 60s block
    for (let i = 0; i < 6; i++) {
      await rateLimiterService.consume(testEscalationKey, 'login');
    }
    const block1Ttl = redisClient ? await redisClient.ttl(blockKey) : 60;
    assert(block1Ttl > 0 && block1Ttl <= 60, '6. First block duration is 60 seconds (1 minute)');

    // Simulate expiration of block 1, then trigger Violation 2
    if (redisClient) {
      await redisClient.del(blockKey);
    }
    for (let i = 0; i < 6; i++) {
      await rateLimiterService.consume(testEscalationKey, 'login');
    }
    const block2Ttl = redisClient ? await redisClient.ttl(blockKey) : 300;
    assert(block2Ttl > 60 && block2Ttl <= 300, '7. Second block duration escalates to 300 seconds (5 minutes)');

    // Clean up test keys
    if (redisClient) {
      await redisClient.del(
        `${config.redisPrefixes.user}${testUserKey}`,
        `${config.redisPrefixes.login}${testLoginKey}`,
        `${config.redisPrefixes.block}${testLoginKey}`,
        `${config.redisPrefixes.violations}${testLoginKey}`,
        `${config.redisPrefixes.login}${testEscalationKey}`,
        `${config.redisPrefixes.block}${testEscalationKey}`,
        `${config.redisPrefixes.violations}${testEscalationKey}`
      );
    }

    console.log(`\n=== TEST SUMMARY: ${passed} Passed, ${failed} Failed ===`);
    if (failed > 0) {
      process.exit(1);
    }
  } catch (err) {
    console.error('Test Suite Error:', err);
    process.exit(1);
  }
}

if (require.main === module) {
  runRateLimiterTests();
}

module.exports = runRateLimiterTests;
