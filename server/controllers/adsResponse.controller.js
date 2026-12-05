const mongoose = require('mongoose');
const { AdsResponse, Contact, Message, User } = require('../models');
const adsResponseService = require('../services/adsResponse.service');
const cacheService = require('../services/cache.service');
const logger = require('../utils/logger');
const { normalizePhone } = require('../utils/phoneNormalizer');

class AdsResponseController {
  /**
   * Get paginated Ads Responses list with filters
   * GET /api/ads-responses
   */
  async getAdsResponses(req, res) {
    try {
      const userId = req.user._id;
      const {
        status,
        search,
        adId,
        assignedTo,
        startDate,
        endDate,
        page = 1,
        limit = 20
      } = req.query;

      const filter = { userId };

      // Status filter
      if (status && status !== 'all') {
        if (status === 'unread') {
          filter.$or = [{ unreadCount: { $gt: 0 } }, { responseStatus: 'unread' }];
        } else {
          filter.responseStatus = status;
        }
      }

      // Ad ID filter
      if (adId && adId !== 'all') {
        filter.adId = adId;
      }

      // Assigned team member filter
      if (assignedTo !== undefined && assignedTo !== '') {
        if (assignedTo === 'unassigned' || assignedTo === 'null') {
          filter.assignedTo = null;
        } else if (mongoose.Types.ObjectId.isValid(assignedTo)) {
          filter.assignedTo = assignedTo;
        }
      } else if (req.role === 'agent' && req.agentId) {
        // If agent has restricted contact view permissions
        if (req.agentPermissions && req.agentPermissions.contacts === false) {
          filter.assignedTo = req.agentId;
        }
      }

      // Date range filter
      if (startDate || endDate) {
        filter.createdAt = {};
        if (startDate) {
          filter.createdAt.$gte = new Date(startDate);
        }
        if (endDate) {
          const end = new Date(endDate);
          end.setHours(23, 59, 59, 999);
          filter.createdAt.$lte = end;
        }
      }

      // Search by contact name, phone, last message, or ad headline
      if (search && search.trim()) {
        const searchRegex = new RegExp(search.trim(), 'i');
        const matchingContacts = await Contact.find({
          userId,
          $or: [
            { name: searchRegex },
            { phone: searchRegex }
          ]
        }).select('_id');

        const contactIds = matchingContacts.map(c => c._id);

        filter.$and = filter.$and || [];
        filter.$and.push({
          $or: [
            { contactPhone: searchRegex },
            { lastMessageText: searchRegex },
            { adHeadline: searchRegex },
            { adBody: searchRegex },
            { contactId: { $in: contactIds } }
          ]
        });
      }

      const parsedPage = Math.max(1, parseInt(page));
      const parsedLimit = Math.max(1, parseInt(limit));
      const skip = (parsedPage - 1) * parsedLimit;

      const [totalCount, responses] = await Promise.all([
        AdsResponse.countDocuments(filter),
        AdsResponse.find(filter)
          .populate('contactId', 'name phone email tags about isStarred needsAction lastActivity')
          .populate('assignedTo', 'name email role')
          .sort({ lastMessageAt: -1, createdAt: -1 })
          .skip(skip)
          .limit(parsedLimit)
      ]);

      return res.json({
        success: true,
        data: {
          responses,
          pagination: {
            total: totalCount,
            page: parsedPage,
            limit: parsedLimit,
            pages: Math.ceil(totalCount / parsedLimit) || 1
          }
        }
      });
    } catch (err) {
      logger.error('[ADS RESPONSE GET ERROR]', err);
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  /**
   * Get aggregate statistics for Ads Responses dashboard
   * GET /api/ads-responses/stats
   */
  async getStats(req, res) {
    try {
      const userId = req.user._id;
      const stats = await adsResponseService.calculateStats(userId);
      return res.json({ success: true, data: stats });
    } catch (err) {
      logger.error('[ADS RESPONSE STATS ERROR]', err);
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  /**
   * Get single Ads Response details
   * GET /api/ads-responses/:id
   */
  async getAdsResponseById(req, res) {
    try {
      const userId = req.user._id;
      const { id } = req.params;

      if (!mongoose.Types.ObjectId.isValid(id)) {
        return res.status(400).json({ success: false, error: 'Invalid Ads Response ID' });
      }

      const response = await AdsResponse.findOne({ _id: id, userId })
        .populate('contactId', 'name phone email tags about isStarred needsAction lastActivity customAttributes')
        .populate('assignedTo', 'name email role phone');

      if (!response) {
        return res.status(404).json({ success: false, error: 'Ads Response record not found' });
      }

      return res.json({ success: true, data: response });
    } catch (err) {
      logger.error('[ADS RESPONSE GET BY ID ERROR]', err);
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  /**
   * Get conversation history and customer service window status
   * GET /api/ads-responses/:id/conversation
   */
  async getConversation(req, res) {
    try {
      const userId = req.user._id;
      const { id } = req.params;

      if (!mongoose.Types.ObjectId.isValid(id)) {
        return res.status(400).json({ success: false, error: 'Invalid Ads Response ID' });
      }

      const adResponse = await AdsResponse.findOne({ _id: id, userId })
        .populate('contactId', 'name phone email tags about isStarred needsAction lastActivity')
        .populate('assignedTo', 'name email role');

      if (!adResponse) {
        return res.status(404).json({ success: false, error: 'Ads Response record not found' });
      }

      const normalizedPhone = normalizePhone(adResponse.contactPhone);

      // Fetch complete WhatsApp message history from existing Message collection
      const messages = await Message.find({
        userId,
        contactPhone: normalizedPhone
      }).sort({ createdAt: 1 });

      // Determine 24-hour WhatsApp customer service window
      const incomingMessages = messages.filter(m => m.direction === 'INCOMING');
      let isWindowOpen = false;
      let windowExpiresAt = null;
      let secondsRemaining = 0;

      if (incomingMessages.length > 0) {
        const latestIncoming = incomingMessages[incomingMessages.length - 1];
        const lastIncomingTime = new Date(latestIncoming.createdAt).getTime();
        const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;
        const expiryTime = lastIncomingTime + TWENTY_FOUR_HOURS_MS;
        const now = Date.now();

        if (now < expiryTime) {
          isWindowOpen = true;
          windowExpiresAt = new Date(expiryTime);
          secondsRemaining = Math.max(0, Math.floor((expiryTime - now) / 1000));
        }
      }

      return res.json({
        success: true,
        data: {
          adResponse,
          contact: adResponse.contactId,
          messages,
          serviceWindow: {
            isWindowOpen,
            windowExpiresAt,
            secondsRemaining
          }
        }
      });
    } catch (err) {
      logger.error('[ADS RESPONSE CONVERSATION ERROR]', err);
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  /**
   * Update lead/response status
   * PATCH /api/ads-responses/:id/status
   */
  async updateStatus(req, res) {
    try {
      const userId = req.user._id;
      const { id } = req.params;
      const { status } = req.body;

      const allowedStatuses = ['new', 'unread', 'replied', 'pending', 'interested', 'qualified', 'converted', 'lost'];
      if (!allowedStatuses.includes(status)) {
        return res.status(400).json({
          success: false,
          error: `Invalid status. Must be one of: ${allowedStatuses.join(', ')}`
        });
      }

      const adResponse = await AdsResponse.findOne({ _id: id, userId });
      if (!adResponse) {
        return res.status(404).json({ success: false, error: 'Ads Response record not found' });
      }

      const previousStatus = adResponse.responseStatus;
      adResponse.responseStatus = status;
      await adResponse.save();

      const populated = await AdsResponse.findById(adResponse._id)
        .populate('contactId', 'name phone email tags about isStarred needsAction lastActivity')
        .populate('assignedTo', 'name email role');

      const io = req.app.get('io') || req.app.get('socketio');
      if (io) {
        io.to(`user_${userId}`).emit('ad_response_updated', populated);
      }

      // Trigger automation hooks
      adsResponseService.triggerAutomationHook({
        triggerType: status === 'converted' ? 'LEAD_CONVERTED' : 'LEAD_STATUS_CHANGED',
        userId,
        adResponse,
        io
      }).catch(e => console.warn('[AUTOMATION WARNING]', e.message));

      logger.info(`[ADS RESPONSE] Status updated for ${adResponse.contactPhone}: ${previousStatus} -> ${status}`);
      return res.json({ success: true, data: populated });
    } catch (err) {
      logger.error('[ADS RESPONSE UPDATE STATUS ERROR]', err);
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  /**
   * Assign Ads Response to a team member
   * PATCH /api/ads-responses/:id/assign
   */
  async assignResponse(req, res) {
    try {
      const userId = req.user._id;
      const { id } = req.params;
      const { assignedTo } = req.body;

      const adResponse = await AdsResponse.findOne({ _id: id, userId });
      if (!adResponse) {
        return res.status(404).json({ success: false, error: 'Ads Response record not found' });
      }

      let assigneeUser = null;
      if (assignedTo) {
        if (!mongoose.Types.ObjectId.isValid(assignedTo)) {
          return res.status(400).json({ success: false, error: 'Invalid user ID' });
        }

        // Verify assigned team member belongs to this tenant/workspace
        assigneeUser = await User.findOne({
          _id: assignedTo,
          $or: [
            { _id: userId },
            { workspaceId: userId }
          ],
          isDeleted: { $ne: true }
        });

        if (!assigneeUser) {
          return res.status(403).json({
            success: false,
            error: 'Assigned user does not belong to your team or workspace'
          });
        }
      }

      adResponse.assignedTo = assignedTo ? assigneeUser._id : null;
      await adResponse.save();

      // Also sync Contact assignedAgentId
      if (adResponse.contactId) {
        await Contact.updateOne(
          { _id: adResponse.contactId, userId },
          { $set: { assignedAgentId: adResponse.assignedTo } }
        );
      }

      const populated = await AdsResponse.findById(adResponse._id)
        .populate('contactId', 'name phone email tags about isStarred needsAction lastActivity')
        .populate('assignedTo', 'name email role');

      const io = req.app.get('io') || req.app.get('socketio');
      if (io) {
        io.to(`user_${userId}`).emit('ad_response_updated', populated);
      }

      // Trigger automation hook
      if (assigneeUser) {
        adsResponseService.triggerAutomationHook({
          triggerType: 'NEW_AD_LEAD_ASSIGNED',
          userId,
          adResponse,
          io
        }).catch(e => console.warn('[AUTOMATION WARNING]', e.message));
      }

      logger.info(`[ADS RESPONSE] Assigned ${adResponse.contactPhone} to ${assigneeUser ? assigneeUser.email : 'Unassigned'}`);
      return res.json({ success: true, data: populated });
    } catch (err) {
      logger.error('[ADS RESPONSE ASSIGN ERROR]', err);
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  /**
   * Mark all unread messages and the ad response as read
   * POST /api/ads-responses/:id/mark-read
   */
  async markAsRead(req, res) {
    try {
      const userId = req.user._id;
      const { id } = req.params;

      const adResponse = await AdsResponse.findOne({ _id: id, userId });
      if (!adResponse) {
        return res.status(404).json({ success: false, error: 'Ads Response record not found' });
      }

      adResponse.unreadCount = 0;
      if (adResponse.responseStatus === 'unread') {
        adResponse.responseStatus = 'pending';
      }
      await adResponse.save();

      const normalizedPhone = normalizePhone(adResponse.contactPhone);
      await Message.updateMany(
        {
          userId,
          contactPhone: normalizedPhone,
          direction: 'INCOMING',
          status: 'DELIVERED'
        },
        { $set: { status: 'READ' } }
      );

      const userIdStr = userId.toString();
      await cacheService.resetUnreadCount(userIdStr, normalizedPhone);

      const populated = await AdsResponse.findById(adResponse._id)
        .populate('contactId', 'name phone email tags about isStarred needsAction lastActivity')
        .populate('assignedTo', 'name email role');

      const io = req.app.get('io') || req.app.get('socketio');
      if (io) {
        io.to(`user_${userId}`).emit('ad_response_updated', populated);
        io.to(`user_${userId}`).emit('messages_read', { phone: normalizedPhone });
      }

      return res.json({ success: true, data: populated });
    } catch (err) {
      logger.error('[ADS RESPONSE MARK READ ERROR]', err);
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  /**
   * Get distinct ads for filter dropdown
   * GET /api/ads-responses/ads
   */
  async getDistinctAds(req, res) {
    try {
      const userId = req.user._id;
      const ads = await AdsResponse.aggregate([
        { $match: { userId: new mongoose.Types.ObjectId(userId), adId: { $ne: null } } },
        {
          $group: {
            _id: '$adId',
            adId: { $first: '$adId' },
            headline: { $first: '$adHeadline' },
            campaignName: { $first: '$campaignName' },
            count: { $sum: 1 }
          }
        },
        { $sort: { count: -1 } }
      ]);

      return res.json({ success: true, data: ads });
    } catch (err) {
      logger.error('[ADS RESPONSE DISTINCT ADS ERROR]', err);
      return res.status(500).json({ success: false, error: err.message });
    }
  }
}

module.exports = new AdsResponseController();

