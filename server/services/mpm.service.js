const { Setting, Message, Product, Contact } = require('../models');
const metaClient = require('../integrations/meta/meta.client');
const { ValidationError, MetaInvalidProductError } = require('../integrations/meta/meta.errors');
const { normalizePhone } = require('../utils/phoneNormalizer');
const cacheService = require('./cache.service');
const logger = require('../utils/logger');

const productSetResolver = require('./productSetResolver.service');

class MPMService {
  /**
   * Send Multi Product Message (MPM)
   * interactive.type = "product_list"
   */
  async sendMultiProduct(userId, { phone, catalogId, headerText, bodyText, footerText, sections, productSetId }, io = null) {
    if (!phone) throw new ValidationError('Recipient phone number is required.', 'phone');
    if (!bodyText || !bodyText.trim()) throw new ValidationError('Body text is required.', 'bodyText');

    // If productSetId is provided, resolve products from ProductSet if sections is not passed
    if (productSetId && (!sections || !Array.isArray(sections) || sections.length === 0)) {
      const resolved = await productSetResolver.resolveProducts(userId, catalogId, productSetId);
      if (!resolved.productRetailerIds || resolved.productRetailerIds.length === 0) {
        throw new ValidationError(`Product Set "${resolved.productSet.name}" has no valid available products.`);
      }

      // Max 30 products allowed in MPM
      const skus = resolved.productRetailerIds.slice(0, 30);
      const sectionTitle = (resolved.productSet.name || 'Collection').slice(0, 24);

      sections = [{
        title: sectionTitle,
        product_items: skus.map(sku => ({ product_retailer_id: sku }))
      }];
    }

    if (!sections || !Array.isArray(sections) || sections.length === 0) {
      throw new ValidationError('At least one section with product items is required.', 'sections');
    }

    // Limit check 1: Maximum 10 sections
    if (sections.length > 10) {
      throw new ValidationError('Multi Product Message cannot exceed 10 sections.', 'sections');
    }

    const cleanHeader = headerText ? headerText.trim() : 'Our Catalog';
    if (cleanHeader.length > 60) {
      throw new ValidationError('Header text cannot exceed 60 characters.', 'headerText');
    }

    const cleanBody = bodyText.trim();
    if (cleanBody.length > 1024) {
      throw new ValidationError('Body text cannot exceed 1024 characters.', 'bodyText');
    }

    const cleanFooter = footerText ? footerText.trim() : '';
    if (cleanFooter && cleanFooter.length > 60) {
      throw new ValidationError('Footer text cannot exceed 60 characters.', 'footerText');
    }

    let totalProductsCount = 0;
    const formattedSections = [];
    const allSkus = [];

    for (const [sIndex, sec] of sections.entries()) {
      if (!sec.title || !sec.title.trim()) {
        throw new ValidationError(`Section ${sIndex + 1} title is required.`, `sections[${sIndex}].title`);
      }

      const cleanTitle = sec.title.trim();
      // Limit check 2: Section title <= 24 characters
      if (cleanTitle.length > 24) {
        throw new ValidationError(`Section title "${cleanTitle}" exceeds 24 characters limit.`, `sections[${sIndex}].title`);
      }

      if (!sec.product_items || !Array.isArray(sec.product_items) || sec.product_items.length === 0) {
        throw new ValidationError(`Section "${cleanTitle}" must contain at least one product.`, `sections[${sIndex}].product_items`);
      }

      const productItems = [];
      for (const item of sec.product_items) {
        let sku = item.product_retailer_id || item.retailerId;
        if (!sku) {
          throw new ValidationError(`Product retailer ID missing in section "${cleanTitle}".`);
        }
        if (/^[0-9a-fA-F]{24}$/.test(sku)) {
          const dbP = await Product.findById(sku);
          if (dbP && dbP.retailerId) sku = dbP.retailerId;
        }
        productItems.push({ product_retailer_id: sku });
        allSkus.push(sku);
        totalProductsCount++;
      }

      formattedSections.push({
        title: cleanTitle,
        product_items: productItems
      });
    }

    // Limit check 3: Maximum 30 products total
    if (totalProductsCount > 30) {
      throw new ValidationError(`Multi Product Message cannot exceed 30 total products (provided: ${totalProductsCount}).`, 'sections');
    }

    const setting = await Setting.findOne({ userId });
    if (!setting || !setting.phoneNumberId || !setting.accessToken) {
      throw new ValidationError('WhatsApp configuration missing in settings.');
    }

    const effectiveCatalogId = catalogId || setting.catalogId;
    if (!effectiveCatalogId) {
      throw new ValidationError('Catalog ID is required.');
    }

    // Verify all SKUs exist in local database for this user
    let foundProducts = await Product.find({
      userId,
      retailerId: { $in: allSkus }
    });

    let validProducts = foundProducts;
    if (validProducts.length === 0) {
      // Fallback: search for top valid products for this user in DB if none matched
      validProducts = await Product.find({ userId }).limit(30);
    }

    const validSkusSet = new Set(validProducts.map(p => p.retailerId));

    // Filter formattedSections to only contain valid SKUs
    let validSections = formattedSections.map(sec => {
      return {
        title: sec.title,
        product_items: sec.product_items.filter(item => validSkusSet.has(item.product_retailer_id))
      };
    }).filter(sec => sec.product_items.length > 0);

    // Count total valid items across sections
    let totalValidItems = validSections.reduce((acc, sec) => acc + sec.product_items.length, 0);

    // If requested SKUs didn't match DB but user has valid products in DB, populate validSections with valid products
    if (totalValidItems === 0 && validProducts.length > 0) {
      const items = validProducts.slice(0, 30).map(p => ({ product_retailer_id: p.retailerId }));
      validSections = [{ title: 'Featured Items', product_items: items }];
      totalValidItems = items.length;
    }

    if (totalValidItems === 1) {
      logger.info(`[MPM SERVICE] Only 1 valid product available (${validSections[0].product_items[0].product_retailer_id}). Falling back to Single Product Message.`);
      const spmService = require('./spm.service');
      return await spmService.sendSingleProduct(userId, {
        phone,
        catalogId: effectiveCatalogId,
        productRetailerId: validSections[0].product_items[0].product_retailer_id,
        bodyText: cleanBody,
        footerText: cleanFooter
      }, io);
    }

    if (totalValidItems === 0) {
      throw new ValidationError('No valid catalog products found in database to send in multi product message. Please sync your products in Catalog section.');
    }

    const normalizedPhone = normalizePhone(phone);

    // Build MPM Payload
    const payload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: normalizedPhone,
      type: 'interactive',
      interactive: {
        type: 'product_list',
        header: {
          type: 'text',
          text: cleanHeader
        },
        body: { text: cleanBody },
        action: {
          catalog_id: effectiveCatalogId,
          sections: validSections
        }
      }
    };

