const { User, Task, Setting, Template } = require('../models');
const templateMessageService = require('./templateMessage.service');
const metaWhatsAppService = require('./metaWhatsApp.service');
const { normalizePhone } = require('../utils/phoneNormalizer');
const logger = require('../utils/logger');

/**
 * Format a Date object to readable Indian Standard Time string
 */
function formatDateTime(date) {
  if (!date) return 'N/A';
  try {
    const d = new Date(date);
    if (isNaN(d.getTime())) return 'N/A';
    return d.toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    });
  } catch (_) {
    return String(date);
  }
}

/**
 * Format priority with badge emoji
 */
function formatPriority(priority) {
  const p = String(priority || 'medium').toLowerCase();
  switch (p) {
    case 'urgent': return '🔴 Urgent';
    case 'high': return '🟠 High';
    case 'medium': return '🟡 Medium';
    case 'low': return '🟢 Low';
    case 'primary': return '🔵 Primary';
    case 'secondary': return '⚪ Secondary';
    default: return p.toUpperCase();
  }
}

class TaskNotificationService {
  /**
   * Send WhatsApp notification to Assignee when a task is created or re-assigned
   */
  async sendTaskAssignedNotification({ workspaceId, task, assignee, owner, overrideTemplateId, assignedTemplateParams }) {
    try {
      if (!workspaceId || !task) return;

      // Fetch owner if not fully populated
      let ownerDoc = owner;
      if (!ownerDoc || !ownerDoc.taskNotifications) {
        ownerDoc = await User.findById(workspaceId);
      }

      const notifConfig = ownerDoc?.taskNotifications || {};
      if (notifConfig.enabled === false || notifConfig.notifyAssigneeOnCreate === false) {
        logger.info(`[TASK NOTIF] Assignee notification skipped for task ${task.taskId}: notifications disabled.`);
        return;
      }

      // Fetch assignee if not fully populated
      let assigneeDoc = assignee;
      if (!assigneeDoc || !assigneeDoc.phone) {
        assigneeDoc = await User.findById(task.assignedTo);
      }

      if (!assigneeDoc || !assigneeDoc.phone) {
        logger.warn(`[TASK NOTIF] Cannot notify assignee for task ${task.taskId}: Assignee phone number missing.`);
        return;
      }

      const rawPhone = assigneeDoc.phone;
      const cleanPhone = normalizePhone(rawPhone);
      if (!cleanPhone) {
        logger.warn(`[TASK NOTIF] Invalid assignee phone ${rawPhone} for task ${task.taskId}.`);
        return;
      }

      const setting = await Setting.findOne({ userId: workspaceId });
      if (!setting || !setting.phoneNumberId || !setting.accessToken) {
        logger.warn(`[TASK NOTIF] Meta WhatsApp credentials missing in Setting for workspace ${workspaceId}.`);
        return;
      }

      // Determine template ID: per-task override > task saved template > workspace default
      const targetTemplateId = overrideTemplateId || task.notifications?.assignedTemplateId || notifConfig.assignedTemplateId;
      let templateDoc = null;

      if (targetTemplateId && notifConfig.sendMode !== 'direct_text') {
        templateDoc = await Template.findOne({ _id: targetTemplateId, userId: workspaceId });
      }

      const formattedStart = formatDateTime(task.startAt);
      const formattedDue = formatDateTime(task.dueAt);
      const priorityText = formatPriority(task.priority);
      const ownerName = ownerDoc?.name || 'Workspace Owner';
      const assigneeName = assigneeDoc?.name || 'Team Member';

      // 1. Send via approved Meta Template if template is available
      if (templateDoc && (templateDoc.status === 'APPROVED' || templateDoc.metaStatus === 'APPROVED')) {
        logger.info(`[TASK NOTIF] Sending task assigned template "${templateDoc.name}" to assignee ${cleanPhone}...`);

        // Find variables in template body
        const bodyMatches = (templateDoc.body || '').match(/\{\{([a-zA-Z0-9_]+)\}\}/g) || [];
        const bodyVarKeys = [];
        bodyMatches.forEach(m => {
          const k = m.replace(/[\{\}]/g, '').trim();
          if (!bodyVarKeys.includes(k)) bodyVarKeys.push(k);
        });

        // Resolve parameters from owner's custom mappings or smart defaults
        const customMappings = assignedTemplateParams || task.notifications?.assignedTemplateParams || {};

        const defaultOrder = [
          'assignee_name', // 1: Team Member (Assignee Name)
          'task_title',    // 2: Task Title
          'description',   // 3: Task Description
          'due_date',      // 4: Due Date & Time
          'priority',      // 5: Task Priority
          'task_id',       // 6: Task ID
          'start_date',    // 7: Start Date & Time
          'owner_name'     // 8: Owner Name
        ];

        const resolveParamValue = (key, index) => {
          const mapping = customMappings[key] || customMappings[String(index + 1)] || customMappings[index];
          let source = 'assignee_name';
          let customVal = '';

          if (mapping) {
            if (typeof mapping === 'string') {
              source = mapping;
            } else if (typeof mapping === 'object') {
              source = mapping.source || mapping.type || 'assignee_name';
              customVal = mapping.customValue || mapping.value || '';
            }
          } else {
            // Smart positional default matching UI priority order
            const num = Number(key);
            const sourceIdx = (!isNaN(num) && num >= 1) ? num - 1 : index;
            source = defaultOrder[sourceIdx] || 'custom';
          }

          switch (source) {
            case 'assignee_name': return assigneeName;
            case 'task_title': return task.title || '';
            case 'description': return task.description || '';
            case 'due_date': return formattedDue;
            case 'priority': return priorityText;
            case 'task_id': return task.taskId || 'TSK-00000';
            case 'start_date': return formattedStart;
            case 'owner_name': return ownerName;
            case 'custom': return customVal || '';
            default: return customVal || source || '';
          }
        };

        const bodyParams = bodyVarKeys.map((key, index) => String(resolveParamValue(key, index) || ''));

        // Handle header parameter if header has variable
        let headerParam = null;
        if (templateDoc.header && templateDoc.header.type === 'TEXT') {
          const headerMatches = (templateDoc.header.text || '').match(/\{\{([a-zA-Z0-9_]+)\}\}/g);
          if (headerMatches && headerMatches.length > 0) {
            headerParam = String(resolveParamValue('header_1', 0) || task.title || '');
          }
        }

        await templateMessageService.sendTemplateMessageHelper({
          userId: workspaceId,
          phone: cleanPhone,
          templateId: templateDoc._id,
          bodyParams,
          headerParam
        });

        await Task.updateOne(
          { _id: task._id },
          {
            $set: {
              'notifications.assigneeNotified': true,
              'notifications.assigneeNotifiedAt': new Date(),
              'notifications.assignedTemplateId': templateDoc._id,
              'notifications.lastDeliveryError': null
            }
          }
        );
        logger.info(`[TASK NOTIF] Successfully dispatched task assigned template for ${task.taskId} to ${cleanPhone}.`);
        return;
      }

      // 2. Fallback to direct formatted WhatsApp text message
      logger.info(`[TASK NOTIF] Sending direct formatted task assigned text message to assignee ${cleanPhone}...`);
      const textMessage = [
        `📋 *New Task Assigned*`,
        `Hello *${assigneeName}*, a new task has been assigned to you by *${ownerName}*.`,
        ``,
        `📌 *Task ID:* ${task.taskId}`,
        `📝 *Title:* ${task.title}`,
        `⚡ *Priority:* ${priorityText}`,
        `📅 *Start:* ${formattedStart}`,
        `⏰ *Due Date:* ${formattedDue}`,
        ``,
        `📄 *Details:*`,
        `${task.description ? task.description.trim() : 'No additional details provided.'}`,
        ``,
        `👉 Please log in to your CRM dashboard to view and manage this task.`
      ].join('\n');

      await metaWhatsAppService.sendDirectMessage({
        setting,
        phone: cleanPhone,
        type: 'text',
        content: textMessage,
        userId: workspaceId
      });

      await Task.updateOne(
        { _id: task._id },
        {
          $set: {
            'notifications.assigneeNotified': true,
            'notifications.assigneeNotifiedAt': new Date(),
            'notifications.lastDeliveryError': null
          }
        }
      );
      logger.info(`[TASK NOTIF] Successfully dispatched task assigned text message for ${task.taskId} to ${cleanPhone}.`);
    } catch (err) {
      logger.error(`[TASK NOTIF ERROR] Failed to send task assigned notification for task ${task?.taskId}: ${err.message}`);
      if (task?._id) {
        await Task.updateOne(
          { _id: task._id },
          { $set: { 'notifications.lastDeliveryError': err.message } }
        ).catch(() => {});
      }
    }
  }

