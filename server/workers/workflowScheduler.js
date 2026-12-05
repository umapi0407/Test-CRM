const { Workflow } = require('../models');
const outboundRunner = require('../services/workflowOutboundRunner');
const logger = require('../utils/logger');

/**
 * Calculates exact epoch ms for a given date (YYYY-MM-DD) and time (HH:mm) in a specific timezone
 */
function getScheduleTargetEpoch(dateStr, timeStr, timeZone = 'Asia/Kolkata') {
  if (!dateStr || !timeStr) return null;
  const dateParts = dateStr.split('-').map(Number);
  const timeParts = timeStr.split(':').map(Number);
  if (dateParts.length < 3 || timeParts.length < 2) return null;

  const [year, month, day] = dateParts;
  const [hour, minute] = timeParts;
  if (isNaN(year) || isNaN(month) || isNaN(day) || isNaN(hour) || isNaN(minute)) return null;

  try {
    const tempDate = new Date(Date.UTC(year, month - 1, day, hour, minute));
    const utcDate = new Date(tempDate.toLocaleString('en-US', { timeZone: 'UTC' }));
    const tzDate = new Date(tempDate.toLocaleString('en-US', { timeZone }));
    const offset = tzDate.getTime() - utcDate.getTime();
    return tempDate.getTime() - offset;
  } catch (err) {
    // Fallback if invalid timezone string
    return new Date(`${dateStr}T${timeStr}:00`).getTime();
  }
}

/**
 * Extracts current YMD, HH:mm, dayOfWeek, and dateOfMonth in a specific timezone
 */
function getNowInTimezone(timeZone = 'Asia/Kolkata') {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    });
    const parts = formatter.formatToParts(new Date());
    const map = {};
    for (const p of parts) {
      if (p.type !== 'literal') map[p.type] = p.value;
    }
    const ymd = `${map.year}-${map.month}-${map.day}`;
    const time = `${map.hour}:${map.minute}`;

    const tzDate = new Date(new Date().toLocaleString('en-US', { timeZone }));
    const dayOfWeek = tzDate.getDay();
    const dateOfMonth = tzDate.getDate();

    return {
      ymd,
      time,
      dayOfWeek,
      dateOfMonth,
      hour: parseInt(map.hour, 10),
      minute: parseInt(map.minute, 10)
    };
  } catch (err) {
    const now = new Date();
    const ymd = now.toISOString().split('T')[0];
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
    return {
      ymd,
      time,
      dayOfWeek: now.getDay(),
      dateOfMonth: now.getDate(),
      hour: now.getHours(),
      minute: now.getMinutes()
    };
  }
}

class WorkflowScheduler {
  constructor() {
    this.io = null;
    this.intervalId = null;
    this.isChecking = false;
    this.inFlightRuns = new Set(); // Prevent concurrent double-runs for same workflow
  }

  /**
   * Start the scheduler polling loop
   */
  start(io) {
    this.io = io;
    logger.info('[WORKFLOW SCHEDULER] Initializing resilient scheduler loop (15-second polling)...');

    // Run first check 5 seconds after startup to pick up any due jobs
    setTimeout(() => {
      this.checkScheduledWorkflows().catch(err => {
        logger.error('[WORKFLOW SCHEDULER] Startup check error:', err);
      });
    }, 5000);

    // Poll every 15 seconds so no minute or interval is ever missed
    this.intervalId = setInterval(() => {
      this.checkScheduledWorkflows().catch(err => {
        logger.error('[WORKFLOW SCHEDULER] Polling interval check error:', err);
      });
    }, 15000);
  }

