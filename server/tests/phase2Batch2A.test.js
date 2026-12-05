const assert = require('assert');
const mongoose = require('mongoose');
const path = require('path');
const axios = require('axios');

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

function makeChainable(result) {
  const obj = {
    sort() { return obj; },
    skip() { return obj; },
    limit() { return obj; },
    select() { return obj; },
    populate() { return obj; },
    lean() { return Promise.resolve(result); },
    distinct() { return Promise.resolve(result); },
    then(resolve, reject) {
      return Promise.resolve(result).then(resolve, reject);
    }
  };
  return obj;
}

async function runTests() {
  console.log('--- RUNNING PHASE 2 BATCH 2A EQUIVALENCE TESTS ---');

  const models = require('../models');
  const metaLimitService = require('../services/metaLimit.service');
  const groupController = require('../controllers/group.controller');
  const teamChatController = require('../controllers/teamChat.controller');
  const teamCallController = require('../controllers/teamCall.controller');
  const dashboardController = require('../controllers/dashboard.controller');
  const templateController = require('../controllers/template.controller');
  const teamController = require('../controllers/team.controller');
  const contactController = require('../controllers/contact.controller');

  const userIdStr = '6a4648511e86158dab8db3ca';
  const agentIdStr = '6a4648511e86158dab8db3cb';
  const convId1 = new mongoose.Types.ObjectId('6b1111111111111111111111');
  const convId2 = new mongoose.Types.ObjectId('6b2222222222222222222222');

  // 1. groupController.getGroups eliminates 2N loop and casts ObjectId in aggregate
  {
    const origCount = models.WhatsAppGroup.countDocuments;
    const origFind = models.WhatsAppGroup.find;
    const origMsgAgg = models.Message.aggregate;
    const origFindOne = models.Message.findOne;

    let findOneCalled = 0;
    let aggCalls = 0;
    try {
      models.WhatsAppGroup.countDocuments = () => Promise.resolve(2);
      models.WhatsAppGroup.find = () => makeChainable([
        { _id: 'g1', groupId: 'grp_alpha', subject: 'Alpha' },
        { _id: 'g2', groupId: 'grp_beta', subject: 'Beta' }
      ]);
      models.Message.findOne = () => { findOneCalled++; return makeChainable(null); };
      models.Message.aggregate = async (pipeline) => {
        aggCalls++;
        assert(pipeline[0].$match.userId instanceof mongoose.Types.ObjectId, 'userId in aggregate must be ObjectId');
        if (aggCalls === 1) {
          return [{ _id: 'grp_alpha', lastMessage: { content: 'hi group' } }];
        }
        return [{ _id: 'grp_alpha', count: 3 }];
      };

      const res = createMockRes();
      await groupController.getGroups({ user: { _id: userIdStr }, query: {} }, res);

      assert.strictEqual(findOneCalled, 0, 'Must not run N+1 Message.findOne');
      assert.strictEqual(aggCalls, 2, 'Should run exactly 2 batched Message.aggregate calls');
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.groups[0].unreadCount, 3);
      assert.strictEqual(res.body.groups[0].lastMessage.content, 'hi group');
      assert.strictEqual(res.body.groups[1].unreadCount, 0);
      assert.strictEqual(res.body.groups[1].lastMessage, null);
      console.log('✅ Test 1 Passed: groupController.getGroups batches lastMessage & unreadCount cleanly');
    } finally {
      models.WhatsAppGroup.countDocuments = origCount;
      models.WhatsAppGroup.find = origFind;
      models.Message.aggregate = origMsgAgg;
      models.Message.findOne = origFindOne;
    }
  }

  // 2. teamChatController.getConversations eliminates 3N loop
  {
    const origUserFindById = models.User.findById;
    const origMemberFind = models.TeamConversationMember.find;
    const origConvFind = models.TeamConversation.find;
    const origTeamMsgFind = models.TeamMessage.find;
    const origTeamMsgAgg = models.TeamMessage.aggregate;
    const origTeamMsgFindById = models.TeamMessage.findById;

    let findByIdCalls = 0;
    try {
      models.User.findById = () => makeChainable({ featuresEnabled: { teamManagement: true } });
      let memberFindCalls = 0;
      models.TeamConversationMember.find = (q) => {
        memberFindCalls++;
        if (memberFindCalls === 1) {
          return makeChainable([
            { conversationId: convId1, lastReadAt: new Date('2026-01-01T00:00:00Z'), role: 'admin' },
            { conversationId: convId2, lastReadAt: new Date('2026-01-02T00:00:00Z'), role: 'member' }
          ]);
        }
        assert(q.conversationId.$in, 'Members must be batch-fetched with $in');
        return makeChainable([
          { conversationId: convId1, userId: { _id: userIdStr, name: 'Owner' }, role: 'admin', joinedAt: new Date() },
          { conversationId: convId1, userId: { _id: agentIdStr, name: 'Agent A', avatar: 'a.png' }, role: 'member', joinedAt: new Date() },
          { conversationId: convId2, userId: { _id: userIdStr, name: 'Owner' }, role: 'member', joinedAt: new Date() }
        ]);
      };
      models.TeamConversation.find = () => makeChainable([
        { _id: convId1, type: 'direct', lastMessage: '6c1111111111111111111111', lastMessageAt: new Date() },
        { _id: convId2, type: 'group', name: 'Ops Team', lastMessage: null, lastMessageAt: new Date() }
      ]);
      models.TeamMessage.findById = () => { findByIdCalls++; return makeChainable(null); };
      models.TeamMessage.find = () => makeChainable([{ _id: '6c1111111111111111111111', content: 'Hello team' }]);
      models.TeamMessage.aggregate = async (pipeline) => {
        assert(pipeline[0].$match.senderId.$ne instanceof mongoose.Types.ObjectId, 'senderId in aggregate must be ObjectId');
        return [{ _id: convId1, count: 4 }];
      };

      const res = createMockRes();
      await teamChatController.getConversations({ workspaceId: userIdStr, userId: userIdStr }, res);
      assert.strictEqual(findByIdCalls, 0, 'Must not run N+1 TeamMessage.findById');
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data[0].displayName, 'Agent A');
      assert.strictEqual(res.body.data[0].unreadCount, 4);
      assert.strictEqual(res.body.data[0].lastMessage.content, 'Hello team');
      assert.strictEqual(res.body.data[1].displayName, 'Ops Team');
      assert.strictEqual(res.body.data[1].unreadCount, 0);
      console.log('✅ Test 2 Passed: teamChatController.getConversations batches members, lastMessage & unread counts');
    } finally {
      models.User.findById = origUserFindById;
      models.TeamConversationMember.find = origMemberFind;
      models.TeamConversation.find = origConvFind;
      models.TeamMessage.find = origTeamMsgFind;
      models.TeamMessage.aggregate = origTeamMsgAgg;
      models.TeamMessage.findById = origTeamMsgFindById;
    }
  }

  // 3. teamCallController._cleanupStaleCalls + getWorkspaceActiveCalls
  {
    const origCallFind = models.TeamCall.find;
    const origCallUpdateMany = models.TeamCall.updateMany;
    const origPartUpdateMany = models.TeamCallParticipant.updateMany;
    const origPartAgg = models.TeamCallParticipant.aggregate;
    const origPartFind = models.TeamCallParticipant.find;
    const origConvFind = models.TeamConversation.find;
    const origMemFind = models.TeamConversationMember.find;

    const call1Id = new mongoose.Types.ObjectId('6d1111111111111111111111');
    const call2Id = new mongoose.Types.ObjectId('6d2222222222222222222222');
    const emitted = [];

    try {
      let callFindStep = 0;
      models.TeamCall.find = () => {
        callFindStep++;
        if (callFindStep === 1) {
          return makeChainable([{ _id: call1Id, conversationId: convId1 }]); // stale ringing
        }
        if (callFindStep === 2) {
          return makeChainable([{ _id: call2Id, conversationId: convId2, status: 'ACTIVE' }]); // open call with 0 joined
        }
        return makeChainable([
          {
            _id: call2Id,
            conversationId: convId2,
            status: 'ACTIVE',
            type: 'audio',
            initiatedBy: { _id: userIdStr, name: 'Caller' }
          }
        ]);
      };
      models.TeamCall.updateMany = async () => ({ modifiedCount: 1 });
      models.TeamCallParticipant.updateMany = async () => ({ modifiedCount: 1 });
      models.TeamCallParticipant.find = () => makeChainable([]);
      let partAggStep = 0;
      models.TeamCallParticipant.aggregate = async () => {
        partAggStep++;
        if (partAggStep === 1) {
          return [{ _id: call2Id, activeCount: 1, joinedCount: 0 }]; // ends call2 in cleanup
        }
        return [{ _id: call2Id, activeParticipantsCount: 2, joinedParticipantsCount: 2 }]; // activeCalls query
      };
      models.TeamConversationMember.find = () => makeChainable([{ conversationId: convId2 }]);
      models.TeamConversation.find = () => makeChainable([{ _id: convId2, type: 'group', name: 'Call Group' }]);

      const req = {
        workspaceId: userIdStr,
        userId: userIdStr,
        app: { get: () => ({ emit: (ev, data) => emitted.push({ ev, data }) }) }
      };
      const res = createMockRes();
      await teamCallController.getWorkspaceActiveCalls(req, res);

      assert.strictEqual(emitted.length, 2, 'Expected stale + abandoned call socket events');
      assert.strictEqual(res.body.activeCalls.length, 1);
      assert.strictEqual(res.body.activeCalls[0].conversationName, 'Call Group');
      console.log('✅ Test 3 Passed: teamCallController batches cleanup & active call enrichment cleanly');
    } finally {
      models.TeamCall.find = origCallFind;
      models.TeamCall.updateMany = origCallUpdateMany;
      models.TeamCallParticipant.updateMany = origPartUpdateMany;
      models.TeamCallParticipant.aggregate = origPartAgg;
      models.TeamCallParticipant.find = origPartFind;
      models.TeamConversation.find = origConvFind;
      models.TeamConversationMember.find = origMemFind;
    }
  }

  // 4. dashboardController.getStats & getCharts single-pass aggregations
  {
    const origSetFindOne = models.Setting.findOne;
    const origMsgCount = models.Message.countDocuments;
    const origContactAgg = models.Contact.aggregate;
    const origTplAgg = models.Template.aggregate;
    const origMsgAgg = models.Message.aggregate;

    try {
      models.Setting.findOne = async () => ({ dailyLimit: 1000, messagingLimitTier: 'TIER_1K' });
      models.Message.countDocuments = async () => 5;
      models.Contact.aggregate = async () => [{ total: 42, today: 3, thisWeek: 10, starred: 4 }];
      models.Template.aggregate = async () => [
        { _id: 'APPROVED', count: 7 },
        { _id: 'PENDING', count: 2 },
        { _id: 'REJECTED', count: 1 }
      ];
      models.Message.aggregate = async (pipeline) => {
        if (pipeline[0].$match.createdAt) {
          return [
            { _id: { bucket: '10:00', direction: 'OUTGOING' }, count: 6 },
            { _id: { bucket: '10:00', direction: 'INCOMING' }, count: 4 }
          ];
        }
        return [
          { _id: 'OUTGOING', count: 100 },
          { _id: 'INCOMING', count: 55 }
        ];
      };

      const statsRes = createMockRes();
      await dashboardController.getStats({ workspaceId: userIdStr }, statsRes);
      assert.strictEqual(statsRes.body.contacts.total, 42);
      assert.strictEqual(statsRes.body.templates.total, 10);
      assert.strictEqual(statsRes.body.templates.approved, 7);
      assert.strictEqual(statsRes.body.messagesOverview.totalMessages, 155);

      const chartsRes = createMockRes();
      await dashboardController.getCharts({ workspaceId: userIdStr, query: { period: 'today' } }, chartsRes);
      assert.strictEqual(chartsRes.body.isHourly, true);
      assert.strictEqual(chartsRes.body.totalSentPeriod, 6);
      assert.strictEqual(chartsRes.body.totalReceivedPeriod, 4);
      const idx10 = chartsRes.body.labels.indexOf('10:00');
      assert.strictEqual(chartsRes.body.sentData[idx10], 6);
      assert.strictEqual(chartsRes.body.receivedData[idx10], 4);
      console.log('✅ Test 4 Passed: dashboardController stats & hourly/daily charts use single-pass aggregations');
    } finally {
      models.Setting.findOne = origSetFindOne;
      models.Message.countDocuments = origMsgCount;
      models.Contact.aggregate = origContactAgg;
      models.Template.aggregate = origTplAgg;
      models.Message.aggregate = origMsgAgg;
    }
  }

  // 5. templateController.syncTemplates bulkWrite + contactController.bulkImport chunked insertMany
  {
    const origSetFindOne = models.Setting.findOne;
    const origAxiosGet = axios.get;
    const origTplFind = models.Template.find;
    const origTplBulk = models.Template.bulkWrite;
    const origContactFind = models.Contact.find;
    const origContactInsertMany = models.Contact.insertMany;

    try {
      models.Setting.findOne = async () => ({ businessAccountId: 'waba_1', accessToken: 'tok' });
      axios.get = async () => ({
        data: {
          data: [
            {
              id: 'm1',
              name: 'otp_auth',
              category: 'AUTHENTICATION',
              status: 'APPROVED',
              components: [
                { type: 'BODY', text: '{{1}} is your code.' },
                { type: 'BUTTONS', buttons: [{ type: 'URL', text: 'Copy code', url: 'https://www.whatsapp.com/otp/copy/{{1}}' }] }
              ]
            },
            {
              id: 'm2',
              name: 'welcome_tpl',
              category: 'MARKETING',
              status: 'PENDING',
              components: [{ type: 'BODY', text: 'Hi {{1}}' }]
            }
          ]
        }
      });

      let bulkOpsSeen = [];
      models.Template.find = () => makeChainable([{ _id: 'tpl_existing', name: 'welcome_tpl', body: 'Old', buttons: [] }]);
      models.Template.bulkWrite = async (ops) => { bulkOpsSeen = ops; return { ok: 1 }; };

      const tplRes = createMockRes();
      await templateController.syncTemplates({ user: { _id: userIdStr } }, tplRes);
      assert.strictEqual(bulkOpsSeen.length, 2);
      assert(bulkOpsSeen.some((op) => op.insertOne && op.insertOne.document.name === 'otp_auth' && op.insertOne.document.buttons[0].type === 'URL'));
      assert(bulkOpsSeen.some((op) => op.updateOne && op.updateOne.filter._id === 'tpl_existing'));

      models.Contact.find = () => makeChainable([{ phone: '919876543210' }]);
      let insertedDocs = [];
      models.Contact.insertMany = async (docs) => { insertedDocs = docs; return docs; };

      const cRes = createMockRes();
      await contactController.bulkImport({
        user: { _id: userIdStr },
        body: {
          contacts: [
            { name: 'Already Exists', phone: '+91 98765 43210' },
            { name: 'New One', phone: '+91 98765 00001' },
            { name: 'Batch Dup', phone: '919876500001' },
            { name: '', phone: '919876500002' }
          ]
        }
      }, cRes);
      assert.strictEqual(insertedDocs.length, 1);
      assert.deepStrictEqual(cRes.body, { success: true, insertedCount: 1, skippedCount: 3 });

      // Also check teamController.listTeamMembers runs parallel count + lean find
      const origUserFindById = models.User.findById;
      const origUserCount = models.User.countDocuments;
      const origUserFind = models.User.find;
      try {
        models.User.findById = () => makeChainable({ featuresEnabled: { teamManagement: true } });
        models.User.countDocuments = async () => 1;
        models.User.find = () => makeChainable([{ _id: agentIdStr, name: 'Agent' }]);
        const tRes = createMockRes();
        await teamController.listTeamMembers({ workspaceId: userIdStr, query: {} }, tRes);
        assert.strictEqual(tRes.body.data.members.length, 1);
        assert.strictEqual(tRes.body.data.pagination.total, 1);
      } finally {
        models.User.findById = origUserFindById;
        models.User.countDocuments = origUserCount;
        models.User.find = origUserFind;
      }

      console.log('✅ Test 5 Passed: syncTemplates bulkWrite, contact bulkImport insertMany, & teamController parallel lean verified');
    } finally {
      models.Setting.findOne = origSetFindOne;
      axios.get = origAxiosGet;
      models.Template.find = origTplFind;
      models.Template.bulkWrite = origTplBulk;
      models.Contact.find = origContactFind;
      models.Contact.insertMany = origContactInsertMany;
    }
  }

  console.log('\n🎉 ALL PHASE 2 BATCH 2A EQUIVALENCE TESTS PASSED!');
}

runTests()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('❌ Batch 2A test failed:', err);
    process.exit(1);
  });