  /**
   * Send WhatsApp notification to Workspace Owner when a task is marked as completed
   */
  async sendTaskCompletedNotification({ workspaceId, task, completedBy, owner }) {
    try {
      if (!workspaceId || !task) return;

      // Fetch owner if not fully populated
      let ownerDoc = owner;
      if (!ownerDoc || !ownerDoc.taskNotifications) {
        ownerDoc = await User.findById(workspaceId);
      }

      const notifConfig = ownerDoc?.taskNotifications || {};
      if (notifConfig.enabled === false || notifConfig.notifyOwnerOnComplete === false) {
        logger.info(`[TASK NOTIF] Owner completion notification skipped for task ${task.taskId}: notifications disabled.`);
        return;
      }

      // Resolve owner phone: custom phone overrides profile phone
      const targetPhone = (notifConfig.customOwnerPhone && notifConfig.customOwnerPhone.trim())
        ? notifConfig.customOwnerPhone.trim()
        : ownerDoc?.phone;

      if (!targetPhone) {
        logger.warn(`[TASK NOTIF] Cannot notify owner for completed task ${task.taskId}: Owner phone number not found in profile or settings.`);
        return;
      }

      const cleanPhone = normalizePhone(targetPhone);
      if (!cleanPhone) {
        logger.warn(`[TASK NOTIF] Invalid owner phone ${targetPhone} for task ${task.taskId}.`);
        return;
      }

      const setting = await Setting.findOne({ userId: workspaceId });
      if (!setting || !setting.phoneNumberId || !setting.accessToken) {
        logger.warn(`[TASK NOTIF] Meta WhatsApp credentials missing in Setting for workspace ${workspaceId}.`);
        return;
      }

      // Fetch completedBy team member if needed
      let completedByDoc = completedBy;
      if (!completedByDoc || !completedByDoc.name) {
        completedByDoc = await User.findById(task.assignedTo);
      }

      const completedByName = completedByDoc?.name || 'Team Member';
      const completedByPhone = completedByDoc?.phone || '';
      const ownerName = ownerDoc?.name || 'Workspace Owner';
      const formattedCompletedAt = formatDateTime(task.completedAt || new Date());
      const priorityText = formatPriority(task.priority);

      // Determine template ID for completion
      const targetTemplateId = notifConfig.completedTemplateId;
      let templateDoc = null;

      if (targetTemplateId && notifConfig.sendMode !== 'direct_text') {
        templateDoc = await Template.findOne({ _id: targetTemplateId, userId: workspaceId });
      }

      // 1. Send via approved Meta Template if template is available
      if (templateDoc && (templateDoc.status === 'APPROVED' || templateDoc.metaStatus === 'APPROVED')) {
        logger.info(`[TASK NOTIF] Sending task completed template "${templateDoc.name}" to owner ${cleanPhone}...`);

        const bodyParams = [
          ownerName,
          task.taskId,
          task.title,
          completedByName,
          formattedCompletedAt
        ];

        await templateMessageService.sendTemplateMessageHelper({
          userId: workspaceId,
          phone: cleanPhone,
          templateId: templateDoc._id,
          bodyParams,
          headerParam: null
        });

        await Task.updateOne(
          { _id: task._id },
          {
            $set: {
              'notifications.ownerNotifiedOnComplete': true,
              'notifications.ownerNotifiedOnCompleteAt': new Date()
            }
          }
        );
        logger.info(`[TASK NOTIF] Successfully dispatched task completed template for ${task.taskId} to owner ${cleanPhone}.`);
        return;
      }

      // 2. Fallback to direct formatted WhatsApp text message
      logger.info(`[TASK NOTIF] Sending direct formatted task completed text message to owner ${cleanPhone}...`);
      const textMessage = [
        `✅ *Task Completed!*`,
        `Hello *${ownerName}*, your team member *${completedByName}* has marked a task as completed.`,
        ``,
        `📌 *Task ID:* ${task.taskId}`,
        `📝 *Title:* ${task.title}`,
        `⚡ *Priority:* ${priorityText}`,
        `👤 *Completed By:* ${completedByName}${completedByPhone ? ` (${completedByPhone})` : ''}`,
        `⏱️ *Completed At:* ${formattedCompletedAt}`,
        ``,
        `👉 You can review the completed task in your CRM Tasks Dashboard.`
      ].join('\n');

      await metaWhatsAppService.sendDirectMessage({
        setting,
        phone: cleanPhone,
        type: 'text',
        content: textMessage,
        userId: workspaceId
      });

      await Task.updateOne(
        { _id: task._id },
        {
          $set: {
            'notifications.ownerNotifiedOnComplete': true,
            'notifications.ownerNotifiedOnCompleteAt': new Date()
          }
        }
      );
      logger.info(`[TASK NOTIF] Successfully dispatched task completed text message for ${task.taskId} to owner ${cleanPhone}.`);
    } catch (err) {
      logger.error(`[TASK NOTIF ERROR] Failed to send task completed notification for task ${task?.taskId}: ${err.message}`);
    }
  }

