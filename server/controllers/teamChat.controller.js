const path = require('path');
const fs = require('fs');
const { TeamConversation, TeamConversationMember, TeamMessage, User } = require('../models');
const { toObjectId } = require('../utils/mongoHelper');

class TeamChatController {
  /**
   * Get all eligible workspace team members to start a conversation with
   * GET /api/team-chats/eligible-members
   */
  async getEligibleMembers(req, res) {
    try {
      const workspaceId = req.workspaceId;
      const currentUserId = req.userId;

      // 1. Fetch Workspace Owner & Active Agents in parallel
      const [owner, agents] = await Promise.all([
        User.findOne({ _id: workspaceId, isDeleted: { $ne: true } }, 'name email phone role avatar').lean(),
        User.find({
          workspaceId,
          role: 'agent',
          isDeleted: { $ne: true },
          status: 'active'
        }, 'name email phone role avatar').lean()
      ]);

      const allMembers = [];
      if (owner) allMembers.push(owner);
      allMembers.push(...agents);

      // Filter out self
      const eligible = allMembers.filter(m => m._id.toString() !== currentUserId.toString());

      return res.json({
        success: true,
        data: eligible
      });
    } catch (err) {
      console.error('[TEAM CHAT] getEligibleMembers error:', err);
      return res.status(500).json({ error: err.message });
    }
  }

  /**
   * List all team conversations for the authenticated user
   * GET /api/team-chats/conversations
   */
  async getConversations(req, res) {
    try {
      const workspaceId = req.workspaceId;
      const userId = req.userId;

      // Check if team management is enabled (project only required flag)
      const owner = await User.findById(workspaceId).select('featuresEnabled').lean();
      if (!owner || owner.featuresEnabled?.teamManagement === false) {
        return res.status(403).json({ error: 'Team Management feature is disabled.' });
      }

      // Find all memberships for current user
      const memberDocs = await TeamConversationMember.find({ userId, workspaceId }).sort({ updatedAt: -1 }).lean();
      const conversationIds = memberDocs.map(m => m.conversationId);

      if (conversationIds.length === 0) {
        return res.json({ success: true, data: [] });
      }

      // Batch-fetch conversations and all memberships in parallel (instead of N queries)
      const [conversations, allMembers] = await Promise.all([
        TeamConversation.find({
          _id: { $in: conversationIds },
          workspaceId
        }).sort({ lastMessageAt: -1 }).lean(),
        TeamConversationMember.find({ conversationId: { $in: conversationIds } })
          .populate('userId', 'name email phone role avatar')
          .lean()
      ]);

      if (conversations.length === 0) {
        return res.json({ success: true, data: [] });
      }

      const myMemberMap = new Map();
      for (const m of memberDocs) {
        myMemberMap.set(m.conversationId.toString(), m);
      }

      const membersByConv = new Map();
      for (const m of allMembers) {
        const key = m.conversationId.toString();
        if (!membersByConv.has(key)) membersByConv.set(key, []);
        membersByConv.get(key).push(m);
      }

      const lastMessageIds = conversations.map(c => c.lastMessage).filter(Boolean);
      const userObjId = toObjectId(userId);
      const unreadOrConditions = conversations.map((conv) => {
        const myMemberDoc = myMemberMap.get(conv._id.toString());
        const lastReadAt = myMemberDoc ? myMemberDoc.lastReadAt : new Date(0);
        return {
          conversationId: toObjectId(conv._id),
          createdAt: { $gt: lastReadAt }
        };
      });

      const [lastMessages, unreadAgg] = await Promise.all([
        lastMessageIds.length > 0
          ? TeamMessage.find({ _id: { $in: lastMessageIds } }).lean()
          : Promise.resolve([]),
        TeamMessage.aggregate([
          {
            $match: {
              senderId: { $ne: userObjId },
              $or: unreadOrConditions
            }
          },
          { $group: { _id: '$conversationId', count: { $sum: 1 } } }
        ])
      ]);

      const lastMsgMap = new Map();
      for (const msg of lastMessages) {
        lastMsgMap.set(msg._id.toString(), msg);
      }

      const unreadMap = new Map();
      for (const row of unreadAgg) {
        unreadMap.set(row._id.toString(), row.count);
      }

      // Enhance conversations in memory preserving exact output fields
      const result = conversations.map((conv) => {
        const convKey = conv._id.toString();
        const myMemberDoc = myMemberMap.get(convKey);
        const members = membersByConv.get(convKey) || [];
        const lastMessage = conv.lastMessage ? (lastMsgMap.get(conv.lastMessage.toString()) || null) : null;
        const unreadCount = unreadMap.get(convKey) || 0;

        // Determine title & avatar for direct chat
        let displayName = conv.name;
        let displayAvatar = conv.avatar;
        if (conv.type === 'direct') {
          const otherMember = members.find(m => m.userId?._id?.toString() !== userId.toString());
          if (otherMember && otherMember.userId) {
            displayName = otherMember.userId.name;
            displayAvatar = otherMember.userId.avatar;
          } else {
            displayName = 'Team Member';
          }
        }

        return {
          ...conv,
          displayName,
          displayAvatar,
          members: members.map(m => ({
            _id: m.userId?._id,
            name: m.userId?.name,
            email: m.userId?.email,
            role: m.userId?.role,
            memberRole: m.role,
            joinedAt: m.joinedAt
          })),
          lastMessage,
          unreadCount,
          myRole: myMemberDoc?.role || 'member'
        };
      });

      return res.json({
        success: true,
        data: result
      });
    } catch (err) {
      console.error('[TEAM CHAT] getConversations error:', err);
      return res.status(500).json({ error: err.message });
    }
  }

