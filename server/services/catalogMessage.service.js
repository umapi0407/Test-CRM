const { Setting, Message, Product, Contact } = require('../models');
const metaClient = require('../integrations/meta/meta.client');
const { ValidationError } = require('../integrations/meta/meta.errors');
const { normalizePhone } = require('../utils/phoneNormalizer');
const cacheService = require('./cache.service');

class CatalogMessageService {
  /**
   * Send Interactive Catalog Message
   * interactive.type = "catalog_message"
   */
  async sendCatalogMessage(userId, { phone, catalogId, bodyText, footerText, thumbnailRetailerId }, io = null) {
    if (!phone) throw new ValidationError('Recipient phone number is required.', 'phone');
    if (!bodyText || !bodyText.trim()) throw new ValidationError('Body text is required.', 'bodyText');

    const cleanBody = bodyText.trim();
    if (cleanBody.length > 1024) {
      throw new ValidationError('Catalog message body text cannot exceed 1024 characters.', 'bodyText');
    }

    const cleanFooter = footerText ? footerText.trim() : '';
    if (cleanFooter && cleanFooter.length > 60) {
      throw new ValidationError('Catalog message footer text cannot exceed 60 characters.', 'footerText');
    }

    const setting = await Setting.findOne({ userId });
    if (!setting || !setting.phoneNumberId || !setting.accessToken) {
      throw new ValidationError('WhatsApp configuration missing in settings.');
    }

    const effectiveCatalogId = catalogId || setting.catalogId;
    if (!effectiveCatalogId) {
      throw new ValidationError('Catalog ID is required.');
    }

    const normalizedPhone = normalizePhone(phone);

    // Build Meta Cloud API Interactive Catalog Message Payload
    const payload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: normalizedPhone,
      type: 'interactive',
      interactive: {
        type: 'catalog_message',
        body: { text: cleanBody },
        action: {
          name: 'catalog_viewer'
        }
      }
    };

    if (cleanFooter) {
      payload.interactive.footer = { text: cleanFooter };
    }

    if (thumbnailRetailerId) {
      payload.interactive.action.parameters = {
        thumbnail_product_retailer_id: thumbnailRetailerId
      };
    }

    // Call Meta API via centralized client
    const response = await metaClient.sendMessage(setting.phoneNumberId, setting.accessToken, payload);
    const metaMsgId = response.messages?.[0]?.id;

    // Optionally fetch product thumbnail URL
    let thumbnailUrl = '';
    if (thumbnailRetailerId) {
      const thumbnailProduct = await Product.findOne({ userId, catalogId: effectiveCatalogId, retailerId: thumbnailRetailerId });
      if (thumbnailProduct) thumbnailUrl = thumbnailProduct.imageUrl;
    }

    const contentJson = JSON.stringify({
      catalogId: effectiveCatalogId,
      businessName: setting.businessName || 'Business Catalog',
      text: cleanBody,
      footer: cleanFooter || undefined,
      thumbnailRetailerId: thumbnailRetailerId || undefined,
      thumbnailUrl: thumbnailUrl || undefined
    });

    // Save message record in local DB
    const newMsg = new Message({
      userId,
      contactPhone: normalizedPhone,
      direction: 'OUTGOING',
      type: 'CATALOG',
      content: contentJson,
      status: 'SENT',
      metaMessageId: metaMsgId,
      senderName: setting.businessName || 'System',
      source: 'crm'
    });
    await newMsg.save();

    // Contact last activity & cache invalidation
    const userIdStr = userId.toString();
    const contact = await Contact.findOne({ userId, phone: normalizedPhone });
    if (contact) {
      contact.lastActivity = new Date();
      await contact.save().catch(() => {});
    }

    cacheService.invalidateRecentMessages(userIdStr, normalizedPhone).catch(() => {});
    const chatSummary = {
      phone: normalizedPhone,
      _id: contact ? contact._id : undefined,
      name: contact ? (contact.name || normalizedPhone) : normalizedPhone,
      email: contact?.email || '',
      tags: contact?.tags || [],
      notes: contact?.notes || '',
      about: contact?.about || 'Hey there! I am using WhatsApp.',
      lastActivity: contact?.lastActivity || new Date(),
      isSaved: !!contact,
      isStarred: contact ? contact.isStarred : false,
      needsAction: contact ? contact.needsAction : false,
      assignedAgentId: contact ? contact.assignedAgentId : null,
      customAttributes: contact && contact.customAttributes ? (contact.customAttributes instanceof Map ? Object.fromEntries(contact.customAttributes) : contact.customAttributes) : {},
      unreadCount: 0,
      lastMessage: {
        content: newMsg.content,
        direction: newMsg.direction,
        createdAt: newMsg.createdAt,
        type: newMsg.type,
        status: newMsg.status
      }
    };
    cacheService.updateChatSummary(userIdStr, normalizedPhone, chatSummary, new Date(newMsg.createdAt).getTime()).catch(() => {});

    if (io) {
      io.to(`user_${userIdStr}`).emit('new_message', newMsg);
    }

    return { status: 'success', message: newMsg, metaResponse: response };
  }
}

module.exports = new CatalogMessageService();