  /**
   * Stop the scheduler polling loop
   */
  stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  /**
   * Poll active workflows and evaluate schedule triggers
   */
  async checkScheduledWorkflows() {
    if (this.isChecking) return;
    this.isChecking = true;

    try {
      const activeWorkflows = await Workflow.find({ isActive: true });
      if (!activeWorkflows || activeWorkflows.length === 0) return;

      const now = Date.now();

      for (const workflow of activeWorkflows) {
        const wfIdStr = workflow._id.toString();
        if (this.inFlightRuns.has(wfIdStr)) continue;

        const nodes = workflow.nodes || {};
        const scheduleNode = Object.values(nodes).find(n => n.type === 'schedule');
        if (!scheduleNode || !scheduleNode.schedule) continue;

        const sch = scheduleNode.schedule;
        const tz = sch.timezone || 'Asia/Kolkata';

        // 1. Relative Delay Trigger (evaluates dynamic per-contact offset from last message)
        if (sch.frequency === 'relative') {
          outboundRunner.checkRelativeScheduledWorkflow(workflow, this.io).catch(err => {
            logger.error(`[WORKFLOW SCHEDULER] Relative schedule error for workflow ${workflow._id}: ${err.message}`);
          });
          continue;
        }

        // 2. Once (Single Date & Time) Schedule
        if (sch.frequency === 'once') {
          // If already executed or completed, deactivate and skip
          if (sch.isExecuted === true || sch.status === 'COMPLETED') {
            if (workflow.isActive) {
              await Workflow.updateOne({ _id: workflow._id }, { $set: { isActive: false } });
            }
            continue;
          }

          if (!sch.onceDate || !sch.time) continue;

          const targetEpoch = getScheduleTargetEpoch(sch.onceDate, sch.time, tz);
          if (!targetEpoch) continue;

          // If target is in the future, wait
          if (now < targetEpoch) {
            continue;
          }

          // If older than 24 hours, expire it to prevent firing stale messages from days ago
          if (now - targetEpoch > 24 * 3600 * 1000) {
            logger.warn(`[WORKFLOW SCHEDULER] Once-schedule for "${workflow.name}" (${workflow._id}) missed by > 24h. Marking as EXPIRED.`);
            const nodeKey = `nodes.${scheduleNode.id}.schedule`;
            await Workflow.updateOne(
              { _id: workflow._id },
              {
                $set: {
                  isActive: false,
                  [`${nodeKey}.status`]: 'EXPIRED',
                  [`${nodeKey}.isExecuted`]: true
                }
              }
            );
            continue;
          }

          // IT IS DUE!
          logger.info(`[WORKFLOW SCHEDULER] Once-schedule is DUE: "${workflow.name}" (${workflow._id}) scheduled for ${sch.onceDate} ${sch.time} (${tz})`);

          // Lock in-flight and persist completed in DB IMMEDIATELY
          this.inFlightRuns.add(wfIdStr);

          try {
            const nodeKey = `nodes.${scheduleNode.id}.schedule`;
            await Workflow.updateOne(
              { _id: workflow._id },
              {
                $set: {
                  isActive: false,
                  [`${nodeKey}.status`]: 'COMPLETED',
                  [`${nodeKey}.isExecuted`]: true,
                  [`${nodeKey}.executedAt`]: new Date()
                }
              }
            );

            // Execute outbound runner
            await outboundRunner.runScheduledWorkflow(workflow._id, this.io);
          } catch (execErr) {
            logger.error(`[WORKFLOW SCHEDULER] Error executing once-workflow ${workflow._id}: ${execErr.message}`);
          } finally {
            this.inFlightRuns.delete(wfIdStr);
          }
          continue;
        }

        // 3. Recurring Schedules (daily, weekly, monthly)
        if (!sch.time) continue;
        const nowTz = getNowInTimezone(tz);

        // Check if already executed on this date
        if (sch.lastExecutedDate === nowTz.ymd) {
          continue;
        }

        const [schedH, schedM] = (sch.time || '09:00').split(':').map(Number);
        if (isNaN(schedH) || isNaN(schedM)) continue;

        // Has the scheduled time arrived today?
        const isTimeReached = (nowTz.hour > schedH) || (nowTz.hour === schedH && nowTz.minute >= schedM);
        if (!isTimeReached) continue;

        // Must be within 45 minutes of scheduled time
        const diffMinutes = (nowTz.hour - schedH) * 60 + (nowTz.minute - schedM);
        if (diffMinutes > 45) continue;

        let isDue = false;
        if (sch.frequency === 'daily') {
          isDue = true;
        } else if (sch.frequency === 'weekly') {
          const activeDays = sch.days || [];
          if (activeDays.includes(nowTz.dayOfWeek)) {
            isDue = true;
          }
        } else if (sch.frequency === 'monthly') {
          const activeDates = sch.dates || [];
          if (activeDates.includes(nowTz.dateOfMonth)) {
            isDue = true;
          }
        }

        if (isDue) {
          logger.info(`[WORKFLOW SCHEDULER] Triggering ${sch.frequency} workflow: "${workflow.name}" (${workflow._id}) at ${nowTz.ymd} ${nowTz.time} (${tz})`);

          this.inFlightRuns.add(wfIdStr);

          try {
            const nodeKey = `nodes.${scheduleNode.id}.schedule`;
            await Workflow.updateOne(
              { _id: workflow._id },
              {
                $set: {
                  [`${nodeKey}.lastExecutedDate`]: nowTz.ymd,
                  [`${nodeKey}.lastExecutedAt`]: new Date(),
                  [`${nodeKey}.status`]: 'COMPLETED'
                }
              }
            );

            await outboundRunner.runScheduledWorkflow(workflow._id, this.io);
          } catch (execErr) {
            logger.error(`[WORKFLOW SCHEDULER] Error executing recurring workflow ${workflow._id}: ${execErr.message}`);
          } finally {
            this.inFlightRuns.delete(wfIdStr);
          }
        }
      }
    } catch (err) {
      logger.error(`[WORKFLOW SCHEDULER] Error during scheduled workflow check: ${err.message}`);
    } finally {
      this.isChecking = false;
    }
  }
}

module.exports = new WorkflowScheduler();
