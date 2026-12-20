const { PORT = 5000, isGeminiApiKeyConfigured, getGemmaModel } = require('./config/env');
const app = require('./app');
const { connectWithFallback } = require('./config/db');
const { syncAll, startSeedWatcher } = require('./services/syncService');

// Global state tracking for database health check endpoint
app.locals.dbState = {
  connected: false,
  lastError: null,
  connecting: true,
};

// Start HTTP server so health checks and dashboard APIs are responsive
const server = app.listen(PORT, () => {
  console.log(`[FixIt] Backend server running on http://localhost:${PORT}`);
  console.log(`[FixIt] Health endpoint: http://localhost:${PORT}/api/health`);
  console.log(`[FixIt] Gemini API configured: ${typeof isGeminiApiKeyConfigured === 'function' ? isGeminiApiKeyConfigured() : Boolean(process.env.GEMINI_API_KEY)}`);
  console.log(`[FixIt] Gemma Model: ${typeof getGemmaModel === 'function' ? getGemmaModel() : (process.env.GEMMA_MODEL || 'gemma-4-26b-a4b-it')}`);
});

async function initializeDatabaseAndSync() {
  const result = await connectWithFallback();
  app.locals.dbState = {
    connected: result.connected,
    lastError: result.lastError,
    connecting: false,
  };

  if (result.connected) {
    try {
      await syncAll({ force: false, reason: 'startup' });
      startSeedWatcher();
    } catch (syncErr) {
      console.error('[SyncService] Startup synchronization error:', syncErr.message);
    }
  }
}

initializeDatabaseAndSync();

module.exports = server;
