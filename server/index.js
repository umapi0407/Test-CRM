require('dotenv').config();
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const http = require('http');
const crypto = require('crypto');
const { Server } = require('socket.io');
const path = require('path');
const fs = require('fs');
const axios = require('axios');
const morgan = require('morgan');
const initMetaAxiosLogger = require('./utils/metaAxiosLogger');
initMetaAxiosLogger();

const { checkRedisHealth } = require('./config/redis');
const { MONGO_CONNECT_OPTIONS } = require('./config/db');
const { perfContextMiddleware, createMorganPerfMiddleware } = require('./middleware/perfMonitor');
const { attachMongoCommandMonitor } = require('./utils/mongoPerfPlugin');
const errorHandler = require('./middleware/errorHandler');
const { getPublicBaseUrl } = require('./utils/urlHelper');
const apiRoutes = require('./routes');

const app = express();
const server = http.createServer(app);
// origin: 'http://localhost:5173'
const io = new Server(server, {
  cors: {
    origin: process.env.FRONTEND_URL,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    credentials: true
  },
  allowEIO3: true,
  transports: ['websocket', 'polling']
});

app.set('socketio', io);
app.set('io', io);

// 1. Universal CORS config
app.use(cors({
  origin: process.env.FRONTEND_URL,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
  credentials: true,
  exposedHeaders: ['X-Total-Count', 'X-Has-More', 'Server-Timing', 'X-DB-Queries', 'X-Payload-Bytes']
}));

// 1b. Non-intrusive API performance context & Morgan telemetry (PII-safe)
app.use(perfContextMiddleware);
app.use(createMorganPerfMiddleware(morgan));

const webhookJsonParser = express.json({
  limit: '200mb',
  verify: (req, res, buf) => {
    req.rawBody = buf;
  }
});

const standardJsonParser = express.json({
  limit: '200mb'
});

function isWebhookRoute(req) {
  const pathUrl = req.originalUrl || req.url || '';
  return pathUrl.startsWith('/api/webhook') || pathUrl.startsWith('/api/whatsapp/webhook');
}

// 2. Body Parsers (BEFORE routes)
app.use((req, res, next) => {
  // GET and HEAD requests have no body semantics; skip body parsing to prevent errors if client sends stale/malformed body
  if (req.method === 'GET' || req.method === 'HEAD') {
    req.body = req.body || {};
    return next();
  }
  // Scope rawBody buffer retention strictly to Meta webhook routes that perform HMAC signature checks
  const parser = isWebhookRoute(req) ? webhookJsonParser : standardJsonParser;
  return parser(req, res, next);
});

// Catch body-parser JSON SyntaxErrors immediately
app.use((err, req, res, next) => {
  if (err instanceof SyntaxError && (err.status === 400 || err.statusCode === 400) && 'body' in err) {
    return res.status(400).json({
      success: false,
      code: 'INVALID_JSON_BODY',
      error: `Invalid JSON payload in request body: ${err.message}. Please check your JSON syntax (use double quotes for property names and strings).`
    });
  }
  next(err);
});

app.use(express.urlencoded({ limit: '200mb', extended: true }));

// Ensure uploads folder exists and serve it statically
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}
app.use('/uploads', express.static(uploadsDir));

// Mount Modular API Routes Architecture
app.use('/api', apiRoutes);

// Socket Room Listeners
io.on('connection', (socket) => {
  console.log(`[SOCKET] User connected: ${socket.id}`);

  socket.on('join_user_room', (userId) => {
    socket.join(`user_${userId}`);
    console.log(`[SOCKET] User ${userId} joined room: user_${userId}`);
  });

  // Relay team WebRTC signaling events directly to authorized target user socket room
  socket.on('team_call:signal', (data) => {
    const { targetUserId, callId, signalType, payload } = data || {};
    if (targetUserId) {
      io.to(`user_${targetUserId}`).emit('team_call:signal', {
        callId,
        senderUserId: data.senderUserId,
        signalType,
        payload
      });
    }
  });

  socket.on('disconnect', async () => {
    console.log(`[SOCKET] User disconnected: ${socket.id}`);
    if (socket.userId) {
      try {
        const { TeamCallParticipant } = require('./models');
        const teamCallController = require('./controllers/teamCall.controller');

        const activeParticipants = await TeamCallParticipant.find({
          userId: socket.userId,
          status: { $in: ['INVITED', 'RINGING', 'ACCEPTED', 'JOINED'] }
        }).select('_id workspaceId').lean();

        if (activeParticipants.length > 0) {
          const participantIds = activeParticipants.map((p) => p._id);
          await TeamCallParticipant.updateMany(
            { _id: { $in: participantIds } },
            { $set: { status: 'LEFT', leftAt: new Date() } }
          );

          const workspaceIds = Array.from(
            new Set(activeParticipants.map((p) => p.workspaceId?.toString()).filter(Boolean))
          );
          for (const wsId of workspaceIds) {
            await teamCallController._cleanupStaleCalls(wsId, io);
          }
        }
      } catch (err) {
        console.error('[SOCKET DISCONNECT ERROR] Team call cleanup failed:', err);
      }
    }
  });
});


