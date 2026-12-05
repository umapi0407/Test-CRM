const axios = require('axios');

const MAX_LOG_BODY_CHARS = 2000;

function isMetaApiVerboseLogsEnabled() {
  const raw = process.env.ENABLE_META_API_LOGS;
  if (raw !== undefined) {
    return String(raw).trim().toLowerCase() === 'true';
  }
  // Full Meta request/response dumps default off in production to prevent blocking JSON serialization
  return process.env.DEVELOPMENT === 'true' || process.env.development === 'true';
}

function formatBoundedJson(value, maxChars = MAX_LOG_BODY_CHARS) {
  try {
    const serialized = JSON.stringify(value);
    if (!serialized) return '';
    if (serialized.length <= maxChars) return serialized;
    return `${serialized.slice(0, maxChars)}... [truncated ${serialized.length - maxChars} chars]`;
  } catch (e) {
    return '[unserializable payload]';
  }
}

function maskToken(authHeader) {
  if (!authHeader || typeof authHeader !== 'string') return authHeader;
  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.substring(7);
    if (token.length <= 15) return 'Bearer ***';
    return `Bearer ${token.substring(0, 10)}...${token.substring(token.length - 5)}`;
  }
  return '***';
}

function initMetaAxiosLogger() {
  // Request Interceptor
  axios.interceptors.request.use((config) => {
    try {
      const isMetaCall = config.url && config.url.includes('graph.facebook.com');
      if (isMetaCall && isMetaApiVerboseLogsEnabled()) {
        const loggedHeaders = { ...config.headers };
        if (loggedHeaders.Authorization) {
          loggedHeaders.Authorization = maskToken(loggedHeaders.Authorization);
        }
        if (loggedHeaders.authorization) {
          loggedHeaders.authorization = maskToken(loggedHeaders.authorization);
        }

        const method = (config.method || 'GET').toUpperCase();
        console.log(`[META API REQ] ${method} ${config.url} Headers: ${formatBoundedJson(loggedHeaders, 500)}`);
        if (config.data) {
          if (config.data.constructor && config.data.constructor.name === 'FormData') {
            console.log(`[META API REQ DATA] [FormData object]`);
          } else {
            console.log(`[META API REQ DATA] ${formatBoundedJson(config.data)}`);
          }
        }
      }
    } catch (e) {
      console.error('[META API LOGGER] Error logging request', e);
    }
    return config;
  }, (error) => {
    console.error(`[META API REQUEST ERROR]`, error.message || error);
    return Promise.reject(error);
  });

  // Response Interceptor
  axios.interceptors.response.use((response) => {
    try {
      const isMetaCall = response.config && response.config.url && response.config.url.includes('graph.facebook.com');
      if (isMetaCall && isMetaApiVerboseLogsEnabled()) {
        const method = (response.config.method || 'GET').toUpperCase();
        console.log(`[META API RES] ${method} ${response.config.url} -> ${response.status} ${response.statusText || ''}`);
        if (response.data) {
          console.log(`[META API RES DATA] ${formatBoundedJson(response.data)}`);
        }
      }
    } catch (e) {
      console.error('[META API LOGGER] Error logging response', e);
    }
    return response;
  }, (error) => {
    try {
      const isMetaCall = error.config && error.config.url && error.config.url.includes('graph.facebook.com');
      if (isMetaCall) {
        const method = (error.config.method || 'GET').toUpperCase();
        if (error.response) {
          const bodySummary = isMetaApiVerboseLogsEnabled()
            ? formatBoundedJson(error.response.data)
            : formatBoundedJson(error.response.data?.error || error.response.data, 400);
          console.error(`[META API ERR] ${method} ${error.config.url} -> ${error.response.status} ${bodySummary}`);
        } else {
          console.error(`[META API ERR] ${method} ${error.config.url} -> ${error.message}`);
        }
      }
    } catch (e) {
      console.error('[META API LOGGER] Error logging response error', e);
    }
    return Promise.reject(error);
  });
}

initMetaAxiosLogger.maskToken = maskToken;
initMetaAxiosLogger.isMetaApiVerboseLogsEnabled = isMetaApiVerboseLogsEnabled;
initMetaAxiosLogger.formatBoundedJson = formatBoundedJson;

module.exports = initMetaAxiosLogger;
