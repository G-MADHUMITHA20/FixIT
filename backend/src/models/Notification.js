const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema(
  {
    recipient: {
      type: mongoose.Schema.ObjectId,
      ref: 'User',
      required: true,
    },
    type: {
      type: String,
      enum: [
        'new_complaint',
        'issue_assigned',
        'issue_reassigned',
        'status_update',
        'system',
        'assignment_failure',
        'safety_alert',
        'work_started',
        'work_completed',
      ],
      default: 'system',
    },
    title: {
      type: String,
      required: true,
    },
    message: {
      type: String,
      required: true,
    },
    issue: {
      type: mongoose.Schema.ObjectId,
      ref: 'MaintenanceIssue',
    },
    isRead: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Notification', notificationSchema);
