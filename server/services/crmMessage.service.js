const path = require('path');
const fs = require('fs');
const mongoose = require('mongoose');
const { Setting, Template, Message, Contact } = require('../models');
const metaWhatsAppService = require('./metaWhatsApp.service');
const { normalizePhone } = require('../utils/phoneNormalizer');
const { getPublicBaseUrl } = require('../utils/urlHelper');
const cacheService = require('./cache.service');
const logger = require('../utils/logger');

class CrmMessageService {
  /**
   * Helper to ensure Contact exists in CRM and update lastActivity
   */
  async ensureContact({ userId, phone, contactName, contactEmail, source }) {
    try {
      let contact = await Contact.findOne({ userId, phone });
      if (!contact) {
        contact = await Contact.create({
          userId,
          name: contactName || phone,
          phone,
          email: contactEmail || '',
          tags: source === 'email_agent' ? ['Email Lead'] : ['Direct CRM'],
          source: source === 'email_agent' ? 'Email Automation' : 'Direct CRM',
          lastActivity: new Date(),
          unreadCount: 0
        });
      } else {
        const updates = { lastActivity: new Date() };
        if ((!contact.name || contact.name === phone) && contactName) {
          updates.name = contactName;
        }
        if (!contact.email && contactEmail) {
          updates.email = contactEmail;
        }
        contact = await Contact.findByIdAndUpdate(contact._id, updates, { new: true });
      }
      return contact;
    } catch (err) {
      console.warn('[CRM MESSAGE SERVICE] Error ensuring contact:', err.message);
      return null;
    }
  }

  /**
   * Helper to update Chat Summary Cache in Redis/Memory
   */
  async updateChatCache({ userId, phone, contact, message }) {
    try {
      const userIdStr = userId.toString();
      const chatSummary = {
        _id: contact ? contact._id : undefined,
        name: contact ? (contact.name || phone) : phone,
        email: contact?.email || '',
        tags: contact?.tags || [],
        notes: contact?.notes || '',
        about: contact?.about || 'Hey there! I am using WhatsApp.',
        lastActivity: new Date(),
        isSaved: !!contact,
        isStarred: contact ? contact.isStarred : false,
        needsAction: contact ? contact.needsAction : false,
        assignedAgentId: contact ? contact.assignedAgentId : null,
        customAttributes: contact && contact.customAttributes ? (contact.customAttributes instanceof Map ? Object.fromEntries(contact.customAttributes) : contact.customAttributes) : {},
        unreadCount: 0,
        lastMessage: {
          _id: message._id,
          metaMessageId: message.metaMessageId,
          content: message.content,
          direction: message.direction,
          createdAt: message.createdAt,
          type: message.type,
          status: message.status
        }
      };

      const timestamp = new Date(message.createdAt).getTime();
      await cacheService.updateChatSummary(userIdStr, phone, chatSummary, timestamp);
    } catch (err) {
      console.warn('[CRM MESSAGE SERVICE] Error updating chat cache:', err.message);
    }
  }

