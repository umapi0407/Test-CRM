const axios = require('axios');
const fs = require('fs');
const path = require('path');
const { Message, Setting, Contact, User } = require('../models');
const { normalizePhone } = require('../utils/phoneNormalizer');
const { getPublicBaseUrl } = require('../utils/urlHelper');
const templateMessageService = require('../services/templateMessage.service');
const { ensureH264Video } = require('../utils/videoTranscoder');
const { getDisplayError } = require('../utils/errorHelper');
const cacheService = require('../services/cache.service');
const logger = require('../utils/logger');
const { saveDeduplicatedFileAsync } = require('../utils/fileDeduplicator');
const adsResponseService = require('../services/adsResponse.service');
const { toObjectId } = require('../utils/mongoHelper');

const META_API_TIMEOUT_MS = Number(process.env.META_API_TIMEOUT_MS || 20000);

const uploadsDir = path.join(__dirname, '..', 'uploads');



class MessageController {
  /**
   * Send Template Message from Direct CRM UI
   * POST /api/messages/send-template
   */
  async sendTemplate(req, res) {
    try {
      const { phone, templateId, bodyParams, headerParam, orderId } = req.body;
      if (!phone || !templateId) {
        return res.status(400).json({ error: 'Phone and templateId are required' });
      }

      const result = await templateMessageService.sendTemplateMessageHelper({
        userId: req.user._id,
        phone,
        templateId,
        bodyParams,
        headerParam,
        authType: req.authType,
        orderId,
        req,
        io: req.app.get('io') || req.app.get('socketio')
      });

      if (result.message) {
        adsResponseService.syncOutgoingReply({
          userId: req.user._id,
          contactPhone: normalizePhone(phone),
          outgoingMsg: result.message,
          io: req.app.get('io') || req.app.get('socketio')
        }).catch(e => console.warn('[ADS OUTGOING SYNC WARNING]', e.message));
      }

      return res.json({ status: 'success', message: result.message });
    } catch (err) {
      const errorDetails = err.response?.data?.error?.message || err.message;
      const isDev = process.env.DEVELOPMENT === 'true' || process.env.development === 'true';
      const displayError = isDev ? `Meta API Error: ${errorDetails}` : 'Failed to send template message. Please try again.';
      return res.status(500).json({ error: displayError });
    }
  }

