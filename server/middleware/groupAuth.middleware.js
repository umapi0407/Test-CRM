const { User } = require('../models');
const logger = require('../utils/logger');
const { resolveLeanUserQuery } = require('./auth.middleware');

const GROUP_CHECK_FIELDS = '_id email status isDeleted featuresEnabled';

/**
 * Middleware to verify that the requesting user has the WhatsApp Groups feature enabled by Admin.
 * Default is FALSE unless explicitly enabled by an administrator.
 */
const requireGroupAccess = async (req, res, next) => {
  try {
    const userId = req.userId || req.user?._id;
    if (!userId) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    // Reuse cached lean user from authenticateToken when matching; fallback for standalone invocations
    const userObj = (req.userObject && String(req.userObject._id) === String(userId))
      ? req.userObject
      : await resolveLeanUserQuery(User.findById(userId), GROUP_CHECK_FIELDS);

    if (!userObj || userObj.isDeleted || userObj.status !== 'active') {
      return res.status(401).json({ error: 'User account not found or inactive.' });
    }

    if (!userObj.featuresEnabled || userObj.featuresEnabled.groups !== true) {
      logger.warn(`[AUTH] WhatsApp Groups feature access denied for user: ${userObj.email}`);
      return res.status(403).json({
        success: false,
        code: 'GROUPS_ACCESS_DISABLED',
        error: 'WhatsApp Groups feature is not enabled for your account. Please contact your administrator.'
      });
    }

    // Attach full database user object to req.userObject for convenience in downstream controllers
    req.userObject = userObj;
    next();
  } catch (err) {
    logger.error('[AUTH ERROR] Groups access check failed:', err);
    return res.status(500).json({ error: 'Internal server error validating groups access.' });
  }
};

module.exports = requireGroupAccess;
