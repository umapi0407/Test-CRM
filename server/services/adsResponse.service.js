const { AdsResponse, Contact, Message, User } = require('../models');
const logger = require('../utils/logger');

/**
 * Extracts Click-to-WhatsApp ad referral information if present in message payload
 * @param {Object} msg - Raw Meta message object
 * @returns {Object|null}
 */
function extractAdReferral(msg) {
  if (!msg) return null;
  const ref = msg.referral || msg.context?.referral || null;
  if (!ref) return null;

  const sourceType = (ref.source_type || '').toLowerCase();
  if (sourceType !== 'ad') return null;

  return {
    sourceType: 'ad',
    sourceId: ref.source_id || null,
    sourceUrl: ref.source_url || '',
    headline: ref.headline || '',
    body: ref.body || '',
    clickId: ref.ctwa_clid || null,
    mediaType: ref.media_type || null,
    imageUrl: ref.image_url || null,
    videoUrl: ref.video_url || null,
    thumbnailUrl: ref.thumbnail_url || null
  };
}

/**
 * Processes incoming message for Ads Response attribution & record sync
 */
async function handleIncomingAdMessage({
  userId,
  contact,
  incomingMsg,
  referralData,
  io
}) {
  try {
    const contactPhone = incomingMsg.contactPhone;

    // 1. Update contact attribution
    contact.isAdResponse = true;
    if (referralData) {
      contact.adReferral = {
        adId: referralData.sourceId,
        clickId: referralData.clickId,
        headline: referralData.headline,
        body: referralData.body,
        sourceUrl: referralData.sourceUrl,
        attributedAt: new Date()
      };
      contact.source = {
        type: 'paid_ad',
        platform: 'whatsapp',
        adId: referralData.sourceId,
        clickId: referralData.clickId,
        headline: referralData.headline,
        body: referralData.body,
        sourceUrl: referralData.sourceUrl,
        attributedAt: new Date()
      };
    }
    if (!contact.tags) contact.tags = [];
    if (!contact.tags.includes('Ad Lead')) {
      contact.tags.push('Ad Lead');
    }
    await contact.save();

    // 2. Find or create AdsResponse record
    let adResponse = await AdsResponse.findOne({
      userId,
      contactPhone
    });

    let isNewRecord = false;
    const timestamp = incomingMsg.createdAt || new Date();

    if (!adResponse) {
      isNewRecord = true;
      adResponse = new AdsResponse({
        userId,
        contactId: contact._id,
        contactPhone,
        channel: 'whatsapp',
        firstMessageId: incomingMsg.metaMessageId || `ad_${Date.now()}`,
        lastMessageId: incomingMsg.metaMessageId,
        lastMessageText: incomingMsg.content || '',
        lastMessageType: incomingMsg.type || 'TEXT',
        adId: referralData?.sourceId || null,
        clickId: referralData?.clickId || null,
        sourceType: 'ad',
        sourceUrl: referralData?.sourceUrl || '',
        adHeadline: referralData?.headline || '',
        adBody: referralData?.body || '',
        adMediaUrl: referralData?.imageUrl || referralData?.videoUrl || referralData?.thumbnailUrl || '',
        campaignName: '',
        campaignId: '',
        responseStatus: 'new',
        assignedTo: contact.assignedAgentId || null,
        firstResponseAt: null,
        lastIncomingMessageAt: timestamp,
        lastMessageAt: timestamp,
        unreadCount: 1,
        tags: ['Click-to-WhatsApp']
      });
      await adResponse.save();
      logger.info(`[ADS RESPONSE] Created new Ad Response record for ${contactPhone}, Ad ID: ${adResponse.adId}`);
    } else {
      // Existing ad lead sending follow-up message
      adResponse.lastMessageId = incomingMsg.metaMessageId;
      adResponse.lastMessageText = incomingMsg.content || '';
      adResponse.lastMessageType = incomingMsg.type || 'TEXT';
      adResponse.lastIncomingMessageAt = timestamp;
      adResponse.lastMessageAt = timestamp;
      adResponse.unreadCount = (adResponse.unreadCount || 0) + 1;

      // Retain or enhance referral metadata if new referral details arrived
      if (referralData?.sourceId && !adResponse.adId) {
        adResponse.adId = referralData.sourceId;
      }
      if (referralData?.headline && !adResponse.adHeadline) {
        adResponse.adHeadline = referralData.headline;
      }
      if (referralData?.body && !adResponse.adBody) {
        adResponse.adBody = referralData.body;
      }
      if (referralData?.clickId && !adResponse.clickId) {
        adResponse.clickId = referralData.clickId;
      }
      if (referralData?.sourceUrl && !adResponse.sourceUrl) {
        adResponse.sourceUrl = referralData.sourceUrl;
      }
      if (referralData && (referralData.imageUrl || referralData.videoUrl || referralData.thumbnailUrl)) {
        adResponse.adMediaUrl = referralData.imageUrl || referralData.videoUrl || referralData.thumbnailUrl;
      }

      // If team had replied and now customer replied back -> set to 'pending'
      if (adResponse.responseStatus === 'replied') {
        adResponse.responseStatus = 'pending';
      }

      await adResponse.save();
      logger.info(`[ADS RESPONSE] Updated existing Ad Response record for ${contactPhone}`);
    }

    // 3. Emit real-time Socket.IO notifications to tenant room
    if (io) {
      const populated = await AdsResponse.findById(adResponse._id)
        .populate('contactId', 'name phone email tags lastActivity')
        .populate('assignedTo', 'name email role');

      const socketPayload = {
        adResponse: populated,
        isNewRecord,
        customerName: contact.name,
        message: incomingMsg.content,
        adId: adResponse.adId,
        conversationId: contactPhone
      };

      io.to(`user_${userId}`).emit('new_ad_response', socketPayload);
      io.to(`user_${userId}`).emit('ad_response_updated', populated);
    }

    // 4. Trigger automation hook
    triggerAutomationHook({
      triggerType: isNewRecord ? 'NEW_AD_RESPONSE' : 'AD_RESPONSE_FOLLOWUP',
      userId,
      contact,
      adResponse,
      incomingMsg,
      io
    }).catch(e => console.warn('[AUTOMATION HOOK WARNING]', e.message));

    return adResponse;
  } catch (err) {
    logger.error('[ADS RESPONSE SERVICE ERROR]', err);
    throw err;
  }
}

