const { Task, TaskCounter, User, Template } = require('../models');
const taskNotificationService = require('../services/taskNotification.service');

/**
 * Helper to generate unique human-readable Task ID per workspace (e.g. TSK-000001)
 */
const generateTaskId = async (workspaceId) => {
  const counter = await TaskCounter.findOneAndUpdate(
    { workspaceId },
    { $inc: { seq: 1 } },
    { returnDocument: 'after', upsert: true }
  );
  return `TSK-${String(counter.seq).padStart(6, '0')}`;
};

/**
 * Helper to dynamically update overdue tasks for a workspace
 */
const updateOverdueTasks = async (workspaceId) => {
  const now = new Date();
  const overdueTasks = await Task.find({
    workspaceId,
    status: 'pending',
    dueAt: { $lt: now },
    isDeleted: { $ne: true }
  });

  if (overdueTasks.length > 0) {
    await Task.updateMany(
      { _id: { $in: overdueTasks.map(t => t._id) } },
      { $set: { status: 'overdue' } }
    );
    overdueTasks.forEach(t => {
      taskNotificationService.sendTaskOverdueNotification({ workspaceId, task: t }).catch(err => {
        console.error('[TASK NOTIF OVERDUE ERROR]', err.message);
      });
    });
  }
};

class TaskController {
  /**
   * Create a new task (Owner only)
   * POST /api/tasks
   */
  async createTask(req, res) {
    try {
      // Security: Only workspace owner can create tasks
      if (req.role !== 'user') {
        return res.status(403).json({
          success: false,
          message: 'Access denied. Only workspace owners can create tasks.',
          data: null
        });
      }

      const workspaceId = req.workspaceId;

      // Check if team management feature is enabled
      const owner = await User.findById(workspaceId);
      if (!owner || owner.featuresEnabled?.teamManagement === false) {
        return res.status(403).json({
          success: false,
          message: 'Access denied. Team Management is disabled for your workspace.',
          data: null
        });
      }

      const {
        title,
        description,
        assignedTo,
        startAt,
        dueAt,
        priority,
        assignedTemplateId,
        assignedTemplateParams
      } = req.body;

      if (!title || !title.trim()) {
        return res.status(400).json({
          success: false,
          message: 'Task title is required.',
          data: null
        });
      }

      if (title.trim().length > 200) {
        return res.status(400).json({
          success: false,
          message: 'Task title must not exceed 200 characters.',
          data: null
        });
      }

      if (!assignedTo) {
        return res.status(400).json({
          success: false,
          message: 'Task assignee (assignedTo) is required.',
          data: null
        });
      }

      // Verify assignedTo user exists in the same workspace
      const assigneeUser = await User.findOne({
        _id: assignedTo,
        workspaceId,
        isDeleted: { $ne: true }
      });

      if (!assigneeUser) {
        return res.status(400).json({
          success: false,
          message: 'Selected team member does not exist or does not belong to your workspace.',
          data: null
        });
      }

      if (!startAt || !dueAt) {
        return res.status(400).json({
          success: false,
          message: 'Both start date/time and due date/time are required.',
          data: null
        });
      }

      const startDate = new Date(startAt);
      const dueDate = new Date(dueAt);

      if (isNaN(startDate.getTime()) || isNaN(dueDate.getTime())) {
        return res.status(400).json({
          success: false,
          message: 'Invalid start date/time or due date/time format.',
          data: null
        });
      }

      if (dueDate < startDate) {
        return res.status(400).json({
          success: false,
          message: 'Due date/time must be greater than or equal to start date/time.',
          data: null
        });
      }

      const validPriorities = ['urgent', 'high', 'medium', 'low', 'primary', 'secondary'];
      const selectedPriority = priority && validPriorities.includes(priority.toLowerCase())
        ? priority.toLowerCase()
        : 'medium';

      const taskId = await generateTaskId(workspaceId);

      const newTask = new Task({
        taskId,
        workspaceId,
        title: title.trim(),
        description: description ? description.trim() : '',
        createdBy: req.userId,
        assignedTo: assigneeUser._id,
        startAt: startDate,
        dueAt: dueDate,
        status: 'pending',
        priority: selectedPriority,
        notifications: {
          assignedTemplateId: assignedTemplateId || undefined,
          assignedTemplateParams: assignedTemplateParams || undefined
        }
      });

      await newTask.save();

      // Asynchronously trigger WhatsApp Task Assigned Notification
      taskNotificationService.sendTaskAssignedNotification({
        workspaceId,
        task: newTask,
        assignee: assigneeUser,
        owner,
        overrideTemplateId: assignedTemplateId,
        assignedTemplateParams: assignedTemplateParams || undefined
      }).catch(err => {
        console.error('[TASK NOTIF ASYNC ERROR]', err.message);
      });

      const populatedTask = await Task.findById(newTask._id)
        .populate('assignedTo', '_id name email role phone')
        .populate('createdBy', '_id name email');

      return res.status(201).json({
        success: true,
        message: 'Task created successfully',
        data: { task: populatedTask }
      });
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: err.message,
        data: null
      });
    }
  }

  /**
   * Get all tasks (Workspace isolated)
   * GET /api/tasks
   * Owner: Sees all workspace tasks
   * Team Member (Agent): Sees ONLY tasks assigned to themselves
   */
  async getTasks(req, res) {
    try {
      const workspaceId = req.workspaceId;

      // Automatically update overdue status for workspace tasks
      await updateOverdueTasks(workspaceId);

      const { status, assignee, priority, search, page = 1, limit = 50 } = req.query;

      const filter = {
        workspaceId,
        isDeleted: { $ne: true }
      };

      // Security Enforcement based on Role
      if (req.role === 'agent') {
        // Team member MUST ONLY see tasks assigned to them
        filter.assignedTo = req.userId;
      } else if (req.role === 'user' && assignee) {
        // Owner can optionally filter by assignee
        filter.assignedTo = assignee;
      }

      if (status && status !== 'all') {
        const validStatuses = ['pending', 'completed', 'overdue', 'postponed', 'canceled'];
        if (validStatuses.includes(status.toLowerCase())) {
          filter.status = status.toLowerCase();
        }
      }

      if (priority && priority !== 'all') {
        const validPriorities = ['urgent', 'high', 'medium', 'low', 'primary', 'secondary'];
        if (validPriorities.includes(priority.toLowerCase())) {
          filter.priority = priority.toLowerCase();
        }
      }

      if (search && search.trim()) {
        const searchRegex = new RegExp(search.trim(), 'i');
        filter.$or = [
          { title: searchRegex },
          { description: searchRegex },
          { taskId: searchRegex }
        ];
      }

      const parsedPage = Math.max(1, parseInt(page));
      const parsedLimit = Math.max(1, parseInt(limit));
      const skip = (parsedPage - 1) * parsedLimit;

      const totalCount = await Task.countDocuments(filter);
      const tasks = await Task.find(filter)
        .populate('assignedTo', '_id name email role phone')
        .populate('createdBy', '_id name email')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(parsedLimit);

      // Compute summary metrics for UI header tabs
      const summaryFilter = { workspaceId, isDeleted: { $ne: true } };
      if (req.role === 'agent') {
        summaryFilter.assignedTo = req.userId;
      }

      const totalTasks = await Task.countDocuments(summaryFilter);
      const pendingCount = await Task.countDocuments({ ...summaryFilter, status: 'pending' });
      const completedCount = await Task.countDocuments({ ...summaryFilter, status: 'completed' });
      const overdueCount = await Task.countDocuments({ ...summaryFilter, status: 'overdue' });
      const postponedCount = await Task.countDocuments({ ...summaryFilter, status: 'postponed' });

      return res.json({
        success: true,
        message: 'Tasks fetched successfully',
        data: {
          tasks,
          pagination: {
            total: totalCount,
            page: parsedPage,
            limit: parsedLimit,
            pages: Math.ceil(totalCount / parsedLimit)
          },
          summary: {
            total: totalTasks,
            pending: pendingCount,
            completed: completedCount,
            overdue: overdueCount,
            postponed: postponedCount
          }
        }
      });
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: err.message,
        data: null
      });
    }
  }

  /**
   * Get single task by ID
   * GET /api/tasks/:id
   */
  async getTaskById(req, res) {
    try {
      const workspaceId = req.workspaceId;
      const taskId = req.params.id;

      await updateOverdueTasks(workspaceId);

      const filter = {
        _id: taskId,
        workspaceId,
        isDeleted: { $ne: true }
      };

      if (req.role === 'agent') {
        filter.assignedTo = req.userId;
      }

      const task = await Task.findOne(filter)
        .populate('assignedTo', '_id name email role phone')
        .populate('createdBy', '_id name email');

      if (!task) {
        return res.status(404).json({
          success: false,
          message: 'Task not found or access denied.',
          data: null
        });
      }

      return res.json({
        success: true,
        message: 'Task details fetched successfully',
        data: { task }
      });
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: err.message,
        data: null
      });
    }
  }

  /**
   * Update task details / status
   * PUT /api/tasks/:id
   */
  async updateTask(req, res) {
    try {
      const workspaceId = req.workspaceId;
      const taskId = req.params.id;

      const task = await Task.findOne({
        _id: taskId,
        workspaceId,
        isDeleted: { $ne: true }
      });

      if (!task) {
        return res.status(404).json({
          success: false,
          message: 'Task not found.',
          data: null
        });
      }

      const prevStatus = task.status;
      const prevAssigneeId = task.assignedTo.toString();
      let newAssigneeUser = null;

      // Authorization Check
      if (req.role === 'agent') {
        // Agent can only update their own assigned task
        if (task.assignedTo.toString() !== req.userId.toString()) {
          return res.status(403).json({
            success: false,
            message: 'Access denied. You can only update tasks assigned to you.',
            data: null
          });
        }

        // Agent can only update status/completed/postponed
        const { status, postponedUntil } = req.body;
        if (status) {
          const allowedStatus = ['pending', 'completed', 'postponed'];
          if (!allowedStatus.includes(status.toLowerCase())) {
            return res.status(400).json({
              success: false,
              message: 'Team members can only set status to pending, completed, or postponed.',
              data: null
            });
          }
          task.status = status.toLowerCase();
          if (task.status === 'completed') {
            task.completedAt = new Date();
          } else if (task.status === 'postponed' && postponedUntil) {
            const pDate = new Date(postponedUntil);
            if (!isNaN(pDate.getTime())) {
              task.postponedUntil = pDate;
              task.dueAt = pDate;
            }
          }
        }
      } else if (req.role === 'user') {
        // Owner full update
        const { title, description, assignedTo, startAt, dueAt, priority, status, postponedUntil } = req.body;

        if (title !== undefined) {
          if (!title.trim()) {
            return res.status(400).json({ success: false, message: 'Task title cannot be empty.' });
          }
          if (title.trim().length > 200) {
            return res.status(400).json({ success: false, message: 'Task title must not exceed 200 characters.' });
          }
          task.title = title.trim();
        }

        if (description !== undefined) {
          task.description = description.trim();
        }

        if (assignedTo !== undefined && assignedTo !== task.assignedTo.toString()) {
          const assigneeUser = await User.findOne({
            _id: assignedTo,
            workspaceId,
            isDeleted: { $ne: true }
          });
          if (!assigneeUser) {
            return res.status(400).json({ success: false, message: 'Selected team member does not exist in workspace.' });
          }
          task.assignedTo = assigneeUser._id;
          newAssigneeUser = assigneeUser;
        }

        let newStartAt = task.startAt;
        let newDueAt = task.dueAt;

        if (startAt !== undefined) {
          const startDate = new Date(startAt);
          if (isNaN(startDate.getTime())) {
            return res.status(400).json({ success: false, message: 'Invalid start date.' });
          }
          newStartAt = startDate;
        }

        if (dueAt !== undefined) {
          const dueDate = new Date(dueAt);
          if (isNaN(dueDate.getTime())) {
            return res.status(400).json({ success: false, message: 'Invalid due date.' });
          }
          newDueAt = dueDate;
        }

        if (newDueAt < newStartAt) {
          return res.status(400).json({ success: false, message: 'Due date must be after or equal to start date.' });
        }

        task.startAt = newStartAt;
        task.dueAt = newDueAt;

        if (priority !== undefined) {
          const validPriorities = ['urgent', 'high', 'medium', 'low', 'primary', 'secondary'];
          if (validPriorities.includes(priority.toLowerCase())) {
            task.priority = priority.toLowerCase();
          }
        }

        if (status !== undefined) {
          const validStatuses = ['pending', 'completed', 'overdue', 'postponed', 'canceled'];
          if (validStatuses.includes(status.toLowerCase())) {
            task.status = status.toLowerCase();
            if (task.status === 'completed') {
              task.completedAt = new Date();
            } else if (task.status === 'canceled') {
              task.canceledAt = new Date();
            } else if (task.status === 'postponed' && postponedUntil) {
              const pDate = new Date(postponedUntil);
              if (!isNaN(pDate.getTime())) {
                task.postponedUntil = pDate;
                task.dueAt = pDate;
              }
            }
          }
        }
      }

      await task.save();

      // Trigger notification if newly marked completed
      if (task.status === 'completed' && prevStatus !== 'completed') {
        taskNotificationService.sendTaskCompletedNotification({
          workspaceId,
          task,
          completedBy: null,
          owner: null
        }).catch(err => {
          console.error('[TASK NOTIF COMPLETED ERROR]', err.message);
        });
      }

      // Trigger notification if assignee changed
      if (task.assignedTo.toString() !== prevAssigneeId) {
        taskNotificationService.sendTaskAssignedNotification({
          workspaceId,
          task,
          assignee: newAssigneeUser || null,
          owner: null
        }).catch(err => {
          console.error('[TASK NOTIF REASSIGN ERROR]', err.message);
        });
      }

      const populatedTask = await Task.findById(task._id)
        .populate('assignedTo', '_id name email role phone')
        .populate('createdBy', '_id name email');

      return res.json({
        success: true,
        message: 'Task updated successfully',
        data: { task: populatedTask }
      });
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: err.message,
        data: null
      });
    }
  }

  /**
   * Mark task as completed
   * PATCH /api/tasks/:id/complete
   */
  async completeTask(req, res) {
    try {
      const workspaceId = req.workspaceId;
      const taskId = req.params.id;

      const task = await Task.findOne({
        _id: taskId,
        workspaceId,
        isDeleted: { $ne: true }
      });

      if (!task) {
        return res.status(404).json({ success: false, message: 'Task not found.' });
      }

      if (req.role === 'agent' && task.assignedTo.toString() !== req.userId.toString()) {
        return res.status(403).json({ success: false, message: 'Access denied. You can only complete your own assigned tasks.' });
      }

      task.status = 'completed';
      task.completedAt = new Date();
      await task.save();

      // Asynchronously trigger WhatsApp Task Completed Notification to Owner
      taskNotificationService.sendTaskCompletedNotification({
        workspaceId,
        task,
        completedBy: null,
        owner: null
      }).catch(err => {
        console.error('[TASK NOTIF COMPLETED ERROR]', err.message);
      });

      const populatedTask = await Task.findById(task._id)
        .populate('assignedTo', '_id name email role phone')
        .populate('createdBy', '_id name email');

      return res.json({
        success: true,
        message: 'Task marked as completed',
        data: { task: populatedTask }
      });
    } catch (err) {
      return res.status(500).json({ success: false, message: err.message });
    }
  }

  /**
   * Postpone task
   * PATCH /api/tasks/:id/postpone
   */
  async postponeTask(req, res) {
    try {
      const workspaceId = req.workspaceId;
      const taskId = req.params.id;
      const { postponedUntil } = req.body;

      if (!postponedUntil) {
        return res.status(400).json({ success: false, message: 'Postponed until date/time is required.' });
      }

      const pDate = new Date(postponedUntil);
      if (isNaN(pDate.getTime())) {
        return res.status(400).json({ success: false, message: 'Invalid postponed date/time format.' });
      }

      const task = await Task.findOne({
        _id: taskId,
        workspaceId,
        isDeleted: { $ne: true }
      });

      if (!task) {
        return res.status(404).json({ success: false, message: 'Task not found.' });
      }

      if (req.role === 'agent' && task.assignedTo.toString() !== req.userId.toString()) {
        return res.status(403).json({ success: false, message: 'Access denied. You can only postpone your own assigned tasks.' });
      }

      task.status = 'postponed';
      task.postponedUntil = pDate;
      task.dueAt = pDate;
      await task.save();

      const populatedTask = await Task.findById(task._id)
        .populate('assignedTo', '_id name email role phone')
        .populate('createdBy', '_id name email');

      return res.json({
        success: true,
        message: 'Task postponed successfully',
        data: { task: populatedTask }
      });
    } catch (err) {
      return res.status(500).json({ success: false, message: err.message });
    }
  }

  /**
   * Cancel task (Owner only)
   * PATCH /api/tasks/:id/cancel
   */
  async cancelTask(req, res) {
    try {
      if (req.role !== 'user') {
        return res.status(403).json({ success: false, message: 'Access denied. Only workspace owners can cancel tasks.' });
      }

      const workspaceId = req.workspaceId;
      const taskId = req.params.id;

      const task = await Task.findOne({
        _id: taskId,
        workspaceId,
        isDeleted: { $ne: true }
      });

      if (!task) {
        return res.status(404).json({ success: false, message: 'Task not found.' });
      }

      task.status = 'canceled';
      task.canceledAt = new Date();
      await task.save();

      const populatedTask = await Task.findById(task._id)
        .populate('assignedTo', '_id name email role phone')
        .populate('createdBy', '_id name email');

      return res.json({
        success: true,
        message: 'Task canceled successfully',
        data: { task: populatedTask }
      });
    } catch (err) {
      return res.status(500).json({ success: false, message: err.message });
    }
  }

  /**
   * Delete task (Owner only)
   * DELETE /api/tasks/:id
   */
  async deleteTask(req, res) {
    try {
      if (req.role !== 'user') {
        return res.status(403).json({ success: false, message: 'Access denied. Only workspace owners can delete tasks.' });
      }

      const workspaceId = req.workspaceId;
      const taskId = req.params.id;

      const task = await Task.findOne({
        _id: taskId,
        workspaceId,
        isDeleted: { $ne: true }
      });

      if (!task) {
        return res.status(404).json({ success: false, message: 'Task not found.' });
      }

      task.isDeleted = true;
      await task.save();

      return res.json({
        success: true,
        message: 'Task deleted successfully',
        data: null
      });
    } catch (err) {
      return res.status(500).json({ success: false, message: err.message });
    }
  }

  /**
   * Get WhatsApp Task Notification Settings
   * GET /api/tasks/settings/notifications
   */
  async getNotificationSettings(req, res) {
    try {
      const workspaceId = req.workspaceId;
      const owner = await User.findById(workspaceId);
      if (!owner) {
        return res.status(404).json({ success: false, message: 'Workspace owner not found.' });
      }

      const notifData = owner.taskNotifications || {
        enabled: true,
        sendMode: 'template',
        notifyAssigneeOnCreate: true,
        assignedTemplateId: null,
        assignedTemplateName: '',
        notifyOwnerOnComplete: true,
        completedTemplateId: null,
        completedTemplateName: '',
        notifyOwnerOnOverdue: false,
        overdueTemplateId: null,
        overdueTemplateName: '',
        customOwnerPhone: ''
      };

      return res.json({
        success: true,
        data: {
          settings: notifData,
          taskNotifications: notifData,
          ownerProfilePhone: owner.phone || ''
        }
      });
    } catch (err) {
      return res.status(500).json({ success: false, message: err.message });
    }
  }

  /**
   * Update WhatsApp Task Notification Settings
   * PUT /api/tasks/settings/notifications
   */
  async updateNotificationSettings(req, res) {
    try {
      if (req.role !== 'user') {
        return res.status(403).json({ success: false, message: 'Access denied. Only workspace owners can update notification settings.' });
      }

      const workspaceId = req.workspaceId;
      const owner = await User.findById(workspaceId);
      if (!owner) {
        return res.status(404).json({ success: false, message: 'Workspace owner not found.' });
      }

      const {
        enabled,
        sendMode,
        notifyAssigneeOnCreate,
        assignedTemplateId,
        assignedTemplateName,
        notifyOwnerOnComplete,
        completedTemplateId,
        completedTemplateName,
        notifyOwnerOnOverdue,
        overdueTemplateId,
        overdueTemplateName,
        customOwnerPhone
      } = req.body;

      owner.taskNotifications = {
        enabled: enabled !== undefined ? !!enabled : (owner.taskNotifications?.enabled ?? true),
        sendMode: sendMode || owner.taskNotifications?.sendMode || 'template',
        notifyAssigneeOnCreate: notifyAssigneeOnCreate !== undefined ? !!notifyAssigneeOnCreate : (owner.taskNotifications?.notifyAssigneeOnCreate ?? true),
        assignedTemplateId: assignedTemplateId || null,
        assignedTemplateName: assignedTemplateName || '',
        notifyOwnerOnComplete: notifyOwnerOnComplete !== undefined ? !!notifyOwnerOnComplete : (owner.taskNotifications?.notifyOwnerOnComplete ?? true),
        completedTemplateId: completedTemplateId || null,
        completedTemplateName: completedTemplateName || '',
        notifyOwnerOnOverdue: notifyOwnerOnOverdue !== undefined ? !!notifyOwnerOnOverdue : (owner.taskNotifications?.notifyOwnerOnOverdue ?? false),
        overdueTemplateId: overdueTemplateId || null,
        overdueTemplateName: overdueTemplateName || '',
        customOwnerPhone: customOwnerPhone !== undefined ? customOwnerPhone.trim() : (owner.taskNotifications?.customOwnerPhone || '')
      };

      await owner.save();

      return res.json({
        success: true,
        message: 'Task WhatsApp notification settings updated successfully',
        data: {
          settings: owner.taskNotifications,
          taskNotifications: owner.taskNotifications,
          ownerProfilePhone: owner.phone || ''
        }
      });
    } catch (err) {
      return res.status(500).json({ success: false, message: err.message });
    }
  }
}

module.exports = new TaskController();
