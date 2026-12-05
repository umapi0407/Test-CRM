const jwt = require('jsonwebtoken');
const rateLimiterService = require('../services/rateLimiter.service');
const config = require('../config/rateLimit.config');
const logger = require('../utils/logger');

/**
 * Reusable Rate Limiter Middleware Factory
 * @param {string} tierName Tier policy name from rateLimit.config.js ('general', 'login', 'register', 'superAdminLogin', 'strict')
 * @param {object} customOptions Optional overrides for key resolution or messaging
 */
const createRateLimiter = (tierName = 'general', customOptions = {}) => {
  return async (req, res, next) => {
    try {
      // Exclude Webhook endpoints from normal CRM rate limits so WhatsApp Webhook events are never lost
      const currentPath = req.originalUrl || req.url || '';
      if (currentPath.includes('/webhook')) {
        return next();
      }

      const tierConfig = config.tiers[tierName] || config.tiers.general;
      const clientIp = rateLimiterService.extractClientIp(req);

      // Attempt lightweight resolution of authenticated userId if auth middleware has not run yet
      if (!req.userId) {
        const authHeader = req.headers['authorization'];
        const token = (authHeader && authHeader.split(' ')[1]) || req.query?.token;
        if (token && !token.startsWith('ic_') && !token.startsWith('crm_')) {
          try {
            const decoded = jwt.decode(token);
            if (decoded && decoded._id) {
              req.userId = decoded._id;
            }
          } catch (e) { }
        } else if (token || req.headers['x-api-key']) {
          const apiKey = req.headers['x-api-key'] || token;
          req.userId = `apikey_${apiKey.slice(-8)}`;
        }
      }
      
      // Determine primary target key for rate limiting
      let primaryKey = '';
      let secondaryKey = null;

      if (req.userId) {
        // Authenticated user: primary key is user ID
        primaryKey = req.userId.toString();
        if (customOptions.includeIpLimit) {
          secondaryKey = `ip_${clientIp}`;
        }
      } else if (tierName === 'login' || tierName === 'superAdminLogin') {
        // Unauthenticated Login attempt: Key by IP AND normalized body identifier (email or phone)
        const rawIdentifier = req.body?.email || req.body?.phone || req.body?.username || '';
        const normalizedId = rateLimiterService.normalizeIdentifier(rawIdentifier);
        
        primaryKey = `login_${normalizedId}_${clientIp}`;
        secondaryKey = `ip_${clientIp}`;
      } else if (tierName === 'register') {
        // Unauthenticated Signup attempt: Key by IP AND normalized body email/phone
        const rawIdentifier = req.body?.email || req.body?.phone || '';
        const normalizedId = rateLimiterService.normalizeIdentifier(rawIdentifier);
        primaryKey = `register_${clientIp}_${normalizedId}`;
      } else {
        // Fallback for unauthenticated requests
        primaryKey = `ip_${clientIp}`;
      }

      // 1. Consume primary key
      const result = await rateLimiterService.consume(primaryKey, tierName);

      // 2. Consume secondary key if present
      let secondaryResult = null;
      if (secondaryKey && result.allowed) {
        secondaryResult = await rateLimiterService.consume(secondaryKey, tierName);
      }

      const activeResult = (secondaryResult && !secondaryResult.allowed) ? secondaryResult : result;

      // Set standard RateLimit headers
      res.setHeader('X-RateLimit-Limit', activeResult.limit || tierConfig.capacity);
      res.setHeader('X-RateLimit-Remaining', Math.max(0, activeResult.remaining));
      res.setHeader('X-RateLimit-Reset', activeResult.retryAfterSeconds || 0);

      if (!activeResult.allowed) {
        res.setHeader('Retry-After', activeResult.retryAfterSeconds || 60);

        const isAuthRoute = ['login', 'register', 'superAdminLogin'].includes(tierName);
        const retrySec = activeResult.retryAfterSeconds || 60;
        
        let errorMessage = customOptions.errorMessage || config.messages.rateLimited;
        if (isAuthRoute) {
          errorMessage = `Too many attempts. Please try again in ${retrySec} seconds.`;
        }

        logger.warn(
          `[RATE LIMIT EXCEEDED] Route: ${req.originalUrl}, IP: ${clientIp}, Key: ${primaryKey}, RetryAfter: ${retrySec}s`
        );

        return res.status(429).json({
          success: false,
          error: errorMessage,
          retryAfterSeconds: retrySec
        });
      }

      next();
    } catch (err) {
      logger.error(`[RATE LIMIT MIDDLEWARE ERROR] ${err.message}`);
      // Fail-open for request flow integrity
      next();
    }
  };
};

// Specialized Exported Middlewares
const generalRateLimiter = createRateLimiter('general');
const loginRateLimiter = createRateLimiter('login');
const registerRateLimiter = createRateLimiter('register');
const superAdminLoginRateLimiter = createRateLimiter('superAdminLogin');
const strictRateLimiter = createRateLimiter('strict');

module.exports = {
  createRateLimiter,
  generalRateLimiter,
  loginRateLimiter,
  registerRateLimiter,
  superAdminLoginRateLimiter,
  strictRateLimiter
};
