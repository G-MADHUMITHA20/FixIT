// FixIt AI Worker / Technician Seeder (32 Campus Technicians: 4 per Specialization)
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const dns = require('dns');
try {
  dns.setServers(['8.8.8.8', '8.8.4.4']);
} catch (e) {
  // Ignore if not supported in environment
}
const mongoose = require('mongoose');
const User = require('../src/models/User');

const MONGO_URI = process.env.MONGO_URI;

const CAMPUS_TECHNICIANS_32 = [
  // 1. Electrician (4 workers)
  {
    workerId: 'ELEC-01',
    name: 'Ramesh Kumar',
    email: 'elec1@fixit.campus',
    password: 'password123',
    role: 'technician',
    specialization: 'Electrician',
    availabilityStatus: 'Available',
    isAvailable: true,
    activeAssignmentsCount: 0,
    maxAssignments: 4,
    phone: '+91 98001 01001',
    isActive: true,
  },
  {
    workerId: 'ELEC-02',
    name: 'Priya Sharma',
    email: 'elec2@fixit.campus',
    password: 'password123',
    role: 'technician',
    specialization: 'Electrician',
    availabilityStatus: 'Available',
    isAvailable: true,
    activeAssignmentsCount: 0,
    maxAssignments: 4,
    phone: '+91 98001 01002',
    isActive: true,
  },
  {
    workerId: 'ELEC-03',
    name: 'Vignesh M',
    email: 'elec3@fixit.campus',
    password: 'password123',
    role: 'technician',
    specialization: 'Electrician',
    availabilityStatus: 'Available',
    isAvailable: true,
    activeAssignmentsCount: 0,
    maxAssignments: 3,
    phone: '+91 98001 01003',
    isActive: true,
  },
  {
    workerId: 'ELEC-04',
    name: 'Anand Verma',
    email: 'elec4@fixit.campus',
    password: 'password123',
    role: 'technician',
    specialization: 'Electrician',
    availabilityStatus: 'Available',
    isAvailable: true,
    activeAssignmentsCount: 0,
    maxAssignments: 4,
    phone: '+91 98001 01004',
    isActive: true,
  },

  // 2. Plumber (4 workers)
  {
    workerId: 'PLUM-01',
    name: 'Prakash Raj',
    email: 'plum1@fixit.campus',
    password: 'password123',
    role: 'technician',
    specialization: 'Plumber',
    availabilityStatus: 'Available',
    isAvailable: true,
    activeAssignmentsCount: 0,
    maxAssignments: 4,
    phone: '+91 98001 02001',
    isActive: true,
  },
  {
    workerId: 'PLUM-02',
    name: 'Murugan S',
    email: 'plum2@fixit.campus',
    password: 'password123',
    role: 'technician',
    specialization: 'Plumber',
    availabilityStatus: 'Available',
    isAvailable: true,
    activeAssignmentsCount: 0,
    maxAssignments: 3,
    phone: '+91 98001 02002',
    isActive: true,
  },
  {
    workerId: 'PLUM-03',
    name: 'Gopal Krishnan',
    email: 'plum3@fixit.campus',
    password: 'password123',
    role: 'technician',
    specialization: 'Plumber',
    availabilityStatus: 'Available',
    isAvailable: true,
    activeAssignmentsCount: 0,
    maxAssignments: 4,
    phone: '+91 98001 02003',
    isActive: true,
  },
  {
    workerId: 'PLUM-04',
    name: 'Sanjay Patil',
    email: 'plum4@fixit.campus',
    password: 'password123',
    role: 'technician',
    specialization: 'Plumber',
    availabilityStatus: 'Available',
    isAvailable: true,
    activeAssignmentsCount: 0,
    maxAssignments: 4,
    phone: '+91 98001 02004',
    isActive: true,
  },

  // 3. Carpenter (4 workers)
  {
    workerId: 'CARP-01',
    name: 'Karthik S',
    email: 'carp1@fixit.campus',
    password: 'password123',
    role: 'technician',
    specialization: 'Carpenter',
    availabilityStatus: 'Available',
    isAvailable: true,
    activeAssignmentsCount: 0,
    maxAssignments: 3,
    phone: '+91 98001 03001',
    isActive: true,
  },
  {
    workerId: 'CARP-02',
    name: 'Joseph Anthony',
    email: 'carp2@fixit.campus',
    password: 'password123',
    role: 'technician',
    specialization: 'Carpenter',
    availabilityStatus: 'Available',
    isAvailable: true,
    activeAssignmentsCount: 0,
    maxAssignments: 4,
    phone: '+91 98001 03002',
    isActive: true,
  },
  {
    workerId: 'CARP-03',
    name: 'Manoj Tiwari',
    email: 'carp3@fixit.campus',
    password: 'password123',
    role: 'technician',
    specialization: 'Carpenter',
    availabilityStatus: 'Available',
    isAvailable: true,
    activeAssignmentsCount: 0,
    maxAssignments: 3,
    phone: '+91 98001 03003',
    isActive: true,
  },
  {
    workerId: 'CARP-04',
    name: 'David Raj',
    email: 'carp4@fixit.campus',
    password: 'password123',
    role: 'technician',
    specialization: 'Carpenter',
    availabilityStatus: 'Available',
    isAvailable: true,
    activeAssignmentsCount: 0,
    maxAssignments: 4,
    phone: '+91 98001 03004',
    isActive: true,
  },

  // 4. IT Technician (4 workers)
  {
    workerId: 'IT-01',
    name: 'Suresh Babu',
    email: 'it1@fixit.campus',
    password: 'password123',
    role: 'technician',
    specialization: 'IT Technician',
    availabilityStatus: 'Available',
    isAvailable: true,
    activeAssignmentsCount: 0,
    maxAssignments: 5,
    phone: '+91 98001 04001',
    isActive: true,
  },
  {
    workerId: 'IT-02',
    name: 'Divya Nair',
    email: 'it2@fixit.campus',
    password: 'password123',
    role: 'technician',
    specialization: 'IT Technician',
    availabilityStatus: 'Available',
    isAvailable: true,
    activeAssignmentsCount: 0,
    maxAssignments: 5,
    phone: '+91 98001 04002',
    isActive: true,
  },
  {
    workerId: 'IT-03',
    name: 'Arvind Swamy',
    email: 'it3@fixit.campus',
    password: 'password123',
    role: 'technician',
    specialization: 'IT Technician',
    availabilityStatus: 'Available',
    isAvailable: true,
    activeAssignmentsCount: 0,
    maxAssignments: 4,
    phone: '+91 98001 04003',
    isActive: true,
  },
  {
    workerId: 'IT-04',
    name: 'Rohit Sen',
    email: 'it4@fixit.campus',
    password: 'password123',
    role: 'technician',
    specialization: 'IT Technician',
    availabilityStatus: 'Available',
    isAvailable: true,
    activeAssignmentsCount: 0,
    maxAssignments: 5,
    phone: '+91 98001 04004',
    isActive: true,
  },

  // 5. Laboratory Technician (4 workers)
  {
    workerId: 'LAB-01',
    name: 'Dr. K. Meenakshi',
    email: 'lab1@fixit.campus',
    password: 'password123',
    role: 'technician',
    specialization: 'Laboratory Technician',
    availabilityStatus: 'Available',
    isAvailable: true,
    activeAssignmentsCount: 0,
    maxAssignments: 4,
    phone: '+91 98001 05001',
    isActive: true,
  },
  {
    workerId: 'LAB-02',
    name: 'Balaji R',
    email: 'lab2@fixit.campus',
    password: 'password123',
    role: 'technician',
    specialization: 'Laboratory Technician',
    availabilityStatus: 'Available',
    isAvailable: true,
    activeAssignmentsCount: 0,
    maxAssignments: 4,
    phone: '+91 98001 05002',
    isActive: true,
  },
  {
    workerId: 'LAB-03',
    name: 'Geetha Raman',
    email: 'lab3@fixit.campus',
    password: 'password123',
    role: 'technician',
    specialization: 'Laboratory Technician',
    availabilityStatus: 'Available',
    isAvailable: true,
    activeAssignmentsCount: 0,
    maxAssignments: 3,
    phone: '+91 98001 05003',
    isActive: true,
  },
  {
    workerId: 'LAB-04',
    name: 'Farooq Ahmed',
    email: 'lab4@fixit.campus',
    password: 'password123',
    role: 'technician',
    specialization: 'Laboratory Technician',
    availabilityStatus: 'Available',
    isAvailable: true,
    activeAssignmentsCount: 0,
    maxAssignments: 4,
    phone: '+91 98001 05004',
    isActive: true,
  },

  // 6. Housekeeping / Cleaner (4 workers)
  {
    workerId: 'CLN-01',
    name: 'Naveen Kumar',
    email: 'cln1@fixit.campus',
    password: 'password123',
    role: 'technician',
    specialization: 'Housekeeping / Cleaner',
    availabilityStatus: 'Available',
    isAvailable: true,
    activeAssignmentsCount: 0,
    maxAssignments: 5,
    phone: '+91 98001 06001',
    isActive: true,
  },
  {
    workerId: 'CLN-02',
    name: 'Lakshmi Devi',
    email: 'cln2@fixit.campus',
    password: 'password123',
    role: 'technician',
    specialization: 'Housekeeping / Cleaner',
    availabilityStatus: 'Available',
    isAvailable: true,
    activeAssignmentsCount: 0,
    maxAssignments: 5,
    phone: '+91 98001 06002',
    isActive: true,
  },
  {
    workerId: 'CLN-03',
    name: 'Selvam P',
    email: 'cln3@fixit.campus',
    password: 'password123',
    role: 'technician',
    specialization: 'Housekeeping / Cleaner',
    availabilityStatus: 'Available',
    isAvailable: true,
    activeAssignmentsCount: 0,
    maxAssignments: 4,
    phone: '+91 98001 06003',
    isActive: true,
  },
  {
    workerId: 'CLN-04',
    name: 'Saravanan V',
    email: 'cln4@fixit.campus',
    password: 'password123',
    role: 'technician',
    specialization: 'Housekeeping / Cleaner',
    availabilityStatus: 'Available',
    isAvailable: true,
    activeAssignmentsCount: 0,
    maxAssignments: 5,
    phone: '+91 98001 06004',
    isActive: true,
  },

  // 7. Civil Maintenance Worker (4 workers)
  {
    workerId: 'CIV-01',
    name: 'Dinesh R',
    email: 'civ1@fixit.campus',
    password: 'password123',
    role: 'technician',
    specialization: 'Civil Maintenance Worker',
    availabilityStatus: 'Available',
    isAvailable: true,
    activeAssignmentsCount: 0,
    maxAssignments: 4,
    phone: '+91 98001 07001',
    isActive: true,
  },
  {
    workerId: 'CIV-02',
    name: 'Rajesh G',
    email: 'civ2@fixit.campus',
    password: 'password123',
    role: 'technician',
    specialization: 'Civil Maintenance Worker',
    availabilityStatus: 'Available',
    isAvailable: true,
    activeAssignmentsCount: 0,
    maxAssignments: 4,
    phone: '+91 98001 07002',
    isActive: true,
  },
  {
    workerId: 'CIV-03',
    name: 'Sundar Pichai',
    email: 'civ3@fixit.campus',
    password: 'password123',
    role: 'technician',
    specialization: 'Civil Maintenance Worker',
    availabilityStatus: 'Available',
    isAvailable: true,
    activeAssignmentsCount: 0,
    maxAssignments: 3,
    phone: '+91 98001 07003',
    isActive: true,
  },
  {
    workerId: 'CIV-04',
    name: 'Muthu Vel',
    email: 'civ4@fixit.campus',
    password: 'password123',
    role: 'technician',
    specialization: 'Civil Maintenance Worker',
    availabilityStatus: 'Available',
    isAvailable: true,
    activeAssignmentsCount: 0,
    maxAssignments: 4,
    phone: '+91 98001 07004',
    isActive: true,
  },

  // 8. HVAC / AC Technician (4 workers)
  {
    workerId: 'HVAC-01',
    name: 'Imran Khan',
    email: 'hvac1@fixit.campus',
    password: 'password123',
    role: 'technician',
    specialization: 'HVAC / AC Technician',
    availabilityStatus: 'Available',
    isAvailable: true,
    activeAssignmentsCount: 0,
    maxAssignments: 4,
    phone: '+91 98001 08001',
    isActive: true,
  },
  {
    workerId: 'HVAC-02',
    name: 'Vijay Raghavan',
    email: 'hvac2@fixit.campus',
    password: 'password123',
    role: 'technician',
    specialization: 'HVAC / AC Technician',
    availabilityStatus: 'Available',
    isAvailable: true,
    activeAssignmentsCount: 0,
    maxAssignments: 4,
    phone: '+91 98001 08002',
    isActive: true,
  },
  {
    workerId: 'HVAC-03',
    name: 'Deepak Joshi',
    email: 'hvac3@fixit.campus',
    password: 'password123',
    role: 'technician',
    specialization: 'HVAC / AC Technician',
    availabilityStatus: 'Available',
    isAvailable: true,
    activeAssignmentsCount: 0,
    maxAssignments: 4,
    phone: '+91 98001 08003',
    isActive: true,
  },
  {
    workerId: 'HVAC-04',
    name: 'Syed Mansoor',
    email: 'hvac4@fixit.campus',
    password: 'password123',
    role: 'technician',
    specialization: 'HVAC / AC Technician',
    availabilityStatus: 'Available',
    isAvailable: true,
    activeAssignmentsCount: 0,
    maxAssignments: 4,
    phone: '+91 98001 08004',
    isActive: true,
  },
];

