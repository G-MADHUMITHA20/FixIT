const { connectWithFallback } = require('../src/config/db');
const User = require('../src/models/User');

const STAFF_SEED = {
  syncKey: 'seed_staff_primary',
  name: 'Malar',
  email: 'malar@gmail.com',
  password: 'password123',
  role: 'staff',
  legacyEmails: ['staff@example.com'],
};

const seedStaff = async () => {
  try {
    const conn = await connectWithFallback();
    if (!conn.connected) {
      process.exit(1);
    }

    const normalizedEmail = STAFF_SEED.email.toLowerCase().trim();
    let staff = await User.findOne({
      $or: [
        { syncKey: STAFF_SEED.syncKey },
        { email: normalizedEmail },
        ...(STAFF_SEED.legacyEmails || []).map((e) => ({ email: e.toLowerCase() })),
      ],
    });

    if (staff) {
      if (staff.lastEditedSource === 'ui') {
        console.log('Staff record was edited via UI; skipping seed overwrite to preserve manual changes.');
        return { status: 'skipped_conflict', user: staff };
      }

      staff.name = STAFF_SEED.name.trim();
      staff.email = normalizedEmail;
      staff.role = STAFF_SEED.role || 'staff';
      staff.syncKey = STAFF_SEED.syncKey;
      staff.lastEditedSource = 'seed';
      await staff.save();

      console.log('Staff account synchronized safely:', staff.email);
      return { status: 'updated', user: staff };
    }

    staff = await User.create({
      name: STAFF_SEED.name.trim(),
      email: normalizedEmail,
      password: STAFF_SEED.password,
      role: STAFF_SEED.role || 'staff',
      syncKey: STAFF_SEED.syncKey,
      lastEditedSource: 'seed',
    });

    console.log('Staff account created successfully:', staff.email);
    return { status: 'created', user: staff };
  } catch (error) {
    console.error('Error synchronizing staff account:', error.message);
    throw error;
  }
};

if (require.main === module) {
  seedStaff()
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}

module.exports = { STAFF_SEED, seedStaff };
