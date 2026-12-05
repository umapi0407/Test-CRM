const path = require('path');
const fs = require('fs');
const { WhatsAppGroup, Message, Setting, User, Contact } = require('../models');
const metaGroupService = require('../services/metaGroup.service');
const { saveDeduplicatedFile } = require('../utils/fileDeduplicator');
const { getPublicBaseUrl } = require('../utils/urlHelper');
const logger = require('../utils/logger');
const { toObjectId } = require('../utils/mongoHelper');

class GroupController {
  /**
   * Helper to fetch WhatsApp Setting for the authenticated user/workspace
   */
  async _getSetting(userId) {
    const setting = await Setting.findOne({ userId });
    if (!setting || !setting.phoneNumberId || !setting.accessToken) {
      throw new Error('Meta WhatsApp configuration is missing or incomplete for this account.');
    }
    return setting;
  }

  /**
   * Create a new group
   * POST /api/groups
   */
  async createGroup(req, res) {
    try {
      const { subject, description, joinApprovalMode } = req.body;

      if (!subject || !subject.trim()) {
        return res.status(400).json({ error: 'Group subject is required.' });
      }

      if (subject.trim().length > 100) {
        return res.status(400).json({ error: 'Group subject cannot exceed 100 characters.' });
      }

      if (description && description.trim().length > 512) {
        return res.status(400).json({ error: 'Group description cannot exceed 512 characters.' });
      }

      const validMode = joinApprovalMode === 'open' ? 'open' : 'approval_required';
      const setting = await this._getSetting(req.user._id);

      // Call Meta Groups API
      const metaRes = await metaGroupService.createGroup(setting, {
        subject: subject.trim(),
        description: description ? description.trim() : '',
        joinApprovalMode: validMode
      });

      const groupId = metaRes.id;
      if (!groupId) {
        throw new Error('Meta did not return a valid group ID.');
      }

      // Proactively fetch the newly generated invite link
      let inviteLink = '';
      try {
        const linkRes = await metaGroupService.getInviteLink(setting, groupId);
        inviteLink = linkRes?.invite_link || '';
      } catch (linkErr) {
        logger.warn(`[GROUP CONTROLLER] Initial invite link retrieval deferred: ${linkErr.message}`);
      }

      // Save group to DB
      const newGroup = new WhatsAppGroup({
        userId: req.user._id,
        phoneNumberId: setting.phoneNumberId,
        groupId,
        subject: subject.trim(),
        description: description ? description.trim() : '',
        joinApprovalMode: validMode,
        inviteLink,
        status: 'ACTIVE',
        isSuspended: false,
        totalParticipantCount: 0,
        creationTimestamp: new Date(),
        lastActivity: new Date(),
        lastSyncedAt: new Date()
      });

      await newGroup.save();

      const io = req.app.get('io') || req.app.get('socketio');
      if (io) {
        io.to(`user_${req.user._id}`).emit('group_created', newGroup);
      }

      logger.info(`[GROUP CONTROLLER] Group successfully created and stored in DB: ${groupId}`);
      return res.status(201).json({ success: true, group: newGroup });
    } catch (err) {
      logger.error(`[GROUP CONTROLLER] Create group failed: ${err.message}`);
      return res.status(500).json({ error: err.message || 'Failed to create group.' });
    }
  }

