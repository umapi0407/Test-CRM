const axios = require('axios');

const NGROK_SUCCESS_TTL_MS = 60 * 1000;
const NGROK_FAILURE_COOLDOWN_MS = 30 * 1000;

let cachedNgrokUrl = null;
let ngrokCacheExpiresAt = 0;
let inFlightNgrokPromise = null;

/**
 * Resolve ngrok public HTTPS tunnel URL with TTL caching and fail-fast cooldown
 * to avoid repeating 1000ms timeouts on every media/upload call.
 */
async function resolveNgrokUrl() {
  const now = Date.now();
  if (now < ngrokCacheExpiresAt) {
    return cachedNgrokUrl;
  }
  if (inFlightNgrokPromise) {
    return inFlightNgrokPromise;
  }

  inFlightNgrokPromise = (async () => {
    try {
      const ngrokRes = await axios.get('http://127.0.0.1:4040/api/tunnels', { timeout: 1000 });
      const tunnel = ngrokRes.data?.tunnels?.find(t => t.proto === 'https' || (t.public_url && t.public_url.startsWith('https')));
      if (tunnel && tunnel.public_url) {
        cachedNgrokUrl = tunnel.public_url;
        ngrokCacheExpiresAt = Date.now() + NGROK_SUCCESS_TTL_MS;
        return cachedNgrokUrl;
      }
      cachedNgrokUrl = null;
      ngrokCacheExpiresAt = Date.now() + NGROK_FAILURE_COOLDOWN_MS;
      return null;
    } catch (err) {
      // Ngrok not running/accessible: cache miss briefly to prevent per-request timeout stalls
      cachedNgrokUrl = null;
      ngrokCacheExpiresAt = Date.now() + NGROK_FAILURE_COOLDOWN_MS;
      return null;
    } finally {
      inFlightNgrokPromise = null;
    }
  })();

  return inFlightNgrokPromise;
}

/**
 * Helper: Get public base URL for Meta API media link
 * @param {Object} req Express request object
 * @returns {Promise<string>} Public base URL
 */
const getPublicBaseUrl = async (req) => {
  if (process.env.PUBLIC_URL) {
    return process.env.PUBLIC_URL;
  }
  const ngrokUrl = await resolveNgrokUrl();
  if (ngrokUrl) {
    return ngrokUrl;
  }
  if (req && req.headers && req.headers.host && !req.headers.host.includes('localhost') && !req.headers.host.includes('127.0.0.1')) {
    const protocol = req.secure || req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http';
    return `${protocol}://${req.headers.host}`;
  }
  return 'http://localhost:5000';
};

function _resetCacheForTests() {
  cachedNgrokUrl = null;
  ngrokCacheExpiresAt = 0;
  inFlightNgrokPromise = null;
}

module.exports = {
  getPublicBaseUrl,
  _resetCacheForTests
};
