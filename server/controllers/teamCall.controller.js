const { TeamConversation, TeamConversationMember, TeamCall, TeamCallParticipant, User } = require('../models');
const logger = require('../utils/logger');
const { toObjectId } = require('../utils/mongoHelper');

class TeamCallController {
  /**
   * Helper to verify if user has active team management feature enabled and is member of conversation
   */
  async _verifyMembership(workspaceId, conversationId, userId) {
    const membership = await TeamConversationMember.findOne({ workspaceId, conversationId, userId });
    return membership;
  }

  /**
   * Auto-cleanup stale/unanswered ringing calls & abandoned calls with < 2 active participants
   */
  async _cleanupStaleCalls(workspaceId, io = null) {
    try {
      const now = new Date();
      const cutoff = new Date(now.getTime() - 45 * 1000);

      // 1. Cleanup unanswered ringing calls older than 45 seconds (batched)
      const staleCalls = await TeamCall.find({
        workspaceId,
        status: { $in: ['INITIATED', 'RINGING'] },
        startedAt: { $lt: cutoff }
      }).select('_id conversationId').lean();

      if (staleCalls.length > 0) {
        const staleCallIds = staleCalls.map((c) => c._id);
        await Promise.all([
          TeamCall.updateMany(
            { _id: { $in: staleCallIds } },
            { $set: { status: 'MISSED', endedAt: now } }
          ),
          TeamCallParticipant.updateMany(
            { callId: { $in: staleCallIds }, status: { $in: ['INVITED', 'RINGING'] } },
            { $set: { status: 'MISSED', leftAt: now } }
          )
        ]);

        if (io) {
          for (const call of staleCalls) {
            io.emit('team_call:ended', {
              callId: call._id.toString(),
              conversationId: call.conversationId.toString(),
              isCallEnded: true
            });
          }
        }
      }

      // 2. Cleanup calls marked RINGING or ACTIVE where fewer than 2 total active members remain
      const openCalls = await TeamCall.find({
        workspaceId,
        status: { $in: ['RINGING', 'ACTIVE'] }
      }).select('_id conversationId status').lean();

      if (openCalls.length > 0) {
        const openCallIds = openCalls.map((c) => toObjectId(c._id));

        // Mark individual ringing participants older than 45s as MISSED in one batch update
        await TeamCallParticipant.updateMany(
          { callId: { $in: openCallIds }, status: 'RINGING', createdAt: { $lt: cutoff } },
          { $set: { status: 'MISSED', leftAt: now } }
        );

        const participantStats = await TeamCallParticipant.aggregate([
          {
            $match: {
              callId: { $in: openCallIds },
              status: { $in: ['RINGING', 'ACCEPTED', 'JOINED'] }
            }
          },
          {
            $group: {
              _id: '$callId',
              activeCount: { $sum: 1 },
              joinedCount: {
                $sum: {
                  $cond: [{ $in: ['$status', ['ACCEPTED', 'JOINED']] }, 1, 0]
                }
              }
            }
          }
        ]);

        const statsByCall = new Map();
        for (const row of participantStats) {
          statsByCall.set(row._id.toString(), row);
        }

        const callsToEnd = [];
        for (const call of openCalls) {
          const stat = statsByCall.get(call._id.toString()) || { activeCount: 0, joinedCount: 0 };
          // Call MUST be ended if activeCount < 2 or if ACTIVE call has 0 joined participants
          if (stat.activeCount < 2 || (call.status === 'ACTIVE' && stat.joinedCount === 0)) {
            callsToEnd.push(call);
          }
        }

        if (callsToEnd.length > 0) {
          const endedCallIds = callsToEnd.map((c) => c._id);
          await Promise.all([
            TeamCall.updateMany(
              { _id: { $in: endedCallIds } },
              { $set: { status: 'ENDED', endedAt: now } }
            ),
            TeamCallParticipant.updateMany(
              { callId: { $in: endedCallIds }, status: { $in: ['INVITED', 'RINGING', 'ACCEPTED', 'JOINED'] } },
              { $set: { status: 'LEFT', leftAt: now } }
            )
          ]);

          if (io) {
            for (const call of callsToEnd) {
              io.emit('team_call:ended', {
                callId: call._id.toString(),
                conversationId: call.conversationId.toString(),
                isCallEnded: true
              });
            }
          }
        }
      }

      // 3. Cleanup dangling active participants whose parent call is already ENDED/REJECTED/MISSED
      const activeParticipantCallIds = await TeamCallParticipant.find({
        workspaceId,
        status: { $in: ['INVITED', 'RINGING', 'ACCEPTED', 'JOINED'] }
      }).distinct('callId');

      if (activeParticipantCallIds.length > 0) {
        const endedCallIds = await TeamCall.find({
          _id: { $in: activeParticipantCallIds },
          workspaceId,
          status: { $in: ['ENDED', 'REJECTED', 'FAILED', 'MISSED'] }
        }).distinct('_id');

        if (endedCallIds.length > 0) {
          await TeamCallParticipant.updateMany(
            { callId: { $in: endedCallIds }, status: { $in: ['INVITED', 'RINGING', 'ACCEPTED', 'JOINED'] } },
            { $set: { status: 'LEFT', leftAt: now } }
          );
        }
      }
    } catch (err) {
      logger.error(`[TEAM CALL ERROR] _cleanupStaleCalls: ${err.message}`);
    }
  }

