const { connectWithFallback } = require('../src/config/db');
const { syncAll } = require('../src/services/syncService');

const force = process.argv.includes('--force');

(async () => {
  const conn = await connectWithFallback();
  if (!conn.connected) {
    process.exit(1);
  }
  const results = await syncAll({ force, reason: 'cli' });
  console.log('Sync results:', JSON.stringify(results, null, 2));
  process.exit(0);
})().catch((err) => {
  console.error('Sync failed:', err);
  process.exit(1);
});
