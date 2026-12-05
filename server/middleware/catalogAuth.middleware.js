const { User } = require('../models');
const logger = require('../utils/logger');
const { resolveLeanUserQuery } = require('./auth.middleware');

const CATALOG_CHECK_FIELDS = '_id email status isDeleted featuresEnabled';

const requireCatalogAccess = async (req, res, next) => {
  try {
    const userId = req.userId; // set by authenticateToken middleware
    if (!userId) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    // Reuse cached lean user from authenticateToken when available; fallback for standalone invocations
    const userObj = (req.userObject && String(req.userObject._id) === String(userId))
      ? req.userObject
      : await resolveLeanUserQuery(User.findById(userId), CATALOG_CHECK_FIELDS);

    if (!userObj || userObj.isDeleted || userObj.status !== 'active') {
      return res.status(401).json({ error: 'User account not found or inactive.' });
    }

    if (!userObj.featuresEnabled || userObj.featuresEnabled.catalog !== true) {
      logger.warn(`[AUTH] Catalog access denied for user: ${userObj.email}`);
      return res.status(403).json({
        success: false,
        code: "CATALOG_ACCESS_DISABLED",
        message: "WhatsApp Catalog access has not been enabled for this account. Please contact your administrator."
      });
    }

    // Attach full database user object to req.userObject for convenience in downstream controllers
    req.userObject = userObj;
    next();
  } catch (err) {
    logger.error('[AUTH ERROR] Catalog access check failed:', err);
    return res.status(500).json({ error: 'Internal server error validating catalog access.' });
  }
};

module.exports = requireCatalogAccess;