  /**
   * POST /api/team-calls/start
   * Start a direct or group team call (audio/video)
   */
  async startCall(req, res) {
    try {
      const workspaceId = req.workspaceId;
      const callerId = req.userId;
      const { conversationId, type } = req.body;

      if (!conversationId || !type || !['audio', 'video'].includes(type)) {
        return res.status(400).json({ error: 'Valid conversationId and type (audio/video) are required' });
      }

      // Auto-cleanup stale calls first
      await this._cleanupStaleCalls(workspaceId);

      // 1. Verify caller membership in conversation
      const callerMembership = await this._verifyMembership(workspaceId, conversationId, callerId);
      if (!callerMembership) {
        return res.status(403).json({ error: 'Unauthorized: You are not a member of this team conversation' });
      }

      // 2. Fetch conversation details
      const conversation = await TeamConversation.findOne({ _id: conversationId, workspaceId });
      if (!conversation) {
        return res.status(404).json({ error: 'Team conversation not found' });
      }

      // 3. Check if caller is already in an active call
      const callerActiveCall = await TeamCallParticipant.findOne({
        workspaceId,
        userId: callerId,
        status: { $in: ['INVITED', 'RINGING', 'ACCEPTED', 'JOINED'] }
      });
      if (callerActiveCall) {
        return res.status(400).json({ error: 'You are already in an active call' });
      }

      // 4. Fetch all members of conversation
      const members = await TeamConversationMember.find({ workspaceId, conversationId });
      const targetMemberIds = members.map(m => m.userId.toString()).filter(id => id !== callerId.toString());

      if (targetMemberIds.length === 0) {
        return res.status(400).json({ error: 'No active recipients found in this conversation' });
      }

      // 5. Check if direct chat recipient is busy
      if (conversation.type === 'direct' && targetMemberIds.length === 1) {
        const targetId = targetMemberIds[0];
        const targetActiveCall = await TeamCallParticipant.findOne({
          workspaceId,
          userId: targetId,
          status: { $in: ['INVITED', 'RINGING', 'ACCEPTED', 'JOINED'] }
        });
        if (targetActiveCall) {
          const targetUser = await User.findById(targetId).select('name');
          return res.status(409).json({ 
            error: `${targetUser ? targetUser.name : 'Target user'} is currently in another call`,
            isBusy: true 
          });
        }
      }

      // 6. Create TeamCall database record
      const teamCall = new TeamCall({
        workspaceId,
        conversationId,
        initiatedBy: callerId,
        type,
        status: 'RINGING',
        startedAt: new Date()
      });
      await teamCall.save();

      // 7. Create participant entries
      const participants = [];

      // Caller entry
      const callerParticipant = new TeamCallParticipant({
        workspaceId,
        callId: teamCall._id,
        userId: callerId,
        role: 'caller',
        status: 'JOINED',
        joinedAt: new Date()
      });
      await callerParticipant.save();
      participants.push(callerParticipant);

      // Callee entries
      for (const targetId of targetMemberIds) {
        const calleeParticipant = new TeamCallParticipant({
          workspaceId,
          callId: teamCall._id,
          userId: targetId,
          role: 'callee',
          status: 'RINGING'
        });
        await calleeParticipant.save();
        participants.push(calleeParticipant);
      }

      // 8. Fetch caller user info for realtime payload
      const callerUser = await User.findById(callerId).select('name email avatar');

      // 9. Emit realtime `team_call:incoming` exclusively to target participant socket rooms
      const io = req.app.get('io');
      if (io) {
        const callPayload = {
          callId: teamCall._id.toString(),
          conversationId: conversationId.toString(),
          conversationType: conversation.type,
          conversationName: conversation.name || callerUser.name,
          type: teamCall.type,
          caller: {
            id: callerId.toString(),
            name: callerUser ? callerUser.name : 'Team Member'
          },
          startedAt: teamCall.startedAt
        };

        for (const targetId of targetMemberIds) {
          io.to(`user_${targetId}`).emit('team_call:incoming', callPayload);
        }
      }

      res.status(201).json({
        success: true,
        call: teamCall,
        participants
      });
    } catch (err) {
      logger.error(`[TEAM CALL ERROR] startCall: ${err.message}`);
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * POST /api/team-calls/:id/accept
   * Accept an incoming team call
   */
  async acceptCall(req, res) {
    try {
      const workspaceId = req.workspaceId;
      const userId = req.userId;
      const callId = req.params.id;

      const participant = await TeamCallParticipant.findOne({ workspaceId, callId, userId });
      if (!participant) {
        return res.status(403).json({ error: 'Unauthorized: You are not a participant of this call' });
      }

      const teamCall = await TeamCall.findOne({ _id: callId, workspaceId });
      if (!teamCall || ['ENDED', 'REJECTED', 'FAILED'].includes(teamCall.status)) {
        return res.status(400).json({ error: 'Call is no longer active' });
      }

      // Update participant status
      participant.status = 'JOINED';
      participant.joinedAt = new Date();
      await participant.save();

      // Update call status to ACTIVE if first acceptance
      if (teamCall.status !== 'ACTIVE') {
        teamCall.status = 'ACTIVE';
        teamCall.connectedAt = new Date();
        await teamCall.save();
      }

      const user = await User.findById(userId).select('name');

      // Fetch all currently JOINED participants with user names
      const joinedParticipants = await TeamCallParticipant.find({
        callId,
        status: 'JOINED'
      }).populate('userId', 'name email avatar');

      const joinedParticipantsList = joinedParticipants.map(p => ({
        id: p.userId ? p.userId._id.toString() : p.userId.toString(),
        name: p.userId ? p.userId.name : 'Team Member',
        role: p.role
      }));

      // Notify caller & other call participants via socket
      const io = req.app.get('io');
      if (io) {
        const allParticipants = await TeamCallParticipant.find({ callId });

        for (const p of allParticipants) {
          if (p.userId.toString() !== userId.toString()) {
            io.to(`user_${p.userId}`).emit('team_call:accepted', {
              callId: teamCall._id.toString(),
              conversationId: teamCall.conversationId.toString(),
              acceptedBy: {
                id: userId.toString(),
                name: user ? user.name : 'Team Member'
              },
              joinedParticipants: joinedParticipantsList
            });
          }
        }
      }

      res.json({ success: true, call: teamCall, participant, joinedParticipants: joinedParticipantsList });
    } catch (err) {
      logger.error(`[TEAM CALL ERROR] acceptCall: ${err.message}`);
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * POST /api/team-calls/:id/reject
   * Reject / decline an incoming team call
   */
  async rejectCall(req, res) {
    try {
      const workspaceId = req.workspaceId;
      const userId = req.userId;
      const callId = req.params.id;

      const participant = await TeamCallParticipant.findOne({ workspaceId, callId, userId });
      if (!participant) {
        return res.status(403).json({ error: 'Unauthorized: You are not a participant of this call' });
      }

      const teamCall = await TeamCall.findOne({ _id: callId, workspaceId });
      if (!teamCall) {
        return res.status(404).json({ error: 'Call not found' });
      }

      participant.status = 'DECLINED';
      participant.leftAt = new Date();
      await participant.save();

      const user = await User.findById(userId).select('name');

      // Check remaining active/ringing participants
      const remainingParticipants = await TeamCallParticipant.find({
        callId,
        status: { $in: ['RINGING', 'JOINED', 'ACCEPTED'] }
      });

      // If direct call or no remaining active participants, mark call as REJECTED/ENDED
      if (remainingParticipants.length <= 1) {
        teamCall.status = 'REJECTED';
        teamCall.endedAt = new Date();
        await teamCall.save();
      }

      const io = req.app.get('io');
      if (io) {
        const allParticipants = await TeamCallParticipant.find({ callId });
        for (const p of allParticipants) {
          if (p.userId.toString() !== userId.toString()) {
            io.to(`user_${p.userId}`).emit('team_call:rejected', {
              callId: teamCall._id.toString(),
              conversationId: teamCall.conversationId.toString(),
              rejectedBy: {
                id: userId.toString(),
                name: user ? user.name : 'Team Member'
              },
              isCallEnded: teamCall.status === 'REJECTED'
            });
          }
        }
      }

      res.json({ success: true, message: 'Call declined' });
    } catch (err) {
      logger.error(`[TEAM CALL ERROR] rejectCall: ${err.message}`);
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * POST /api/team-calls/:id/end
   * End call for all or leave active call
   */
  async endCall(req, res) {
    try {
      const workspaceId = req.workspaceId;
      const userId = req.userId;
      const callId = req.params.id;

      const participant = await TeamCallParticipant.findOne({ workspaceId, callId, userId });
      if (!participant) {
        return res.status(403).json({ error: 'Unauthorized: You are not a participant of this call' });
      }

      const teamCall = await TeamCall.findOne({ _id: callId, workspaceId });
      if (!teamCall) {
        return res.status(404).json({ error: 'Call not found' });
      }

      participant.status = 'LEFT';
      participant.leftAt = new Date();
      await participant.save();

      const remainingJoinedParticipants = await TeamCallParticipant.find({
        callId,
        status: 'JOINED'
      });

      const conversation = await TeamConversation.findById(teamCall.conversationId);
      const isDirect = conversation && conversation.type === 'direct';

      // Call ends completely ONLY IF it is 1-to-1 direct call OR fewer than 2 joined members remain
      const shouldEndEntireCall = isDirect || remainingJoinedParticipants.length < 2;

      if (shouldEndEntireCall) {
        teamCall.status = 'ENDED';
        teamCall.endedAt = new Date();
        if (teamCall.connectedAt) {
          teamCall.durationSeconds = Math.round((teamCall.endedAt.getTime() - teamCall.connectedAt.getTime()) / 1000);
        }
        await teamCall.save();
      }

      const user = await User.findById(userId).select('name');

      const io = req.app.get('io');
      if (io) {
        const allParticipants = await TeamCallParticipant.find({ callId });
        for (const p of allParticipants) {
          if (p.userId.toString() !== userId.toString()) {
            io.to(`user_${p.userId}`).emit('team_call:ended', {
              callId: teamCall._id.toString(),
              conversationId: teamCall.conversationId.toString(),
              endedBy: {
                id: userId.toString(),
                name: user ? user.name : 'Team Member'
              },
              durationSeconds: teamCall.durationSeconds,
              isCallEnded: shouldEndEntireCall,
              leftUserId: userId.toString()
            });
          }
        }
      }

      res.json({ success: true, message: 'Call ended' });
    } catch (err) {
      logger.error(`[TEAM CALL ERROR] endCall: ${err.message}`);
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * POST /api/team-calls/signal
   * Secure WebRTC SDP Offer / Answer / ICE Candidate relay
   */
  async relaySignal(req, res) {
    try {
      const workspaceId = req.workspaceId;
      const senderId = req.userId;
      const { callId, targetUserId, signalType, data } = req.body;

      if (!callId || !targetUserId || !signalType || !data) {
        return res.status(400).json({ error: 'Missing required signaling parameters' });
      }

      // Verify sender is participant in call
      const senderParticipant = await TeamCallParticipant.findOne({ workspaceId, callId, userId: senderId });
      if (!senderParticipant) {
        return res.status(403).json({ error: 'Unauthorized sender' });
      }

      // Verify target is participant in call
      const targetParticipant = await TeamCallParticipant.findOne({ workspaceId, callId, userId: targetUserId });
      if (!targetParticipant) {
        return res.status(403).json({ error: 'Unauthorized target participant' });
      }

      // Relay signaling payload strictly to target user socket room
      const io = req.app.get('io');
      if (io) {
        io.to(`user_${targetUserId}`).emit('team_call:signal', {
          callId,
          senderUserId: senderId.toString(),
          signalType, // 'offer', 'answer', 'ice-candidate'
          data
        });
      }

      res.json({ success: true });
    } catch (err) {
      logger.error(`[TEAM CALL ERROR] relaySignal: ${err.message}`);
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * GET /api/team-calls/history/:conversationId
   * Retrieve call history metadata for a team conversation
   */
  async getCallHistory(req, res) {
    try {
      const workspaceId = req.workspaceId;
      const userId = req.userId;
      const { conversationId } = req.params;

      const membership = await this._verifyMembership(workspaceId, conversationId, userId);
      if (!membership) {
        return res.status(403).json({ error: 'Unauthorized: You are not a member of this conversation' });
      }

      const calls = await TeamCall.find({ workspaceId, conversationId })
        .populate('initiatedBy', 'name email avatar')
        .sort({ createdAt: -1 })
        .limit(50);

      res.json(calls);
    } catch (err) {
      logger.error(`[TEAM CALL ERROR] getCallHistory: ${err.message}`);
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * GET /api/team-calls/active
   * Get active call info for current authenticated user
   */
  async getActiveCall(req, res) {
    try {
      const workspaceId = req.workspaceId;
      const userId = req.userId;
      const io = req.app.get('io');

      await this._cleanupStaleCalls(workspaceId, io);

      const participant = await TeamCallParticipant.findOne({
        workspaceId,
        userId,
        status: { $in: ['INVITED', 'RINGING', 'ACCEPTED', 'JOINED'] }
      });

      if (!participant) {
        return res.json({ activeCall: null });
      }

      const call = await TeamCall.findById(participant.callId).populate('initiatedBy', 'name email avatar');
      if (!call || ['ENDED', 'REJECTED', 'FAILED', 'MISSED'].includes(call.status)) {
        participant.status = 'LEFT';
        participant.leftAt = new Date();
        await participant.save();
        return res.json({ activeCall: null });
      }

      res.json({ activeCall: call, participant });
    } catch (err) {
      logger.error(`[TEAM CALL ERROR] getActiveCall: ${err.message}`);
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * POST /api/team-calls/leave-all
   * Force clear any active/ringing call state for current user
   */
  async leaveAllCalls(req, res) {
    try {
      const workspaceId = req.workspaceId;
      const userId = req.userId;
      const now = new Date();

      await TeamCallParticipant.updateMany(
        { workspaceId, userId, status: { $in: ['INVITED', 'RINGING', 'ACCEPTED', 'JOINED'] } },
        { $set: { status: 'LEFT', leftAt: now } }
      );

      res.json({ success: true, message: 'All active call states cleared' });
    } catch (err) {
      logger.error(`[TEAM CALL ERROR] leaveAllCalls: ${err.message}`);
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * GET /api/team-calls/conversation/:conversationId/active
   * Get active ongoing call for a specific conversation (if any)
   */
  async getActiveCallForConversation(req, res) {
    try {
      const workspaceId = req.workspaceId;
      const userId = req.userId;
      const { conversationId } = req.params;

      const membership = await this._verifyMembership(workspaceId, conversationId, userId);
      if (!membership) {
        return res.status(403).json({ error: 'Unauthorized: You are not a member of this conversation' });
      }

      const io = req.app.get('io');
      await this._cleanupStaleCalls(workspaceId, io);

      const activeCall = await TeamCall.findOne({
        workspaceId,
        conversationId,
        status: { $in: ['RINGING', 'ACTIVE'] }
      }).populate('initiatedBy', 'name email avatar');

      if (!activeCall) {
        return res.json({ activeCall: null });
      }

      const activeParticipantsCount = await TeamCallParticipant.countDocuments({
        callId: activeCall._id,
        status: { $in: ['RINGING', 'JOINED', 'ACCEPTED'] }
      });

      const joinedParticipantsCount = await TeamCallParticipant.countDocuments({
        callId: activeCall._id,
        status: { $in: ['JOINED', 'ACCEPTED'] }
      });

      if (activeParticipantsCount < 2 || (activeCall.status === 'ACTIVE' && joinedParticipantsCount === 0)) {
        activeCall.status = 'ENDED';
        activeCall.endedAt = new Date();
        await activeCall.save();

        await TeamCallParticipant.updateMany(
          { callId: activeCall._id, status: { $in: ['INVITED', 'RINGING', 'ACCEPTED', 'JOINED'] } },
          { $set: { status: 'LEFT', leftAt: new Date() } }
        );

        if (io) {
          io.emit('team_call:ended', {
            callId: activeCall._id.toString(),
            conversationId: activeCall.conversationId.toString(),
            isCallEnded: true
          });
        }

        return res.json({ activeCall: null });
      }

      const localParticipant = await TeamCallParticipant.findOne({
        callId: activeCall._id,
        userId
      });

      const conversation = await TeamConversation.findById(conversationId);

      res.json({
        activeCall: {
          callId: activeCall._id.toString(),
          conversationId: activeCall.conversationId.toString(),
          conversationType: conversation ? conversation.type : 'group',
          conversationName: conversation ? (conversation.displayName || conversation.name) : 'Team Call',
          type: activeCall.type,
          status: activeCall.status,
          startedAt: activeCall.startedAt,
          connectedAt: activeCall.connectedAt,
          caller: {
            id: activeCall.initiatedBy ? activeCall.initiatedBy._id.toString() : '',
            name: activeCall.initiatedBy ? activeCall.initiatedBy.name : 'Team Member'
          },
          activeParticipantsCount: Math.max(joinedParticipantsCount, 1)
        },
        localParticipantStatus: localParticipant ? localParticipant.status : 'NONE'
      });
    } catch (err) {
      logger.error(`[TEAM CALL ERROR] getActiveCallForConversation: ${err.message}`);
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * GET /api/team-calls/workspace/active
   * Get all active calls for conversations in the current workspace
   */
  async getWorkspaceActiveCalls(req, res) {
    try {
      const workspaceId = req.workspaceId;
      const userId = req.userId;
      const io = req.app.get('io');

      await this._cleanupStaleCalls(workspaceId, io);

      const userMemberships = await TeamConversationMember.find({ workspaceId, userId }).select('conversationId').lean();
      const conversationIds = userMemberships.map(m => m.conversationId);

      if (conversationIds.length === 0) {
        return res.json({ activeCalls: [] });
      }

      const activeCalls = await TeamCall.find({
        workspaceId,
        conversationId: { $in: conversationIds },
        status: { $in: ['RINGING', 'ACTIVE'] }
      }).populate('initiatedBy', 'name email avatar').lean();

      if (activeCalls.length === 0) {
        return res.json({ activeCalls: [] });
      }

      const activeCallIds = activeCalls.map((c) => toObjectId(c._id));
      const callConvIds = Array.from(new Set(activeCalls.map((c) => c.conversationId?.toString()).filter(Boolean)));

      const [participantStats, conversationsList] = await Promise.all([
        TeamCallParticipant.aggregate([
          {
            $match: {
              callId: { $in: activeCallIds },
              status: { $in: ['RINGING', 'JOINED', 'ACCEPTED'] }
            }
          },
          {
            $group: {
              _id: '$callId',
              activeParticipantsCount: { $sum: 1 },
              joinedParticipantsCount: {
                $sum: {
                  $cond: [{ $in: ['$status', ['JOINED', 'ACCEPTED']] }, 1, 0]
                }
              }
            }
          }
        ]),
        TeamConversation.find({ _id: { $in: callConvIds } }).select('type name displayName').lean()
      ]);

      const statsByCall = new Map();
      for (const row of participantStats) {
        statsByCall.set(row._id.toString(), row);
      }
      const convById = new Map();
      for (const conv of conversationsList) {
        convById.set(conv._id.toString(), conv);
      }

      const result = [];
      for (const call of activeCalls) {
        const stat = statsByCall.get(call._id.toString()) || { activeParticipantsCount: 0, joinedParticipantsCount: 0 };
        const activeParticipantsCount = stat.activeParticipantsCount;
        const joinedParticipantsCount = stat.joinedParticipantsCount;

        if (activeParticipantsCount >= 2 && (call.status !== 'ACTIVE' || joinedParticipantsCount >= 1)) {
          const conversation = convById.get(call.conversationId.toString());

          result.push({
            callId: call._id.toString(),
            conversationId: call.conversationId.toString(),
            conversationType: conversation ? conversation.type : 'group',
            conversationName: conversation ? (conversation.displayName || conversation.name) : 'Team Call',
            type: call.type,
            status: call.status,
            startedAt: call.startedAt,
            connectedAt: call.connectedAt,
            caller: {
              id: call.initiatedBy ? call.initiatedBy._id.toString() : '',
              name: call.initiatedBy ? call.initiatedBy.name : 'Team Member'
            },
            activeParticipantsCount: Math.max(joinedParticipantsCount, 1)
          });
        }
      }

      res.json({ activeCalls: result });
    } catch (err) {
      logger.error(`[TEAM CALL ERROR] getWorkspaceActiveCalls: ${err.message}`);
      res.status(500).json({ error: err.message });
    }
  }
}

module.exports = new TeamCallController();
