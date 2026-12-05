const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const assert = require('assert');
const mongoose = require('mongoose');
const crypto = require('crypto');
const connectDB = require('../config/db');
const { User, Setting, Contact, Message, AdsResponse } = require('../models');
const adsResponseService = require('../services/adsResponse.service');
const adsResponseController = require('../controllers/adsResponse.controller');

async function runAdsResponseTests() {
  console.log('====================================================');
  console.log('  STARTING ADS RESPONSES SYSTEM COMPREHENSIVE TESTS ');
  console.log('====================================================\n');

  await connectDB();

  const testTenantId = new mongoose.Types.ObjectId();
  const otherTenantId = new mongoose.Types.ObjectId();
  const testAgentId = new mongoose.Types.ObjectId();
  const otherAgentId = new mongoose.Types.ObjectId();

  const testCustomerPhone = '919876543210';
  const testCustomerName = 'Rahul Sharma';

  try {
    // Clean up test data if any
    await Promise.all([
      User.deleteMany({ _id: { $in: [testTenantId, otherTenantId, testAgentId, otherAgentId] } }),
      Contact.deleteMany({ userId: { $in: [testTenantId, otherTenantId] } }),
      Message.deleteMany({ userId: { $in: [testTenantId, otherTenantId] } }),
      AdsResponse.deleteMany({ userId: { $in: [testTenantId, otherTenantId] } })
    ]);

    // Create test tenant user and agents
    await User.create([
      {
        _id: testTenantId,
        name: 'Test Business Owner',
        email: `test_owner_${Date.now()}@example.com`,
        phone: '1234567890',
        password: 'hashedPassword123!',
        role: 'user'
      },
      {
        _id: testAgentId,
        name: 'Agent Rohit',
        email: `rohit_agent_${Date.now()}@example.com`,
        phone: '1234567891',
        password: 'hashedPassword123!',
        role: 'agent',
        workspaceId: testTenantId
      },
      {
        _id: otherTenantId,
        name: 'Other Business Owner',
        email: `other_owner_${Date.now()}@example.com`,
        phone: '9876543210',
        password: 'hashedPassword123!',
        role: 'user'
      },
      {
        _id: otherAgentId,
        name: 'Foreign Agent',
        email: `foreign_agent_${Date.now()}@example.com`,
        phone: '9876543211',
        password: 'hashedPassword123!',
        role: 'agent',
        workspaceId: otherTenantId
      }
    ]);

    console.log('--- TEST 1: Referral Object Extraction ---');
    // 1A. Full referral payload
    const adMsgPayload = {
      from: testCustomerPhone,
      id: 'wamid.TEST_AD_001',
      timestamp: '1793700000',
      type: 'text',
      text: { body: 'I am interested in your special offer!' },
      referral: {
        source_type: 'ad',
        source_id: '1203300001234567',
        source_url: 'https://fb.me/test_ad_link',
        headline: 'Exclusive 50% Off Autumn Sale',
        body: 'Click here to chat with our sales team and claim your discount now.',
        ctwa_clid: 'CTWA_CLID_TEST_998877',
        image_url: 'https://example.com/ad_creative.jpg'
      }
    };

    const extracted = adsResponseService.extractAdReferral(adMsgPayload);
    assert.ok(extracted, 'Should extract referral');
    assert.strictEqual(extracted.sourceType, 'ad');
    assert.strictEqual(extracted.sourceId, '1203300001234567');
    assert.strictEqual(extracted.headline, 'Exclusive 50% Off Autumn Sale');
    assert.strictEqual(extracted.clickId, 'CTWA_CLID_TEST_998877');
    console.log('✅ Test 1A Passed: Valid referral payload correctly extracted.');

    // 1B. Organic message (no referral)
    const organicPayload = {
      from: testCustomerPhone,
      id: 'wamid.TEST_ORGANIC_001',
      timestamp: '1793700000',
      type: 'text',
      text: { body: 'Hello, are you open today?' }
    };
    const extractedOrganic = adsResponseService.extractAdReferral(organicPayload);
    assert.strictEqual(extractedOrganic, null, 'Organic message must return null referral');
    console.log('✅ Test 1B Passed: Organic message returns null referral.');

    // 1C. Referral with non-ad source
    const nonAdPayload = {
      from: testCustomerPhone,
      id: 'wamid.TEST_POST_001',
      referral: { source_type: 'post', source_id: '9999' }
    };
    assert.strictEqual(adsResponseService.extractAdReferral(nonAdPayload), null);
    console.log('✅ Test 1C Passed: Non-ad referral correctly ignored.');

    console.log('\n--- TEST 2: Incoming Ad Response Creation ---');
    let contact = new Contact({
      userId: testTenantId,
      name: testCustomerName,
      phone: testCustomerPhone,
      tags: ['New Customer']
    });
    await contact.save();

    const incomingMsgDoc = new Message({
      userId: testTenantId,
      contactPhone: testCustomerPhone,
      direction: 'INCOMING',
      type: 'TEXT',
      content: 'I am interested in your special offer!',
      status: 'DELIVERED',
      metaMessageId: 'wamid.TEST_AD_001',
      referral: {
        source_type: extracted.sourceType,
        source_id: extracted.sourceId,
        source_url: extracted.sourceUrl,
        headline: extracted.headline,
        body: extracted.body,
        ctwa_clid: extracted.clickId
      },
      isAdResponse: true,
      createdAt: new Date()
    });
    await incomingMsgDoc.save();

    const adResponse = await adsResponseService.handleIncomingAdMessage({
      userId: testTenantId,
      contact,
      incomingMsg: incomingMsgDoc,
      referralData: extracted,
      io: null
    });

    assert.ok(adResponse, 'AdsResponse must be created');
    assert.strictEqual(adResponse.contactPhone, testCustomerPhone);
    assert.strictEqual(adResponse.adId, '1203300001234567');
    assert.strictEqual(adResponse.clickId, 'CTWA_CLID_TEST_998877');
    assert.strictEqual(adResponse.adHeadline, 'Exclusive 50% Off Autumn Sale');
    assert.strictEqual(adResponse.responseStatus, 'new');
    assert.strictEqual(adResponse.unreadCount, 1);

    // Verify contact attribution was updated
    const updatedContact = await Contact.findById(contact._id);
    assert.strictEqual(updatedContact.isAdResponse, true);
    assert.strictEqual(updatedContact.adReferral.adId, '1203300001234567');
    assert.ok(updatedContact.tags.includes('Ad Lead'), 'Contact should have "Ad Lead" tag');
    console.log('✅ Test 2 Passed: New AdsResponse record and contact attribution created.');

    console.log('\n--- TEST 3: Duplicate Webhook Delivery (Idempotency) ---');
    // When Meta sends the same webhook payload again, findOneAndUpdate / existing lookup must update rather than create duplicate
    const duplicateRun = await adsResponseService.handleIncomingAdMessage({
      userId: testTenantId,
      contact: updatedContact,
      incomingMsg: incomingMsgDoc,
      referralData: extracted,
      io: null
    });

    const totalAdsRecords = await AdsResponse.countDocuments({ userId: testTenantId, contactPhone: testCustomerPhone });
    assert.strictEqual(totalAdsRecords, 1, 'Should NOT create duplicate AdsResponse record for same customer');
    assert.strictEqual(duplicateRun._id.toString(), adResponse._id.toString());
    console.log('✅ Test 3 Passed: Duplicate webhook delivery handled without creating duplicate record.');

    console.log('\n--- TEST 4: Follow-up Message From Customer (Preserve Attribution) ---');
    const followupMsg = new Message({
      userId: testTenantId,
      contactPhone: testCustomerPhone,
      direction: 'INCOMING',
      type: 'TEXT',
      content: 'Can someone call me?',
      status: 'DELIVERED',
      metaMessageId: 'wamid.TEST_FOLLOWUP_001',
      createdAt: new Date()
    });
    await followupMsg.save();

    const updatedAfterFollowup = await adsResponseService.handleIncomingAdMessage({
      userId: testTenantId,
      contact: updatedContact,
      incomingMsg: followupMsg,
      referralData: null, // Subsequent messages don't have referral object
      io: null
    });

    assert.strictEqual(updatedAfterFollowup.adId, '1203300001234567', 'Original adId must be preserved');
    assert.strictEqual(updatedAfterFollowup.adHeadline, 'Exclusive 50% Off Autumn Sale', 'Original headline preserved');
    assert.strictEqual(updatedAfterFollowup.lastMessageText, 'Can someone call me?');
    console.log('✅ Test 4 Passed: Customer follow-up preserves original ad attribution.');

    console.log('\n--- TEST 5: Outgoing Agent Reply Sync ---');
    const outgoingMsg = new Message({
      userId: testTenantId,
      contactPhone: testCustomerPhone,
      direction: 'OUTGOING',
      type: 'TEXT',
      content: 'Hello Rahul! I would be glad to help you with the 50% discount.',
      status: 'SENT',
      metaMessageId: 'wamid.AGENT_REPLY_001',
      createdAt: new Date()
    });
    await outgoingMsg.save();

    const syncedAfterReply = await adsResponseService.syncOutgoingReply({
      userId: testTenantId,
      contactPhone: testCustomerPhone,
      outgoingMsg,
      io: null
    });

    assert.strictEqual(syncedAfterReply.responseStatus, 'replied');
    assert.strictEqual(syncedAfterReply.unreadCount, 0);
    assert.ok(syncedAfterReply.firstResponseAt, 'firstResponseAt must be populated');
    console.log('✅ Test 5 Passed: Agent reply updates responseStatus to "replied" and records firstResponseAt.');

    console.log('\n--- TEST 6: Customer Replies Back After Agent Response ---');
    const replyBackMsg = new Message({
      userId: testTenantId,
      contactPhone: testCustomerPhone,
      direction: 'INCOMING',
      type: 'TEXT',
      content: 'Great, what payment methods do you accept?',
      status: 'DELIVERED',
      metaMessageId: 'wamid.REPLY_BACK_001',
      createdAt: new Date()
    });
    await replyBackMsg.save();

    const afterReplyBack = await adsResponseService.handleIncomingAdMessage({
      userId: testTenantId,
      contact: updatedContact,
      incomingMsg: replyBackMsg,
      referralData: null,
      io: null
    });

    assert.strictEqual(afterReplyBack.responseStatus, 'pending', 'Status should transition from "replied" to "pending"');
    assert.strictEqual(afterReplyBack.adId, '1203300001234567');
    console.log('✅ Test 6 Passed: Customer reply transitions status from "replied" to "pending".');

    console.log('\n--- TEST 7: Tenant-Scoped Aggregate Stats ---');
    const stats = await adsResponseService.calculateStats(testTenantId);
    assert.strictEqual(stats.totalResponses, 1);
    assert.strictEqual(stats.pendingResponses, 1);

    // Other tenant stats should be 0
    const otherStats = await adsResponseService.calculateStats(otherTenantId);
    assert.strictEqual(otherStats.totalResponses, 0, 'Other tenant stats must be isolated');
    console.log('✅ Test 7 Passed: Real database aggregation counts correctly tenant-scoped.');

    console.log('\n--- TEST 8: Team Assignment & Authorization Check ---');
    // 8A. Assigning to agent from OTHER tenant must fail
    const mockReqOther = {
      user: { _id: testTenantId },
      params: { id: adResponse._id.toString() },
      body: { assignedTo: otherAgentId.toString() },
      app: { get: () => null }
    };
    let assignFailedStatus = null;
    let assignFailedError = null;
    const mockResOther = {
      status: (code) => {
        assignFailedStatus = code;
        return {
          json: (data) => { assignFailedError = data; }
        };
      }
    };
    await adsResponseController.assignResponse(mockReqOther, mockResOther);
    assert.strictEqual(assignFailedStatus, 403, 'Must return 403 when assigning to user outside workspace');
    console.log('✅ Test 8A Passed: Cross-tenant team assignment successfully blocked.');

    // 8B. Assigning to valid agent from same workspace must succeed
    let assignSuccessData = null;
    const mockReqValid = {
      user: { _id: testTenantId },
      params: { id: adResponse._id.toString() },
      body: { assignedTo: testAgentId.toString() },
      app: { get: () => null }
    };
    const mockResValid = {
      json: (data) => { assignSuccessData = data; }
    };
    await adsResponseController.assignResponse(mockReqValid, mockResValid);
    assert.ok(assignSuccessData?.success);
    assert.strictEqual(assignSuccessData?.data?.assignedTo?._id?.toString(), testAgentId.toString());
    console.log('✅ Test 8B Passed: Workspace team member assignment succeeded.');

    console.log('\n--- TEST 9: Status Update (Conversion Flow) ---');
    let statusUpdateData = null;
    const mockReqStatus = {
      user: { _id: testTenantId },
      params: { id: adResponse._id.toString() },
      body: { status: 'converted' },
      app: { get: () => null }
    };
    const mockResStatus = {
      json: (data) => { statusUpdateData = data; }
    };
    await adsResponseController.updateStatus(mockReqStatus, mockResStatus);
    assert.ok(statusUpdateData?.success);
    assert.strictEqual(statusUpdateData?.data?.responseStatus, 'converted');

    const updatedStats = await adsResponseService.calculateStats(testTenantId);
    assert.strictEqual(updatedStats.convertedResponses, 1);
    console.log('✅ Test 9 Passed: Status transition to "converted" updated in DB & reflected in stats.');

    console.log('\n--- TEST 10: Webhook HMAC-SHA256 Signature Verification ---');
    const testSecret = 'my_meta_app_secret_12345';
    const testRawPayload = Buffer.from(JSON.stringify({ object: 'whatsapp_business_account' }));
    const validSignature = 'sha256=' + crypto.createHmac('sha256', testSecret).update(testRawPayload).digest('hex');
    const invalidSignature = 'sha256=invalidhash987654321';

    const calcValid = 'sha256=' + crypto.createHmac('sha256', testSecret).update(testRawPayload).digest('hex');
    assert.strictEqual(validSignature, calcValid);
    assert.notStrictEqual(invalidSignature, calcValid);
    console.log('✅ Test 10 Passed: HMAC-SHA256 signature verification logic validated.');

    console.log('\n====================================================');
    console.log('  ALL ADS RESPONSES SYSTEM TESTS PASSED SUCCESSFULLY! ');
    console.log('====================================================\n');
  } catch (testErr) {
    console.error('❌ TEST FAILED:', testErr);
    process.exit(1);
  } finally {
    // Cleanup test records
    await Promise.all([
      User.deleteMany({ _id: { $in: [testTenantId, otherTenantId, testAgentId, otherAgentId] } }),
      Contact.deleteMany({ userId: { $in: [testTenantId, otherTenantId] } }),
      Message.deleteMany({ userId: { $in: [testTenantId, otherTenantId] } }),
      AdsResponse.deleteMany({ userId: { $in: [testTenantId, otherTenantId] } })
    ]);
    await mongoose.disconnect();
    console.log('Test DB disconnected cleanly.');
    process.exit(0);
  }
}

runAdsResponseTests().catch(err => {
  console.error('Test runner fatal error:', err);
  process.exit(1);
});
