const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const assert = require('assert');
const mongoose = require('mongoose');
const callingService = require('../services/calling.service');
const { Contact, Message, WhatsAppCallingSetting, Setting, Call, CallEvent } = require('../models');
const webhookController = require('../controllers/webhook.controller');

async function runCallPermissionTests() {
  console.log('================================================================');
  console.log('🧪 Starting WhatsApp Call Permission Flow Automated Unit Tests');
  console.log('================================================================');

  let testUserId = new mongoose.Types.ObjectId();
  let testPhone = '919876543210';
  let passedCount = 0;
  let totalCount = 0;

  function recordPass(testName) {
    passedCount++;
    console.log(`✅ [PASS] Test ${passedCount}: ${testName}`);
  }

  try {
    // -------------------------------------------------------------
    // Test 1: Customer Service Window Calculation (Open Window <=24h)
    // -------------------------------------------------------------
    totalCount++;
    console.log('\n--- Test 1: Customer Service Window (Open: <= 24h) ---');
    // Seed an incoming message 2 hours ago
    const recentIncomingMsg = new Message({
      userId: testUserId,
      contactPhone: testPhone,
      direction: 'INCOMING',
      type: 'text',
      content: 'Hello, I have an inquiry about pricing.',
      createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000)
    });
    await recentIncomingMsg.save();

    const windowInfoOpen = await callingService.checkCustomerServiceWindow(testUserId, testPhone);
    assert.strictEqual(windowInfoOpen.isOpen, true, 'Window should be OPEN when last message is 2h ago');
    assert.strictEqual(windowInfoOpen.status, 'OPEN');
    assert.strictEqual(windowInfoOpen.recommendedMethod, 'INTERACTIVE');
    assert.ok(windowInfoOpen.hoursRemaining > 20, 'Should have ~22 hours remaining');
    recordPass('24-Hour window correctly identified as OPEN for recent incoming message');

    // -------------------------------------------------------------
    // Test 2: Customer Service Window Calculation (Closed Window >24h)
    // -------------------------------------------------------------
    totalCount++;
    console.log('\n--- Test 2: Customer Service Window (Closed: > 24h) ---');
    const closedTestPhone = '919876543211';
    const oldIncomingMsg = new Message({
      userId: testUserId,
      contactPhone: closedTestPhone,
      direction: 'INCOMING',
      type: 'text',
      content: 'Hello from last week',
      createdAt: new Date(Date.now() - 36 * 60 * 60 * 1000) // 36 hours ago
    });
    await oldIncomingMsg.save();

    const windowInfoClosed = await callingService.checkCustomerServiceWindow(testUserId, closedTestPhone);
    assert.strictEqual(windowInfoClosed.isOpen, false, 'Window should be CLOSED when last message is 36h ago');
    assert.strictEqual(windowInfoClosed.status, 'CLOSED');
    assert.strictEqual(windowInfoClosed.recommendedMethod, 'TEMPLATE');
    assert.strictEqual(windowInfoClosed.hoursRemaining, 0);
    recordPass('24-Hour window correctly identified as CLOSED for messages older than 24 hours');

    // -------------------------------------------------------------
    // Test 3: Interactive Call Permission Request Payload Validation
    // -------------------------------------------------------------
    totalCount++;
    console.log('\n--- Test 3: Interactive Call Permission Request Structure ---');
    // Mock setting
    const mockSetting = {
      phoneNumberId: '10987654321',
      accessToken: 'EAAB_mock_token'
    };

    let capturedPayload = null;
    const originalPost = require('axios').post;
    // Temporarily spy on axios.post
    require('axios').post = async (url, data, config) => {
      capturedPayload = data;
      return {
        data: {
          messages: [{ id: 'wamid.HBgLMTIzNDU2Nzg5MA==' }]
        }
      };
    };

    try {
      const customBody = 'Would you like to speak with our support agent on WhatsApp?';
      const result = await callingService.sendInteractiveCallPermissionRequest(mockSetting, testPhone, customBody);

      assert.strictEqual(result.wamid, 'wamid.HBgLMTIzNDU2Nzg5MA==');
      assert.strictEqual(capturedPayload.messaging_product, 'whatsapp');
      assert.strictEqual(capturedPayload.recipient_type, 'individual');
      assert.strictEqual(capturedPayload.type, 'interactive');
      assert.strictEqual(capturedPayload.interactive.type, 'call_permission_request');
      assert.strictEqual(capturedPayload.interactive.body.text, customBody);
      assert.strictEqual(capturedPayload.interactive.action.name, 'call_permission_request');
      recordPass('Interactive call permission request payload matches Meta Calling API specifications');
    } finally {
      require('axios').post = originalPost;
    }

    // -------------------------------------------------------------
    // Test 4: Webhook Processing for Call Permission Reply (Accept -> GRANTED)
    // -------------------------------------------------------------
    totalCount++;
    console.log('\n--- Test 4: Webhook Processing - Permission Accept ---');
    // Create contact first
    const contactToGrant = new Contact({
      userId: testUserId,
      name: 'Alice Wonder',
      phone: testPhone,
      callPermission: {
        status: 'REQUEST_SENT',
        requestedAt: new Date(Date.now() - 5000)
      }
    });
    await contactToGrant.save();

    const mockIo = {
      to: () => ({
        emit: () => {}
      })
    };

    const replyResultAccept = await callingService.processCallPermissionReply({
      userId: testUserId,
      contactPhone: testPhone,
      wamid: 'wamid.HBgLMTIzNDU2Nzg5MA==',
      response: 'accept',
      responseSource: 'user_action',
      timestamp: String(Math.floor(Date.now() / 1000)),
      io: mockIo
    });

    assert.strictEqual(replyResultAccept.status, 'GRANTED');
    const updatedContact = await Contact.findOne({ userId: testUserId, phone: testPhone });
    assert.strictEqual(updatedContact.callPermission.status, 'GRANTED');
    assert.ok(updatedContact.callPermission.respondedAt instanceof Date);
    recordPass('Webhook call_permission_reply with accept updates status to GRANTED');

    // -------------------------------------------------------------
    // Test 5: Webhook Idempotency (Duplicate webhook payload)
    // -------------------------------------------------------------
    totalCount++;
    console.log('\n--- Test 5: Webhook Idempotency on Repeated Events ---');
    const initialRespondedAt = updatedContact.callPermission.respondedAt.getTime();

    // Call processCallPermissionReply again with identical wamid
    const replyResultDup = await callingService.processCallPermissionReply({
      userId: testUserId,
      contactPhone: testPhone,
      wamid: 'wamid.HBgLMTIzNDU2Nzg5MA==',
      response: 'accept',
      responseSource: 'user_action',
      timestamp: String(Math.floor(Date.now() / 1000)),
      io: mockIo
    });

    assert.strictEqual(replyResultDup.status, 'GRANTED');
    const reCheckedContact = await Contact.findOne({ userId: testUserId, phone: testPhone });
    assert.strictEqual(reCheckedContact.callPermission.respondedAt.getTime(), initialRespondedAt);
    recordPass('Idempotent processing avoids duplicate writes or timestamp mutation');

    // -------------------------------------------------------------
    // Test 6: Webhook Processing for Call Permission Reply (Reject -> DECLINED)
    // -------------------------------------------------------------
    totalCount++;
    console.log('\n--- Test 6: Webhook Processing - Permission Reject ---');
    const declinePhone = '919876543212';
    const contactToDecline = new Contact({
      userId: testUserId,
      name: 'Bob Reject',
      phone: declinePhone,
      callPermission: {
        status: 'REQUEST_SENT',
        requestedAt: new Date()
      }
    });
    await contactToDecline.save();

    const replyResultDecline = await callingService.processCallPermissionReply({
      userId: testUserId,
      contactPhone: declinePhone,
      wamid: 'wamid.REJECT_HBgLMTIzNDU2Nzg5MA==',
      response: 'reject',
      responseSource: 'user_action',
      timestamp: String(Math.floor(Date.now() / 1000)),
      io: mockIo
    });

    assert.strictEqual(replyResultDecline.status, 'DECLINED');
    const declinedContact = await Contact.findOne({ userId: testUserId, phone: declinePhone });
    assert.strictEqual(declinedContact.callPermission.status, 'DECLINED');
    recordPass('Webhook call_permission_reply with reject updates status to DECLINED');

    // -------------------------------------------------------------
    // Test 7: Outbound Call Validation & Meta Error 138006 Handling
    // -------------------------------------------------------------
    totalCount++;
    console.log('\n--- Test 7: Outbound Calling Validation & Error 138006 Handling ---');
    // Setting up setting in DB
    const dbSetting = new Setting({
      userId: testUserId,
      appId: '123456789',
      appSecret: 'mock_app_secret',
      businessAccountId: 'mock_waba_id',
      phoneNumberId: '10987654321',
      accessToken: 'EAAB_mock_token'
    });
    await dbSetting.save();

    // Attempting to call declinedContact
    const originalInitiate = callingService.initiateOutboundCall;
    const axiosPostOrig = require('axios').post;

    // Simulate Meta API throwing 138006
    require('axios').post = async () => {
      const err = new Error('Request failed with status code 400');
      err.response = {
        status: 400,
        data: {
          error: {
            message: 'No approved call permission found for recipient.',
            code: 138006,
            error_subcode: 2494085
          }
        }
      };
      throw err;
    };

    try {
      await callingService.initiateOutboundCall({
        userId: testUserId,
        phone: testPhone,
        io: mockIo
      });
      assert.fail('Should have caught 138006 error');
    } catch (err) {
      assert.ok(err.message.includes('138006') || err.message.includes('permission'), 'Error message should explain permission requirement');
      // Verify contact was updated to reflect lack of permission
      const postErrorContact = await Contact.findOne({ userId: testUserId, phone: testPhone });
      assert.strictEqual(postErrorContact.callPermission.status, 'DECLINED');
      assert.ok(postErrorContact.callPermission.errorDetails.includes('138006'));
      recordPass('Meta Error 138006 caught gracefully, updates contact state and advises user');
    } finally {
      require('axios').post = axiosPostOrig;
    }

    // -------------------------------------------------------------
    // Test 8: End-to-End Duplicate Request Prevention
    // -------------------------------------------------------------
    totalCount++;
    console.log('\n--- Test 8: Duplicate Pending Request Prevention ---');
    const pendingPhone = '919876543215';
    const pendingContact = new Contact({
      userId: testUserId,
      name: 'Charlie Pending',
      phone: pendingPhone,
      callPermission: {
        status: 'REQUEST_SENT',
        requestedAt: new Date(Date.now() - 30000) // 30 seconds ago
      }
    });
    await pendingContact.save();

    try {
      await callingService.requestCallPermission({
        userId: testUserId,
        phone: pendingPhone,
        io: mockIo
      });
      assert.fail('Should have prevented duplicate request within cooldown period');
    } catch (err) {
      assert.ok(
        err.message.includes('just sent') || err.message.includes('wait before') || err.message.includes('already sent'),
        `Should prevent spamming customer, got: ${err.message}`
      );
      recordPass('Duplicate permission request within pending cooldown is blocked');
    }

    // -------------------------------------------------------------
    // Test 9: Meta Error 138017 Handling (Consumer Already Has Permanent Permission)
    // -------------------------------------------------------------
    totalCount++;
    console.log('\n--- Test 9: Meta Error 138017 Handling (Already Approved Permission) ---');
    const existingPermPhone = '919876543219';
    const existingContact = new Contact({
      userId: testUserId,
      name: 'Emma Approved',
      phone: existingPermPhone,
      callPermission: {
        status: 'NOT_REQUESTED'
      }
    });
    await existingContact.save();

    const recentMsg9 = new Message({
      userId: testUserId,
      contactPhone: existingPermPhone,
      direction: 'INCOMING',
      type: 'text',
      content: 'Hello, please call me',
      createdAt: new Date()
    });
    await recentMsg9.save();

    const axiosPostOrig2 = require('axios').post;
    require('axios').post = async () => {
      const err = new Error('Request failed with status code 400');
      err.response = {
        status: 400,
        data: {
          error: {
            message: '(#138017) Unable to send call permission request as the business account can already call this consumer',
            code: 138017,
            error_data: {
              messaging_product: 'whatsapp',
              details: 'A permanent permission has already been approved by this consumer.'
            }
          }
        }
      };
      throw err;
    };

    try {
      const result138017 = await callingService.requestCallPermission({
        userId: testUserId,
        phone: existingPermPhone,
        io: mockIo
      });

      assert.strictEqual(result138017.permissionStatus, 'GRANTED', 'Status should be GRANTED');
      assert.strictEqual(result138017.alreadyApproved, true, 'alreadyApproved flag should be true');
      const updatedExistingContact = await Contact.findOne({ userId: testUserId, phone: existingPermPhone });
      assert.strictEqual(updatedExistingContact.callPermission.status, 'GRANTED');
      assert.strictEqual(updatedExistingContact.callPermission.errorDetails, null);
      recordPass('Meta Error 138017 seamlessly handled: Contact marked as GRANTED and user notified');
    } finally {
      require('axios').post = axiosPostOrig2;
    }

    // -------------------------------------------------------------
    // Test 10: Outbound SDP Offer RFC 8866 & Meta 138008 Prevention
    // -------------------------------------------------------------
    totalCount++;
    console.log('\n--- Test 10: Outbound SDP Offer Compliance (Meta Error 138008 Fix) ---');
    const sdpOffer = callingService.generateOutboundSdpOffer();
    assert.ok(sdpOffer.startsWith('v=0\r\n'), 'SDP must start with v=0');
    assert.ok(sdpOffer.includes('a=fingerprint:SHA-256 '), 'Must contain uppercase SHA-256 fingerprint');
    assert.ok(sdpOffer.includes('a=setup:actpass'), 'Must contain setup:actpass attribute');
    assert.ok(sdpOffer.includes('a=group:BUNDLE 0'), 'Must contain BUNDLE 0');
    assert.ok(sdpOffer.includes('a=mid:0'), 'Must contain mid:0');
    assert.ok(sdpOffer.includes('m=audio 9 UDP/TLS/RTP/SAVPF 111 126'), 'Must specify DTLS-SRTP audio profile with port 9');
    assert.ok(sdpOffer.includes('a=rtpmap:111 opus/48000/2'), 'Must include Opus codec');
    assert.ok(sdpOffer.includes('a=fmtp:111 minptime=10;useinbandfec=1'), 'Must include Opus parameters');
    assert.ok(sdpOffer.includes('a=ice-options:trickle'), 'Must include trickle ICE');
    
    // Verify fingerprint hex is uppercase
    const fpLine = sdpOffer.split('\r\n').find(l => l.startsWith('a=fingerprint:SHA-256 '));
    const hex = fpLine.slice(22);
    assert.strictEqual(hex, hex.toUpperCase(), 'Fingerprint hex digits must be uppercase for Meta parser');
    assert.strictEqual(hex.split(':').length, 32, 'Fingerprint must have 32 colon-separated hex bytes');
    recordPass('Outbound SDP Offer strictly satisfies RFC 8866 and Meta Calling API specs');

    // -------------------------------------------------------------
    // Test 11: Client Browser SDP Sanitization & Uppercase Normalization
    // -------------------------------------------------------------
    totalCount++;
    console.log('\n--- Test 11: Client Browser SDP Offer Sanitizer ---');
    const mockBrowserSdp = [
      'v=0',
      'o=- 123456789 2 IN IP4 127.0.0.1',
      's=-',
      't=0 0',
      'a=group:BUNDLE audio',
      'm=audio 54123 UDP/TLS/RTP/SAVPF 111 126',
      'c=IN IP4 0.0.0.0',
      'a=mid:audio',
      'a=fingerprint:sha-256 aa:bb:cc:dd:ee:ff:00:11:22:33:44:55:66:77:88:99:aa:bb:cc:dd:ee:ff:00:11:22:33:44:55:66:77:88:99',
      'a=fingerprint:sha-512 un:su:pp:or:te:d',
      'a=setup:active',
      'a=rtpmap:111 opus/48000/2',
      'a=rtpmap:126 telephone-event/8000',
      ''
    ].join('\n');

    const sanitized = callingService.sanitizeSdpOfferForMeta(mockBrowserSdp);
    assert.ok(sanitized.includes('a=fingerprint:SHA-256 AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99'), 'Fingerprint must be normalized to uppercase SHA-256');
    assert.ok(!sanitized.includes('sha-512'), 'Unsupported hash algorithms like sha-512 must be stripped');
    assert.ok(sanitized.includes('a=setup:actpass'), 'setup must be converted to actpass for offer');
    assert.ok(sanitized.includes('a=group:BUNDLE 0'), 'group bundle must map to 0');
    assert.ok(sanitized.includes('a=mid:0'), 'mid must map to 0');
    assert.ok(sanitized.includes('a=rtcp-mux'), 'rtcp-mux must be ensured');
    recordPass('Browser WebRTC SDP offers sanitized and normalized seamlessly for Meta API');

    // -------------------------------------------------------------
    // Test 12: WebRTC Connect Event & SDP Answer Processing
    // -------------------------------------------------------------
    totalCount++;
    console.log('\n--- Test 12: WebRTC Connect Event & SDP Answer Processing ---');
    const testWacid = `wacid.test_${Date.now()}`;
    const testOutgoingCall = new Call({
      internalCallId: `call_${Date.now()}`,
      wacid: testWacid,
      userId: testUserId,
      phoneNumberId: '10987654321',
      contactPhone: testPhone,
      direction: 'OUTGOING',
      status: 'INITIATED',
      sdpOffer: sdpOffer
    });
    await testOutgoingCall.save();

    const mockAnswerSdp = [
      'v=0',
      'o=- 1791958127498 2 IN IP4 127.0.0.1',
      's=-',
      't=0 0',
      'a=group:BUNDLE 0',
      'a=ice-lite',
      'm=audio 3480 UDP/TLS/RTP/SAVPF 111 126',
      'c=IN IP4 57.144.125.35',
      'a=candidate:2776204705 1 udp 2122260223 57.144.125.35 3480 typ host',
      'a=setup:passive',
      'a=mid:0',
      'a=sendrecv',
      'a=rtpmap:111 opus/48000/2',
      ''
    ].join('\r\n');

    let emittedSocketEvent = null;
    let emittedSocketPayload = null;
    const testIo = {
      to: (room) => ({
        emit: (event, payload) => {
          emittedSocketEvent = event;
          emittedSocketPayload = payload;
        }
      })
    };

    const mockReq = {
      app: {
        get: (key) => (key === 'io' || key === 'socketio' ? testIo : null)
      },
      body: {
        object: 'whatsapp_business_account',
        entry: [{
          id: 'mock_waba_id',
          changes: [{
            field: 'calls',
            value: {
              messaging_product: 'whatsapp',
              metadata: {
                display_phone_number: '10987654321',
                phone_number_id: '10987654321'
              },
              calls: [{
                id: testWacid,
                from: '10987654321',
                to: testPhone,
                event: 'connect',
                timestamp: String(Math.floor(Date.now() / 1000)),
                direction: 'BUSINESS_INITIATED',
                session: {
                  sdp_type: 'answer',
                  sdp: mockAnswerSdp
                }
              }]
            }
          }]
        }]
      }
    };

    let resStatus = null;
    let resData = null;
    const mockRes = {
      status: (code) => {
        resStatus = code;
        return {
          send: (data) => { resData = data; }
        };
      }
    };

    await webhookController.receivePayload(mockReq, mockRes);

    const updatedCall = await Call.findOne({ wacid: testWacid });
    assert.strictEqual(updatedCall.status, 'CONNECTED', 'Call status must transition to CONNECTED on connect webhook');
    assert.strictEqual(updatedCall.sdpAnswer, mockAnswerSdp, 'dbCall must store Meta SDP Answer');
    assert.strictEqual(emittedSocketEvent, 'call:status_changed', 'Socket must emit call:status_changed');
    assert.strictEqual(emittedSocketPayload.sdpAnswer, mockAnswerSdp, 'Socket payload must contain sdpAnswer');
    assert.strictEqual(emittedSocketPayload.sdpType, 'answer', 'Socket payload must specify sdpType answer');
    recordPass('WebRTC Connect event with SDP Answer successfully processed and broadcast to client socket');

    // Cleanup test artifacts
    await Contact.deleteMany({ userId: testUserId });
    await Message.deleteMany({ userId: testUserId });
    await Setting.deleteMany({ userId: testUserId });
    await Call.deleteMany({ userId: testUserId });
    await CallEvent.deleteMany({ wacid: testWacid });

    console.log('\n================================================================');
    console.log(`🎉 ALL ${passedCount} OF ${totalCount} CALL PERMISSION TESTS PASSED SUCCESSFULLY!`);
    console.log('================================================================\n');
    process.exit(0);

  } catch (error) {
    console.error('\n❌ TEST FAILURE:', error);
    // Cleanup test artifacts on failure
    try {
      await Contact.deleteMany({ userId: testUserId });
      await Message.deleteMany({ userId: testUserId });
      await Setting.deleteMany({ userId: testUserId });
    } catch (cleanupErr) {}
    process.exit(1);
  }
}

// Connect DB and run tests
const connectDB = require('../config/db');
connectDB().then(runCallPermissionTests).catch(err => {
  console.error('Database connection failed for tests:', err);
  process.exit(1);
});
