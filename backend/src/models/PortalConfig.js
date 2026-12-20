const mongoose = require('mongoose');

const portalConfigSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      default: 'default',
      unique: true,
      required: true,
    },
    portalName: {
      type: String,
      default: 'FIXIT',
      trim: true,
    },
    portalSubtitle: {
      type: String,
      default: 'Campus Maintenance Management System',
      trim: true,
    },
    portalTagline: {
      type: String,
      default: 'Report. Track. Resolve.',
      trim: true,
    },
    organizationName: {
      type: String,
      default: 'Campus Facilities & Infrastructure',
      trim: true,
    },
    supportEmail: {
      type: String,
      default: 'support@fixit.campus',
      trim: true,
    },
    supportPhone: {
      type: String,
      default: '',
      trim: true,
    },
    adminPortalTitle: {
      type: String,
      default: 'Admin Operations Center',
      trim: true,
    },
    adminPortalDescription: {
      type: String,
      default: 'Real-time campus maintenance telemetry, safety alerts, and intelligent worker dispatch',
      trim: true,
    },
    staffPortalTitle: {
      type: String,
      default: 'Staff & Student Maintenance Portal',
      trim: true,
    },
    staffPortalDescription: {
      type: String,
      default: 'Submit maintenance requests, track active tickets, and monitor resolution progress',
      trim: true,
    },
    technicianPortalTitle: {
      type: String,
      default: 'Technician Task Dashboard',
      trim: true,
    },
    technicianPortalDescription: {
      type: String,
      default: 'Manage assigned campus maintenance tickets and update work progress',
      trim: true,
    },
    lastEditedSource: {
      type: String,
      enum: ['seed', 'ui'],
      default: 'seed',
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('PortalConfig', portalConfigSchema);
