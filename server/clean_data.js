const mongoose = require('mongoose');
require('dotenv').config({ path: '.env' });
const { Contact, Message, Call, Setting, User } = require('./models');
const cacheService = require('./services/cache.service');
const redisService = require('./services/redis.service');
const { normalizePhone } = require('./utils/phoneNormalizer');

async function runCleanup() {
  await mongoose.connect(process.env.MONGO_URL);
  console.log('[CLEANUP] Connected to MongoDB');

  // 1. Reassign or clean messages mistakenly assigned to 15556549046
  const msgs1555 = await Message.find({ contactPhone: '15556549046' });
  console.log(`[CLEANUP] Found ${msgs1555.length} messages with contactPhone = 15556549046`);

  for (const msg of msgs1555) {
    if (msg.metaMessageId && msg.metaMessageId.startsWith('call_msg_')) {
      const wacid = msg.metaMessageId.replace('call_msg_', '');
      const call = await Call.findOne({ wacid });
      if (call && call.contactPhone && call.contactPhone !== '15556549046') {
        console.log(`[CLEANUP] Reassigning call message ${msg._id} to real customer ${call.contactPhone}`);
        msg.contactPhone = call.contactPhone;
        await msg.save();
      } else {
        console.log(`[CLEANUP] Deleting orphan call message ${msg._id}`);
        await Message.deleteOne({ _id: msg._id });
      }
    } else {
      console.log(`[CLEANUP] Deleting non-call message for business number ${msg._id}`);
      await Message.deleteOne({ _id: msg._id });
    }
  }

  // 2. Fix the unanswered 0-second call at 07:06:01 to MISSED and fix its timestamp
  const missedCallWacid = 'wacid.IhggMDA4M0YxNkU4RUYyREI4MjNBNEQ2MzY2MDM1QjFFQUIcGAsxNTU1NjU0OTA0NhUCABUKAA==';
  const missedCall = await Call.findOne({ wacid: missedCallWacid });
  if (missedCall) {
    const trueEventTime = new Date(1791961517 * 1000); // 2026-10-14T07:05:17.000Z
    missedCall.status = 'MISSED';
    missedCall.startedAt = trueEventTime;
    missedCall.endedAt = trueEventTime;
    missedCall.durationSeconds = 0;
    await missedCall.save();
    console.log('[CLEANUP] Fixed call', missedCallWacid, 'to MISSED at', trueEventTime.toISOString());

    const missedMsg = await Message.findOne({ metaMessageId: `call_msg_${missedCallWacid}` });
    if (missedMsg) {
      missedMsg.createdAt = trueEventTime;
      missedMsg.content = JSON.stringify({
        type: 'call_log',
        status: 'MISSED',
        durationSeconds: 0,
        direction: 'INCOMING',
        wacid: missedCallWacid
      });
      await missedMsg.save();
      console.log('[CLEANUP] Fixed message for call to MISSED at', trueEventTime.toISOString());
    }
  }

  // 3. Delete any contact record for 15556549046
  const deletedContacts = await Contact.deleteMany({ phone: /15556549046/ });
  console.log(`[CLEANUP] Deleted ${deletedContacts.deletedCount} contact records for 15556549046`);

  // 4. Remove 15556549046 from Redis for all users
  const users = await User.find();
  for (const u of users) {
    const userIdStr = u._id.toString();
    await cacheService.removeChat(userIdStr, '15556549046').catch(() => {});
    await cacheService.removeChat(userIdStr, '+15556549046').catch(() => {});
    console.log(`[CLEANUP] Removed 15556549046 from Redis for user ${u.email}`);

    // Update Redis chat summary for 916355225282 with true latest message
    const latestMsg = await Message.findOne({ userId: u._id, contactPhone: '916355225282' }).sort({ createdAt: -1 });
    if (latestMsg) {
      const contactObj = await Contact.findOne({ userId: u._id, phone: '916355225282' });
      if (contactObj) {
        contactObj.lastActivity = latestMsg.createdAt;
        await contactObj.save();
      }
      const chatSummary = {
        phone: '916355225282',
        _id: contactObj ? contactObj._id : undefined,
        name: contactObj ? contactObj.name : '916355225282',
        email: contactObj?.email || '',
        tags: contactObj?.tags || [],
        notes: contactObj?.notes || '',
        about: contactObj?.about || 'Hey there! I am using WhatsApp.',
        lastActivity: latestMsg.createdAt,
        isSaved: !!contactObj,
        isStarred: contactObj ? contactObj.isStarred : false,
        needsAction: contactObj ? contactObj.needsAction : false,
        assignedAgentId: contactObj ? contactObj.assignedAgentId : null,
        customAttributes: contactObj && contactObj.customAttributes ? (contactObj.customAttributes instanceof Map ? Object.fromEntries(contactObj.customAttributes) : contactObj.customAttributes) : {},
        unreadCount: 0,
        lastMessage: {
          content: latestMsg.content,
          direction: latestMsg.direction,
          createdAt: latestMsg.createdAt,
          type: latestMsg.type,
          status: latestMsg.status
        }
      };
      await cacheService.updateChatSummary(userIdStr, '916355225282', chatSummary, new Date(latestMsg.createdAt).getTime());
      console.log(`[CLEANUP] Updated chatSummary for 916355225282 with latest message: "${latestMsg.content.slice(0, 40)}" at ${latestMsg.createdAt.toISOString()}`);
    }
  }

  console.log('[CLEANUP] Cleanup completed successfully!');
  process.exit(0);
}

runCleanup().catch(err => {
  console.error('[CLEANUP ERROR]', err);
  process.exit(1);
});