  /**
   * Create or return an existing 1-to-1 direct conversation
   * POST /api/team-chats/conversations/direct
   */
  async createDirectConversation(req, res) {
    try {
      const workspaceId = req.workspaceId;
      const userId = req.userId;
      const { targetUserId } = req.body;

      if (!targetUserId) {
        return res.status(400).json({ error: 'targetUserId is required' });
      }

      if (targetUserId === userId.toString()) {
        return res.status(400).json({ error: 'Cannot start a direct chat with yourself' });
      }

      // Verify target user belongs to same workspace
      const targetUser = await User.findOne({
        _id: targetUserId,
        $or: [{ workspaceId }, { _id: workspaceId }],
        isDeleted: { $ne: true }
      });

      if (!targetUser) {
        return res.status(404).json({ error: 'Target team member not found in your workspace' });
      }

      // Check if a direct conversation already exists between userId & targetUserId
      const myDirectMemberships = await TeamConversationMember.find({ userId, workspaceId });
      const myConvIds = myDirectMemberships.map(m => m.conversationId);

      const directConvs = await TeamConversation.find({
        _id: { $in: myConvIds },
        workspaceId,
        type: 'direct'
      });
      const directConvIds = directConvs.map(c => c._id);

      const targetMembership = await TeamConversationMember.findOne({
        conversationId: { $in: directConvIds },
        userId: targetUserId
      });

      if (targetMembership) {
        const existingDirectConv = directConvs.find(c => c._id.toString() === targetMembership.conversationId.toString());
        return res.json({
          success: true,
          data: existingDirectConv,
          isExisting: true
        });
      }

      // Create new direct conversation
      const conversation = new TeamConversation({
        workspaceId,
        type: 'direct',
        createdBy: userId,
        lastMessageAt: new Date()
      });
      await conversation.save();

      // Create member records for both participants
      await TeamConversationMember.create([
        { workspaceId, conversationId: conversation._id, userId, role: 'admin' },
        { workspaceId, conversationId: conversation._id, userId: targetUserId, role: 'member' }
      ]);

      const io = req.app.get('io') || req.app.get('socketio');
      if (io) {
        io.to(`user_${userId}`).emit('team_conversation:created', { conversationId: conversation._id });
        io.to(`user_${targetUserId}`).emit('team_conversation:created', { conversationId: conversation._id });
      }

      return res.status(201).json({
        success: true,
        data: conversation,
        isExisting: false
      });
    } catch (err) {
      console.error('[TEAM CHAT] createDirectConversation error:', err);
      return res.status(500).json({ error: err.message });
    }
  }

