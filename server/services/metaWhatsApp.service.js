const axios = require('axios');
const fs = require('fs');
const FormData = require('form-data');
const logger = require('../utils/logger');
const templateValidator = require('../utils/templateValidator');

class MetaWhatsAppService {
  /**
   * Uploads local file to Meta Graph Media endpoint
   */
  async uploadMediaToMeta(filePath, mimeType, setting) {
    try {
      const metaUrl = `https://graph.facebook.com/v25.0/${setting.phoneNumberId}/media`;
      const formData = new FormData();
      formData.append('messaging_product', 'whatsapp');
      formData.append('file', fs.createReadStream(filePath));
      formData.append('type', mimeType);

      logger.info(`[META SERVICE] Uploading file to Meta Media API: ${filePath} (${mimeType})`);

      const response = await axios.post(metaUrl, formData, {
        headers: {
          Authorization: `Bearer ${setting.accessToken}`,
          ...formData.getHeaders()
        },
        timeout: Number(process.env.META_MEDIA_UPLOAD_TIMEOUT_MS || 30000)
      });

      logger.info(`[META SERVICE] Upload successful. Media ID: ${response.data?.id}`);
      return response.data?.id || null;
    } catch (err) {
      const errMsg = err.response?.data?.error?.message || err.message;
      logger.warn(`[META SERVICE] Media upload failed: ${errMsg}`);
      return null;
    }
  }

  /**
   * Send template message via Meta Graph API
   */
  async sendTemplateMessage({ setting, phone, template, bodyParams = [], headerParam = null, headerMediaId = null }) {
    const metaUrl = `https://graph.facebook.com/v25.0/${setting.phoneNumberId}/messages`;

    let langCode = 'en_US';
    if (template.language) {
      if (typeof template.language === 'string') langCode = template.language;
      else if (typeof template.language === 'object' && template.language.code) langCode = template.language.code;
    }

    const components = templateValidator.buildMetaComponents({
      template,
      bodyParams,
      headerParam,
      headerMediaId
    });

    const payload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: phone,
      type: 'template',
      template: {
        name: template.name,
        language: { code: langCode },
        components
      }
    };

    const isDev = process.env.DEVELOPMENT === 'true' || process.env.development === 'true';
    if (isDev) {
      logger.info(`[META SERVICE] Sending template message to ${phone}. Payload: ${JSON.stringify(payload)}`);
    } else {
      logger.info(`[META SERVICE] Sending template message '${template.name}' to ${phone}`);
    }

    try {
      const response = await axios.post(metaUrl, payload, {
        headers: {
          Authorization: `Bearer ${setting.accessToken}`,
          'Content-Type': 'application/json'
        },
        timeout: Number(process.env.META_API_TIMEOUT_MS || 20000)
      });

      const metaMessageId = response.data?.messages?.[0]?.id;
      logger.info(`[META SERVICE] Template message sent successfully. Meta Message ID: ${metaMessageId}`);
      return metaMessageId;
    } catch (err) {
      const errorMsg = err.response?.data?.error?.message || err.message;
      logger.error(`[META SERVICE ERROR] ${errorMsg}`, err.response?.data);
      throw new Error(`Meta API Error: ${errorMsg}`);
    }
  }

  /**
   * Send direct text or media message via Meta Graph API
   */
  async sendDirectMessage({ setting, phone, type = 'text', content, fileUrl, mediaId, fileName, caption, userId = null, io = null }) {
    const metaUrl = `https://graph.facebook.com/v25.0/${setting.phoneNumberId}/messages`;

    const targetUserId = userId || setting?.userId;
    const normalizedPhone = phone ? phone.toString().replace(/\D/g, '') : '';

    const { Message, Contact } = require('../models');
    const cacheService = require('./cache.service');

    let newMsg = null;
    if (targetUserId && normalizedPhone) {
      try {
        newMsg = new Message({
          userId: targetUserId,
          contactPhone: normalizedPhone,
          direction: 'OUTGOING',
          type: (type || 'TEXT').toUpperCase(),
          content: content || caption || fileName || '',
          fileUrl: fileUrl || null,
          fileName: fileName || null,
          status: 'PENDING',
          metaMessageId: null,
          createdAt: new Date(),
          source: 'ai_assistant'
        });
        await newMsg.save();

        const metaContact = await Contact.findOneAndUpdate(
          { userId: targetUserId, phone: normalizedPhone },
          { lastActivity: new Date() },
          { upsert: false, new: true }
        ).lean();

        await cacheService.syncMessageToChatCache({
          userId: targetUserId,
          phone: normalizedPhone,
          contact: metaContact,
          message: newMsg,
          unreadCount: 0
        });

        if (io) {
          io.to(`user_${targetUserId}`).emit('new_message', newMsg);
        }
      } catch (dbErr) {
        logger.warn(`[META SERVICE] Error pre-saving message to DB: ${dbErr.message}`);
      }
    }

    const payload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: phone
    };

    if (type.toLowerCase() === 'text') {
      payload.type = 'text';
      payload.text = { body: content };
    } else if (type.toLowerCase() === 'document') {
      payload.type = 'document';
      payload.document = mediaId
        ? { id: mediaId, filename: fileName || 'document.pdf', caption: caption || '' }
        : { link: fileUrl, filename: fileName || 'document.pdf', caption: caption || '' };
    } else if (type.toLowerCase() === 'image') {
      payload.type = 'image';
      payload.image = mediaId ? { id: mediaId, caption: caption || '' } : { link: fileUrl, caption: caption || '' };
    } else if (type.toLowerCase() === 'video') {
      payload.type = 'video';
      payload.video = mediaId ? { id: mediaId, caption: caption || '' } : { link: fileUrl, caption: caption || '' };
    } else if (type.toLowerCase() === 'audio' || type.toLowerCase() === 'voice') {
      payload.type = 'audio';
      payload.audio = mediaId ? { id: mediaId } : { link: fileUrl };
    }

    try {
      const response = await axios.post(metaUrl, payload, {
        headers: {
          Authorization: `Bearer ${setting.accessToken}`,
          'Content-Type': 'application/json'
        },
        timeout: Number(process.env.META_API_TIMEOUT_MS || 20000)
      });
      const metaMsgId = response.data?.messages?.[0]?.id;

      if (newMsg) {
        newMsg.status = 'SENT';
        newMsg.metaMessageId = metaMsgId;
        await newMsg.save();

        const userIdStr = targetUserId.toString();
        const contactObj = await Contact.findOne({ userId: targetUserId, phone: normalizedPhone }).lean();
        cacheService.syncMessageToChatCache({
          userId: userIdStr,
          phone: normalizedPhone,
          message: newMsg,
          contact: contactObj
        }).catch(() => {});

        if (io) {
          io.to(`user_${targetUserId}`).emit('message_status_update', newMsg);
          io.to(`user_${targetUserId}`).emit('new_message', newMsg);
        }
      }

      return metaMsgId;
    } catch (err) {
      if (newMsg) {
        newMsg.status = 'FAILED';
        newMsg.errorMessage = err.response?.data?.error?.message || err.message;
        await newMsg.save();
        if (io) {
          io.to(`user_${targetUserId}`).emit('message_status_update', newMsg);
        }
      }
      const errorMsg = err.response?.data?.error?.message || err.message;
      throw new Error(`Meta API Error: ${errorMsg}`);
    }
  }
}

module.exports = new MetaWhatsAppService();
