const crypto = require('crypto');
const axios = require('axios');
const fs = require('fs');
const FormData = require('form-data');
const { Setting, WhatsAppCallingSetting, Call, CallEvent, Voicemail, Contact, Message, Template } = require('../models');
const logger = require('../utils/logger');
const { normalizePhone } = require('../utils/phoneNormalizer');
const cacheService = require('./cache.service');

class CallingService {
  /**
   * Validate weekly operating hours schedules according to Meta API rules
   */
  validateOperatingHours(weeklyHours) {
    if (!Array.isArray(weeklyHours)) return;
    
    const validDays = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];
    const daySchedules = {};

    for (const item of weeklyHours) {
      if (!item.day || !validDays.includes(item.day.toUpperCase())) {
        throw new Error(`Invalid day in operating hours: ${item.day}`);
      }

      const open = item.openTime || '';
      const close = item.closeTime || '';

      if (!/^\d{4}$/.test(open) || !/^\d{4}$/.test(close)) {
        throw new Error(`Time format must be 4-digit 24h HHMM (e.g., '0900', '1800') for ${item.day}`);
      }

      const openMin = parseInt(open.slice(0, 2), 10) * 60 + parseInt(open.slice(2, 4), 10);
      const closeMin = parseInt(close.slice(0, 2), 10) * 60 + parseInt(close.slice(2, 4), 10);

      if (openMin >= closeMin) {
        throw new Error(`Open time (${open}) must be earlier than close time (${close}) for ${item.day}`);
      }

      const dayKey = item.day.toUpperCase();
      if (!daySchedules[dayKey]) {
        daySchedules[dayKey] = [];
      }

      // Check for overlapping intervals on same day
      for (const existing of daySchedules[dayKey]) {
        if (openMin < existing.closeMin && closeMin > existing.openMin) {
          throw new Error(`Overlapping operating hours schedule on ${item.day}`);
        }
      }

      daySchedules[dayKey].push({ openMin, closeMin });
    }
  }

  /**
   * Retrieve current calling settings directly from Meta Graph API
   */
  async getMetaCallingSettings(setting) {
    try {
      const url = `https://graph.facebook.com/v25.0/${setting.phoneNumberId}/settings`;
      logger.info(`[CALLING SERVICE] Fetching Meta settings for phone ID: ${setting.phoneNumberId}`);

      const response = await axios.get(url, {
        headers: {
          Authorization: `Bearer ${setting.accessToken}`
        }
      });

      return response.data;
    } catch (err) {
      const errMsg = err.response?.data?.error?.message || err.message;
      logger.error(`[CALLING SERVICE ERROR] Failed to fetch Meta calling settings: ${errMsg}`);
      throw new Error(`Meta API Settings Error: ${errMsg}`);
    }
  }

  /**
   * Update calling settings on Meta Graph API
   */
  async updateMetaCallingSettings(setting, callingData) {
    try {
      const url = `https://graph.facebook.com/v25.0/${setting.phoneNumberId}/settings`;

      const payload = {};

      if (callingData.status) {
        payload.calling = { status: callingData.status };
      }

      if (callingData.callIconVisibility) {
        payload.call_icon_visibility = callingData.callIconVisibility;
      }

      if (callingData.callbackPermissionStatus) {
        payload.callback_permission_status = callingData.callbackPermissionStatus;
      }

      if (callingData.callHours) {
        if (callingData.callHours.weeklyOperatingHours) {
          this.validateOperatingHours(callingData.callHours.weeklyOperatingHours);
        }

        const callHoursPayload = {
          timezone_id: callingData.callHours.timezoneId || 'UTC'
        };

        if (callingData.callHours.weeklyOperatingHours && callingData.callHours.weeklyOperatingHours.length > 0) {
          callHoursPayload.weekly_operating_hours = callingData.callHours.weeklyOperatingHours.map(h => ({
            day: h.day.toUpperCase(),
            open_time: h.openTime,
            close_time: h.closeTime
          }));
        }

        if (callingData.callHours.holidaySchedule && callingData.callHours.holidaySchedule.length > 0) {
          callHoursPayload.holiday_schedule = callingData.callHours.holidaySchedule.map(h => ({
            date: h.date,
            name: h.name || 'Holiday',
            is_closed: h.isClosed !== undefined ? h.isClosed : true
          }));
        }

        payload.call_hours = callHoursPayload;
      }

      if (callingData.voicemail) {
        payload.voicemail = {
          status: callingData.voicemail.enabled ? 'ENABLED' : 'DISABLED',
          trigger: callingData.voicemail.trigger || 'BOTH',
          timeout_seconds: callingData.voicemail.timeoutSeconds || 30
        };
        if (callingData.voicemail.announcementMediaId) {
          payload.voicemail.announcement_media_id = callingData.voicemail.announcementMediaId;
        }
      }

      if (callingData.sip && callingData.sip.enabled) {
        payload.sip = {
          status: 'ENABLED',
          server: callingData.sip.server,
          username: callingData.sip.username,
          port: callingData.sip.port || 5060
        };
      }

      logger.info(`[CALLING SERVICE] Updating Meta calling settings for phone ID ${setting.phoneNumberId}: ${JSON.stringify(payload)}`);

      const response = await axios.post(url, payload, {
        headers: {
          Authorization: `Bearer ${setting.accessToken}`,
          'Content-Type': 'application/json'
        }
      });

      logger.info(`[CALLING SERVICE] Meta settings updated successfully for phone ID ${setting.phoneNumberId}`);
      return response.data;
    } catch (err) {
      const errMsg = err.response?.data?.error?.message || err.message;
      logger.error(`[CALLING SERVICE ERROR] Failed to update Meta calling settings: ${errMsg}`);
      throw new Error(`Meta API Settings Update Error: ${errMsg}`);
    }
  }

  /**
   * Upload voicemail announcement audio file to Meta Media API
   */
  async uploadVoicemailAnnouncement(filePath, mimeType, setting) {
    try {
      const metaUrl = `https://graph.facebook.com/v25.0/${setting.phoneNumberId}/media`;
      const formData = new FormData();
      formData.append('messaging_product', 'whatsapp');
      formData.append('file', fs.createReadStream(filePath));
      formData.append('type', mimeType);

      logger.info(`[CALLING SERVICE] Uploading voicemail announcement file: ${filePath}`);

      const response = await axios.post(metaUrl, formData, {
        headers: {
          Authorization: `Bearer ${setting.accessToken}`,
          ...formData.getHeaders()
        }
      });

      const mediaId = response.data?.id || null;
      logger.info(`[CALLING SERVICE] Voicemail announcement upload success. Media ID: ${mediaId}`);
      return mediaId;
    } catch (err) {
      const errMsg = err.response?.data?.error?.message || err.message;
      logger.error(`[CALLING SERVICE ERROR] Voicemail upload failed: ${errMsg}`);
      throw new Error(`Voicemail Media Upload Error: ${errMsg}`);
    }
  }

  /**
   * Synchronize database calling settings with Meta Graph API
   */
  async syncCallingSettings(userId) {
    const setting = await Setting.findOne({ userId });
    if (!setting) {
      throw new Error('WhatsApp settings not configured for user');
    }

    let dbCallingSetting = await WhatsAppCallingSetting.findOne({ userId });
    if (!dbCallingSetting) {
      dbCallingSetting = new WhatsAppCallingSetting({
        userId,
        phoneNumberId: setting.phoneNumberId,
        wabaId: setting.businessAccountId
      });
    }

    try {
      const metaData = await this.getMetaCallingSettings(setting);
      
      if (metaData) {
        if (metaData.calling?.status) {
          dbCallingSetting.status = metaData.calling.status;
        }
        if (metaData.call_icon_visibility) {
          dbCallingSetting.callIconVisibility = metaData.call_icon_visibility;
        }
        if (metaData.callback_permission_status) {
          dbCallingSetting.callbackPermissionStatus = metaData.callback_permission_status;
        }
        if (metaData.call_hours) {
          dbCallingSetting.callHours = {
            enabled: true,
            timezoneId: metaData.call_hours.timezone_id || 'UTC',
            weeklyOperatingHours: (metaData.call_hours.weekly_operating_hours || []).map(h => ({
              day: h.day,
              openTime: h.open_time,
              closeTime: h.close_time
            })),
            holidaySchedule: (metaData.call_hours.holiday_schedule || []).map(h => ({
              date: h.date,
              name: h.name,
              isClosed: h.is_closed
            }))
          };
        }
        if (metaData.voicemail) {
          dbCallingSetting.voicemail = {
            enabled: metaData.voicemail.status === 'ENABLED',
            trigger: metaData.voicemail.trigger || 'BOTH',
            timeoutSeconds: metaData.voicemail.timeout_seconds || 30,
            announcementMediaId: metaData.voicemail.announcement_media_id || ''
          };
        }
        dbCallingSetting.lastSyncedAt = new Date();
        await dbCallingSetting.save();
      }
    } catch (syncErr) {
      logger.warn(`[CALLING SERVICE] Remote sync warning: ${syncErr.message}`);
    }

    return dbCallingSetting;
  }

  /**
   * Get Call Analytics metrics
   */
  async getCallAnalytics(userId, startDate, endDate) {
    const query = { userId };
    if (startDate || endDate) {
      query.createdAt = {};
      if (startDate) query.createdAt.$gte = new Date(startDate);
      if (endDate) query.createdAt.$lte = new Date(endDate);
    }

    const calls = await Call.find(query);

    const total = calls.length;
    const incoming = calls.filter(c => c.direction === 'INCOMING').length;
    const outgoing = calls.filter(c => c.direction === 'OUTGOING').length;
    const answered = calls.filter(c => c.status === 'ANSWERED' || c.status === 'COMPLETED').length;
    const missed = calls.filter(c => c.status === 'MISSED').length;
    const rejected = calls.filter(c => c.status === 'REJECTED').length;
    const failed = calls.filter(c => c.status === 'FAILED').length;
    const voicemail = calls.filter(c => c.status === 'VOICEMAIL').length;

    const totalDuration = calls.reduce((acc, curr) => acc + (curr.durationSeconds || 0), 0);
    const avgDuration = total > 0 ? Math.round(totalDuration / total) : 0;
    const pickupRate = incoming > 0 ? Math.round((answered / incoming) * 100) : 0;

    return {
      total,
      incoming,
      outgoing,
      answered,
      missed,
      rejected,
      failed,
      voicemail,
      totalDurationSeconds: totalDuration,
      avgDurationSeconds: avgDuration,
      pickupRatePercent: pickupRate
    };
  }

  /**
   * Helper: Generate a WebRTC SDP Answer string from an incoming Meta SDP Offer string
   */
  generateSdpAnswerFromOffer(offerSdp) {
    if (!offerSdp || typeof offerSdp !== 'string') return null;
    try {
      const lines = offerSdp.split(/\r?\n/);
      let ufrag = 'meta_sdp_ufrag';
      let pwd = 'meta_sdp_pwd_123456789';
      let fingerprint = '';
      let mid = 'audio';
      
      for (const line of lines) {
        if (line.startsWith('a=ice-ufrag:')) ufrag = line.split(':')[1]?.trim() || ufrag;
        if (line.startsWith('a=ice-pwd:')) pwd = line.split(':')[1]?.trim() || pwd;
        if (line.startsWith('a=fingerprint:')) fingerprint = line.slice(14).trim();
        if (line.startsWith('a=mid:')) mid = line.split(':')[1]?.trim() || mid;
      }

      const answerLines = [
        'v=0',
        `o=- ${Date.now()} 2 IN IP4 127.0.0.1`,
        's=-',
        't=0 0',
        'a=group:BUNDLE audio',
        'a=msid-semantic: WMS c2c3bda6-7221-4698-b1db-72479029b4c8',
        'a=ice-lite',
        'm=audio 3480 UDP/TLS/RTP/SAVPF 111 126',
        'c=IN IP4 0.0.0.0',
        'a=rtcp:9 IN IP4 0.0.0.0',
        `a=ice-ufrag:${ufrag}`,
        `a=ice-pwd:${pwd}`
      ];

      if (fingerprint) {
        answerLines.push(`a=fingerprint:${fingerprint}`);
      }

      answerLines.push(
        'a=setup:active',
        `a=mid:${mid}`,
        'a=sendrecv',
        'a=rtcp-mux',
        'a=rtpmap:111 opus/48000/2',
        'a=rtpmap:126 telephone-event/8000',
        'a=ptime:20'
      );

      return answerLines.join('\r\n') + '\r\n';
    } catch (err) {
      logger.warn(`[CALLING SERVICE] SDP Answer generation error: ${err.message}`);
      return null;
    }
  }

  /**
   * Send Meta Graph API call response action (accept, reject, terminate)
   */
  async sendMetaCallAction(setting, wacid, action, sdpAnswer = null, rawMetadata = null) {
    if (!wacid || !setting.phoneNumberId || !setting.accessToken) {
      logger.warn('[CALLING SERVICE] Missing wacid or setting credentials to send Meta call action.');
      return null;
    }

    try {
      const url = `https://graph.facebook.com/v25.0/${setting.phoneNumberId}/calls`;
      const metaActionMap = {
        'ACCEPT': 'accept',
        'REJECT': 'reject',
        'END': 'terminate',
        'TERMINATE': 'terminate'
      };

      const metaAction = metaActionMap[action.toUpperCase()] || action.toLowerCase();

      const payload = {
        messaging_product: 'whatsapp',
        call_id: wacid,
        action: metaAction
      };

      if (metaAction === 'accept') {
        let finalSdpAnswer = sdpAnswer;
        if (!finalSdpAnswer && rawMetadata?.session?.sdp) {
          finalSdpAnswer = this.generateSdpAnswerFromOffer(rawMetadata.session.sdp);
        }

        if (finalSdpAnswer) {
          payload.session = {
            sdp_type: 'answer',
            sdp: finalSdpAnswer
          };
        }
      }

      logger.info(`[CALLING SERVICE] Dispatching Meta call action '${metaAction}' for WACID ${wacid} (Phone ID: ${setting.phoneNumberId}) with payload: ${JSON.stringify(payload)}`);

      const response = await axios.post(url, payload, {
        headers: {
          Authorization: `Bearer ${setting.accessToken}`,
          'Content-Type': 'application/json'
        }
      });

      logger.info(`[CALLING SERVICE] Meta call action '${metaAction}' response for WACID ${wacid}: ${JSON.stringify(response.data)}`);
      return response.data;
    } catch (err) {
      const errMsg = err.response?.data?.error?.message || err.message;
      logger.error(`[CALLING SERVICE ERROR] Meta call action '${action}' failed for WACID ${wacid}: ${errMsg}`);
      return { error: errMsg };
    }
  }

  /**
   * Determine whether the 24-hour customer service window is open
   * Meta Rule: Window opens on user-initiated (incoming) messages and stays open for 24 hours
   */
  async checkCustomerServiceWindow(userId, phone) {
    const normalizedPhone = normalizePhone(phone);
    const lastIncomingMessage = await Message.findOne({
      userId,
      contactPhone: normalizedPhone,
      direction: 'INCOMING',
      type: { $nin: ['CALL_LOG', 'CALL'] }
    }).sort({ createdAt: -1 });

    if (!lastIncomingMessage) {
      return {
        isOpen: false,
        status: 'CLOSED',
        lastIncomingAt: null,
        timeRemainingMs: 0,
        hoursRemaining: 0,
        recommendedMethod: 'TEMPLATE',
        reason: 'NO_INCOMING_MESSAGES'
      };
    }

    const lastIncomingAt = new Date(lastIncomingMessage.createdAt);
    const windowDurationMs = 24 * 60 * 60 * 1000;
    const elapsedMs = Date.now() - lastIncomingAt.getTime();
    const isOpen = elapsedMs >= 0 && elapsedMs <= windowDurationMs;
    const timeRemainingMs = Math.max(0, windowDurationMs - elapsedMs);
    const hoursRemaining = Math.round((timeRemainingMs / (1000 * 60 * 60)) * 10) / 10;

    return {
      isOpen,
      status: isOpen ? 'OPEN' : 'CLOSED',
      lastIncomingAt,
      timeRemainingMs,
      hoursRemaining,
      recommendedMethod: isOpen ? 'INTERACTIVE' : 'TEMPLATE',
      reason: isOpen ? 'WITHIN_24_HOURS' : 'WINDOW_EXPIRED'
    };
  }

  /**
   * Query Meta Graph API for active call permissions status for a given user
   * GET /{Version}/{Phone-Number-ID}/call_permissions?user_wa_id=<CUSTOMER_PHONE>
   */
  async checkMetaCallPermission(setting, phone) {
    const normalizedPhone = normalizePhone(phone);
    const graphVersion = process.env.META_GRAPH_VERSION || 'v25.0';
    const url = `https://graph.facebook.com/${graphVersion}/${setting.phoneNumberId}/call_permissions?user_wa_id=${normalizedPhone}`;

    try {
      const response = await axios.get(url, {
        headers: {
          Authorization: `Bearer ${setting.accessToken}`
        }
      });
      const statusData = response.data?.data?.[0]?.status || response.data?.status || null;
      return {
        success: true,
        status: statusData,
        raw: response.data
      };
    } catch (err) {
      const errMsg = err.response?.data?.error?.message || err.message;
      logger.warn(`[CALLING SERVICE] Check Meta call permission warning for ${phone}: ${errMsg}`);
      return {
        success: false,
        error: errMsg,
        status: null
      };
    }
  }

  /**
   * Sync active call permission status from Meta Graph API for a contact.
   * If Meta has an active/approved/granted permission, automatically mark contact as GRANTED.
   */
  async syncMetaCallPermission(userId, phone, io = null) {
    const normalizedPhone = normalizePhone(phone);
    const setting = await Setting.findOne({ userId });
    if (!setting) return null;

    const contact = await Contact.findOne({ userId, phone: normalizedPhone });
    if (!contact) return null;

    if (contact.callPermission?.status === 'GRANTED') {
      return contact.callPermission;
    }

    try {
      const metaCheck = await this.checkMetaCallPermission(setting, normalizedPhone);
      const dataArr = metaCheck.raw?.data;
      const statusVal = (Array.isArray(dataArr) && dataArr[0]?.status) || metaCheck.raw?.status;

      if (['APPROVED', 'GRANTED', 'ACTIVE'].includes(String(statusVal).toUpperCase())) {
        logger.info(`[CALLING SERVICE] Live sync: Consumer ${normalizedPhone} has Meta call permission (${statusVal}). Setting status to GRANTED.`);
        contact.callPermission = {
          status: 'GRANTED',
          requestMethod: contact.callPermission?.requestMethod || 'INTERACTIVE',
          phoneNumberId: setting.phoneNumberId,
          requestedAt: contact.callPermission?.requestedAt || new Date(),
          respondedAt: new Date(),
          messageId: contact.callPermission?.messageId || null,
          templateName: contact.callPermission?.templateName || null,
          errorDetails: null
        };
        await contact.save();

        if (io) {
          io.to(`user_${userId}`).emit('call_permission_updated', {
            contactPhone: normalizedPhone,
            contactId: contact._id,
            callPermission: contact.callPermission,
            isAccepted: true
          });
        }
        return contact.callPermission;
      }
    } catch (err) {
      logger.warn(`[CALLING SERVICE] syncMetaCallPermission warning for ${normalizedPhone}: ${err.message}`);
    }
    return contact.callPermission;
  }

  /**
   * Send free-form interactive Call Permission Request inside the open 24h window
   * POST /{Version}/{Phone-Number-ID}/messages
   */
  async sendInteractiveCallPermissionRequest(setting, phone, customText = null) {
    const normalizedPhone = normalizePhone(phone);
    const graphVersion = process.env.META_GRAPH_VERSION || 'v25.0';
    const url = `https://graph.facebook.com/${graphVersion}/${setting.phoneNumberId}/messages`;

    const bodyText = customText && customText.trim().length > 0
      ? customText.trim()
      : 'Would you like to receive calls from us on WhatsApp?';

    const payload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: normalizedPhone,
      type: 'interactive',
      interactive: {
        type: 'call_permission_request',
        body: {
          text: bodyText
        },
        action: {
          name: 'call_permission_request'
        }
      }
    };

    logger.info(`[CALLING SERVICE] Dispatching interactive call permission request to ${normalizedPhone}: ${JSON.stringify(payload)}`);

    try {
      const response = await axios.post(url, payload, {
        headers: {
          Authorization: `Bearer ${setting.accessToken}`,
          'Content-Type': 'application/json'
        }
      });

      return {
        messageId: response.data?.messages?.[0]?.id,
        wamid: response.data?.messages?.[0]?.id,
        bodyText,
        raw: response.data
      };
    } catch (err) {
      const metaErrMsg = err.response?.data?.error?.message || err.message;
      const metaCode = err.response?.data?.error?.code;
      const metaSubcode = err.response?.data?.error?.error_subcode;
      logger.error(`[CALLING SERVICE] sendInteractiveCallPermissionRequest failed (${metaCode}/${metaSubcode}): ${metaErrMsg}`);
      throw new Error(`Meta API error (${metaCode || 400}): ${metaErrMsg}`);
    }
  }

  /**
   * Send approved template Call Permission Request outside the 24h window
   * POST /{Version}/{Phone-Number-ID}/messages
   */
  async sendTemplateCallPermissionRequest(setting, phone, templateName = null, userId) {
    const normalizedPhone = normalizePhone(phone);
    const graphVersion = process.env.META_GRAPH_VERSION || 'v25.0';

    // Resolve template name from argument, calling settings, or search for approved template
    let targetTemplateName = templateName;
    if (!targetTemplateName) {
      const callingSetting = await WhatsAppCallingSetting.findOne({ userId });
      if (callingSetting && callingSetting.callPermissionTemplateName) {
        targetTemplateName = callingSetting.callPermissionTemplateName;
      }
    }

    let templateDoc = null;
    if (targetTemplateName) {
      templateDoc = await Template.findOne({
        userId,
        name: { $regex: new RegExp(`^${targetTemplateName}$`, 'i') }
      });
    } else {
      // Find an approved template that contains call_permission_request component
      const candidates = await Template.find({
        userId,
        category: { $in: ['MARKETING', 'UTILITY'] }
      });

      for (const cand of candidates) {
        const isApproved = (cand.metaStatus || cand.status) === 'APPROVED';
        if (!isApproved) continue;
        const comps = Array.isArray(cand.components) ? cand.components : [];
        const hasCallPermComp = comps.some(c => c.type === 'call_permission_request' || c.type === 'CALL_PERMISSION_REQUEST');
        if (hasCallPermComp || cand.subCategory === 'CALLING_PERMISSION_REQUEST' || cand.type === 'CALL_PERMISSION') {
          templateDoc = cand;
          break;
        }
      }
    }

    if (!templateDoc) {
      throw new Error(
        'Customer service 24-hour window is closed. To request call permission outside the 24-hour window, an approved WhatsApp template with the "call_permission_request" component is required. Please create a Calling Permissions template in Manage Templates.'
      );
    }

    const currentStatus = templateDoc.metaStatus || templateDoc.status;
    if (currentStatus !== 'APPROVED') {
      throw new Error(
        `Call permission template "${templateDoc.name}" is not approved (Current status: ${currentStatus}). Please wait for Meta approval or select an approved template.`
      );
    }

    // Verify component structure has call_permission_request or supported category
    const comps = Array.isArray(templateDoc.components) ? templateDoc.components : [];
    const hasCallPerm = comps.some(c => c.type === 'call_permission_request' || c.type === 'CALL_PERMISSION_REQUEST');
    if (!hasCallPerm && templateDoc.subCategory !== 'CALLING_PERMISSION_REQUEST' && templateDoc.type !== 'CALL_PERMISSION' && !templateName) {
      throw new Error(
        `Template "${templateDoc.name}" does not contain the required "call_permission_request" component. Ordinary message templates cannot be used for call permission requests.`
      );
    }

    const url = `https://graph.facebook.com/${graphVersion}/${setting.phoneNumberId}/messages`;
    const payload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: normalizedPhone,
      type: 'template',
      template: {
        name: templateDoc.name,
        language: {
          code: templateDoc.language || 'en_US'
        }
      }
    };

    // If template has variables in body, supply parameters
    const bodyVars = (templateDoc.body || '').match(/\{\{([a-zA-Z0-9_]+)\}\}/g) || [];
    if (bodyVars.length > 0) {
      const contactDoc = await Contact.findOne({ userId, phone: normalizedPhone });
      const contactName = contactDoc?.name && !contactDoc.name.startsWith('+') ? contactDoc.name : 'Customer';
      payload.template.components = [
        {
          type: 'body',
          parameters: bodyVars.map((_, i) => ({
            type: 'text',
            text: i === 0 ? contactName : (setting.businessName || 'our team')
          }))
        }
      ];
    }

    logger.info(`[CALLING SERVICE] Dispatching template call permission request (${templateDoc.name}) to ${normalizedPhone}`);

    const response = await axios.post(url, payload, {
      headers: {
        Authorization: `Bearer ${setting.accessToken}`,
        'Content-Type': 'application/json'
      }
    });

    return {
      messageId: response.data?.messages?.[0]?.id,
      wamid: response.data?.messages?.[0]?.id,
      templateName: templateDoc.name,
      templateId: templateDoc._id,
      raw: response.data
    };
  }

  /**
   * Main Call Permission Request handler:
   * Checks customer, setting, 24h window, prevents duplicates, dispatches request, and persists state
   */
  async requestCallPermission({ userId, phone, customBodyText, templateName, io = null, senderName = 'Agent' }) {
    if (!phone) {
      throw new Error('Recipient phone number is required');
    }
    const normalizedPhone = normalizePhone(phone);

    const setting = await Setting.findOne({ userId });
    if (!setting) {
      throw new Error('Meta WhatsApp API credentials not configured');
    }

    let contact = await Contact.findOne({ userId, phone: normalizedPhone });
    if (!contact) {
      contact = new Contact({
        userId,
        name: `+${normalizedPhone}`,
        phone: normalizedPhone,
        tags: ['New Lead'],
        lastActivity: new Date()
      });
      await contact.save();
    }

    // Duplicate check: If permission is already GRANTED
    if (contact.callPermission?.status === 'GRANTED') {
      return {
        status: 'ALREADY_GRANTED',
        permissionStatus: 'GRANTED',
        message: 'Calling permission is already granted for this contact.',
        contact
      };
    }

    // Proactively query Meta API call_permissions to check if consumer already has an approved permission
    try {
      const metaCheck = await this.checkMetaCallPermission(setting, normalizedPhone);
      const dataArr = metaCheck.raw?.data;
      const statusVal = (Array.isArray(dataArr) && dataArr[0]?.status) || metaCheck.raw?.status;

      if (['APPROVED', 'GRANTED', 'ACTIVE'].includes(String(statusVal).toUpperCase())) {
        logger.info(`[CALLING SERVICE] Consumer ${normalizedPhone} already has active Meta call permission (${statusVal}). Setting status to GRANTED.`);
        contact.callPermission = {
          status: 'GRANTED',
          requestMethod: contact.callPermission?.requestMethod || 'INTERACTIVE',
          phoneNumberId: setting.phoneNumberId,
          requestedAt: contact.callPermission?.requestedAt || new Date(),
          respondedAt: new Date(),
          messageId: null,
          templateName: null,
          errorDetails: null
        };
        await contact.save();

        if (io) {
          io.to(`user_${userId}`).emit('call_permission_updated', {
            contactPhone: normalizedPhone,
            contactId: contact._id,
            callPermission: contact.callPermission,
            isAccepted: true
          });
        }

        return {
          status: 'ALREADY_GRANTED',
          permissionStatus: 'GRANTED',
          message: 'Customer already has approved call permission with your business. You can call directly.',
          contact,
          callPermission: contact.callPermission,
          alreadyApproved: true
        };
      }
    } catch (checkErr) {
      logger.warn(`[CALLING SERVICE] Pre-check call_permissions skipped: ${checkErr.message}`);
    }

    // Rate-limit duplicate check: If a request was sent in the last 60 seconds
    if (contact.callPermission?.status === 'REQUEST_SENT' && contact.callPermission?.requestedAt) {
      const timeSinceLastRequest = Date.now() - new Date(contact.callPermission.requestedAt).getTime();
      if (timeSinceLastRequest < 60 * 1000) {
        throw new Error('A call permission request was just sent. Please wait before requesting again.');
      }
    }

    // Check 24-hour customer service window
    const windowInfo = await this.checkCustomerServiceWindow(userId, normalizedPhone);
    let requestResult;
    let methodUsed;

    try {
      if (windowInfo.isOpen) {
        methodUsed = 'INTERACTIVE';
        requestResult = await this.sendInteractiveCallPermissionRequest(setting, normalizedPhone, customBodyText);
      } else {
        methodUsed = 'TEMPLATE';
        requestResult = await this.sendTemplateCallPermissionRequest(setting, normalizedPhone, templateName, userId);
      }

      // Update Contact callPermission status
      contact.callPermission = {
        status: 'REQUEST_SENT',
        requestMethod: methodUsed,
        phoneNumberId: setting.phoneNumberId,
        requestedAt: new Date(),
        respondedAt: null,
        messageId: requestResult.messageId || null,
        templateName: requestResult.templateName || null,
        errorDetails: null
      };
      await contact.save();

      // Log in Message history for conversation visibility
      const permMsgContent = methodUsed === 'INTERACTIVE'
        ? (requestResult.bodyText || 'Would you like to receive calls from us on WhatsApp?')
        : `[Call Permission Request Template: ${requestResult.templateName}]`;

      const permMessage = new Message({
        userId,
        contactPhone: normalizedPhone,
        direction: 'OUTGOING',
        type: 'CALL_PERMISSION_REQUEST',
        content: permMsgContent,
        status: 'SENT',
        metaMessageId: requestResult.messageId || `cpr_${Date.now()}`,
        senderName: senderName || 'Agent',
        source: 'crm',
        createdAt: new Date()
      });
      await permMessage.save();

      await this.syncCallMessageAndChatSummary({
        userId,
        contactPhone: normalizedPhone,
        messageDoc: permMessage,
        io
      });

      if (io) {
        io.to(`user_${userId}`).emit('call_permission_updated', {
          contactPhone: normalizedPhone,
          contactId: contact._id,
          callPermission: contact.callPermission
        });
      }

      return {
        status: 'REQUEST_SENT',
        permissionStatus: 'REQUEST_SENT',
        callPermission: contact.callPermission,
        requestMethod: methodUsed,
        windowIsOpen: windowInfo.isOpen,
        messageId: requestResult.messageId,
        contact,
        messageDoc: permMessage,
        message: windowInfo.isOpen
          ? 'Interactive Call Permission Request sent successfully (Open 24h Window).'
          : `Call Permission Request template "${requestResult.templateName}" sent successfully (Closed Window).`
      };
    } catch (apiErr) {
      const errorData = apiErr.response?.data?.error || {};
      const errorCode = errorData.code;
      const errMsg = errorData.message || apiErr.message;
      const errorDetails = errorData.error_data?.details || '';

      // Meta Error 138017: "Unable to send call permission request as the business account can already call this consumer"
      // "A permanent permission has already been approved by this consumer."
      if (
        errorCode === 138017 ||
        (typeof errMsg === 'string' && (errMsg.includes('138017') || errMsg.includes('already call this consumer'))) ||
        (typeof errorDetails === 'string' && errorDetails.includes('already been approved'))
      ) {
        logger.info(`[CALLING SERVICE] Meta Error 138017 for ${normalizedPhone}: Permanent permission already approved. Setting status to GRANTED.`);
        contact.callPermission = {
          status: 'GRANTED',
          requestMethod: methodUsed || 'INTERACTIVE',
          phoneNumberId: setting.phoneNumberId,
          requestedAt: contact.callPermission?.requestedAt || new Date(),
          respondedAt: new Date(),
          messageId: null,
          templateName: templateName || null,
          errorDetails: null
        };
        await contact.save();

        if (io) {
          io.to(`user_${userId}`).emit('call_permission_updated', {
            contactPhone: normalizedPhone,
            contactId: contact._id,
            callPermission: contact.callPermission,
            isAccepted: true
          });
        }

        return {
          status: 'ALREADY_GRANTED',
          permissionStatus: 'GRANTED',
          requestMethod: methodUsed,
          callPermission: contact.callPermission,
          contact,
          message: 'Customer has already approved permanent WhatsApp call permission. You can call directly without requesting permission.',
          alreadyApproved: true
        };
      }

      logger.error(`[CALLING SERVICE] Call permission request failed for ${normalizedPhone}: ${errMsg}`);

      contact.callPermission = {
        status: 'FAILED',
        requestMethod: methodUsed || 'UNKNOWN',
        phoneNumberId: setting.phoneNumberId,
        requestedAt: new Date(),
        respondedAt: null,
        messageId: null,
        templateName: templateName || null,
        errorDetails: errMsg
      };
      await contact.save();

      if (io) {
        io.to(`user_${userId}`).emit('call_permission_updated', {
          contactPhone: normalizedPhone,
          contactId: contact._id,
          callPermission: contact.callPermission
        });
      }

      throw new Error(`Failed to send Call Permission Request: ${errMsg}`);
    }
  }

  /**
   * Process customer's reply from Webhook idempotently
   */
  async processCallPermissionReply({ userId, contactPhone, wamid, response, responseSource, timestamp = new Date(), io = null }) {
    const normalizedPhone = normalizePhone(contactPhone);
    const upperResp = (response || '').toLowerCase();
    const isAccepted = upperResp === 'accept' || upperResp === 'granted';
    const newStatus = isAccepted ? 'GRANTED' : 'DECLINED';

    logger.info(`[CALLING SERVICE] Processing Call Permission Reply for ${normalizedPhone}: ${response} -> ${newStatus}`);

    const contact = await Contact.findOne({ userId, phone: normalizedPhone });
    if (contact) {
      // Idempotency: If already has same response timestamp or status and matching wamid
      if (contact.callPermission?.status === newStatus && (contact.callPermission?.messageId === wamid || contact.callPermission?.respondedAt)) {
        logger.info(`[CALLING SERVICE] Duplicate call permission reply webhook ignored for ${normalizedPhone}`);
        return { success: true, status: newStatus, contact, callPermission: contact.callPermission, isDuplicate: true };
      }

      if (!contact.callPermission) {
        contact.callPermission = {};
      }
      contact.callPermission.status = newStatus;
      contact.callPermission.respondedAt = timestamp;
      contact.callPermission.messageId = wamid || contact.callPermission.messageId;
      contact.callPermission.errorDetails = null;
      await contact.save();

      // Log in Message history
      const replyContent = isAccepted
        ? 'Customer accepted WhatsApp Call Permission. Voice calls are now enabled.'
        : 'Customer declined WhatsApp Call Permission.';

      const replyMsg = new Message({
        userId,
        contactPhone: normalizedPhone,
        direction: 'INCOMING',
        type: 'CALL_PERMISSION_REPLY',
        content: replyContent,
        status: 'DELIVERED',
        metaMessageId: wamid || `cpr_reply_${Date.now()}`,
        source: 'whatsapp',
        createdAt: timestamp instanceof Date ? timestamp : new Date()
      });
      await replyMsg.save();

      await this.syncCallMessageAndChatSummary({
        userId,
        contactPhone: normalizedPhone,
        messageDoc: replyMsg,
        io
      });

      if (io) {
        io.to(`user_${userId}`).emit('call_permission_updated', {
          contactPhone: normalizedPhone,
          contactId: contact._id,
          callPermission: contact.callPermission,
          isAccepted
        });
      }

      return { success: true, status: newStatus, contact, callPermission: contact.callPermission };
    }
    return null;
  }

  /**
   * Helper: Sanitize / Format an SDP Offer string to strictly comply with Meta WhatsApp Cloud API
   * RFC 8866 / RFC 8842 / DTLS-SRTP requirements:
   * - Strict \r\n line terminators
   * - Uppercase SHA-256 fingerprint hex characters
   * - Strips unsupported hash algorithms (sha-384, sha-512)
   * - Ensures a=setup:actpass and a=mid:0 / BUNDLE 0
   * - Ensures required Opus audio attributes
   */
  sanitizeSdpOfferForMeta(sdp) {
    if (!sdp || typeof sdp !== 'string') return null;

    const rawLines = sdp.split(/\r?\n/).map(l => l.trim()).filter(l => l.length > 0);
    const cleaned = [];
    let hasFingerprint = false;
    let hasSetup = false;
    let hasRtcpMux = false;
    let hasBundle = false;
    let hasTrickle = false;

    for (let line of rawLines) {
      if (line.startsWith('a=group:BUNDLE')) {
        hasBundle = true;
        cleaned.push('a=group:BUNDLE 0');
        continue;
      }

      if (line.startsWith('a=mid:')) {
        cleaned.push('a=mid:0');
        continue;
      }

      if (line.startsWith('a=fingerprint:')) {
        // e.g. a=fingerprint:sha-256 3d:97:... or a=fingerprint:SHA-256 3D:97:...
        const parts = line.slice(14).trim().split(/\s+/);
        const algo = parts[0]?.toUpperCase();
        if (algo === 'SHA-256') {
          const hex = (parts[1] || '').toUpperCase();
          if (hex) {
            hasFingerprint = true;
            cleaned.push(`a=fingerprint:SHA-256 ${hex}`);
          }
        }
        // Skip sha-384, sha-512 or other hashes to avoid Meta 138008 validation error
        continue;
      }

      if (line.startsWith('a=setup:')) {
        hasSetup = true;
        cleaned.push('a=setup:actpass');
        continue;
      }

      if (line === 'a=rtcp-mux') {
        hasRtcpMux = true;
        cleaned.push(line);
        continue;
      }

      if (line === 'a=ice-options:trickle') {
        hasTrickle = true;
        cleaned.push(line);
        continue;
      }

      // If media line specifies audio port, ensure it uses standard WebRTC profile
      if (line.startsWith('m=audio ')) {
        const parts = line.split(/\s+/);
        const port = parts[1] || '9';
        cleaned.push(`m=audio ${port} UDP/TLS/RTP/SAVPF 111 126`);
        continue;
      }

      cleaned.push(line);
    }

    // Fallback if fingerprint is missing: generate SHA-256 fingerprint
    if (!hasFingerprint) {
      const randomBytes = crypto.randomBytes(32);
      const fp = Array.from(randomBytes)
        .map(b => b.toString(16).padStart(2, '0').toUpperCase())
        .join(':');
      cleaned.push(`a=fingerprint:SHA-256 ${fp}`);
    }

    if (!hasSetup) {
      cleaned.push('a=setup:actpass');
    }

    if (!hasRtcpMux) {
      cleaned.push('a=rtcp-mux');
    }

    if (!hasTrickle) {
      cleaned.push('a=ice-options:trickle');
    }

    return cleaned.join('\r\n') + '\r\n';
  }

  /**
   * Generate an RFC 8866 WebRTC Opus audio SDP offer for outbound calling
   * Strictly formatted for Meta Cloud API Calling requirements.
   */
  generateOutboundSdpOffer() {
    const timestamp = Date.now();
    const randomBytes = crypto.randomBytes(32);
    const fingerprintHex = Array.from(randomBytes)
      .map(b => b.toString(16).padStart(2, '0').toUpperCase())
      .join(':');

    const ufrag = 'ufrag_' + crypto.randomBytes(6).toString('hex');
    const pwd = 'pwd_' + crypto.randomBytes(12).toString('hex');

    const lines = [
      'v=0',
      `o=- ${timestamp} 2 IN IP4 127.0.0.1`,
      's=-',
      't=0 0',
      'a=group:BUNDLE 0',
      'a=extmap-allow-mixed',
      `a=msid-semantic: WMS crm_${crypto.randomBytes(8).toString('hex')}`,
      'm=audio 9 UDP/TLS/RTP/SAVPF 111 126',
      'c=IN IP4 0.0.0.0',
      'a=rtcp:9 IN IP4 0.0.0.0',
      `a=ice-ufrag:${ufrag}`,
      `a=ice-pwd:${pwd}`,
      'a=ice-options:trickle',
      `a=fingerprint:SHA-256 ${fingerprintHex}`,
      'a=setup:actpass',
      'a=mid:0',
      'a=sendrecv',
      'a=rtcp-mux',
      'a=rtpmap:111 opus/48000/2',
      'a=fmtp:111 minptime=10;useinbandfec=1',
      'a=rtpmap:126 telephone-event/8000',
      'a=ptime:20',
      ''
    ];

    return lines.join('\r\n');
  }

  /**
   * Business-initiated call setup with permission validation and Error 138006 handling
   */
  async initiateOutboundCall({ userId, phone, assignedAgentId = null, sdpOffer = null, io = null }) {
    if (!phone) {
      throw new Error('Recipient phone number is required');
    }
    const normalizedPhone = normalizePhone(phone);

    const setting = await Setting.findOne({ userId });
    if (!setting) {
      throw new Error('WhatsApp API credentials not configured');
    }

    const contact = await Contact.findOne({ userId, phone: normalizedPhone });
    let permStatus = contact?.callPermission?.status || 'NOT_REQUESTED';

    // If not marked GRANTED in DB, check Meta Graph API in case consumer already approved permanently
    if (permStatus !== 'GRANTED') {
      const synced = await this.syncMetaCallPermission(userId, normalizedPhone, io);
      if (synced?.status === 'GRANTED') {
        permStatus = 'GRANTED';
      }
    }

    // Server-side permission validation
    if (permStatus !== 'GRANTED') {
      const err = new Error(
        permStatus === 'REQUEST_SENT'
          ? 'Calling permission request is pending customer approval. You cannot initiate a call until the customer accepts.'
          : permStatus === 'DECLINED'
          ? 'Customer has declined WhatsApp calling permission. Please request permission again before calling.'
          : 'WhatsApp calling permission has not been requested yet. Please request permission before calling.'
      );
      err.code = 'CALL_PERMISSION_REQUIRED';
      err.permissionStatus = permStatus;
      throw err;
    }

    const graphVersion = process.env.META_GRAPH_VERSION || 'v25.0';
    const internalCallId = `call_${crypto.randomBytes(12).toString('hex')}`;

    // Prepare WebRTC SDP offer: sanitize client offer or generate compliant offer
    let offerSdp = null;
    if (sdpOffer && typeof sdpOffer === 'string' && sdpOffer.includes('m=audio')) {
      offerSdp = this.sanitizeSdpOfferForMeta(sdpOffer);
    }
    if (!offerSdp) {
      offerSdp = this.generateOutboundSdpOffer();
    }

    const callPayload = {
      messaging_product: 'whatsapp',
      to: normalizedPhone,
      action: 'connect',
      session: {
        sdp_type: 'offer',
        sdp: offerSdp
      }
    };

    let wacid = null;
    let sdpAnswer = null;
    try {
      const url = `https://graph.facebook.com/${graphVersion}/${setting.phoneNumberId}/calls`;
      logger.info(`[CALLING SERVICE] Initiating outbound WhatsApp call to ${normalizedPhone}`);

      const metaRes = await axios.post(url, callPayload, {
        headers: {
          Authorization: `Bearer ${setting.accessToken}`,
          'Content-Type': 'application/json'
        }
      });

      wacid = metaRes.data?.calls?.[0]?.id || metaRes.data?.call_id || metaRes.data?.id || null;
      sdpAnswer = metaRes.data?.session?.sdp || metaRes.data?.calls?.[0]?.session?.sdp || null;
      logger.info(`[CALLING SERVICE] Outbound call initiated successfully. WACID: ${wacid}`);
    } catch (metaErr) {
      const errorData = metaErr.response?.data?.error || {};
      const errorCode = errorData.code;
      const errorMsg = errorData.message || metaErr.message;

      // Handle Meta Error 138006: "No approved call permission found"
      if (errorCode === 138006 || (typeof errorMsg === 'string' && errorMsg.includes('138006'))) {
        logger.warn(`[CALLING SERVICE] Meta error 138006 for ${normalizedPhone}: No approved call permission found.`);
        if (contact) {
          contact.callPermission.status = 'DECLINED';
          contact.callPermission.errorDetails = 'Meta error 138006: No approved call permission found or permission has expired.';
          await contact.save();

          if (io) {
            io.to(`user_${userId}`).emit('call_permission_updated', {
              contactPhone: normalizedPhone,
              contactId: contact._id,
              callPermission: contact.callPermission
            });
          }
        }
        const permErr = new Error('Meta Error 138006: Customer has not accepted call permission or permission has expired. Please send a new Call Permission Request.');
        permErr.code = 138006;
        throw permErr;
      }

      logger.error(`[CALLING SERVICE ERROR] Meta outbound call failed: ${errorMsg}`);
      throw new Error(`Meta Calling API Error: ${errorMsg}`);
    }

    const newCall = new Call({
      internalCallId,
      wacid,
      userId,
      phoneNumberId: setting.phoneNumberId,
      contactPhone: normalizedPhone,
      contactId: contact ? contact._id : null,
      assignedAgentId,
      direction: 'OUTGOING',
      status: 'INITIATED',
      sdpOffer: offerSdp,
      sdpAnswer: sdpAnswer,
      startedAt: new Date()
    });
    await newCall.save();

    // Create initial Outgoing Call message immediately so user sees outgoing call in conversation stream
    try {
      const callLogPayload = JSON.stringify({
        type: 'call_log',
        status: 'CALLING',
        durationSeconds: 0,
        direction: 'OUTGOING',
        wacid: wacid || internalCallId
      });

      const callMsg = new Message({
        userId,
        contactPhone: normalizedPhone,
        direction: 'OUTGOING',
        type: 'CALL_LOG',
        content: callLogPayload,
        status: 'SENT',
        metaMessageId: `call_msg_${wacid || internalCallId}`,
        source: 'whatsapp',
        createdAt: new Date()
      });
      await callMsg.save();

      await this.syncCallMessageAndChatSummary({
        userId,
        contactPhone: normalizedPhone,
        messageDoc: callMsg,
        io
      });
    } catch (msgErr) {
      logger.warn(`[CALLING SERVICE] Initial call message creation warning: ${msgErr.message}`);
    }

    if (io) {
      io.to(`user_${userId}`).emit('call:status_changed', {
        call: newCall,
        contact
      });
    }

    return {
      call: newCall,
      wacid,
      internalCallId,
      sdpAnswer
    };
  }

  /**
   * Centralized helper to synchronize call/permission messages with MongoDB Contact,
   * Redis Chat Summary & Sorted Set, and real-time Socket.IO events.
   */
  async syncCallMessageAndChatSummary({ userId, contactPhone, messageDoc, io = null }) {
    if (!userId || !contactPhone || !messageDoc) return;
    try {
      const normalizedPhone = normalizePhone(contactPhone);
      const userIdStr = userId.toString();
      const msgTimestamp = messageDoc.createdAt ? new Date(messageDoc.createdAt) : new Date();

      // Find the true latest message for this contact to avoid overwriting newer messages
      const latestMsg = await Message.findOne({ userId, contactPhone: normalizedPhone }).sort({ createdAt: -1 });
      const trueLastMsg = (latestMsg && latestMsg.createdAt && new Date(latestMsg.createdAt).getTime() > msgTimestamp.getTime())
        ? latestMsg
        : messageDoc;
      const trueTimestamp = trueLastMsg.createdAt ? new Date(trueLastMsg.createdAt) : msgTimestamp;

      // 1. Update Contact lastActivity in MongoDB
      const contact = await Contact.findOne({ userId, phone: normalizedPhone });
      if (contact) {
        if (!contact.lastActivity || trueTimestamp.getTime() >= new Date(contact.lastActivity).getTime()) {
          contact.lastActivity = trueTimestamp;
          await contact.save();
        }
      }

      // 2. Prepare Chat Summary payload for Redis
      const chatSummary = {
        phone: normalizedPhone,
        _id: contact ? contact._id : undefined,
        name: contact ? contact.name : normalizedPhone,
        email: contact?.email || '',
        tags: contact?.tags || [],
        notes: contact?.notes || '',
        about: contact?.about || 'Hey there! I am using WhatsApp.',
        lastActivity: trueTimestamp,
        isSaved: !!contact,
        isStarred: contact ? contact.isStarred : false,
        needsAction: contact ? contact.needsAction : false,
        assignedAgentId: contact ? contact.assignedAgentId : null,
        customAttributes: contact && contact.customAttributes ? (contact.customAttributes instanceof Map ? Object.fromEntries(contact.customAttributes) : contact.customAttributes) : {},
        unreadCount: 0,
        lastMessage: {
          content: trueLastMsg.content,
          direction: trueLastMsg.direction,
          createdAt: trueTimestamp,
          type: trueLastMsg.type,
          status: trueLastMsg.status
        }
      };

      // 3. Atomically update Redis sorted set ranking & hash summary
      await cacheService.updateChatSummary(userIdStr, normalizedPhone, chatSummary, trueTimestamp.getTime()).catch(() => {});
      await cacheService.pushRecentMessage(userIdStr, normalizedPhone, messageDoc).catch(() => {});

      // 4. Emit un-nested Message directly to Socket.IO for 0-latency live chat update
      if (io) {
        io.to(`user_${userId}`).emit('new_message', messageDoc);
        io.to(`user_${userId}`).emit('message_update', messageDoc);
      }
    } catch (err) {
      logger.warn(`[CALLING SERVICE] syncCallMessageAndChatSummary warning: ${err.message}`);
    }
  }
}

module.exports = new CallingService();