  /**
   * Create a new group conversation
   * POST /api/team-chats/conversations/group
   */
  async createGroupConversation(req, res) {
    try {
      const workspaceId = req.workspaceId;
      const userId = req.userId;
      const { name, memberIds } = req.body;

      if (!name || !name.trim()) {
        return res.status(400).json({ error: 'Group name is required' });
      }

      if (!memberIds || !Array.isArray(memberIds) || memberIds.length === 0) {
        return res.status(400).json({ error: 'At least one team member must be selected for a group' });
      }

      // Verify all memberIds belong to workspace
      const validUsers = await User.find({
        _id: { $in: memberIds },
        $or: [{ workspaceId }, { _id: workspaceId }],
        isDeleted: { $ne: true }
      });

      const validUserIds = validUsers.map(u => u._id.toString());
      if (validUserIds.length === 0) {
        return res.status(400).json({ error: 'No valid workspace team members selected' });
      }

      // Ensure creator is included
      const finalMemberIds = Array.from(new Set([userId.toString(), ...validUserIds]));

      // Create Group Conversation
      const conversation = new TeamConversation({
        workspaceId,
        type: 'group',
        name: name.trim(),
        createdBy: userId,
        lastMessageAt: new Date()
      });
      await conversation.save();

      // Create member records
      const memberDocs = finalMemberIds.map(mId => ({
        workspaceId,
        conversationId: conversation._id,
        userId: mId,
        role: mId === userId.toString() ? 'admin' : 'member'
      }));
      await TeamConversationMember.create(memberDocs);

      // System notification message inside group
      const creator = await User.findById(userId, 'name');
      const creatorName = creator ? creator.name : (req.user?.name || 'User');
      const sysMsg = new TeamMessage({
        workspaceId,
        conversationId: conversation._id,
        senderId: userId,
        senderName: 'System',
        type: 'TEXT',
        content: `${creatorName} created group "${name.trim()}"`
      });
      await sysMsg.save();

      conversation.lastMessage = sysMsg._id;
      await conversation.save();

      // Emit socket notification to all members
      const io = req.app.get('io') || req.app.get('socketio');
      if (io) {
        finalMemberIds.forEach(mId => {
          io.to(`user_${mId}`).emit('team_conversation:created', { conversationId: conversation._id });
        });
      }

      return res.status(201).json({
        success: true,
        data: conversation
      });
    } catch (err) {
      console.error('[TEAM CHAT] createGroupConversation error:', err);
      return res.status(500).json({ error: err.message });
    }
  }

  /**
   * Get paginated messages for a conversation
   * GET /api/team-chats/conversations/:id/messages
   */
  async getMessages(req, res) {
    try {
      const { id } = req.params;
      const userId = req.userId;
      const { page = 1, limit = 50 } = req.query;

      // Authorization Check: Must be active member of conversation
      const membership = await TeamConversationMember.findOne({ conversationId: id, userId });
      if (!membership) {
        return res.status(403).json({ error: 'Access denied. You are not a member of this conversation.' });
      }

      const parsedPage = Math.max(1, parseInt(page));
      const parsedLimit = Math.max(1, parseInt(limit));
      const skip = (parsedPage - 1) * parsedLimit;

      const totalMessages = await TeamMessage.countDocuments({ conversationId: id, deletedAt: null });
      const messages = await TeamMessage.find({ conversationId: id, deletedAt: null })
        .populate('senderId', 'name email role')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(parsedLimit)
        .lean();

      // Format messages so senderName is always populated with real name & fileUrl is secure attachment proxy
      const formattedMessages = messages.map(m => {
        let name = m.senderName;
        if (m.senderId && m.senderId.name) {
          name = m.senderId.name;
        }
        return {
          ...m,
          senderName: name || 'Team Member',
          fileUrl: m.fileUrl ? `/api/team-chats/attachments/${m._id}` : null
        };
      });

      // Update caller's lastReadAt
      membership.lastReadAt = new Date();
      await membership.save();

      return res.json({
        success: true,
        data: {
          messages: formattedMessages.reverse(),
          pagination: {
            page: parsedPage,
            limit: parsedLimit,
            total: totalMessages,
            pages: Math.ceil(totalMessages / parsedLimit)
          }
        }
      });
    } catch (err) {
      console.error('[TEAM CHAT] getMessages error:', err);
      return res.status(500).json({ error: err.message });
    }
  }