  /**
   * Send WhatsApp notification to Workspace Owner & Assignee when a task becomes overdue
   */
  async sendTaskOverdueNotification({ workspaceId, task, owner, assignee }) {
    try {
      if (!workspaceId || !task) return;

      let ownerDoc = owner;
      if (!ownerDoc || !ownerDoc.taskNotifications) {
        ownerDoc = await User.findById(workspaceId);
      }

      const notifConfig = ownerDoc?.taskNotifications || {};
      if (notifConfig.enabled === false || notifConfig.notifyOwnerOnOverdue === false) {
        return;
      }

      const targetPhone = (notifConfig.customOwnerPhone && notifConfig.customOwnerPhone.trim())
        ? notifConfig.customOwnerPhone.trim()
        : ownerDoc?.phone;

      if (!targetPhone) return;
      const cleanPhone = normalizePhone(targetPhone);
      if (!cleanPhone) return;

      const setting = await Setting.findOne({ userId: workspaceId });
      if (!setting || !setting.phoneNumberId || !setting.accessToken) return;

      let assigneeDoc = assignee;
      if (!assigneeDoc || !assigneeDoc.name) {
        assigneeDoc = await User.findById(task.assignedTo);
      }

      const assigneeName = assigneeDoc?.name || 'Team Member';
      const formattedDue = formatDateTime(task.dueAt);
      const ownerName = ownerDoc?.name || 'Workspace Owner';

      // Check overdue template
      const targetTemplateId = notifConfig.overdueTemplateId;
      let templateDoc = null;
      if (targetTemplateId && notifConfig.sendMode !== 'direct_text') {
        templateDoc = await Template.findOne({ _id: targetTemplateId, userId: workspaceId });
      }

      if (templateDoc && (templateDoc.status === 'APPROVED' || templateDoc.metaStatus === 'APPROVED')) {
        const bodyParams = [
          task.taskId,
          task.title,
          assigneeName,
          formattedDue
        ];

        await templateMessageService.sendTemplateMessageHelper({
          userId: workspaceId,
          phone: cleanPhone,
          templateId: templateDoc._id,
          bodyParams
        });
      } else {
        const textMessage = [
          `⚠️ *Task Overdue Alert*`,
          `Hello *${ownerName}*, the following task has crossed its deadline and is currently pending:`,
          ``,
          `📌 *Task ID:* ${task.taskId}`,
          `📝 *Title:* ${task.title}`,
          `👤 *Assigned To:* ${assigneeName}`,
          `⏰ *Was Due At:* ${formattedDue}`,
          ``,
          `👉 Please follow up or reschedule this task in the CRM.`
        ].join('\n');

        await metaWhatsAppService.sendDirectMessage({
          setting,
          phone: cleanPhone,
          type: 'text',
          content: textMessage,
          userId: workspaceId
        });
      }

      await Task.updateOne(
        { _id: task._id },
        {
          $set: {
            'notifications.ownerNotifiedOnOverdue': true,
            'notifications.ownerNotifiedOnOverdueAt': new Date()
          }
        }
      );
    } catch (err) {
      logger.error(`[TASK NOTIF ERROR] Failed to send overdue alert for ${task?.taskId}: ${err.message}`);
    }
  }

