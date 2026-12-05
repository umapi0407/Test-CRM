const axios = require('axios');
const { baseGraphUrl } = require('./meta.config');
const {
  MetaError,
  MetaInvalidCatalogError,
  MetaInvalidProductError,
  MetaTemplateNotApprovedError
} = require('./meta.errors');

const META_READ_TIMEOUT_MS = Number(process.env.META_READ_TIMEOUT_MS || 15000);
const META_SEND_TIMEOUT_MS = Number(process.env.META_API_TIMEOUT_MS || 20000);

function isRetryableReadError(err) {
  const status = err?.response?.status;
  if (status === 429 || (status >= 500 && status < 600)) return true;
  const code = err?.code;
  return ['ECONNRESET', 'ETIMEDOUT', 'ECONNABORTED', 'ECONNREFUSED', 'ENOTFOUND'].includes(code);
}

class MetaWhatsAppClient {
  /**
   * Send a WhatsApp message via Meta Cloud API.
   * Note: Timed-out POST /messages calls are NEVER blindly retried to prevent duplicate customer messages.
   * POST /{phone-number-id}/messages
   */
  async sendMessage(phoneNumberId, accessToken, payload) {
    if (!phoneNumberId || !accessToken) {
      throw new MetaError('Phone Number ID and Access Token are required.', 'META_MISSING_CREDENTIALS', 400);
    }

    const url = `${baseGraphUrl}/${phoneNumberId}/messages`;

    try {
      console.log(`[META CLIENT] Sending message to ${payload.to} via ${url}`);
      const response = await axios.post(url, payload, {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        timeout: META_SEND_TIMEOUT_MS
      });
      return response.data;
    } catch (err) {
      throw this.handleError(err);
    }
  }

  /**
   * Create a Message Template in Meta WABA
   * POST /{waba-id}/message_templates
   */
  async createTemplate(wabaId, accessToken, templatePayload) {
    if (!wabaId || !accessToken) {
      throw new MetaError('WABA ID and Access Token are required.', 'META_MISSING_CREDENTIALS', 400);
    }

    const url = `${baseGraphUrl}/${wabaId}/message_templates`;

    try {
      console.log(`[META CLIENT] Creating template ${templatePayload.name} via ${url}`);
      const response = await axios.post(url, templatePayload, {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        timeout: META_SEND_TIMEOUT_MS
      });
      return response.data;
    } catch (err) {
      throw this.handleError(err);
    }
  }

  /**
   * Fetch Message Template details from Meta WABA (safe idempotent GET with capped retry/backoff)
   * GET /{waba-id}/message_templates
   */
  async getTemplates(wabaId, accessToken, maxRetries = 2) {
    if (!wabaId || !accessToken) {
      throw new MetaError('WABA ID and Access Token are required.', 'META_MISSING_CREDENTIALS', 400);
    }

    const url = `${baseGraphUrl}/${wabaId}/message_templates`;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const response = await axios.get(url, {
          headers: { Authorization: `Bearer ${accessToken}` },
          params: { limit: 100 },
          timeout: META_READ_TIMEOUT_MS
        });
        return response.data;
      } catch (err) {
        if (attempt < maxRetries && isRetryableReadError(err)) {
          const retryAfterSec = Number(err.response?.headers?.['retry-after']);
          const backoffMs = !Number.isNaN(retryAfterSec) && retryAfterSec > 0
            ? Math.min(5000, retryAfterSec * 1000)
            : Math.min(2000, 300 * (2 ** attempt));
          await new Promise((r) => setTimeout(r, backoffMs));
          continue;
        }
        throw this.handleError(err);
      }
    }
  }

  /**
   * Centralized error normalization
   */
  handleError(err) {
    const errorData = err.response?.data?.error;
    const errorMsg = errorData?.message || err.message;
    const errorCode = errorData?.code;
    const errorDetails = errorData?.error_data?.details;

    console.error(`[META CLIENT ERROR] Code: ${errorCode}, Message: ${errorMsg}, Details: ${errorDetails}`);

    if (errorCode === 131009 || (errorDetails && errorDetails.includes('Invalid catalog_id'))) {
      return new MetaInvalidCatalogError(errorMsg, err);
    }

    if (errorCode === 131008 || (errorDetails && errorDetails.includes('retailer_id'))) {
      return new MetaInvalidProductError(errorMsg, err);
    }

    if (errorCode === 132001 || (errorMsg && errorMsg.includes('template'))) {
      return new MetaTemplateNotApprovedError(errorMsg, err);
    }

    return new MetaError(errorMsg, 'META_API_ERROR', err.response?.status || 500, err);
  }
}

module.exports = new MetaWhatsAppClient();
