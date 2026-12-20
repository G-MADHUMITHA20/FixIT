const { connectWithFallback } = require('../src/config/db');
const User = require('../src/models/User');

const ADMIN_SEED = {
  syncKey: 'seed_admin_primary',
  name: 'System Admin',
  email: 'admin@fixit.com',
  password: 'adminpassword123',
  role: 'admin',
};

const seedAdmin = async () => {
  try {
    const conn = await connectWithFallback();
    if (!conn.connected) {
      process.exit(1);
    }

    const email = ADMIN_SEED.email.toLowerCase().trim();
    let admin = await User.findOne({
      $or: [{ syncKey: ADMIN_SEED.syncKey }, { email }],
    });

    if (admin) {
      if (admin.lastEditedSource === 'ui') {
        console.log('Admin record was edited via UI; skipping seed overwrite to preserve manual changes.');
        return { status: 'skipped_conflict', user: admin };
      }
      admin.name = ADMIN_SEED.name.trim();
      admin.email = email;
      admin.role = 'admin';
      admin.syncKey = ADMIN_SEED.syncKey;
      admin.lastEditedSource = 'seed';
      await admin.save();
      console.log('Admin synchronized safely:', admin.email);
      return { status: 'updated', user: admin };
    }

    admin = await User.create({
      ...ADMIN_SEED,
      email,
      lastEditedSource: 'seed',
    });
    console.log('Admin created successfully:', admin.email);
    return { status: 'created', user: admin };
  } catch (error) {
    console.error('Error seeding admin:', error.message);
    throw error;
  }
};

if (require.main === module) {
  seedAdmin()
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}

module.exports = { ADMIN_SEED, seedAdmin };