/**
 * Syncs Ads Response state when an outgoing message/template is sent
 */
async function syncOutgoingReply({ userId, contactPhone, outgoingMsg, io }) {
  try {
    const adResponse = await AdsResponse.findOne({ userId, contactPhone });
    if (!adResponse) return null;

    adResponse.lastMessageAt = outgoingMsg.createdAt || new Date();
    adResponse.lastMessageId = outgoingMsg.metaMessageId || null;
    adResponse.lastMessageText = outgoingMsg.content || '';
    adResponse.lastMessageType = outgoingMsg.type || 'TEXT';
    adResponse.unreadCount = 0;

    if (!adResponse.firstResponseAt) {
      adResponse.firstResponseAt = new Date();
    }

    if (['new', 'unread', 'pending'].includes(adResponse.responseStatus)) {
      adResponse.responseStatus = 'replied';
    }

    await adResponse.save();

    if (io) {
      const populated = await AdsResponse.findById(adResponse._id)
        .populate('contactId', 'name phone email tags lastActivity')
        .populate('assignedTo', 'name email role');

      io.to(`user_${userId}`).emit('ad_response_updated', populated);
    }

    triggerAutomationHook({
      triggerType: 'AD_RESPONSE_REPLIED',
      userId,
      adResponse,
      outgoingMsg,
      io
    }).catch(e => console.warn('[AUTOMATION HOOK WARNING]', e.message));

    return adResponse;
  } catch (err) {
    logger.error('[ADS RESPONSE SYNC OUTGOING ERROR]', err);
    return null;
  }
}

/**
 * Calculates real aggregate stats for a tenant
 */
async function calculateStats(userId) {
  const [
    totalResponses,
    newResponses,
    unreadResponses,
    repliedResponses,
    convertedResponses,
    pendingResponses
  ] = await Promise.all([
    AdsResponse.countDocuments({ userId }),
    AdsResponse.countDocuments({ userId, responseStatus: 'new' }),
    AdsResponse.countDocuments({ userId, unreadCount: { $gt: 0 } }),
    AdsResponse.countDocuments({ userId, responseStatus: 'replied' }),
    AdsResponse.countDocuments({ userId, responseStatus: 'converted' }),
    AdsResponse.countDocuments({ userId, responseStatus: { $in: ['pending', 'new', 'unread'] } })
  ]);

  return {
    totalResponses,
    newResponses,
    unreadResponses,
    repliedResponses,
    convertedResponses,
    pendingResponses
  };
}

/**
 * Automation Hook for CRM Workflows
 */
async function triggerAutomationHook({ triggerType, userId, contact, adResponse, incomingMsg, outgoingMsg, io }) {
  try {
    const { Workflow } = require('../models');
    const user = await User.findById(userId);
    if (!user || !user.featuresEnabled?.automation) {
      return;
    }

    // Check if workflows with custom triggers exist
    const triggerKeyword = `[ADS_${triggerType}]`.toLowerCase();
    const activeWorkflows = await Workflow.find({ userId, isActive: true, type: 'bot' });
    const matched = activeWorkflows.find(w => {
      const t = (w.trigger || '').toLowerCase();
      return t.includes(triggerKeyword) || (triggerType === 'NEW_AD_RESPONSE' && t.includes('ad_response'));
    });

    if (matched && contact && incomingMsg) {
      const workflowEngine = require('./workflowEngine');
      const { Setting } = require('../models');
      const setting = await Setting.findOne({ userId });
      if (setting) {
        await workflowEngine.handleIncomingMessage(userId, incomingMsg, contact.phone, contact.name || '', setting, io);
      }
    }
  } catch (err) {
    console.warn('[ADS AUTOMATION TRIGGER ERROR]', err.message);
  }
}

module.exports = {
  extractAdReferral,
  handleIncomingAdMessage,
  syncOutgoingReply,
  calculateStats,
  triggerAutomationHook
};

