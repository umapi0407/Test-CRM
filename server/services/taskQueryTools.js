const { Task, User } = require('../models');

/**
 * Escapes regex special characters to prevent regex injection
 */
const escapeRegex = (text) => text.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');

/**
 * Helper to update overdue tasks dynamically prior to querying
 */
const syncOverdueTasks = async (workspaceId) => {
  const now = new Date();
  await Task.updateMany(
    {
      workspaceId,
      status: 'pending',
      dueAt: { $lt: now },
      isDeleted: { $ne: true }
    },
    { $set: { status: 'overdue' } }
  );
};

class TaskQueryTools {
  /**
   * Find a team member inside the authenticated workspace
   * Handles ambiguous name matches safely
   */
  async findTeamMember({ workspaceId, name }) {
    if (!workspaceId) throw new Error('Missing workspace security context.');
    if (!name || typeof name !== 'string' || !name.trim()) return null;

    const cleanName = name.trim();
    const regex = new RegExp(escapeRegex(cleanName), 'i');

    const members = await User.find(
      {
        workspaceId,
        role: 'agent',
        isDeleted: { $ne: true },
        $or: [
          { name: regex },
          { email: regex }
        ]
      },
      '_id name email role phone status'
    ).lean();

    if (members.length === 0) {
      // Check if owner matches
      const owner = await User.findOne(
        { _id: workspaceId, isDeleted: { $ne: true }, name: regex },
        '_id name email role phone status'
      ).lean();
      if (owner) return { ambiguous: false, member: owner };
      return null;
    }

    if (members.length === 1) {
      return { ambiguous: false, member: members[0] };
    }

    // Multiple members matched: return ambiguous flag to ask for clarification
    return {
      ambiguous: true,
      candidateNames: members.map((m) => m.name),
      members
    };
  }

  /**
   * Get Task Summary Count Metrics
   */
  async getTaskSummary({ workspaceId, teamMemberId, status, priority }) {
    if (!workspaceId) throw new Error('Missing workspace security context.');

    await syncOverdueTasks(workspaceId);

    const filter = {
      workspaceId,
      isDeleted: { $ne: true }
    };

    if (teamMemberId) {
      filter.assignedTo = teamMemberId;
    }

    if (status) {
      const allowedStatuses = ['pending', 'completed', 'overdue', 'postponed', 'canceled'];
      if (allowedStatuses.includes(status.toLowerCase())) {
        filter.status = status.toLowerCase();
      }
    }

    if (priority) {
      const allowedPriorities = ['urgent', 'high', 'medium', 'low', 'primary', 'secondary'];
      if (allowedPriorities.includes(priority.toLowerCase())) {
        filter.priority = priority.toLowerCase();
      }
    }

    const total = await Task.countDocuments(filter);
    const pending = await Task.countDocuments({ ...filter, status: 'pending' });
    const overdue = await Task.countDocuments({ ...filter, status: 'overdue' });
    const completed = await Task.countDocuments({ ...filter, status: 'completed' });
    const postponed = await Task.countDocuments({ ...filter, status: 'postponed' });
    const canceled = await Task.countDocuments({ ...filter, status: 'canceled' });

    return {
      total,
      pending,
      overdue,
      completed,
      postponed,
      canceled
    };
  }

  /**
   * Query Tasks with strict backend filtering & isolation
   */
  async getTasks({ workspaceId, teamMemberId, status, priority, timeFrame, limit = 20 }) {
    if (!workspaceId) throw new Error('Missing workspace security context.');

    await syncOverdueTasks(workspaceId);

    const filter = {
      workspaceId,
      isDeleted: { $ne: true }
    };

    if (teamMemberId) {
      filter.assignedTo = teamMemberId;
    }

    if (status && status !== 'all') {
      const allowedStatuses = ['pending', 'completed', 'overdue', 'postponed', 'canceled'];
      if (allowedStatuses.includes(status.toLowerCase())) {
        filter.status = status.toLowerCase();
      }
    }

    if (priority && priority !== 'all') {
      const allowedPriorities = ['urgent', 'high', 'medium', 'low', 'primary', 'secondary'];
      if (allowedPriorities.includes(priority.toLowerCase())) {
        filter.priority = priority.toLowerCase();
      }
    }

    // Timeframe handling
    if (timeFrame) {
      const now = new Date();
      const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
      const endOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);

      if (timeFrame === 'today') {
        filter.dueAt = { $gte: startOfDay, $lte: endOfDay };
      } else if (timeFrame === 'tomorrow') {
        const startTomorrow = new Date(startOfDay);
        startTomorrow.setDate(startTomorrow.getDate() + 1);
        const endTomorrow = new Date(endOfDay);
        endTomorrow.setDate(endTomorrow.getDate() + 1);
        filter.dueAt = { $gte: startTomorrow, $lte: endTomorrow };
      } else if (timeFrame === 'this_week') {
        const endOfWeek = new Date(startOfDay);
        endOfWeek.setDate(endOfWeek.getDate() + 7);
        filter.dueAt = { $gte: startOfDay, $lte: endOfWeek };
      }
    }

    const safeLimit = Math.min(Math.max(1, parseInt(limit) || 20), 50);

    const rawTasks = await Task.find(filter)
      .populate('assignedTo', '_id name email role phone')
      .populate('createdBy', '_id name email')
      .sort({ dueAt: 1, createdAt: -1 })
      .limit(safeLimit)
      .lean();

    // Sanitize output fields
    return rawTasks.map((t) => ({
      taskId: t.taskId,
      title: t.title,
      description: t.description || '',
      assignedToName: t.assignedTo?.name || 'Unassigned',
      assignedToEmail: t.assignedTo?.email || '',
      createdByName: t.createdBy?.name || 'System',
      status: t.status,
      priority: t.priority,
      startAt: t.startAt,
      dueAt: t.dueAt,
      completedAt: t.completedAt || null,
      postponedUntil: t.postponedUntil || null
    }));
  }

  /**
   * Shortcut: Get overdue tasks
   */
  async getOverdueTasks({ workspaceId, teamMemberId, limit = 20 }) {
    return this.getTasks({ workspaceId, teamMemberId, status: 'overdue', limit });
  }

  /**
   * Shortcut: Get completed tasks
   */
  async getCompletedTasks({ workspaceId, teamMemberId, limit = 20 }) {
    return this.getTasks({ workspaceId, teamMemberId, status: 'completed', limit });
  }
}

module.exports = new TaskQueryTools();