  /**
   * Send a message to a conversation
   * POST /api/team-chats/conversations/:id/messages
   */
  async sendMessage(req, res) {
    try {
      const { id } = req.params;
      const userId = req.userId;
      const { content, type = 'TEXT', fileUrl, fileName, fileSize, mimeType } = req.body;

      // Authorization Check: Must be member
      const membership = await TeamConversationMember.findOne({ conversationId: id, userId });
      if (!membership) {
        return res.status(403).json({ error: 'Access denied. You are not a member of this conversation.' });
      }

      if (!content && !fileUrl) {
        return res.status(400).json({ error: 'Message content or fileUrl is required' });
      }

      const sender = await User.findById(userId, 'name');
      const senderName = sender ? sender.name : (req.user?.name || 'Team Member');

      const message = new TeamMessage({
        workspaceId: req.workspaceId,
        conversationId: id,
        senderId: userId,
        senderName,
        type,
        content: content || '',
        fileUrl: fileUrl || null,
        fileName: fileName || null,
        fileSize: fileSize || 0,
        mimeType: mimeType || null
      });
      await message.save();

      // Update conversation lastMessage & lastMessageAt
      await TeamConversation.findByIdAndUpdate(id, {
        lastMessage: message._id,
        lastMessageAt: message.createdAt
      });

      // Update sender's lastReadAt
      membership.lastReadAt = message.createdAt;
      await membership.save();

      const messagePayload = {
        ...message.toObject(),
        senderName,
        fileUrl: message.fileUrl ? `/api/team-chats/attachments/${message._id}` : null
      };

      // Find all conversation members to emit Socket.IO event to their private rooms
      const members = await TeamConversationMember.find({ conversationId: id });
      const io = req.app.get('io') || req.app.get('socketio');

      if (io) {
        members.forEach(m => {
          io.to(`user_${m.userId}`).emit('team_message:new', {
            conversationId: id,
            message: messagePayload
          });
        });
      }

      return res.status(201).json({
        success: true,
        data: messagePayload
      });
    } catch (err) {
      console.error('[TEAM CHAT] sendMessage error:', err);
      return res.status(500).json({ error: err.message });
    }
  }

