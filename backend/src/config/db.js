const mongoose = require('mongoose');
const { MONGO_URI } = require('./env');
const { sanitizeMongoUri, diagnoseMongoError } = require('../utils/dbDiagnostics');

const LOCAL_MONGO_URI = 'mongodb://127.0.0.1:27017/fixit_db';

/**
 * Connect to primary MONGO_URI with automatic fallback to local MongoDB (fixit_db).
 * @param {object} [options]
 * @returns {Promise<{ connected: boolean, mode: 'atlas' | 'local' | 'none', lastError: object | null }>}
 */
async function connectWithFallback({ silent = false } = {}) {
  if (mongoose.connection.readyState === 1) {
    return { connected: true, mode: 'existing', lastError: null };
  }

  if (MONGO_URI) {
    if (!silent) {
      const safeUri = sanitizeMongoUri(MONGO_URI);
      console.log(`[FixIt] Connecting to MongoDB Atlas (${safeUri})...`);
    }
    try {
      await mongoose.connect(MONGO_URI, {
        serverSelectionTimeoutMS: 5000,
        connectTimeoutMS: 10000,
      });
      if (!silent) console.log('✓ [FixIt] MongoDB Atlas connected successfully.');
      return { connected: true, mode: 'atlas', lastError: null };
    } catch (err) {
      if (!silent) {
        const diagnosis = diagnoseMongoError(err);
        console.warn(`[FixIt] Primary MongoDB Atlas connection failed (${diagnosis.type}: ${diagnosis.message})`);
        console.log(`[FixIt] Falling back to local MongoDB at ${LOCAL_MONGO_URI}...`);
      }
    }
  }

  try {
    await mongoose.connect(LOCAL_MONGO_URI, {
      serverSelectionTimeoutMS: 5000,
      connectTimeoutMS: 10000,
    });
    if (!silent) console.log('✓ [FixIt] Connected successfully to local database (fixit_db).');
    return { connected: true, mode: 'local', lastError: null };
  } catch (localErr) {
    const diagnosis = diagnoseMongoError(localErr);
    if (!silent) {
      console.error(`❌ MONGODB CONNECTION FAILED: [${diagnosis.category}] ${diagnosis.message}`);
    }
    return { connected: false, mode: 'none', lastError: diagnosis };
  }
}

module.exports = { connectWithFallback, LOCAL_MONGO_URI };
