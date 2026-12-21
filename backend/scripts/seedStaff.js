const { connectWithFallback } = require('../src/config/db');
const User = require('../src/models/User');

const STAFF_SEEDS = [
  {
    syncKey: 'seed_staff_primary',
    name: 'Malar',
    email: 'malar@gmail.com',
    password: 'password123',
    role: 'staff',
    legacyEmails: ['staff@example.com'],
  },
  {
    syncKey: 'seed_staff_ananya',
    name: 'Ananya',
    email: 'ananya@gmail.com',
    password: 'password123',
    role: 'staff',
  },
  {
    syncKey: 'seed_staff_saravanakumar',
    name: 'Saravanakumar',
    email: 'saravanakumar@gmail.com',
    password: 'password123',
    role: 'staff',
  },
];

const STAFF_SEED = STAFF_SEEDS[0];

const seedStaff = async () => {
  try {
    const conn = await connectWithFallback();
    if (!conn.connected) {
      process.exit(1);
    }

    const results = [];
    for (const entry of STAFF_SEEDS) {
      const normalizedEmail = entry.email.toLowerCase().trim();
      let staff = await User.findOne({
        $or: [
          { syncKey: entry.syncKey },
          { email: normalizedEmail },
          ...(entry.legacyEmails || []).map((e) => ({ email: e.toLowerCase() })),
        ],
      });

      if (staff) {
        if (staff.lastEditedSource === 'ui') {
          console.log(`Staff record (${staff.email}) was edited via UI; skipping seed overwrite.`);
          results.push({ status: 'skipped_conflict', user: staff });
          continue;
        }

        staff.name = entry.name.trim();
        staff.email = normalizedEmail;
        staff.role = entry.role || 'staff';
        staff.syncKey = entry.syncKey;
        staff.lastEditedSource = 'seed';
        await staff.save();

        console.log('Staff account synchronized safely:', staff.email);
        results.push({ status: 'updated', user: staff });
      } else {
        staff = await User.create({
          name: entry.name.trim(),
          email: normalizedEmail,
          password: entry.password,
          role: entry.role || 'staff',
          syncKey: entry.syncKey,
          lastEditedSource: 'seed',
        });

        console.log('Staff account created successfully:', staff.email);
        results.push({ status: 'created', user: staff });
      }
    }

    return results;
  } catch (error) {
    console.error('Error synchronizing staff accounts:', error.message);
    throw error;
  }
};

if (require.main === module) {
  seedStaff()
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}

module.exports = { STAFF_SEED, STAFF_SEEDS, seedStaff };