  /**
   * Send template message from Direct CRM UI or Automated Workflow
   */
  async sendCrmTemplateMessage({
    userId,
    phone,
    templateId,
    bodyParams = [],
    headerParam = null,
    contactName = null,
    contactEmail = null,
    senderName = 'Email Agent',
    senderType = 'bot',
    source = 'email_agent',
    req = null,
    io = null
  }) {
    const normalizedPhone = normalizePhone(phone);
    if (!normalizedPhone) throw new Error('Invalid phone number format');

    const setting = await Setting.findOne({ userId });
    if (!setting || !setting.accessToken || !setting.phoneNumberId) {
      throw new Error('WhatsApp API credentials are not configured.');
    }

    // Resolve template
    let template;
    if (mongoose.Types.ObjectId.isValid(templateId)) {
      template = await Template.findOne({ userId, _id: templateId });
    }
    if (!template) template = await Template.findOne({ userId, templateId });
    if (!template) template = await Template.findOne({ userId, name: templateId });
    if (!template) {
      template = await Template.findOne({
        userId,
        name: { $regex: new RegExp(`^${templateId}$`, 'i') }
      });
    }
    if (!template) throw new Error(`Template "${templateId}" not found`);

    let mediaId = null;
    let finalHeaderUrl = headerParam;

    // Check if headerParam points to a local upload (/uploads/...)
    if (headerParam && typeof headerParam === 'string' && headerParam.startsWith('/uploads')) {
      const fullPath = path.join(__dirname, '..', headerParam);
      if (fs.existsSync(fullPath)) {
        let mimeType = 'application/octet-stream';
        const ext = path.extname(fullPath).toLowerCase();
        if (ext === '.pdf') mimeType = 'application/pdf';
        else if (ext === '.png') mimeType = 'image/png';
        else if (ext === '.jpg' || ext === '.jpeg') mimeType = 'image/jpeg';
        else if (ext === '.mp4') mimeType = 'video/mp4';

        // 1. Attempt Meta /media upload for reliability
        mediaId = await metaWhatsAppService.uploadMediaToMeta(fullPath, mimeType, setting);

        // 2. Prepare full public URL as safety fallback link
        if (req) {
          const baseUrl = await getPublicBaseUrl(req);
          finalHeaderUrl = `${baseUrl}${headerParam}`;
        }
      }
    }

    const metaMessageId = await metaWhatsAppService.sendTemplateMessage({
      setting,
      phone: normalizedPhone,
      template,
      bodyParams,
      headerParam: finalHeaderUrl,
      headerMediaId: mediaId
    });

    let finalContent = template.body;
    if (bodyParams && bodyParams.length > 0) {
      bodyParams.forEach((val, idx) => {
        finalContent = finalContent.replace(new RegExp(`\\{\\{${idx + 1}\\}\\}`), val);
      });
    }

    const newMsg = new Message({
      userId,
      contactPhone: normalizedPhone,
      direction: 'OUTGOING',
      type: template.header && template.header.type !== 'NONE' ? template.header.type : 'TEXT',
      content: finalContent,
      fileUrl: headerParam || undefined,
      fileName: template.header && template.header.type === 'DOCUMENT' ? 'document.pdf' : undefined,
      status: 'SENT',
      metaMessageId,
      createdAt: new Date(),
      senderType: senderType || 'bot',
      senderName: senderName || 'Email Agent',
      source: source || 'email_agent'
    });

    await newMsg.save();

    const contact = await this.ensureContact({
      userId,
      phone: normalizedPhone,
      contactName,
      contactEmail,
      source
    });

    await this.updateChatCache({
      userId,
      phone: normalizedPhone,
      contact,
      message: newMsg
    });

    if (io) {
      io.to(`user_${userId}`).emit('new_message', newMsg);
    }

    return { status: 'success', message: newMsg, metaMessageId };
  }

  /**
   * Send text message via WhatsApp API & save to DB
   */
  async sendTextMessage({
    userId,
    recipientPhone,
    text,
    contactName = null,
    contactEmail = null,
    senderName = 'Email Agent',
    senderType = 'bot',
    source = 'email_agent',
    io = null
  }) {
    const normalizedPhone = normalizePhone(recipientPhone);
    if (!normalizedPhone) throw new Error('Invalid phone number format');

    const setting = await Setting.findOne({ userId });
    if (!setting || !setting.accessToken || !setting.phoneNumberId) {
      throw new Error('WhatsApp API credentials are not configured.');
    }

    const metaMessageId = await metaWhatsAppService.sendDirectMessage({
      setting,
      phone: normalizedPhone,
      type: 'text',
      content: text
    });

    const newMsg = new Message({
      userId,
      contactPhone: normalizedPhone,
      direction: 'OUTGOING',
      type: 'TEXT',
      content: text,
      status: 'SENT',
      metaMessageId,
      createdAt: new Date(),
      senderType: senderType || 'bot',
      senderName: senderName || 'Email Agent',
      source: source || 'email_agent'
    });

    await newMsg.save();

    const contact = await this.ensureContact({
      userId,
      phone: normalizedPhone,
      contactName,
      contactEmail,
      source
    });

    await this.updateChatCache({
      userId,
      phone: normalizedPhone,
      contact,
      message: newMsg
    });

    if (io) {
      io.to(`user_${userId}`).emit('new_message', newMsg);
    }

    return { status: 'success', message: newMsg, metaMessageId };
  }

  /**
   * Send template message via WhatsApp API & save to DB
   */
  async sendTemplateMessage({
    userId,
    recipientPhone,
    templateName,
    languageCode = 'en',
    bodyValues = [],
    headerParam = null,
    contactName = null,
    contactEmail = null,
    senderName = 'Email Agent',
    senderType = 'bot',
    source = 'email_agent',
    io = null
  }) {
    const normalizedPhone = normalizePhone(recipientPhone);
    if (!normalizedPhone) throw new Error('Invalid phone number format');

    const setting = await Setting.findOne({ userId });
    if (!setting || !setting.accessToken || !setting.phoneNumberId) {
      throw new Error('WhatsApp API credentials are not configured.');
    }

    let template = await Template.findOne({ userId, name: templateName });
    if (!template) {
      template = await Template.findOne({
        userId,
        name: { $regex: new RegExp(`^${templateName}$`, 'i') }
      });
    }
    if (!template) throw new Error(`Template "${templateName}" not found`);

    return this.sendCrmTemplateMessage({
      userId,
      phone: normalizedPhone,
      templateId: template._id,
      bodyParams: bodyValues,
      headerParam,
      contactName,
      contactEmail,
      senderName,
      senderType,
      source,
      io
    });
  }
}

module.exports = new CrmMessageService();
