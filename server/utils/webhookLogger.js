const fs = require('fs');
const path = require('path');

const MAX_LOG_ENTRIES = 50;
const DEFAULT_LOG_PATH = path.join(__dirname, '..', 'webhook_payload_log.json');

let memoryLogs = null;
let pendingFlush = false;
let writeQueue = Promise.resolve();
let activeLogPath = DEFAULT_LOG_PATH;

function isWebhookFileLogEnabled() {
  const raw = process.env.ENABLE_WEBHOOK_PAYLOAD_LOG;
  if (raw !== undefined) {
    return String(raw).trim().toLowerCase() === 'true';
  }
  // Keep file troubleshooting active in development, off by default in production unless enabled
  return process.env.DEVELOPMENT === 'true' || process.env.development === 'true';
}

async function flushLogsToDisk() {
  pendingFlush = false;
  if (!memoryLogs) return;
  const snapshot = JSON.stringify(memoryLogs);
  await fs.promises.writeFile(activeLogPath, snapshot, 'utf8');
}

function scheduleFlush() {
  if (pendingFlush) return;
  pendingFlush = true;
  writeQueue = writeQueue
    .then(() => flushLogsToDisk())
    .catch((err) => {
      pendingFlush = false;
      console.error('Failed to log webhook payload:', err.message);
    });
}

/**
 * Helper: Log incoming webhook payload without blocking the Node.js event loop.
 * Uses an in-memory 50-entry ring buffer and serialized async fs.promises writes.
 * @param {object} payload
 */
const logWebhookPayload = (payload) => {
  if (!isWebhookFileLogEnabled()) return;

  try {
    if (memoryLogs === null) {
      memoryLogs = [];
      // Seed once asynchronously from disk if an existing file is present
      writeQueue = writeQueue.then(async () => {
        try {
          const existing = await fs.promises.readFile(activeLogPath, 'utf8');
          const parsed = JSON.parse(existing);
          if (Array.isArray(parsed)) {
            const combined = [...parsed, ...memoryLogs];
            memoryLogs = combined.slice(-MAX_LOG_ENTRIES);
          }
        } catch (err) {
          // Ignore missing or unreadable initial log file
        }
      });
    }

    memoryLogs.push({
      timestamp: new Date().toISOString(),
      payload
    });

    if (memoryLogs.length > MAX_LOG_ENTRIES) {
      memoryLogs = memoryLogs.slice(memoryLogs.length - MAX_LOG_ENTRIES);
    }

    scheduleFlush();
  } catch (err) {
    console.error('Failed to queue webhook payload log:', err.message);
  }
};

function _flushForTests() {
  return writeQueue;
}

function _resetLoggerForTests(customPath = DEFAULT_LOG_PATH) {
  activeLogPath = customPath;
  memoryLogs = null;
  pendingFlush = false;
  writeQueue = Promise.resolve();
}

module.exports = {
  logWebhookPayload,
  isWebhookFileLogEnabled,
  _flushForTests,
  _resetLoggerForTests
};