const seedTechnicians = async () => {
  try {
    console.log('[FixIt Seeder] Connecting to MongoDB Atlas...');
    if (mongoose.connection.readyState !== 1) {
      await mongoose.connect(MONGO_URI, {
        serverSelectionTimeoutMS: 10000,
      });
    }
    console.log('✓ Connected to MongoDB Atlas\n');
    console.log('--- Initializing 32 Campus Technicians (4 per Specialization) ---');

    let createdCount = 0;
    let updatedCount = 0;

    for (const worker of CAMPUS_TECHNICIANS_32) {
      const existing = await User.findOne({ email: worker.email });
      if (!existing) {
        worker.technicianId = worker.technicianId || worker.workerId;
        worker.designation = worker.designation || 'Maintenance Specialist';
        worker.experienceYears = worker.experienceYears || 3;
        worker.department = worker.department || 'Campus Facilities';
        worker.completedAssignmentsCount = worker.completedAssignmentsCount || 0;
        await User.create(worker);
        createdCount++;
        console.log(`✓ [NEW] ${worker.workerId} | ${worker.name} [${worker.specialization}]`);
      } else {
        console.log(`- [SKIP] ${existing.technicianId || existing.workerId || existing.email} already exists`);
      }
    }

    console.log(`\n========================================`);
    console.log(`Seeding Summary:`);
    console.log(`- Created: ${createdCount} workers`);
    console.log(`- Updated: ${updatedCount} workers`);
    console.log(`- Total Technicians in System: ${CAMPUS_TECHNICIANS_32.length}`);
    console.log(`========================================\n`);

    return { createdCount, updatedCount, total: CAMPUS_TECHNICIANS_32.length };
  } catch (error) {
    console.error('Error seeding workers:', error);
    throw error;
  }
};

if (require.main === module) {
  seedTechnicians()
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}

module.exports = { seedTechnicians, CAMPUS_TECHNICIANS_32 };
