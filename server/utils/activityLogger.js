const { ActivityLog } = require('../models');
const logger = require('./logger');

/**
 * Logs an activity event in the database for tracking in Dashboard and audit history.
 */
async function logActivity({ userId, action, description, metadata = {}, type = 'system' }) {
  if (!userId || !action || !description) return null;
  
  try {
    const activity = await ActivityLog.create({
      userId,
      action,
      description,
      metadata,
      type
    });
    return activity;
  } catch (error) {
    logger.error('[ACTIVITY_LOGGER] Failed to log activity:', error);
    return null;
  }
}

module.exports = {
  logActivity
};