  /**
   * Scan and flag overdue tasks across all active workspaces and notify owners
   */
  async checkAllOverdueTasks() {
    try {
      const now = new Date();
      const overdueTasks = await Task.find({
        status: 'pending',
        dueAt: { $lt: now },
        isDeleted: { $ne: true }
      });

      if (!overdueTasks || overdueTasks.length === 0) return;

      for (const t of overdueTasks) {
        t.status = 'overdue';
        await t.save();
        await this.sendTaskOverdueNotification({ workspaceId: t.workspaceId, task: t }).catch(err => {
          logger.error(`[TASK NOTIF OVERDUE ERROR for ${t.taskId}]: ${err.message}`);
        });
      }
    } catch (err) {
      logger.error(`[TASK NOTIF OVERDUE SCAN ERROR]: ${err.message}`);
    }
  }

  /**
   * Start recurring background worker to check overdue tasks periodically
   */
  startOverdueTaskWorker() {
    if (this._overdueInterval) return;

    // Scan every 5 minutes
    this._overdueInterval = setInterval(() => {
      this.checkAllOverdueTasks().catch(err => {
        logger.error(`[TASK OVERDUE WORKER INTERVAL ERROR]: ${err.message}`);
      });
    }, 5 * 60 * 1000);

    // Initial check after 10 seconds of server boot
    setTimeout(() => {
      this.checkAllOverdueTasks().catch(err => {
        logger.error(`[TASK OVERDUE INITIAL CHECK ERROR]: ${err.message}`);
      });
    }, 10000);

    logger.info('[TASK OVERDUE WORKER] Task overdue worker started (5m interval)');
  }
}

module.exports = new TaskNotificationService();
