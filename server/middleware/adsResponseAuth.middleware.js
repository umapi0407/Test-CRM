const { User } = require('../models');
const logger = require('../utils/logger');
const { resolveLeanUserQuery } = require('./auth.middleware');

const FEATURE_CHECK_FIELDS = '_id email status isDeleted featuresEnabled parentUserId workspaceId';

/**
 * Middleware to verify that the requesting user / tenant has the Ads Responses feature enabled by Admin.
 * Default is FALSE unless explicitly enabled by an administrator.
 */
const requireAdsResponseAccess = async (req, res, next) => {
  try {
    const userId = req.userId || req.user?._id;
    if (!userId) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    // Reuse lean user attached by authenticateToken when matching the requested userId; otherwise fallback safely
    let userObj = (req.userObject && String(req.userObject._id) === String(userId))
      ? req.userObject
      : await resolveLeanUserQuery(User.findById(userId), FEATURE_CHECK_FIELDS);

    if (!userObj || userObj.isDeleted || userObj.status !== 'active') {
      return res.status(401).json({ error: 'User account not found or inactive.' });
    }

    // If user is a team member, check owner / parent workspace feature flag
    let targetUser = userObj;
    if (userObj.parentUserId) {
      const parentUser = (req.workspaceUser && String(req.workspaceUser._id) === String(userObj.parentUserId))
        ? req.workspaceUser
        : await resolveLeanUserQuery(User.findById(userObj.parentUserId), FEATURE_CHECK_FIELDS);
      if (parentUser) {
        targetUser = parentUser;
      }
    }

    if (!targetUser.featuresEnabled || targetUser.featuresEnabled.adsResponses !== true) {
      logger.warn(`[AUTH] Ads Responses feature access denied for user: ${userObj.email}`);
      return res.status(403).json({
        success: false,
        code: 'ADS_RESPONSES_DISABLED',
        error: 'Ads Responses feature is not enabled for your account. Please contact your administrator.'
      });
    }

    // Attach user object to request
    req.userObject = userObj;
    next();
  } catch (err) {
    logger.error('[AUTH ERROR] Ads Responses access check failed:', err);
    return res.status(500).json({ error: 'Internal server error validating Ads Responses access.' });
  }
};

module.exports = requireAdsResponseAccess;

