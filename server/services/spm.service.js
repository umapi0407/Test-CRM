const { Setting, Message, Product, Contact } = require('../models');
const metaClient = require('../integrations/meta/meta.client');
const { ValidationError, MetaInvalidProductError } = require('../integrations/meta/meta.errors');
const { normalizePhone } = require('../utils/phoneNormalizer');
const cacheService = require('./cache.service');
const logger = require('../utils/logger');

const productSetResolver = require('./productSetResolver.service');

class SPMService {
  /**
   * Send Single Product Message (SPM)
   * interactive.type = "product"
   */
  async sendSingleProduct(userId, { phone, catalogId, productRetailerId, productSetId, bodyText, footerText }, io = null) {
    if (!phone) throw new ValidationError('Recipient phone number is required.', 'phone');

    // If productSetId is provided and no specific SKU passed, pick first available product from set
    if (productSetId && (!productRetailerId || !productRetailerId.trim())) {
      const resolved = await productSetResolver.resolveProducts(userId, catalogId, productSetId);
      if (!resolved.productRetailerIds || resolved.productRetailerIds.length === 0) {
        throw new ValidationError(`Product Set "${resolved.productSet.name}" has no valid available products.`);
      }
      productRetailerId = resolved.productRetailerIds[0];
    }

    if (!productRetailerId || !productRetailerId.trim()) throw new ValidationError('Product Retailer ID / SKU is required.', 'productRetailerId');

    let cleanSku = productRetailerId.trim();

    const setting = await Setting.findOne({ userId });
    if (!setting || !setting.phoneNumberId || !setting.accessToken) {
      throw new ValidationError('WhatsApp configuration missing in settings.');
    }

    // Look up product in DB by SKU first to enable catalogId fallback
    let product = await Product.findOne({
      userId,
      retailerId: cleanSku
    });

    if (!product && /^[0-9a-fA-F]{24}$/.test(cleanSku)) {
      product = await Product.findOne({ userId, _id: cleanSku });
      if (product && product.retailerId) {
        cleanSku = product.retailerId;
      }
    }

    if (!product) {
      const fallbackP = await Product.findOne({ userId });
      if (fallbackP && fallbackP.retailerId) {
        logger.info(`[SPM SERVICE] SKU "${cleanSku}" not found in DB. Falling back to valid SKU "${fallbackP.retailerId}".`);
        product = fallbackP;
        cleanSku = fallbackP.retailerId;
      }
    }

    const effectiveCatalogId = catalogId || setting.catalogId || product?.catalogId;
    if (!effectiveCatalogId) {
      throw new ValidationError('Catalog ID is missing. Please configure your Meta Catalog ID in Settings or Catalog section.');
    }

    const cleanBody = bodyText ? bodyText.trim() : (product ? `Check out ${product.name}!` : 'Check out this product!');
    if (cleanBody.length > 1024) {
      throw new ValidationError('Body text cannot exceed 1024 characters.', 'bodyText');
    }

    const cleanFooter = footerText ? footerText.trim() : '';
    if (cleanFooter && cleanFooter.length > 60) {
      throw new ValidationError('Footer text cannot exceed 60 characters.', 'footerText');
    }

    const normalizedPhone = normalizePhone(phone);

    // Build SPM Payload
    const payload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: normalizedPhone,
      type: 'interactive',
      interactive: {
        type: 'product',
        body: { text: cleanBody },
        action: {
          catalog_id: effectiveCatalogId,
          product_retailer_id: cleanSku
        }
      }
    };

    if (cleanFooter) {
      payload.interactive.footer = { text: cleanFooter };
    }

    // Call Meta API with error formatting
    let response;
    try {
      response = await metaClient.sendMessage(setting.phoneNumberId, setting.accessToken, payload);
    } catch (metaErr) {
      const errMsg = metaErr.message || '';
      if (errMsg.includes('131009') || errMsg.toLowerCase().includes('parameter value is not valid')) {
        throw new ValidationError(`Meta Catalog Error (#131009): Product SKU "${cleanSku}" or Catalog ID "${effectiveCatalogId}" is not valid or not connected to your WhatsApp Business Account in Meta Commerce Manager. Please ensure your Catalog is linked to WhatsApp in Meta Commerce Manager Settings.`);
      }
      throw metaErr;
    }
    const metaMsgId = response.messages?.[0]?.id;

    const contentJson = JSON.stringify({
      catalogId: effectiveCatalogId,
      retailerId: cleanSku,
      name: product ? product.name : cleanSku,
      price: product ? product.price : 0,
      currency: product ? (product.currency || 'INR') : 'INR',
      imageUrl: product ? (product.imageUrl || '') : '',
      description: product ? (product.description || '') : '',
      text: cleanBody,
      footer: cleanFooter || undefined
    });

    // Save message in local DB
    const newMsg = new Message({
      userId,
      contactPhone: normalizedPhone,
      direction: 'OUTGOING',
      type: 'PRODUCT',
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

module.exports = new SPMService();
