const axios = require('axios');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const adsResponseService = require('../services/adsResponse.service');
const { User, Setting, Template, Message, Contact, BulkCampaignLog, Notification, WhatsAppCallingSetting, Call, CallEvent, Voicemail, WhatsAppGroup, WebhookEvent, AdsResponse } = require('../models');
const metaPricingHelper = require('../utils/metaPricingHelper');
const metaConfig = require('../integrations/meta/meta.config');
const bulkSenderService = require('../services/bulkSender.service');
const callingService = require('../services/calling.service');
const { normalizePhone } = require('../utils/phoneNormalizer');
const { logWebhookPayload } = require('../utils/webhookLogger');
const { getDisplayError } = require('../utils/errorHelper');
const cacheService = require('../services/cache.service');
const logger = require('../utils/logger');

const uploadsDir = path.join(__dirname, '..', 'uploads');



class WebhookController {
  /**
   * Meta Webhook Verification handshake (GET)
   * GET /api/webhook
   */
  async verifyWebhook(req, res) {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];

    const localVerifyToken = process.env.WHATSAPP_VERIFY_TOKEN || 'Umang@123';

    if (mode === 'subscribe' && token === localVerifyToken) {
      console.log('Webhook verified successfully!');
      return res.status(200).send(challenge);
    }

