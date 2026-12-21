const mongoose = require('mongoose');

const supportingReportSchema = new mongoose.Schema(
  {
    masterIssue: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'MaintenanceIssue',
      required: true,
      index: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    originalTitle: {
      type: String,
      trim: true,
      default: '',
    },
    originalDescription: {
      type: String,
      trim: true,
      default: '',
    },
    category: {
      type: String,
      trim: true,
      default: '',
    },
    location: {
      type: String,
      trim: true,
      default: '',
    },
    priority: {
      type: String,
      trim: true,
      default: 'Medium',
    },
    reporterType: {
      type: String,
      enum: ['student', 'staff'],
      default: 'student',
    },
  },
  { timestamps: true }
);

// Prevent the same user from supporting the same master complaint more than once
supportingReportSchema.index({ masterIssue: 1, user: 1 }, { unique: true });

module.exports = mongoose.model('SupportingReport', supportingReportSchema);