// MongoDB Connection & Background Workers
const MONGO_URI = process.env.MONGO_URL || process.env.MOGO_URL || 'mongodb://localhost:27017/whatsapp_crm_new';
mongoose.connection.on('connected', () => {
  try {
    attachMongoCommandMonitor(mongoose.connection.getClient());
  } catch (e) {}
});
mongoose.connect(MONGO_URI, MONGO_CONNECT_OPTIONS)
  .then(async () => {
    try {
      attachMongoCommandMonitor(mongoose.connection.getClient());
    } catch (e) {}
    console.log('MongoDB Connected to:', mongoose.connection.port);
    // Ensure all existing users have featuresEnabled.groups and adsResponses initialized to false
    try {
      const { User } = require('./models');
      await User.updateMany(
        { 'featuresEnabled.groups': { $exists: false } },
        { $set: { 'featuresEnabled.groups': false } }
      );
      await User.updateMany(
        { 'featuresEnabled.adsResponses': { $exists: false } },
        { $set: { 'featuresEnabled.adsResponses': false } }
      );
    } catch (gErr) {
      console.error('[MIGRATION] Error ensuring default feature flags:', gErr.message);
    }
    // Start background workers after MongoDB is successfully connected
    const campaignWorker = require('./workers/campaignWorker');
    campaignWorker.start(io);
    const workflowScheduler = require('./workers/workflowScheduler');
    workflowScheduler.start(io);
    const emailPollerWorker = require('./workers/emailPollerWorker');
    emailPollerWorker.start(io);
    const taskNotificationService = require('./services/taskNotification.service');
    taskNotificationService.startOverdueTaskWorker();
  })
  .catch(err => console.error('MongoDB connection error:', err));

// Test route to verify file existence and accessibility
app.get('/test-upload/:filename', async (req, res) => {
  const filename = req.params.filename;
  const filePath = path.join(uploadsDir, filename);

  let exists = false;
  let stats = null;
  try {
    stats = await fs.promises.stat(filePath);
    exists = true;
  } catch (e) {
    exists = false;
  }

  const publicBaseUrl = await getPublicBaseUrl(req);
  const publicUrl = `${publicBaseUrl}/uploads/${filename}`;

  let reachable = false;
  let selfTestError = null;
  try {
    const testRes = await axios.get(publicUrl, {
      headers: { 'ngrok-skip-browser-warning': 'true' },
      timeout: 2000
    });
    reachable = testRes.status === 200;
  } catch (err) {
    selfTestError = err.message;
  }

  res.json({
    filename,
    filePath,
    exists,
    fileInfo: stats ? {
      size: stats.size,
      createdAt: stats.birthtime
    } : null,
    publicUrl,
    reachable,
    selfTestError,
    ngrokWarningExplanation: "Note: Free ngrok urls show an interstitial warning page when accessed via browsers or non-browser agents unless the 'ngrok-skip-browser-warning' header is passed."
  });
});

// Health route for uploads directory
app.get('/health/uploads', async (req, res) => {
  let exists = false;
  let fileCount = 0;
  try {
    const files = await fs.promises.readdir(uploadsDir);
    exists = true;
    fileCount = files.length;
  } catch (e) {
    exists = false;
  }
  res.json({
    uploadsDir,
    exists,
    fileCount
  });
});

// Health route for Redis connection
app.get('/health/redis', async (req, res) => {
  const health = await checkRedisHealth();
  res.status(health.status === 'up' ? 200 : 503).json(health);
});

// Serve React Frontend Build if available or handle SPA route fallbacks (e.g. /onboarding/whatsapp)
const clientDistPath = path.join(__dirname, '../client/dist');
const altClientDistPath = path.join(__dirname, 'client/dist');

if (fs.existsSync(clientDistPath)) {
  app.use(express.static(clientDistPath));
  app.use((req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api') && !req.path.startsWith('/uploads') && !req.path.startsWith('/health')) {
      return res.sendFile(path.join(clientDistPath, 'index.html'));
    }
    next();
  });
} else if (fs.existsSync(altClientDistPath)) {
  app.use(express.static(altClientDistPath));
  app.use((req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api') && !req.path.startsWith('/uploads') && !req.path.startsWith('/health')) {
      return res.sendFile(path.join(altClientDistPath, 'index.html'));
    }
    next();
  });
} else {
  // If backend is running standalone without dist build, handle /onboarding/whatsapp by redirecting to FRONTEND_URL
  app.get('/onboarding/whatsapp', (req, res) => {
    const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/+$/, '');
    return res.redirect(`${frontendUrl}${req.originalUrl}`);
  });
}

// Global Error Handler
app.use(errorHandler);

// Process error resilience
process.on('uncaughtException', (err) => {
  console.error('[UNCAUGHT EXCEPTION]', err.message || err);
});
process.on('unhandledRejection', (reason, promise) => {
  console.error('[UNHANDLED REJECTION]', reason);
});

// Start Server
const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`Server listening on port ${PORT}`);
});
