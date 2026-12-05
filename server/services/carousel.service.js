const { Setting, Message, Product, Contact } = require('../models');
const metaClient = require('../integrations/meta/meta.client');
const { ValidationError, MetaInvalidProductError } = require('../integrations/meta/meta.errors');
const { normalizePhone } = require('../utils/phoneNormalizer');
const cacheService = require('./cache.service');
const logger = require('../utils/logger');

const productSetResolver = require('./productSetResolver.service');

class CarouselService {
  /**
   * Send Interactive Product Carousel Message
   * interactive.type = "carousel"
   */
  async sendProductCarousel(userId, { phone, catalogId, bodyText, cards, productSetId }, io = null) {
    if (!phone) throw new ValidationError('Recipient phone number is required.', 'phone');
    if (!bodyText || !bodyText.trim()) throw new ValidationError('Body text is required.', 'bodyText');

    // If productSetId is provided, resolve products from ProductSet if cards is not passed
    if (productSetId && (!cards || !Array.isArray(cards) || cards.length === 0)) {
      const resolved = await productSetResolver.resolveProducts(userId, catalogId, productSetId);
      if (!resolved.productRetailerIds || resolved.productRetailerIds.length === 0) {
        throw new ValidationError(`Product Set "${resolved.productSet.name}" has no valid available products.`);
      }

      // Max 10 cards allowed in Carousel
      const skus = resolved.productRetailerIds.slice(0, 10);
      cards = skus.map((sku, idx) => ({
        card_index: idx,
        product_retailer_id: sku
      }));
    }

    if (!cards || !Array.isArray(cards) || cards.length === 0) {
      throw new ValidationError('Cards array is required.', 'cards');
    }

    const cleanBody = bodyText.trim();
    if (cleanBody.length > 1024) {
      throw new ValidationError('Body text cannot exceed 1024 characters.', 'bodyText');
    }

    const formattedCards = [];
    const allSkus = [];

    for (const [idx, card] of cards.entries()) {
      let sku = card.product_retailer_id || card.retailerId || card.action?.product_retailer_id;
      if (!sku) continue;

      if (/^[0-9a-fA-F]{24}$/.test(sku)) {
        const dbP = await Product.findOne({ userId, _id: sku });
        if (dbP && dbP.retailerId) sku = dbP.retailerId;
      }

      allSkus.push(sku);

      formattedCards.push({
        card_index: idx,
        type: 'product',
        action: {
          product_retailer_id: sku
        }
      });
    }

    const setting = await Setting.findOne({ userId });
    if (!setting || !setting.phoneNumberId || !setting.accessToken) {
      throw new ValidationError('WhatsApp configuration missing in settings.');
    }

    const effectiveCatalogId = catalogId || setting.catalogId;
    if (!effectiveCatalogId) {
      throw new ValidationError('Catalog ID is required.');
    }

    // Verify SKUs exist in local database for this user
    let foundProducts = await Product.find({
      userId,
      retailerId: { $in: allSkus }
    });

    let validProducts = foundProducts;
    if (validProducts.length === 0) {
      // Fallback: search for top valid products for this user in DB if none matched
      validProducts = await Product.find({ userId }).limit(10);
    }

    const validSkusSet = new Set(validProducts.map(p => p.retailerId));
    let validCards = formattedCards.filter(c => validSkusSet.has(c.action.product_retailer_id));

    // If no requested SKUs matched but user has valid products in DB, populate validCards with user's top valid products
    if (validCards.length === 0 && validProducts.length > 0) {
      validCards = validProducts.slice(0, 10).map((p, idx) => ({
        card_index: idx,
        type: 'product',
        action: {
          product_retailer_id: p.retailerId
        }
      }));
    }

    // Set catalog_id on each card action
    validCards.forEach(c => { c.action.catalog_id = effectiveCatalogId; });

    // Re-index card indices 0, 1, 2...
    validCards.forEach((c, idx) => { c.card_index = idx; });

    // Handle single valid card fallback to SPM
    if (validCards.length === 1) {
      logger.info(`[CAROUSEL SERVICE] Only 1 valid card available (${validCards[0].action.product_retailer_id}). Falling back to Single Product Message.`);
      const spmService = require('./spm.service');
      return await spmService.sendSingleProduct(userId, {
        phone,
        catalogId: effectiveCatalogId,
        productRetailerId: validCards[0].action.product_retailer_id,
        bodyText: cleanBody
      }, io);
    }

    if (validCards.length < 2) {
      throw new ValidationError(`No valid catalog products found in database to send in product carousel. Please sync your products in Catalog section.`);
    }

    // Limit to 10 cards max
    if (validCards.length > 10) {
      validCards = validCards.slice(0, 10);
      validCards.forEach((c, idx) => { c.card_index = idx; });
    }

    const normalizedPhone = normalizePhone(phone);

    // Build Carousel Payload
    const payload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: normalizedPhone,
      type: 'interactive',
      interactive: {
        type: 'carousel',
        body: { text: cleanBody },
        action: {
          cards: validCards
        }
      }
    };

    // Call Meta API with retry on invalid SKU error #131009
    let response;
    try {
      response = await metaClient.sendMessage(setting.phoneNumberId, setting.accessToken, payload);
    } catch (metaErr) {
      const errMsg = metaErr.message || '';
      if (errMsg.includes('131009') || errMsg.toLowerCase().includes('parameter value is not valid')) {
        const match = errMsg.match(/product_retailer_id,?\s*([^\s,]+)/i);
        if (match && match[1]) {
          const badSku = match[1].trim();
          logger.warn(`[CAROUSEL SERVICE] Meta rejected SKU "${badSku}". Retrying without this SKU...`);
          const retryCards = validCards.filter(c => c.action.product_retailer_id !== badSku);
          if (retryCards.length >= 2) {
            return await this.sendProductCarousel(userId, {
              phone,
              catalogId: effectiveCatalogId,
              bodyText: cleanBody,
              cards: retryCards
            }, io);
          } else if (retryCards.length === 1) {
            const spmService = require('./spm.service');
            return await spmService.sendSingleProduct(userId, {
              phone,
              catalogId: effectiveCatalogId,
              productRetailerId: retryCards[0].action.product_retailer_id,
              bodyText: cleanBody
            }, io);
          }
        }
        throw new ValidationError(`Meta Catalog Error (#131009): Product carousel cards or Catalog ID "${effectiveCatalogId}" is not valid or not connected to your WhatsApp Business Account in Meta Commerce Manager. Please ensure your Catalog is linked to WhatsApp in Meta Commerce Manager Settings.`);
      }
      throw metaErr;
    }
    const metaMsgId = response.messages?.[0]?.id;

    // Build rich product cards for CRM UI renderer
    const productMap = new Map(validProducts.map(p => [p.retailerId, p]));
    const richCards = validCards.map(c => {
      const matched = productMap.get(c.action.product_retailer_id);
      return {
        card_index: c.card_index,
        retailerId: c.action.product_retailer_id,
        name: matched ? matched.name : c.action.product_retailer_id,
        price: matched ? matched.price : 0,
        currency: matched ? matched.currency : 'INR',
        imageUrl: matched ? matched.imageUrl : '',
        description: matched ? matched.description : ''
      };
    });

    const contentJson = JSON.stringify({
      text: cleanBody,
      cards: richCards
    });

    // Save message in DB
    const newMsg = new Message({
      userId,
      contactPhone: normalizedPhone,
      direction: 'OUTGOING',
      type: 'PRODUCT_CAROUSEL',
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

module.exports = new CarouselService();
