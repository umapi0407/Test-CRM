const jwt = require('jsonwebtoken');
const { User, Admin, SuperAdmin } = require('../models');
const logger = require('../utils/logger');

const JWT_SECRET = process.env.JWT_SECRET || 'whatsapp_crm_jwt_secret_key_123';

const AUTH_USER_FIELDS = '_id email name role status isDeleted isTimePeriodOver accessEndDate featuresEnabled parentUserId workspaceId apiAccessKeyEnabled apiKey';
const AGENT_AUTH_FIELDS = '_id status permissions workspaceId parentUserId';

async function resolveLeanUserQuery(queryOrPromise, fields) {
  if (queryOrPromise && typeof queryOrPromise.select === 'function') {
    const selected = queryOrPromise.select(fields);
    if (selected && typeof selected.lean === 'function') {
      return await selected.lean();
    }
    return await selected;
  }
  return await queryOrPromise;
}

async function invalidateUserAuthCache(userId, apiKey = null) {
  try {
    const cacheService = require('../services/cache.service');
    const keys = [];
    if (userId) {
      keys.push(`crm:v1:user_access:${userId}`, `crm:v1:agent:${userId}`);
    }
    if (apiKey) {
      keys.push(`crm:v1:apikey:${apiKey}`);
    }
    if (keys.length > 0) {
      await Promise.all(keys.map((k) => cacheService.del(k).catch(() => {})));
    }
  } catch (e) {
    // Non-fatal cache invalidation failure
  }
}

