const crypto = require('crypto');
const { Partner } = require('../models');
const { logAuditEvent } = require('../utils/auditLogger');
const { verifyPasswordAsync } = require('../utils/cryptoHelper');
const logger = require('../utils/logger');

/**
 * Server-to-Server Partner Authentication Middleware
 * Validates partner credentials and scopes
 */
const authenticatePartner = (requiredScope = 'provision:create') => {
  return async (req, res, next) => {
    const requestId = req.headers['x-request-id'] || `req_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    req.requestId = requestId;

    const partnerId = req.headers['x-partner-id'] || req.headers['partner-id'];
    const partnerSecret = req.headers['x-partner-secret'] || req.headers['partner-secret'];
    
    // Support Bearer token formatted as partnerId:partnerSecret
    let authHeader = req.headers['authorization'];
    let authPartnerId = partnerId;
    let authPartnerSecret = partnerSecret;

    if (!authPartnerId && authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.split(' ')[1];
      if (token && token.includes(':')) {
        const parts = token.split(':');
        authPartnerId = parts[0];
        authPartnerSecret = parts[1];
      }
    }

    if (!authPartnerId || !authPartnerSecret) {
      logger.warn(`[PARTNER AUTH] Failed: Missing partner authentication credentials | ReqId: ${requestId}`);
      await logAuditEvent({
        event: 'PROVISION_FAILED',
        requestId,
        ip: req.ip,
        details: { reason: 'Missing Partner Credentials' }
      });
      return res.status(401).json({
        error: 'Unauthorized partner request',
        message: 'Partner authentication credentials are required.',
        requestId
      });
    }

    try {
      const partner = await Partner.findOne({ partnerId: authPartnerId });
      if (!partner) {
        logger.warn(`[PARTNER AUTH] Failed: Invalid Partner ID ${authPartnerId} | ReqId: ${requestId}`);
        await logAuditEvent({
          event: 'PROVISION_FAILED',
          partnerId: authPartnerId,
          requestId,
          ip: req.ip,
          details: { reason: 'Invalid Partner ID' }
        });
        return res.status(401).json({
          error: 'Unauthorized partner request',
          message: 'Invalid partner credentials.',
          requestId
        });
      }

      if (partner.status !== 'active') {
        logger.warn(`[PARTNER AUTH] Failed: Partner account ${authPartnerId} is inactive | ReqId: ${requestId}`);
        await logAuditEvent({
          event: 'PROVISION_FAILED',
          partnerId: authPartnerId,
          requestId,
          ip: req.ip,
          details: { reason: 'Partner Suspended or Inactive' }
        });
        return res.status(403).json({
          error: 'Partner account disabled',
          message: 'Partner access has been suspended or revoked.',
          requestId
        });
      }

      // Verify secret hash
      let isValidSecret = false;
      if (partner.apiSecretHash.startsWith('sha256:')) {
        const hash = crypto.createHash('sha256').update(authPartnerSecret).digest('hex');
        isValidSecret = (partner.apiSecretHash === `sha256:${hash}`);
      } else {
        isValidSecret = await verifyPasswordAsync(authPartnerSecret, partner.apiSecretHash);
      }

      if (!isValidSecret) {
        logger.warn(`[PARTNER AUTH] Failed: Invalid secret for Partner ${authPartnerId} | ReqId: ${requestId}`);
        await logAuditEvent({
          event: 'PROVISION_FAILED',
          partnerId: authPartnerId,
          requestId,
          ip: req.ip,
          details: { reason: 'Invalid Secret' }
        });
        return res.status(401).json({
          error: 'Unauthorized partner request',
          message: 'Invalid partner credentials.',
          requestId
        });
      }

      // Scope Check
      if (requiredScope && (!partner.scopes || !partner.scopes.includes(requiredScope))) {
        logger.warn(`[PARTNER AUTH] Failed: Scope ${requiredScope} not allowed for Partner ${authPartnerId} | ReqId: ${requestId}`);
        await logAuditEvent({
          event: 'PROVISION_FAILED',
          partnerId: authPartnerId,
          requestId,
          ip: req.ip,
          details: { reason: `Missing scope ${requiredScope}` }
        });
        return res.status(403).json({
          error: 'Insufficient scope',
          message: `Partner credentials lack required permission scope: ${requiredScope}`,
          requestId
        });
      }

      req.partner = partner;

      // Enforce Partner Rate Limiting
      const redisService = require('../services/redis.service');
      const rateLimitWindowSeconds = 60;
      const rateLimitMax = partner.rateLimit || 100;
      const rateLimitKey = `crm:v1:partner:ratelimit:${partner.partnerId}:${Math.floor(Date.now() / (rateLimitWindowSeconds * 1000))}`;
      const currentRequests = await redisService.incrby(rateLimitKey, 1);
      if (currentRequests && currentRequests === 1) {
        await redisService.expire(rateLimitKey, rateLimitWindowSeconds);
      }
      if (currentRequests && currentRequests > rateLimitMax) {
        logger.warn(`[PARTNER RATE LIMIT] Rate limit exceeded for partner ${authPartnerId} | ReqId: ${requestId}`);
        await logAuditEvent({
          event: 'PROVISION_FAILED',
          partnerId: partner.partnerId,
          requestId,
          ip: req.ip,
          details: { reason: 'Rate limit exceeded' }
        });
        return res.status(429).json({
          error: 'TOO_MANY_REQUESTS',
          message: 'Partner API rate limit exceeded. Please retry later.',
          requestId
        });
      }

      await logAuditEvent({
        event: 'PARTNER_AUTHENTICATED',
        partnerId: partner.partnerId,
        requestId,
        ip: req.ip
      });

      next();
    } catch (err) {
      logger.error(`[PARTNER AUTH ERROR] ${err.message}`);
      return res.status(500).json({
        error: 'Internal partner authentication failure',
        requestId
      });
    }
  };
};

module.exports = { authenticatePartner };
