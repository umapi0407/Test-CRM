const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const mongoose = require('mongoose');
const express = require('express');
const axios = require('axios');

const { User, Template, Setting } = require('../models');
const externalApiRoutes = require('../routes/externalApi.routes');

const app = express();
app.use(express.json());
app.use('/api/external', externalApiRoutes);

async function runTests() {
  console.log('====================================================');
  console.log('  STARTING EXTERNAL TEMPLATES API COMPREHENSIVE TESTS');
  console.log('====================================================\n');

  await mongoose.connect(process.env.MONGO_URL);
  console.log('[DB] Connected to MongoDB for testing\n');

  // Start express app on ephemeral port
  const server = app.listen(0);
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}/api/external`;

  const timestamp = Date.now();
  const testApiKey = `ic_test_${timestamp}_` + Math.random().toString(36).substring(2);

  // 1. Create a mock test user
  const testUser = await User.create({
    name: 'Instagram CRM Partner User',
    email: `insta_partner_${timestamp}@example.com`,
    password: 'hashed_dummy_password',
    phone: '919876543210',
    role: 'user',
    apiKey: testApiKey,
    apiAccessKeyEnabled: true,
    status: 'active',
    featuresEnabled: {
      templates: true,
      bulkSender: true,
      automation: false,
      catalog: false,
      adsResponses: false
    }
  });

  // 2. Create sample templates for this test user
  // Template A: Document template with body parameters
  const docTemplate = await Template.create({
    userId: testUser._id,
    name: `order_invoice_doc_${timestamp}`,
    category: 'UTILITY',
    language: 'en_US',
    type: 'DOCUMENT',
    status: 'APPROVED',
    header: {
      type: 'DOCUMENT',
      text: ''
    },
    body: 'Hello {{1}},\n\nYour order {{2}} has been placed successfully for ₹{{3}}.\n\nPlease find your tax invoice attached.',
    footer: 'Intency Support Team',
    buttons: [
      { type: 'URL', text: 'Track Order', url: 'https://example.com/track/{{1}}' },
      { type: 'PHONE_NUMBER', text: 'Call Us', phoneNumber: '+919876543210' }
    ],
    components: [
      {
        type: 'HEADER',
        format: 'DOCUMENT',
        example: { header_handle: ['https://example.com/sample.pdf'] }
      },
      {
        type: 'BODY',
        text: 'Hello {{1}},\n\nYour order {{2}} has been placed successfully for ₹{{3}}.\n\nPlease find your tax invoice attached.',
        example: { body_text: [['Rahul Sharma', 'ORD-98765', '1499']] }
      }
    ]
  });

  // Template B: Text template with no parameters
  const simpleTemplate = await Template.create({
    userId: testUser._id,
    name: `welcome_simple_${timestamp}`,
    category: 'MARKETING',
    language: 'en_US',
    type: 'TEXT',
    status: 'APPROVED',
    header: {
      type: 'NONE',
      text: ''
    },
    body: 'Welcome to our VIP club! Enjoy exclusive rewards every week.',
    footer: 'Opt-out reply STOP'
  });

  // Template C: Pending template
  const pendingTemplate = await Template.create({
    userId: testUser._id,
    name: `flash_sale_pending_${timestamp}`,
    category: 'MARKETING',
    language: 'en_US',
    type: 'IMAGE',
    status: 'PENDING',
    header: {
      type: 'IMAGE'
    },
    body: 'Flash sale begins in {{1}} hours!'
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
    // --- TEST 1: Missing API Key ---
    console.log('--- TEST 1: Authentication Security ---');
    try {
      await axios.get(`${baseUrl}/templates`);
      assert(false, 'Request without key should have failed');
    } catch (err) {
      assert(err.response?.status === 401, 'Request without x-api-key rejected with 401');
    }

    // --- TEST 2: Invalid API Key ---
    try {
      await axios.get(`${baseUrl}/templates`, {
        headers: { 'x-api-key': 'ic_invalid_fake_key_12345' }
      });
      assert(false, 'Request with invalid key should have failed');
    } catch (err) {
      assert(err.response?.status === 401, 'Request with invalid x-api-key rejected with 401');
    }

    // --- TEST 3: Disabled API Key ---
    testUser.apiAccessKeyEnabled = false;
    await testUser.save();
    const cacheService = require('../services/cache.service');
    await cacheService.del(`crm:v1:apikey:${testApiKey}`);

    try {
      await axios.get(`${baseUrl}/templates`, {
        headers: { 'x-api-key': testApiKey }
      });
      assert(false, 'Request with disabled key should have failed');
    } catch (err) {
      assert(err.response?.status === 403, 'Request when apiAccessKeyEnabled=false rejected with 403');
      assert(err.response?.data?.code === 'API_ACCESS_DISABLED', 'Returns API_ACCESS_DISABLED error code');
    }

    // Re-enable API key
    testUser.apiAccessKeyEnabled = true;
    await testUser.save();
    await cacheService.del(`crm:v1:apikey:${testApiKey}`);

    // --- TEST 4: Expired Account Access Period ---
    testUser.isTimePeriodOver = true;
    await testUser.save();
    await cacheService.del(`crm:v1:apikey:${testApiKey}`);

    try {
      await axios.get(`${baseUrl}/templates`, {
        headers: { 'x-api-key': testApiKey }
      });
      assert(false, 'Request with expired account should have failed');
    } catch (err) {
      assert(err.response?.status === 403, 'Request when account is expired rejected with 403');
      assert(err.response?.data?.code === 'ACCESS_EXPIRED', 'Returns ACCESS_EXPIRED error code');
    }

    // Restore active status
    testUser.isTimePeriodOver = false;
    await testUser.save();
    await cacheService.del(`crm:v1:apikey:${testApiKey}`);

    // --- TEST 5: Fetch All Approved Templates (Default) ---
    console.log('\n--- TEST 2: Fetch Templates List ---');
    const resAll = await axios.get(`${baseUrl}/templates`, {
      headers: { 'x-api-key': testApiKey }
    });

    assert(resAll.status === 200, 'Authenticated request returns 200 OK');
    assert(resAll.data.success === true, 'Response contains success: true');
    assert(Array.isArray(resAll.data.templates), 'Response contains templates array');
    assert(resAll.data.templates.length === 2, 'Returns only APPROVED templates by default (excludes PENDING)');

    // --- TEST 6: Inspection of Document Template Structure ---
    console.log('\n--- TEST 3: Document & Header Inspection ---');
    const docTplItem = resAll.data.templates.find(t => t.name === docTemplate.name);
    assert(!!docTplItem, 'Found document template in list');
    assert(docTplItem.type === 'DOCUMENT', 'Template type correctly identified as DOCUMENT');
    assert(docTplItem.header.requiresHeaderParam === true, 'Document header requiresHeaderParam is true');
    assert(docTplItem.header.paramType === 'URL', 'Document header paramType is URL');
    assert(Array.isArray(docTplItem.header.supportedExtensions) && docTplItem.header.supportedExtensions.includes('.pdf'), 'Includes PDF in supported document extensions');
    assert(docTplItem.body.parametersCount === 3, 'Correctly identified 3 body variables ({{1}}, {{2}}, {{3}})');
    assert(docTplItem.body.sampleValues.length === 3, 'Extracted sample values from Meta component');
    assert(docTplItem.body.sampleValues[0] === 'Rahul Sharma', 'First sample value matches Meta example');
    assert(!!docTplItem.samplePayload, 'Generates samplePayload object');
    assert(docTplItem.samplePayload.templateId === docTemplate.name, 'samplePayload has correct templateId');
    assert(docTplItem.samplePayload.bodyParams.length === 3, 'samplePayload bodyParams length matches variable count');
    assert(docTplItem.samplePayload.headerParam.endsWith('.pdf'), 'samplePayload headerParam includes sample pdf url');
    assert(docTplItem.samplePayload.headerFileName === 'Sample_Invoice.pdf', 'samplePayload includes headerFileName');

    // --- TEST 7: Query Filter (status=ALL) ---
    console.log('\n--- TEST 4: Query Parameters & Filtering ---');
    const resStatusAll = await axios.get(`${baseUrl}/templates?status=ALL`, {
      headers: { 'x-api-key': testApiKey }
    });
    assert(resStatusAll.status === 200, 'Filter status=ALL returns 200 OK');
    assert(resStatusAll.data.templates.length === 3, 'Returns all 3 templates including PENDING');

    // --- TEST 8: Query Filter (type=DOCUMENT) ---
    const resDocOnly = await axios.get(`${baseUrl}/templates?type=DOCUMENT`, {
      headers: { 'x-api-key': testApiKey }
    });
    assert(resDocOnly.data.templates.length === 1, 'Filter type=DOCUMENT returns only document template');

    // --- TEST 9: Query Search ---
    const resSearch = await axios.get(`${baseUrl}/templates?search=welcome_simple`, {
      headers: { 'x-api-key': testApiKey }
    });
    assert(resSearch.data.templates.length === 1, 'Search query finds template by partial name');

    // --- TEST 10: Select Specific Template by Name ---
    console.log('\n--- TEST 5: Single Template Retrieval ---');
    const resByName = await axios.get(`${baseUrl}/templates/${docTemplate.name}`, {
      headers: { 'x-api-key': testApiKey }
    });
    assert(resByName.status === 200, 'Retrieve template by name returns 200 OK');
    assert(resByName.data.template.name === docTemplate.name, 'Retrieved template matches requested name');
    assert(resByName.data.template.header.type === 'DOCUMENT', 'Retrieved template has full header details');

    // --- TEST 11: Select Specific Template by MongoDB _id ---
    const resById = await axios.get(`${baseUrl}/templates/${docTemplate._id}`, {
      headers: { 'x-api-key': testApiKey }
    });
    assert(resById.status === 200, 'Retrieve template by MongoDB _id returns 200 OK');
    assert(resById.data.template.id === docTemplate._id.toString(), 'Retrieved template matches requested _id');

    // --- TEST 12: Non-existent Template ID (404) ---
    try {
      await axios.get(`${baseUrl}/templates/non_existent_template_xyz_999`, {
        headers: { 'x-api-key': testApiKey }
      });
      assert(false, 'Should have returned 404');
    } catch (err) {
      assert(err.response?.status === 404, 'Non-existent template returns 404 Not Found');
    }

    console.log('\n====================================================');
    console.log(`  ALL ${total} TESTS PASSED SUCCESSFULLY! (${passed}/${total})`);
    console.log('====================================================\n');
  } finally {
    // Cleanup test data
    console.log('[CLEANUP] Cleaning up test records from database...');
    server.close();
    await Template.deleteMany({ userId: testUser._id });
    await User.deleteOne({ _id: testUser._id });
    const cacheService = require('../services/cache.service');
    await cacheService.del(`crm:v1:apikey:${testApiKey}`);
    await mongoose.disconnect();
    console.log('[CLEANUP] Disconnected cleanly.\n');
    process.exit(0);
  }
}

runTests().catch(err => {
  console.error('[TEST ERROR]', err);
  process.exit(1);
});