const authenticateToken = async (req, res, next) => {
  let apiKey = req.headers['x-api-key'] || req.headers['x-apikey'] || req.headers['api-key'] || req.query.api_key || req.query.apiKey;
  const authHeader = req.headers['authorization'];
  const token = (authHeader && authHeader.split(' ')[1]) || req.query.token;

  if (!apiKey && token && (token.startsWith('ic_') || token.startsWith('crm_'))) {
    apiKey = token;
  }

  if (apiKey) {
    try {
      const cacheService = require('../services/cache.service');
      const { data: user } = await cacheService.getOrSet(
        `crm:v1:apikey:${apiKey}`,
        async () => await resolveLeanUserQuery(User.findOne({ apiKey }), AUTH_USER_FIELDS),
        60
      );

      if (!user) {
        logger.warn(`[AUTH] Failed: Invalid API Key provided`);
        return res.status(401).json({ error: 'Invalid API Key' });
      }

      // Security check: Verify API Key access is enabled by admin
      if (user.apiAccessKeyEnabled === false) {
        logger.warn(`[AUTH] Blocked: API Key access is disabled for user ${user.email}`);
        return res.status(403).json({
          success: false,
          code: 'API_ACCESS_DISABLED',
          error: 'API Access Key is disabled for your account. Please contact administrator to enable API access.'
        });
      }

      // Security check: Verify user account status
      if (user.status !== 'active' || user.isDeleted) {
        logger.warn(`[AUTH] Blocked: User account is inactive or deleted: ${user.email}`);
        return res.status(403).json({
          success: false,
          code: 'ACCOUNT_INACTIVE',
          error: 'User account is inactive or suspended. Please contact support.'
        });
      }

      // Security check: Verify account expiration
      const now = new Date();
      let isExpired = user.isTimePeriodOver;
      if (user.accessEndDate && new Date(user.accessEndDate) < now) {
        isExpired = true;
      }
      if (isExpired) {
        logger.warn(`[AUTH] Blocked: User access period expired: ${user.email}`);
        return res.status(403).json({
          success: false,
          code: 'ACCESS_EXPIRED',
          isTimePeriodOver: true,
          error: 'Your CRM account access period has expired. Please contact support to renew your subscription.'
        });
      }

      logger.info(`[AUTH] Success: Authenticated via API Key for user ${user.email}`);
      
      req.workspaceId = user.workspaceId || user._id;
      req.userId = user._id;
      req.agentId = null;
      req.role = user.role || 'user';
      
      req.user = { 
        _id: user.workspaceId || user._id, 
        email: user.email, 
        name: user.name,
        role: user.role || 'user',
        featuresEnabled: user.featuresEnabled
      };
      req.userObject = user;
      req.authType = 'API_KEY';
      return next();
    } catch (err) {
      logger.error('[AUTH] API Key lookup error:', err);
      return res.status(500).json({ error: 'Authentication error' });
    }
  }

  if (!token) {
    logger.warn(`[AUTH] Failed: Access token or API Key required`);
    return res.status(401).json({ error: 'Access token or API Key required' });
  }

  jwt.verify(token, JWT_SECRET, async (err, decoded) => {
    if (err) {
      logger.warn(`[AUTH] Failed: Invalid or expired access token`);
      return res.status(401).json({ error: 'Invalid or expired token' });
    }
    if (decoded && (decoded.role === 'admin' || decoded.role === 'superadmin')) {
      logger.warn(`[AUTH] Blocked Admin user from accessing normal client routes: ${decoded.email}`);
      return res.status(403).json({ error: 'Access denied. Standard user required.' });
    }

    req.workspaceId = decoded.workspaceId || decoded._id;
    req.userId = decoded._id;
    req.agentId = decoded.role === 'agent' ? decoded._id : null;
    req.role = decoded.role;

    if (decoded.role === 'agent') {
      try {
        const cacheService = require('../services/cache.service');
        const { data: agent } = await cacheService.getOrSet(
          `crm:v1:agent:${decoded._id}`,
          async () => await resolveLeanUserQuery(User.findOne({ _id: decoded._id, isDeleted: false }), AGENT_AUTH_FIELDS),
          300
        );

        if (!agent || agent.status !== 'active') {
          logger.warn(`[AUTH] Agent access blocked: Account is inactive or deleted: ${decoded.email}`);
          return res.status(401).json({ error: 'Agent account is inactive or suspended.' });
        }

        const path = req.originalUrl || req.url;
        const permissions = agent.permissions || { inbox: true, contacts: true, templates: true, campaigns: true, automation: true, settings: true };

        if (path.startsWith('/api/campaigns') && !permissions.campaigns) {
          return res.status(403).json({ error: 'Access denied. Campaigns permission required.' });
        }
        if (path.startsWith('/api/templates') && !permissions.templates) {
          return res.status(403).json({ error: 'Access denied. Templates permission required.' });
        }
        if (path.startsWith('/api/contacts') && !permissions.contacts) {
          return res.status(403).json({ error: 'Access denied. Contacts permission required.' });
        }
        if ((path.startsWith('/api/messages') || path.startsWith('/api/chats')) && !permissions.inbox) {
          return res.status(403).json({ error: 'Access denied. Inbox permission required.' });
        }
        if (path.startsWith('/api/settings') && !permissions.settings) {
          return res.status(403).json({ error: 'Access denied. Settings permission required.' });
        }

        req.agentPermissions = permissions;
      } catch (dbErr) {
        logger.error('[AUTH] Agent verification database query failed:', dbErr);
        return res.status(500).json({ error: 'Authentication internal check failure.' });
      }
    }

    // Verify user access period expiration & attach lean cached user profile
    let resolvedDbUser = null;
    try {
      const cacheService = require('../services/cache.service');
      const targetUserId = decoded.workspaceId || decoded._id;
      const { data: dbUser } = await cacheService.getOrSet(
        `crm:v1:user_access:${targetUserId}`,
        async () => await resolveLeanUserQuery(User.findOne({ _id: targetUserId, isDeleted: false }), AUTH_USER_FIELDS),
        60
      );

      if (!dbUser || dbUser.status !== 'active') {
        logger.warn(`[AUTH] Blocked access: User account is inactive or deleted: ${decoded.email}`);
        return res.status(403).json({ error: 'ACCESS_SUSPENDED', message: 'Account is inactive or suspended. Please contact support.' });
      }

      const now = new Date();
      let isExpired = dbUser.isTimePeriodOver;
      if (dbUser.accessEndDate && new Date(dbUser.accessEndDate) < now) {
        isExpired = true;
      }

      if (isExpired) {
        logger.warn(`[AUTH] Blocked access: User access period expired: ${dbUser.email}`);
        return res.status(403).json({ 
          error: 'ACCESS_EXPIRED', 
          isTimePeriodOver: true,
          message: 'Your CRM account access period has expired. To restore access and keep your account active, please contact our support team to extend your subscription.' 
        });
      }

      resolvedDbUser = dbUser;
    } catch (accessErr) {
      logger.error('[AUTH] Access period verification failed:', accessErr);
    }

    req.user = {
      ...decoded,
      _id: decoded.workspaceId || decoded._id,
      ...(resolvedDbUser?.featuresEnabled ? { featuresEnabled: resolvedDbUser.featuresEnabled } : {})
    };
    if (resolvedDbUser) {
      req.userObject = resolvedDbUser;
      req.workspaceUser = resolvedDbUser;
    }
    req.authType = 'JWT';
    next();
  });
};

