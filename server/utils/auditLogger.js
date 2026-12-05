const { AuditLog } = require('../models');
const logger = require('./logger');

/**
 * Record a security-relevant audit event
 * @param {Object} params
 * @param {string} params.event
 * @param {string} [params.userId]
 * @param {string} [params.partnerId]
 * @param {string} params.requestId
 * @param {string} [params.ip]
 * @param {Object} [params.details]
 */
async function logAuditEvent({ event, userId = null, partnerId = null, requestId, ip = null, details = {} }) {
  try {
    // Sanitize details to never include passwords, tokens, or raw secrets
    const sanitizedDetails = { ...details };
    delete sanitizedDetails.password;
    delete sanitizedDetails.accessToken;
    delete sanitizedDetails.appSecret;
    delete sanitizedDetails.apiSecret;
    delete sanitizedDetails.secret;

    const auditEntry = new AuditLog({
      event,
      userId,
      partnerId,
      requestId: requestId || `req_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      ip,
      details: sanitizedDetails,
      timestamp: new Date()
    });

    await auditEntry.save();
    logger.info(`[AUDIT] ${event} | Partner: ${partnerId || 'N/A'} | User: ${userId || 'N/A'} | ReqId: ${requestId}`);
    return auditEntry;
  } catch (err) {
    logger.error(`[AUDIT ERROR] Failed to record audit log for event ${event}: ${err.message}`);
    return null;
  }
}

module.exports = { logAuditEvent };
