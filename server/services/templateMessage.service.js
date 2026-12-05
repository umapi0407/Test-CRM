const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const mongoose = require('mongoose');
const axios = require('axios');
const { Setting, Template, Message, Contact, User } = require('../models');
const { normalizePhone } = require('../utils/phoneNormalizer');
const { getPublicBaseUrl } = require('../utils/urlHelper');
const { ensureH264Video } = require('../utils/videoTranscoder');
const { getDisplayError } = require('../utils/errorHelper');
const { getDailyMessageUsage } = require('./metaLimit.service');
const { saveDeduplicatedFileAsync } = require('../utils/fileDeduplicator');
const templateValidator = require('../utils/templateValidator');
const cacheService = require('./cache.service');
const redisService = require('./redis.service');
const { resolveUserTemplate } = require('../utils/mongoHelper');

const META_MEDIA_CACHE_TTL_SEC = 86400; // 24h (well inside Meta 30-day retention)
const META_UPLOAD_TIMEOUT_MS = Number(process.env.META_MEDIA_UPLOAD_TIMEOUT_MS || 30000);
const META_SEND_TIMEOUT_MS = Number(process.env.META_API_TIMEOUT_MS || 25000);

// Ensure uploads folder exists
const uploadsDir = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

class TemplateMessageService {
  /**
   * Reusable template sending helper function
   */
  async sendTemplateMessageHelper({ userId, phone, templateId, bodyParams, headerParam, headerFileName = null, authType, orderId, req = null, io = null, preloadedSetting = null, preloadedTemplate = null }) {
    const normalizedPhone = normalizePhone(phone);
    console.log(`[SEND TEMPLATE HELPER] Request received. User ID: ${userId}, Template ID: ${templateId}, Recipient: ${phone} (Normalized: ${normalizedPhone})`);

    if (!normalizedPhone || !/^[1-9]\d{6,14}$/.test(normalizedPhone)) {
      throw new Error(`Invalid recipient phone number: "${phone}". Please enter a valid number with country code (e.g. +91 for India, +1 for US/Canada, +44 for UK) without leading 0s.`);
    }

    // Check daily Meta message limit
    const usage = await getDailyMessageUsage(userId, preloadedSetting);
    if (usage.isExhausted) {
      throw new Error(`Daily Meta message limit reached (${usage.sentToday}/${usage.dailyLimit} messages sent today). Please try again after 24 hours.`);
    }

    // Resolve custom attributes
    const contact = await Contact.findOne({ userId, phone: normalizedPhone });
    if (!contact && authType !== 'API_KEY' && authType !== 'SYSTEM') {
      throw new Error('Contact not found in CRM. Please create the contact first.');
    }
    const resolveCustomAttributes = (text) => {
      if (typeof text !== 'string') return text;
      return text.replace(/\{\{([^}]+)\}\}/g, (match, key) => {
        const trimmedKey = key.trim();
        if (contact && contact.customAttributes) {
          if (contact.customAttributes.has(trimmedKey)) {
            return contact.customAttributes.get(trimmedKey);
          }
          for (const [k, v] of contact.customAttributes.entries()) {
            if (k.toLowerCase() === trimmedKey.toLowerCase()) {
              return v;
            }
          }
        }
        if (trimmedKey.toLowerCase() === 'name') return contact?.name || '';
        if (trimmedKey.toLowerCase() === 'phone') return contact?.phone || '';
        if (trimmedKey.toLowerCase() === 'email') return contact?.email || '';
        return '';
      });
    };

    if (bodyParams) {
      bodyParams = bodyParams.map(val => resolveCustomAttributes(val));
    }
    if (headerParam) {
      headerParam = resolveCustomAttributes(headerParam);
    }

    const setting = preloadedSetting || await cacheService.getOrSetSetting(userId, Setting);
    if (!setting) {
      throw new Error('WhatsApp credentials are not configured.');
    }

    const template = preloadedTemplate || await resolveUserTemplate(Template, userId, templateId, { lean: true });
    if (!template) {
      throw new Error('Template not found');
    }

