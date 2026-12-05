const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const mongoose = require('mongoose');
const express = require('express');
const axios = require('axios');

const { User, Template } = require('../models');
const externalApiRoutes = require('../routes/externalApi.routes');
const errorHandler = require('../middleware/errorHandler');

const app = express();

// Body Parser matching index.js
app.use((req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD') {
    req.body = req.body || {};
    return next();
  }
  return express.json({
    limit: '200mb',
    verify: (req, res, buf) => {
      req.rawBody = buf;
    }
  })(req, res, next);
});

// JSON parse error handler matching index.js
app.use((err, req, res, next) => {
  if (err instanceof SyntaxError && (err.status === 400 || err.statusCode === 400) && 'body' in err) {
    return res.status(400).json({
      success: false,
      code: 'INVALID_JSON_BODY',
      error: `Invalid JSON payload in request body: ${err.message}. Please check your JSON syntax (use double quotes for property names and strings).`
    });
  }
  next(err);
});

app.use('/api/external', externalApiRoutes);
app.use(errorHandler);

async function runTests() {
  console.log('========================================================');
  console.log('  STARTING JSON BODY-PARSER RESILIENCE TESTS');
  console.log('========================================================\n');

  await mongoose.connect(process.env.MONGO_URL);
  console.log('[DB] Connected to MongoDB');

  const server = app.listen(0);
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}/api/external`;

  const timestamp = Date.now();
  const testApiKey = `ic_test_${timestamp}_` + Math.random().toString(36).substring(2);

  const testUser = await User.create({
    name: 'Body Parser Test User',
    email: `bp_test_${timestamp}@example.com`,
    password: 'dummy_password',
    phone: '919876543210',
    role: 'user',
    apiKey: testApiKey,
    apiAccessKeyEnabled: true,
    status: 'active',
    featuresEnabled: { templates: true }
  });

  const testTemplate = await Template.create({
    userId: testUser._id,
    name: `bp_template_${timestamp}`,
    category: 'MARKETING',
    language: 'en_US',
    type: 'TEXT',
    status: 'APPROVED',
    body: 'Hello World'
  });

  let passed = 0;
  let total = 0;

  function assert(condition, message) {
    total++;
    if (condition) {
      passed++;
      console.log(`✅ [PASS] Test ${total}: ${message}`);
    } else {
      console.error(`❌ [FAIL] Test ${total}: ${message}`);
      throw new Error(`Test assertion failed: ${message}`);
    }
  }

  try {
    // --- TEST 1: GET request with malformed JSON body ---
    // (This was the exact error reported by user: GET with bad JSON in Postman/client)
    console.log('\n--- TEST 1: GET with Malformed Body ---');
    const malformedBody = "{\n  unquoted_key: 'single_quotes',\n  trailing_comma: true,\n}";
    const resGetMalformed = await axios.request({
      method: 'GET',
      url: `${baseUrl}/templates`,
      headers: {
        'x-api-key': testApiKey,
        'Content-Type': 'application/json'
      },
      data: malformedBody,
      validateStatus: () => true
    });

    assert(resGetMalformed.status === 200, 'GET request with malformed JSON body returns 200 OK (does NOT crash body-parser)');
    assert(resGetMalformed.data.success === true, 'Response contains success: true');
    assert(resGetMalformed.data.templates.length === 1, 'Templates list returned cleanly');

    // --- TEST 2: GET request with Content-Type application/json and empty body ---
    console.log('\n--- TEST 2: GET with Empty Body & Content-Type ---');
    const resGetEmpty = await axios.request({
      method: 'GET',
      url: `${baseUrl}/templates`,
      headers: {
        'x-api-key': testApiKey,
        'Content-Type': 'application/json'
      },
      validateStatus: () => true
    });
    assert(resGetEmpty.status === 200, 'GET with Content-Type application/json returns 200 OK');

    // --- TEST 3: POST request with malformed JSON body ---
    console.log('\n--- TEST 3: POST with Malformed Body ---');
    const resPostMalformed = await axios.request({
      method: 'POST',
      url: `${baseUrl}/send-template`,
      headers: {
        'x-api-key': testApiKey,
        'Content-Type': 'application/json'
      },
      data: "{ bad_json: true, }",
      validateStatus: () => true
    });
    assert(resPostMalformed.status === 400, 'POST request with malformed JSON body returns 400 Bad Request');
    assert(resPostMalformed.data.code === 'INVALID_JSON_BODY', 'Returns clean INVALID_JSON_BODY error code');

    console.log('\n========================================================');
    console.log(`  ALL ${total} TESTS PASSED SUCCESSFULLY! (${passed}/${total})`);
    console.log('========================================================\n');
  } finally {
    server.close();
    await Template.deleteMany({ userId: testUser._id });
    await User.deleteOne({ _id: testUser._id });
    await mongoose.disconnect();
    process.exit(0);
  }
}

runTests().catch(err => {
  console.error('[TEST ERROR]', err);
  process.exit(1);
});

