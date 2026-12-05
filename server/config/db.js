const mongoose = require('mongoose');
const logger = require('../utils/logger');

const MONGO_CONNECT_OPTIONS = {
  monitorCommands: true,
  maxPoolSize: Number(process.env.MONGO_MAX_POOL_SIZE || 50),
  minPoolSize: Number(process.env.MONGO_MIN_POOL_SIZE || 5),
  serverSelectionTimeoutMS: Number(process.env.MONGO_SERVER_SELECTION_TIMEOUT_MS || 10000),
  socketTimeoutMS: Number(process.env.MONGO_SOCKET_TIMEOUT_MS || 45000),
  waitQueueTimeoutMS: Number(process.env.MONGO_WAIT_QUEUE_TIMEOUT_MS || 10000)
};

const connectDB = async () => {
  try {
    const mongoUri = process.env.MONGO_URL || process.env.MONGODB_URI || 'mongodb://localhost:27017/whatsapp-crm';
    await mongoose.connect(mongoUri, MONGO_CONNECT_OPTIONS);
    logger.info(`[DB] Connected to MongoDB`);
  } catch (err) {
    logger.error(`[DB Error] MongoDB connection error: ${err.message}`);
    process.exit(1);
  }
};

module.exports = connectDB;
module.exports.MONGO_CONNECT_OPTIONS = MONGO_CONNECT_OPTIONS;
