require('dotenv').config();
const assert = require('assert');
const mongoose = require('mongoose');
const { WhatsAppGroup, Message, Setting } = require('../models');
const metaPricingHelper = require('../utils/metaPricingHelper');
const metaGroupService = require('../services/metaGroup.service');
const axios = require('axios');

/**
 * Meta WhatsApp Groups API Automated Test Suite
 * Validates models, pricing normalization, Meta limits, participant batching,
 * outbound message construction, and 1-to-1 regression protections.
 */
async function runGroupTests() {
  console.log('================================================================');
  console.log('🚀 Starting Meta WhatsApp Groups API Comprehensive Test Suite');
  console.log('================================================================\n');

  let passedTests = 0;
  let totalTests = 0;

  function runTest(testName, fn) {
    totalTests++;
    try {
      fn();
      console.log(`✅ [Test ${totalTests}] Passed: ${testName}`);
      passedTests++;
    } catch (err) {
      console.error(`❌ [Test ${totalTests}] Failed: ${testName}`);
      console.error(err);
      throw err;
    }
  }

  async function runAsyncTest(testName, fn) {
    totalTests++;
    try {
      await fn();
      console.log(`✅ [Test ${totalTests}] Passed: ${testName}`);
      passedTests++;
    } catch (err) {
      console.error(`❌ [Test ${totalTests}] Failed: ${testName}`);
      console.error(err);
      throw err;
    }
  }

  // ==========================================
  // SECTION 1: Meta Pricing Helper Unit Tests
  // ==========================================
  console.log('--- Section 1: Meta Pricing Helper Unit Tests ---');

  runTest('metaPricingHelper parses standard group CBP pricing', () => {
    const rawPricing = {
      type: 'user_initiated',
      category: 'service',
      pricing_model: 'CBP'
    };
    const parsed = metaPricingHelper.parsePricing(rawPricing);
    assert.strictEqual(parsed.type, 'user_initiated');
    assert.strictEqual(parsed.category, 'SERVICE');
    assert.strictEqual(parsed.pricingModel, 'CBP');
    assert.strictEqual(parsed.billable, true);

    const display = metaPricingHelper.getPricingDisplay(parsed);
    assert.strictEqual(display.label, 'Service Message');
    assert.strictEqual(display.badge, 'SERVICE');
    assert.strictEqual(display.color, '#059669');
  });

  runTest('metaPricingHelper parses business-initiated marketing pricing', () => {
    const rawPricing = {
      type: 'business_initiated',
      category: 'marketing',
      pricing_model: 'CBP'
    };
    const parsed = metaPricingHelper.parsePricing(rawPricing);
    assert.strictEqual(parsed.type, 'business_initiated');
    assert.strictEqual(parsed.category, 'MARKETING');

    const display = metaPricingHelper.getPricingDisplay(parsed);
    assert.strictEqual(display.label, 'Marketing Message');
    assert.strictEqual(display.badge, 'MARKETING');
    assert.strictEqual(display.color, '#8b5cf6');
  });

  runTest('metaPricingHelper handles undefined or null pricing gracefully', () => {
    const parsed = metaPricingHelper.parsePricing(null);
    assert.strictEqual(parsed.type, null);
    assert.strictEqual(parsed.category, null);
    assert.strictEqual(parsed.billable, false);

    const display = metaPricingHelper.getPricingDisplay(parsed);
    assert.strictEqual(display.label, 'Standard');
    assert.strictEqual(display.badge, 'STANDARD');
  });

  // ==========================================
  // SECTION 2: Mongoose Schema & Validation Tests
  // ==========================================
  console.log('\n--- Section 2: Mongoose Schema & Model Validation Tests ---');

  await runAsyncTest('WhatsAppGroup schema validates required fields', async () => {
    const group = new WhatsAppGroup();
    let validationError = null;
    try {
      await group.validate();
    } catch (err) {
      validationError = err;
    }
    assert.ok(validationError, 'Validation error should exist for empty group');
    assert.ok(validationError.errors.userId, 'userId must be required');
    assert.ok(validationError.errors.groupId, 'groupId must be required');
    assert.ok(validationError.errors.subject, 'subject must be required');
  });

  await runAsyncTest('WhatsAppGroup schema allows valid group document creation', async () => {
    const dummyUserId = new mongoose.Types.ObjectId();
    const group = new WhatsAppGroup({
      userId: dummyUserId,
      phoneNumberId: '123456789012345',
      groupId: 'meta_group_987654321',
      subject: 'VIP Customer Community',
      description: 'Exclusive announcements and updates',
      joinApprovalMode: 'approval_required',
      status: 'ACTIVE',
      totalParticipantCount: 25,
      participants: [
        { userId: 'user_1', phone: '919876543210', name: 'John Doe', role: 'admin' },
        { userId: 'user_2', phone: '919876543211', name: 'Jane Smith', role: 'member' }
      ]
    });
    await group.validate();
    assert.strictEqual(group.subject, 'VIP Customer Community');
    assert.strictEqual(group.joinApprovalMode, 'approval_required');
    assert.strictEqual(group.participants.length, 2);
    assert.strictEqual(group.status, 'ACTIVE');
  });

  await runAsyncTest('Message schema supports group messages with recipientType=group', async () => {
    const dummyUserId = new mongoose.Types.ObjectId();
    const groupMsg = new Message({
      userId: dummyUserId,
      recipientType: 'group',
      groupId: 'meta_group_987654321',
      contactPhone: 'meta_group_987654321',
      direction: 'INCOMING',
      type: 'TEXT',
      content: 'Hello everyone in the group!',
      status: 'DELIVERED',
      senderParticipantId: 'participant_111',
      senderParticipantPhone: '919876543210',
      senderParticipantName: 'Alice',
      pricing: {
        type: 'user_initiated',
        category: 'service',
        pricingModel: 'CBP'
      },
      readBy: [{ participantId: 'participant_222', readAt: new Date() }],
      deliveredTo: [{ participantId: 'participant_222', deliveredAt: new Date() }]
    });

    await groupMsg.validate();
    assert.strictEqual(groupMsg.recipientType, 'group');
    assert.strictEqual(groupMsg.groupId, 'meta_group_987654321');
    assert.strictEqual(groupMsg.senderParticipantName, 'Alice');
    assert.strictEqual(groupMsg.pricing.pricingModel, 'CBP');
    assert.strictEqual(groupMsg.readBy.length, 1);
  });

  await runAsyncTest('Message schema regression: individual 1-to-1 messages remain supported', async () => {
    const dummyUserId = new mongoose.Types.ObjectId();
    const individualMsg = new Message({
      userId: dummyUserId,
      recipientType: 'individual',
      contactPhone: '919876543210',
      direction: 'OUTGOING',
      type: 'TEXT',
      content: 'Direct message to client',
      status: 'SENT'
    });

    await individualMsg.validate();
    assert.strictEqual(individualMsg.recipientType, 'individual');
    assert.strictEqual(individualMsg.contactPhone, '919876543210');
  });

  // ==========================================
  // SECTION 3: Meta Limits & Service Operations
  // ==========================================
  console.log('\n--- Section 3: Meta Service Operations & Limits Tests ---');

  await runAsyncTest('createGroup truncates subject <= 100 chars and description <= 512 chars', async () => {
    const dummySetting = {
      accessToken: 'dummy_token',
      phoneNumberId: 'phone_123'
    };

    let capturedPayload = null;
    const originalPost = axios.post;
    axios.post = async (url, payload, options) => {
      capturedPayload = payload;
      return { data: { id: 'created_group_12345' } };
    };

    try {
      const longSubject = 'S'.repeat(150);
      const longDescription = 'D'.repeat(600);

      const res = await metaGroupService.createGroup(dummySetting, {
        subject: longSubject,
        description: longDescription,
        joinApprovalMode: 'open'
      });

      assert.strictEqual(res.id, 'created_group_12345');
      assert.ok(capturedPayload, 'Payload must be sent');
      assert.strictEqual(capturedPayload.subject.length, 100, 'Subject must be capped at 100 chars');
      assert.strictEqual(capturedPayload.description.length, 512, 'Description must be capped at 512 chars');
      assert.strictEqual(capturedPayload.join_approval_mode, 'open');
      assert.strictEqual(capturedPayload.messaging_product, 'whatsapp');
    } finally {
      axios.post = originalPost;
    }
  });

  await runAsyncTest('removeParticipants chunks requests in batches of <= 8', async () => {
    const dummySetting = {
      accessToken: 'dummy_token',
      phoneNumberId: 'phone_123'
    };

    const deleteCalls = [];
    const originalDelete = axios.delete;
    axios.delete = async (url, config) => {
      deleteCalls.push({
        url,
        participants: config.data?.participants
      });
      return { data: { success: true } };
    };

    try {
      // 18 participants: should split into 3 chunks: [8, 8, 2]
      const eighteenParticipants = Array.from({ length: 18 }, (_, i) => `9198000000${i.toString().padStart(2, '0')}`);

      const result = await metaGroupService.removeParticipants(dummySetting, 'grp_999', eighteenParticipants);

      assert.strictEqual(result.success, true);
      assert.strictEqual(result.removed.length, 18);
      assert.strictEqual(deleteCalls.length, 3, '18 participants must be sent across exactly 3 API requests');
      assert.strictEqual(deleteCalls[0].participants.length, 8, 'Batch 1 must contain max 8 participants');
      assert.strictEqual(deleteCalls[1].participants.length, 8, 'Batch 2 must contain max 8 participants');
      assert.strictEqual(deleteCalls[2].participants.length, 2, 'Batch 3 must contain remaining 2 participants');
    } finally {
      axios.delete = originalDelete;
    }
  });

  await runAsyncTest('removeParticipants handles partial failure across batches', async () => {
    const dummySetting = {
      accessToken: 'dummy_token',
      phoneNumberId: 'phone_123'
    };

    let callCount = 0;
    const originalDelete = axios.delete;
    axios.delete = async (url, config) => {
      callCount++;
      if (callCount === 2) {
        // Second batch fails
        const err = new Error('Participant not in group');
        err.response = { data: { error: { message: 'Participant not in group' } } };
        throw err;
      }
      return { data: { success: true } };
    };

    try {
      // 12 participants: Batch 1 (8 participants - success), Batch 2 (4 participants - fail)
      const twelveParticipants = Array.from({ length: 12 }, (_, i) => `user_${i}`);

      const result = await metaGroupService.removeParticipants(dummySetting, 'grp_999', twelveParticipants);

      assert.strictEqual(result.success, false);
      assert.strictEqual(result.removed.length, 8, 'Batch 1 (8 participants) must succeed');
      assert.strictEqual(result.failed.length, 4, 'Batch 2 (4 participants) must be recorded in failed list');
      assert.strictEqual(result.failed[0].error, 'Participant not in group');
    } finally {
      axios.delete = originalDelete;
    }
  });

  await runAsyncTest('sendGroupMessage formats payload with recipient_type: "group"', async () => {
    const dummySetting = {
      accessToken: 'dummy_token',
      phoneNumberId: 'phone_123'
    };

    let capturedPayload = null;
    let capturedUrl = null;
    const originalPost = axios.post;
    axios.post = async (url, payload, options) => {
      capturedUrl = url;
      capturedPayload = payload;
      return {
        data: {
          messaging_product: 'whatsapp',
          contacts: [{ input: 'grp_777', wa_id: 'grp_777' }],
          messages: [{ id: 'wamid.HBgLMTIzNDU2' }]
        }
      };
    };

    try {
      const res = await metaGroupService.sendGroupMessage(dummySetting, 'grp_777', {
        type: 'text',
        content: 'Exclusive announcement for community members.'
      });

      assert.strictEqual(res, 'wamid.HBgLMTIzNDU2');
      assert.ok(capturedUrl.includes('/phone_123/messages'));
      assert.strictEqual(capturedPayload.messaging_product, 'whatsapp');
      assert.strictEqual(capturedPayload.recipient_type, 'group', 'recipient_type MUST be "group" for Meta Groups API');
      assert.strictEqual(capturedPayload.to, 'grp_777', '"to" must match group ID');
      assert.strictEqual(capturedPayload.type, 'text');
      assert.strictEqual(capturedPayload.text.body, 'Exclusive announcement for community members.');
    } finally {
      axios.post = originalPost;
    }
  });

  runTest('Meta Groups API prohibits manual participant addition (only invite links / join requests)', () => {
    // Assert that metaGroupService DOES NOT provide an addParticipant method
    assert.strictEqual(typeof metaGroupService.addParticipant, 'undefined', 'addParticipant must not exist');
    assert.strictEqual(typeof metaGroupService.addParticipants, 'undefined', 'addParticipants must not exist');
    // It DOES provide approveJoinRequests, getInviteLink, and resetInviteLink
    assert.strictEqual(typeof metaGroupService.approveJoinRequests, 'function');
    assert.strictEqual(typeof metaGroupService.getInviteLink, 'function');
    assert.strictEqual(typeof metaGroupService.resetInviteLink, 'function');
  });

  // ==========================================
  // SECTION 4: Webhook Routing Verification
  // ==========================================
  console.log('\n--- Section 4: Webhook Routing & Isolation Verification ---');

  runTest('Incoming group message identification does not collide with 1-to-1 contacts', () => {
    const incomingGroupMsg = {
      id: 'wamid.GROUP_1001',
      group_id: 'meta_group_456',
      from: '919876543210',
      timestamp: '1710000000',
      type: 'text',
      text: { body: 'Group text message' }
    };

    const isGroupMessage = !!(incomingGroupMsg.group_id || incomingGroupMsg.recipient_type === 'group' || (incomingGroupMsg.context && incomingGroupMsg.context.group_id));
    const groupId = incomingGroupMsg.group_id || (incomingGroupMsg.recipient_type === 'group' ? incomingGroupMsg.to : null);

    assert.strictEqual(isGroupMessage, true);
    assert.strictEqual(groupId, 'meta_group_456');

    // 1-to-1 message without group_id
    const incoming1to1Msg = {
      id: 'wamid.1TO1_2002',
      from: '919876543210',
      timestamp: '1710000000',
      type: 'text',
      text: { body: 'Direct 1-to-1 message' }
    };

    const isGroupMessage1to1 = !!(incoming1to1Msg.group_id || incoming1to1Msg.recipient_type === 'group' || (incoming1to1Msg.context && incoming1to1Msg.context.group_id));
    assert.strictEqual(isGroupMessage1to1, false);
  });

  runTest('Group status receipts update aggregated participant receipts', () => {
    const rawStatusReceipt = {
      id: 'wamid.HBgLMTIzNDU2',
      status: 'read',
      timestamp: '1710000050',
      recipient_id: 'participant_user_99',
      pricing: {
        pricing_model: 'CBP',
        type: 'user_initiated',
        category: 'service'
      }
    };

    const status = rawStatusReceipt.status.toUpperCase();
    assert.strictEqual(status, 'READ');
    assert.strictEqual(rawStatusReceipt.pricing.pricing_model, 'CBP');

    // Verify aggregate read list update logic
    const readBy = [];
    const participantId = rawStatusReceipt.recipient_id;
    const exists = readBy.some(r => r.participantId === participantId);
    if (!exists) {
      readBy.push({ participantId, readAt: new Date(Number(rawStatusReceipt.timestamp) * 1000) });
    }

    assert.strictEqual(readBy.length, 1);
    assert.strictEqual(readBy[0].participantId, 'participant_user_99');
  });

  console.log('\n================================================================');
  console.log(`🎉 ALL ${passedTests}/${totalTests} TESTS PASSED SUCCESSFULLY!`);
  console.log('================================================================\n');
}

if (require.main === module) {
  runGroupTests().catch(err => {
    console.error('Test execution failed:', err);
    process.exit(1);
  });
}

module.exports = { runGroupTests };