    res.status(403).send('Verification token mismatch');
  }

  /**
   * Meta Webhook Payload Receiver (POST)
   * POST /api/webhook
   */
  async receivePayload(req, res) {
    const body = req.body;
    const isDev = process.env.DEVELOPMENT === 'true' || process.env.development === 'true';
    if (isDev) {
      console.log('[WEBHOOK] Payload received:', JSON.stringify(body, null, 2));
    } else {
      console.log(`[WEBHOOK] Payload received (${Array.isArray(body?.entry) ? body.entry.length : 0} entries)`);
    }
    logWebhookPayload(body);

    // Optional HMAC signature verification if signature header & rawBody are present
    const signature = req.headers['x-hub-signature-256'];
    if (signature && req.rawBody) {
      const appSecret = process.env.META_APP_SECRET || process.env.APP_SECRET;
      if (appSecret) {
        try {
          const expectedSig = 'sha256=' + crypto.createHmac('sha256', appSecret).update(req.rawBody).digest('hex');
          if (signature !== expectedSig) {
            console.warn('[WEBHOOK SECURITY] Signature mismatch with system app secret. Will verify per-tenant.');
          }
        } catch (sigErr) {
          console.warn('[WEBHOOK SECURITY] Signature check error:', sigErr.message);
        }
      }
    }

    const io = req.app.get('io') || req.app.get('socketio');

    try {
      if (!body || body.object !== 'whatsapp_business_account') {
        console.log('[WEBHOOK] Ignored: Not a whatsapp_business_account object.');
        return res.status(200).send('EVENT_RECEIVED');
      }

      if (!body.entry || !Array.isArray(body.entry)) {
        console.log('[WEBHOOK] Ignored: Missing or invalid entry array.');
        return res.status(200).send('EVENT_RECEIVED');
      }

      // Immediately flush 200 ACK so Meta does not time out and retry during heavy downstream media/workflow processing
      res.status(200).send('EVENT_RECEIVED');

      for (const entry of body.entry) {
        if (!entry.changes || !Array.isArray(entry.changes)) {
          continue;
        }

        for (const change of entry.changes) {
          const value = change.value;
          if (!value) {
            continue;
          }

          // 1. Process Message Template Status Updates
          if (change.field === 'message_template_status_update' || value.type === 'message_template_status_update') {
            const wabaId = entry.id;
            const templateName = value.template_name;
            const newStatus = value.status ? value.status.toUpperCase() : 'PENDING';

            console.log(`[WEBHOOK TEMPLATE] Received status update. WABA ID: ${wabaId}, Name: ${templateName}, Status: ${newStatus}`);

            const setting = await Setting.findOne({ businessAccountId: wabaId });
            if (!setting) {
              console.warn(`[WEBHOOK TEMPLATE] Ignored: No settings configured for WABA ID: ${wabaId}`);
              continue;
            }

            let localTpl = null;
            if (value.template_id) {
              localTpl = await Template.findOne({
                userId: setting.userId,
                $or: [
                  { metaTemplateId: value.template_id },
                  { templateId: value.template_id }
                ]
              });
            }
            if (!localTpl) {
              localTpl = await Template.findOne({ userId: setting.userId, name: templateName });
            }

            if (localTpl) {
              localTpl.metaStatus = newStatus;
              localTpl.lastSyncedAt = new Date();
              if (value.template_id) {
                localTpl.metaTemplateId = value.template_id;
                localTpl.templateId = value.template_id;
              }
              if (value.rejection_reason) {
                localTpl.rejectionReason = value.rejection_reason;
              }

              // Update compatible CRM status only if safe
              const allowedCRMStatuses = ['PENDING', 'APPROVED', 'REJECTED', 'DRAFT', 'PAUSED', 'DISABLED'];
              if (allowedCRMStatuses.includes(newStatus)) {
                localTpl.status = newStatus;
              }

              await localTpl.save();
              console.log(`[WEBHOOK TEMPLATE] Updated local template status: ${templateName} -> ${newStatus}`);

              const notif = new Notification({
                userId: setting.userId,
                title: `Template Status Update`,
                message: `Your Meta message template "${templateName}" is now ${newStatus}.`,
                type: newStatus === 'APPROVED' ? 'SUCCESS' : newStatus === 'REJECTED' ? 'ERROR' : 'INFO'
              });
              await notif.save();

              if (io) {
                io.to(`user_${setting.userId}`).emit('new_notification', notif);
              }
            } else {
              console.warn(`[WEBHOOK TEMPLATE] Template not found in DB for name: ${templateName}`);
            }
            continue;
          }

          // 1B. Process Account Settings Updates (e.g., Calling settings sync)
          if (change.field === 'account_settings_update') {
            const wabaId = entry.id;
            console.log(`[WEBHOOK CALLING SETTINGS] Received account_settings_update for WABA ID: ${wabaId}`);
            const setting = await Setting.findOne({ businessAccountId: wabaId });
            if (setting) {
              callingService.syncCallingSettings(setting.userId).catch(e => console.warn('[WEBHOOK CALLING] Sync error:', e.message));
            }
            continue;
          }

          // 1C. Process Account Updates (Calling Restrictions / Violations)
          if (change.field === 'account_update') {
            const wabaId = entry.id;
            console.log(`[WEBHOOK ACCOUNT UPDATE] Received account_update for WABA ID: ${wabaId}:`, JSON.stringify(value));
            const setting = await Setting.findOne({ businessAccountId: wabaId });
            if (setting) {
              const restriction = value.calling_restriction || value.restriction;
              if (restriction || value.event?.toLowerCase().includes('calling')) {
                let dbCallingSetting = await WhatsAppCallingSetting.findOne({ userId: setting.userId });
                if (!dbCallingSetting) {
                  dbCallingSetting = new WhatsAppCallingSetting({
                    userId: setting.userId,
                    phoneNumberId: setting.phoneNumberId,
                    wabaId
                  });
                }
                dbCallingSetting.callingRestriction = {
                  isRestricted: true,
                  reason: restriction?.reason || value.event || 'Calling functionality restricted by WhatsApp policy',
                  expiration: restriction?.expiration ? new Date(restriction.expiration) : null
                };
                await dbCallingSetting.save();

                const notif = new Notification({
                  userId: setting.userId,
                  title: 'WhatsApp Calling Restricted',
                  message: `WhatsApp Calling has been restricted. Reason: ${dbCallingSetting.callingRestriction.reason}`,
                  type: 'ERROR'
                });
                await notif.save();
                if (io) {
                  io.to(`user_${setting.userId}`).emit('new_notification', notif);
                  io.to(`user_${setting.userId}`).emit('calling_restriction_alert', dbCallingSetting.callingRestriction);
                }
              }
            }
            continue;
          }

          const phoneNumberId = value.metadata?.phone_number_id;
          if (!phoneNumberId) {
            console.warn('[WEBHOOK] Ignored change: Missing value.metadata.phone_number_id.');
            continue;
          }

          const { data: setting } = await cacheService.getOrSet(
            `crm:v1:settingByPhone:${phoneNumberId}`,
            async () => await Setting.findOne({ phoneNumberId }),
            43200
          );
          if (!setting) {
            console.warn(`[WEBHOOK] Ignored change: No setting found for Phone Number ID: ${phoneNumberId}`);
            continue;
          }

          const userId = setting.userId;

          // 1D. Process WhatsApp Groups Metadata Updates
          const groupFields = ['group_lifecycle_update', 'group_participants_update', 'group_settings_update', 'group_status_update'];
          if (groupFields.includes(change.field) || value.groups || value.group) {
            await this._processGroupMetadataUpdates(change.field, value, setting, io);
            continue;
          }

          // 1E. Process Calling Lifecycle Events (calls, call_event)
          if (change.field === 'calls' || value.calls || value.call_event) {
            const callDataList = value.calls || (value.call_event ? [value.call_event] : []);
            for (const callPayload of callDataList) {
              try {
                const wacid = callPayload.id || callPayload.wacid || callPayload.call_id;
                const rawStatus = callPayload.status || callPayload.event || 'INITIATED';
                const statusMap = {
                  'initiated': 'RINGING',
                  'offer': 'RINGING',
                  'offered': 'RINGING',
                  'ringing': 'RINGING',
                  'connect': 'RINGING',
                  'connecting': 'RINGING',
                  'connected': 'CONNECTED',
                  'accept': 'ANSWERED',
                  'accepted': 'ANSWERED',
                  'answered': 'ANSWERED',
                  'completed': 'COMPLETED',
                  'terminate': 'COMPLETED',
                  'terminated': 'COMPLETED',
                  'ended': 'COMPLETED',
                  'missed': 'MISSED',
                  'reject': 'REJECTED',
                  'rejected': 'REJECTED',
                  'failed': 'FAILED',
                  'voicemail': 'VOICEMAIL'
                };

                const businessPhone = normalizePhone(value.metadata?.display_phone_number || setting.phoneNumber || '');
                const fromPhone = normalizePhone(callPayload.from || '');
                const toPhone = normalizePhone(callPayload.to || '');
                const peerJidPhone = callPayload.peer_JID ? normalizePhone(callPayload.peer_JID.split('@')[0]) : '';

                let rawDirection = (callPayload.direction || '').toUpperCase();
                if (rawDirection === 'USER_INITIATED' || rawDirection === 'INCOMING') {
                  rawDirection = 'INCOMING';
                } else if (rawDirection === 'BUSINESS_INITIATED' || rawDirection === 'OUTGOING') {
                  rawDirection = 'OUTGOING';
                } else if (businessPhone && fromPhone && fromPhone === businessPhone) {
                  rawDirection = 'OUTGOING';
                } else if (businessPhone && toPhone && toPhone === businessPhone) {
                  rawDirection = 'INCOMING';
                } else {
                  rawDirection = (fromPhone && fromPhone !== businessPhone) ? 'INCOMING' : 'OUTGOING';
                }
                const direction = rawDirection;

                let contactPhone = '';
                if (direction === 'OUTGOING') {
                  contactPhone = (toPhone && toPhone !== businessPhone)
                    ? toPhone
                    : ((peerJidPhone && peerJidPhone !== businessPhone) ? peerJidPhone : (fromPhone !== businessPhone ? fromPhone : ''));
                } else {
                  contactPhone = (fromPhone && fromPhone !== businessPhone)
                    ? fromPhone
                    : ((peerJidPhone && peerJidPhone !== businessPhone) ? peerJidPhone : (toPhone !== businessPhone ? toPhone : ''));
                }

                if (!contactPhone || (businessPhone && contactPhone === businessPhone)) {
                  console.warn(`[WEBHOOK CALL EVENT] Skipped call event: Resolved phone '${contactPhone}' matches businessPhone '${businessPhone}' or is empty.`);
                  continue;
                }

                const eventTimestampSeconds = Number(callPayload.timestamp);
                const eventTime = (!isNaN(eventTimestampSeconds) && eventTimestampSeconds > 0)
                  ? new Date(eventTimestampSeconds * 1000)
                  : new Date();

                let status = statusMap[rawStatus.toLowerCase()] || rawStatus.toUpperCase();
                // When callee answers outbound call, Meta sends event 'connect' with sdp_type 'answer'
                if (rawStatus.toLowerCase() === 'connect') {
                  if (callPayload.session?.sdp_type === 'answer' || direction === 'OUTGOING') {
                    status = 'CONNECTED';
                  } else {
                    status = 'RINGING';
                  }
                }

                const isTerminated = ['COMPLETED', 'MISSED', 'REJECTED', 'FAILED', 'VOICEMAIL'].includes(status) || rawStatus.toLowerCase() === 'terminate';

                console.log(`[WEBHOOK CALL EVENT] WACID: ${wacid}, RawStatus: ${rawStatus} -> Status: ${status}, Phone: ${contactPhone}, Direction: ${direction}, EventTime: ${eventTime.toISOString()}`);

                if (contactPhone) {
                  let dbContact = await Contact.findOne({ userId, phone: contactPhone });
                  let dbCall = await Call.findOne({ $or: [{ wacid }, { internalCallId: wacid }] });

                  let durSec = callPayload.duration || callPayload.durationSeconds || dbCall?.durationSeconds || 0;
                  const wasAnswered = !!(dbCall?.answeredAt || status === 'ANSWERED' || status === 'CONNECTED');

                  if (isTerminated && !wasAnswered && durSec <= 0 && status === 'COMPLETED') {
                    status = direction === 'INCOMING' ? 'MISSED' : 'MISSED';
                  }

                  if (!dbCall) {
                    dbCall = new Call({
                      internalCallId: `call_${wacid || Date.now()}`,
                      wacid,
                      userId,
                      phoneNumberId,
                      contactPhone,
                      contactId: dbContact ? dbContact._id : null,
                      direction,
                      status,
                      sdpOffer: callPayload.session?.sdp_type === 'offer' ? callPayload.session.sdp : null,
                      sdpAnswer: callPayload.session?.sdp_type === 'answer' ? callPayload.session.sdp : null,
                      startedAt: eventTime,
                      answeredAt: (status === 'CONNECTED' || status === 'ANSWERED') ? eventTime : null,
                      endedAt: isTerminated ? eventTime : null,
                      durationSeconds: durSec,
                      rawMetadata: callPayload
                    });
                  } else {
                    dbCall.status = status;
                    if (wacid && !dbCall.wacid) dbCall.wacid = wacid;
                    if (contactPhone && (!dbCall.contactPhone || dbCall.contactPhone === businessPhone)) {
                      dbCall.contactPhone = contactPhone;
                    }
                    if (callPayload.session?.sdp) {
                      if (callPayload.session.sdp_type === 'answer' || direction === 'OUTGOING') {
                        dbCall.sdpAnswer = callPayload.session.sdp;
                      } else if (callPayload.session.sdp_type === 'offer' || direction === 'INCOMING') {
                        dbCall.sdpOffer = callPayload.session.sdp;
                      }
                    }
                    dbCall.rawMetadata = callPayload;

                    if ((status === 'ANSWERED' || status === 'CONNECTED') && !dbCall.answeredAt) {
                      dbCall.answeredAt = eventTime;
                    }
                    if (isTerminated) {
                      dbCall.endedAt = eventTime;
                      if (dbCall.answeredAt) {
                        dbCall.durationSeconds = Math.max(0, Math.round((dbCall.endedAt.getTime() - dbCall.answeredAt.getTime()) / 1000));
                      } else if (callPayload.duration || callPayload.durationSeconds) {
                        dbCall.durationSeconds = callPayload.duration || callPayload.durationSeconds;
                      }
                      if (!dbCall.answeredAt && (!dbCall.durationSeconds || dbCall.durationSeconds <= 0) && status === 'COMPLETED') {
                        status = direction === 'INCOMING' ? 'MISSED' : 'MISSED';
                        dbCall.status = status;
                      }
                    }
                  }
                  await dbCall.save();

                  const callEventLog = new CallEvent({
                    callId: dbCall.internalCallId,
                    wacid,
                    eventType: status,
                    payload: callPayload
                  });
                  await callEventLog.save();

                  try {
                    const isEnded = ['COMPLETED', 'MISSED', 'REJECTED', 'FAILED', 'VOICEMAIL'].includes(status);
                    const isConnected = status === 'CONNECTED' || status === 'ANSWERED';
                    const isRinging = ['RINGING', 'OFFER', 'INITIATED', 'CONNECT'].includes(status);

                    if (isEnded || isConnected || isRinging) {
                      const callLogPayload = JSON.stringify({
                        type: 'call_log',
                        status: isEnded ? status : (isConnected ? 'CONNECTED' : (direction === 'OUTGOING' ? 'CALLING' : 'RINGING')),
                        durationSeconds: dbCall.durationSeconds || 0,
                        direction: direction,
                        wacid: wacid
                      });

                      let callMsg = await Message.findOne({ userId, metaMessageId: `call_msg_${wacid}` });
                      if (!callMsg) {
                        callMsg = new Message({
                          userId,
                          contactPhone,
                          direction,
                          type: 'CALL_LOG',
                          content: callLogPayload,
                          status: 'DELIVERED',
                          metaMessageId: `call_msg_${wacid}`,
                          source: 'whatsapp',
                          createdAt: dbCall.startedAt || eventTime
                        });
                      } else {
                        if (callMsg.contactPhone === businessPhone) {
                          callMsg.contactPhone = contactPhone;
                        }
                        callMsg.content = callLogPayload;
                        callMsg.status = 'DELIVERED';
                      }
                      await callMsg.save();

                      await callingService.syncCallMessageAndChatSummary({
                        userId,
                        contactPhone,
                        messageDoc: callMsg,
                        io
                      });
                    }
                  } catch (mErr) {
                    console.error('[WEBHOOK CALL MSG ERROR]', mErr.message);
                  }

                  if (io) {
                    const sdpAnswer = (callPayload.session?.sdp_type === 'answer' || direction === 'OUTGOING')
                      ? (callPayload.session?.sdp || dbCall.sdpAnswer || null)
                      : (dbCall.sdpAnswer || null);
                    const sdpOffer = (callPayload.session?.sdp_type === 'offer' || direction === 'INCOMING')
                      ? (callPayload.session?.sdp || dbCall.sdpOffer || null)
                      : (dbCall.sdpOffer || null);

                    const callSocketPayload = {
                      call: dbCall,
                      contact: dbContact,
                      sdpAnswer,
                      sdpOffer,
                      sdpType: callPayload.session?.sdp_type || (sdpAnswer ? 'answer' : 'offer')
                    };

                    console.log(`[WEBHOOK CALL] Broadcasting call:status_changed to user_${userId}. Status: ${status}, Direction: ${direction}, HasAnswer: ${!!sdpAnswer}`);
                    io.to(`user_${userId}`).emit('call:status_changed', callSocketPayload);
                    if ((status === 'RINGING' || status === 'OFFER' || status === 'INITIATED') && direction === 'INCOMING') {
                      console.log(`[WEBHOOK CALL] Broadcasting call:incoming with WebRTC SDP offer for ${contactPhone} to user_${userId}`);
                      io.to(`user_${userId}`).emit('call:incoming', callSocketPayload);
                    }
                  }
                }
              } catch (callErr) {
                console.error(`[WEBHOOK CALL PROCESSING ERROR] ${callErr.message}`, callErr);
              }
            }
          }

          // 2. Process Message Status Updates (sent, delivered, read, failed)
          if (value.statuses && Array.isArray(value.statuses)) {
            for (const statusObj of value.statuses) {
              const metaMessageId = statusObj.id;
              const rawStatus = statusObj.status;
              const status = rawStatus?.toUpperCase();

              console.log(`[WEBHOOK STATUS] Received update for Message Meta ID: ${metaMessageId}. Status: ${status}`);

              // Handle Group Statuses & Pricing Updates
              if (statusObj.recipient_type === 'group' || statusObj.recipient_participant_id) {
                const groupTargetMsg = await Message.findOne({ userId, metaMessageId });
                if (groupTargetMsg) {
                  groupTargetMsg.status = status;
                  if (statusObj.pricing) {
                    groupTargetMsg.pricing = metaPricingHelper.parsePricing(statusObj.pricing);
                  }
                  const participantId = statusObj.recipient_participant_id;
                  if (participantId) {
                    const eventTime = statusObj.timestamp ? new Date(parseInt(statusObj.timestamp) * 1000) : new Date();
                    if (status === 'READ') {
                      if (!groupTargetMsg.readBy.some(r => r.participantId === participantId)) {
                        groupTargetMsg.readBy.push({ participantId, readAt: eventTime });
                      }
                    } else if (status === 'DELIVERED') {
                      if (!groupTargetMsg.deliveredTo.some(d => d.participantId === participantId)) {
                        groupTargetMsg.deliveredTo.push({ participantId, deliveredAt: eventTime });
                      }
                    }
                  }
                  await groupTargetMsg.save();
                  if (io) {
                    io.to(`user_${userId}`).emit('message_status_update', groupTargetMsg);
                    io.to(`user_${userId}`).emit('group_message_status_update', groupTargetMsg);
                  }
                  continue;
                }
              }

              // Update Bulk Campaign Log if it exists
              try {
                const bulkLog = await BulkCampaignLog.findOne({ userId, metaMessageId });
                if (bulkLog) {
                  if (['SENT', 'DELIVERED', 'READ', 'FAILED'].includes(status)) {
                    const statusPrecedence = { 'PENDING': 0, 'SENT': 1, 'DELIVERED': 2, 'READ': 3, 'FAILED': 4 };
                    const currentPrecedence = statusPrecedence[bulkLog.status] || 0;
                    const newPrecedence = statusPrecedence[status] || 0;

                    const isCurrentlyFailed = bulkLog.status === 'FAILED';
                    const isIncomingSuccess = ['SENT', 'DELIVERED', 'READ'].includes(status);

                    if (isIncomingSuccess && isCurrentlyFailed) {
                      bulkLog.status = status;
                      bulkLog.errorMessage = null; // Clear previous error
                      await bulkLog.save();
                      console.log(`[WEBHOOK STATUS] Overrode FAILED BulkCampaignLog to ${status}. Meta ID: ${metaMessageId}`);
                      await bulkSenderService.updateCampaignAggregates(bulkLog.campaignId, io);
                    } else if (newPrecedence > currentPrecedence) {
                      bulkLog.status = status;
                      if (status === 'FAILED' && statusObj.errors?.[0]) {
                        const errorMsg = statusObj.errors[0].message || 'Meta API Webhook Error';
                        const isDev = process.env.DEVELOPMENT === 'true' || process.env.development === 'true';
                        bulkLog.errorMessage = getDisplayError(errorMsg, 'Failed to send bulk message', isDev);
                      }
                      await bulkLog.save();
                      console.log(`[WEBHOOK STATUS] Updated BulkCampaignLog status in DB. Meta ID: ${metaMessageId} -> ${status}`);
                      await bulkSenderService.updateCampaignAggregates(bulkLog.campaignId, io);
                    }
                  }
                }
              } catch (bulkErr) {
                console.error(`[WEBHOOK STATUS] Error updating BulkCampaignLog:`, bulkErr.message);
              }

              let targetMsg = await Message.findOne({ userId, metaMessageId });
              if (!targetMsg) {
                const recipientPhone = statusObj.recipient_id;
                if (recipientPhone) {
                  const normalizedRecipientPhone = normalizePhone(recipientPhone);

                  // Race-condition Fallback: Check if there is a PENDING or recent outgoing message to this contact phone in the last 30 seconds
                  const thirtySecondsAgo = new Date(Date.now() - 30000);
                  targetMsg = await Message.findOne({
                    userId,
                    contactPhone: normalizedRecipientPhone,
                    direction: 'OUTGOING',
                    $or: [
                      { metaMessageId: { $in: [null, undefined, ''] } },
                      { status: 'PENDING' }
                    ],
                    createdAt: { $gte: thirtySecondsAgo }
                  }).sort({ createdAt: -1 });

                  const broadcastStatusUpdate = async (msg) => {
                    if (io) {
                      io.to(`user_${userId}`).emit('message_status_update', msg);
                      if (msg.senderId && msg.senderId.toString() !== userId.toString()) {
                        io.to(`user_${msg.senderId}`).emit('message_status_update', msg);
                      }
                    }
                    try {
                      const userIdStr = userId.toString();
                      const cleanP = (msg.contactPhone || '').replace(/\D/g, '');
                      const phoneKeys = Array.from(new Set([cleanP, msg.contactPhone].filter(Boolean)));
                      for (const pKey of phoneKeys) {
                        const summary = await cacheService.getChatSummary(userIdStr, pKey);
                        if (summary && summary.lastMessage) {
                          const isMatch = !summary.lastMessage.metaMessageId ||
                            summary.lastMessage.metaMessageId === msg.metaMessageId ||
                            (summary.lastMessage._id && msg._id && summary.lastMessage._id.toString() === msg._id.toString()) ||
                            summary.lastMessage.direction === 'OUTGOING';

                          if (isMatch) {
                            summary.lastMessage.status = msg.status;
                            if (msg.metaMessageId) summary.lastMessage.metaMessageId = msg.metaMessageId;
                            if (msg._id) summary.lastMessage._id = msg._id;
                            await cacheService.updateChatSummary(userIdStr, pKey, summary, new Date(summary.lastMessage.createdAt || Date.now()).getTime());
                          }
                        }
                      }
                    } catch (cErr) {
                      console.warn('[WEBHOOK STATUS CACHE UPDATE WARNING]', cErr.message);
                    }
                  };

                  if (targetMsg) {
                    // Link the wamid to this message and update status!
                    targetMsg.metaMessageId = metaMessageId;
                    targetMsg.status = status;
                    await targetMsg.save();
                    console.log(`[WEBHOOK STATUS] Successfully linked wamid ${metaMessageId} to outgoing message ${targetMsg._id}`);

                    await broadcastStatusUpdate(targetMsg);
                  } else {
                    // No pending message matches, so this is indeed from a third-party/external tool
                    let contact = await Contact.findOne({ userId, phone: normalizedRecipientPhone });
                    if (!contact) {
                      contact = new Contact({
                        userId,
                        name: normalizedRecipientPhone,
                        phone: normalizedRecipientPhone,
                        tags: ['New Lead'],
                        lastActivity: new Date(parseInt(statusObj.timestamp) * 1000)
                      });
                      await contact.save();
                      console.log(`[WEBHOOK STATUS] Auto-created contact for external outgoing message: ${normalizedRecipientPhone}`);
                    } else {
                      contact.lastActivity = new Date(parseInt(statusObj.timestamp) * 1000);
                      await contact.save();
                    }

                    targetMsg = new Message({
                      userId,
                      contactPhone: normalizedRecipientPhone,
                      direction: 'OUTGOING',
                      type: 'TEXT',
                      content: 'Message sent from external tool',
                      status: status,
                      metaMessageId: metaMessageId,
                      createdAt: new Date(parseInt(statusObj.timestamp) * 1000)
                    });
                    await targetMsg.save();
                    console.log(`[WEBHOOK STATUS] Saved placeholder outgoing message from external tool. Meta ID: ${metaMessageId}`);

                    try {
                      const userIdStr = userId.toString();
                      const chatSummary = {
                        phone: normalizedRecipientPhone,
                        _id: contact ? contact._id : undefined,
                        name: contact ? contact.name : normalizedRecipientPhone,
                        email: contact?.email || '',
                        tags: contact?.tags || [],
                        notes: contact?.notes || '',
                        about: contact?.about || 'Hey there! I am using WhatsApp.',
                        lastActivity: targetMsg.createdAt,
                        isSaved: !!contact,
                        isStarred: contact ? !!contact.isStarred : false,
                        needsAction: contact ? !!contact.needsAction : false,
                        assignedAgentId: contact ? contact.assignedAgentId : null,
                        customAttributes: contact && contact.customAttributes ? (contact.customAttributes instanceof Map ? Object.fromEntries(contact.customAttributes) : contact.customAttributes) : {},
                        unreadCount: await cacheService.getUnreadCount(userIdStr, normalizedRecipientPhone),
                        lastMessage: {
                          _id: targetMsg._id,
                          metaMessageId: targetMsg.metaMessageId,
                          content: targetMsg.content,
                          direction: targetMsg.direction,
                          createdAt: targetMsg.createdAt,
                          type: targetMsg.type,
                          status: targetMsg.status
                        }
                      };
                      await cacheService.updateChatSummary(userIdStr, normalizedRecipientPhone, chatSummary, targetMsg.createdAt.getTime());
                    } catch (cErr) {}

                    if (io) {
                      io.to(`user_${userId}`).emit('new_message', targetMsg);
                    }
                  }
                }
              } else {
                const broadcastStatusUpdate = async (msg) => {
                  if (io) {
                    io.to(`user_${userId}`).emit('message_status_update', msg);
                    if (msg.senderId && msg.senderId.toString() !== userId.toString()) {
                      io.to(`user_${msg.senderId}`).emit('message_status_update', msg);
                    }
                  }
                  try {
                    const userIdStr = userId.toString();
                    const cleanP = (msg.contactPhone || '').replace(/\D/g, '');
                    const phoneKeys = Array.from(new Set([cleanP, msg.contactPhone].filter(Boolean)));
                    for (const pKey of phoneKeys) {
                      const summary = await cacheService.getChatSummary(userIdStr, pKey);
                      if (summary && summary.lastMessage) {
                        const isMatch = !summary.lastMessage.metaMessageId ||
                          summary.lastMessage.metaMessageId === msg.metaMessageId ||
                          (summary.lastMessage._id && msg._id && summary.lastMessage._id.toString() === msg._id.toString()) ||
                          summary.lastMessage.direction === 'OUTGOING';

                        if (isMatch) {
                          summary.lastMessage.status = msg.status;
                          if (msg.metaMessageId) summary.lastMessage.metaMessageId = msg.metaMessageId;
                          if (msg._id) summary.lastMessage._id = msg._id;
                          await cacheService.updateChatSummary(userIdStr, pKey, summary, new Date(summary.lastMessage.createdAt || Date.now()).getTime());
                        }
                      }
                    }
                  } catch (cErr) {
                    console.warn('[WEBHOOK STATUS CACHE UPDATE WARNING]', cErr.message);
                  }
                };

                if (['SENT', 'DELIVERED', 'READ', 'FAILED'].includes(status)) {
                  const statusPrecedence = { 'SENT': 1, 'DELIVERED': 2, 'READ': 3, 'FAILED': 4 };
                  const currentPrecedence = statusPrecedence[targetMsg.status] || 0;
                  const newPrecedence = statusPrecedence[status] || 0;

                  const isCurrentlyFailed = targetMsg.status === 'FAILED';
                  const isIncomingSuccess = ['SENT', 'DELIVERED', 'READ'].includes(status);

                  if (isIncomingSuccess && isCurrentlyFailed) {
                    targetMsg.status = status;
                    targetMsg.errorMessage = null; // Clear previous error
                    await targetMsg.save();
                    console.log(`[WEBHOOK STATUS] Overrode FAILED message status to ${status}. Meta ID: ${metaMessageId}`);

                    await broadcastStatusUpdate(targetMsg);
                  } else if (newPrecedence > currentPrecedence) {
                    targetMsg.status = status;
                    if (status === 'FAILED' && statusObj.errors?.[0]) {
                      const errorMsg = statusObj.errors[0].message || 'Meta API Webhook Error';
                      const isDev = process.env.DEVELOPMENT === 'true' || process.env.development === 'true';
                      targetMsg.errorMessage = getDisplayError(errorMsg, 'Failed to send message', isDev);
                    }
                    await targetMsg.save();
                    console.log(`[WEBHOOK STATUS] Updated message status in DB. Meta ID: ${metaMessageId} -> ${status}`);

                    await broadcastStatusUpdate(targetMsg);
                  } else {
                    console.log(`[WEBHOOK STATUS] Skipped status regression: current is ${targetMsg.status}, received ${status}`);
                  }
                }
              }
            }
          }

          // 3. Process Incoming & Echoed Messages
          const incomingMessages = value.messages || value.smb_message_echoes || [];
          if (incomingMessages && Array.isArray(incomingMessages)) {
            for (const msg of incomingMessages) {
              const metaMessageId = msg.id || msg.message_id;
              const timestamp = msg.timestamp ? new Date(parseInt(msg.timestamp) * 1000) : new Date();

              console.log(`[WEBHOOK MSG] Processing message event. Meta ID: ${metaMessageId}, Type: ${msg.type}`);

              // Filter out unsupported message types or reactions
              const isDevMode = process.env.DEVELOPMENT === 'true' || process.env.development === 'true';
              const supportedTypes = ['text', 'document', 'image', 'video', 'audio', 'voice', 'sticker', 'location', 'interactive', 'button', 'contacts', 'call'];

              if (!isDevMode && !supportedTypes.includes(msg.type)) {
                console.log(`[WEBHOOK MSG] Ignoring unsupported message type "${msg.type}" because DEVELOPMENT mode is false.`);
                continue;
              }

              const isOutgoing = !!msg.to || change.field === 'smb_message_echoes' || (value.metadata?.display_phone_number && msg.from === value.metadata.display_phone_number);

              // Detect incoming or outgoing Group Message
              const isGroupMessage = !!(msg.group_id || msg.recipient_type === 'group' || (msg.context && msg.context.group_id));
              const groupId = msg.group_id || (msg.context && msg.context.group_id) || (msg.recipient_type === 'group' ? msg.to : null);

              if (isGroupMessage && groupId) {
                await this._processGroupIncomingMessage(msg, groupId, setting, value, change, io);
                continue;
              }

              const contactPhone = isOutgoing ? (msg.to || msg.from) : msg.from;
              const direction = isOutgoing ? 'OUTGOING' : 'INCOMING';

              if (!contactPhone) {
                console.warn('[WEBHOOK MSG] Ignored message: No contact phone number found.');
                continue;
              }

              const normalizedContactPhone = normalizePhone(contactPhone);

              let targetMsg = await Message.findOne({ userId, metaMessageId });
              let isUpdate = false;

              if (targetMsg) {
                if (targetMsg.content === 'Message sent from external tool' && (msg.type || msg.text?.body)) {
                  isUpdate = true;
                  console.log(`[WEBHOOK MSG] Found placeholder message. Updating with actual content. Meta ID: ${metaMessageId}`);
                } else {
                  console.log(`[WEBHOOK MSG] Duplicate message detected. Meta ID: ${metaMessageId}. Ignoring.`);
                  continue;
                }
              }

              let contact = await Contact.findOne({ userId, phone: normalizedContactPhone });
              const incomingProfileName = value.contacts?.[0]?.profile?.name;

              if (!contact) {
                const profileName = incomingProfileName || normalizedContactPhone;
                contact = new Contact({
                  userId,
                  name: profileName,
                  phone: normalizedContactPhone,
                  tags: ['New Lead'],
                  lastActivity: timestamp
                });
                await contact.save();
                console.log(`[WEBHOOK MSG] Auto-created new contact: ${profileName} (${normalizedContactPhone})`);
              } else {
                contact.lastActivity = timestamp;
                if (incomingProfileName) {
                  const currentName = contact.name;
                  const shouldUpdateName = !currentName ||
                    currentName.trim() === '' ||
                    currentName === contact.phone ||
                    currentName === normalizedContactPhone;

                  if (shouldUpdateName) {
                    console.log(`[WEBHOOK MSG] Syncing profile name for existing contact: "${currentName}" -> "${incomingProfileName}" (${normalizedContactPhone})`);
                    contact.name = incomingProfileName;
                  }
                }
                await contact.save();
                console.log(`[WEBHOOK MSG] Updated lastActivity for existing contact: ${contact.name} (${normalizedContactPhone})`);
              }

              let type = 'TEXT';
              let content = '';
              let fileUrl = null;
              let fileName = null;

              if (msg.type === 'text') {
                type = 'TEXT';
                content = msg.text?.body || '';
              } else if (['document', 'image', 'video', 'audio', 'voice', 'sticker'].includes(msg.type)) {
                type = msg.type.toUpperCase();
                const mediaObj = msg[msg.type];
                const mediaId = mediaObj?.id;
                fileName = mediaObj?.filename || `${msg.type}_file`;
                content = mediaObj?.caption || fileName;

                if (mediaId && setting.accessToken) {
                  try {
                    console.log(`[WEBHOOK MSG] Fetching media info from Meta for ID: ${mediaId}`);
                    const mediaMetaRes = await axios.get(`https://graph.facebook.com/v25.0/${mediaId}`, {
                      headers: { Authorization: `Bearer ${setting.accessToken}` }
                    });

                    const downloadUrl = mediaMetaRes.data?.url;
                    if (downloadUrl) {
                      console.log(`[WEBHOOK MSG] Downloading media file from URL: ${downloadUrl}`);
                      const mediaFileRes = await axios.get(downloadUrl, {
                        headers: { Authorization: `Bearer ${setting.accessToken}` },
                        responseType: 'arraybuffer'
                      });

                      const mimeType = mediaMetaRes.data?.mime_type || '';
                      let ext = '';
                      if (mimeType.includes('/')) {
                        ext = mimeType.split('/')[1].split(';')[0];
                      }
                      if (!ext) {
                        ext = msg.type === 'document' ? 'pdf' :
                          msg.type === 'image' ? 'png' :
                            msg.type === 'video' ? 'mp4' :
                              msg.type === 'audio' ? 'mp3' :
                                msg.type === 'voice' ? 'ogg' :
                                  msg.type === 'sticker' ? 'webp' : 'bin';
                      }

                      if (!fileName.includes('.')) {
                        fileName = `${fileName}.${ext}`;
                        if (content === `${msg.type}_file`) {
                          content = fileName;
                        }
                      }

                      let cleanFilename = `${Date.now()}_${fileName.replace(/[^a-zA-Z0-9.-]/g, '_')}`;
                      let filePath = path.join(uploadsDir, cleanFilename);
                      fs.writeFileSync(filePath, Buffer.from(mediaFileRes.data));

                      if (['audio', 'voice'].includes(msg.type)) {
                        try {
                          const { ensureMp3Audio } = require('../utils/audioTranscoder');
                          const result = await ensureMp3Audio(filePath);
                          if (result.success && result.newFilePath) {
                            filePath = result.newFilePath;
                            cleanFilename = path.basename(filePath);
                            fileName = cleanFilename;
                          }
                        } catch (audioTranscodeErr) {
                          console.error(`[WEBHOOK MSG] Error transcoding audio to MP3:`, audioTranscodeErr.message);
                        }
                      }

                      fileUrl = `/uploads/${path.basename(filePath)}`;
                      msg.fileUrl = fileUrl;
                      console.log(`[WEBHOOK MSG] Saved incoming media to: ${filePath}`);
                    }
                  } catch (downloadErr) {
                    console.error(`[WEBHOOK MSG] Error downloading incoming media (${msg.type}):`, downloadErr.message);
                  }
                }
              } else if (msg.type === 'interactive') {
                const interactiveType = msg.interactive?.type;
                if (interactiveType === 'button_reply') {
                  type = 'TEXT';
                  content = msg.interactive?.button_reply?.title || 'Interactive response';
                } else if (interactiveType === 'list_reply') {
                  type = 'TEXT';
                  content = msg.interactive?.list_reply?.title || 'Interactive list selection';
                } else if (interactiveType === 'call_permission_reply') {
                  const permReply = msg.interactive?.call_permission_reply;
                  const responseChoice = permReply?.response || '';
                  const responseSource = permReply?.response_source || 'user_action';

                  try {
                    await callingService.processCallPermissionReply({
                      userId,
                      contactPhone: normalizedContactPhone,
                      wamid: metaMessageId,
                      response: responseChoice,
                      responseSource,
                      timestamp,
                      io
                    });
                  } catch (pErr) {
                    console.error('[WEBHOOK CALL PERMISSION REPLY ERROR]', pErr.message);
                  }
                  // Handled completely by processCallPermissionReply with dedicated message & socket events
                  continue;
                } else if (interactiveType === 'nfm_reply') {
                  // WHATSAPP FLOW (NATIVE INTERACTIVE FORM) SUBMISSION
                  const nfmReply = msg.interactive?.nfm_reply;
                  const responseJsonStr = nfmReply?.response_json;
                  const flowToken = nfmReply?.flow_token;
                  let answers = {};
                  try {
                    answers = JSON.parse(responseJsonStr || '{}');
                  } catch (e) {
                    console.error('[WEBHOOK NFM_REPLY PARSE ERROR]', e.message);
                  }

                  console.log(`[WEBHOOK NFM_REPLY] Received Flow Submission from ${normalizedContactPhone}:`, answers);

                  type = 'INTERACTIVE';

                  const metaFlowService = require('../services/metaFlow.service');
                  const { WhatsAppFlow, WhatsAppFlowSubmission } = require('../models');

                  let flowDoc = null;
                  const userFlows = await WhatsAppFlow.find({ userId });
                  if (userFlows.length === 1) {
                    flowDoc = userFlows[0];
                  } else if (userFlows.length > 1) {
                    const answerKeys = Object.keys(answers);
                    flowDoc = userFlows.find(f => (f.fields || []).some(fld => answerKeys.includes(fld.fieldId))) || userFlows[0];
                  }

                  const formattedAnswersList = Object.entries(answers).map(([k, v]) => {
                    const matchedField = flowDoc?.fields?.find(f => f.fieldId === k);
                    const label = matchedField?.label || k;
                    return `• ${label}: ${v}`;
                  }).join('\n');

                  const formTitle = flowDoc?.title || nfmReply?.body || 'Form Submission';
                  content = `📋 [${formTitle}]\n${formattedAnswersList || 'Form submitted'}`;

                  const submission = new WhatsAppFlowSubmission({
                    userId,
                    flowId: flowDoc ? flowDoc._id : null,
                    metaFlowId: flowDoc?.metaFlowId || null,
                    flowToken: flowToken || null,
                    contactPhone: normalizedContactPhone,
                    contactName: contact ? contact.name : '',
                    answers,
                    rawResponseJson: responseJsonStr || '',
                    metaMessageId,
                    submittedAt: timestamp
                  });

                  if (flowDoc && flowDoc.googleSheets?.enabled && flowDoc.googleSheets?.spreadsheetId) {
                    try {
                      const sheetRes = await metaFlowService.appendSubmissionToGoogleSheet({
                        userId,
                        flow: flowDoc,
                        submission,
                        contactPhone: normalizedContactPhone,
                        contactName: contact ? contact.name : ''
                      });
                      if (sheetRes.success) {
                        submission.googleSheetsStatus = 'SYNCED';
                        content += '\n\n✅ Synced to Google Sheet';
                      } else {
                        submission.googleSheetsStatus = 'FAILED';
                        submission.googleSheetsError = sheetRes.error || sheetRes.message || 'Failed to sync to sheet';
                      }
                    } catch (gsErr) {
                      submission.googleSheetsStatus = 'FAILED';
                      submission.googleSheetsError = gsErr.message;
                    }
                  }
                  await submission.save();

                  if (io) {
                    io.to(`user_${userId}`).emit('new_flow_submission', submission);
                  }
                } else {
                  type = 'TEXT';
                  content = msg.interactive?.[interactiveType]?.title || msg.interactive?.body?.text || 'Interactive message';
                }
              } else if (msg.type === 'button') {
                type = 'TEXT';
                content = msg.button?.text || 'Button clicked';
              } else if (msg.type === 'location') {
                type = 'LOCATION';
                content = JSON.stringify({
                  type: 'location',
                  latitude: msg.location?.latitude,
                  longitude: msg.location?.longitude,
                  name: msg.location?.name || '',
                  address: msg.location?.address || '',
                  source: 'whatsapp_location'
                });
              } else if (msg.type === 'contacts') {
                type = 'CONTACT';
                content = JSON.stringify(msg.contacts || []);
              } else if (msg.type === 'order' || msg.order) {
                type = 'ORDER';
                try {
                  const orderWebhookService = require('../webhooks/orderWebhook.service');
                  const orderRes = await orderWebhookService.processOrderEvent(entry, value, msg, io);
                  if (orderRes.status === 'SUCCESS' && orderRes.order) {
                    console.log(`[WEBHOOK] Order ${orderRes.order._id} processed and message created.`);
                    continue;
                  } else if (orderRes.status === 'IGNORED_DUPLICATE') {
                    console.log(`[WEBHOOK] Order ${msg.id} ignored as duplicate.`);
                    continue;
                  } else {
                    content = `🛒 Order notification (${msg.id})`;
                  }
                } catch (orderErr) {
                  console.error('[WEBHOOK ORDER PROCESS ERROR]', orderErr.message);
                  content = `🛒 Order received (${msg.id})`;
                }
              } else {
                type = 'TEXT';
                if (msg.type === 'unsupported' && msg.errors?.[0]) {
                  content = `[Received unsupported message: ${msg.errors[0].message || msg.errors[0].title || 'Unknown Meta error'}]`;
                } else {
                  content = `[Received message of type: ${msg.type}]`;
                }
              }

              if (isUpdate && targetMsg) {
                targetMsg.type = type;
                targetMsg.content = content;
                targetMsg.fileUrl = fileUrl || targetMsg.fileUrl;
                targetMsg.fileName = fileName || targetMsg.fileName;
                await targetMsg.save();
                console.log(`[WEBHOOK MSG] Updated placeholder message. DB ID: ${targetMsg._id}, Meta ID: ${metaMessageId}`);

                // Invalidate Redis Cache for messages
                const userIdStr = userId.toString();
                cacheService.invalidateRecentMessages(userIdStr, normalizedContactPhone).catch(e => { });

                // Update Chat Summary in Redis Cache
                const chatSummary = {
                  phone: normalizedContactPhone,
                  _id: contact ? contact._id : undefined,
                  name: contact ? contact.name : normalizedContactPhone,
                  email: contact?.email || "",
                  tags: contact?.tags || [],
                  notes: contact?.notes || "",
                  about: contact?.about || "Hey there! I am using WhatsApp.",
                  lastActivity: timestamp,
                  isSaved: !!contact,
                  isStarred: contact ? contact.isStarred : false,
                  needsAction: contact ? contact.needsAction : false,
                  assignedAgentId: contact ? contact.assignedAgentId : null,
                  customAttributes: contact && contact.customAttributes ? (contact.customAttributes instanceof Map ? Object.fromEntries(contact.customAttributes) : contact.customAttributes) : {},
                  unreadCount: 0,
                  lastMessage: {
                    _id: targetMsg._id,
                    metaMessageId: targetMsg.metaMessageId,
                    content: targetMsg.content,
                    direction: targetMsg.direction,
                    createdAt: targetMsg.createdAt,
                    type: targetMsg.type,
                    status: targetMsg.status
                  }
                };
                await cacheService.updateChatSummary(userIdStr, normalizedContactPhone, chatSummary, timestamp.getTime()).catch(e => { });

                if (io) {
                  io.to(`user_${userId}`).emit('message_update', targetMsg);
                  io.to(`user_${userId}`).emit('new_message', targetMsg);
                }
              } else {
                const adReferral = adsResponseService.extractAdReferral(msg);
                const isAdResponse = !!adReferral;

                const incomingMsg = new Message({
                  userId,
                  contactPhone: normalizedContactPhone,
                  direction,
                  type,
                  content,
                  fileUrl,
                  fileName,
                  status: direction === 'INCOMING' ? 'DELIVERED' : 'SENT',
                  metaMessageId,
                  referral: adReferral ? {
                    source_type: adReferral.sourceType,
                    source_id: adReferral.sourceId,
                    source_url: adReferral.sourceUrl,
                    headline: adReferral.headline,
                    body: adReferral.body,
                    ctwa_clid: adReferral.clickId,
                    media_type: adReferral.mediaType,
                    image_url: adReferral.imageUrl,
                    video_url: adReferral.videoUrl,
                    thumbnail_url: adReferral.thumbnailUrl
                  } : undefined,
                  isAdResponse: isAdResponse,
                  createdAt: timestamp
                });
                await incomingMsg.save();
                console.log(`[WEBHOOK MSG] Saved message. DB ID: ${incomingMsg._id}, Sender/Recipient: ${normalizedContactPhone}, Type: ${type}`);

                // Update Redis Cache incrementally
                const userIdStr = userId.toString();
                cacheService.pushRecentMessage(userIdStr, normalizedContactPhone, incomingMsg).catch(e => { });

                let currentUnread = 0;
                if (direction === 'INCOMING') {
                  currentUnread = await cacheService.incrementUnreadCount(
                    userIdStr,
                    normalizedContactPhone,
                    async () => await Message.countDocuments({
                      userId,
                      contactPhone: normalizedContactPhone,
                      direction: 'INCOMING',
                      status: 'DELIVERED'
                    })
                  );
                } else {
                  currentUnread = await cacheService.getUnreadCount(userIdStr, normalizedContactPhone);
                }

                const chatSummary = {
                  phone: normalizedContactPhone,
                  _id: contact ? contact._id : undefined,
                  name: contact ? contact.name : normalizedContactPhone,
                  email: contact?.email || "",
                  tags: contact?.tags || [],
                  notes: contact?.notes || "",
                  about: contact?.about || "Hey there! I am using WhatsApp.",
                  lastActivity: timestamp,
                  isSaved: !!contact,
                  isStarred: contact ? contact.isStarred : false,
                  needsAction: contact ? contact.needsAction : false,
                  assignedAgentId: contact ? contact.assignedAgentId : null,
                  customAttributes: contact && contact.customAttributes ? (contact.customAttributes instanceof Map ? Object.fromEntries(contact.customAttributes) : contact.customAttributes) : {},
                  unreadCount: currentUnread,
                  lastMessage: {
                    _id: incomingMsg._id,
                    metaMessageId: incomingMsg.metaMessageId,
                    content: incomingMsg.content,
                    direction: incomingMsg.direction,
                    createdAt: incomingMsg.createdAt,
                    type: incomingMsg.type,
                    status: incomingMsg.status
                  }
                };
                await cacheService.updateChatSummary(userIdStr, normalizedContactPhone, chatSummary, timestamp.getTime()).catch(e => { });

                if (io) {
                  io.to(`user_${userId}`).emit('new_message', incomingMsg);
                }

                if (direction === 'INCOMING') {
                  // Sync Click-to-WhatsApp Ads attribution & responses
                  try {
                    if (isAdResponse) {
                      await adsResponseService.handleIncomingAdMessage({
                        userId,
                        contact,
                        incomingMsg,
                        referralData: adReferral,
                        io
                      });
                    } else {
                      const existingAd = await AdsResponse.findOne({ userId, contactPhone: normalizedContactPhone });
                      if (existingAd) {
                        await adsResponseService.handleIncomingAdMessage({
                          userId,
                          contact,
                          incomingMsg,
                          referralData: null,
                          io
                        });
                      }
                    }
                  } catch (adSyncErr) {
                    console.error('[WEBHOOK ADS SYNC ERROR]', adSyncErr.message);
                  }

                  const dbContact = await Contact.findOne({ userId, phone: normalizedContactPhone });
                  const senderName = dbContact ? dbContact.name : normalizedContactPhone;
                  const notif = new Notification({
                    userId,
                    title: `New Message from ${senderName}`,
                    message: `You received a message: "${content.substring(0, 60)}${content.length > 60 ? '...' : ''}"`,
                    type: 'INFO'
                  });
                  await notif.save();

                  if (io) {
                    io.to(`user_${userId}`).emit('new_notification', notif);
                  }

                  // Check if active AI Agent Flow or session exists
                  const { AiFlow } = require('../models');
                  const aiFlowEngineCheck = require('../services/aiFlowEngine');
                  const hasActiveAiFlow = (await AiFlow.exists({ userId, isActive: true })) || (await aiFlowEngineCheck.isAiSessionActive(userId, normalizedContactPhone));

                  // Voice Task Assistant Handler (Only if no active AI Flow handles audio)
                  let isVoiceHandled = false;
                  if (!hasActiveAiFlow && ['audio', 'voice'].includes(msg.type)) {
                    try {
                      const voiceAssistantService = require('../services/voiceAssistant.service');
                      console.log(`[VOICE ASSISTANT WEBHOOK] Incoming audio/voice message from phone: ${normalizedContactPhone}`);

                      const owner = await User.findById(userId);
                      if (owner && owner.voiceTaskAssistant?.enabled !== false) {
                        const voiceConfig = owner.voiceTaskAssistant || {};
                        const authorizedUserIds = (voiceConfig.authorizedUsers || []).map(id => id.toString());
                        const authorizedPhones = (voiceConfig.authorizedPhones || []).map(p => p.toString().replace(/\D/g, ''));

                        const senderDigits = normalizedContactPhone.replace(/\D/g, '');
                        const last10 = senderDigits.slice(-10);

                        const matchesCustomPhone = authorizedPhones.some(p => {
                          const cleanP = p.replace(/\D/g, '');
                          return cleanP === senderDigits || (last10 && cleanP.endsWith(last10));
                        });

                        const phoneRegex = last10 ? new RegExp(last10 + '$') : null;
                        let senderUser = await User.findOne({
                          workspaceId: owner._id,
                          $or: [
                            { phone: normalizedContactPhone },
                            { phone: `+${normalizedContactPhone}` },
                            { phone: contactPhone },
                            ...(phoneRegex ? [{ phone: { $regex: phoneRegex } }] : [])
                          ],
                          isDeleted: { $ne: true }
                        });

                        if (!senderUser && owner.phone) {
                          const ownerDigits = owner.phone.replace(/\D/g, '');
                          if (ownerDigits === senderDigits || (last10 && ownerDigits.endsWith(last10))) {
                            senderUser = owner;
                          }
                        }

                        const isAuthorizedUser = senderUser && authorizedUserIds.includes(senderUser._id.toString());
                        const isAuthorized = isAuthorizedUser || matchesCustomPhone;

                        if (isAuthorized) {
                          const activeUser = senderUser || owner;
                          console.log(`[VOICE ASSISTANT WEBHOOK] Sender ${normalizedContactPhone} is AUTHORIZED. Triggering processVoiceNote...`);
                          isVoiceHandled = true;
                          await voiceAssistantService.processVoiceNote({
                            workspaceId: owner._id,
                            user: activeUser,
                            contactPhone: normalizedContactPhone,
                            mediaId: msg[msg.type]?.id,
                            mimeType: msg[msg.type]?.mime_type,
                            messageId: metaMessageId,
                            setting,
                            io
                          });
                        } else {
                          console.log(`[VOICE ASSISTANT WEBHOOK] Ignored voice note from unauthorized phone/customer: ${normalizedContactPhone}`);
                        }
                      }
                    } catch (vaErr) {
                      console.error('[VOICE ASSISTANT HOOK ERROR]', vaErr.message, vaErr.stack);
                    }
                  }

                  if (isVoiceHandled) {
                    continue;
                  }

                  // Visual Flows & AI Bot Integration
                  if (dbContact && dbContact.automationPaused === true) {
                    console.log(`[HUMAN TAKEOVER] Automation is paused for contact ${normalizedContactPhone}. Human takeover is active.`);
                  } else {
                    const userObj = await User.findById(userId);

                    if (userObj && userObj.featuresEnabled) {
                      const { WorkflowSession, Workflow } = require('../models');
                      const workflowEngine = require('../services/workflowEngine');
                      const aiFlowEngine = require('../services/aiFlowEngine');
                      const { matchWorkflowTrigger } = require('../utils/triggerMatcher');

                      const userRawText = msg.type === "text"
                        ? (msg.text?.body?.trim() || "")
                        : msg.type === "button"
                        ? (msg.button?.text?.trim() || msg.button?.payload?.trim() || "")
                        : msg.type === "interactive"
                        ? (msg.interactive?.button_reply?.title?.trim() || msg.interactive?.list_reply?.title?.trim() || "")
                        : "";
                      const userText = userRawText.toLowerCase();
                      const isInteractive = msg.type === "interactive" || msg.type === "button";

                      // 1. Check if an active WhatsApp Flow session exists for this contact (and expire if > 3h inactive)
                      let existingSession = await WorkflowSession.findOne({ userId, contactPhone: normalizedContactPhone });
                      if (existingSession) {
                        const THREE_HOURS_MS = 6 * 60 * 60 * 1000;
                        const lastTime = new Date(existingSession.lastInteraction || existingSession.updatedAt || existingSession.startedAt).getTime();
                        if (Date.now() - lastTime > THREE_HOURS_MS) {
                          logger.info(`[WEBHOOK] Flow session for ${normalizedContactPhone} expired after 6 hours of inactivity. Exit session.`);
                          await WorkflowSession.deleteOne({ _id: existingSession._id });
                          existingSession = null;
                        }
                      }

                      const sessionExists = userObj.featuresEnabled.flows === true && !!existingSession;

                      if (sessionExists) {
                        // Contact is inside an active WhatsApp Flow -> WhatsApp Flow owns this conversation
                        await aiFlowEngine.clearAiSession(userId, normalizedContactPhone);
                        await workflowEngine.handleIncomingMessage(userId, msg, normalizedContactPhone, dbContact?.name || '', setting, io);
                        // AI Agent is strictly NOT executed while WhatsApp Flow session is active
                      } else {
                        // 2. Check if an AI conversation session is active (< 15 mins)
                        const isAiSessionActive = userObj.featuresEnabled.aiNode === true && (await aiFlowEngine.isAiSessionActive(userId, normalizedContactPhone));
                        const isExplicitMenuExit = ["menu", "restart", "exit", "reset", "#menu"].includes(userText);

                        // If AI Agent conversation is active, and the user did NOT click a workflow button or send explicit menu exit keyword:
                        if (isAiSessionActive && !isInteractive && !isExplicitMenuExit) {
                          // Route directly to AI Agent (WhatsApp Flow trigger keywords will NOT interrupt AI conversation)
                          aiFlowEngine.executeAiFlow(userId, msg, normalizedContactPhone, dbContact?.name || '', setting, io).catch(err => {
                            console.error('[AI WEBHOOK ERROR]', err);
                          });
                        } else {
                          // 3. No active session (or user clicked an interactive button or sent exit keyword) -> Check WhatsApp Flow Triggers
                          let flowTriggerMatched = false;

                          if (userObj.featuresEnabled.flows === true) {
                            const activeWorkflows = await Workflow.find({ userId, isActive: true, type: 'bot' }).lean();

                            if (userRawText !== "") {
                              const matchResult = matchWorkflowTrigger(activeWorkflows, userRawText);
                              if (matchResult) {
                                flowTriggerMatched = true;
                              }
                            } else if (isInteractive) {
                              flowTriggerMatched = true;
                            }

                            if (flowTriggerMatched) {
                              // Clear any stale AI session and start WhatsApp Flow
                              await aiFlowEngine.clearAiSession(userId, normalizedContactPhone);
                              await workflowEngine.handleIncomingMessage(userId, msg, normalizedContactPhone, dbContact?.name || '', setting, io);
                            }
                          }

                          // 4. Fallback to AI visual flow execution if no WhatsApp Flow matched
                          if (!flowTriggerMatched && userObj.featuresEnabled.aiNode === true) {
                            aiFlowEngine.executeAiFlow(userId, msg, normalizedContactPhone, dbContact?.name || '', setting, io).catch(err => {
                              console.error('[AI WEBHOOK ERROR]', err);
                            });
                          }
                        }
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }

      if (!res.headersSent) {
        res.status(200).send('EVENT_RECEIVED');
      }
    } catch (err) {
      console.error('[WEBHOOK ERROR] Error handling webhook payload:', err.message);
      console.error(err.stack);
      if (!res.headersSent) {
        res.status(200).send('EVENT_RECEIVED');
      }
    }
  }

  /**
   * Process group metadata webhook changes:
   * group_lifecycle_update, group_participants_update, group_settings_update, group_status_update
   */
  async _processGroupMetadataUpdates(field, value, setting, io) {
    const groupEvents = value.groups || (value.group ? [value.group] : []);
    console.log(`[WEBHOOK GROUP META] Processing ${groupEvents.length} event(s) for field: ${field}`);

    for (const event of groupEvents) {
      try {
        const groupId = event.group_id;
        if (!groupId) continue;

        // Idempotency check with WebhookEvent
        const eventId = `group_${field}_${groupId}_${event.type || event.status || ''}_${event.timestamp || Date.now()}_${event.user_id || ''}`;
        const alreadyProcessed = await WebhookEvent.findOne({ eventId });
        if (alreadyProcessed) {
          console.log(`[WEBHOOK GROUP META] Skipped duplicate group event: ${eventId}`);
          continue;
        }
        await WebhookEvent.create({ eventId, eventType: field });

        let group = await WhatsAppGroup.findOne({ userId: setting.userId, groupId });

        if (field === 'group_lifecycle_update') {
          const type = (event.type || event.status || '').toLowerCase();
          if (type.includes('create') || type === 'group_created') {
            if (!group) {
              group = new WhatsAppGroup({
                userId: setting.userId,
                phoneNumberId: setting.phoneNumberId,
                groupId,
                subject: event.subject || 'New WhatsApp Group',
                inviteLink: event.invite_link || '',
                status: 'ACTIVE',
                creationTimestamp: event.timestamp ? new Date(parseInt(event.timestamp) * 1000) : new Date()
              });
            } else {
              group.status = 'ACTIVE';
              if (event.invite_link) group.inviteLink = event.invite_link;
              if (event.subject) group.subject = event.subject;
            }
            await group.save();
            if (io) io.to(`user_${setting.userId}`).emit('group_created', group);
          } else if (type.includes('delete') || type === 'group_deleted') {
            if (group) {
              group.status = 'DELETED';
              await group.save();
              if (io) io.to(`user_${setting.userId}`).emit('group_deleted', { groupId });
            }
          }
        } else if (field === 'group_participants_update') {
          const type = (event.type || '').toLowerCase();
          const userId = event.user_id || (event.participants?.[0]?.user_id);
          const userName = event.user_name || event.name || '';

          if (!group) {
            group = new WhatsAppGroup({
              userId: setting.userId,
              phoneNumberId: setting.phoneNumberId,
              groupId,
              subject: event.subject || groupId,
              status: 'ACTIVE'
            });
          }

          if (type === 'group_participants_add' || event.status === 'added') {
            const rawParts = event.participants || (userId ? [{ user_id: userId }] : []);
            for (const p of rawParts) {
              const pId = p.user_id || p.phone;
              if (pId && !group.participants.some(x => x.userId === pId)) {
                group.participants.push({
                  userId: pId,
                  phone: pId,
                  name: p.name || userName || '',
                  role: p.role || 'member',
                  joinedAt: new Date()
                });
              }
            }
            group.totalParticipantCount = group.participants.length;
            if (userId) {
              group.joinRequests = group.joinRequests.filter(r => r.userId !== userId);
            }
            await group.save();
            if (io) io.to(`user_${setting.userId}`).emit('group_updated', group);
          } else if (type === 'group_participants_remove' || event.status === 'removed') {
            const rawParts = event.participants || (userId ? [{ user_id: userId }] : []);
            const removeSet = new Set(rawParts.map(p => p.user_id || p.phone));
            group.participants = group.participants.filter(p => !removeSet.has(p.userId) && !removeSet.has(p.phone));
            group.totalParticipantCount = group.participants.length;
            await group.save();
            if (io) io.to(`user_${setting.userId}`).emit('group_updated', group);
          } else if (type === 'group_join_request_created') {
            if (userId && !group.joinRequests.some(r => r.userId === userId && r.status === 'PENDING')) {
              group.joinRequests.push({
                userId,
                phone: userId,
                name: userName,
                requestedAt: event.timestamp ? new Date(parseInt(event.timestamp) * 1000) : new Date(),
                status: 'PENDING'
              });
              await group.save();

              const notif = new Notification({
                userId: setting.userId,
                title: 'New Group Join Request',
                message: `${userName || userId} requested to join group "${group.subject}".`,
                type: 'INFO'
              });
              await notif.save();

              if (io) {
                io.to(`user_${setting.userId}`).emit('new_notification', notif);
                io.to(`user_${setting.userId}`).emit('group_request_updated', { groupId, action: 'NEW_REQUEST', userId });
                io.to(`user_${setting.userId}`).emit('group_updated', group);
              }
            }
          } else if (type === 'group_join_request_revoked') {
            if (userId) {
              const reqObj = group.joinRequests.find(r => r.userId === userId);
              if (reqObj) reqObj.status = 'REJECTED';
              await group.save();
              if (io) {
                io.to(`user_${setting.userId}`).emit('group_request_updated', { groupId, action: 'REVOKED', userId });
                io.to(`user_${setting.userId}`).emit('group_updated', group);
              }
            }
          }
        } else if (field === 'group_settings_update') {
          if (group) {
            if (event.subject) group.subject = event.subject;
            if (event.description !== undefined) group.description = event.description;
            if (event.profile_picture_url) group.profilePictureUrl = event.profile_picture_url;
            group.lastActivity = new Date();
            await group.save();
            if (io) io.to(`user_${setting.userId}`).emit('group_updated', group);
          }
        } else if (field === 'group_status_update') {
          if (group) {
            const isSuspended = event.status === 'suspended' || event.type === 'group_suspended';
            group.isSuspended = isSuspended;
            group.status = isSuspended ? 'SUSPENDED' : 'ACTIVE';
            await group.save();
            if (io) {
              io.to(`user_${setting.userId}`).emit('group_status_updated', { groupId, status: group.status, isSuspended });
              io.to(`user_${setting.userId}`).emit('group_updated', group);
            }
          }
        }
      } catch (err) {
        console.error(`[WEBHOOK GROUP META ERROR] Error processing group event:`, err.message);
      }
    }
  }

  /**
   * Process incoming group message
   */
  async _processGroupIncomingMessage(msg, groupId, setting, value, change, io) {
    const metaMessageId = msg.id || msg.message_id;
    const timestamp = msg.timestamp ? new Date(parseInt(msg.timestamp) * 1000) : new Date();
    const userId = setting.userId;

    console.log(`[WEBHOOK GROUP MSG] Processing incoming group message. Group: ${groupId}, Meta ID: ${metaMessageId}, Type: ${msg.type}`);

    let targetMsg = await Message.findOne({ userId, metaMessageId });
    if (targetMsg) {
      console.log(`[WEBHOOK GROUP MSG] Duplicate group message detected: ${metaMessageId}`);
      return;
    }

    let group = await WhatsAppGroup.findOne({ userId, groupId });
    if (!group) {
      group = new WhatsAppGroup({
        userId,
        phoneNumberId: setting.phoneNumberId,
        groupId,
        subject: `Group ${groupId.substring(0, 12)}`,
        status: 'ACTIVE',
        lastActivity: timestamp
      });
      await group.save();
    } else {
      group.lastActivity = timestamp;
      await group.save();
    }

    const incomingProfileName = value.contacts?.[0]?.profile?.name || msg.from;

    let type = 'TEXT';
    let content = '';
    let fileUrl = null;
    let fileName = null;

    if (msg.type === 'text') {
      type = 'TEXT';
      content = msg.text?.body || '';
    } else if (['document', 'image', 'video', 'audio', 'voice', 'sticker'].includes(msg.type)) {
      type = msg.type.toUpperCase();
      const mediaObj = msg[msg.type];
      const mediaId = mediaObj?.id;
      fileName = mediaObj?.filename || `${msg.type}_file`;
      content = mediaObj?.caption || fileName;

      if (mediaId && setting.accessToken) {
        try {
          const mediaMetaRes = await axios.get(`https://graph.facebook.com/${metaConfig.apiVersion}/${mediaId}`, {
            headers: { Authorization: `Bearer ${setting.accessToken}` }
          });
          const downloadUrl = mediaMetaRes.data?.url;
          if (downloadUrl) {
            const mediaFileRes = await axios.get(downloadUrl, {
              headers: { Authorization: `Bearer ${setting.accessToken}` },
              responseType: 'arraybuffer'
            });
            const mimeType = mediaMetaRes.data?.mime_type || '';
            const ext = mimeType.split('/')[1]?.split(';')[0] || (type === 'IMAGE' ? 'png' : 'bin');
            if (!fileName.includes('.')) fileName = `${fileName}.${ext}`;
            const cleanFilename = `${Date.now()}_${fileName.replace(/[^a-zA-Z0-9.-]/g, '_')}`;
            const filePath = path.join(uploadsDir, cleanFilename);
            fs.writeFileSync(filePath, Buffer.from(mediaFileRes.data));
            fileUrl = `/uploads/${path.basename(filePath)}`;
          }
        } catch (mediaErr) {
          console.error(`[WEBHOOK GROUP MSG] Media download error:`, mediaErr.message);
        }
      }
    } else if (msg.type === 'location') {
      type = 'LOCATION';
      content = JSON.stringify({
        type: 'location',
        latitude: msg.location?.latitude,
        longitude: msg.location?.longitude,
        name: msg.location?.name || '',
        address: msg.location?.address || ''
      });
    } else if (msg.type === 'contacts') {
      type = 'CONTACT';
      content = JSON.stringify(msg.contacts || []);
    } else {
      type = 'TEXT';
      content = msg.text?.body || `[Group message of type: ${msg.type}]`;
    }

    const isOutgoing = msg.from === value.metadata?.display_phone_number;
    const groupMsg = new Message({
      userId,
      contactPhone: groupId,
      recipientType: 'group',
      groupId,
      direction: isOutgoing ? 'OUTGOING' : 'INCOMING',
      type,
      content,
      fileUrl,
      fileName,
      status: isOutgoing ? 'SENT' : 'DELIVERED',
      metaMessageId,
      senderParticipantId: msg.from,
      senderParticipantPhone: msg.from,
      senderParticipantName: incomingProfileName,
      createdAt: timestamp
    });

    await groupMsg.save();

    if (io) {
      io.to(`user_${userId}`).emit('new_message', groupMsg);
      io.to(`user_${userId}`).emit('new_group_message', groupMsg);
    }

    if (!isOutgoing) {
      const notif = new Notification({
        userId,
        title: `Message in ${group.subject}`,
        message: `${incomingProfileName}: "${content.substring(0, 60)}${content.length > 60 ? '...' : ''}"`,
        type: 'INFO'
      });
      await notif.save();
      if (io) {
        io.to(`user_${userId}`).emit('new_notification', notif);
      }
    }
  }
}

module.exports = new WebhookController();