  /**
   * Send Direct Text/Media WhatsApp message via Meta Cloud API
   * POST /api/messages/send
   */
  async sendMessage(req, res) {
    const { phone, text } = req.body;
    const isCatalogType = ['PRODUCT', 'PRODUCT_LIST', 'CATALOG'].includes(req.body.type);
    if (!phone || (!text && !req.body.file && !req.body.contacts && !isCatalogType)) {
      return res.status(400).json({ error: 'Phone and text/file are required' });
    }

    if (typeof text === 'string' && text.length > 4000) {
      return res.status(400).json({ error: 'Message text cannot exceed 4000 characters' });
    }

    const normalizedPhone = normalizePhone(phone);
    console.log(`[SEND MESSAGE] Request received. User ID: ${req.user._id}, Recipient: ${phone} (Normalized: ${normalizedPhone})`);

    if (!normalizedPhone || !/^[1-9]\d{6,14}$/.test(normalizedPhone)) {
      console.error(`[SEND MESSAGE] Invalid phone format: "${phone}" -> "${normalizedPhone}"`);
      return res.status(400).json({
        error: `Invalid phone number format: "${phone}". Please enter a valid number with country code (e.g. +91 for India, +1 for US/Canada, +44 for UK) without leading 0s.`
      });
    }

    try {
      const targetType = req.body.type || (req.body.contacts ? 'CONTACT' : 'TEXT');
      if (['PRODUCT', 'PRODUCT_LIST', 'CATALOG'].includes(targetType)) {
        const userDoc = await User.findById(req.user._id).select('featuresEnabled').lean();
        if (!userDoc || !userDoc.featuresEnabled || userDoc.featuresEnabled.catalog !== true) {
          console.error(`[SEND MESSAGE] Blocked catalog message send: catalog feature is not enabled for user ${req.user.email}`);
          return res.status(403).json({
            success: false,
            code: "CATALOG_ACCESS_DISABLED",
            message: "WhatsApp Catalog access has not been enabled for this account. Please contact your administrator."
          });
        }
      }

      const setting = await cacheService.getOrSetSetting(req.user._id, Setting);
      if (!setting) {
        console.error('[SEND MESSAGE] Failed: WhatsApp settings not configured.');
        return res.status(400).json({ error: 'Meta WhatsApp settings are not configured yet' });
      }

      let type = targetType;
      let fileUrl = null;
      let fileName = null;
      let cleanFilename = null;

      if (req.body.file) {
        fileName = req.body.fileName || 'document.pdf';
        const ext = path.extname(fileName).toLowerCase();

        if (['.jpg', '.jpeg', '.png'].includes(ext)) {
          type = 'IMAGE';
        } else if (['.mp4', '.3gp'].includes(ext)) {
          type = 'VIDEO';
        } else if (['.aac', '.amr', '.mp3', '.m4a', '.ogg'].includes(ext)) {
          type = 'AUDIO';
        } else {
          type = 'DOCUMENT';
        }

        const fileData = req.body.file;
        let base64Content = fileData;
        if (fileData.startsWith('data:')) {
          const commaIdx = fileData.indexOf(',');
          if (commaIdx !== -1) {
            base64Content = fileData.substring(commaIdx + 1);
          }
        }
        const buffer = Buffer.from(base64Content, 'base64');

        const extClean = ext.substring(1) || 'pdf';
        const prefix = type.toLowerCase();
        const dedupResult = await saveDeduplicatedFileAsync(buffer, extClean, prefix);

        cleanFilename = dedupResult.cleanFilename;
        fileName = req.body.fileName || dedupResult.originalFilename;
        fileUrl = dedupResult.fileUrl;
        const filePath = dedupResult.filePath;

        if (type === 'VIDEO' && !dedupResult.isExisting) {
          await ensureH264Video(filePath);
        }
      }

      const publicBaseUrl = await getPublicBaseUrl(req);
      const publicFileUrl = fileUrl ? `${publicBaseUrl}${fileUrl}` : undefined;

      let senderId = null;
      let senderName = null;

      if (req.authType === 'API_KEY') {
        senderName = 'API';
      } else if (req.userId) {
        senderId = req.userId;
        const senderUser = await User.findById(req.userId);
        if (senderUser) {
          senderName = senderUser.role === 'user' ? 'Owner' : senderUser.name;
        }
      }

      // Auto-create contact if it does not exist in DB
      let contactObj = await Contact.findOne({ userId: req.user._id, phone: normalizedPhone });
      if (!contactObj) {
        contactObj = new Contact({
          userId: req.user._id,
          name: phone || `+${normalizedPhone}`,
          phone: normalizedPhone,
          about: 'Hey there! I am using WhatsApp.',
          lastActivity: new Date()
        });
        await contactObj.save();
        console.log(`[SEND MESSAGE] Auto-created new contact for outgoing message: ${normalizedPhone}`);
      } else {
        contactObj.lastActivity = new Date();
        await contactObj.save();
      }

      let dbContent = type === 'CONTACT' ? JSON.stringify(req.body.contacts) : (type !== 'TEXT' ? (text || fileName) : text);
      if (type === 'PRODUCT') {
        const { Product } = require('../models');
        const prod = await Product.findOne({ userId: req.user._id, retailerId: req.body.retailerId });
        dbContent = JSON.stringify({
          retailerId: req.body.retailerId,
          name: prod ? prod.name : 'Product Item',
          price: prod ? prod.price : 0,
          currency: prod ? prod.currency : 'INR',
          imageUrl: prod ? prod.imageUrl : '',
          text: text
        });
      } else if (type === 'PRODUCT_LIST') {
        dbContent = JSON.stringify({
          header: req.body.header || '',
          text: text,
          sections: req.body.sections
        });
      } else if (type === 'CATALOG') {
        dbContent = JSON.stringify({
          text: text || 'View Business Catalog'
        });
      }

      // A. Save outgoing message as PENDING to DB (before Meta send)
      const newMsg = new Message({
        userId: req.user._id,
        contactPhone: normalizedPhone,
        direction: 'OUTGOING',
        type,
        content: dbContent,
        fileUrl: publicFileUrl,
        fileName,
        status: 'PENDING',
        metaMessageId: null,
        createdAt: new Date(),
        senderType: req.authType === 'API_KEY' ? 'external' : 'user',
        source: req.authType === 'API_KEY' ? 'external_tool' : 'crm',
        senderId,
        senderName
      });
      await newMsg.save();

      await Contact.findOneAndUpdate({ userId: req.user._id, phone: normalizedPhone }, { lastActivity: new Date() });

      // Update Redis chat summary BEFORE emitting socket event so client refresh immediately sees new chat at top
      await cacheService.syncMessageToChatCache({
        userId: req.user._id,
        phone: normalizedPhone,
        contact: contactObj,
        message: newMsg,
        unreadCount: 0
      });

      // Emit new_message socket update so it appears instantly on CRM UI
      const io = req.app.get('io') || req.app.get('socketio');
      if (io) {
        io.to(`user_${req.user._id}`).emit('new_message', newMsg);
      }

      // B. Construct Meta Send Payload and hit Meta API
      const url = `https://graph.facebook.com/v25.0/${setting.phoneNumberId}/messages`;
      console.log(`[SEND MESSAGE] Outgoing Meta API Request URL: ${url}`);

      let payload = {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: normalizedPhone
      };

      if (type === 'IMAGE') {
        payload.type = 'image';
        payload.image = {
          link: publicFileUrl,
          caption: text || ''
        };
      } else if (type === 'VIDEO') {
        payload.type = 'video';
        payload.video = {
          link: publicFileUrl,
          caption: text || ''
        };
      } else if (type === 'AUDIO') {
        payload.type = 'audio';
        payload.audio = {
          link: publicFileUrl
        };
      } else if (type === 'DOCUMENT') {
        payload.type = 'document';
        payload.document = {
          link: publicFileUrl,
          filename: fileName,
          caption: text || ''
        };
      } else if (type === 'LOCATION') {
        try {
          const parsed = JSON.parse(newMsg.content);
          payload.type = 'location';
          payload.location = {
            latitude: parsed.latitude,
            longitude: parsed.longitude,
            name: parsed.name || '',
            address: parsed.address || ''
          };
        } catch (e) {
          payload.type = 'text';
          payload.text = { body: text };
        }
      } else if (type === 'CONTACT') {
        payload.type = 'contacts';
        payload.contacts = req.body.contacts;
      } else if (type === 'PRODUCT') {
        payload.type = 'interactive';
        payload.interactive = {
          type: 'product',
          body: { text: text || 'Check out this product from our catalog!' },
          action: {
            catalog_id: req.body.catalogId || setting.catalogId,
            product_retailer_id: req.body.retailerId
          }
        };
        if (req.body.footer) {
          payload.interactive.footer = { text: req.body.footer };
        }
      } else if (type === 'PRODUCT_LIST') {
        payload.type = 'interactive';
        payload.interactive = {
          type: 'product_list',
          header: { type: 'text', text: req.body.header || 'Our Catalog' },
          body: { text: text || 'Browse our products below.' },
          footer: { text: req.body.footer || 'Powered by Intency CRM' },
          action: {
            catalog_id: req.body.catalogId || setting.catalogId,
            sections: req.body.sections
          }
        };
      } else if (type === 'CATALOG') {
        payload.type = 'interactive';
        payload.interactive = {
          type: 'catalog_message',
          body: { text: text || 'Check out our complete product catalog!' },
          footer: { text: req.body.footer || 'Click the button below to shop.' },
          action: {
            name: 'catalog_viewer'
          }
        };
        if (req.body.catalogId || setting.catalogId) {
          payload.interactive.action.parameters = {
            catalog_id: req.body.catalogId || setting.catalogId
          };
        }
      } else {
        payload.type = 'text';
        payload.text = { body: text };
      }

      if (process.env.DEVELOPMENT === 'true' || process.env.development === 'true') {
        console.log(`[SEND MESSAGE] Outgoing Meta API Payload:`, JSON.stringify(payload));
      }

      try {
        const response = await axios.post(
          url,
          payload,
          {
            headers: {
              Authorization: `Bearer ${setting.accessToken}`,
              'Content-Type': 'application/json'
            },
            timeout: META_API_TIMEOUT_MS
          }
        );
        console.log(`[SEND MESSAGE] Meta API Response Status: ${response.status}`);
        const metaMsgId = response.data?.messages?.[0]?.id;

        // Update DB record to SENT
        newMsg.status = 'SENT';
        newMsg.metaMessageId = metaMsgId;
        await newMsg.save();

        // Update chat summary without wiping unread count on outgoing messages
        const userIdStr = req.user._id.toString();
        cacheService.invalidateRecentMessages(userIdStr, normalizedPhone).catch(e => {});
        await cacheService.syncMessageToChatCache({
          userId: req.user._id,
          phone: normalizedPhone,
          contact: contactObj,
          message: newMsg
        }).catch(() => {});

        if (io) {
          io.to(`user_${req.user._id}`).emit('message_status_update', newMsg);
        }

        adsResponseService.syncOutgoingReply({
          userId: req.user._id,
          contactPhone: normalizedPhone,
          outgoingMsg: newMsg,
          io
        }).catch(e => console.warn('[ADS OUTGOING SYNC WARNING]', e.message));

        return res.json({ status: 'success', message: newMsg });
      } catch (metaErr) {
        const errorMsg = metaErr.response?.data?.error?.message || metaErr.message;
        const errCode = metaErr.response?.data?.error?.code;
        const errDetails = metaErr.response?.data?.error?.error_data?.details;
        console.error(`[SEND MESSAGE] Failed: Meta API Error: ${errorMsg}`);

        // Check if error is due to Meta catalog_id not linked / invalid (#131009)
        const isInvalidCatalog = errCode === 131009 || 
          (errDetails && errDetails.includes('Invalid catalog_id')) || 
          (errorMsg && errorMsg.includes('catalog_id'));

        if (isInvalidCatalog && ['PRODUCT', 'PRODUCT_LIST', 'CATALOG'].includes(type)) {
          console.warn(`[SEND MESSAGE] Meta interactive catalog rejected (Invalid catalog_id). Retrying automatically as product image/text card fallback...`);
          try {
            const firstProduct = (req.body.products && req.body.products.length > 0) ? req.body.products[0] : null;
            const hasImage = !!(firstProduct && firstProduct.imageUrl);

            let fallbackText = text ? `${text}\n\n` : '';
            if (req.body.products && Array.isArray(req.body.products) && req.body.products.length > 0) {
              if (req.body.products.length === 1) {
                const p = req.body.products[0];
                fallbackText += `🛍️ *${p.name || 'Product'}*`;
                if (p.price) fallbackText += `\n• Price: ${p.currency || 'INR'} ${Number(p.price).toFixed(2)}`;
                if (p.sku || p.retailerId) fallbackText += `\n• SKU: ${p.sku || p.retailerId}`;
                if (p.description) fallbackText += `\n\n${p.description}`;
              } else {
                fallbackText += `🛍️ *Products Catalog*\n`;
                req.body.products.forEach((p, idx) => {
                  fallbackText += `\n${idx + 1}️⃣ *${p.name || 'Product'}*`;
                  if (p.price) fallbackText += `\n   • Price: ${p.currency || 'INR'} ${Number(p.price).toFixed(2)}`;
                  if (p.sku || p.retailerId) fallbackText += `\n   • SKU: ${p.sku || p.retailerId}`;
                  if (p.description) fallbackText += `\n   • Info: ${p.description}`;
                });
              }
            } else if (req.body.retailerId) {
              fallbackText += `🛍️ *Product SKU:* ${req.body.retailerId}`;
            } else {
              fallbackText += `🛍️ *Explore Our Shop Catalog*`;
            }

            if (req.body.footer) {
              fallbackText += `\n\n_${req.body.footer}_`;
            }

            let fallbackPayload;
            if (hasImage) {
              fallbackPayload = {
                messaging_product: 'whatsapp',
                recipient_type: 'individual',
                to: normalizedPhone,
                type: 'image',
                image: {
                  link: firstProduct.imageUrl,
                  caption: fallbackText.trim()
                }
              };
            } else {
              fallbackPayload = {
                messaging_product: 'whatsapp',
                recipient_type: 'individual',
                to: normalizedPhone,
                type: 'text',
                text: { body: fallbackText.trim() }
              };
            }

            const fbResponse = await axios.post(url, fallbackPayload, {
              headers: {
                Authorization: `Bearer ${setting.accessToken}`,
                'Content-Type': 'application/json'
              },
              timeout: META_API_TIMEOUT_MS
            });

            console.log(`[SEND MESSAGE] Fallback product message sent successfully. Status: ${fbResponse.status}`);
            const metaMsgId = fbResponse.data?.messages?.[0]?.id;

            newMsg.content = fallbackText.trim();
            newMsg.type = hasImage ? 'IMAGE' : 'TEXT';
            if (hasImage) {
              newMsg.mediaUrl = firstProduct.imageUrl;
            }
            newMsg.status = 'SENT';
            newMsg.metaMessageId = metaMsgId;
            await newMsg.save();

            const userIdStr = req.user._id.toString();
            cacheService.invalidateRecentMessages(userIdStr, normalizedPhone).catch(e => {});
            if (io) {
              io.to(`user_${req.user._id}`).emit('message_status_update', newMsg);
            }

            adsResponseService.syncOutgoingReply({
              userId: req.user._id,
              contactPhone: normalizedPhone,
              outgoingMsg: newMsg,
              io
            }).catch(e => console.warn('[ADS OUTGOING SYNC WARNING]', e.message));

            return res.json({ status: 'success', message: newMsg, note: 'Sent via product image card fallback because catalog_id was invalid in Meta Business Account.' });
          } catch (fallbackErr) {
            console.error(`[SEND MESSAGE] Fallback product message also failed:`, fallbackErr.message);
          }
        }

        const isDev = process.env.DEVELOPMENT === 'true' || process.env.development === 'true';
        const dbError = getDisplayError(errorMsg, 'Failed to send message', isDev);
        const displayError = getDisplayError(errorMsg, isDev ? `Meta API Error: ${errorMsg}` : 'Failed to send message. Please try again.', isDev);

        // Update DB record to FAILED
        newMsg.status = 'FAILED';
        newMsg.errorMessage = dbError;
        await newMsg.save();

        await cacheService.syncMessageToChatCache({
          userId: req.user._id,
          phone: normalizedPhone,
          message: newMsg
        });

        if (io) {
          io.to(`user_${req.user._id}`).emit('message_status_update', newMsg);
        }

        return res.status(500).json({ error: displayError });
      }
    } catch (err) {
      console.error(`[SEND MESSAGE] Critical Server Error:`, err.message);
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * Get message history for a specific phone number
   * GET /api/messages/:phone
   * Preserves full-history default when no pagination params are passed;
   * supports opt-in keyset pagination (?limit=30&before=<ISO|epoch>&beforeId=<objectId>).
   */
  async getHistory(req, res) {
    try {
      const normalizedPhone = normalizePhone(req.params.phone);
      const userIdStr = req.user._id.toString();

      const hasPaginationParams = req.query.limit !== undefined || req.query.before !== undefined || req.query.beforeId !== undefined;

      if (hasPaginationParams) {
        const limitNum = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 30));
        const query = { userId: req.user._id, contactPhone: normalizedPhone };

        if (req.query.before) {
          const rawBefore = req.query.before;
          const beforeDate = /^\d+$/.test(String(rawBefore))
            ? new Date(Number(rawBefore))
            : new Date(rawBefore);
          if (!Number.isNaN(beforeDate.getTime())) {
            if (req.query.beforeId) {
              const beforeObjId = toObjectId(req.query.beforeId);
              query.$or = [
                { createdAt: { $lt: beforeDate } },
                { createdAt: beforeDate, _id: { $lt: beforeObjId } }
              ];
            } else {
              query.createdAt = { $lt: beforeDate };
            }
          }
        }

        const docs = await Message.find(query)
          .sort({ createdAt: -1, _id: -1 })
          .limit(limitNum + 1)
          .lean();

        const hasMore = docs.length > limitNum;
        const pageDocs = hasMore ? docs.slice(0, limitNum) : docs;
        const chronological = pageDocs.reverse();

        res.set('X-Has-More', String(hasMore));
        if (chronological.length > 0) {
          const oldest = chronological[0];
          const cursorTs = oldest.createdAt ? new Date(oldest.createdAt).toISOString() : '';
          res.set('X-Next-Cursor', `${cursorTs}|${oldest._id}`);
        }
        return res.json(chronological);
      }

      // 1. Default path: Try reading recent cached messages from Redis
      const cachedMessages = await cacheService.getRecentMessages(userIdStr, normalizedPhone);
      if (cachedMessages && cachedMessages.length > 0) {
        logger.info(`[MESSAGE CACHE HIT] Served ${cachedMessages.length} messages from Redis for ${normalizedPhone}`);
        return res.json(cachedMessages);
      }

      // 2. Cache MISS: Query MongoDB with .lean() and warm Redis in 1 batched pipeline
      const messages = await Message.find({ userId: req.user._id, contactPhone: normalizedPhone })
        .sort({ createdAt: 1, _id: 1 })
        .lean();

      if (messages && messages.length > 0) {
        const slice = messages.slice(-100);
        cacheService.pushRecentMessagesBatch(userIdStr, normalizedPhone, slice).catch(() => {});
      }

      res.json(messages);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * Mark all incoming messages from a specific contact as read
   * PUT /api/messages/:phone/read
   */
  async markAsRead(req, res) {
    const { phone } = req.params;
    const normalizedPhone = normalizePhone(phone);
    const userIdStr = req.user._id.toString();
    try {
      const result = await Message.updateMany(
        {
          userId: req.user._id,
          contactPhone: normalizedPhone,
          direction: 'INCOMING',
          status: 'DELIVERED'
        },
        { $set: { status: 'READ' } }
      );

      // Reset Redis unread counter to 0
      await cacheService.resetUnreadCount(userIdStr, normalizedPhone);

      // Invalidate message cache so updated status READ is refetched correctly
      await cacheService.invalidateRecentMessages(userIdStr, normalizedPhone);

      const io = req.app.get('io') || req.app.get('socketio');
      if (io) {
        io.to(`user_${req.user._id}`).emit('messages_read', { phone: normalizedPhone });
      }

      res.json({ status: 'success', modifiedCount: result.modifiedCount });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }
}

module.exports = new MessageController();