  /**
   * Mark conversation as read
   * POST /api/team-chats/conversations/:id/read
   */
  async markAsRead(req, res) {
    try {
      const { id } = req.params;
      const userId = req.userId;

      const membership = await TeamConversationMember.findOne({ conversationId: id, userId });
      if (!membership) {
        return res.status(403).json({ error: 'Access denied.' });
      }

      membership.lastReadAt = new Date();
      await membership.save();

      return res.json({ success: true });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  /**
   * Upload file attachment for team chat
   * POST /api/team-chats/upload
   */
  async uploadAttachment(req, res) {
    try {
      const dedup = req.deduplicatedFile;
      if (!dedup && !req.file) {
        return res.status(400).json({ error: 'No file uploaded' });
      }

      const fileUrl = dedup ? dedup.fileUrl : `/uploads/${req.file.filename}`;
      const fileName = req.file ? req.file.originalname : (dedup ? dedup.originalFilename : 'attachment');

      return res.json({
        success: true,
        data: {
          fileUrl,
          fileName,
          fileSize: req.file ? req.file.size : 0,
          mimeType: req.file ? req.file.mimetype : 'application/octet-stream'
        }
      });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  /**
   * Secure Attachment Proxy Stream
   * GET /api/team-chats/attachments/:messageId
   */
  async streamAttachment(req, res) {
    try {
      const { messageId } = req.params;
      const userId = req.userId;

      const message = await TeamMessage.findById(messageId);
      if (!message || !message.fileUrl) {
        return res.status(404).json({ error: 'Attachment not found' });
      }

      // Authorization: Check conversation membership
      const membership = await TeamConversationMember.findOne({
        conversationId: message.conversationId,
        userId: userId
      });

      if (!membership) {
        return res.status(403).json({ error: 'Access denied: You are not a member of this conversation.' });
      }

      // Extract raw filename on disk securely
      const rawUrl = message.fileUrl; // e.g. /uploads/image_abc123.png
      const rawFilename = path.basename(rawUrl);
      const filePath = path.join(__dirname, '..', 'uploads', rawFilename);

      if (!fs.existsSync(filePath)) {
        return res.status(404).json({ error: 'Physical attachment file not found on server' });
      }

      const disposition = req.query.disposition === 'download' ? 'attachment' : 'inline';
      const userFacingName = message.fileName || 'attachment';

      res.setHeader('Content-Type', message.mimeType || 'application/octet-stream');
      res.setHeader('Content-Disposition', `${disposition}; filename="${encodeURIComponent(userFacingName)}"`);
      res.setHeader('Cache-Control', 'private, max-age=86400');

      const stream = fs.createReadStream(filePath);
      stream.pipe(res);
    } catch (err) {
      console.error('[TEAM CHAT] streamAttachment error:', err);
      return res.status(500).json({ error: err.message });
    }
  }

  /**
   * Add members to an existing group
   * POST /api/team-chats/conversations/:id/members
   */
  async addMembers(req, res) {
    try {
      const { id } = req.params;
      const userId = req.userId;
      const { memberIds } = req.body;

      const myMembership = await TeamConversationMember.findOne({ conversationId: id, userId });
      if (!myMembership) {
        return res.status(403).json({ error: 'Access denied. You are not a member of this group.' });
      }

      const conv = await TeamConversation.findById(id);
      if (!conv || conv.type !== 'group') {
        return res.status(400).json({ error: 'Cannot add members to direct chats' });
      }

      if (!memberIds || !Array.isArray(memberIds)) {
        return res.status(400).json({ error: 'memberIds array is required' });
      }

      const addedDocs = [];
      for (const mId of memberIds) {
        const exists = await TeamConversationMember.findOne({ conversationId: id, userId: mId });
        if (!exists) {
          const doc = await TeamConversationMember.create({
            workspaceId: req.workspaceId,
            conversationId: id,
            userId: mId,
            role: 'member'
          });
          addedDocs.push(doc);
        }
      }

      return res.json({ success: true, addedCount: addedDocs.length });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  /**
   * Remove member from group or leave group
   * DELETE /api/team-chats/conversations/:id/members/:targetUserId
   */
  async removeMember(req, res) {
    try {
      const { id, targetUserId } = req.params;
      const userId = req.userId;

      const myMembership = await TeamConversationMember.findOne({ conversationId: id, userId });
      if (!myMembership) {
        return res.status(403).json({ error: 'Access denied.' });
      }

      // Either user is leaving themselves or is admin
      if (userId.toString() !== targetUserId && myMembership.role !== 'admin') {
        return res.status(403).json({ error: 'Only group admins can remove other members.' });
      }

      await TeamConversationMember.deleteOne({ conversationId: id, userId: targetUserId });

      return res.json({ success: true });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  /**
   * Clear all messages in a conversation
   * POST /api/team-chats/conversations/:id/clear
   */
  async clearConversation(req, res) {
    try {
      const { id } = req.params;
      const userId = req.userId;

      const membership = await TeamConversationMember.findOne({ conversationId: id, userId });
      if (!membership) {
        return res.status(403).json({ error: 'Access denied. You are not a member of this conversation.' });
      }

      // Delete all messages in conversation
      await TeamMessage.deleteMany({ conversationId: id });

      // Update conversation lastMessage to null
      await TeamConversation.findByIdAndUpdate(id, {
        lastMessage: null,
        lastMessageAt: new Date()
      });

      // Notify all members in real-time via Socket.IO
      const members = await TeamConversationMember.find({ conversationId: id });
      const io = req.app.get('io') || req.app.get('socketio');
      if (io) {
        members.forEach(m => {
          io.to(`user_${m.userId}`).emit('team_conversation:cleared', { conversationId: id });
        });
      }

      return res.json({ success: true, message: 'Conversation messages cleared successfully' });
    } catch (err) {
      console.error('[TEAM CHAT] clearConversation error:', err);
      return res.status(500).json({ error: err.message });
    }
  }

  /**
   * Delete a conversation entirely
   * DELETE /api/team-chats/conversations/:id
   */
  async deleteConversation(req, res) {
    try {
      const { id } = req.params;
      const userId = req.userId;

      const membership = await TeamConversationMember.findOne({ conversationId: id, userId });
      if (!membership) {
        return res.status(403).json({ error: 'Access denied. You are not a member of this conversation.' });
      }

      const conv = await TeamConversation.findById(id);
      if (!conv) {
        return res.status(404).json({ error: 'Conversation not found' });
      }

      // If group chat, only admin or creator can delete the whole group
      if (conv.type === 'group' && membership.role !== 'admin' && conv.createdBy?.toString() !== userId.toString()) {
        return res.status(403).json({ error: 'Only group admins can delete the group chat. You can leave the group instead.' });
      }

      // Get members before deleting to notify them
      const members = await TeamConversationMember.find({ conversationId: id });

      // Delete messages, members, and conversation
      await TeamMessage.deleteMany({ conversationId: id });
      await TeamConversationMember.deleteMany({ conversationId: id });
      await TeamConversation.findByIdAndDelete(id);

      // Emit socket event to all members
      const io = req.app.get('io') || req.app.get('socketio');
      if (io) {
        members.forEach(m => {
          io.to(`user_${m.userId}`).emit('team_conversation:deleted', { conversationId: id });
        });
      }

      return res.json({ success: true, message: 'Conversation deleted successfully' });
    } catch (err) {
      console.error('[TEAM CHAT] deleteConversation error:', err);
      return res.status(500).json({ error: err.message });
    }
  }
}

module.exports = new TeamChatController();
