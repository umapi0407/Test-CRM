const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const { Setting, WhatsAppCallingSetting, Call, CallEvent, Voicemail, Contact, User } = require('../models');
const callingService = require('../services/calling.service');
const { normalizePhone } = require('../utils/phoneNormalizer');
const logger = require('../utils/logger');
const { saveDeduplicatedFileAsync } = require('../utils/fileDeduplicator');
const { getPublicBaseUrl } = require('../utils/urlHelper');

const uploadsDir = path.join(__dirname, '..', 'uploads');

class CallingController {
  /**
   * GET /api/calling/settings
   * Retrieve calling settings for the user
   */
  async getSettings(req, res) {
    try {
      const userId = req.workspaceId || req.userId;
      let settings = await WhatsAppCallingSetting.findOne({ userId });

      if (!settings) {
        const setting = await Setting.findOne({ userId });
        if (!setting) {
          return res.status(404).json({ error: 'WhatsApp API credentials not configured' });
        }
        settings = new WhatsAppCallingSetting({
          userId,
          phoneNumberId: setting.phoneNumberId,
          wabaId: setting.businessAccountId
        });
        await settings.save();
      }

      res.json(settings);
    } catch (err) {
      logger.error(`[CALLING CONTROLLER ERROR] getSettings: ${err.message}`);
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * POST /api/calling/settings
   * Update calling settings locally and sync to Meta Graph API
   */
  async updateSettings(req, res) {
    try {
      const userId = req.workspaceId || req.userId;
      const setting = await Setting.findOne({ userId });
      if (!setting) {
        return res.status(404).json({ error: 'WhatsApp API credentials not configured' });
      }

      const { status, callIconVisibility, callbackPermissionStatus, callHours, voicemail, sip } = req.body;

      // Update Meta API first
      await callingService.updateMetaCallingSettings(setting, {
        status,
        callIconVisibility,
        callbackPermissionStatus,
        callHours,
        voicemail,
        sip
      });

      // Update local database
      let dbSettings = await WhatsAppCallingSetting.findOne({ userId });
      if (!dbSettings) {
        dbSettings = new WhatsAppCallingSetting({
          userId,
          phoneNumberId: setting.phoneNumberId,
          wabaId: setting.businessAccountId
        });
      }

      if (status !== undefined) dbSettings.status = status;
      if (callIconVisibility !== undefined) dbSettings.callIconVisibility = callIconVisibility;
      if (callbackPermissionStatus !== undefined) dbSettings.callbackPermissionStatus = callbackPermissionStatus;
      if (callHours !== undefined) dbSettings.callHours = callHours;
      if (voicemail !== undefined) dbSettings.voicemail = voicemail;
      if (sip !== undefined) dbSettings.sip = sip;

      dbSettings.lastSyncedAt = new Date();
      await dbSettings.save();

      res.json({ status: 'success', settings: dbSettings });
    } catch (err) {
      logger.error(`[CALLING CONTROLLER ERROR] updateSettings: ${err.message}`);
      res.status(400).json({ error: err.message });
    }
  }

  /**
   * POST /api/calling/sync
   * Synchronize calling settings with Meta Graph API
   */
  async syncSettings(req, res) {
    try {
      const userId = req.workspaceId || req.userId;
      const settings = await callingService.syncCallingSettings(userId);
      res.json({ status: 'success', settings });
    } catch (err) {
      logger.error(`[CALLING CONTROLLER ERROR] syncSettings: ${err.message}`);
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * POST /api/calling/voicemail-announcement
   * Upload voicemail announcement audio file
   */
  async uploadVoicemailAnnouncement(req, res) {
    try {
      const userId = req.workspaceId || req.userId;
      const setting = await Setting.findOne({ userId });
      if (!setting) {
        return res.status(404).json({ error: 'WhatsApp API credentials not configured' });
      }

      const multer = require('multer');
      const upload = multer({ dest: uploadsDir }).single('file');

      upload(req, res, async (err) => {
        if (err || !req.file) {
          return res.status(400).json({ error: err ? err.message : 'No audio file provided' });
        }

        try {
          const fileBuffer = await fs.promises.readFile(req.file.path);
          const dedup = await saveDeduplicatedFileAsync(fileBuffer, req.file.originalname, 'voicemail');
          await fs.promises.unlink(req.file.path).catch(() => {});

          const mediaId = await callingService.uploadVoicemailAnnouncement(
            dedup.filePath,
            req.file.mimetype || 'audio/ogg',
            setting
          );

          const publicBaseUrl = await getPublicBaseUrl(req);
          const announcementUrl = `${publicBaseUrl}${dedup.fileUrl}`;

          let dbSettings = await WhatsAppCallingSetting.findOne({ userId });
          if (!dbSettings) {
            dbSettings = new WhatsAppCallingSetting({
              userId,
              phoneNumberId: setting.phoneNumberId,
              wabaId: setting.businessAccountId
            });
          }

          dbSettings.voicemail.announcementMediaId = mediaId || '';
          dbSettings.voicemail.announcementMediaUrl = announcementUrl;
          await dbSettings.save();

          res.json({
            status: 'success',
            mediaId,
            announcementUrl
          });
        } catch (uploadErr) {
          logger.error(`[CALLING CONTROLLER ERROR] Voicemail upload failed: ${uploadErr.message}`);
          res.status(500).json({ error: uploadErr.message });
        }
      });
    } catch (err) {
      logger.error(`[CALLING CONTROLLER ERROR] ${err.message}`);
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * GET /api/calling/calls
   * Get paginated call history with filters
   */
  async getCalls(req, res) {
    try {
      const userId = req.workspaceId || req.userId;
      const { phone, status, direction, agentId, page = 1, limit = 20 } = req.query;

      const query = { userId };
      if (phone) query.contactPhone = normalizePhone(phone);
      if (status) query.status = status.toUpperCase();
      if (direction) query.direction = direction.toUpperCase();
      if (agentId) query.assignedAgentId = agentId;

      const skip = (parseInt(page) - 1) * parseInt(limit);
      const calls = await Call.find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(parseInt(limit))
        .populate('contactId', 'name phone email tags')
        .populate('assignedAgentId', 'name email');

      const total = await Call.countDocuments(query);

      res.json({
        calls,
        total,
        page: parseInt(page),
        totalPages: Math.ceil(total / parseInt(limit))
      });
    } catch (err) {
      logger.error(`[CALLING CONTROLLER ERROR] getCalls: ${err.message}`);
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * GET /api/calling/analytics
   * Get Call Analytics metrics
   */
  async getAnalytics(req, res) {
    try {
      const userId = req.workspaceId || req.userId;
      const { startDate, endDate } = req.query;

      const metrics = await callingService.getCallAnalytics(userId, startDate, endDate);
      res.json(metrics);
    } catch (err) {
      logger.error(`[CALLING CONTROLLER ERROR] getAnalytics: ${err.message}`);
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * POST /api/calling/permission/request
   * Send WhatsApp Call Permission Request (Interactive if 24h open, Template if closed)
   */
  async requestCallPermission(req, res) {
    try {
      const userId = req.workspaceId || req.userId;
      const { phone, customBodyText, templateName } = req.body;
      if (!phone) {
        return res.status(400).json({ error: 'Recipient phone number is required' });
      }

      const senderName = req.user?.name || (req.user?.role === 'user' ? 'Owner' : 'Agent');
      const io = req.app.get('io') || req.app.get('socketio');

      const result = await callingService.requestCallPermission({
        userId,
        phone,
        customBodyText,
        templateName,
        io,
        senderName
      });

      res.json({
        status: 'success',
        callPermission: result.callPermission || result.contact?.callPermission,
        message: result.messageDoc || result.message,
        ...result
      });
    } catch (err) {
      logger.error(`[CALLING CONTROLLER ERROR] requestCallPermission: ${err.message}`);
      res.status(400).json({ error: err.message });
    }
  }

  /**
   * GET /api/calling/permission/status
   * Get current Call Permission status and 24h customer service window status
   */
  async getCallPermissionStatus(req, res) {
    try {
      const userId = req.workspaceId || req.userId;
      const { phone } = req.query;
      if (!phone) {
        return res.status(400).json({ error: 'Phone query parameter is required' });
      }

      const normalized = normalizePhone(phone);
      let contact = await Contact.findOne({ userId, phone: normalized });

      // If not yet GRANTED, live-sync with Meta Graph API in case consumer already approved permanently
      if (contact && contact.callPermission?.status !== 'GRANTED') {
        const synced = await callingService.syncMetaCallPermission(
          userId,
          normalized,
          req.app.get('io') || req.app.get('socketio')
        );
        if (synced?.status === 'GRANTED') {
          contact.callPermission = synced;
        }
      }

      const windowInfo = await callingService.checkCustomerServiceWindow(userId, normalized);

      const permission = contact?.callPermission || {
        status: 'NOT_REQUESTED',
        requestMethod: null,
        requestedAt: null,
        respondedAt: null,
        errorDetails: null
      };

      res.json({
        status: 'success',
        phone: normalized,
        permission,
        customerServiceWindow: windowInfo
      });
    } catch (err) {
      logger.error(`[CALLING CONTROLLER ERROR] getCallPermissionStatus: ${err.message}`);
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * GET /api/calling/permission/window
   * Check whether 24-hour customer service window is open
   */
  async checkCustomerServiceWindow(req, res) {
    try {
      const userId = req.workspaceId || req.userId;
      const { phone } = req.query;
      if (!phone) {
        return res.status(400).json({ error: 'Phone query parameter is required' });
      }

      const normalized = normalizePhone(phone);
      const windowInfo = await callingService.checkCustomerServiceWindow(userId, normalized);

      res.json({
        status: 'success',
        phone: normalized,
        window: windowInfo
      });
    } catch (err) {
      logger.error(`[CALLING CONTROLLER ERROR] checkCustomerServiceWindow: ${err.message}`);
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * POST /api/calling/initiate
   * Initiate outbound business call on WhatsApp with server-side permission validation
   */
  async initiateCall(req, res) {
    try {
      const userId = req.workspaceId || req.userId;
      const { phone } = req.body;
      if (!phone) {
        return res.status(400).json({ error: 'Recipient phone number is required' });
      }

      const normalized = normalizePhone(phone);
      const setting = await Setting.findOne({ userId });
      if (!setting) {
        return res.status(404).json({ error: 'WhatsApp API credentials not configured' });
      }

      const contact = await Contact.findOne({ userId, phone: normalized });
      let permStatus = contact?.callPermission?.status || 'NOT_REQUESTED';

      // Live sync with Meta if not yet marked GRANTED in DB
      if (permStatus !== 'GRANTED') {
        const synced = await callingService.syncMetaCallPermission(
          userId,
          normalized,
          req.app.get('io') || req.app.get('socketio')
        );
        if (synced?.status === 'GRANTED') {
          permStatus = 'GRANTED';
        }
      }

      // Server-side call permission validation
      if (permStatus !== 'GRANTED') {
        const errorMsg = permStatus === 'REQUEST_SENT'
          ? 'Calling permission request is pending customer approval. You cannot initiate a call until the customer accepts.'
          : permStatus === 'DECLINED'
          ? 'Customer has declined WhatsApp calling permission. Please request permission again before calling.'
          : 'WhatsApp calling permission has not been requested yet. Please request call permission before calling.';

        return res.status(400).json({
          error: errorMsg,
          code: 'CALL_PERMISSION_REQUIRED',
          permissionStatus: permStatus
        });
      }

      const io = req.app.get('io') || req.app.get('socketio');
      const result = await callingService.initiateOutboundCall({
        userId,
        phone: normalized,
        assignedAgentId: req.agentId || null,
        sdpOffer: req.body.sdpOffer || null,
        io
      });

      res.json({
        success: true,
        status: 'success',
        call: result.call || result,
        callId: result.wacid || result.internalCallId || result.call?.wacid || result.call?.internalCallId,
        wacid: result.wacid || result.call?.wacid,
        sdpAnswer: result.sdpAnswer || null,
        message: 'Outbound call initiated on WhatsApp Cloud API'
      });
    } catch (err) {
      logger.error(`[CALLING CONTROLLER ERROR] initiateCall: ${err.message}`);
      if (err.code === 138006 || err.message.includes('138006')) {
        return res.status(400).json({
          error: 'Meta Error 138006: Customer has not accepted call permission or permission has expired. Please send a new Call Permission Request.',
          code: 138006,
          permissionStatus: 'DECLINED'
        });
      }
      res.status(400).json({ error: err.message, code: err.code || 'CALL_INITIATION_FAILED' });
    }
  }

  /**
   * POST /api/calling/action
   * Perform call actions (ACCEPT, REJECT, END)
   */
  async updateCallAction(req, res) {
    try {
      const userId = req.workspaceId || req.userId;
      const { callId, action } = req.body;
      if (!callId || !action) {
        return res.status(400).json({ error: 'callId and action are required' });
      }

      const dbCall = await Call.findOne({
        userId,
        $or: [{ internalCallId: callId }, { wacid: callId }]
      });

      if (!dbCall) {
        return res.status(404).json({ error: 'Call record not found' });
      }

      const upperAction = action.toUpperCase();

      // Trigger Meta Graph API Call Action endpoint to sync call state with customer's WhatsApp mobile app
      const setting = await Setting.findOne({ userId });
      if (setting && dbCall.wacid) {
        callingService.sendMetaCallAction(setting, dbCall.wacid, upperAction, req.body.sdpAnswer, dbCall.rawMetadata).catch(err => {
          logger.warn(`[CALLING CONTROLLER] Meta call action dispatch warning: ${err.message}`);
        });
      }

      if (upperAction === 'ACCEPT') {
        dbCall.status = 'ANSWERED';
        if (!dbCall.answeredAt) dbCall.answeredAt = new Date();
      } else if (upperAction === 'REJECT') {
        dbCall.status = 'REJECTED';
        dbCall.endedAt = new Date();
      } else if (upperAction === 'END') {
        dbCall.status = 'COMPLETED';
        dbCall.endedAt = new Date();
        if (dbCall.answeredAt) {
          dbCall.durationSeconds = Math.round((dbCall.endedAt.getTime() - dbCall.answeredAt.getTime()) / 1000);
        }
      }

      await dbCall.save();

      const callEventLog = new CallEvent({
        callId: dbCall.internalCallId,
        wacid: dbCall.wacid,
        eventType: upperAction,
        payload: { action: upperAction, userId: req.userId }
      });
      await callEventLog.save();

      if (['COMPLETED', 'REJECTED', 'MISSED'].includes(dbCall.status)) {
        try {
          const callLogPayload = JSON.stringify({
            type: 'call_log',
            status: dbCall.status,
            durationSeconds: dbCall.durationSeconds || 0,
            direction: dbCall.direction,
            wacid: dbCall.wacid
          });

          const msgMetaId = dbCall.wacid ? `call_msg_${dbCall.wacid}` : `call_msg_${dbCall.internalCallId}`;
          let callMsg = await Message.findOne({ userId, metaMessageId: msgMetaId });
          if (!callMsg) {
            callMsg = new Message({
              userId,
              contactPhone: dbCall.contactPhone,
              direction: dbCall.direction,
              type: 'CALL_LOG',
              content: callLogPayload,
              status: 'DELIVERED',
              metaMessageId: msgMetaId,
              source: 'whatsapp',
              createdAt: dbCall.startedAt || new Date()
            });
          } else {
            callMsg.content = callLogPayload;
            callMsg.status = 'DELIVERED';
          }
          await callMsg.save();

          const io = req.app.get('io') || req.app.get('socketio');
          await callingService.syncCallMessageAndChatSummary({
            userId,
            contactPhone: dbCall.contactPhone,
            messageDoc: callMsg,
            io
          });
        } catch (mErr) {
          logger.warn(`[CALLING CONTROLLER] Message log save error: ${mErr.message}`);
        }
      }

      const dbContact = await Contact.findOne({ userId, phone: dbCall.contactPhone });

      const io = req.app.get('io') || req.app.get('socketio');
      if (io) {
        io.to(`user_${userId}`).emit('call:status_changed', {
          call: dbCall,
          contact: dbContact
        });
      }

      res.json({
        status: 'success',
        call: dbCall,
        message: `Call status updated to ${dbCall.status}`
      });
    } catch (err) {
      logger.error(`[CALLING CONTROLLER ERROR] updateCallAction: ${err.message}`);
      res.status(500).json({ error: err.message });
    }
  }
}

module.exports = new CallingController();
