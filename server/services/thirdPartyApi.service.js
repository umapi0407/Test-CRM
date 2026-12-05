const mongoose = require('mongoose');
const { Setting, Template, Message, Contact, User } = require('../models');
const metaWhatsAppService = require('./metaWhatsApp.service');
const templateMessageService = require('./templateMessage.service');
const { normalizePhone } = require('../utils/phoneNormalizer');
const logger = require('../utils/logger');
const { getDisplayError } = require('../utils/errorHelper');
const cacheService = require('./cache.service');
const { resolveUserTemplate } = require('../utils/mongoHelper');

class ThirdPartyApiService {
  /**
   * Process Third-Party Template Message Request
   * Calls templateMessageService helper to process and save documents and handle race conditions
   */
  async sendTemplateMessage({ userId, phone, templateId, bodyParams = [], headerParam = null, headerFileName = null, io = null, req = null }) {
    const normalizedPhone = normalizePhone(phone);
    if (!normalizedPhone) throw new Error('Invalid phone number format');

    const setting = await cacheService.getOrSetSetting(userId, Setting);
    if (!setting || !setting.accessToken || !setting.phoneNumberId) {
      throw new Error('WhatsApp API credentials are not configured for this account.');
    }

    const template = await resolveUserTemplate(Template, userId, templateId, { lean: true });
    if (!template) throw new Error(`Template "${templateId}" not found.`);

    logger.info(`[THIRD-PARTY API] Directing template "${template.name}" via unified helper to ${normalizedPhone}`);

    // Pass pre-resolved setting and template to eliminate duplicate lookups in helper
    const result = await templateMessageService.sendTemplateMessageHelper({
      userId,
      phone: normalizedPhone,
      templateId: template._id,
      bodyParams,
      headerParam,
      headerFileName,
      authType: 'API_KEY',
      io,
      req,
      preloadedSetting: setting,
      preloadedTemplate: template
    });

    // Single atomic upsert for external lead Contact
    await Contact.findOneAndUpdate(
      { userId, phone: normalizedPhone },
      {
        $set: { lastActivity: new Date() },
        $setOnInsert: {
          userId,
          name: normalizedPhone,
          phone: normalizedPhone,
          tags: ['External Lead']
        }
      },
      { upsert: true, new: true }
    ).lean();

    return { status: 'success', messageId: result.message._id, metaMessageId: result.metaMessageId };
  }

  /**
   * Process Third-Party Direct Text or Remote Media URL Request
   */
  async sendMediaOrTextMessage({ userId, phone, message, mediaUrl, mediaType = 'document', fileName, io = null, req = null }) {
    const normalizedPhone = normalizePhone(phone);
    if (!normalizedPhone) throw new Error('Invalid phone number');

    const setting = await cacheService.getOrSetSetting(userId, Setting);
    if (!setting || !setting.accessToken || !setting.phoneNumberId) {
      throw new Error('WhatsApp API credentials are not configured.');
    }

    let type = mediaUrl ? mediaType.toUpperCase() : 'TEXT';

    // A. Save outgoing message as PENDING to DB first
    const newMsg = new Message({
      userId,
      contactPhone: normalizedPhone,
      direction: 'OUTGOING',
      type,
      content: message || fileName || 'Attachment',
      fileUrl: mediaUrl || undefined,
      fileName: fileName || undefined,
      status: 'PENDING',
      metaMessageId: null,
      createdAt: new Date(),
      senderType: 'external',
      source: 'external_tool',
      senderId: null,
      senderName: 'API'
    });
    await newMsg.save();

    // Ensure Contact exists or update lastActivity
    let contact = await Contact.findOne({ userId, phone: normalizedPhone });
    if (!contact) {
      contact = await Contact.create({
        userId,
        name: normalizedPhone,
        phone: normalizedPhone,
        tags: ['External Lead'],
        lastActivity: new Date()
      });
    } else {
      contact = await Contact.findOneAndUpdate({ userId, phone: normalizedPhone }, { lastActivity: new Date() }, { new: true });
    }

    await cacheService.syncMessageToChatCache({
      userId,
      phone: normalizedPhone,
      contact,
      message: newMsg,
      unreadCount: 0
    });

    // Emit new_message socket update so it appears instantly on CRM UI
    if (io) {
      io.to(`user_${userId}`).emit('new_message', newMsg);
    }

    // B. Call Meta API and update message status on response
    try {
      let metaMessageId = null;
      if (mediaUrl) {
        metaMessageId = await metaWhatsAppService.sendDirectMessage({
          setting,
          phone: normalizedPhone,
          type: mediaType,
          fileUrl: mediaUrl,
          fileName: fileName || 'file.pdf',
          caption: message || ''
        });
      } else {
        metaMessageId = await metaWhatsAppService.sendDirectMessage({
          setting,
          phone: normalizedPhone,
          type: 'text',
          content: message
        });
      }

      // Update DB record to SENT
      newMsg.status = 'SENT';
      newMsg.metaMessageId = metaMessageId;
      await newMsg.save();

      if (io) {
        io.to(`user_${userId}`).emit('message_status_update', newMsg);
      }

      return { status: 'success', messageId: newMsg._id, metaMessageId };
    } catch (metaErr) {
      const errorMsg = metaErr.response?.data?.error?.message || metaErr.message;
      console.error(`[THIRD-PARTY API] Direct sending failed: ${errorMsg}`);

      const isDev = process.env.DEVELOPMENT === 'true' || process.env.development === 'true';
      const dbError = getDisplayError(errorMsg, 'Failed to send message', isDev);

      // Update DB record to FAILED
      newMsg.status = 'FAILED';
      newMsg.errorMessage = dbError;
      await newMsg.save();

      if (io) {
        io.to(`user_${userId}`).emit('message_status_update', newMsg);
      }
      throw new Error(dbError);
    }
  }
}

module.exports = new ThirdPartyApiService();