    // Approval Check
    const currentStatus = template.metaStatus || template.status;
    if (currentStatus !== 'APPROVED') {
      throw new Error(`Cannot send template message. Template status is ${currentStatus} (must be APPROVED).`);
    }

    const getVariablesList = (text) => {
      if (!text) return [];
      const matches = text.match(/\{\{([^}]+)\}\}/g) || [];
      return Array.from(new Set(matches)).map(m => m.replace(/[\{\}]/g, '').trim());
    };

    const resolveVariableValue = (source, contactObj) => {
      if (!contactObj) return '';
      if (!source || typeof source !== 'string') return '';

      const cleanSource = source.replace(/^customer\./, '').replace(/^contact\./, '');
      
      if (cleanSource === 'first_name') {
        return contactObj.name ? contactObj.name.split(' ')[0] : '';
      }
      if (cleanSource === 'name') {
        return contactObj.name || '';
      }
      if (cleanSource === 'phone') {
        return contactObj.phone || '';
      }
      if (cleanSource === 'email') {
        return contactObj.email || '';
      }

      // Check customAttributes map
      if (contactObj.customAttributes) {
        if (typeof contactObj.customAttributes.get === 'function' && contactObj.customAttributes.has(cleanSource)) {
          return contactObj.customAttributes.get(cleanSource) || '';
        }
        if (typeof contactObj.customAttributes.entries === 'function') {
          for (const [k, v] of contactObj.customAttributes.entries()) {
            if (k.toLowerCase() === cleanSource.toLowerCase()) {
              return v || '';
            }
          }
        }
      }

      return '';
    };

    const isNamed = template.parameterFormat === 'named';
    let resolvedBodyParams = [];
    const bodyVars = getVariablesList(template.body);
    const varMapping = template.variables || {};

    bodyVars.forEach((varName, idx) => {
      let value = '';
      // 1. User/Caller provided explicit parameter value takes highest priority
      if (bodyParams && bodyParams[idx] !== undefined && bodyParams[idx] !== null && String(bodyParams[idx]).trim() !== '') {
        value = String(bodyParams[idx]);
      }
      // 2. Fall back to variable mapping source (e.g. contact.name or custom attribute)
      if (!value && varMapping[varName] && varMapping[varName].source) {
        value = resolveVariableValue(varMapping[varName].source, contact);
      }
      // 3. Fall back to template example value
      if (!value && varMapping[varName] && varMapping[varName].example) {
        value = varMapping[varName].example;
      }
      resolvedBodyParams.push(value || '');
    });
    bodyParams = resolvedBodyParams;

    let resolvedHeaderParam = headerParam;
    if (template.header && template.header.type === 'TEXT') {
      const headerVars = getVariablesList(template.header.text);
      if (headerVars.length > 0) {
        const varName = headerVars[0];
        let value = '';
        if (headerParam && String(headerParam).trim() !== '') {
          value = String(headerParam);
        }
        if (!value && varMapping[varName] && varMapping[varName].source) {
          value = resolveVariableValue(varMapping[varName].source, contact);
        }
        if (!value && varMapping[varName] && varMapping[varName].example) {
          value = varMapping[varName].example;
        }
        resolvedHeaderParam = value || '';
      }
    }
    headerParam = resolvedHeaderParam;

    let components = [];
    let fileName = 'document.pdf';
    let localFileUrl = null;
    let localDiskFileName = null;
    let fileUrl = null;

    // 1. Header Parameter
    if (template.header && template.header.type !== 'NONE') {
      const hType = template.header.type;
      let headerComponent = { type: 'header', parameters: [] };

      if (hType === 'TEXT' && headerParam) {
        const paramObj = {
          type: 'text',
          text: headerParam
        };
        if (isNamed) {
          const headerVars = template.header.text.match(/\{\{([a-zA-Z0-9_]+)\}\}/);
          paramObj.parameter_name = headerVars ? headerVars[1].trim() : 'header_var';
        }
        headerComponent.parameters.push(paramObj);
        components.push(headerComponent);
      } else if (['IMAGE', 'VIDEO', 'DOCUMENT', 'AUDIO'].includes(hType)) {
        fileUrl = headerParam;
        localFileUrl = null;
        let mimeType = 'application/octet-stream';
        const ext = hType === 'IMAGE' ? 'png' : (hType === 'VIDEO' ? 'mp4' : (hType === 'AUDIO' ? 'mp3' : 'pdf'));

        if (hType === 'IMAGE') mimeType = 'image/png';
        else if (hType === 'VIDEO') mimeType = 'video/mp4';
        else if (hType === 'DOCUMENT') mimeType = 'application/pdf';
        else if (hType === 'AUDIO') mimeType = 'audio/mpeg';

        // Check if this remote URL was already processed & uploaded to Meta for this phoneNumberId
        let mediaId = null;
        let urlCacheKey = null;
        if (headerParam && (headerParam.startsWith('http://') || headerParam.startsWith('https://'))) {
          const urlHash = crypto.createHash('sha256').update(`${hType}:${headerParam}`).digest('hex');
          urlCacheKey = `crm:v1:meta_media_url:${setting.phoneNumberId}:${urlHash}`;
          const cachedMedia = await redisService.get(urlCacheKey);
          if (cachedMedia && cachedMedia.mediaId) {
            mediaId = cachedMedia.mediaId;
            localFileUrl = cachedMedia.localFileUrl || localFileUrl;
            fileName = headerFileName || cachedMedia.fileName || fileName;
            fileUrl = cachedMedia.fileUrl || headerParam;
          }
        }

        // Check if headerParam already points to a local upload stored on our server (/uploads/...)
        let isLocalUpload = false;
        if (!mediaId && headerParam && typeof headerParam === 'string') {
          const uploadMatch = headerParam.match(/\/uploads\/([^?#]+)/);
          if (uploadMatch) {
            localDiskFileName = decodeURIComponent(uploadMatch[1]);
            const diskPath = path.join(uploadsDir, localDiskFileName);
            if (fs.existsSync(diskPath)) {
              console.log(`[SEND TEMPLATE HELPER] Found persistent local upload file: ${diskPath}`);
              localFileUrl = `/uploads/${localDiskFileName}`;
              fileName = headerFileName || localDiskFileName;
              const publicBaseUrl = await getPublicBaseUrl(req);
              fileUrl = `${publicBaseUrl}${localFileUrl}`;
              isLocalUpload = true;
            }
          }
        }

        // A. If headerParam is a remote HTTP/HTTPS URL and not cached/local, download and save it
        if (!mediaId && !isLocalUpload && headerParam && (headerParam.startsWith('http://') || headerParam.startsWith('https://'))) {
          try {
            console.log(`[SEND TEMPLATE HELPER] Downloading remote header file from: ${headerParam}`);
            const downloadRes = await axios.get(headerParam, { responseType: 'arraybuffer', timeout: 15000 });

            if (!orderId && bodyParams && bodyParams[1]) {
              orderId = bodyParams[1];
            }

            const urlBaseName = decodeURIComponent(headerParam.split('/').pop().split('?')[0]) || '';
            const resolvedOriginalName = headerFileName || (urlBaseName.includes('.') ? urlBaseName : null) || `Document.${ext}`;

            const prefix = (hType || 'document').toLowerCase();
            const dedupResult = await saveDeduplicatedFileAsync(Buffer.from(downloadRes.data), resolvedOriginalName, prefix);
            localDiskFileName = dedupResult.cleanFilename;
            fileName = headerFileName || resolvedOriginalName || dedupResult.cleanFilename || `Document.${ext}`;
            localFileUrl = dedupResult.fileUrl;
            fileUrl = headerParam;
          } catch (dlErr) {
            console.error(`[SEND TEMPLATE HELPER] Failed to download remote header file:`, dlErr.message);
            fileUrl = headerParam; // Fallback to remote URL
          }
        }
        // B. If headerParam is a base64 data string, decode and save it
        else if (!mediaId && headerParam && headerParam.startsWith('data:')) {
          let base64Content = headerParam;
          const commaIdx = headerParam.indexOf(',');
          if (commaIdx !== -1) {
            base64Content = headerParam.substring(commaIdx + 1);
          }
          let buffer = Buffer.from(base64Content, 'base64');

          const prefix = (hType || 'document').toLowerCase();
          const dedupResult = await saveDeduplicatedFileAsync(buffer, ext, prefix);
          localDiskFileName = dedupResult.cleanFilename;
          fileName = dedupResult.originalFilename || `Document.${ext}`;
          localFileUrl = dedupResult.fileUrl;
          const publicBaseUrl = await getPublicBaseUrl(req);
          fileUrl = `${publicBaseUrl}${localFileUrl}`;
        }

        if (!mediaId && hType === 'VIDEO' && (localDiskFileName || fileName)) {
          const filePath = path.join(uploadsDir, localDiskFileName || fileName);
          try {
            await fs.promises.access(filePath, fs.constants.F_OK);
            await ensureH264Video(filePath);
          } catch (e) {
            // Ignore missing local video file
          }
        }

        // C. Upload file to Meta Media API (cached by content-addressed disk filename + phoneNumberId)
        if (!mediaId && localFileUrl && !fileName.toLowerCase().startsWith('document_')) {
          const diskKey = localDiskFileName || path.basename(localFileUrl);
          const diskMediaCacheKey = `crm:v1:meta_media:${setting.phoneNumberId}:${diskKey}`;
          const cachedId = await redisService.get(diskMediaCacheKey);
          if (cachedId) {
            mediaId = cachedId;
          } else {
            const filePath = path.join(uploadsDir, diskKey);
            if (fs.existsSync(filePath)) {
              try {
                console.log(`[SEND TEMPLATE HELPER] Uploading file to Meta Media API: ${filePath}`);
                const FormData = require('form-data');
                const metaUploadUrl = `https://graph.facebook.com/v25.0/${setting.phoneNumberId}/media`;
                const formData = new FormData();
                formData.append('messaging_product', 'whatsapp');
                formData.append('file', fs.createReadStream(filePath));
                formData.append('type', mimeType);

                const uploadRes = await axios.post(metaUploadUrl, formData, {
                  headers: {
                    Authorization: `Bearer ${setting.accessToken}`,
                    ...formData.getHeaders()
                  },
                  timeout: META_UPLOAD_TIMEOUT_MS
                });
                mediaId = uploadRes.data?.id;
                console.log(`[SEND TEMPLATE HELPER] Successfully uploaded to Meta Media API. ID: ${mediaId}`);
                if (mediaId) {
                  await redisService.set(diskMediaCacheKey, mediaId, META_MEDIA_CACHE_TTL_SEC).catch(() => {});
                }
              } catch (uploadErr) {
                const errMsg = uploadErr.response?.data?.error?.message || uploadErr.message;
                console.warn(`[SEND TEMPLATE HELPER] Failed to upload media to Meta API: ${errMsg}. Falling back to public link.`);
              }
            }
          }
        }

        if (urlCacheKey && mediaId) {
          await redisService.set(urlCacheKey, { mediaId, localFileUrl, fileName, fileUrl }, META_MEDIA_CACHE_TTL_SEC).catch(() => {});
        }

        // D. Append the header component parameters to Meta Payload
        if (fileUrl || mediaId) {
          const paramKey = hType.toLowerCase();
          const mediaObj = {};

          if (mediaId) {
            mediaObj.id = mediaId;
          } else {
            mediaObj.link = fileUrl;
          }

          if (hType === 'DOCUMENT') {
            mediaObj.filename = fileName;
          }

          const paramObj = {
            type: paramKey,
            [paramKey]: mediaObj
          };
          if (isNamed) {
            paramObj.parameter_name = 'header_media';
          }

          headerComponent.parameters.push(paramObj);
          components.push(headerComponent);
        }
      }
    }

    // 2. Body Parameters
    const bodyVarsMatches = template.body.match(/\{\{([a-zA-Z0-9_]+)\}\}/g) || [];
    const uniqueBodyVars = Array.from(new Set(bodyVarsMatches)).map(v => v.replace(/[\{\}]/g, '').trim());

    if (uniqueBodyVars.length > 0 && bodyParams && bodyParams.length > 0) {
      let bodyComponent = { type: 'body', parameters: [] };

      uniqueBodyVars.forEach((varName, idx) => {
        const val = bodyParams[idx] !== undefined && bodyParams[idx] !== null ? String(bodyParams[idx]) : '';
        const paramObj = {
          type: 'text',
          text: val
        };
        if (isNamed) {
          paramObj.parameter_name = varName;
        }
        bodyComponent.parameters.push(paramObj);
      });
      components.push(bodyComponent);
    }

    // 3. Button Parameters
    const buttonComponents = templateValidator.buildButtonComponents(template, bodyParams, uniqueBodyVars.length);
    components.push(...buttonComponents);

    // Extract language code safely
    let langCode = 'en_US';
    if (template.language) {
      if (typeof template.language === 'string') {
        langCode = template.language;
      } else if (typeof template.language === 'object' && template.language.code) {
        langCode = template.language.code;
      }
    }

    // Substitute body parameters locally for DB content display
    let finalContent = template.body;
    if (bodyParams && bodyParams.length > 0) {
      const bodyVarsList = getVariablesList(template.body);
      bodyVarsList.forEach((varName, idx) => {
        const val = bodyParams[idx] !== undefined ? bodyParams[idx] : '';
        finalContent = finalContent.replace(new RegExp(`\\{\\{${varName}\\}\\}`, 'g'), val);
      });
    }

    // Resolve full public URL for database storage
    let dbFileUrl = undefined;
    if (template.header && ['IMAGE', 'VIDEO', 'DOCUMENT'].includes(template.header.type)) {
      if (localFileUrl) {
        const publicBaseUrl = await getPublicBaseUrl(req);
        dbFileUrl = `${publicBaseUrl}${localFileUrl}`;
      } else {
        dbFileUrl = fileUrl || headerParam;
      }
    }

    let senderId = null;
    let senderName = null;

    if (req && req.userId) {
      senderId = req.userId;
      const senderUser = await User.findById(req.userId);
      if (senderUser) {
        senderName = senderUser.role === 'user' ? 'Owner' : senderUser.name;
      }
    } else if (authType === 'API_KEY' || req?.authType === 'API_KEY') {
      senderName = 'API';
    } else {
      senderName = 'Campaign';
    }

    // A. First, save outgoing message as PENDING to DB (before Meta send)
    const newMsg = new Message({
      userId,
      contactPhone: normalizedPhone,
      direction: 'OUTGOING',
      type: template.header && template.header.type !== 'NONE' ? template.header.type : 'TEXT',
      content: finalContent,
      fileUrl: dbFileUrl,
      fileName: template.header && template.header.type === 'DOCUMENT' ? fileName : undefined,
      status: 'PENDING',
      metaMessageId: null,
      createdAt: new Date(),
      senderType: authType === 'API_KEY' ? 'external' : 'user',
      source: authType === 'API_KEY' ? 'external_tool' : 'crm',
      senderId,
      senderName,
      templateName: template.name,
      footer: template.footer,
      header: template.header && template.header.type !== 'NONE' ? {
        type: template.header.type,
        text: template.header.type === 'TEXT' ? (headerParam || template.header.text) : undefined,
        url: dbFileUrl
      } : undefined,
      buttons: template.buttons && template.buttons.length > 0 ? template.buttons.map(b => ({
        type: b.type,
        text: b.text,
        phoneNumber: b.phoneNumber,
        url: b.url
      })) : []
    });

    await newMsg.save();

    // Reuse already-fetched contact (eliminates redundant duplicate Contact.findOne query)
    const userIdStr = userId.toString();
    cacheService.invalidateRecentMessages(userIdStr, normalizedPhone).catch(e => {});

    const contactObj = contact;
    const existingSummary = await cacheService.getChatSummary(userIdStr, normalizedPhone);
    const preservedUnread = existingSummary && typeof existingSummary.unreadCount === 'number'
      ? existingSummary.unreadCount
      : await cacheService.getUnreadCount(userIdStr, normalizedPhone);

    const chatSummary = {
      phone: normalizedPhone,
      _id: contactObj ? contactObj._id : undefined,
      name: contactObj ? contactObj.name : normalizedPhone,
      email: contactObj?.email || "",
      tags: contactObj?.tags || [],
      notes: contactObj?.notes || "",
      about: contactObj?.about || "Hey there! I am using WhatsApp.",
      lastActivity: new Date(),
      isSaved: !!contactObj,
      isStarred: contactObj ? contactObj.isStarred : false,
      needsAction: contactObj ? contactObj.needsAction : false,
      assignedAgentId: contactObj ? contactObj.assignedAgentId : null,
      customAttributes: contactObj && contactObj.customAttributes ? (contactObj.customAttributes instanceof Map ? Object.fromEntries(contactObj.customAttributes) : contactObj.customAttributes) : {},
      unreadCount: preservedUnread,
      lastMessage: {
        _id: newMsg._id,
        metaMessageId: newMsg.metaMessageId,
        content: newMsg.content,
        direction: newMsg.direction,
        createdAt: newMsg.createdAt,
        type: newMsg.type,
        status: newMsg.status
      }
    };

    const timestamp = new Date(newMsg.createdAt).getTime();
    await cacheService.updateChatSummary(userIdStr, normalizedPhone, chatSummary, timestamp).catch(e => {});

    // Emit socket alert for real-time inbox update (renders immediately on CRM)
    if (io) {
      io.to(`user_${userId}`).emit('new_message', newMsg);
    }

    // Update Contact activity time cleanly
    if (contactObj && contactObj._id) {
      await Contact.updateOne({ _id: contactObj._id }, { $set: { lastActivity: new Date() } });
    } else {
      await Contact.findOneAndUpdate({ userId, phone: normalizedPhone }, { lastActivity: new Date() });
    }

    // B. Now construct Meta Send Payload and hit Meta API
    const url = `https://graph.facebook.com/v25.0/${setting.phoneNumberId}/messages`;
    const payload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: normalizedPhone,
      type: 'template',
      template: {
        name: template.name,
        language: { code: langCode },
        components
      }
    };

    if (process.env.DEVELOPMENT === 'true' || process.env.development === 'true') {
      console.log(`[SEND TEMPLATE HELPER] Meta API Request:`, JSON.stringify(payload));
    }

    let response;
    let metaMsgId = null;

    try {
      response = await axios.post(url, payload, {
        headers: {
          Authorization: `Bearer ${setting.accessToken}`,
          'Content-Type': 'application/json'
        },
        timeout: META_SEND_TIMEOUT_MS
      });
      metaMsgId = response.data?.messages?.[0]?.id;
      
      // Update DB record to SENT
      newMsg.status = 'SENT';
      newMsg.metaMessageId = metaMsgId;
      await newMsg.save();

      // Update status in Redis chat summary
      chatSummary.lastMessage.status = 'SENT';
      chatSummary.lastMessage.metaMessageId = metaMsgId;
      chatSummary.lastMessage._id = newMsg._id;
      cacheService.updateChatSummary(userIdStr, normalizedPhone, chatSummary, timestamp).catch(e => {});

      // Emit status update to CRM UI
      if (io) {
        io.to(`user_${userId}`).emit('message_status_update', newMsg);
      }
    } catch (metaErr) {
      const errorMsg = metaErr.response?.data?.error?.message || metaErr.message;
      console.error(`[SEND TEMPLATE HELPER] Meta sending failed: ${errorMsg}`);
      
      const isDev = process.env.DEVELOPMENT === 'true' || process.env.development === 'true';
      const dbError = getDisplayError(errorMsg, 'Failed to send template message', isDev);

      // Update DB record to FAILED
      newMsg.status = 'FAILED';
      newMsg.errorMessage = dbError;
      await newMsg.save();

      // Update status in Redis chat summary
      chatSummary.lastMessage.status = 'FAILED';
      cacheService.updateChatSummary(userIdStr, normalizedPhone, chatSummary, timestamp).catch(e => {});

      if (io) {
        io.to(`user_${userId}`).emit('message_status_update', newMsg);
      }
      throw new Error(dbError);
    }

    return { message: newMsg, metaMessageId: metaMsgId };
  }
}

module.exports = new TemplateMessageService();