const authenticateAdmin = async (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    logger.warn(`[ADMIN] Failed: Access token required`);
    return res.status(401).json({ error: 'Access token required' });
  }

  jwt.verify(token, JWT_SECRET, async (err, decoded) => {
    if (err) {
      logger.warn(`[ADMIN] Failed: Invalid or expired access token`);
      return res.status(401).json({ error: 'Invalid or expired token' });
    }

    if (!decoded || (decoded.role !== 'admin' && decoded.role !== 'superadmin')) {
      logger.warn(`[ADMIN] Access denied: User is not an admin: ${decoded ? decoded.email : 'Unknown'}`);
      return res.status(403).json({ error: 'Access denied. Admin role required.' });
    }

    try {
      let admin = await SuperAdmin.findById(decoded._id);
      if (!admin) {
        admin = await Admin.findById(decoded._id);
      }
      if (!admin) {
        const user = await User.findById(decoded._id);
        if (user && (user.role === 'admin' || user.role === 'superadmin')) {
          admin = user;
        }
      }

      if (!admin) {
        logger.warn(`[ADMIN] Unauthorized access attempt: Admin user not found: ${decoded.email}`);
        return res.status(403).json({ error: 'Access denied. Admin role required.' });
      }

      req.adminUser = admin;
      req.user = decoded;
      next();
    } catch (dbErr) {
      logger.error('[ADMIN] Authorization check failed:', dbErr);
      res.status(500).json({ error: 'Authorization check failed' });
    }
  });
};

const authenticateSuperAdmin = async (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    logger.warn(`[SUPERADMIN] Failed: Access token required`);
    return res.status(401).json({ error: 'Access token required' });
  }

  jwt.verify(token, JWT_SECRET, async (err, decoded) => {
    if (err) {
      logger.warn(`[SUPERADMIN] Failed: Invalid or expired access token`);
      return res.status(401).json({ error: 'Invalid or expired token' });
    }

    if (!decoded || decoded.role !== 'superadmin') {
      logger.warn(`[SUPERADMIN] Access denied: User is not superadmin: ${decoded ? decoded.email : 'Unknown'}`);
      return res.status(403).json({ error: 'Access denied. Super Admin role required.' });
    }

    try {
      let admin = await SuperAdmin.findById(decoded._id);
      if (!admin) {
        const user = await User.findById(decoded._id);
        if (user && user.role === 'superadmin') {
          admin = user;
        }
      }

      if (!admin) {
        logger.warn(`[SUPERADMIN] Unauthorized access attempt: Super Admin user not found: ${decoded.email}`);
        return res.status(403).json({ error: 'Access denied. Super Admin role required.' });
      }

      req.adminUser = admin;
      req.user = decoded;
      next();
    } catch (dbErr) {
      logger.error('[SUPERADMIN] Authorization check failed:', dbErr);
      res.status(500).json({ error: 'Authorization check failed' });
    }
  });
};

module.exports = { authenticateToken, authenticateAdmin, authenticateSuperAdmin, JWT_SECRET, invalidateUserAuthCache, resolveLeanUserQuery };
