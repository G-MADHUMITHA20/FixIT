const mongoose = require('mongoose');

const syncStateSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      unique: true,
    },
    filePath: {
      type: String,
      required: true,
    },
    fileHash: {
      type: String,
      required: true,
    },
    lastSyncedAt: {
      type: Date,
      default: Date.now,
    },
    lastStatus: {
      type: String,
      enum: ['created', 'updated', 'skipped_conflict', 'unchanged'],
      default: 'unchanged',
    },
    lastMessage: {
      type: String,
      default: '',
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('SyncState', syncStateSchema);
