const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const User = require('../models/User');
const PortalConfig = require('../models/PortalConfig');
const SyncState = require('../models/SyncState');
const eventService = require('./eventService');

const SEED_ADMIN_PATH = path.resolve(__dirname, '../../scripts/seedAdmin.js');
const SEED_STAFF_PATH = path.resolve(__dirname, '../../scripts/seedStaff.js');
const SEED_TECHNICIANS_PATH = path.resolve(__dirname, '../../scripts/seedTechnicians.js');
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

/**
 * Export all technicians from MongoDB (source of truth) to backend/scripts/seedTechnicians.js
 * so that all edited fields (workerId, name, email, phone, specialization, designation,
 * experienceYears, department, availabilityStatus, maxAssignments, isActive) stay synchronized.
 */
async function exportTechniciansToSeedFile() {
  const technicians = await User.find({ role: 'technician' })
    .select('-password')
    .sort({ technicianId: 1, name: 1 })
    .lean();

  const formatted = technicians.map((t) => {
    const idVal = t.technicianId || t.workerId || `TECH-${t._id.toString().slice(-4).toUpperCase()}`;
    return {
      workerId: idVal,
      technicianId: idVal,
      name: t.name || '',
      email: t.email || '',
      role: 'technician',
      specialization: t.specialization || 'General Maintenance',
      designation: t.designation || 'Facilities Technician',
      experienceYears: t.experienceYears !== undefined ? t.experienceYears : 2,
      department: t.department || 'Campus Facilities',
      availabilityStatus: t.availabilityStatus || 'Available',
      isAvailable: t.isAvailable !== undefined ? Boolean(t.isAvailable) : (t.availabilityStatus || 'Available') === 'Available',
      activeAssignmentsCount: t.activeAssignmentsCount || 0,
      completedAssignmentsCount: t.completedAssignmentsCount || 0,
      maxAssignments: t.maxAssignments || 4,
      phone: t.phone || '',
      isActive: t.isActive !== undefined ? Boolean(t.isActive) : true,
    };
  });

  const fileContent = `// FixIt Campus Technicians Configuration (Synchronized with MongoDB)
const { connectWithFallback } = require('../src/config/db');
const User = require('../src/models/User');

const CAMPUS_TECHNICIANS_32 = ${JSON.stringify(formatted, null, 2)};

const seedTechnicians = async () => {
  try {
    const conn = await connectWithFallback();
    if (!conn.connected) {
      throw new Error('Unable to connect to MongoDB');
    }

    let createdCount = 0;
    let skippedCount = 0;

    for (const worker of CAMPUS_TECHNICIANS_32) {
      const existing = await User.findOne({
        $or: [
          { email: worker.email.toLowerCase().trim() },
          { technicianId: worker.technicianId },
          { workerId: worker.workerId },
        ],
      });

      if (!existing) {
        await User.create({
          ...worker,
          email: worker.email.toLowerCase().trim(),
          password: 'Password@123',
          lastEditedSource: 'seed',
        });
        createdCount++;
      } else {
        skippedCount++;
      }
    }

    return { createdCount, skippedCount, total: CAMPUS_TECHNICIANS_32.length };
  } catch (error) {
    console.error('Error seeding technicians:', error);
    throw error;
  }
};

if (require.main === module) {
  seedTechnicians()
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}

module.exports = { seedTechnicians, CAMPUS_TECHNICIANS_32 };
`;

  fs.writeFileSync(SEED_TECHNICIANS_PATH, fileContent, 'utf8');
  const newHash = computeFileHash(SEED_TECHNICIANS_PATH);
  await upsertSyncState(
    'seed_technicians',
    SEED_TECHNICIANS_PATH,
    newHash,
    'updated',
    `Exported ${formatted.length} technicians from MongoDB`
  );
  return { count: formatted.length, fileHash: newHash };
}

