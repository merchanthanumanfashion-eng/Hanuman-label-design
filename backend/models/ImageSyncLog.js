const mongoose = require('mongoose');

const ImageSyncLogSchema = new mongoose.Schema(
  {
    jobCode: { type: String, required: true, unique: true, index: true },
    mode: { type: String, enum: ['all', 'selected', 'missing', 'refresh'], default: 'all' },
    status: { type: String, enum: ['running', 'completed', 'partial', 'failed'], default: 'running' },
    totalProducts: { type: Number, default: 0 },
    imagesSynced: { type: Number, default: 0 },
    imagesPending: { type: Number, default: 0 },
    failedSync: { type: Number, default: 0 },
    missingStyleIds: { type: Number, default: 0 },
    unmatchedRecords: [
      {
        styleId: { type: String, default: '' },
        brand: { type: String, default: '' },
        articleNumber: { type: String, default: '' },
        sellerSku: { type: String, default: '' },
        colour: { type: String, default: '' },
        reason: { type: String, default: '' },
      },
    ],
    details: [
      {
        styleId: { type: String, default: '' },
        brand: { type: String, default: '' },
        articleNumber: { type: String, default: '' },
        colour: { type: String, default: '' },
        status: { type: String, default: '' },
        imageCount: { type: Number, default: 0 },
        error: { type: String, default: '' },
      },
    ],
    startedAt: { type: Date, default: Date.now },
    completedAt: { type: Date },
    createdBy: { type: String, default: 'system' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('ImageSyncLog', ImageSyncLogSchema);
