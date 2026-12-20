const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const User = require('../models/User');
const PortalConfig = require('../models/PortalConfig');
const SyncState = require('../models/SyncState');
const eventService = require('./eventService');

const SEED_ADMIN_PATH = path.resolve(__dirname, '../../scripts/seedAdmin.js');
const SEED_STAFF_PATH = path.resolve(__dirname, '../../scripts/seedStaff.js');
const PORTAL_DEFAULTS_PATH = path.resolve(__dirname, '../config/portalDefaults.js');

function computeFileHash(filePath) {
  const content = fs.readFileSync(filePath, 'utf8');
  return crypto.createHash('sha256').update(content).digest('hex');
}

function loadFreshModule(modulePath) {
  const resolved = require.resolve(modulePath);
  delete require.cache[resolved];
  return require(resolved);
}

async function upsertSyncState(key, filePath, fileHash, lastStatus, lastMessage) {
  await SyncState.findOneAndUpdate(
    { key },
    {
      key,
      filePath,
      fileHash,
      lastSyncedAt: new Date(),
      lastStatus,
      lastMessage,
    },
    { upsert: true, new: true }
  );
}

async function syncSeedUser({ key, filePath, seedData, force = false }) {
  const fileHash = computeFileHash(filePath);
  const prevState = await SyncState.findOne({ key });

  if (!force && prevState && prevState.fileHash === fileHash) {
    return { key, status: 'unchanged', message: 'File hash unchanged' };
  }

  const normalizedEmail = (seedData.email || '').toLowerCase().trim();
  const legacyQueries = (seedData.legacyEmails || []).map((e) => ({
    email: e.toLowerCase().trim(),
  }));

  let existing = await User.findOne({
    $or: [
      { syncKey: seedData.syncKey },
      { email: normalizedEmail },
      ...legacyQueries,
    ],
  });

  if (!existing) {
    const created = await User.create({
      name: seedData.name.trim(),
      email: normalizedEmail,
      password: seedData.password,
      role: seedData.role,
      syncKey: seedData.syncKey,
      lastEditedSource: 'seed',
    });
    const msg = `Created ${seedData.role} record (${created.email})`;
    await upsertSyncState(key, filePath, fileHash, 'created', msg);
    return { key, status: 'created', message: msg, userId: created._id };
  }

  if (existing.lastEditedSource === 'ui' && !force) {
    const msg = `Skipped overwrite: ${existing.email} was manually edited via UI`;
    await upsertSyncState(key, filePath, fileHash, 'skipped_conflict', msg);
    return { key, status: 'skipped_conflict', message: msg, userId: existing._id };
  }

  existing.name = seedData.name.trim();
  existing.email = normalizedEmail;
  existing.role = seedData.role;
  existing.syncKey = seedData.syncKey;
  existing.lastEditedSource = 'seed';
  await existing.save();

  const msg = `Synchronized ${seedData.role} record (${existing.email})`;
  await upsertSyncState(key, filePath, fileHash, 'updated', msg);
  return { key, status: 'updated', message: msg, userId: existing._id };
}

async function syncPortalDefaults({ force = false } = {}) {
  const key = 'portal_defaults';
  const fileHash = computeFileHash(PORTAL_DEFAULTS_PATH);
  const prevState = await SyncState.findOne({ key });

  const defaults = loadFreshModule(PORTAL_DEFAULTS_PATH);
  let config = await PortalConfig.findOne({ key: 'default' });

  if (!config) {
    config = await PortalConfig.create({
      key: 'default',
      ...defaults,
      lastEditedSource: 'seed',
    });
    const msg = 'Initialized default portal configuration in MongoDB';
    await upsertSyncState(key, PORTAL_DEFAULTS_PATH, fileHash, 'created', msg);
    eventService.broadcast('portal_config_updated', { source: 'seed' });
    return { key, status: 'created', message: msg };
  }

  if (!force && prevState && prevState.fileHash === fileHash) {
    return { key, status: 'unchanged', message: 'File hash unchanged' };
  }

  if (config.lastEditedSource === 'ui' && !force) {
    const msg = 'Skipped overwrite: portal configuration was manually edited via UI';
    await upsertSyncState(key, PORTAL_DEFAULTS_PATH, fileHash, 'skipped_conflict', msg);
    return { key, status: 'skipped_conflict', message: msg };
  }

  Object.assign(config, defaults, { lastEditedSource: 'seed' });
  await config.save();

  const msg = 'Synchronized portal configuration from portalDefaults.js';
  await upsertSyncState(key, PORTAL_DEFAULTS_PATH, fileHash, 'updated', msg);
  eventService.broadcast('portal_config_updated', { source: 'seed' });
  return { key, status: 'updated', message: msg };
}

async function syncAll({ force = false, reason = 'manual' } = {}) {
  const results = [];

  const { ADMIN_SEED } = loadFreshModule(SEED_ADMIN_PATH);
  results.push(
    await syncSeedUser({
      key: 'seed_admin',
      filePath: SEED_ADMIN_PATH,
      seedData: ADMIN_SEED,
      force,
    })
  );

  const { STAFF_SEED } = loadFreshModule(SEED_STAFF_PATH);
  results.push(
    await syncSeedUser({
      key: 'seed_staff',
      filePath: SEED_STAFF_PATH,
      seedData: STAFF_SEED,
      force,
    })
  );

  results.push(await syncPortalDefaults({ force }));

  const changed = results.filter((r) => r.status === 'created' || r.status === 'updated');
  if (changed.length > 0) {
    console.log(`[SyncService] (${reason}) Applied ${changed.length} change(s):`, changed.map((c) => `${c.key}:${c.status}`).join(', '));
    eventService.broadcast('staff_updated', { source: 'seed', reason });
  }

  return results;
}

let watchersStarted = false;

function startSeedWatcher() {
  if (watchersStarted || process.env.NODE_ENV === 'production') {
    return;
  }
  watchersStarted = true;

  const watchedFiles = [SEED_ADMIN_PATH, SEED_STAFF_PATH, PORTAL_DEFAULTS_PATH];
  let debounceTimer = null;

  for (const filePath of watchedFiles) {
    if (!fs.existsSync(filePath)) continue;
    try {
      fs.watch(filePath, () => {
        if (debounceTimer) clearTimeout(debounceTimer);
        debounceTimer = setTimeout(async () => {
          try {
            await syncAll({ force: false, reason: 'file_watch' });
          } catch (err) {
            console.error('[SyncService] File-watch sync failed:', err.message);
          }
        }, 500);
      });
    } catch (err) {
      console.warn(`[SyncService] Could not watch ${filePath}:`, err.message);
    }
  }

  console.log('[SyncService] Development file-change watcher active for seedAdmin.js, seedStaff.js, and portalDefaults.js.');
}

module.exports = {
  syncAll,
  syncPortalDefaults,
  startSeedWatcher,
};