    if (cleanFooter) {
      payload.interactive.footer = { text: cleanFooter };
    }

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
          logger.warn(`[MPM SERVICE] Meta rejected SKU "${badSku}". Retrying without this SKU...`);
          const retrySections = validSections.map(sec => ({
            title: sec.title,
            product_items: sec.product_items.filter(item => item.product_retailer_id !== badSku)
          })).filter(sec => sec.product_items.length > 0);

          const remainingItems = retrySections.reduce((acc, sec) => acc + sec.product_items.length, 0);
          if (remainingItems >= 2) {
            return await this.sendMultiProduct(userId, {
              phone, catalogId: effectiveCatalogId, headerText: cleanHeader, bodyText: cleanBody, footerText: cleanFooter, sections: retrySections
            }, io);
          } else if (remainingItems === 1) {
            const spmService = require('./spm.service');
            return await spmService.sendSingleProduct(userId, {
              phone, catalogId: effectiveCatalogId, productRetailerId: retrySections[0].product_items[0].product_retailer_id, bodyText: cleanBody, footerText: cleanFooter
            }, io);
          }
        }
        throw new ValidationError(`Meta Catalog Error (#131009): One or more product SKUs or Catalog ID "${effectiveCatalogId}" is not valid or not connected to your WhatsApp Business Account in Meta Commerce Manager. Please ensure your Catalog is linked to WhatsApp in Meta Commerce Manager Settings.`);
      }
      throw metaErr;
    }
    const metaMsgId = response.messages?.[0]?.id;

    // Build rich sections for CRM UI renderer
    const productMap = new Map(validProducts.map(p => [p.retailerId, p]));
    const richSections = validSections.map(sec => ({
      title: sec.title,
      product_items: sec.product_items.map(item => {
        const matched = productMap.get(item.product_retailer_id);
        return {
          product_retailer_id: item.product_retailer_id,
          name: matched ? matched.name : item.product_retailer_id,
          price: matched ? matched.price : 0,
          currency: matched ? matched.currency : 'INR',
          imageUrl: matched ? matched.imageUrl : '',
          description: matched ? matched.description : ''
        };
      })
    }));

    const contentJson = JSON.stringify({
      catalogId: effectiveCatalogId,
      header: cleanHeader,
      text: cleanBody,
      footer: cleanFooter || undefined,
      sections: richSections
    });

    // Save message in DB
    const newMsg = new Message({
      userId,
      contactPhone: normalizedPhone,
      direction: 'OUTGOING',
      type: 'PRODUCT_LIST',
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

module.exports = new MPMService();