async function syncSeedTechnicians({ force = false } = {}) {
  const key = 'seed_technicians';
  if (!fs.existsSync(SEED_TECHNICIANS_PATH)) {
    return { key, status: 'unchanged', message: 'seedTechnicians.js not found' };
  }

  const fileHash = computeFileHash(SEED_TECHNICIANS_PATH);
  const prevState = await SyncState.findOne({ key });

  if (!force && prevState && prevState.fileHash === fileHash) {
    return { key, status: 'unchanged', message: 'File hash unchanged' };
  }

  const { CAMPUS_TECHNICIANS_32 } = loadFreshModule(SEED_TECHNICIANS_PATH);
  if (!Array.isArray(CAMPUS_TECHNICIANS_32)) {
    return { key, status: 'unchanged', message: 'No technician array exported' };
  }

  let updated = 0;
  let created = 0;
  let skippedConflicts = 0;

  for (const tech of CAMPUS_TECHNICIANS_32) {
    const idVal = (tech.technicianId || tech.workerId || '').trim();
    const emailVal = (tech.email || '').toLowerCase().trim();
    if (!emailVal) continue;

    const existing = await User.findOne({
      $or: [
        ...(idVal ? [{ technicianId: idVal }, { workerId: idVal }] : []),
        { email: emailVal },
      ],
    });

    if (!existing) {
      await User.create({
        ...tech,
        technicianId: idVal,
        workerId: idVal,
        email: emailVal,
        password: tech.password || 'Password@123',
        role: 'technician',
        lastEditedSource: 'seed',
      });
      created++;
    } else if (existing.lastEditedSource === 'ui' && !force) {
      skippedConflicts++;
    } else {
      existing.name = (tech.name || existing.name).trim();
      existing.email = emailVal;
      if (idVal) {
        existing.technicianId = idVal;
        existing.workerId = idVal;
      }
      if (tech.specialization !== undefined) existing.specialization = tech.specialization;
      if (tech.designation !== undefined) existing.designation = tech.designation;
      if (tech.experienceYears !== undefined) existing.experienceYears = Number(tech.experienceYears) || 0;
      if (tech.department !== undefined) existing.department = tech.department;
      if (tech.availabilityStatus !== undefined) {
        existing.availabilityStatus = tech.availabilityStatus;
        existing.isAvailable = tech.availabilityStatus === 'Available';
      }
      if (tech.maxAssignments !== undefined) existing.maxAssignments = Number(tech.maxAssignments) || 4;
      if (tech.phone !== undefined) existing.phone = tech.phone;
      if (tech.isActive !== undefined) existing.isActive = Boolean(tech.isActive);
      existing.lastEditedSource = 'seed';
      await existing.save();
      updated++;
    }
  }

  const msg = `Synced technicians from seed (created: ${created}, updated: ${updated}, conflicts skipped: ${skippedConflicts})`;
  await upsertSyncState(key, SEED_TECHNICIANS_PATH, fileHash, updated + created > 0 ? 'updated' : 'skipped_conflict', msg);
  if (updated + created > 0) {
    eventService.broadcast('worker_updated', { source: 'seed' });
  }
  return { key, status: updated + created > 0 ? 'updated' : 'skipped_conflict', message: msg };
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

  const staffModule = loadFreshModule(SEED_STAFF_PATH);
  const staffEntries = Array.isArray(staffModule.STAFF_SEEDS)
    ? staffModule.STAFF_SEEDS
    : [staffModule.STAFF_SEED];

  const staffFileHash = computeFileHash(SEED_STAFF_PATH);
  const prevStaffState = await SyncState.findOne({ key: 'seed_staff' });
  if (!force && prevStaffState && prevStaffState.fileHash === staffFileHash) {
    results.push({ key: 'seed_staff', status: 'unchanged', message: 'File hash unchanged' });
  } else {
    for (let idx = 0; idx < staffEntries.length; idx++) {
      const entry = staffEntries[idx];
      const entryKey = idx === 0 ? 'seed_staff' : `seed_staff_${entry.syncKey || idx}`;
      results.push(
        await syncSeedUser({
          key: entryKey,
          filePath: SEED_STAFF_PATH,
          seedData: entry,
          force,
        })
      );
    }
    await upsertSyncState(
      'seed_staff',
      SEED_STAFF_PATH,
      staffFileHash,
      'updated',
      `Synchronized ${staffEntries.length} staff seed record(s)`
    );
  }

  results.push(await syncPortalDefaults({ force }));
  results.push(await syncSeedTechnicians({ force }));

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

  const watchedFiles = [SEED_ADMIN_PATH, SEED_STAFF_PATH, SEED_TECHNICIANS_PATH, PORTAL_DEFAULTS_PATH];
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
  exportTechniciansToSeedFile,
  syncSeedTechnicians,
  startSeedWatcher,
};