  /**
   * List active groups with cursor-based pagination
   * GET /api/groups
   */
  async getGroups(req, res) {
    try {
      const page = parseInt(req.query.page) || 1;
      const limit = parseInt(req.query.limit) || 20;
      const search = (req.query.search || '').trim();
      const statusFilter = req.query.status || 'ACTIVE';

      const query = {
        userId: req.user._id,
        status: statusFilter === 'ALL' ? { $ne: 'DELETED' } : statusFilter
      };

      if (search) {
        query.$or = [
          { subject: { $regex: search, $options: 'i' } },
          { description: { $regex: search, $options: 'i' } },
          { groupId: { $regex: search, $options: 'i' } }
        ];
      }

      const [totalCount, groups] = await Promise.all([
        WhatsAppGroup.countDocuments(query),
        WhatsAppGroup.find(query)
          .sort({ lastActivity: -1, createdAt: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean()
      ]);

      // Batch last message and unread count across all returned groups in 2 aggregate queries (vs 2N queries)
      const groupIds = groups.map((g) => g.groupId).filter(Boolean);
      const lastMsgMap = new Map();
      const unreadMap = new Map();

      if (groupIds.length > 0) {
        const userObjId = toObjectId(req.user._id);
        const [lastMsgs, unreadCounts] = await Promise.all([
          Message.aggregate([
            { $match: { userId: userObjId, groupId: { $in: groupIds } } },
            { $sort: { createdAt: -1 } },
            { $group: { _id: '$groupId', lastMessage: { $first: '$$ROOT' } } }
          ]),
          Message.aggregate([
            {
              $match: {
                userId: userObjId,
                groupId: { $in: groupIds },
                direction: 'INCOMING',
                status: { $in: ['SENT', 'DELIVERED'] }
              }
            },
            { $group: { _id: '$groupId', count: { $sum: 1 } } }
          ])
        ]);

        for (const row of lastMsgs) {
          lastMsgMap.set(row._id, row.lastMessage);
        }
        for (const row of unreadCounts) {
          unreadMap.set(row._id, row.count);
        }
      }

      const enrichedGroups = groups.map((grp) => ({
        ...grp,
        lastMessage: lastMsgMap.get(grp.groupId) || null,
        unreadCount: unreadMap.get(grp.groupId) || 0
      }));

      return res.json({
        success: true,
        groups: enrichedGroups,
        pagination: {
          totalCount,
          page,
          limit,
          totalPages: Math.ceil(totalCount / limit)
        }
      });
    } catch (err) {
      logger.error(`[GROUP CONTROLLER] Get groups failed: ${err.message}`);
      return res.status(500).json({ error: err.message || 'Failed to retrieve groups.' });
    }
  }

  /**
   * Get single group details
   * GET /api/groups/:groupId
   */
  async getGroupById(req, res) {
    try {
      const { groupId } = req.params;
      const sync = req.query.sync === 'true';

      let group = await WhatsAppGroup.findOne({
        userId: req.user._id,
        groupId
      });

      if (!group) {
        return res.status(404).json({ error: 'Group not found.' });
      }

      // If requested or older than 1 hour, refresh metadata from Meta API
      if (sync) {
        try {
          const setting = await this._getSetting(req.user._id);
          const metaDetails = await metaGroupService.getGroupDetails(setting, groupId);
          if (metaDetails) {
            if (metaDetails.subject) group.subject = metaDetails.subject;
            if (metaDetails.description !== undefined) group.description = metaDetails.description;
            if (metaDetails.total_participant_count !== undefined) {
              group.totalParticipantCount = metaDetails.total_participant_count;
            }
            if (metaDetails.suspended !== undefined) {
              group.isSuspended = Boolean(metaDetails.suspended);
              if (group.isSuspended) group.status = 'SUSPENDED';
            }
            if (Array.isArray(metaDetails.participants)) {
              group.participants = metaDetails.participants.map(p => ({
                userId: p.user_id || p.id || p.phone,
                phone: p.phone || p.user_id,
                name: p.name || '',
                role: p.role || 'member',
                joinedAt: p.joined_at ? new Date(p.joined_at * 1000) : new Date()
              }));
            }
            group.lastSyncedAt = new Date();
            await group.save();
          }
        } catch (syncErr) {
          logger.warn(`[GROUP CONTROLLER] Live Meta sync failed, using cached data: ${syncErr.message}`);
        }
      }

      const lastMsg = await Message.findOne({
        userId: req.user._id,
        groupId: group.groupId
      }).sort({ createdAt: -1 });

      const grpObj = group.toObject();
      grpObj.lastMessage = lastMsg;

      return res.json({ success: true, group: grpObj });
    } catch (err) {
      logger.error(`[GROUP CONTROLLER] Get group failed: ${err.message}`);
      return res.status(500).json({ error: err.message || 'Failed to fetch group details.' });
    }
  }

  /**
   * Get Group Invite Link
   * GET /api/groups/:groupId/invite-link
   */
  async getInviteLink(req, res) {
    try {
      const { groupId } = req.params;
      const group = await WhatsAppGroup.findOne({ userId: req.user._id, groupId });
      if (!group) {
        return res.status(404).json({ error: 'Group not found.' });
      }

      if (group.inviteLink && req.query.refresh !== 'true') {
        return res.json({ success: true, inviteLink: group.inviteLink });
      }

      const setting = await this._getSetting(req.user._id);
      const linkRes = await metaGroupService.getInviteLink(setting, groupId);
      const inviteLink = linkRes?.invite_link;

      if (inviteLink) {
        group.inviteLink = inviteLink;
        await group.save();
      }

      return res.json({ success: true, inviteLink });
    } catch (err) {
      logger.error(`[GROUP CONTROLLER] Get invite link failed: ${err.message}`);
      return res.status(500).json({ error: err.message || 'Failed to retrieve invite link.' });
    }
  }

  /**
   * Reset / Cycle Group Invite Link
   * POST /api/groups/:groupId/invite-link/reset
   */
  async resetInviteLink(req, res) {
    try {
      const { groupId } = req.params;
      const group = await WhatsAppGroup.findOne({ userId: req.user._id, groupId });
      if (!group) {
        return res.status(404).json({ error: 'Group not found.' });
      }

      const setting = await this._getSetting(req.user._id);
      const resetRes = await metaGroupService.resetInviteLink(setting, groupId);
      const newInviteLink = resetRes?.invite_link;

      if (newInviteLink) {
        group.inviteLink = newInviteLink;
        await group.save();
      }

      const io = req.app.get('io') || req.app.get('socketio');
      if (io) {
        io.to(`user_${req.user._id}`).emit('group_updated', group);
      }

      logger.info(`[GROUP CONTROLLER] Reset invite link for group ${groupId}: ${newInviteLink}`);
      return res.json({ success: true, inviteLink: newInviteLink });
    } catch (err) {
      logger.error(`[GROUP CONTROLLER] Reset invite link failed: ${err.message}`);
      return res.status(500).json({ error: err.message || 'Failed to reset invite link.' });
    }
  }

  /**
   * Get pending join requests
   * GET /api/groups/:groupId/join-requests
   */
  async getJoinRequests(req, res) {
    try {
      const { groupId } = req.params;
      const group = await WhatsAppGroup.findOne({ userId: req.user._id, groupId });
      if (!group) {
        return res.status(404).json({ error: 'Group not found.' });
      }

      const setting = await this._getSetting(req.user._id);
      let requests = [];

      try {
        const metaRes = await metaGroupService.getJoinRequests(setting, groupId);
        if (metaRes && Array.isArray(metaRes.data)) {
          requests = metaRes.data.map(reqItem => ({
            userId: reqItem.user_id || reqItem.id || reqItem.phone,
            phone: reqItem.phone || reqItem.user_id,
            name: reqItem.user_name || reqItem.name || '',
            requestedAt: reqItem.timestamp ? new Date(reqItem.timestamp * 1000) : new Date(),
            status: 'PENDING'
          }));

          group.joinRequests = requests;
          await group.save();
        }
      } catch (metaErr) {
        logger.warn(`[GROUP CONTROLLER] Fetch join requests from Meta failed, falling back to local: ${metaErr.message}`);
        requests = (group.joinRequests || []).filter(r => r.status === 'PENDING');
      }

      return res.json({ success: true, joinRequests: requests });
    } catch (err) {
      logger.error(`[GROUP CONTROLLER] Get join requests failed: ${err.message}`);
      return res.status(500).json({ error: err.message || 'Failed to get join requests.' });
    }
  }

  /**
   * Approve single or multiple join requests
   * POST /api/groups/:groupId/join-requests/approve
   */
  async approveJoinRequests(req, res) {
    try {
      const { groupId } = req.params;
      const { userIds } = req.body;

      if (!userIds || (Array.isArray(userIds) && userIds.length === 0)) {
        return res.status(400).json({ error: 'At least one userId is required.' });
      }

      const users = Array.isArray(userIds) ? userIds : [userIds];
      const group = await WhatsAppGroup.findOne({ userId: req.user._id, groupId });
      if (!group) {
        return res.status(404).json({ error: 'Group not found.' });
      }

      const setting = await this._getSetting(req.user._id);
      const approved = [];
      const failed = [];

      for (const u of users) {
        try {
          await metaGroupService.approveJoinRequests(setting, groupId, [u]);
          approved.push(u);

          // Update local join requests
          const foundReq = group.joinRequests.find(r => r.userId === u);
          if (foundReq) {
            foundReq.status = 'APPROVED';
          }
          // Add to participants if not present
          const exists = group.participants.some(p => p.userId === u);
          if (!exists) {
            group.participants.push({
              userId: u,
              phone: u,
              name: foundReq?.name || '',
              role: 'member',
              joinedAt: new Date()
            });
            group.totalParticipantCount = (group.totalParticipantCount || 0) + 1;
          }
        } catch (err) {
          failed.push({ userId: u, error: err.message });
        }
      }

      group.lastActivity = new Date();
      await group.save();

      const io = req.app.get('io') || req.app.get('socketio');
      if (io) {
        io.to(`user_${req.user._id}`).emit('group_request_updated', {
          groupId,
          action: 'APPROVED',
          approved,
          failed
        });
        io.to(`user_${req.user._id}`).emit('group_updated', group);
      }

      return res.json({
        success: failed.length === 0,
        approved,
        failed,
        message: `Approved ${approved.length} request(s). ${failed.length} failed.`
      });
    } catch (err) {
      logger.error(`[GROUP CONTROLLER] Approve join requests error: ${err.message}`);
      return res.status(500).json({ error: err.message || 'Failed to approve join requests.' });
    }
  }

  /**
   * Reject single or multiple join requests
   * POST /api/groups/:groupId/join-requests/reject
   */
  async rejectJoinRequests(req, res) {
    try {
      const { groupId } = req.params;
      const { userIds } = req.body;

      if (!userIds || (Array.isArray(userIds) && userIds.length === 0)) {
        return res.status(400).json({ error: 'At least one userId is required.' });
      }

      const users = Array.isArray(userIds) ? userIds : [userIds];
      const group = await WhatsAppGroup.findOne({ userId: req.user._id, groupId });
      if (!group) {
        return res.status(404).json({ error: 'Group not found.' });
      }

      const setting = await this._getSetting(req.user._id);
      const rejected = [];
      const failed = [];

      for (const u of users) {
        try {
          await metaGroupService.rejectJoinRequests(setting, groupId, [u]);
          rejected.push(u);

          const foundReq = group.joinRequests.find(r => r.userId === u);
          if (foundReq) {
            foundReq.status = 'REJECTED';
          }
        } catch (err) {
          failed.push({ userId: u, error: err.message });
        }
      }

      await group.save();

      const io = req.app.get('io') || req.app.get('socketio');
      if (io) {
        io.to(`user_${req.user._id}`).emit('group_request_updated', {
          groupId,
          action: 'REJECTED',
          rejected,
          failed
        });
        io.to(`user_${req.user._id}`).emit('group_updated', group);
      }

      return res.json({
        success: failed.length === 0,
        rejected,
        failed,
        message: `Rejected ${rejected.length} request(s). ${failed.length} failed.`
      });
    } catch (err) {
      logger.error(`[GROUP CONTROLLER] Reject join requests error: ${err.message}`);
      return res.status(500).json({ error: err.message || 'Failed to reject join requests.' });
    }
  }

  /**
   * Remove participant(s) from group.
   * Enforces Meta's limit of 8 participants per request.
   * DELETE /api/groups/:groupId/participants
   */
  async removeParticipants(req, res) {
    try {
      const { groupId } = req.params;
      const { participantIds } = req.body;

      if (!participantIds || (Array.isArray(participantIds) && participantIds.length === 0)) {
        return res.status(400).json({ error: 'At least one participantId is required.' });
      }

      const pList = Array.isArray(participantIds) ? participantIds : [participantIds];
      const group = await WhatsAppGroup.findOne({ userId: req.user._id, groupId });
      if (!group) {
        return res.status(404).json({ error: 'Group not found.' });
      }

      const setting = await this._getSetting(req.user._id);
      const result = await metaGroupService.removeParticipants(setting, groupId, pList);

      // Remove successful deletions from local participants array
      if (result.removed && result.removed.length > 0) {
        const removedSet = new Set(result.removed.map(r => r.toString()));
        group.participants = group.participants.filter(p => !removedSet.has(p.userId) && !removedSet.has(p.phone));
        group.totalParticipantCount = Math.max(0, (group.totalParticipantCount || 0) - result.removed.length);
        group.lastActivity = new Date();
        await group.save();
      }

      const io = req.app.get('io') || req.app.get('socketio');
      if (io) {
        io.to(`user_${req.user._id}`).emit('group_updated', group);
      }

      return res.json({
        success: result.success,
        removed: result.removed,
        failed: result.failed,
        message: `Removed ${result.removed.length} participant(s). ${result.failed.length} failed.`
      });
    } catch (err) {
      logger.error(`[GROUP CONTROLLER] Remove participants error: ${err.message}`);
      return res.status(500).json({ error: err.message || 'Failed to remove participants.' });
    }
  }

  /**
   * Update group settings: Subject, Description, and/or Profile Picture
   * POST /api/groups/:groupId/settings
   */
  async updateSettings(req, res) {
    try {
      const { groupId } = req.params;
      const { subject, description } = req.body;
      const file = req.file;

      const group = await WhatsAppGroup.findOne({ userId: req.user._id, groupId });
      if (!group) {
        return res.status(404).json({ error: 'Group not found.' });
      }

      if (subject && subject.trim().length > 100) {
        return res.status(400).json({ error: 'Group subject cannot exceed 100 characters.' });
      }

      if (description && description.trim().length > 512) {
        return res.status(400).json({ error: 'Group description cannot exceed 512 characters.' });
      }

      let fileBuffer = null;
      let fileName = null;
      let mimeType = null;
      let localPhotoUrl = null;

      if (file) {
        // Validate MIME type: must be JPEG
        const allowedMimes = ['image/jpeg', 'image/jpg'];
        if (!allowedMimes.includes(file.mimetype.toLowerCase())) {
          return res.status(400).json({ error: 'Profile picture must be a JPEG image (.jpg or .jpeg).' });
        }

        // Validate file size: maximum 5MB
        const MAX_BYTES = 5 * 1024 * 1024;
        if (file.size > MAX_BYTES) {
          return res.status(400).json({ error: 'Profile picture exceeds the maximum 5MB limit.' });
        }

        const buffer = file.buffer || (file.path && fs.existsSync(file.path) ? fs.readFileSync(file.path) : null);
        if (!buffer) {
          return res.status(400).json({ error: 'Could not read image file content.' });
        }

        // Save deduplicated local copy
        const dedup = saveDeduplicatedFile(buffer, 'jpg', 'group_avatar');
        localPhotoUrl = dedup.fileUrl;
        fileBuffer = buffer;
        fileName = file.originalname || 'group_avatar.jpg';
        mimeType = file.mimetype;
      }

      const setting = await this._getSetting(req.user._id);

      await metaGroupService.updateGroupSettings(setting, groupId, {
        subject: subject ? subject.trim() : undefined,
        description: description !== undefined ? description.trim() : undefined,
        fileBuffer,
        fileName,
        mimeType
      });

      if (subject) group.subject = subject.trim();
      if (description !== undefined) group.description = description.trim();
      if (localPhotoUrl) group.profilePictureUrl = localPhotoUrl;
      group.lastActivity = new Date();
      await group.save();

      const io = req.app.get('io') || req.app.get('socketio');
      if (io) {
        io.to(`user_${req.user._id}`).emit('group_updated', group);
      }

      logger.info(`[GROUP CONTROLLER] Group settings updated successfully for ${groupId}`);
      return res.json({ success: true, group });
    } catch (err) {
      logger.error(`[GROUP CONTROLLER] Update settings failed: ${err.message}`);
      return res.status(500).json({ error: err.message || 'Failed to update group settings.' });
    }
  }

  /**
   * Delete group with explicit confirmation
   * DELETE /api/groups/:groupId
   */
  async deleteGroup(req, res) {
    try {
      const { groupId } = req.params;
      const { confirm } = req.body;

      if (confirm !== true && confirm !== 'true') {
        return res.status(400).json({
          error: 'Explicit confirmation is required to delete a group. Send { confirm: true }.'
        });
      }

      const group = await WhatsAppGroup.findOne({ userId: req.user._id, groupId });
      if (!group) {
        return res.status(404).json({ error: 'Group not found.' });
      }

      const setting = await this._getSetting(req.user._id);
      await metaGroupService.deleteGroup(setting, groupId);

      group.status = 'DELETED';
      await group.save();

      const io = req.app.get('io') || req.app.get('socketio');
      if (io) {
        io.to(`user_${req.user._id}`).emit('group_deleted', { groupId });
      }

      logger.info(`[GROUP CONTROLLER] Group deleted: ${groupId}`);
      return res.json({ success: true, message: 'Group deleted successfully.' });
    } catch (err) {
      logger.error(`[GROUP CONTROLLER] Delete group failed: ${err.message}`);
      return res.status(500).json({ error: err.message || 'Failed to delete group.' });
    }
  }

  /**
   * Send a message to a group
   * POST /api/groups/:groupId/messages
   */
  async sendMessage(req, res) {
    try {
      const { groupId } = req.params;
      const { text, type = 'TEXT', file, fileName, template } = req.body;

      if (!text && !file && !template) {
        return res.status(400).json({ error: 'Message text, file, or template is required.' });
      }

      const group = await WhatsAppGroup.findOne({ userId: req.user._id, groupId });
      if (!group || group.status === 'DELETED') {
        return res.status(404).json({ error: 'Group not found or has been deleted.' });
      }

      const setting = await this._getSetting(req.user._id);

      let targetType = (type || 'TEXT').toUpperCase();
      let fileUrl = null;
      let cleanFileName = null;

      if (file) {
        cleanFileName = fileName || 'document.pdf';
        const ext = path.extname(cleanFileName).toLowerCase();

        if (['.jpg', '.jpeg', '.png'].includes(ext)) {
          targetType = 'IMAGE';
        } else if (['.mp4', '.3gp'].includes(ext)) {
          targetType = 'VIDEO';
        } else if (['.aac', '.amr', '.mp3', '.m4a', '.ogg'].includes(ext)) {
          targetType = 'AUDIO';
        } else {
          targetType = 'DOCUMENT';
        }

        let base64Content = file;
        if (file.startsWith('data:')) {
          const commaIdx = file.indexOf(',');
          if (commaIdx !== -1) {
            base64Content = file.substring(commaIdx + 1);
          }
        }
        const buffer = Buffer.from(base64Content, 'base64');
        const extClean = ext.substring(1) || 'pdf';
        const dedupResult = saveDeduplicatedFile(buffer, extClean, targetType.toLowerCase());

        fileUrl = dedupResult.fileUrl;
        cleanFileName = fileName || dedupResult.originalFilename;
      }

      const publicBaseUrl = await getPublicBaseUrl(req);
      const publicFileUrl = fileUrl ? `${publicBaseUrl}${fileUrl}` : undefined;

      const senderUser = await User.findById(req.userId || req.user._id);
      const senderName = senderUser ? (senderUser.role === 'user' ? 'Owner' : senderUser.name) : 'CRM User';

      // 1. Pre-save message as PENDING in MongoDB
      const newMsg = new Message({
        userId: req.user._id,
        contactPhone: groupId, // Backward compatibility for chat queries
        recipientType: 'group',
        groupId,
        direction: 'OUTGOING',
        type: targetType,
        content: targetType !== 'TEXT' ? (text || cleanFileName) : text,
        fileUrl: publicFileUrl,
        fileName: cleanFileName,
        status: 'PENDING',
        metaMessageId: null,
        senderType: 'user',
        source: 'crm',
        senderId: req.userId || req.user._id,
        senderName,
        createdAt: new Date()
      });

      await newMsg.save();

      // Emit optimistic message
      const io = req.app.get('io') || req.app.get('socketio');
      if (io) {
        io.to(`user_${req.user._id}`).emit('new_message', newMsg);
        io.to(`user_${req.user._id}`).emit('new_group_message', newMsg);
      }

      // Update group last activity
      group.lastActivity = new Date();
      await group.save();

      // 2. Dispatch to Meta Cloud API
      try {
        const metaMessageId = await metaGroupService.sendGroupMessage(setting, groupId, {
          type: targetType,
          content: text || cleanFileName,
          fileUrl: publicFileUrl,
          fileName: cleanFileName,
          caption: text,
          template
        });

        newMsg.status = 'SENT';
        newMsg.metaMessageId = metaMessageId;
        await newMsg.save();

        if (io) {
          io.to(`user_${req.user._id}`).emit('message_status_update', newMsg);
        }

        return res.json({ success: true, message: newMsg });
      } catch (metaErr) {
        newMsg.status = 'FAILED';
        newMsg.errorMessage = metaErr.message;
        await newMsg.save();

        if (io) {
          io.to(`user_${req.user._id}`).emit('message_status_update', newMsg);
        }

        logger.error(`[GROUP CONTROLLER] Outgoing group message failed: ${metaErr.message}`);
        return res.status(500).json({ error: metaErr.message });
      }
    } catch (err) {
      logger.error(`[GROUP CONTROLLER] Send message error: ${err.message}`);
      return res.status(500).json({ error: err.message || 'Failed to send group message.' });
    }
  }

  /**
   * Get message history for a group
   * GET /api/groups/:groupId/messages
   */
  async getMessages(req, res) {
    try {
      const { groupId } = req.params;
      const limit = parseInt(req.query.limit) || 100;

      const messages = await Message.find({
        userId: req.user._id,
        groupId
      })
        .sort({ createdAt: 1 })
        .limit(limit);

      return res.json({ success: true, messages });
    } catch (err) {
      logger.error(`[GROUP CONTROLLER] Get group messages error: ${err.message}`);
      return res.status(500).json({ error: err.message || 'Failed to fetch group messages.' });
    }
  }

  /**
   * Mark group messages as read
   * PUT /api/groups/:groupId/messages/read
   */
  async markAsRead(req, res) {
    try {
      const { groupId } = req.params;
      const result = await Message.updateMany(
        {
          userId: req.user._id,
          groupId,
          direction: 'INCOMING',
          status: { $in: ['SENT', 'DELIVERED'] }
        },
        { $set: { status: 'READ' } }
      );

      const io = req.app.get('io') || req.app.get('socketio');
      if (io) {
        io.to(`user_${req.user._id}`).emit('group_messages_read', { groupId });
      }

      return res.json({ success: true, modifiedCount: result.modifiedCount });
    } catch (err) {
      logger.error(`[GROUP CONTROLLER] Mark read error: ${err.message}`);
      return res.status(500).json({ error: err.message || 'Failed to mark group messages read.' });
    }
  }

  /**
   * Send Group Invite Template to an individual contact
   * POST /api/groups/:groupId/invite-template
   */
  async sendInviteTemplate(req, res) {
    try {
      const { groupId } = req.params;
      const { recipientPhone, templateName, languageCode, bodyParams } = req.body;

      if (!recipientPhone || !templateName) {
        return res.status(400).json({ error: 'recipientPhone and templateName are required.' });
      }

      const group = await WhatsAppGroup.findOne({ userId: req.user._id, groupId });
      if (!group) {
        return res.status(404).json({ error: 'Group not found.' });
      }

      const setting = await this._getSetting(req.user._id);
      const metaMessageId = await metaGroupService.sendGroupInviteTemplate(
        setting,
        recipientPhone,
        {
          name: templateName,
          language: languageCode || 'en_US',
          groupId,
          inviteLink: group.inviteLink,
          bodyParams
        }
      );

      return res.json({
        success: true,
        metaMessageId,
        message: 'Group invite template sent successfully.'
      });
    } catch (err) {
      logger.error(`[GROUP CONTROLLER] Send invite template error: ${err.message}`);
      return res.status(500).json({ error: err.message || 'Failed to send invite template.' });
    }
  }
}

module.exports = new GroupController();
